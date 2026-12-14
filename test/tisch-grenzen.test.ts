import { expect, it } from 'vitest';
import { exports } from 'cloudflare:workers';
import { C, DB, call, con, day } from './hilfen-anmeldung';

/* Plätze verkleinern und gleichzeitig beitreten: nie mehr Mitspieler als Plätze; Warteliste höchstens 20. */
const post = async (path: string, body: unknown, t: string) => {
  const r = await (exports as any).default.fetch('https://example.com/api/' + C + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-person': t }, body: JSON.stringify(body) });
  return { status: r.status as number, data: await r.json() as any };
};
it('Grenzen am Spieltisch bei gleichzeitigen Anfragen', async () => {
  const admin = await con({ enabled: false });
  // Mitspielen auch vor der Con erlauben – sonst endet jeder Beitritt mit 403 und der Test prüft nichts
  await call(C + 'orga/settings', { name: 'Q', subtitle: '', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00', signupOnlyDuring: false }, { token: admin });
  const token = async (name: string) => (await call(C + 'identify', { name, pin: '4839' })).data.token;
  const host = await token('Host'), a = await token('Anna'), b = await token('Ben');
  const base = { day: day(30), clock: '15:00', game: 'Catan', room: 'Saal', durationMin: 120 };
  const id = (await post('tables', { ...base, maxPlayers: 4, hostPlays: true }, host)).data.id;
  expect((await post('tables/' + id + '/join', {}, a)).status, 'Beitreten geht').toBe(200);
  const [join, edit] = await Promise.all([post('tables/' + id + '/join', {}, b), post('tables/' + id + '/edit', { ...base, maxPlayers: 2 }, host)]);
  const t = await DB().prepare("SELECT max_players, (SELECT COUNT(*) FROM seats WHERE table_id = game_tables.id AND kind = 'player') AS n FROM game_tables WHERE id = ?").bind(id).first();
  expect({ edit: edit.status, join: join.status, plaetze: t.max_players, mitspieler: t.n }, 'Stand nach gleichzeitigem Verkleinern und Beitreten').toEqual({ edit: edit.status, join: join.status, plaetze: t.max_players, mitspieler: Math.min(t.n, t.max_players) });
  expect(t.n, 'Mitspieler bei ' + t.max_players + ' Plätzen').toBeLessThanOrEqual(t.max_players);

  const voll = (await post('tables', { ...base, clock: '18:00', maxPlayers: 2, hostPlays: true }, host)).data.id;
  await post('tables/' + voll + '/join', {}, a);
  const warten: string[] = [];
  for (let i = 0; i < 30; i++) warten.push(await token('W' + i));
  await Promise.all(warten.map(x => post('tables/' + voll + '/wait', {}, x)));
  const w = await DB().prepare("SELECT COUNT(*) AS n FROM seats WHERE table_id = ? AND kind = 'wait'").bind(voll).first();
  expect(w.n, 'Warteliste wurde gefüllt').toBeGreaterThan(10);
  expect(w.n, 'Warteliste').toBeLessThanOrEqual(20);
});
