import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { zonedMs } from '../src/tz';

/* Programmpunkte, „Mein Plan“ und Kalender-Abo (Plan 2). */
const call = async (path: string, body?: unknown, o: { person?: string; token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.247' };
  if (o.person) headers['x-person'] = o.person;
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const feed = async (path: string) => { const r = await (exports as any).default.fetch('https://example.com' + path); return { status: r.status, type: r.headers.get('content-type') || '', text: await r.text() }; };
const DB = () => (env as any).DB;
const at = (date: string, clock: string) => zonedMs(date, clock, 'Europe/Berlin');

it('Programm: nur Orga, Zeiten über Mitternacht und Sommerzeit, in Infos, Plan, Kalender-Abo, Vorlage und Löschen', async () => {
  // Con 26.–28. März 2027 – in der Nacht zum 28. beginnt die Sommerzeit
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Frühjahr', slug: 'plan-con', firstDay: '2027-03-26', lastDay: '2027-03-28', startTime: '15:00', endTime: '14:00' } })).data.token;
  const T = { token: admin }, C = 'c/plan-con/';
  await call('cons/status', { slug: 'plan-con', status: 'active' }, T);
  const con = (await DB().prepare("SELECT id FROM cons WHERE slug = 'plan-con'").first()).id;

  // Programmpunkte: nur Orga; ohne Ende ein Zeitpunkt (point, intern 30 Minuten); „bis“ vor „von“ = nächster Morgen; Sommerzeit stimmt
  expect((await call(C + 'orga/programm', { title: 'Begrüßung', day: '2027-03-26', from: '18:00' })).status).toBe(401);
  let r = await call(C + 'orga/programm', { title: 'Begrüßung', day: '2027-03-26', from: '18:00', room: 'Saal', note: 'Alle da?' }, T);
  expect(r.status).toBe(200);
  expect(r.data.programme[0]).toMatchObject({ title: 'Begrüßung', day: '2027-03-26', startMs: at('2027-03-26', '18:00'), endMs: at('2027-03-26', '18:30'), point: true, room: 'Saal' });
  expect(await DB().prepare("SELECT end_ms - start_ms AS d FROM programme WHERE title = 'Begrüßung'").first('d')).toBe(0); // gespeichert ohne Ende
  await call(C + 'orga/programm', { title: 'Nachtquiz', day: '2027-03-27', from: '23:00', to: '01:00' }, T);
  r = await call(C + 'orga/programm', { title: 'Turnier', day: '2027-03-28', from: '10:00', to: '12:00' }, T);
  const quiz = r.data.programme.find((p: any) => p.title === 'Nachtquiz'), turnier = r.data.programme.find((p: any) => p.title === 'Turnier');
  expect(quiz.endMs - quiz.startMs).toBe(2 * 3600e3);
  expect(turnier.startMs).toBe(Date.UTC(2027, 2, 28, 8, 0)); // 10:00 Sommerzeit = 08:00 UTC
  expect((await call(C + 'orga/programm', { title: 'X', day: '2027-04-01', from: '10:00' }, T)).status).toBe(400);
  expect((await call(C + 'orga/programm', { title: 'X', day: '2027-03-27', from: '25:00' }, T)).status).toBe(400);
  expect((await call(C + 'orga/programm', { title: 'X', day: '2027-03-27', from: '20:00', to: '19:00' }, T)).data.error).toContain('Ende liegt vor dem Beginn'); // Vertipper, keine 23 Stunden
  r = await call(C + 'orga/programm', { id: turnier.id, title: 'Azul-Turnier', day: '2027-03-28', from: '10:00', to: '12:00' }, T);
  expect(r.data.programme.map((p: any) => p.title)).toEqual(['Begrüßung', 'Nachtquiz', 'Azul-Turnier']);
  const extra = (await call(C + 'orga/programm', { title: 'Weg damit', day: '2027-03-27', from: '09:00' }, T)).data.programme.find((p: any) => p.title === 'Weg damit');
  expect((await call(C + 'orga/programm/delete', { id: extra.id }, T)).data.programme).toHaveLength(3);
  expect((await call(C + 'board')).data.infos.programm).toHaveLength(3); // öffentlich in den Infos

  // Personen, Tische, Essen
  const anna = (await call(C + 'identify', { name: 'Anna', pin: '4826' })).data.token, ben = (await call(C + 'identify', { name: 'Ben', pin: '5937' })).data.token;
  const cleo = (await call(C + 'identify', { name: 'Cleo', pin: '6152' })).data.token;
  const pid = async (name: string) => (await DB().prepare('SELECT id FROM people WHERE con_id = ? AND name = ?').bind(con, name).first()).id;
  const A = await pid('Anna'), B = await pid('Ben'), CL = await pid('Cleo'), now = Date.now();
  const table = (id: string, host: string, game: string, clock: string, status = 'open') => DB().prepare(`INSERT INTO game_tables (id, con_id, day, clock, start_ms, duration_min, game, room, max_players, host_id, status, created_ms)
    VALUES (?, ?, '2027-03-27', ?, ?, 120, ?, 'Saal', 4, ?, ?, ?)`).bind(id, con, clock, at('2027-03-27', clock), game, host, status, now).run();
  await table('t1', A, 'Azul', '14:00'); await table('t2', CL, 'Wingspan', '16:00'); await table('t3', CL, 'Brass', '20:00'); await table('t4', CL, 'Weg', '11:00', 'deleted');
  const seat = (id: string, tb: string, p: string, kind = 'player') => DB().prepare('INSERT INTO seats (id, table_id, person_id, kind, created_ms) VALUES (?, ?, ?, ?, ?)').bind(id, tb, p, kind, now).run();
  await seat('s1', 't2', A); await seat('s2', 't3', A, 'wait'); await seat('s3', 't4', A); await seat('s4', 't2', B);
  await DB().prepare(`UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.essen', json(?)) WHERE id = ?`)
    .bind(JSON.stringify({ '2027-03-27': { mittag: '12:30–13:15 Uhr', abend: 'ab 18 Uhr' } }), con).run();
  await DB().prepare("INSERT INTO meal_polls (id, con_id, title, active, created_ms) VALUES ('mp', ?, 'Essen', 1, ?)").bind(con, now).run();
  await DB().prepare("INSERT INTO meal_slots (id, poll_id, day, meal, deadline_ms) VALUES ('ms1', 'mp', '2027-03-27', 'mittag', ?), ('ms2', 'mp', '2027-03-27', 'abend', ?)").bind(now + 864e5, now + 864e5).run();
  await DB().prepare("INSERT INTO meal_choices (slot_id, person_id, created_ms) VALUES ('ms1', ?, ?), ('ms2', ?, ?)").bind(A, now, A, now).run();

  // Mein Plan: eigene Tische, Mitspielen, Warteliste, Mittagessen (Abendessen ohne lesbare Zeit fehlt), Programm; gelöschter Tisch nicht
  expect((await call(C + 'plan')).status).toBe(401);
  const plan = (await call(C + 'plan', undefined, { person: anna })).data;
  expect(plan.calendar).toBeNull();
  expect(plan.items.map((i: any) => i.kind + ':' + i.title)).toEqual(['programm:Begrüßung', 'meal:Mittagessen', 'host:Azul', 'player:Wingspan', 'wait:Brass', 'programm:Nachtquiz', 'programm:Azul-Turnier']);
  expect(plan.items.find((i: any) => i.kind === 'meal')).toMatchObject({ startMs: at('2027-03-27', '12:30'), endMs: at('2027-03-27', '13:15') });
  expect(plan.items.find((i: any) => i.title === 'Begrüßung').point).toBe(true); // Programmpunkt ohne Ende: Zeitpunkt
  expect(plan.items.find((i: any) => i.title === 'Nachtquiz').point).toBeUndefined();
  expect(plan.items.find((i: any) => i.kind === 'meal').point).toBeUndefined(); // Zeitraum eingetragen, nichts eingestellt: Zeitraum
  // „Essen gibt es zu einer Uhrzeit“: nur der Beginn zählt (point), kein Ende aus dem Text
  await DB().prepare(`UPDATE cons SET settings = json_set(settings, '$.mealTimeMode', 'point') WHERE id = ?`).bind(con).run();
  expect((await call(C + 'plan', undefined, { person: anna })).data.items.find((i: any) => i.kind === 'meal')).toMatchObject({ startMs: at('2027-03-27', '12:30'), point: true });
  await DB().prepare(`UPDATE cons SET settings = json_remove(settings, '$.mealTimeMode') WHERE id = ?`).bind(con).run();
  expect((await call(C + 'plan', undefined, { person: ben })).data.items.filter((i: any) => i.kind !== 'programm').map((i: any) => i.title)).toEqual(['Wingspan']);

  // Anmeldung mit Essen: Fragen bei der Anmeldung zählen – alle „Nein“ heißt kein Essen (nicht „alle Mahlzeiten“), „Ja“ nur diese
  await DB().prepare("INSERT OR REPLACE INTO reg_settings (con_id, data, updated_ms) VALUES (?, ?, ?)").bind(con, JSON.stringify({ enabled: false, meals: { offered: true, overnight: 'included', dayGuests: 'required' } }), now).run();
  await DB().prepare("INSERT INTO meal_polls (id, con_id, title, active, signup, created_ms) VALUES ('sp', ?, 'Bei der Anmeldung', 1, 1, ?)").bind(con, now).run();
  await DB().prepare("INSERT INTO meal_slots (id, poll_id, day, meal, deadline_ms) VALUES ('ss1', 'sp', '2027-03-27', 'mittag', ?)").bind(now).run();
  await DB().prepare(`INSERT INTO registrations (id, con_id, ref_no, email, token_hash, status, amount, consent_ms, created_ms, updated_ms, status_ms)
    VALUES ('rg1', ?, 1, 'b@example.org', 'hb', 'confirmed', 0, ?, ?, ?, ?), ('rg2', ?, 2, 'c@example.org', 'hc', 'confirmed', 0, ?, ?, ?, ?)`).bind(con, now, now, now, now, con, now, now, now, now).run();
  await DB().prepare(`INSERT INTO registrants (id, registration_id, con_id, sort, first_name, last_name, stay, days, meals, meal_answers, person_id)
    VALUES ('rb', 'rg1', ?, 0, 'Ben', 'B', 'night', '["2027-03-26","2027-03-27"]', 1, '{"ss1":false}', ?), ('rc', 'rg2', ?, 0, 'Cleo', 'C', 'night', '["2027-03-26"]', 1, '{}', ?)`).bind(con, B, con, CL).run();
  expect((await call(C + 'plan', undefined, { person: ben })).data.items.filter((i: any) => i.kind === 'meal')).toEqual([]);
  // nicht gefragt, Essen inklusive: alle Mahlzeiten an den Tagen da (nur mit lesbarer Uhrzeit: Sa Mittag)
  expect((await call(C + 'plan', undefined, { person: cleo })).data.items.filter((i: any) => i.kind === 'meal').map((i: any) => i.uid)).toEqual(['m-2027-03-27-mittag']);
  await DB().prepare("UPDATE registrants SET meal_answers = '{\"ss1\":true}' WHERE id = 'rb'").run();
  expect((await call(C + 'plan', undefined, { person: ben })).data.items.filter((i: any) => i.kind === 'meal').map((i: any) => i.title)).toEqual(['Mittagessen']);

  // Kalender-Abo: Schlüssel nur als Hash gespeichert, Inhalt wie der Plan, Warteliste vorläufig
  const k1 = (await call(C + 'plan/kalender', {}, { person: anna })).data;
  expect(k1.path).toBe('/c/plan-con/kalender/' + k1.key + '.ics');
  expect(JSON.stringify(await DB().prepare('SELECT * FROM calendar_keys').all())).not.toContain(k1.key);
  expect((await call(C + 'plan', undefined, { person: anna })).data.calendar).toMatchObject({ fetchedMs: null }); // noch nicht abgeholt
  expect((await call(C + 'plan/kalender')).status).toBe(401);
  let f = await feed(k1.path);
  expect(f.status).toBe(200);
  // Abruf gemerkt: daran blendet die Pinnwand „In den Kalender“ aus; erneuter Abruf kurz danach schreibt nicht noch einmal
  const got = (await call(C + 'plan/kalender', undefined, { person: anna })).data.calendar.fetchedMs;
  expect(got).toBeGreaterThan(Date.now() - 60e3);
  await DB().prepare('UPDATE calendar_keys SET fetched_ms = ? WHERE person_id = ?').bind(got - 60e3, A).run();
  await feed(k1.path);
  expect((await call(C + 'plan/kalender', undefined, { person: anna })).data.calendar.fetchedMs).toBe(got - 60e3);
  expect((await call(C + 'plan/kalender', undefined, { person: ben })).data.calendar).toBeNull();
  expect(f.type).toContain('text/calendar');
  for (const s of ['X-WR-CALNAME:Frühjahr', 'SUMMARY:🎲 Azul', 'SUMMARY:🎲 Wingspan', 'SUMMARY:⏳ Warteliste: Brass', 'STATUS:TENTATIVE', 'SUMMARY:🍽️ Mittagessen', 'SUMMARY:📅 Nachtquiz', 'UID:t-t1@con-verwaltung']) expect(f.text).toContain(s);
  expect(f.text).not.toContain('Weg');
  expect(f.text).not.toContain('VALARM');
  expect((await feed('/c/plan-con/kalender/' + 'x'.repeat(32) + '.ics')).status).toBe(404);
  expect((await feed('/c/andere-con/kalender/' + k1.key + '.ics')).status).toBe(404);
  // Neuer Link: alter gilt nicht mehr; Abo beenden
  const kn = (await call(C + 'plan/kalender', {}, { person: anna })).data;
  expect((await call(C + 'plan/kalender', undefined, { person: anna })).data.calendar.fetchedMs).toBeNull(); // neuer Link: noch nicht abgeholt
  expect((await feed(k1.path)).status).toBe(404);
  expect((await feed(kn.path)).status).toBe(200);
  const kb = (await call(C + 'plan/kalender', {}, { person: ben })).data;
  expect((await call(C + 'plan/kalender/aus', {}, { person: ben })).status).toBe(200);
  expect((await feed(kb.path)).status).toBe(404);
  // Geschlossene Pinnwand: Abo nur, solange die Person Zugang hat (Abmelden beendet es nicht, entzogenes Konto oder entfernte PIN schon)
  const kz = (await call(C + 'plan/kalender', {}, { person: anna })).data;
  await DB().prepare(`UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.boardClosed', json('true')) WHERE id = ?`).bind(con).run();
  expect((await feed(kz.path)).status).toBe(200);
  await DB().prepare('DELETE FROM person_sessions WHERE person_id = ?').bind(A).run(); // auf allen Geräten abgemeldet
  expect((await feed(kz.path)).status).toBe(200);
  await DB().prepare("UPDATE people SET account_id = '-' WHERE id = ?").bind(A).run(); // Zugang entzogen (Storno)
  const gone = await feed(kz.path);
  expect(gone.status).toBe(404);
  expect(gone.text).toBe('Diesen Kalender gibt es nicht (mehr).');
  await DB().prepare('UPDATE people SET account_id = NULL WHERE id = ?').bind(A).run();
  expect((await feed(kz.path)).status).toBe(200); // ohne Konto, mit PIN
  await DB().prepare(`UPDATE cons SET settings = json_set(settings, '$.boardClosed', json('false')) WHERE id = ?`).bind(con).run();
  const anna2 = (await call(C + 'identify', { name: 'Anna', pin: '4826' })).data.token;
  expect((await call(C + 'orga/people/' + A + '/remove-pin', {}, T)).status).toBe(200); // Orga entfernt die PIN: Abo endet
  expect((await feed(kz.path)).status).toBe(404);
  expect(anna2).toBeTruthy();
  const k2 = (await call(C + 'plan/kalender', {}, { person: ben })).data;
  expect((await feed(k2.path)).status).toBe(200);

  // Person gelöscht: Abo weg
  const kc = (await call(C + 'plan/kalender', {}, { person: cleo })).data;
  await DB().prepare("INSERT INTO people (id, con_id, name, name_key, created_ms) VALUES ('dd', ?, 'Dora', 'dora', ?)").bind(con, now).run();
  await DB().prepare("UPDATE calendar_keys SET person_id = 'dd' WHERE person_id = ?").bind(CL).run();
  await DB().prepare("DELETE FROM people WHERE id = 'dd'").run();
  expect((await feed(kc.path)).status).toBe(404);

  // Vorlage: Programm kommt verschoben mit, Kalender-Schlüssel nie
  const neu = { name: 'Frühjahr 28', slug: 'plan-28', firstDay: '2028-03-31', lastDay: '2028-04-02', startTime: '15:00', endTime: '14:00', copyFrom: 'plan-con' };
  const pv = (await call('cons', { ...neu, dryRun: true }, T)).data.preview;
  expect(pv.changes.filter((c: any) => c.what === 'Programmpunkt').map((c: any) => c.name)).toEqual(['Begrüßung', 'Nachtquiz', 'Azul-Turnier']);
  expect((await call('cons', neu, T)).status).toBe(201);
  const n28 = (await DB().prepare("SELECT id FROM cons WHERE slug = 'plan-28'").first()).id;
  const p28 = (await DB().prepare('SELECT title, day, start_ms FROM programme WHERE con_id = ? ORDER BY start_ms').bind(n28).all()).results;
  expect(p28).toEqual([
    { title: 'Begrüßung', day: '2028-03-31', start_ms: at('2028-03-31', '18:00') },
    { title: 'Nachtquiz', day: '2028-04-01', start_ms: at('2028-04-01', '23:00') },
    { title: 'Azul-Turnier', day: '2028-04-02', start_ms: at('2028-04-02', '10:00') },
  ]);
  expect((await DB().prepare('SELECT COUNT(*) AS n FROM calendar_keys WHERE con_id = ?').bind(n28).first()).n).toBe(0);

  // „Pinnwand-Daten löschen“: Kalender-Abos weg, Programm bleibt (keine Personendaten)
  expect((await call(C + 'orga/datenschutz/pinnwand', { confirm: 'LÖSCHEN' }, T)).status).toBe(200);
  expect((await feed(k2.path)).status).toBe(404);
  expect((await DB().prepare('SELECT COUNT(*) AS n FROM calendar_keys WHERE con_id = ?').bind(con).first()).n).toBe(0);
  expect((await DB().prepare('SELECT COUNT(*) AS n FROM programme WHERE con_id = ?').bind(con).first()).n).toBe(3);
  // Con löschen: Programm weg
  expect((await call('cons/delete', { slug: 'plan-con', confirm: 'plan-con' }, T)).status).toBe(200);
  expect((await DB().prepare('SELECT COUNT(*) AS n FROM programme WHERE con_id = ?').bind(con).first()).n).toBe(0);
});
