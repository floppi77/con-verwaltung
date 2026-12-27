import { expect, it } from 'vitest';
import { exports } from 'cloudflare:workers';
import { C, DB, call, con, day } from './hilfen-anmeldung';

/* Viele wollen auf wenige freie Plätze, gleichzeitig meldet sich jemand ab: nie überbucht, jede Person höchstens einmal, Nachrücken der Reihe nach. */
const post = async (path: string, t: string, body: unknown = {}) => {
  const r = await (exports as any).default.fetch('https://example.com/api/' + C + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-person': t }, body: JSON.stringify(body) });
  return { status: r.status as number, data: await r.json() as any };
};
const seats = async (id: string) => (await DB().prepare('SELECT s.person_id, s.kind, s.created_ms, p.name FROM seats s JOIN people p ON p.id = s.person_id WHERE s.table_id = ? ORDER BY s.created_ms, s.id').bind(id).all()).results as any[];
const pruefe = async (id: string, plaetze: number) => { const s = await seats(id), spieler = s.filter(x => x.kind === 'player');
  expect(new Set(s.map(x => x.person_id)).size, 'jede Person nur einmal: ' + JSON.stringify(s.map(x => x.name + ' ' + x.kind))).toBe(s.length); expect(spieler.length, 'Plätze').toBeLessThanOrEqual(plaetze); return { spieler: spieler.map(x => x.name), warten: s.filter(x => x.kind === 'wait').map(x => x.name) }; };

it('Ansturm auf den letzten Platz mit Abmeldung und Warteliste', async () => {
  const admin = await con({ enabled: false });
  await call(C + 'orga/settings', { name: 'Q', subtitle: '', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00', signupOnlyDuring: false }, { token: admin });
  const tok: Record<string, string> = {}; for (const n of ['Host', 'Raus', ...Array.from({ length: 14 }, (_, i) => 'Gast ' + (10 + i))]) tok[n] = (await call(C + 'identify', { name: n, pin: '4839' })).data.token;
  const gaeste = Object.keys(tok).filter(n => n.startsWith('Gast'));
  for (let runde = 0; runde < 5; runde++) {
    const id = (await post('tables', tok.Host, { day: day(30), clock: (14 + runde * 2) + ':00', game: 'Catan ' + runde, room: 'Saal', durationMin: 60, maxPlayers: 4, hostPlays: true })).data.id, t = 'tables/' + id;
    expect((await post(t + '/join', tok.Raus)).status).toBe(200); // 2 von 4 belegt
    // Alle tippen zweimal auf „Mitspielen“, währenddessen geht jemand
    const r = await Promise.all([...gaeste, ...gaeste].map(n => post(t + '/join', tok[n])).concat(post(t + '/leave', tok.Raus)));
    expect(r.filter(x => x.status >= 500)).toEqual([]);
    const voll = await pruefe(id, 4); expect(voll.spieler.length, 'Runde ' + runde + ': freie Plätze werden auch vergeben').toBeGreaterThanOrEqual(3);
    // Rest gleichzeitig auf die Warteliste, dann melden sich zwei Spieler gleichzeitig ab: Nachrücken in der Reihenfolge der Warteliste
    const rest = gaeste.filter(n => !voll.spieler.includes(n)); for (const n of rest.slice(0, 1)) await post(t + '/join', tok[n]);
    await Promise.all(rest.map(n => post(t + '/wait', tok[n]))); const vorher = await pruefe(id, 4); expect(vorher.spieler.length).toBe(4); expect(vorher.warten.length).toBeGreaterThan(5);
    const gehen = vorher.spieler.filter(n => n !== 'Host').slice(0, 2); const g = await Promise.all(gehen.map(n => post(t + '/leave', tok[n]))); expect(g.map(x => x.status)).toEqual([200, 200]);
    const nachher = await pruefe(id, 4); expect(nachher.spieler.length).toBe(4); expect(nachher.warten).toEqual(vorher.warten.slice(2)); expect(vorher.warten.slice(0, 2).every(n => nachher.spieler.includes(n))).toBe(true);
  }
});
