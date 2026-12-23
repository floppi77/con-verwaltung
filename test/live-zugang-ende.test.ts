// Endet der Zugang zur geschlossenen Pinnwand (Begleitperson entfernt, neue PIN), endet auch die offene Live-Verbindung.
import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { sha256Hex } from '../src/crypto';
import { C, DB, con } from './hilfen-anmeldung';
import { call, konten, kostenlos, person } from './hilfen-konto';
import { bis } from './hilfen-warten';

const live = async (tok: string) => {
  const res = await (exports as any).default.fetch('https://example.com/api/' + C + 'live?rev=0', { headers: { upgrade: 'websocket' } });
  expect(res.status).toBe(101);
  const ws = res.webSocket as WebSocket, closed: number[] = []; ws.accept();
  ws.addEventListener('close', e => { closed.push(e.code); });
  ws.send(JSON.stringify({ auth: { persons: [tok] } })); await new Promise(r => setTimeout(r, 80));
  return closed;
};
it('Live-Verbindung endet mit dem Zugang', async () => {
  const admin = await con(kostenlos), T = { token: admin };
  await DB().prepare("UPDATE cons SET settings = json_set(settings, '$.nameMode', 'voll')").run(); // wie bei neu angelegten Cons
  const [anna, bert] = await konten(admin, ['Anna', 'Bert']);
  const neu = async (pin: string) => (await call(C + 'identify', { firstName: 'Bo', lastName: 'Li', pin })).data.token as string;

  // Orga setzt eine neue PIN
  const p = await call(C + 'orga/people/create', { name: 'Bo Li', firstName: 'Bo', lastName: 'Li', pin: '7391' }, T);
  const a = await live(await neu('7391'));
  expect((await call(C + 'orga/people/' + p.data.person.id + '/pin', { pin: '8264' }, T)).status).toBe(200);
  await bis(() => a.length); expect(a).toEqual([4001]);
  // Person ändert ihre PIN selbst: Das andere Gerät ist abgemeldet
  const b = await live(await neu('8264'));
  expect((await call(C + 'me/pin', { pin: '6148' }, { person: await neu('8264') })).status).toBe(200);
  await bis(() => b.length); expect(b).toEqual([4001]);

  // Anna nimmt Bert aus der Anmeldung
  const reg = 'x'.repeat(40); await DB().prepare('UPDATE registrations SET token_hash = ?').bind(await sha256Hex(reg)).run();
  const c = await live(bert.person), me = (await call(C + 'anmeldung/meine', undefined, { reg })).data;
  expect((await call(C + 'anmeldung/meine', { email: 'fam@example.org', inviteOk: false, persons: [{ ...person('Anna'), id: me.persons[0].id }] }, { reg })).status).toBe(200);
  await bis(() => c.length); expect(c).toEqual([4001]);
  expect((await call(C + 'plan', undefined, { person: bert.person })).status).toBe(401);
  expect((await call(C + 'plan', undefined, { person: anna.person })).status).toBe(200);
}, 60000);
