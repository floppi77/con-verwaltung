import type { Env } from './env';
import { ApiError, json, readBody } from './http';
import { type ConRow, requireOrga } from './con';
import { line, multiline } from './rules';
import { EMAIL, mailBudget, mailCfg, mailLeft, sendMail } from './mail';
import { euro, loadRegSettings } from './registration';
import { MAIL_RESERVE } from './invites';

/**
 * Rundmail der Orga an angemeldete Teilnehmende einer Con (je Anmeldung eine Mail an die Anmelde-Adresse).
 * Versand über eine Warteschlange in kleinen Portionen; was heute nicht mehr geht, folgt automatisch an den nächsten Tagen.
 * Platzhalter: {vorname} {nummer} {betrag} – werden beim Versand aus der aktuellen Anmeldung gefüllt.
 */
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
export const MAILING_BATCH = 10;
const STALE_MS = 10 * 60e3, MAX_TRIES = 3, MAX_RECIPIENTS = 1000;
export const AUDIENCES = {
  confirmed: 'Alle Angemeldeten',
  unpaid: 'Angemeldete, die noch nicht bezahlt haben',
  waitlist: 'Warteliste',
  all: 'Angemeldete und Warteliste',
} as const;
type Audience = keyof typeof AUDIENCES;

interface Reg { id: string; email: string; status: string; ref_no: number; amount: number; amount_override: number | null; paid_ms: number | null }
const inAudience = (r: Reg, a: Audience) =>
  a === 'confirmed' ? r.status === 'confirmed'
  : a === 'waitlist' ? r.status === 'waitlist'
  : a === 'all' ? r.status === 'confirmed' || r.status === 'waitlist'
  : r.status === 'confirmed' && !r.paid_ms && (r.amount_override ?? r.amount) > 0;
const regsOf = async (env: Env, con: ConRow) =>
  (await env.DB.prepare("SELECT id, email, status, ref_no, amount, amount_override, paid_ms FROM registrations WHERE con_id = ? AND status IN ('confirmed', 'waitlist')").bind(con.id).all<Reg>()).results;

/** Orga: Empfängerzahlen je Auswahl, Versandlage, bisherige Rundmails mit Fortschritt. */
export async function mailingOverview(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const regs = await regsOf(env, con);
  const counts = Object.fromEntries((Object.keys(AUDIENCES) as Audience[]).map(a => [a, new Set(regs.filter(r => inAudience(r, a)).map(r => r.email)).size]));
  const { results } = await env.DB.prepare(`SELECT m.id, m.subject, m.audience, m.created_ms,
      SUM(r.status = 'sent') AS sent, SUM(r.status IN ('queued', 'sending')) AS waiting, SUM(r.status = 'failed') AS failed, SUM(r.status = 'skipped') AS skipped, COUNT(r.id) AS total
    FROM mailings m LEFT JOIN mailing_recipients r ON r.mailing_id = m.id WHERE m.con_id = ? GROUP BY m.id ORDER BY m.created_ms DESC LIMIT 30`).bind(con.id)
    .all<{ id: string; subject: string; audience: string; created_ms: number; sent: number; waiting: number; failed: number; skipped: number; total: number }>();
  return json({
    mailReady: !!(await mailCfg(env)), left: Math.max(0, (await mailLeft(env)) - MAIL_RESERVE), audiences: AUDIENCES, counts,
    mailings: results.map(m => ({ id: m.id, subject: m.subject, audience: m.audience, createdMs: m.created_ms, total: m.total, sent: m.sent || 0, waiting: m.waiting || 0, failed: m.failed || 0, skipped: m.skipped || 0 })),
  });
}

function input(b: Record<string, unknown>) {
  const subject = line(b.subject, 120, 'einen Betreff');
  const body = multiline(b.body, 8000);
  if (!body.trim()) fail(400, 'Bitte einen Text schreiben.');
  const audience = String(b.audience ?? '') as Audience;
  if (!(audience in AUDIENCES)) fail(400, 'Bitte auswählen, wer die Rundmail bekommt.');
  return { subject, body, audience };
}

/** Rundmail anlegen: Empfänger einreihen (je Adresse einmal) und gleich eine erste Portion verschicken. */
export async function mailingCreate(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  if (!(await mailCfg(env))) fail(503, 'Der E-Mail-Versand ist noch nicht eingerichtet: Startseite der Con-Verwaltung (als Admin) › „E-Mail-Versand einrichten“.');
  const m = input(await readBody(req));
  const seen = new Set<string>(), to = (await regsOf(env, con)).filter(r => inAudience(r, m.audience) && !seen.has(r.email) && !!seen.add(r.email));
  if (!to.length) fail(409, 'Für diese Auswahl gibt es keine Empfänger.');
  if (to.length > MAX_RECIPIENTS) fail(409, 'Höchstens ' + MAX_RECIPIENTS + ' Empfänger je Rundmail.');
  const id = crypto.randomUUID(), now = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO mailings (id, con_id, subject, body, audience, origin, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, con.id, m.subject, m.body, m.audience, new URL(req.url).origin, now),
    ...to.map((r, i) => env.DB.prepare('INSERT INTO mailing_recipients (id, mailing_id, con_id, registration_id, email, created_ms) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(crypto.randomUUID(), id, con.id, r.id, r.email, now + i)),
  ]);
  const sent = await processMailings(env, MAILING_BATCH);
  return json({ ok: true, id, recipients: to.length, ...sent }, 201);
}

