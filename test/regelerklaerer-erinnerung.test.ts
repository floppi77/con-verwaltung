// Wer sich erst kurz vor Beginn zum Erklären einträgt, bekommt keine Erinnerung mehr – wie beim Mitspielen.
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { dueReminders } from '../src/module/pinnwand/benachrichtigungen';
import { call, day, DB } from './hilfen-anmeldung';

it('kurz vor Beginn eingestiegen: weder Mitspielende noch Erklärende bekommen noch eine Erinnerung', async () => {
  const c = { name: 'Q', slug: 'qa-con', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' }, C = 'c/qa-con/';
  const T = { token: (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123', con: c })).data.token };
  await call('cons/status', { slug: 'qa-con', status: 'active' }, T);
  await call(C + 'orga/settings', { ...c, tableFields: { room: true, duration: true, description: true, explainer: true } }, T);
  const id = async (n: string) => { const r = (await call(C + 'identify', { name: n, pin: '4826' })).data; return { t: r.token, id: r.person.id }; };
  const [hanna, anton, erika] = [await id('Hanna'), await id('Anton'), await id('Erika')];
  const tid = (await call(C + 'tables', { day: day(1), clock: '14:00', game: 'Brass', room: 'Saal', maxPlayers: 4, hostPlays: true, needExplainer: true }, { person: hanna.t })).data.id;
  const conId = (await DB().prepare("SELECT id FROM cons WHERE slug = 'qa-con'").first()).id, now = Date.now();
  // Tisch wurde gestern eröffnet und beginnt in 10 Minuten; alle möchten 30 Minuten vorher erinnert werden
  await DB().prepare('UPDATE game_tables SET created_ms = ?, start_ms = ? WHERE id = ?').bind(now - 864e5, now + 600e3, tid).run();
  for (const p of [anton, erika]) expect((await call(C + 'push/einstellungen', { remindMin: 30 }, { person: p.t })).status).toBe(200);
  expect((await call(C + 'tables/' + tid + '/join', {}, { person: anton.t })).status).toBe(200);
  expect((await call(C + 'tables/' + tid + '/explain', {}, { person: erika.t })).status).toBe(200);
  const prefs = (await DB().prepare('SELECT person_id, remind_min FROM notify_prefs').all()).results;
  expect(prefs.filter((x: any) => x.remind_min === 30), 'Kontrolle: Einstellung gespeichert ' + JSON.stringify(prefs)).toHaveLength(2);
  const due = (await dueReminders(env as any, conId, Date.now())).map(d => d.person_id);
  expect(due.includes(anton.id), 'Kontrolle: Mitspieler wird nicht mehr erinnert').toBe(false);
  expect(due.includes(erika.id), 'Erklärende bekommt direkt nach dem Eintragen noch eine Erinnerung').toBe(false);
});
