// Monatssicherungen (auf Wunsch): welche bleiben, wie lange – und dass endgültig Gelöschtes auch aus ihnen verschwindet
import { env } from 'cloudflare:workers';
import { beforeAll, expect, it } from 'vitest';
import { privacyValues } from '../src/datenschutz-werte';
import { t } from '../src/i18n/i18n';
import { backupTick, createBackup, restoreBackup, setMonthly } from '../src/sicherung';
import { C, con, DB } from './hilfen-anmeldung';
import { call, konten, kostenlos, person } from './hilfen-konto';

const n = async (sql: string) => ((await DB().prepare(sql).first()) as any).n as number;
let token = '';
beforeAll(async () => { token = await con(kostenlos); });
const tage = async () => (await DB().prepare("SELECT strftime('%Y-%m-%d', created_ms / 1000, 'unixepoch') AS d FROM backups ORDER BY created_ms").all()).results.map((x: any) => x.d as string);
const nacht = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 2, 2);
/** Eine nächtliche Sicherung ohne Umweg über den Zeitplan (nur Kopf, für die Auswahl) */
const kopf = (ms: number, kind = 'auto') => DB().prepare('INSERT INTO backups (id, created_ms, kind, version) VALUES (?, ?, ?, ?)').bind(kind + ms, ms, kind, 'x');


it('Monatssicherungen: aus wie bisher 7 Tage, an zusätzlich die letzte jedes Monats, höchstens 6 Monate', async () => {
  await DB().batch([DB().prepare('DELETE FROM backups'), DB().prepare('DELETE FROM erased')]);
  // 1. Februar bis 14. Oktober 2027 jede Nacht, dazu Sicherungen von Hand
  const alle: D1PreparedStatement[] = []; for (let t = nacht(2027, 2, 1); t < nacht(2027, 10, 15); t += 864e5) alle.push(kopf(t));
  await DB().batch([...alle, kopf(nacht(2027, 8, 31) + 36e5, 'hand'), kopf(nacht(2027, 6, 30) + 36e5, 'vorher')]);
  await setMonthly(env as any, true); await DB().prepare("DELETE FROM backups WHERE kind = 'auto' AND created_ms < ?").bind(nacht(2027, 2, 1)).run();
  await backupTick(env as any, nacht(2027, 10, 15));
  expect(await tage()).toEqual(['2027-04-30', '2027-05-31', '2027-06-30', '2027-07-31', '2027-08-31', '2027-09-30', '2027-10-08', '2027-10-09', '2027-10-10', '2027-10-11', '2027-10-12', '2027-10-13', '2027-10-14', '2027-10-15']);
  // Monat für Monat weiter: nie älter als 6 Monate, nie zwei je Monat außerhalb der letzten Woche
  for (let t = nacht(2027, 10, 16); t < nacht(2028, 3, 3); t += 864e5) { await DB().batch([kopf(t)]); await DB().prepare("UPDATE backups SET created_ms = created_ms WHERE id = ''").run(); }
  await backupTick(env as any, nacht(2028, 3, 3));
  const d = await tage(); expect(d.slice(0, 7)).toEqual(['2027-09-30', '2027-10-31', '2027-11-30', '2027-12-31', '2028-01-31', '2028-02-25', '2028-02-26']); expect(d.at(-1)).toBe('2028-03-03');
  await setMonthly(env as any, false); // Ausschalten räumt sofort auf (hier: alles, denn „heute“ liegt davor oder danach)
  await DB().prepare('DELETE FROM backups').run(); await DB().batch([kopf(Date.now() - 40 * 864e5), kopf(Date.now() - 2 * 864e5)]);
  await setMonthly(env as any, true); expect(await tage()).toHaveLength(2); await setMonthly(env as any, false); expect(await tage()).toHaveLength(1);
}, 60000);

it('Zurückspielen macht eine Abbestellung von Einladungen nicht rückgängig', async () => {
  await DB().prepare('DELETE FROM invite_optout').run(); await DB().prepare("INSERT INTO invite_optout (email, created_ms) VALUES ('frueher@example.org', 1)").run();
  const id = await createBackup(env as any, 'hand'); await DB().prepare("INSERT INTO invite_optout (email, created_ms) VALUES ('spaeter@example.org', 2)").run();
  await restoreBackup(env as any, id);
  expect((await DB().prepare('SELECT email FROM invite_optout ORDER BY email').all()).results.map((x: any) => x.email)).toEqual(['frueher@example.org', 'spaeter@example.org']);
});

