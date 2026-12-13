// (eigene Datei: test/demo.test.ts prüft Sperren und Abläufe des Demo-Modus)
// Demo: Das nächtliche Zurücksetzen läuft als eine Batch – eine falsche Anweisung würde alles zurückrollen.
// Prüft, dass jede Funktion in der Demo etwas zu zeigen hat.
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { demo, demoReset } from '../src/demo/demo';
import { readState } from '../src/module/protokoll/historie';

const DB = () => (env as any).DB;
const n = async (sql: string, ...v: unknown[]) => (await DB().prepare(sql).bind(...v).first()).n as number;

it('Demo zurücksetzen: Tische mit Schwierigkeit und Regelerklärung, Suchende, Essen, Nachrichten, Kennzahlen', async () => {
  await demoReset(env as any);
  const con = await DB().prepare("SELECT id, settings FROM cons WHERE slug = 'demo'").first();
  const st = JSON.parse(con.settings);
  expect(st.tableFields).toMatchObject({ spot: true, level: true, explains: true });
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
  expect(await n('SELECT COUNT(*) AS n FROM table_messages t JOIN game_tables g ON g.id = t.table_id WHERE g.con_id = ?', con.id)).toBe(7);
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
