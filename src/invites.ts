import type { Env } from './env';
import { ApiError, json, readBody } from './http';
import { type ConRow, orgaOf } from './con';
import { multiline } from './rules';
import { randomToken, sha256Hex } from './crypto';
import { mailBudget, mailCfg, mailLeft, sendMail } from './mail';
import { loadRegSettings } from './registration';
import { stateOf } from './signup';

/**
 * Phase 9d: Einladungen an Teilnehmende früherer Cons.
 * - Nur der Admin der Instanz (ein Orga-Link gilt nur für eine Con und darf keine fremden Adressen sehen).
 * - Nur Hauptanmeldende, die „zu künftigen Cons einladen“ angehakt haben; nie Begleitpersonen, nie Pinnwand-Adressen.
 * - Versand über eine Warteschlange in kleinen Portionen (Mail-Relay ca. 100/Tag, Free-Plan: wenige Unteranfragen
 *   je Aufruf); ein Rest an Mails bleibt für Bestätigungen, PIN-Links und Nachrücken frei.
 * - Abmelden nur per Knopf auf der Seite (POST), nie durch bloßes Öffnen eines Links.
 */
const fail = (status: number, msg: string, data?: Record<string, unknown>): never => { throw new ApiError(status, msg, data); };
export const INVITE_BATCH = 10;     // Mails je Aufruf (jede Mail kostet bis zu zwei Unteranfragen)
export const MAIL_RESERVE = 20;     // so viele Mails am Tag bleiben für alles andere frei
const STALE_MS = 10 * 60e3;         // hängengebliebener Versand wird nach 10 Minuten neu versucht
const MAX_TRIES = 3;

async function requireAdmin(req: Request, env: Env, con: ConRow) {
  if (!(await orgaOf(req, env, con)).admin) fail(403, 'Einladungen verschickt nur der Admin – dafür werden Adressen anderer Cons gebraucht.');
}

/** Wer aus einer anderen Con eingeladen werden darf (noch nicht eingeladen, nicht angemeldet, nicht abgemeldet). */
async function candidates(env: Env, con: ConRow, fromId: string) {
  return (await env.DB.prepare(`
    SELECT r.email, r.id AS reg_id, MIN(r.created_ms) AS first_ms FROM registrations r
    WHERE r.con_id = ?1 AND r.invite_ok = 1 AND r.status IN ('confirmed', 'waitlist')
      AND r.email NOT IN (SELECT email FROM invite_optout)
      AND r.email NOT IN (SELECT email FROM invites WHERE con_id = ?2)
      AND r.email NOT IN (SELECT email FROM registrations WHERE con_id = ?2 AND status != 'cancelled')
    GROUP BY r.email`).bind(fromId, con.id).all<{ email: string; reg_id: string }>()).results;
}

/** Admin: Quellen, Stand der Einladungen, Versandlage. */
export async function inviteOverview(req: Request, env: Env, con: ConRow) {
  await requireAdmin(req, env, con);
  const cons = (await env.DB.prepare('SELECT id, slug, name, first_day, last_day FROM cons WHERE id != ? ORDER BY first_day DESC').bind(con.id).all<{ id: string; slug: string; name: string; first_day: string; last_day: string }>()).results;
  const sources = [];
  for (const c of cons) {
    const n = (await candidates(env, con, c.id)).length;
    const all = await env.DB.prepare(`SELECT COUNT(DISTINCT email) AS n FROM registrations WHERE con_id = ? AND invite_ok = 1 AND status IN ('confirmed', 'waitlist')`).bind(c.id).first<{ n: number }>();
    if (all?.n) sources.push({ slug: c.slug, name: c.name, firstDay: c.first_day, lastDay: c.last_day, consented: all.n, open: n });
  }
  const list = (await env.DB.prepare(`SELECT i.email, i.persons, i.status, i.created_ms, i.sent_ms, i.tries,
      EXISTS (SELECT 1 FROM registrations r WHERE r.con_id = i.con_id AND r.email = i.email AND r.status != 'cancelled') AS registered,
      EXISTS (SELECT 1 FROM invite_optout o WHERE o.email = i.email) AS optout
    FROM invites i WHERE i.con_id = ? ORDER BY i.created_ms DESC, i.email`).bind(con.id).all<Record<string, any>>()).results;
  const s = await loadRegSettings(env, con), left = await mailLeft(env);
  const count = (st: string) => list.filter(x => x.status === st).length;
  return json({
    sources, mailReady: !!(await mailCfg(env)), mailLeft: left, perDay: 90 - MAIL_RESERVE, reserve: MAIL_RESERVE, regState: stateOf(s, con),
    counts: { queued: count('queued') + count('sending'), sent: count('sent'), failed: count('failed'), skipped: count('skipped'), registered: list.filter(x => x.registered).length },
    invites: list.map(x => { const p = JSON.parse(x.persons || '[]')[0] || {}; return { email: x.email, name: [p.firstName, p.lastName].filter(Boolean).join(' '), status: x.status, createdMs: x.created_ms, sentMs: x.sent_ms, registered: !!x.registered, optout: !!x.optout }; }),
  });
}