it('Schalter: nur der Haupt-Admin; der Platzhalter im Datenschutzhinweis folgt der Einstellung', async () => {
  const T = { token }, P = 'admin/sicherung/monatlich';
  expect((await call(P, { on: true })).status).toBe(401);
  const c = (await DB().prepare('SELECT * FROM cons LIMIT 1').first()) as any, s = JSON.parse(((await DB().prepare('SELECT data FROM reg_settings WHERE con_id = ?').bind(c.id).first()) as any)?.data || '{}');
  const text = async (t: string) => DB().prepare('INSERT INTO reg_settings (con_id, data, updated_ms) VALUES (?1, ?2, 1) ON CONFLICT(con_id) DO UPDATE SET data = excluded.data').bind(c.id, JSON.stringify({ ...s, privacyText: t })).run();
  await text('• Sicherungen: Jede Nacht entsteht eine Sicherung der Datenbank, die wir nach 7 Tagen löschen.');
  expect((await call(P, { on: false }, T)).data).toMatchObject({ monthly: false, texts: [] });
  const wert = async (L: 'de' | 'en') => (await privacyValues(env as any, c, s, L))['Löschung Sicherungen'];
  expect(await wert('de')).toBe('nach 7 Tagen');
  expect((await call(P, { on: true }, T)).data).toMatchObject({ monthly: true, keepMonths: 6, texts: [], adjusted: [{ slug: c.slug }] });
  expect([await wert('de'), await wert('en')]).toEqual(['nach 7 Tagen (eine je Monat nach 6 Monaten)', 'after 7 days (one per month after 6 months)']);
  await text('• Sicherungen: …, die wir {Löschung Sicherungen} löschen.'); expect((await call('admin/sicherung', undefined, T)).data.texts).toEqual([]);
});

