import type { Env } from '../../env';
import { onceId } from '../../folge';
import { ApiError, json, readBody } from '../../http';
import { type ConRow, bump, orgaOf, personOf } from '../../con';
import { line, multiline, nameKey } from '../../rules';
import { currency, symbol } from '../../currency';

/**
 * Con-Flohmarkt: Angebote (Spiele zum Verkauf) und Nachrichten zwischen Verkäufer und Interessenten.
 * Kein Bezahlen über die App. Ein Gespräch ist (Angebot, Interessent); nur diese beiden sehen es.
 */
const fail = (status: number, msg: string, data?: Record<string, unknown>): never => { throw new ApiError(status, msg, data); };
export const CONDITIONS = ['neu', 'wie neu', 'gut', 'bespielt', 'unvollständig'];
const STATUS = ['available', 'reserved', 'sold'];
const MAX_ITEMS = 40, MAX_MSG_DAY = 200;

interface Item { id: string; con_id: string; seller_id: string; title: string; price: string; condition: string; note: string; status: string; buyer_id: string | null; created_ms: number; updated_ms: number; }

/** Nur eine Zahl eingetippt („25“): Währung ergänzen. Alles andere („VB 15 €“, „Tausch“) bleibt, wie es ist. */
const priceText = (p: string) => !/^\d{1,5}([.,]\d{1,2})?$/.test(p) ? p : currency() === 'EUR' ? p + ' ' + symbol() : symbol() + p;
function itemInput(b: Record<string, unknown>) {
  const condition = String(b.condition ?? '').trim();
  if (condition && !CONDITIONS.includes(condition)) fail(400, 'Bitte einen Zustand aus der Liste wählen.');
  return { title: line(b.title, 100, 'den Namen des Spiels'), price: priceText(line(b.price, 20, 'einen Preis', false)), condition, note: multiline(b.note, 300) };
}
async function loadItem(env: Env, con: ConRow, id: string) {
  const i = await env.DB.prepare('SELECT * FROM market_items WHERE id = ? AND con_id = ?').bind(id, con.id).first<Item>();
  return i || fail(404, 'Dieses Angebot gibt es nicht mehr.');
}

/** Öffentliche Liste (ohne Nachrichten). Käufer nur als „reserviert/verkauft“, ohne Namen. */
export async function listMarket(_req: Request, env: Env, con: ConRow) {
  const { results } = await env.DB.prepare(
    `SELECT m.*, p.name, p.nickname FROM market_items m JOIN people p ON p.id = m.seller_id WHERE m.con_id = ?
     ORDER BY CASE m.status WHEN 'available' THEN 0 WHEN 'reserved' THEN 1 ELSE 2 END, m.created_ms DESC`).bind(con.id).all<Item & { name: string; nickname: string }>();
  return json({ items: results.map(i => ({ id: i.id, title: i.title, price: i.price, condition: i.condition, note: i.note, status: i.status,
    seller: { id: i.seller_id, name: i.name, nickname: i.nickname }, createdMs: i.created_ms })), conditions: CONDITIONS });
}