/** Probemail an eine Adresse (Platzhalter mit Beispielwerten). */
export async function mailingTest(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const b = await readBody(req), m = input(b), to = String(b.to ?? '').trim().toLowerCase();
  if (!EMAIL.test(to)) fail(400, 'Bitte eine gültige E-Mail-Adresse für die Probe eingeben.');
  if ((await mailBudget(env)) <= 0) fail(429, 'Das Tageskontingent für Mails ist aufgebraucht. Bitte morgen noch einmal.');
  const s = await loadRegSettings(env, con);
  await sendMail(env, to, '[Probe] ' + m.subject, fill(m.body, { vorname: 'Anna', nummer: (s.refPrefix ? s.refPrefix + '-' : '') + '0042', betrag: euro(4200) }) + footer(con, new URL(req.url).origin));
  return json({ ok: true });
}

export async function mailingSendNow(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  return json({ ok: true, ...(await processMailings(env, MAILING_BATCH)) });
}

const fill = (t: string, v: Record<string, string>) => t.replace(/\{(vorname|nummer|betrag)\}/gi, (_, k: string) => v[k.toLowerCase()] ?? '');
const footer = (con: ConRow, origin: string) => '\n\n—\n' + con.name + '\nDu bekommst diese Mail, weil du dich für ' + con.name + ' angemeldet hast. Deine Anmeldung ansehen oder ändern: über den persönlichen Link aus deiner Bestätigungsmail (' + origin + '/c/' + con.slug + '/anmeldung).';

/**
 * Warteschlange abarbeiten (alle Cons, wie bei den Einladungen). Vor jeder Mail wird geprüft, ob die Anmeldung noch
 * zur Auswahl passt (z. B. inzwischen storniert oder bezahlt) – dann wird sie übersprungen.
 */
export async function processMailings(env: Env, max = MAILING_BATCH): Promise<{ sent: number; skipped: number; failed: number; left: number }> {
  const res = { sent: 0, skipped: 0, failed: 0, left: 0 };
  if (!(await mailCfg(env))) return res;
  const room = Math.min(max, (await mailLeft(env)) - MAIL_RESERVE);
  if (room > 0) {
    const claim = crypto.randomUUID(), now = Date.now();
    const rows = (await env.DB.prepare(`UPDATE mailing_recipients SET status = 'sending', claim_id = ?1, claim_ms = ?2
        WHERE id IN (SELECT id FROM mailing_recipients WHERE status = 'queued' OR (status = 'sending' AND claim_ms < ?3) ORDER BY created_ms LIMIT ?4)
        RETURNING *`).bind(claim, now, now - STALE_MS, room).all<{ id: string; mailing_id: string; con_id: string; registration_id: string; email: string; tries: number }>()).results;
    const mailings = new Map<string, { subject: string; body: string; audience: Audience; origin: string } | null>(), cons = new Map<string, ConRow | null>();
    for (const r of rows) {
      const done = (st: string, extra = '', ...vals: unknown[]) => env.DB.prepare(`UPDATE mailing_recipients SET status = ?, claim_id = NULL${extra} WHERE id = ? AND claim_id = ?`).bind(st, ...vals, r.id, claim).run();
      if (!mailings.has(r.mailing_id)) mailings.set(r.mailing_id, await env.DB.prepare('SELECT subject, body, audience, origin FROM mailings WHERE id = ?').bind(r.mailing_id).first());
      if (!cons.has(r.con_id)) cons.set(r.con_id, await env.DB.prepare('SELECT * FROM cons WHERE id = ?').bind(r.con_id).first<ConRow>());
      const m = mailings.get(r.mailing_id), con = cons.get(r.con_id);
      const reg = await env.DB.prepare('SELECT id, email, status, ref_no, amount, amount_override, paid_ms FROM registrations WHERE id = ?').bind(r.registration_id).first<Reg>();
      if (!m || !con || !reg || !inAudience(reg, m.audience)) { await done('skipped'); res.skipped++; continue; }
      if ((await mailBudget(env)) <= 0) { await done('queued'); break; }
      const s = await loadRegSettings(env, con);
      const first = await env.DB.prepare('SELECT first_name FROM registrants WHERE registration_id = ? ORDER BY sort LIMIT 1').bind(reg.id).first<{ first_name: string }>();
      const text = fill(m.body, { vorname: first?.first_name || '', nummer: (s.refPrefix ? s.refPrefix + '-' : '') + String(reg.ref_no).padStart(4, '0'), betrag: euro(reg.amount_override ?? reg.amount) });
      try {
        await sendMail(env, reg.email, m.subject, text + footer(con, m.origin));
        await done('sent', ', sent_ms = ?, tries = tries + 1', Date.now()); res.sent++;
      } catch (e) {
        console.error('rundmail', e);
        await done(r.tries + 1 >= MAX_TRIES ? 'failed' : 'queued', ', tries = tries + 1'); res.failed++;
      }
    }
  }
  res.left = (await env.DB.prepare("SELECT COUNT(*) AS n FROM mailing_recipients WHERE status IN ('queued', 'sending')").first<{ n: number }>())?.n || 0;
  return res;
}