it('Schalter passt die Datenschutzhinweise an: alter Wortlaut wird Platzhalter, eigene Texte bleiben und werden genannt', async () => {
  const T = { token }, P = 'admin/sicherung/monatlich', MON = new Date().toISOString().slice(0, 7);
  await call(P, { on: false }, T); await DB().prepare('DELETE FROM audit_log').run();
  const de = (await DB().prepare('SELECT id FROM cons LIMIT 1').first() as any).id as string, neu: Record<string, string> = {};
  const davor = (await DB().prepare('SELECT data FROM reg_settings WHERE con_id = ?').bind(de).first() as any).data as string;
  for (const [slug, status] of [['engl', 'active'], ['eigen', 'active'], ['ohne', 'active'], ['alt', 'archived'], ['aus', 'active']]) {
    neu[slug] = 'c-' + slug;
    await DB().prepare('INSERT INTO cons SELECT ' + (await DB().prepare("SELECT group_concat(CASE name WHEN 'id' THEN '?1' WHEN 'slug' THEN '?2' WHEN 'name' THEN '?2' WHEN 'status' THEN '?3' ELSE name END) AS s FROM pragma_table_info('cons')").first() as any).s + ' FROM cons WHERE id = ?4').bind(neu[slug], slug, status, de).run();
  }
  const set = (id: string, privacyText: string, more = {}) => DB().prepare('INSERT INTO reg_settings (con_id, data, updated_ms) VALUES (?1, ?2, 5) ON CONFLICT(con_id) DO UPDATE SET data = excluded.data, updated_ms = 5').bind(id, JSON.stringify({ paymentText: 'bleibt', privacyStand: '2026-01', privacyText, ...more })).run();
  const get = async (id: string) => { const r = await DB().prepare('SELECT data, updated_ms FROM reg_settings WHERE con_id = ?').bind(id).first() as any; return { ...JSON.parse(r.data), at: r.updated_ms }; };
  const satz = 'Vorher.\n• Sicherungen: Jede Nacht entsteht eine Sicherung der Datenbank, die wir nach 7 Tagen löschen. Nachher, nach 7 Tagen.';
  await set(de, satz); await set(neu.engl, 'Backups are deleted after 7 days.\nCookies are deleted after 7 days.'); await set(neu.eigen, 'Unsere Backups heben wir 7 Tage auf.'); await set(neu.ohne, ''); await set(neu.alt, satz); await set(neu.aus, satz, { privacyOff: true });
  const an = (await call(P, { on: true }, T)).data;
  // nur der Satz über Sicherungen ändert sich, alles andere bleibt; „Stand“ nennt den neuen Monat
  expect(await get(de)).toMatchObject({ privacyText: satz.replace('die wir nach 7 Tagen', 'die wir {Löschung Sicherungen}'), privacyStand: MON, paymentText: 'bleibt' });
  expect((await get(neu.engl)).privacyText).toBe('Backups are deleted {Löschung Sicherungen}.\nCookies are deleted after 7 days.');
  expect(await get(neu.eigen)).toMatchObject({ privacyText: 'Unsere Backups heben wir 7 Tage auf.', privacyStand: '2026-01', at: 5 });
  for (const id of [neu.alt, neu.aus]) expect((await get(id)).privacyText).toContain('{Löschung Sicherungen}'); // auch dort richtig, aber nicht genannt
  expect(an.adjusted.map((c: any) => c.slug).sort()).toEqual([C, 'engl'].map(x => x.replace(/^c\/|\/$/g, '')).sort()); expect(an.texts).toEqual([{ slug: 'eigen', name: 'eigen', known: false }]);
  // im Verlauf der Con, dort zurückzunehmen; danach nennt die Seite den Text wieder und passt ihn auf Knopfdruck an
  const h = await DB().prepare("SELECT undo FROM audit_log WHERE con_id = ? AND action LIKE 'Datenschutzhinweis:%'").bind(de).all(); expect(h.results.length).toBe(1);
  expect(JSON.parse((h.results[0] as any).undo).before).toEqual({ 'reg.privacyText': satz, 'reg.privacyStand': '2026-01' });
  const eintrag = (await call(C + 'orga/historie', undefined, T)).data.entries.find((e: any) => e.action.startsWith('Datenschutzhinweis:')); expect(eintrag).toBeTruthy();
  expect(t(eintrag.action, 'en')).toBe('Privacy notice: deletion period for backups updated');
  expect((await call(C + 'orga/historie/wiederherstellen', { id: eintrag.id }, T)).status).toBe(200); expect((await get(de)).privacyText).toBe(satz);
  expect((await call('admin/sicherung', undefined, T)).data.texts).toContainEqual(expect.objectContaining({ known: true }));
  expect((await call(P, { on: true }, T)).data).toMatchObject({ adjusted: [{}], texts: [{ slug: 'eigen' }] });
  // aus: Der Platzhalter nennt von selbst wieder 7 Tage, der Text selbst bleibt
  const vorher = await get(de), aus = (await call(P, { on: false }, T)).data; expect(aus.adjusted.length).toBe(2); expect(aus.texts).toEqual([]); expect((await get(de)).privacyText).toBe(vorher.privacyText);
  await DB().prepare("DELETE FROM cons WHERE id LIKE 'c-%'").run();
  await DB().prepare('UPDATE reg_settings SET data = ? WHERE con_id = ?').bind(davor, de).run();
});

