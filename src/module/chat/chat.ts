import type { Env } from '../../env';
import { ApiError, json, readBody } from '../../http';
import { type ConRow, personOf } from '../../con';
import { multiline } from '../../rules';

/**
 * Tisch-Chat: lesen und schreiben dürfen der Ersteller, alle eingetragenen Mitspieler (nicht die Warteliste) und wer die Regeln erklärt.
 * Wer sich abmeldet, verliert den Zugang. Ändert die Pinnwand nicht – Signal nur an die Beteiligten.
 */
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };

async function members(env: Env, con: ConRow, tableId: string) {
  const t = await env.DB.prepare("SELECT id, host_id, explainer_id, game FROM game_tables WHERE id = ? AND con_id = ? AND status != 'deleted'").bind(tableId, con.id).first<{ id: string; host_id: string; explainer_id: string | null; game: string }>();
  if (!t) fail(404, 'Diesen Spieltisch gibt es nicht mehr.');
  const { results } = await env.DB.prepare("SELECT person_id FROM seats WHERE table_id = ? AND kind = 'player'").bind(tableId).all<{ person_id: string }>();
  return { t: t!, ids: [...new Set([t!.host_id, ...(t!.explainer_id ? [t!.explainer_id] : []), ...results.map(r => r.person_id)])] };
}
async function member(req: Request, env: Env, con: ConRow, tableId: string) {
  const p = (await personOf(req, env, con))!, m = await members(env, con, tableId);
  if (!m.ids.includes(p.id)) fail(403, 'Den Tisch-Chat sehen nur der Ersteller, die eingetragenen Mitspieler und wer die Regeln erklärt.');
  return { p, ...m };
}

export async function getChat(req: Request, env: Env, con: ConRow, tableId: string) {
  const { p, t } = await member(req, env, con, tableId);
  const { results } = await env.DB.prepare(
    `SELECT m.id, m.person_id, m.text, m.created_ms, pe.name, pe.nickname FROM table_messages m JOIN people pe ON pe.id = m.person_id
     WHERE m.table_id = ? ORDER BY m.created_ms DESC, m.rowid DESC LIMIT 300`).bind(tableId).all<{ id: string; person_id: string; text: string; created_ms: number; name: string; nickname: string }>();
  await env.DB.prepare('INSERT INTO table_reads (table_id, person_id, read_ms) VALUES (?, ?, ?) ON CONFLICT(table_id, person_id) DO UPDATE SET read_ms = excluded.read_ms').bind(tableId, p.id, Date.now()).run();
  // die neuesten 300, älteste zuerst angezeigt
  return json({ messages: results.reverse().map(m => ({ id: m.id, personId: m.person_id, name: m.name, nickname: m.nickname, host: m.person_id === t.host_id, mine: m.person_id === p.id, text: m.text, atMs: m.created_ms })) });
}

export async function postChat(req: Request, env: Env, con: ConRow, tableId: string) {
  const { p, ids } = await member(req, env, con, tableId);
  const text = multiline((await readBody(req)).text, 500);
  if (!text) fail(400, 'Bitte eine Nachricht eingeben.');
  const day = await env.DB.prepare('SELECT COUNT(*) AS n FROM table_messages WHERE person_id = ? AND created_ms > ?').bind(p.id, Date.now() - 864e5).first<{ n: number }>();
  if ((day?.n || 0) >= 300) fail(429, 'Du hast heute schon sehr viele Nachrichten geschrieben.');
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO table_messages (id, table_id, person_id, text, created_ms) VALUES (?, ?, ?, ?, ?)').bind(crypto.randomUUID(), tableId, p.id, text, now),
    env.DB.prepare('INSERT INTO table_reads (table_id, person_id, read_ms) VALUES (?, ?, ?) ON CONFLICT(table_id, person_id) DO UPDATE SET read_ms = excluded.read_ms').bind(tableId, p.id, now),
  ]);
  const res = json({ ok: true }, 201);
  res.headers.set('x-notify', ids.filter(id => id !== p.id).join(','));
  return res;
}

/** Ungelesene Chat-Nachrichten der handelnden Person je Tisch (nur Tische, an denen sie gerade beteiligt ist). */
export async function chatUnread(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!;
  const { results } = await env.DB.prepare(
    `SELECT t.id AS table_id, COUNT(m.id) AS n FROM game_tables t
     JOIN table_messages m ON m.table_id = t.id AND m.person_id != ?1
     LEFT JOIN table_reads r ON r.table_id = t.id AND r.person_id = ?1
     WHERE t.con_id = ?2 AND t.status != 'deleted'
       AND (t.host_id = ?1 OR t.explainer_id = ?1 OR EXISTS (SELECT 1 FROM seats s WHERE s.table_id = t.id AND s.person_id = ?1 AND s.kind = 'player'))
       AND m.created_ms > coalesce(r.read_ms, 0)
     GROUP BY t.id`).bind(p.id, con.id).all<{ table_id: string; n: number }>();
  const { results: all } = await env.DB.prepare(
    `SELECT t.id AS table_id, COUNT(m.id) AS n FROM game_tables t JOIN table_messages m ON m.table_id = t.id
     WHERE t.con_id = ?2 AND t.status != 'deleted' AND (t.host_id = ?1 OR t.explainer_id = ?1 OR EXISTS (SELECT 1 FROM seats s WHERE s.table_id = t.id AND s.person_id = ?1 AND s.kind = 'player'))
     GROUP BY t.id`).bind(p.id, con.id).all<{ table_id: string; n: number }>();
  return json({ unread: Object.fromEntries(results.map(r => [r.table_id, r.n])), total: Object.fromEntries(all.map(r => [r.table_id, r.n])) });
}
