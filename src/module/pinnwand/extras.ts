import { dropResets } from '../../lock';
import type { Env } from '../../env';
import type { Menu } from '../essen/essensplan';
import { modulesOf } from '../../modulkatalog';
import { ApiError, json, readBody } from '../../http';
import { sha256Hex } from '../../crypto';
import { type ConRow, type PersonRow, bump, runBump, logStmt, personOf, range, requireOrga, settingsOf, reauthLive } from '../../con';
import { mealPlanOf } from '../essen/plan';
import { line, multiline, nameKey, personName, nickname as nickInput } from '../../rules';
import { findPerson } from './people';
import { findByFull, freeDisplayName, fullNameIn, nameModeOf } from '../../names';
import { logPromoted, waitIds, type TableRow } from './tables';
import { cookInput, cookSettings, publicCooking } from '../selbstversorger/cooking';
import { defaultLang, tf } from '../../i18n/i18n';
import { mealTimeMode, programmeOf } from './programm';
import { placeText } from './benachrichtigungen';

const fail = (status: number, msg: string, data?: Record<string, unknown>): never => { throw new ApiError(status, msg, data); };

/* ================= Infos: Orga-Mitteilungen + Essenszeiten ================= */
export const MEALS = ['fruehstueck', 'mittag', 'abend'] as const;
export async function infosOf(env: Env, con: ConRow) {
  const { results } = await env.DB.prepare('SELECT id, text, created_ms FROM messages WHERE con_id = ? ORDER BY created_ms DESC').bind(con.id).all<{ id: string; text: string; created_ms: number }>();
  const st = settingsOf(con) as unknown as { essen?: Record<string, Record<string, string>>; mealPlan?: Record<string, string[]>; menu?: Menu; mealTimeMode?: string };
  // Essen bzw. Kochen & Einkaufen aus: diese Teile der Infos fehlen
  const mods = modulesOf(con);
  return { meldungen: results.map(m => ({ id: m.id, text: m.text, atMs: m.created_ms })), essen: mods.essen ? st.essen || {} : {}, plan: mods.essen ? mealPlanOf(con) : null, ...(mods.essen && !st.mealPlan ? { planSaved: false } : {}), menu: mods.essen ? st.menu || {} : {}, timeMode: mealTimeMode(st),
    cooking: mods.selbstversorger ? await publicCooking(env, con) : null, programm: await programmeOf(env, con) };
}
export async function addMessage(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const text = multiline((await readBody(req)).text, 600);
  if (!text) fail(400, 'Bitte einen Text für die Mitteilung eingeben.');
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM messages WHERE con_id = ?').bind(con.id).first<{ n: number }>();
  if ((n?.n || 0) >= 30) fail(409, 'Es sind schon 30 Mitteilungen aktiv. Bitte zuerst alte löschen.');
  await env.DB.batch([env.DB.prepare('INSERT INTO messages (id, con_id, text, created_ms) VALUES (?, ?, ?, ?)').bind(crypto.randomUUID(), con.id, text, Date.now()), bump(env, con.id)]);
  // Push an alle Geräte mit eingeschalteten Benachrichtigungen (Versand in Portionen im Live-Objekt der Con)
  try {
    const origin = env.ORIGIN || new URL(req.url).origin;
    const hub = env.HUB.get(env.HUB.idFromName(con.id)) as unknown as { pushAll(conId: string, msg: { title: string; body: string; url: string; tag?: string }, origin: string): Promise<void> };
    await hub.pushAll(con.id, { title: tf('📣 Mitteilung der Orga', await defaultLang(env)), body: text.length > 180 ? text.slice(0, 177) + '…' : text, url: origin + '/c/' + con.slug + '#infos', tag: 'mitteilung' }, origin);
  } catch (e) { console.error('push mitteilung', e); }
  return json(await infosOf(env, con));
}
export async function deleteMessage(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const r = await runBump(env, con.id, env.DB.prepare('DELETE FROM messages WHERE id = ? AND con_id = ?').bind(String((await readBody(req)).id ?? ''), con.id));
  if (!r.meta.changes) fail(404, 'Diese Mitteilung gibt es nicht mehr.');
  return json(await infosOf(env, con));
}
/** „Gelesen bis“ je Gerät (Kennung als Hash). Ohne atMs nur lesen. Nie rückwärts, nie in die Zukunft. */
export async function seen(req: Request, env: Env, con: ConRow) {
  const b = await readBody(req);
  const dev = String(b.device ?? '');
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(dev)) fail(400, 'Gerätekennung fehlt.');
  const h = await sha256Hex('seen|' + dev), at = Math.min(Number(b.atMs) || 0, Date.now());
  if (at > 0) await env.DB.prepare('INSERT INTO seen (con_id, device_hash, seen_ms) VALUES (?, ?, ?) ON CONFLICT(con_id, device_hash) DO UPDATE SET seen_ms = max(seen_ms, excluded.seen_ms)').bind(con.id, h, at).run();
  const r = await env.DB.prepare('SELECT seen_ms FROM seen WHERE con_id = ? AND device_hash = ?').bind(con.id, h).first<{ seen_ms: number }>();
  return json({ seenAt: r?.seen_ms || 0 });
}