it('Monatssicherungen vergessen Gelöschtes: Anmeldung, Konto, Papierkorb nach 30 Tagen und ganze Cons', async () => {
  await DB().batch(['backups', 'erased', 'trash'].map(t => DB().prepare('DELETE FROM ' + t)));
  const T = { token }; await konten(token, ['Anna', 'Bernd']);
  const reg = async (mail: string, vor: string) => { const r = await call(C + 'anmeldung', { email: mail, inviteOk: false, persons: [person(vor)] }); return { t: r.data.token as string, id: (await DB().prepare('SELECT id FROM registrations WHERE email = ?').bind(mail).first() as any).id as string }; };
  const willi = await reg('willi@example.org', 'Willi'), paula = await reg('paula@example.org', 'Paula'), otto = await reg('otto@example.org', 'Otto');
  const konto = (await DB().prepare('SELECT id, email FROM accounts LIMIT 1').first()) as any;
  // Eintrag, der nur über die Person zu finden ist, und eine Rundmail-Zeile
  const wp = (await DB().prepare('SELECT id, con_id FROM registrants WHERE registration_id = ?').bind(willi.id).first()) as any;
  await DB().batch([DB().prepare("INSERT INTO cook_entries (id, con_id, day, meal, kind, who, name, text, created_ms) VALUES ('ck', ?, '2027-01-01', 'abend', 'kochen', ?, 'Willi Test', 'Chili', 1)").bind(wp.con_id, 'r:' + wp.id)]);
  const now = Date.now(), alt = async (id: string, d: number) => DB().prepare("UPDATE backups SET created_ms = ?, kind = 'auto' WHERE id = ?").bind(now - d * 864e5, id).run();
  const id = await createBackup(env as any, 'auto'); await setMonthly(env as any, true);
  const drin = async (x: string) => n("SELECT COUNT(*) AS n FROM backup_parts WHERE data LIKE '%" + x + "%'");
  for (const x of ['willi@example.org', 'Willi Test', 'paula@example.org', 'otto@example.org', konto.email]) expect(await drin(x), x).toBeGreaterThan(0);
  const zeilen = JSON.parse(((await DB().prepare("SELECT data FROM backup_parts WHERE tbl = 'registrations'").first()) as any).data).length;
  // Willi löscht selbst, Paula löscht die Orga (Papierkorb), das Konto löscht der Admin
  expect((await call(C + 'anmeldung/meine/loeschen', { confirm: 'LÖSCHEN' }, { reg: willi.t })).status).toBe(200);
  await DB().prepare("INSERT INTO trash (id, con_id, label, data, deleted_ms) VALUES (?, ?, 'Paula', '{}', ?)").bind(paula.id, wp.con_id, now - 31 * 864e5).run(); await DB().prepare('DELETE FROM registrations WHERE id = ?').bind(paula.id).run();
  const { deleteAccount } = await import('../src/module/konten/accounts'); await deleteAccount(env as any, konto.id);
  await alt(id, 40); const at = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate(), 2, 2);
  await backupTick(env as any, at);
  for (const x of ['willi@example.org', 'Willi Test', '"Willi"', 'paula@example.org']) expect(await drin(x), x).toBe(0);
  expect(JSON.parse(((await DB().prepare("SELECT data FROM backup_parts WHERE tbl = 'accounts' AND backup_id = ?").bind(id).first()) as any).data).flat()).not.toContain(konto.id);
  expect(await drin('otto@example.org')).toBeGreaterThan(0);
  const rest = JSON.parse(((await DB().prepare("SELECT data FROM backup_parts WHERE tbl = 'registrations' AND backup_id = ?").bind(id).first()) as any).data); expect(rest).toHaveLength(zeilen - 2);
  // Zurückspielen geht weiter und bringt nur zurück, was nicht gelöscht wurde
  await DB().prepare('DELETE FROM registrations WHERE id = ?').bind(otto.id).run(); await restoreBackup(env as any, id);
  expect((await DB().prepare("SELECT email FROM registrations WHERE email IN ('willi@example.org', 'paula@example.org', 'otto@example.org')").all()).results).toEqual([{ email: 'otto@example.org' }]);
  expect(await n("SELECT COUNT(*) AS n FROM cook_entries WHERE id = 'ck'")).toBe(0); expect((await DB().prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
  // Con gelöscht: solange eine tägliche Sicherung sie kennt, bleibt auch die monatliche; danach fällt sie weg
  await call('cons/delete', { slug: 'qa-con', confirm: 'qa-con' }, T); await DB().prepare('DELETE FROM cons').run();
  const monat = () => n(`SELECT COUNT(*) AS n FROM backups WHERE id = '${id}'`); expect(await monat()).toBe(1);
  await backupTick(env as any, at + 864e5); expect(await monat()).toBe(1);
  await DB().prepare('DELETE FROM backups WHERE id != ?').bind(id).run(); await createBackup(env as any, 'auto', at + 2 * 864e5 - 25 * 36e5); await backupTick(env as any, at + 2 * 864e5); expect(await monat()).toBe(0);
}, 60000);
