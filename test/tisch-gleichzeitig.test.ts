import { expect, it } from 'vitest';
import { exports } from 'cloudflare:workers';
import { C, call, con, day } from './hilfen-anmeldung';

/* Ein Tisch trägt zur selben Zeit nur eine Partie. */
it('zwei gleichzeitige Partien am selben Tisch', async () => {
  const admin = await con({ enabled: false });
  await call(C + 'orga/tische', { spots: [{ name: '1' }] }, { token: admin });
  // Feld „Tisch“ einschalten (ist ab Werk aus – dann wird kein Tisch gespeichert und nichts geprüft)
  const on = await call(C + 'orga/settings', { name: 'Q', subtitle: '', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00', tableFields: { spot: true } }, { token: admin });
  expect(on.data.con.tableFields.spot).toBe(true);
  const token = async (name: string) => (await call(C + 'identify', { name, pin: '4839' })).data.token;
  const tokens = [await token('Anna'), await token('Ben'), await token('Cora')];
  const open = async (t: string) => (await (exports as any).default.fetch('https://example.com/api/' + C + 'tables', { method: 'POST', headers: { 'content-type': 'application/json', 'x-person': t },
    body: JSON.stringify({ day: day(30), clock: '15:00', game: 'Catan', room: 'Saal', spot: '1', maxPlayers: 4, durationMin: 120, hostPlays: true }) })).clone();
  const openStatus = async (t: string) => { const r = await open(t); return r.status as number; };
  const res = await Promise.all(tokens.map(openStatus));
  expect(res.filter(s => s === 201).length, 'Partien an Tisch 1 um 15 Uhr').toBe(1);
  // und nacheinander: derselbe Tisch zur selben Zeit bleibt belegt
  expect(await openStatus(tokens[0])).toBe(409);
});