/* ================= Statistik ================= */
export const icsText = (v: string) => v.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
export const icsDate = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
export function icsFold(line: string) {
  const out: string[] = []; let cur = '', bytes = 0;
  for (const ch of Array.from(line)) {
    const cp = ch.codePointAt(0)!, b = cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
    if (bytes + b > 74) { out.push(cur); cur = ' '; bytes = 1; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out.join('\r\n');
}
export async function ics(_req: Request, env: Env, con: ConRow, url: URL, tableId: string) {
  const t = await env.DB.prepare("SELECT id, game, room, spot, start_ms, duration_min FROM game_tables WHERE id = ? AND con_id = ? AND status != 'deleted'").bind(tableId, con.id)
    .first<{ id: string; game: string; room: string; spot: string; start_ms: number; duration_min: number }>();
  if (!t) return new Response('Diese Partie gibt es nicht mehr.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  const now = Date.now(), link = url.origin + '/c/' + con.slug + '?t=' + encodeURIComponent(t.id);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Con-Verwaltung//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    'UID:' + t.id + '@con-verwaltung', 'DTSTAMP:' + icsDate(now), 'SEQUENCE:' + (Math.floor(now / 1000) % 2147483647),
    'DTSTART:' + icsDate(t.start_ms), 'DTEND:' + icsDate(t.start_ms + t.duration_min * 60e3),
    'SUMMARY:' + icsText('🎲 ' + t.game + ' (' + con.name + ')'), 'LOCATION:' + icsText(placeText(t, await defaultLang(env)).replace(' · ', ', ')),
    'DESCRIPTION:' + icsText('Spieltisch: ' + con.name + '\nZur Partie: ' + link), 'URL:' + link,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText(t.game + ' beginnt in 15 Minuten'), 'TRIGGER:-PT15M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'];
  return new Response(lines.map(icsFold).join('\r\n') + '\r\n', { headers: {
    'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'attachment; filename="partie.ics"', 'cache-control': 'no-store' } });
}

/* ================= Mitgebrachte Spiele ================= */
async function personById(env: Env, con: ConRow, id: string) {
  const p = await env.DB.prepare('SELECT * FROM people WHERE id = ? AND con_id = ?').bind(id, con.id).first<PersonRow>();
  return p || fail(404, 'Diese Person gibt es nicht.');
}
/** Umbenennen (Name ≤ 12, Nickname ≤ 8). Die PIN bleibt gültig, weil sie nicht am Namen hängt. */
export async function orgaRename(req: Request, env: Env, con: ConRow, id: string) {
  await requireOrga(req, env, con);
  const p = await personById(env, con, id), b = await readBody(req);
  // Vor- und Nachname (Standard): Name wird neu gebildet („Anna Al.“); „nur Nicknamen“: der Nickname ist der Name
  const full = nameModeOf(con) === 'voll' ? fullNameIn(b) : null;
  let first = p.first_name || '', last = p.last_name || '', name: string, nick: string;
  if (full) {
    const dup = await findByFull(env, con.id, full);
    if (dup && dup.id !== p.id) fail(409, full.first + ' ' + full.last + ' gibt es auf dieser Pinnwand schon („' + dup.name + '“).');
    const same = nameKey(full.first) === nameKey(first) && nameKey(full.last) === nameKey(last);
    name = same ? p.name : await freeDisplayName(env, con.id, full.first, full.last, p.id);
    first = full.first; last = full.last; nick = b.nickname === undefined ? p.nickname : nickInput(b.nickname);
    // Orga darf den Pinnwand-Namen selbst festlegen (z. B. „Anni Albers“ statt „Anna Al.“); ohne Angabe wird er gebildet
    if (typeof b.name === 'string' && b.name.trim()) name = personName(b.name, 30);
  } else if (nameModeOf(con) === 'nick') { name = personName(b.nickname !== undefined && String(b.nickname).trim() ? b.nickname : b.name, 30); nick = ''; }
  else { name = personName(b.name, 30); nick = b.nickname === undefined ? p.nickname : nickInput(b.nickname); }
  const other = await findPerson(env, con, name);
  if (other && other.id !== p.id) fail(409, 'Den Namen „' + other.name + '“ gibt es schon. Bitte einen anderen wählen.');
  await env.DB.batch([
    env.DB.prepare('UPDATE people SET name = ?, name_key = ?, nickname = ?, first_name = ?, last_name = ? WHERE id = ?').bind(name, nameKey(name), nick, first, last, p.id),
    logStmt(env, { con: con.id, action: 'benutzer-umbenannt', person: name, actor: 'Orga', details: p.name + ' → ' + name }), bump(env, con.id),
  ]);
  return json({ ok: true, name });
}
/** PIN entfernen: Einträge bleiben, die Person gilt wieder als „ohne Handy“ und kann sie mit neuer PIN übernehmen. */
export async function orgaRemovePin(req: Request, env: Env, con: ConRow, id: string) {
  await requireOrga(req, env, con);
  const p = await personById(env, con, id);
  if (!p.pin_hash) fail(409, 'Für „' + p.name + '“ ist keine PIN hinterlegt.');
  await env.DB.batch([
    env.DB.prepare('UPDATE people SET pin_hash = NULL, pin_salt = NULL WHERE id = ?').bind(p.id), dropResets(env, p.id),
    env.DB.prepare('DELETE FROM person_sessions WHERE person_id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM notify_prefs WHERE person_id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM runde_gesucht WHERE person_id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM runde_einladung WHERE person_id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM calendar_keys WHERE person_id = ?').bind(p.id), // Kalender-Abo endet mit
    logStmt(env, { con: con.id, action: 'pin-entfernt', person: p.name, actor: 'Orga' }), bump(env, con.id),
  ]);
  await reauthLive(env, [con.id]); // Gerät dieser Person verliert den Zugang zur Live-Verbindung
  return json({ ok: true, name: p.name });
}
/**
 * Person aus allen Partien, Wartelisten und der Spieleliste entfernen; Warteliste rückt nach.
 * Eröffnete Tische bleiben (die Person bleibt dann als Gastgeber ohne PIN stehen). Schon gelöschte Tische zählen nicht: Sie gehen
 * mit der Person endgültig weg, sonst bliebe ihr Name wegen eines Tisches stehen, den niemand mehr sieht.
 */
export async function orgaDelete(req: Request, env: Env, con: ConRow, id: string) {
  await requireOrga(req, env, con);
  const p = await personById(env, con, id);
  const { results: seats } = await env.DB.prepare("SELECT s.table_id, s.kind, t.game FROM seats s JOIN game_tables t ON t.id = s.table_id WHERE s.person_id = ? AND t.status != 'deleted'").bind(p.id).all<{ table_id: string; kind: string; game: string }>();
  const HOSTS = "EXISTS (SELECT 1 FROM game_tables WHERE con_id = ?2 AND host_id = ?1 AND status != 'deleted')";
  const tids = [...new Set(seats.filter(s => s.kind === 'player').map(s => s.table_id))], before = new Map<string, Awaited<ReturnType<typeof waitIds>>>();
  for (const tid of tids) before.set(tid, await waitIds(env, tid));
  const promote = (tid: string) => env.DB.prepare(
    `UPDATE seats SET kind = 'player' WHERE id IN (SELECT id FROM seats WHERE table_id = ?1 AND kind = 'wait' ORDER BY created_ms, id
     LIMIT max(0, (SELECT max_players FROM game_tables WHERE id = ?1) - (SELECT COUNT(*) FROM seats WHERE table_id = ?1 AND kind = 'player')))`).bind(tid);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM seats WHERE person_id = ?').bind(p.id),
    ...seats.map(s => promote(s.table_id)),
    ...seats.map(s => logStmt(env, { con: con.id, table: s.table_id, action: s.kind === 'wait' ? 'warteliste-entfernt' : 'entfernt', person: p.name, actor: 'Orga', details: 'Benutzer gelöscht', game: s.game })),
    env.DB.prepare('DELETE FROM brought_games WHERE person_id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM game_interest WHERE person_id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM market_items WHERE seller_id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM market_messages WHERE buyer_id = ? OR from_id = ?').bind(p.id, p.id),
    env.DB.prepare('DELETE FROM direct_messages WHERE from_id = ? OR to_id = ?').bind(p.id, p.id),
    env.DB.prepare('DELETE FROM cook_entries WHERE con_id = ? AND who = ?').bind(con.id, 'p:' + p.id),
    dropResets(env, p.id),
    // Erst beim Speichern entscheiden, ob sie noch Gastgeber ist (gerade eröffnete Tische zählen mit)
    env.DB.prepare('UPDATE people SET pin_hash = NULL, pin_salt = NULL, email = NULL WHERE id = ?').bind(p.id),
    env.DB.prepare(`DELETE FROM game_tables WHERE con_id = ?2 AND host_id = ?1 AND status = 'deleted' AND NOT ${HOSTS}`).bind(p.id, con.id),
    env.DB.prepare(`DELETE FROM people WHERE id = ?1 AND NOT ${HOSTS}`).bind(p.id, con.id),
    env.DB.prepare('DELETE FROM person_sessions WHERE person_id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM notify_prefs WHERE person_id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM runde_gesucht WHERE person_id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM runde_einladung WHERE person_id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM calendar_keys WHERE person_id = ?').bind(p.id), // Kalender-Abo endet mit
    logStmt(env, { con: con.id, action: 'benutzer-geloescht', person: p.name, actor: 'Orga' }), bump(env, con.id),
  ]);
  for (const tid of tids) { // Nachgerückte protokollieren und benachrichtigen
    const t = await env.DB.prepare('SELECT * FROM game_tables WHERE id = ?').bind(tid).first<TableRow>();
    if (t) await logPromoted(env, con, t, (before.get(tid) || []).filter(w => w.person_id !== p.id));
  }
  await reauthLive(env, [con.id]); // Gerät dieser Person verliert den Zugang zur Live-Verbindung
  return json({ ok: true, name: p.name, partien: seats.filter(s => s.kind === 'player').length, warteliste: seats.filter(s => s.kind === 'wait').length, pin: !!p.pin_hash });
}
