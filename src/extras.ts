import type { Env } from './env';
import { modulesOf } from './modulkatalog';
import { ApiError, json, readBody } from './http';
import { sha256Hex } from './crypto';
import { type ConRow, type PersonRow, bump, logStmt, personOf, range, requireOrga, settingsOf } from './con';
import { line, multiline, nameKey, personName, nickname as nickInput } from './rules';
import { findPerson } from './people';
import { findByFull, freeDisplayName, fullNameIn, nameModeOf } from './names';
import { logPromoted, waitIds, type TableRow } from './tables';
import { cookInput, cookSettings, publicCooking } from './cooking';

const fail = (status: number, msg: string, data?: Record<string, unknown>): never => { throw new ApiError(status, msg, data); };

/* ================= Infos: Orga-Mitteilungen + Essenszeiten ================= */
export const MEALS = ['fruehstueck', 'mittag', 'abend'] as const;
export async function infosOf(env: Env, con: ConRow) {
  const { results } = await env.DB.prepare('SELECT id, text, created_ms FROM messages WHERE con_id = ? ORDER BY created_ms DESC').bind(con.id).all<{ id: string; text: string; created_ms: number }>();
  const st = settingsOf(con) as unknown as { essen?: Record<string, Record<string, string>>; mealPlan?: Record<string, string[]>; menu?: Menu };
  // Essen bzw. Kochen & Einkaufen aus: diese Teile der Infos fehlen
  const mods = modulesOf(con);
  return { meldungen: results.map(m => ({ id: m.id, text: m.text, atMs: m.created_ms })), essen: mods.essen ? st.essen || {} : {}, plan: mods.essen ? st.mealPlan || null : null, menu: mods.essen ? st.menu || {} : {},
    cooking: mods.selbstversorger ? await publicCooking(env, con) : null };
}
/** Was es zu essen gibt: {'2027-11-25': {abend: {normal: 'Gulasch', veg: 'Linsen', vegan: '…'}}} – leere Einträge fallen weg. */
type Menu = Record<string, Record<string, Partial<Record<'normal' | 'veg' | 'vegan', string>>>>;
const DIETS = ['normal', 'veg', 'vegan'] as const;
function menuInput(raw: unknown, days: Set<string>): Menu {
  const out: Menu = {}, r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, Record<string, Record<string, unknown>>>;
  for (const d of Object.keys(r)) {
    if (!days.has(d)) continue;
    for (const m of MEALS) for (const k of DIETS) {
      const v = line(r[d]?.[m]?.[k], 120, 'ein Gericht', false);
      if (v) ((out[d] ||= {})[m] ||= {})[k] = v;
    }
  }
  return out;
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
    await hub.pushAll(con.id, { title: '📣 Mitteilung der Orga', body: text.length > 180 ? text.slice(0, 177) + '…' : text, url: origin + '/c/' + con.slug + '#infos', tag: 'mitteilung' }, origin);
  } catch (e) { console.error('push mitteilung', e); }
  return json(await infosOf(env, con));
}
export async function deleteMessage(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const r = await env.DB.prepare('DELETE FROM messages WHERE id = ? AND con_id = ?').bind(String((await readBody(req)).id ?? ''), con.id).run();
  if (!r.meta.changes) fail(404, 'Diese Mitteilung gibt es nicht mehr.');
  await bump(env, con.id).run();
  return json(await infosOf(env, con));
}
/** Essenszeiten: {'2027-11-25': {fruehstueck:'08:00–10:00', mittag:'', abend:''}, …}; leer = „noch offen“.
 *  plan (freiwillig): welche Mahlzeiten es an welchem Con-Tag gibt, {'2027-11-25': ['abend'], …}; null = alle an allen Tagen. */