export async function addItem(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!, b = await readBody(req), x = itemInput(b);
  const id = await onceId(b.once, con.id, p.id), known = () => env.DB.prepare('SELECT 1 AS ok FROM market_items WHERE id = ? AND con_id = ? AND seller_id = ?').bind(id, con.id, p.id).first();
  if (b.once && await known()) return json({ ok: true, id }); // derselbe Vorgang noch einmal: nichts doppelt anlegen
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM market_items WHERE con_id = ? AND seller_id = ?').bind(con.id, p.id).first<{ n: number }>();
  if ((n?.n || 0) >= MAX_ITEMS) fail(409, 'Du hast schon ' + MAX_ITEMS + ' Angebote eingestellt.');
  const now = Date.now();
  try { await env.DB.batch([
    env.DB.prepare('INSERT INTO market_items (id, con_id, seller_id, title, price, condition, note, status, created_ms, updated_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, con.id, p.id, x.title, x.price, x.condition, x.note, 'available', now, now),
    bump(env, con.id),
  ]); } catch (e) { if (!(b.once && /UNIQUE.*market_items\.id/i.test(String((e as Error)?.message)) && await known())) throw e; }
  return json({ ok: true, id }, 201);
}

/** Verkäufer (oder Orga): Angebot ändern; Status verfügbar/reserviert/verkauft (optional an einen Interessenten). */
export async function updateItem(req: Request, env: Env, con: ConRow, id: string) {
  const i = await loadItem(env, con, id), p = await personOf(req, env, con, false), orga = (await orgaOf(req, env, con)).orga;
  if (p?.id !== i.seller_id && !orga) fail(403, 'Nur wer das Spiel anbietet (oder die Orga), darf das Angebot ändern.');
  const b = await readBody(req);
  const x = b.title === undefined ? { title: i.title, price: i.price, condition: i.condition, note: i.note } : itemInput(b);
  const status = b.status === undefined ? i.status : String(b.status);
  if (!STATUS.includes(status)) fail(400, 'Ungültiger Status.');
  let buyer: string | null = status === 'available' ? null : i.buyer_id;
  if (b.buyerId !== undefined) {
    buyer = b.buyerId ? String(b.buyerId) : null;
    if (buyer && !(await env.DB.prepare('SELECT 1 AS ok FROM market_messages WHERE item_id = ? AND buyer_id = ?').bind(i.id, buyer).first()))
      fail(400, 'Reservieren geht nur für jemanden, der dir zu diesem Angebot geschrieben hat.');
  }
  await env.DB.batch([
    env.DB.prepare('UPDATE market_items SET title = ?, price = ?, condition = ?, note = ?, status = ?, buyer_id = ?, updated_ms = ? WHERE id = ?')
      .bind(x.title, x.price, x.condition, x.note, status, buyer, Date.now(), i.id),
    bump(env, con.id),
  ]);
  return json({ ok: true });
}

export async function deleteItem(req: Request, env: Env, con: ConRow, id: string) {
  const i = await loadItem(env, con, id), p = await personOf(req, env, con, false), orga = (await orgaOf(req, env, con)).orga;
  if (p?.id !== i.seller_id && !orga) fail(403, 'Nur wer das Spiel anbietet (oder die Orga), darf es entfernen.');
  await env.DB.batch([env.DB.prepare('DELETE FROM market_items WHERE id = ?').bind(i.id), bump(env, con.id)]);
  return json({ ok: true });
}

/**
 * Nachricht schreiben. Interessent → Verkäufer (Gespräch wird angelegt). Verkäufer → Interessent: buyerId angeben
 * (nur in ein bestehendes Gespräch). Sich selbst schreiben geht nicht.
 */
export async function sendMessage(req: Request, env: Env, con: ConRow, id: string) {
  const i = await loadItem(env, con, id), p = (await personOf(req, env, con))!, b = await readBody(req);
  const text = multiline(b.text, 500);
  if (!text) fail(400, 'Bitte eine Nachricht eingeben.');
  let buyer: string;
  if (p.id === i.seller_id) {
    buyer = String(b.buyerId ?? '');
    if (!buyer || !(await env.DB.prepare('SELECT 1 AS ok FROM market_messages WHERE item_id = ? AND buyer_id = ?').bind(i.id, buyer).first()))
      fail(400, 'Antworten geht nur in ein Gespräch, das ein Interessent begonnen hat.');
  } else {
    if (i.status === 'sold') fail(409, 'Dieses Spiel ist schon verkauft.');
    buyer = p.id;
  }
  const day = await env.DB.prepare('SELECT COUNT(*) AS n FROM market_messages WHERE from_id = ? AND created_ms > ?').bind(p.id, Date.now() - 864e5).first<{ n: number }>();
  if ((day?.n || 0) >= MAX_MSG_DAY) fail(429, 'Du hast heute schon sehr viele Nachrichten geschrieben. Bitte morgen weiter.');
  await env.DB.prepare('INSERT INTO market_messages (id, item_id, buyer_id, from_id, text, created_ms) VALUES (?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), i.id, buyer, p.id, text, Date.now()).run();
  const res = json({ ok: true }, 201);
  res.headers.set('x-notify', p.id === i.seller_id ? buyer : i.seller_id); // nur der Empfänger bekommt ein Live-Signal
  return res;
}

/** Postfach der handelnden Person: alle Gespräche als Verkäufer und als Interessent, mit ungelesenen Nachrichten. */
export async function inbox(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!;
  const { results } = await env.DB.prepare(
    `SELECT mm.id, mm.item_id, mm.buyer_id, mm.from_id, mm.text, mm.created_ms, mm.read_ms,
            mi.title, mi.price, mi.status, mi.seller_id, mi.buyer_id AS reserved_for,
            s.name AS seller_name, s.nickname AS seller_nick, b.name AS buyer_name, b.nickname AS buyer_nick
     FROM market_messages mm JOIN market_items mi ON mi.id = mm.item_id
     JOIN people s ON s.id = mi.seller_id JOIN people b ON b.id = mm.buyer_id
     WHERE mi.con_id = ? AND (mm.buyer_id = ?2 OR mi.seller_id = ?2)
     ORDER BY mm.created_ms`).bind(con.id, p.id).all<{
       id: string; item_id: string; buyer_id: string; from_id: string; text: string; created_ms: number; read_ms: number | null; title: string; price: string; status: string;
       seller_id: string; reserved_for: string | null; seller_name: string; seller_nick: string; buyer_name: string; buyer_nick: string }>();
  const threads = new Map<string, any>();
  for (const r of results) {
    const key = r.item_id + '|' + r.buyer_id, iAmSeller = r.seller_id === p.id;
    if (!threads.has(key)) threads.set(key, {
      itemId: r.item_id, buyerId: r.buyer_id, title: r.title, price: r.price, status: r.status, role: iAmSeller ? 'seller' : 'buyer',
      reservedForThem: r.reserved_for === r.buyer_id,
      other: iAmSeller ? { id: r.buyer_id, name: r.buyer_name, nickname: r.buyer_nick } : { id: r.seller_id, name: r.seller_name, nickname: r.seller_nick },
      messages: [], unread: 0, lastMs: 0,
    });
    const t = threads.get(key);
    t.messages.push({ id: r.id, mine: r.from_id === p.id, text: r.text, atMs: r.created_ms });
    if (r.from_id !== p.id && !r.read_ms) t.unread++;
    t.lastMs = r.created_ms;
  }
  const list = [...threads.values()].sort((a, b) => b.lastMs - a.lastMs);
  return json({ threads: list, unread: list.reduce((n, t) => n + t.unread, 0) });
}

/** Gespräch als gelesen markieren (nur Nachrichten an die handelnde Person). */
export async function markRead(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!, b = await readBody(req);
  const i = await loadItem(env, con, String(b.itemId ?? '')), buyer = String(b.buyerId ?? '');
  if (p.id !== i.seller_id && p.id !== buyer) fail(403, 'Das ist nicht dein Gespräch.');
  await env.DB.prepare('UPDATE market_messages SET read_ms = ? WHERE item_id = ? AND buyer_id = ? AND from_id != ? AND read_ms IS NULL').bind(Date.now(), i.id, buyer, p.id).run();
  return json({ ok: true });
}

export const marketKey = nameKey;
