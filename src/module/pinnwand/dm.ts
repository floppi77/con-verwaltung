import type { Env } from '../../env';
import { ApiError, json, readBody } from '../../http';
import { type ConRow, personOf } from '../../con';
import { line, multiline } from '../../rules';

/** Direktnachrichten zwischen zwei Personen derselben Con. Nur die beiden sehen das Gespräch. */
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
const MAX_DAY = 200;

export async function sendDm(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!, b = await readBody(req);
  const to = await env.DB.prepare('SELECT id, name, pin_hash, account_id FROM people WHERE id = ? AND con_id = ?').bind(String(b.toId ?? ''), con.id).first<{ id: string; name: string; pin_hash: string | null; account_id: string | null }>();
  if (!to) fail(404, 'Diese Person gibt es nicht (mehr).');
  if (to!.id === p.id) fail(400, 'Du kannst dir nicht selbst schreiben.');
  // „ohne Handy“ = weder PIN noch Teilnehmer-Konto ('-' = Zugang entzogen)
  if (!to!.pin_hash && (!to!.account_id || to!.account_id === '-')) fail(409, '„' + to!.name + '“ wurde ohne Handy eingetragen und kann keine Nachrichten lesen.');
  const text = multiline(b.text, 500), topic = line(b.topic, 80, 'einen Anlass', false);
  if (!text) fail(400, 'Bitte eine Nachricht eingeben.');
  const day = await env.DB.prepare('SELECT COUNT(*) AS n FROM direct_messages WHERE from_id = ? AND created_ms > ?').bind(p.id, Date.now() - 864e5).first<{ n: number }>();
  if ((day?.n || 0) >= MAX_DAY) fail(429, 'Du hast heute schon sehr viele Nachrichten geschrieben. Bitte morgen weiter.');
  await env.DB.prepare('INSERT INTO direct_messages (id, con_id, from_id, to_id, topic, text, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), con.id, p.id, to!.id, topic, text, Date.now()).run();
  const res = json({ ok: true }, 201);
  res.headers.set('x-notify', to!.id); // nur der Empfänger bekommt ein Live-Signal
  return res;
}

/** Gespräche der handelnden Person, je Gegenüber. */
export async function dmInbox(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!;
  const { results } = await env.DB.prepare(
    `SELECT d.id, d.from_id, d.to_id, d.topic, d.text, d.created_ms, d.read_ms, f.name AS from_name, f.nickname AS from_nick, t.name AS to_name, t.nickname AS to_nick
     FROM direct_messages d JOIN people f ON f.id = d.from_id JOIN people t ON t.id = d.to_id
     WHERE d.con_id = ?1 AND (d.from_id = ?2 OR d.to_id = ?2) ORDER BY d.created_ms`).bind(con.id, p.id)
    .all<{ id: string; from_id: string; to_id: string; topic: string; text: string; created_ms: number; read_ms: number | null; from_name: string; from_nick: string; to_name: string; to_nick: string }>();
  const conv = new Map<string, any>();
  for (const r of results) {
    const mine = r.from_id === p.id, otherId = mine ? r.to_id : r.from_id;
    if (!conv.has(otherId)) conv.set(otherId, { other: { id: otherId, name: mine ? r.to_name : r.from_name, nickname: mine ? r.to_nick : r.from_nick }, messages: [], unread: 0, lastMs: 0 });
    const c = conv.get(otherId);
    c.messages.push({ id: r.id, mine, text: r.text, topic: r.topic, atMs: r.created_ms });
    if (!mine && !r.read_ms) c.unread++;
    c.lastMs = r.created_ms;
  }
  const list = [...conv.values()].sort((a, b) => b.lastMs - a.lastMs);
  return json({ conversations: list, unread: list.reduce((n, c) => n + c.unread, 0) });
}

export async function dmRead(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!, b = await readBody(req);
  await env.DB.prepare('UPDATE direct_messages SET read_ms = ? WHERE con_id = ? AND to_id = ? AND from_id = ? AND read_ms IS NULL').bind(Date.now(), con.id, p.id, String(b.otherId ?? '')).run();
  return json({ ok: true });
}
