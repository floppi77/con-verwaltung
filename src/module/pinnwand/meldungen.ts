/*
 * Beiträge melden und Datenschutz-Beschwerden: Meldung annehmen, bestätigen, entscheiden und begründen.
 * Aufbau nach Art. 14, 16 und 17 DSA (EU) sowie den Beschwerdewegen in Großbritannien (Online Safety Act 2023, s. 164A Data Protection Act 2018).
 * Es entscheidet immer ein Mensch; die App entfernt nichts von selbst.
 */
import type { Env } from '../../env';
import { ApiError, json, readBody } from '../../http';
import { type ConRow, bump, logStmt, personOf, requireOrga, settingsOf, viewerOk } from '../../con';
import { multiline } from '../../rules';
import { attempt, clientIp } from '../../lock';
import { EMAIL, mailBudget, mailCfg, sendMail } from '../../mail';
import { type Lang, defaultLang, keep, langOf } from '../../i18n/i18n';
import { isDemo } from '../../demo/demo-basis';
import { contactAddress } from '../../kontakt';
import { rules } from '../../land';
import { setStatus } from './tables';
import { reportPush } from './push-orga';

const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
export const KINDS = ['table', 'chat', 'dm', 'market', 'marketmsg', 'game', 'other', 'privacy'] as const;
type Kind = typeof KINDS[number];
export const REASONS = ['beleidigung', 'hass', 'jugend', 'intim', 'privat', 'betrug', 'spam', 'sonst', 'datenschutz'] as const;
const RULES_MAX = 4000;
/** Intime Bilder ohne Zustimmung: spätestens nach 48 Stunden weg (GB: Online Safety Act s. 10(3A), USA: TAKE IT DOWN Act sec. 3). Die App zeigt die Frist in allen Ländern. */
const INTIM_MS = 48 * 36e5;
/** Entschiedene Meldungen bleiben ein halbes Jahr nachvollziehbar (Rückfragen, Einspruch), dann löscht die App sie. */
export const KEEP_DAYS = 180;
interface Target { excerpt: string; place: string; authorId: string | null; authorName: string }
interface Report { id: string; con_id: string; kind: Kind; target_id: string | null; excerpt: string; place: string; author_id: string | null; author_name: string; reason: string; text: string;
  reporter_name: string; reporter_email: string; lang: Lang; status: string; decision: string; statement: string; decided_by: string; created_ms: number; ack_ms: number | null; decided_ms: number | null }

/** Regeln und Kontaktstelle dieser Con (Verwaltung › Rechtliches). */
export const boardRules = (con: ConRow): { text: string; contact: string } => {
  const r = (settingsOf(con) as unknown as { boardRules?: { text?: unknown; contact?: unknown } }).boardRules;
  return { text: typeof r?.text === 'string' ? r.text : '', contact: typeof r?.contact === 'string' ? r.contact : '' };
};