export async function saveMeals(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const body = await readBody(req);
  const essen = body.essen as Record<string, Record<string, unknown>> | undefined;
  let plan = (settingsOf(con) as unknown as { mealPlan?: Record<string, string[]> | null }).mealPlan ?? null;
  if (body.plan !== undefined) {
    if (body.plan === null) plan = null;
    else {
      const days = new Set(range(con).days.map(d => d.date)), raw = body.plan as Record<string, unknown>;
      if (typeof raw !== 'object' || Array.isArray(raw)) fail(400, 'Ungültiger Essensplan.');
      plan = {};
      for (const d of days) {
        const v = Array.isArray(raw[d]) ? (raw[d] as unknown[]).map(String) : [];
        plan[d] = MEALS.filter(m => v.includes(m));
      }
    }
  }
  const clean: Record<string, Record<string, string>> = {};
  for (const d of Object.keys(essen || {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) fail(400, 'Ungültiges Datum bei den Essenszeiten.');
    const row: Record<string, string> = {};
    for (const m of MEALS) { const v = line(essen![d]?.[m], 60, 'eine Essenszeit', false); if (v) row[m] = v; }
    if (Object.keys(row).length) clean[d] = row;
  }
  const prev = settingsOf(con) as unknown as { menu?: Menu };
  const menu = body.menu === undefined ? prev.menu || {} : menuInput(body.menu, new Set(range(con).days.map(d => d.date)));
  // Selbstversorger: Schalter, Art je Mahlzeit (kochen/bestellen/selbst) und Hinweis
  const cs = cookInput(body, con, cookSettings(con)), prevCs = cookSettings(con);
  const s = { ...settingsOf(con), essen: clean, mealPlan: plan, menu, selfCater: cs.selfCater ?? prevCs.selfCater, mealModes: cs.modes, mealNotes: cs.notes };
  await env.DB.batch([env.DB.prepare('UPDATE cons SET settings = ? WHERE id = ?').bind(JSON.stringify(s), con.id), bump(env, con.id)]);
  return json({ meldungen: (await infosOf(env, con)).meldungen, essen: clean, plan, menu, selfCater: s.selfCater, modes: s.mealModes, notes: s.mealNotes });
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
/** Alle Partien der Con kompakt; die App rechnet daraus Ranglisten. Personen über ihre ID (je Con eindeutig), Spiele über den Namen. */
export async function stats(_req: Request, env: Env, con: ConRow) {
  const r = range(con);
  const [tables, seats] = await env.DB.batch([
    env.DB.prepare("SELECT t.id, t.day, t.clock, t.start_ms, t.room, t.game, t.host_id, p.name AS host_name FROM game_tables t JOIN people p ON p.id = t.host_id WHERE t.con_id = ? AND t.status != 'deleted' AND t.start_ms >= ? AND t.start_ms <= ? ORDER BY t.start_ms").bind(con.id, r.fromMs, r.toMs),
    env.DB.prepare("SELECT s.table_id, s.person_id, p.name FROM seats s JOIN game_tables t ON t.id = s.table_id JOIN people p ON p.id = s.person_id WHERE t.con_id = ? AND t.status != 'deleted' AND s.kind = 'player'").bind(con.id),
  ]);
  const games: { name: string }[] = [], gi = new Map<string, number>(), people: { id: string; name: string }[] = [], pi = new Map<string, number>();
  const game = (n: string) => { const k = nameKey(n); if (!gi.has(k)) { gi.set(k, games.length); games.push({ name: n }); } return gi.get(k)!; };
  const person = (id: string, name: string) => { if (!pi.has(id)) { pi.set(id, people.length); people.push({ id, name }); } return pi.get(id)!; };
  const byTable = new Map<string, number[]>();
  for (const s of seats.results as { table_id: string; person_id: string; name: string }[]) {
    if (!byTable.has(s.table_id)) byTable.set(s.table_id, []);
    byTable.get(s.table_id)!.push(person(s.person_id, s.name));
  }
  const matches = (tables.results as { id: string; day: string; clock: string; start_ms: number; room: string; game: string; host_id: string; host_name: string }[]).map(t => {
    const p = byTable.get(t.id) || [];
    return { tag: t.day, uhrzeit: t.clock, startMs: t.start_ms, raum: t.room, g: game(t.game), host: person(t.host_id, t.host_name), p, n: p.length };
  });
  return json({ fromMs: r.fromMs, toMs: r.toMs, now: Date.now(), games, people, matches });
}

/* ================= Kalenderdatei ================= */
const icsText = (v: string) => v.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsDate = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
function icsFold(line: string) {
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
  const t = await env.DB.prepare("SELECT id, game, room, start_ms, duration_min FROM game_tables WHERE id = ? AND con_id = ? AND status != 'deleted'").bind(tableId, con.id)
    .first<{ id: string; game: string; room: string; start_ms: number; duration_min: number }>();
  if (!t) return new Response('Diese Partie gibt es nicht mehr.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  const now = Date.now(), link = url.origin + '/c/' + con.slug + '?t=' + encodeURIComponent(t.id);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Con-Verwaltung//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    'UID:' + t.id + '@con-verwaltung', 'DTSTAMP:' + icsDate(now), 'SEQUENCE:' + (Math.floor(now / 1000) % 2147483647),
    'DTSTART:' + icsDate(t.start_ms), 'DTEND:' + icsDate(t.start_ms + t.duration_min * 60e3),
    'SUMMARY:' + icsText('🎲 ' + t.game + ' (' + con.name + ')'), 'LOCATION:' + icsText(t.room),
    'DESCRIPTION:' + icsText('Spieltisch: ' + con.name + '\nZur Partie: ' + link), 'URL:' + link,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText(t.game + ' beginnt in 15 Minuten'), 'TRIGGER:-PT15M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'];
  return new Response(lines.map(icsFold).join('\r\n') + '\r\n', { headers: {
    'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'attachment; filename="partie.ics"', 'cache-control': 'no-store' } });
}

/* ================= Mitgebrachte Spiele ================= */
export async function broughtGames(_req: Request, env: Env, con: ConRow) {
  const { results: hot } = await env.DB.prepare('SELECT title_key, COUNT(*) AS n FROM game_interest WHERE con_id = ? GROUP BY title_key').bind(con.id).all<{ title_key: string; n: number }>();
  const { results } = await env.DB.prepare(
    `SELECT g.id, g.title, g.lendable, g.note, g.created_ms, p.id AS person_id, p.name, p.nickname FROM brought_games g JOIN people p ON p.id = g.person_id
     WHERE g.con_id = ? ORDER BY g.title_key, p.name_key`).bind(con.id).all<{ id: string; title: string; lendable: number; note: string; created_ms: number; person_id: string; name: string; nickname: string }>();
  return json({ games: results.map(g => ({ id: g.id, title: g.title, lendable: !!g.lendable, note: g.note, personId: g.person_id, name: g.name, nickname: g.nickname, createdMs: g.created_ms })),
    interest: Object.fromEntries(hot.map(h => [h.title_key, h.n])) });
}

/* Interesse an mitgebrachten Spielen: wer bestätigt angemeldet ist und bezahlt hat (kostenlos zählt als bezahlt).
   Hat die Con gar keine Anmeldungen (nutzt die Anmeldung nicht), dürfen alle, die auf der Pinnwand angemeldet sind.
   (Nicht am Schalter „Anmeldung ist offen“ festmachen – der geht nach Anmeldeschluss aus.) */
async function interestRight(env: Env, con: ConRow, personId: string): Promise<{ ok: boolean; why: string }> {
  const any = await env.DB.prepare('SELECT 1 AS ok FROM registrations WHERE con_id = ? LIMIT 1').bind(con.id).first();
  if (!any) return { ok: true, why: '' };
  const r = await env.DB.prepare(`SELECT g.status, (g.paid_ms IS NOT NULL OR COALESCE(g.amount_override, g.amount) = 0) AS paid
     FROM registrants p JOIN registrations g ON g.id = p.registration_id WHERE p.person_id = ? AND p.con_id = ?
     ORDER BY (g.status = 'confirmed') DESC, paid DESC LIMIT 1`).bind(personId, con.id).first<{ status: string; paid: number }>();
  if (!r) return { ok: false, why: 'Interesse zeigen können alle, die zur Con angemeldet sind und bezahlt haben. Verknüpfe dazu deine Anmeldung mit der Pinnwand: „Meine Anmeldung“ › „Auf die Pinnwand“.' };
  if (r.status !== 'confirmed') return { ok: false, why: 'Interesse zeigen geht, sobald deine Anmeldung bestätigt ist (nicht auf der Warteliste).' };
  if (!r.paid) return { ok: false, why: 'Interesse zeigen geht, sobald dein Beitrag bezahlt ist.' };
  return { ok: true, why: '' };
}
/** Eigener Stand: darf ich Interesse zeigen, und an welchen Spielen (Titel-Schlüssel)? */
export async function myGameInterest(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!;
  const right = await interestRight(env, con, p.id);
  const { results } = await env.DB.prepare('SELECT title_key FROM game_interest WHERE con_id = ? AND person_id = ?').bind(con.id, p.id).all<{ title_key: string }>();
  return json({ allowed: right.ok, why: right.why, keys: results.map(r => r.title_key) });
}
/** Interesse an einem Spiel zeigen oder zurücknehmen. */
export async function setGameInterest(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!;
  const b = await readBody(req);
  const key = nameKey(String(b.title ?? ''));
  if (!key) fail(400, 'Welches Spiel?');
  if (b.on !== false) {
    const right = await interestRight(env, con, p.id);
    if (!right.ok) fail(403, right.why);
    const g = await env.DB.prepare('SELECT 1 AS ok FROM brought_games WHERE con_id = ? AND title_key = ? LIMIT 1').bind(con.id, key).first();
    if (!g) fail(404, 'Dieses Spiel bringt niemand (mehr) mit.');
    await env.DB.batch([env.DB.prepare('INSERT OR IGNORE INTO game_interest (con_id, title_key, person_id, created_ms) VALUES (?, ?, ?, ?)').bind(con.id, key, p.id, Date.now()), bump(env, con.id)]);
  } else {
    await env.DB.batch([env.DB.prepare('DELETE FROM game_interest WHERE con_id = ? AND title_key = ? AND person_id = ?').bind(con.id, key, p.id), bump(env, con.id)]);
  }
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM game_interest WHERE con_id = ? AND title_key = ?').bind(con.id, key).first<{ n: number }>();
  return json({ ok: true, on: b.on !== false, count: n?.n || 0 });
}
/** Eintragen geht jederzeit (auch vor Con-Beginn); je Person höchstens 60 Spiele. */
export async function addBroughtGame(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!;
  const b = await readBody(req);
  const title = line(b.title, 100, 'den Namen des Spiels'), note = line(b.note, 120, 'eine Notiz', false);
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM brought_games WHERE con_id = ? AND person_id = ?').bind(con.id, p.id).first<{ n: number }>();
  if ((n?.n || 0) >= 60) fail(409, 'Du hast schon 60 Spiele eingetragen.');
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO brought_games (id, con_id, person_id, title, title_key, lendable, note, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(crypto.randomUUID(), con.id, p.id, title, nameKey(title), b.lendable === true ? 1 : 0, note, Date.now()),
      bump(env, con.id),
    ]);
  } catch (e) { if (/UNIQUE/i.test(String((e as Error)?.message))) fail(409, '„' + title + '“ hast du schon eingetragen.'); throw e; }
  return json({ ok: true }, 201);
}
async function ownGame(req: Request, env: Env, con: ConRow, id: string) {
  const g = await env.DB.prepare('SELECT * FROM brought_games WHERE id = ? AND con_id = ?').bind(id, con.id).first<{ id: string; person_id: string }>();
  if (!g) fail(404, 'Diesen Eintrag gibt es nicht mehr.');
  const p = await personOf(req, env, con, false);
  if (p?.id !== g!.person_id) await requireOrga(req, env, con);
  return g!;
}
export async function updateBroughtGame(req: Request, env: Env, con: ConRow, id: string) {
  const g = await ownGame(req, env, con, id), b = await readBody(req);
  const title = line(b.title, 100, 'den Namen des Spiels'), note = line(b.note, 120, 'eine Notiz', false);
  try {
    await env.DB.batch([env.DB.prepare('UPDATE brought_games SET title = ?, title_key = ?, lendable = ?, note = ? WHERE id = ?').bind(title, nameKey(title), b.lendable === true ? 1 : 0, note, g.id), bump(env, con.id)]);
  } catch (e) { if (/UNIQUE/i.test(String((e as Error)?.message))) fail(409, '„' + title + '“ hast du schon eingetragen.'); throw e; }
  return json({ ok: true });
}
export async function deleteBroughtGame(req: Request, env: Env, con: ConRow, id: string) {
  const g = await ownGame(req, env, con, id);
  await env.DB.batch([env.DB.prepare('DELETE FROM brought_games WHERE id = ?').bind(g.id), bump(env, con.id)]);
  return json({ ok: true });
}

/* ================= Orga: Personen umbenennen, PIN entfernen, löschen ================= */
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
    env.DB.prepare('UPDATE people SET pin_hash = NULL, pin_salt = NULL WHERE id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM person_sessions WHERE person_id = ?').bind(p.id),
    logStmt(env, { con: con.id, action: 'pin-entfernt', person: p.name, actor: 'Orga' }), bump(env, con.id),
  ]);
  return json({ ok: true, name: p.name });
}
/**
 * Person aus allen Partien, Wartelisten und der Spieleliste entfernen; Warteliste rückt nach.
 * Eröffnete Tische bleiben (die Person bleibt dann als Gastgeber ohne PIN stehen).
 */
