// (eigene Datei: test/demo.test.ts prüft Sperren und Abläufe des Demo-Modus)
// Demo: Das nächtliche Zurücksetzen läuft als eine Batch – eine falsche Anweisung würde alles zurückrollen.
// Prüft, dass jede Funktion in der Demo etwas zu zeigen hat.
import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { demo, demoReset } from '../src/demo/demo';
import { readState } from '../src/module/protokoll/historie';

const DB = () => (env as any).DB;
const n = async (sql: string, ...v: unknown[]) => (await DB().prepare(sql).bind(...v).first()).n as number;

it('Demo zurücksetzen: Tische mit Schwierigkeit und Regelerklärung, Suchende, Essen, Nachrichten, Kennzahlen', async () => {
  await demoReset(env as any);
  const con = await DB().prepare("SELECT id, settings FROM cons WHERE slug = 'demo'").first();
  const st = JSON.parse(con.settings);
  expect(st.tableFields).toMatchObject({ spot: true, level: true, explains: true, explainer: true });
  // Rechnungen: Fehler beim Anlegen stehen sonst nur im Protokoll. Anzahlung und Schlussrechnung gehören dazu
  for (const phase of ['advance', 'final']) expect(await n("SELECT COUNT(*) AS n FROM invoices WHERE con_id = ? AND json_extract(data, '$.phase') = ?", con.id, phase), phase).toBeGreaterThan(0);
  // Essensplan mit Beginn und Ende
  expect(st.mealTimeMode).toBe('span');
  for (const t of Object.values(st.essen).flatMap(d => Object.values(d as Record<string, string>))) expect(t).toMatch(/^\d\d:\d\d–\d\d:\d\d$/);
  // Regelerklärer: gesucht und schon gefunden
  expect(await n('SELECT COUNT(*) AS n FROM game_tables WHERE con_id = ? AND explain_need = 1 AND explainer_id IS NULL AND start_ms > ?', con.id, Date.now())).toBeGreaterThan(1);
  expect(await n('SELECT COUNT(*) AS n FROM game_tables WHERE con_id = ? AND explain_need = 1 AND explainer_id IS NOT NULL', con.id)).toBeGreaterThan(1);
  // niemand erklärt an einem Tisch, an dem er selbst eröffnet hat; jede gefundene Person steht im Verlauf
  expect(await n('SELECT COUNT(*) AS n FROM game_tables WHERE con_id = ? AND explainer_id = host_id', con.id)).toBe(0);
  expect(await n("SELECT COUNT(*) AS n FROM activity WHERE con_id = ? AND action = 'erklaert'", con.id)).toBe(await n('SELECT COUNT(*) AS n FROM game_tables WHERE con_id = ? AND explainer_id IS NOT NULL', con.id));
  // Werwölfe: der Ersteller leitet und hat keinen Platz, noch Plätze frei
  const wolf = await DB().prepare("SELECT id, host_id, max_players FROM game_tables WHERE con_id = ? AND game = 'Werwölfe von Düsterwald'").bind(con.id).first();
  expect(wolf.max_players).toBe(18);
  expect(await n('SELECT COUNT(*) AS n FROM seats WHERE table_id = ? AND person_id = ?', wolf.id, wolf.host_id)).toBe(0);
  const wolves = await n('SELECT COUNT(*) AS n FROM seats WHERE table_id = ?', wolf.id);
  expect(wolves).toBeGreaterThanOrEqual(5);
  expect(wolves).toBeLessThan(18);
  // „Anmeldung bearbeiten“: vorbereiteter Fall mit Bemerkung und Orga-Notiz
  expect(await n("SELECT COUNT(*) AS n FROM registrations WHERE con_id = ? AND status = 'confirmed' AND paid_ms IS NOT NULL AND note LIKE '%Tag früher%' AND orga_note LIKE '%Bearbeiten%'", con.id)).toBe(1);
  expect(Object.keys(st.mealPlan)).toHaveLength(4);
  expect(await n('SELECT COUNT(*) AS n FROM game_tables WHERE con_id = ? AND explains = 1', con.id)).toBeGreaterThan(2);
  expect(await n("SELECT COUNT(*) AS n FROM game_tables WHERE con_id = ? AND level != ''", con.id)).toBeGreaterThan(10);
  expect(await n('SELECT COUNT(*) AS n FROM table_spots WHERE con_id = ? AND room != ?', con.id, '')).toBe(11);
  expect(await n('SELECT COUNT(*) AS n FROM table_spots WHERE con_id = ? AND room = ? AND x BETWEEN 0 AND 1 AND y BETWEEN 0 AND 1', con.id, 'Kaminzimmer')).toBe(6);
  // Spielpartner: mehrere Suchende, eine Person mit zwei Zeiten, eigene Spielart, eine Einladung samt Nachricht
  expect(await n('SELECT COUNT(*) AS n FROM runde_gesucht WHERE con_id = ?', con.id)).toBe(6); // fünf Gäste und der Demo-Admin
  expect(await n('SELECT COUNT(*) AS n FROM (SELECT person_id FROM runde_gesucht WHERE con_id = ? GROUP BY person_id HAVING COUNT(*) > 1)', con.id)).toBe(1);
  expect(await n("SELECT COUNT(*) AS n FROM runde_gesucht WHERE con_id = ? AND kind_text != ''", con.id)).toBe(4);
  expect(await n('SELECT COUNT(*) AS n FROM runde_einladung WHERE con_id = ?', con.id)).toBe(2);
  // Essen: Frage bei der Anmeldung mit Antworten, Pinnwand-Abfrage mit Einträgen
  expect(await n('SELECT COUNT(*) AS n FROM meal_polls WHERE con_id = ? AND signup = 1', con.id)).toBe(1);
  expect(await n("SELECT COUNT(*) AS n FROM registrants WHERE con_id = ? AND meal_answers != '{}'", con.id)).toBeGreaterThan(5);
  expect(await n('SELECT COUNT(*) AS n FROM meal_entries e JOIN meal_polls m ON m.id = e.poll_id WHERE m.con_id = ? AND m.signup = 0', con.id)).toBeGreaterThan(2);
  // Nachrichten
  expect(await n('SELECT COUNT(*) AS n FROM table_messages t JOIN game_tables g ON g.id = t.table_id WHERE g.con_id = ?', con.id)).toBeGreaterThan(20);
  // … auch an kommenden Tischen, an denen noch jemand zum Erklären gesucht wird; niemand schreibt an einem Tisch, an dem er nicht sitzt oder den er nicht eröffnet hat
  expect(await n('SELECT COUNT(DISTINCT g.id) AS n FROM table_messages t JOIN game_tables g ON g.id = t.table_id WHERE g.con_id = ? AND g.start_ms > ?', con.id, Date.now() + 864e5 / 2)).toBeGreaterThan(3);
  expect(await n('SELECT COUNT(DISTINCT g.id) AS n FROM table_messages t JOIN game_tables g ON g.id = t.table_id WHERE g.con_id = ? AND g.explain_need = 1 AND g.explainer_id IS NULL', con.id)).toBeGreaterThan(1);
  expect(await n('SELECT COUNT(*) AS n FROM table_messages t JOIN game_tables g ON g.id = t.table_id WHERE g.con_id = ? AND t.person_id != g.host_id AND NOT EXISTS (SELECT 1 FROM seats s WHERE s.table_id = g.id AND s.person_id = t.person_id)', con.id)).toBe(0);
  expect(await n('SELECT COUNT(*) AS n FROM table_messages WHERE created_ms > ?', Date.now())).toBe(0);
  expect(await n('SELECT COUNT(*) AS n FROM direct_messages WHERE con_id = ?', con.id)).toBeGreaterThan(2);
  expect(await n('SELECT COUNT(*) AS n FROM market_messages')).toBe(3);
  // Kennzahlen: zwei frühere Cons und die laufende Demo-Con selbst
  expect(await n('SELECT COUNT(*) AS n FROM con_kennzahlen')).toBe(3);
  const own = await DB().prepare('SELECT regs, board FROM con_kennzahlen WHERE con_id = ?').bind(con.id).first();
  expect(JSON.parse(own.regs).persons).toBeGreaterThan(20);
  expect(JSON.parse(own.board).tables).toBeGreaterThan(20);
  // Postausgang: eine Beispiel-Mail an eine echte Demo-Anmeldung
  const mail = await DB().prepare('SELECT to_addr, subject FROM demo_outbox').all();
  expect(mail.results).toHaveLength(1);
  expect(mail.results[0].subject).toMatch(/^Zusage: Deine Anmeldung zur Demo-Con/);
  expect(await n('SELECT COUNT(*) AS n FROM registrations WHERE email = ?', mail.results[0].to_addr)).toBe(1);
  // Änderungshistorie: drei Einträge, „nachher“ = jetziger Stand (Wiederherstellen ohne Rückfrage)
  const undo = (await DB().prepare('SELECT undo FROM audit_log WHERE con_id = ? AND undo IS NOT NULL').bind(con.id).all()).results.map((r: any) => JSON.parse(r.undo));
  expect(undo).toHaveLength(3);
  for (const u of undo) {
    const now = await readState(env as any, con.id, u.kind);
    for (const k of Object.keys(u.after)) expect(now[k]).toEqual(u.after[k]);
  }
});