/** Den gemeldeten Beitrag laden – nur, wenn die meldende Person ihn auch sehen darf. */
async function loadTarget(req: Request, env: Env, con: ConRow, kind: Kind, id: string): Promise<Target> {
  const gone = 'Diesen Beitrag gibt es nicht mehr.', row = <T>(sql: string, ...v: unknown[]) => env.DB.prepare(sql).bind(...v).first<T>();
  if (kind === 'chat' || kind === 'dm' || kind === 'marketmsg') {
    const p = (await personOf(req, env, con))!;
    if (kind === 'chat') {
      const m = await row<{ text: string; game: string; person_id: string; name: string; ok: number }>(`SELECT m.text, t.game, m.person_id, pe.name,
          (t.host_id = ?3 OR t.explainer_id = ?3 OR EXISTS (SELECT 1 FROM seats s WHERE s.table_id = t.id AND s.person_id = ?3 AND s.kind = 'player')) AS ok
        FROM table_messages m JOIN game_tables t ON t.id = m.table_id JOIN people pe ON pe.id = m.person_id WHERE m.id = ?1 AND t.con_id = ?2`, id, con.id, p.id);
      if (!m || !m.ok) fail(404, gone);
      if (m!.person_id === p.id) fail(400, 'Das ist deine eigene Nachricht.');
      return { excerpt: m!.text, place: m!.game, authorId: m!.person_id, authorName: m!.name };
    }
    if (kind === 'dm') {
      const m = await row<{ text: string; topic: string; from_id: string; name: string }>(`SELECT d.text, d.topic, d.from_id, pe.name FROM direct_messages d JOIN people pe ON pe.id = d.from_id
        WHERE d.id = ? AND d.con_id = ? AND d.to_id = ?`, id, con.id, p.id);
      if (!m) fail(404, gone);
      return { excerpt: m!.text, place: m!.topic, authorId: m!.from_id, authorName: m!.name };
    }
    const m = await row<{ text: string; title: string; from_id: string; name: string }>(`SELECT mm.text, i.title, mm.from_id, pe.name FROM market_messages mm JOIN market_items i ON i.id = mm.item_id
      JOIN people pe ON pe.id = mm.from_id WHERE mm.id = ?1 AND i.con_id = ?2 AND mm.from_id != ?3 AND (mm.buyer_id = ?3 OR i.seller_id = ?3)`, id, con.id, p.id);
    if (!m) fail(404, gone);
    return { excerpt: m!.text, place: m!.title, authorId: m!.from_id, authorName: m!.name };
  }
  if (!(await viewerOk(req, env, con))) fail(401, 'Bitte zuerst anmelden.');
  if (kind === 'table') {
    const t = await row<{ game: string; description: string; extra: string; extra2: string; extra3: string; day: string; clock: string; host_id: string; name: string }>(`SELECT t.*, pe.name FROM game_tables t
      JOIN people pe ON pe.id = t.host_id WHERE t.id = ? AND t.con_id = ? AND t.status != 'deleted'`, id, con.id);
    if (!t) fail(404, gone);
    return { excerpt: [t!.game, t!.description, t!.extra, t!.extra2, t!.extra3].filter(Boolean).join('\n'), place: t!.day.slice(8) + '.' + t!.day.slice(5, 7) + '., ' + t!.clock, authorId: t!.host_id, authorName: t!.name };
  }
  if (kind === 'market') {
    const i = await row<{ title: string; note: string; price: string; seller_id: string; name: string }>('SELECT i.*, pe.name FROM market_items i JOIN people pe ON pe.id = i.seller_id WHERE i.id = ? AND i.con_id = ?', id, con.id);
    if (!i) fail(404, gone);
    return { excerpt: [i!.title, i!.price, i!.note].filter(Boolean).join('\n'), place: '', authorId: i!.seller_id, authorName: i!.name };
  }
  const g = await row<{ title: string; note: string; person_id: string; name: string }>('SELECT g.*, pe.name FROM brought_games g JOIN people pe ON pe.id = g.person_id WHERE g.id = ? AND g.con_id = ?', id, con.id);
  if (!g) fail(404, gone);
  return { excerpt: [g!.title, g!.note].filter(Boolean).join('\n'), place: '', authorId: g!.person_id, authorName: g!.name };
}

/** GET regeln: Regeln, Kontaktstelle und ob es eine Kontaktseite gibt (öffentlich – auch ohne Zugang zur Pinnwand). */
export const rulesGet = async (_req: Request, _env: Env, con: ConRow) => json(boardRules(con));