export async function orgaDelete(req: Request, env: Env, con: ConRow, id: string) {
  await requireOrga(req, env, con);
  const p = await personById(env, con, id);
  const { results: seats } = await env.DB.prepare("SELECT s.table_id, s.kind, t.game FROM seats s JOIN game_tables t ON t.id = s.table_id WHERE s.person_id = ?").bind(p.id).all<{ table_id: string; kind: string; game: string }>();
  const hosts = await env.DB.prepare('SELECT COUNT(*) AS n FROM game_tables WHERE host_id = ?').bind(p.id).first<{ n: number }>();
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
    hosts?.n ? env.DB.prepare('UPDATE people SET pin_hash = NULL, pin_salt = NULL, email = NULL WHERE id = ?').bind(p.id) : env.DB.prepare('DELETE FROM people WHERE id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM person_sessions WHERE person_id = ?').bind(p.id),
    logStmt(env, { con: con.id, action: 'benutzer-geloescht', person: p.name, actor: 'Orga' }), bump(env, con.id),
  ]);
  for (const tid of tids) { // Nachgerückte protokollieren und benachrichtigen
    const t = await env.DB.prepare('SELECT * FROM game_tables WHERE id = ?').bind(tid).first<TableRow>();
    if (t) await logPromoted(env, con, t, (before.get(tid) || []).filter(w => w.person_id !== p.id));
  }
  return json({ ok: true, name: p.name, partien: seats.filter(s => s.kind === 'player').length, warteliste: seats.filter(s => s.kind === 'wait').length, pin: !!p.pin_hash });
}