it('Demo zurücksetzen bei offener Pinnwand: Raumpläne bleiben unter ihrer Adresse erreichbar, der Stand steigt', async () => {
  const stand = async () => ({ rev: await n("SELECT rev AS n FROM cons WHERE slug = 'demo'"), plans: (await DB().prepare("SELECT p.room_id AS id FROM room_plans p JOIN cons c ON c.id = p.con_id WHERE c.slug = 'demo' ORDER BY p.room_id").all()).results.map((r: any) => r.id),
    spots: (await DB().prepare("SELECT s.id FROM table_spots s JOIN cons c ON c.id = s.con_id WHERE c.slug = 'demo' ORDER BY s.id").all()).results.map((r: any) => r.id) });
  await demoReset(env as any, Date.now() - 60e3);
  const alt = await stand();
  await demoReset(env as any);
  const neu = await stand();
  expect(alt.plans).toHaveLength(2);
  expect([neu.plans, neu.spots]).toEqual([alt.plans, alt.spots]);
  expect(neu.rev).toBeGreaterThan(alt.rev);
});

it('Demo nach einem Update: alter Stand der Demo-Daten → der nächste Zeitplan-Lauf setzt sie sofort neu auf', async () => {
  await demoReset(env as any);
  // Stand wie vor dem Update (ohne Versionsangabe), Kennzahlen fehlen
  await DB().prepare("UPDATE settings SET value = json_remove(value, '$.v') WHERE key = 'demo_seeded'").run();
  await DB().prepare('DELETE FROM con_kennzahlen').run();
  await demo.scheduled!({ ...(env as any), DEMO_MODE: '1' });
  expect(await n('SELECT COUNT(*) AS n FROM con_kennzahlen')).toBe(3);
  // gleicher Stand: kein weiteres Zurücksetzen tagsüber
  await DB().prepare('DELETE FROM con_kennzahlen').run();
  await demo.scheduled!({ ...(env as any), DEMO_MODE: '1' });
  const h = Number(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
  if (h >= 4) expect(await n('SELECT COUNT(*) AS n FROM con_kennzahlen')).toBe(0);
});

it('Demo: Teilnehmende früherer Cons lassen sich einladen – aus allen oder einer bestimmten Con, jede Adresse einmal; Finanzen bleiben getrennt', async () => {
  await demoReset(env as any);
  const E = env as any, saved = E.DEMO_MODE; E.DEMO_MODE = '1';
  const fetchApi = async (path: string, body: unknown, token?: string) => {
    const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: r.status, data: await r.json() as any };
  };
  try {
    const token = (await fetchApi('demo/login', {})).data.token, o = (await fetchApi('c/demo/orga/einladungen', undefined, token)).data;
    // neueste zuerst; ohne die Person aus der laufenden Demo-Con und ohne die Abmeldung
    expect(o.sources.map((s: any) => [s.slug, s.consented, s.open, s.earlier])).toEqual([['demo-spieletag', 6, 6, true], ['demo-vorjahr', 9, 8, true], ['demo-vor-zwei-jahren', 6, 6, true], ['_einladungsliste', 2, 2, undefined]]);
    expect(o.last).toBe('demo-spieletag');
    expect(o.all.open).toBe(17); // 18 Gäste, einer abgemeldet – mehrfach Dabeigewesene zählen einmal
    // Der Demo-Admin darf einladen; nichts geht wirklich raus, alles landet im Postausgang
    const q = await fetchApi('c/demo/orga/einladungen', { from: 'demo-vorjahr', subject: 'Einladung: {Con}', message: 'Hallo {Vorname}!' }, token);
    expect(q.data).toMatchObject({ ok: true, queued: 8 });
    expect((await fetchApi('c/demo/orga/einladungen', undefined, token)).data.all.open).toBe(9);
    // frühere Cons: im Archiv, ohne Beträge an den Anmeldungen (Geld steht nur in den Zahlungsunterlagen, sonst zählte es doppelt)
    expect(await n("SELECT COUNT(*) AS n FROM cons WHERE status = 'archived'")).toBe(3);
    expect(await n("SELECT COUNT(*) AS n FROM registrations g JOIN cons c ON c.id = g.con_id WHERE c.status = 'archived' AND (g.amount != 0 OR g.paid_ms IS NOT NULL OR g.status != 'purged')")).toBe(0);
  } finally { E.DEMO_MODE = saved; }
});