/** POST melden { kind, targetId, reason, text, name, email, sure } */
export async function report(req: Request, env: Env, con: ConRow) {
  const b = await readBody(req), kind = String(b.kind ?? '') as Kind;
  if (!KINDS.includes(kind)) fail(400, 'Ungültige Aktion.');
  const privacy = kind === 'privacy', free = privacy || kind === 'other';
  const reason = privacy ? 'datenschutz' : String(b.reason ?? '');
  if (!(REASONS as readonly string[]).includes(reason) || (!privacy && reason === 'datenschutz')) fail(400, 'Bitte einen Grund auswählen.');
  const text = multiline(b.text, 2000).trim(), name = String(b.name ?? '').replace(/\s+/g, ' ').trim(), email = String(b.email ?? '').trim();
  if (!text && (free || reason === 'sonst')) fail(400, 'Bitte kurz beschreiben, worum es geht.');
  if (name.length > 80) fail(400, 'Der Name ist zu lang (höchstens 80 Zeichen).');
  if (email && (!EMAIL.test(email) || email.length > 200)) fail(400, 'Bitte eine gültige E-Mail-Adresse angeben.');
  if (privacy && !email) fail(400, 'Bitte eine E-Mail-Adresse angeben – sonst können wir dir nicht antworten.');
  if (!privacy && b.sure !== true) fail(400, 'Bitte bestätigen, dass deine Angaben nach bestem Wissen stimmen.');
  const t: Target = free ? { excerpt: '', place: '', authorId: null, authorName: '' } : await loadTarget(req, env, con, kind, String(b.targetId ?? ''));
  await attempt(env, 'melden:' + clientIp(req), 10, 36e5, 'Von diesem Anschluss kamen gerade schon viele Meldungen. Bitte in einer Stunde noch einmal versuchen oder die Orga direkt ansprechen.');
  const id = crypto.randomUUID(), now = Date.now(), L = await langOf(req, env);
  const before = await env.DB.prepare("SELECT COUNT(*) AS n FROM reports WHERE con_id = ? AND status = 'open' AND created_ms > ?").bind(con.id, now - 36e5).first<{ n: number }>();
  await env.DB.prepare(`INSERT INTO reports (id, con_id, kind, target_id, excerpt, place, author_id, author_name, reason, text, reporter_name, reporter_email, lang, created_ms)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, con.id, kind, free ? null : String(b.targetId), t.excerpt.slice(0, 1500), t.place.slice(0, 120), t.authorId, t.authorName, reason, text, name, email, L, now).run();
  // Die Meldung selbst ist gespeichert; Push und Mails sind Zugabe und dürfen sie nicht scheitern lassen
  await reportPush(env, con, id, privacy, reason === 'intim');
  const ready = !isDemo(env) && !!(await mailCfg(env)), origin = new URL(req.url).origin;
  let mailed = false;
  if (ready && email && (await mailBudget(env)) > 0) {
    // Kein Text aus der Meldung in dieser Mail: Sonst ließe sich darüber Beliebiges an fremde Adressen schicken
    mailed = await sendMail(env, { kind: 'sonstige', con: con.id }, email, (privacy ? 'Deine Beschwerde ist eingegangen – ' : 'Deine Meldung ist eingegangen – ') + keep(con.name),
      'Hallo,\n\n' + (privacy ? 'deine Datenschutz-Beschwerde zu „' : 'deine Meldung zu „') + keep(con.name) + '“ ist am ' + keep(dayOf(now, con, L)) + ' eingegangen (Nummer ' + keep(refOf(id)) + ').\n\n' +
      'Ein Mensch aus der Orga prüft sie. Das Ergebnis bekommst du an diese Adresse.\n\nDu hast nichts gemeldet? Dann kannst du diese Mail ignorieren.', L).then(() => true, e => { console.error('melden', e); return false; });
    if (mailed) await env.DB.prepare('UPDATE reports SET ack_ms = ? WHERE id = ?').bind(Date.now(), id).run();
  }
  const intim = reason === 'intim', admin = ready && (intim || !(before?.n)) ? await contactAddress(env) : '';
  if (admin && (await mailBudget(env)) > 0) {
    await sendMail(env, { kind: 'sonstige', con: con.id }, admin, (privacy ? 'Neue Datenschutz-Beschwerde – ' : intim ? 'Dringend: Meldung zu intimen Bildern – ' : 'Neue Meldung auf der Pinnwand – ') + keep(con.name),
      'Es gibt eine neue ' + (privacy ? 'Datenschutz-Beschwerde' : 'Meldung zu einem Beitrag') + '. ' + (intim ? 'Es geht um intime Bilder ohne Zustimmung. Bitte sofort ansehen, spätestens nach 48 Stunden müssen sie entfernt sein:\n' : 'Bitte prüfe sie bald:\n') + keep(origin + '/c/' + con.slug + '/verwaltung#meldungen') +
      '\n\nWeitere Meldungen innerhalb der nächsten Stunde kommen ohne eigene Mail.', await defaultLang(env)).catch(e => console.error('melden', e));
  }
  return json({ ok: true, ref: refOf(id), mailed }, 201);
}
const refOf = (id: string) => id.slice(0, 8).toUpperCase();
const dayOf = (ms: number, con: ConRow, L: Lang) => new Date(ms).toLocaleDateString(L === 'en' ? 'en-GB' : 'de-DE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: con.time_zone || 'Europe/Berlin' });

/* ---------- Orga ---------- */
/** Datenschutz-Beschwerden bearbeiten nur Admins; gemeldete Beiträge auch die Orga vor Ort. */
const seeable = (admin: boolean) => admin ? '' : " AND kind != 'privacy'";
/** Offene Meldungen für „Zu erledigen“; late: Datenschutz-Beschwerden ohne Eingangsbestätigung, deren Frist dafür bald endet (Großbritannien: 30 Tage). */
export async function openCount(env: Env, con: ConRow, admin: boolean) {
  const { results } = await env.DB.prepare("SELECT kind, reason, created_ms, ack_ms FROM reports WHERE con_id = ? AND status = 'open'" + seeable(admin)).bind(con.id).all<{ kind: string; reason: string; created_ms: number; ack_ms: number | null }>();
  const days = rules().replyDays, privacy = results.filter(r => r.kind === 'privacy');
  return { intim: results.filter(r => r.reason === 'intim').length, posts: results.length - privacy.length, privacy: privacy.length, late: days ? privacy.filter(r => !r.ack_ms && Date.now() > r.created_ms + (days - 7) * 864e5).length : 0 };
}
export async function reports(req: Request, env: Env, con: ConRow) {
  const { admin } = await requireOrga(req, env, con);
  await env.DB.prepare("DELETE FROM reports WHERE status = 'done' AND decided_ms < ?").bind(Date.now() - KEEP_DAYS * 864e5).run();
  const { results } = await env.DB.prepare("SELECT * FROM reports WHERE con_id = ?" + seeable(admin) + " ORDER BY status = 'done', status = 'open' AND reason != 'intim', CASE WHEN status = 'open' THEN created_ms ELSE -decided_ms END LIMIT 200").bind(con.id).all<Report>();
  const days = rules().replyDays;
  return json({ admin, mailReady: !isDemo(env) && !!(await mailCfg(env)), rules: !!boardRules(con).text,
    list: results.map(r => ({ id: r.id, ref: refOf(r.id), kind: r.kind, excerpt: r.excerpt, place: r.place, author: r.author_name, reason: r.reason, text: r.text, name: r.reporter_name, email: r.reporter_email,
      open: r.status === 'open', decision: r.decision, statement: r.statement, by: r.decided_by, atMs: r.created_ms, decidedMs: r.decided_ms, dueMs: r.kind === 'privacy' && days && r.status === 'open' && !r.ack_ms ? r.created_ms + days * 864e5 : null,
      removeByMs: r.reason === 'intim' && r.status === 'open' ? r.created_ms + INTIM_MS : null })) });
}
/** Adresse der Person hinter einem Beitrag: aus der Anmeldung zu dieser Con, sonst aus dem Konto. */
const mailOf = (env: Env, con: ConRow, personId: string | null) => personId ? env.DB.prepare(`SELECT COALESCE(NULLIF((SELECT r.email FROM registrants r WHERE r.person_id = p.id AND r.email != '' LIMIT 1), ''),
    (SELECT g.email FROM registrants r JOIN registrations g ON g.id = r.registration_id WHERE r.person_id = p.id AND r.sort = 0 AND g.status != 'purged' LIMIT 1),
    (SELECT a.email FROM accounts a WHERE a.id = p.account_id)) AS email FROM people p WHERE p.id = ? AND p.con_id = ?`).bind(personId, con.id).first<string>('email') : Promise.resolve(null);

async function removeTarget(req: Request, env: Env, con: ConRow, r: Report) {
  const id = r.target_id || '', del = (sql: string) => env.DB.prepare(sql).bind(id, con.id);
  if (r.kind === 'table') { // wie „Partie löschen“: Mitspielende bekommen Bescheid
    const there = await env.DB.prepare("SELECT 1 AS x FROM game_tables WHERE id = ? AND con_id = ? AND status != 'deleted'").bind(id, con.id).first();
    if (there) await setStatus(new Request(req.url, { method: 'POST', headers: req.headers, body: JSON.stringify({ status: 'deleted' }) }), env, con, id);
    return;
  }
  const sql: Partial<Record<Kind, string>> = { chat: 'DELETE FROM table_messages WHERE id = ? AND table_id IN (SELECT id FROM game_tables WHERE con_id = ?)', dm: 'DELETE FROM direct_messages WHERE id = ? AND con_id = ?',
    marketmsg: 'DELETE FROM market_messages WHERE id = ? AND item_id IN (SELECT id FROM market_items WHERE con_id = ?)', market: 'DELETE FROM market_items WHERE id = ? AND con_id = ?', game: 'DELETE FROM brought_games WHERE id = ? AND con_id = ?' };
  if (!sql[r.kind]) fail(400, 'Hier gibt es keinen Beitrag zum Entfernen.');
  await env.DB.batch([del(sql[r.kind]!), bump(env, con.id)]);
}

/** POST orga/meldungen { id, action: 'remove' | 'keep' | 'answer', statement } – Begründung ist Pflicht (Art. 17 DSA). */
export async function decideReport(req: Request, env: Env, con: ConRow) {
  const who = await requireOrga(req, env, con), b = await readBody(req), action = String(b.action ?? '');
  const r = await env.DB.prepare('SELECT * FROM reports WHERE id = ? AND con_id = ?').bind(String(b.id ?? ''), con.id).first<Report>();
  if (!r || (r.kind === 'privacy' && !who.admin)) fail(404, 'Diese Meldung gibt es nicht mehr.');
  if (r!.status !== 'open') fail(409, 'Über diese Meldung ist schon entschieden.');
  const free = r!.kind === 'privacy' || r!.kind === 'other';
  if (free ? action !== 'answer' : action !== 'remove' && action !== 'keep') fail(400, 'Ungültige Aktion.');
  const statement = multiline(b.statement, 1500).trim();
  if (statement.length < 5) fail(400, free ? 'Bitte eine Antwort schreiben.' : 'Bitte die Entscheidung kurz begründen – die Begründung geht an die Beteiligten.');
  const now = Date.now(), by = who.admin ? 'Admin' : 'Orga', decision = action === 'remove' ? 'removed' : action === 'keep' ? 'kept' : 'answered';
  // Erst die Meldung beanspruchen (zwei Personen gleichzeitig), dann entfernen
  const claim = await env.DB.prepare("UPDATE reports SET status = 'done', decision = ?, statement = ?, decided_by = ?, decided_ms = ? WHERE id = ? AND status = 'open'").bind(decision, statement, by, now, r!.id).run();
  if (!claim.meta.changes) fail(409, 'Über diese Meldung ist schon entschieden.');
  try { if (action === 'remove') await removeTarget(req, env, con, r!); }
  catch (e) { await env.DB.prepare("UPDATE reports SET status = 'open', decision = '', statement = '', decided_by = '', decided_ms = NULL WHERE id = ?").bind(r!.id).run(); throw e; }
  await logStmt(env, { con: con.id, action: action === 'remove' ? 'meldung-entfernt' : action === 'keep' ? 'meldung-behalten' : 'meldung-beantwortet', person: r!.author_name, actor: by, details: refOf(r!.id) }).run();
  // Bescheid an beide Seiten, jeweils mit Begründung und Hinweis auf den nächsten Schritt
  const ready = !isDemo(env) && !!(await mailCfg(env)), contact = boardRules(con).contact, again = '\n\nBist du damit nicht einverstanden? Dann schreib uns' + (contact ? ': ' + keep(contact) : ' über die Kontaktseite') + '. Der Rechtsweg steht dir außerdem offen.';
  const send = async (to: string, subject: string, text: string, L: Lang) => ready && to && (await mailBudget(env)) > 0 ? sendMail(env, { kind: 'sonstige', con: con.id }, to, subject, text, L).then(() => true, e => { console.error('melden', e); return false; }) : false;
  const quote = r!.excerpt ? '\n\nEs geht um:\n„' + keep(r!.excerpt.slice(0, 600)) + '“' : '';
  const reporter = await send(r!.reporter_email, (free ? 'Antwort auf deine Nachricht – ' : 'Entscheidung zu deiner Meldung – ') + keep(con.name),
    'Hallo,\n\n' + (free ? 'zu deiner Nachricht ' + keep(refOf(r!.id)) + ' vom ' + keep(dayOf(r!.created_ms, con, r!.lang)) + ':' : 'wir haben deine Meldung ' + keep(refOf(r!.id)) + ' geprüft. ' + (action === 'remove' ? 'Der Beitrag ist entfernt.' : 'Der Beitrag bleibt stehen.')) + '\n\n' + keep(statement) + again, r!.lang);
  const author = action === 'remove' ? await mailOf(env, con, r!.author_id) : null, L = await defaultLang(env);
  const told = action === 'remove' ? await send(author || '', 'Dein Beitrag wurde entfernt – ' + keep(con.name),
    'Hallo ' + keep(r!.author_name) + ',\n\ndie Orga hat einen Beitrag von dir auf der Pinnwand entfernt. Jemand hatte ihn gemeldet, ein Mensch aus der Orga hat entschieden.' + quote + '\n\nBegründung:\n' + keep(statement) + again, L) : false;
  return json({ ok: true, reporter, author: told, authorName: r!.author_name, needsTalk: action === 'remove' && !told });
}

/** Regeln und Kontaktstelle (nur Admins, siehe guardPlanning). */
export async function rulesSave(req: Request, env: Env, con: ConRow) {
  const b = await readBody(req), text = multiline(b.text, RULES_MAX + 1).trim(), contact = multiline(b.contact, 301).trim();
  if (text.length > RULES_MAX) fail(400, 'Die Regeln sind zu lang (höchstens ' + RULES_MAX + ' Zeichen).');
  if (contact.length > 300) fail(400, 'Die Kontaktstelle ist zu lang (höchstens 300 Zeichen).');
  await env.DB.batch([
    env.DB.prepare("UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.boardRules', json(?)), rev = rev + 1 WHERE id = ?").bind(JSON.stringify({ text, contact }), con.id),
    logStmt(env, { con: con.id, action: 'regeln-geaendert', actor: 'Admin' })]);
  return json({ text, contact });
}