/** Admin: Teilnehmende einer anderen Con einladen – in die Warteschlange; eine erste Portion geht sofort raus. */
export async function inviteQueue(req: Request, env: Env, con: ConRow) {
  await requireAdmin(req, env, con);
  if (!(await mailCfg(env))) fail(409, 'Erst den E-Mail-Versand einrichten (Startseite › E-Mail-Versand).');
  const b = await readBody(req), from = String(b.from ?? '');
  const src = await env.DB.prepare('SELECT id, name FROM cons WHERE slug = ? AND id != ?').bind(from, con.id).first<{ id: string; name: string }>() || fail(404, 'Diese Con gibt es nicht.');
  const message = multiline(b.message, 1000), now = Date.now(), origin = new URL(req.url).origin;
  const list = await candidates(env, con, src!.id);
  if (!list.length) return json({ ok: true, queued: 0 });
  // Vorbelegung nur mit der Hauptperson der neuesten Anmeldung
  const stmts = [];
  for (const c of list) {
    const p = await env.DB.prepare(`SELECT p.first_name, p.last_name, p.nickname FROM registrants p JOIN registrations r ON r.id = p.registration_id
      WHERE r.con_id = ? AND r.email = ? ORDER BY r.created_ms DESC, p.sort LIMIT 1`).bind(src!.id, c.email).first<{ first_name: string; last_name: string; nickname: string }>();
    stmts.push(env.DB.prepare(`INSERT OR IGNORE INTO invites (id, con_id, from_con_id, email, persons, message, origin, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(crypto.randomUUID(), con.id, src!.id, c.email, JSON.stringify(p ? [{ firstName: p.first_name, lastName: p.last_name, nickname: p.nickname }] : []), message, origin, now));
  }
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  const job = processInvites(env, INVITE_BATCH);
  if (env.CTX) env.CTX.waitUntil(job); else await job;
  return json({ ok: true, queued: stmts.length });
}

/** Admin: jetzt eine weitere Portion verschicken (sonst automatisch alle 20 Minuten). */
export async function inviteSendNow(req: Request, env: Env, con: ConRow) {
  await requireAdmin(req, env, con);
  return json({ ok: true, ...(await processInvites(env, INVITE_BATCH)) });
}

/**
 * Warteschlange abarbeiten (alle Cons). Zeilen werden vor dem Versand beansprucht, damit sich zeitgesteuerter
 * und manueller Versand nicht überschneiden. Abmeldungen und inzwischen erfolgte Anmeldungen werden erst hier geprüft.
 */
export async function processInvites(env: Env, max = INVITE_BATCH): Promise<{ sent: number; skipped: number; failed: number; left: number }> {
  const res = { sent: 0, skipped: 0, failed: 0, left: 0 };
  if (!(await mailCfg(env))) return res;
  const room = Math.min(max, (await mailLeft(env)) - MAIL_RESERVE);
  if (room <= 0) return res;
  const claim = crypto.randomUUID(), now = Date.now();
  const rows = (await env.DB.prepare(`UPDATE invites SET status = 'sending', claim_id = ?1, claim_ms = ?2
      WHERE id IN (SELECT id FROM invites WHERE status = 'queued' OR (status = 'sending' AND claim_ms < ?3) ORDER BY created_ms LIMIT ?4)
      RETURNING *`).bind(claim, now, now - STALE_MS, room).all<Record<string, any>>()).results;
  const cons = new Map<string, ConRow>();
  for (const inv of rows) {
    const done = (st: string, extra = '', ...vals: unknown[]) => env.DB.prepare(`UPDATE invites SET status = ?, claim_id = NULL${extra} WHERE id = ? AND claim_id = ?`).bind(st, ...vals, inv.id, claim).run();
    if (await env.DB.prepare('SELECT 1 AS x FROM invite_optout WHERE email = ?').bind(inv.email).first()
      || await env.DB.prepare("SELECT 1 AS x FROM registrations WHERE con_id = ? AND email = ? AND status != 'cancelled'").bind(inv.con_id, inv.email).first()) {
      await done('skipped'); res.skipped++; continue;
    }
    if (!cons.has(inv.con_id)) { const c = await env.DB.prepare('SELECT * FROM cons WHERE id = ?').bind(inv.con_id).first<ConRow>(); if (c) cons.set(c.id, c); }
    const con = cons.get(inv.con_id);
    if (!con || (await mailBudget(env)) <= 0) { await done('queued'); break; }
    const token = randomToken();
    try {
      await sendMail(env, inv.email, 'Einladung: ' + con.name, await inviteText(env, con, inv, token));
      await done('sent', ', token_hash = ?, sent_ms = ?, tries = tries + 1', await sha256Hex(token), Date.now()); res.sent++;
    } catch (e) {
      console.error('invite', e);
      await done(inv.tries + 1 >= MAX_TRIES ? 'failed' : 'queued', ', tries = tries + 1'); res.failed++;
    }
  }
  res.left = (await env.DB.prepare("SELECT COUNT(*) AS n FROM invites WHERE status IN ('queued', 'sending')").first<{ n: number }>())?.n || 0;
  return res;
}

const dTxt = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
async function inviteText(env: Env, con: ConRow, inv: Record<string, any>, token: string) {
  const s = await loadRegSettings(env, con), p = JSON.parse(inv.persons || '[]')[0] || {};
  const base = inv.origin + '/c/' + con.slug + '/anmeldung';
  const info = s.infoText ? (s.infoText.length > 700 ? s.infoText.slice(0, 700).replace(/\s+\S*$/, '') + ' …' : s.infoText) : '';
  return 'Hallo' + (p.firstName ? ' ' + p.firstName : '') + ',\n\n' +
    (inv.message ? inv.message + '\n\n' : 'du warst bei einer unserer Cons dabei – deshalb laden wir dich herzlich ein:\n\n') +
    con.name + '\n' + dTxt(con.first_day) + (con.last_day !== con.first_day ? ' bis ' + dTxt(con.last_day) : '') + '\n\n' +
    (info ? info + '\n\n' : '') +
    'Zur Anmeldung (deine Angaben sind schon eingetragen):\n' + base + '#i=' + token + '\n\n' +
    '—\nDu bekommst diese Mail, weil du bei der Anmeldung „zu künftigen Cons einladen“ angehakt hast. Keine Einladungen mehr: ' + base + '#abmelden=' + token;
}

/* ---------- Öffentlich: Einladungslink ---------- */
async function inviteByToken(env: Env, token: string) {
  if (!token || token.length < 20) return null;
  return env.DB.prepare('SELECT * FROM invites WHERE token_hash = ?').bind(await sha256Hex(token)).first<Record<string, any>>();
}
/** Vorbelegung für das Formular (nur zur eigenen Con). */
export async function invitePrefill(req: Request, env: Env, con: ConRow) {
  const inv = await inviteByToken(env, req.headers.get('x-invite') || '');
  if (!inv || inv.con_id !== con.id) fail(404, 'Dieser Einladungslink gilt nicht (mehr) – du kannst dich trotzdem ganz normal anmelden.');
  return json({ email: inv!.email, persons: JSON.parse(inv!.persons || '[]') });
}
/** Keine Einladungen mehr – nur per Knopf (POST), damit Mail-Vorschauen niemanden abmelden. */
export async function inviteOptout(req: Request, env: Env, _con: ConRow) {
  const inv = await inviteByToken(env, String((await readBody(req)).token ?? ''));
  if (!inv) fail(404, 'Dieser Link gilt nicht (mehr).');
  await env.DB.prepare('INSERT OR IGNORE INTO invite_optout (email, created_ms) VALUES (?, ?)').bind(inv!.email, Date.now()).run();
  await env.DB.prepare("UPDATE invites SET status = 'skipped' WHERE email = ? AND status IN ('queued')").bind(inv!.email).run();
  return json({ ok: true, email: inv!.email });
}
