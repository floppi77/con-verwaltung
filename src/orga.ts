import { validTheme, barColor } from './theme';
import { noteChanges } from './module/protokoll/protokoll';
import type { Env } from './env';
import { nameModeOf } from './names';
import { langOf, tf } from './i18n/i18n';
import { ApiError, json, readBody } from './http';
import { randomToken, sha256Hex } from './crypto';
import { checkLock, clearFails, clientIp, recordFail } from './lock';
import { type ConRow, EXTRA_KEYS, PLAN_ADMIN_MSG, bump, conFormStamp, logStmt, orgaOf, requireOrga, settingsOf, tableFieldsOf, boardClosed, reauthLive, STALE_LIST, range, endTooSoon, movesIntoPast, PAST_ADMIN_MSG } from './con';
import { conInput } from './validate';
import { line, nameKey } from './rules';
import { datePlus, whenText, zonedMs } from './tz';
import type { TableRow } from './module/pinnwand/tables';
import { changePush, kickReminders, movedPush } from './module/pinnwand/benachrichtigungen';
import { publicCon } from './module/pinnwand/board';
import { openSecret, sealSecret } from './mailsend';
import { autoOf } from './purge';
import { daysBetween, moveCheck, moveChoice, moveLog, moveStmts } from './umzug';
import { loadRegSettings } from './module/anmeldung/registration';

const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
const SESSION_MS = 30 * 864e5;

/** Bezeichnungen der Con-Einstellungen fürs Protokoll. */
export const CON_LABELS: Record<string, string> = {
  name: 'Name', subtitle: 'Untertitel', firstDay: 'Erster Tag', lastDay: 'Letzter Tag', startTime: 'Beginn', endTime: 'Ende', status: 'Status',
  signupOnlyDuring: 'Mitspielen nur während der Con', tablesFrom: 'Tische eröffnen ab', logoUrl: 'Logo', faviconUrl: 'Favicon', theme: 'Farbschema', place: 'Ort',
  boardClosed: 'Pinnwand nur für Angemeldete', nameMode: 'Namen auf der Pinnwand', selfCater: 'Selbstversorger-Con',
  // Felder beim Tisch eröffnen (sonst stünden interne Namen wie „tableFields.level“ im Protokoll)
  'tableFields.room': 'Feld „Raum“', 'tableFields.spot': 'Feld „Tisch“', 'tableFields.duration': 'Feld „Spieldauer“',
  'tableFields.description': 'Feld „Hinweise zur Partie“', 'tableFields.level': 'Feld „Schwierigkeit“', 'tableFields.explains': 'Feld „Ich erkläre die Regeln“', 'tableFields.explainer': 'Feld „Regelerklärer benötigt“',
  'tableFields.multiDayAll': 'Dauerspiele für alle', 'tableFields.roomPlan': 'Raumpläne',
  ...Object.fromEntries([1, 2, 3].flatMap(n => { const k = 'tableFields.extra' + (n > 1 ? n : '');
    return [[k + '.on', 'Eigenes Feld ' + n], [k + '.label', 'Eigenes Feld ' + n + ': Beschriftung'], [k + '.required', 'Eigenes Feld ' + n + ': Pflichtfeld']]; })),
};

/* ---------- Orga-Zugänge (Link mit Schlüssel) ---------- */
/** Orga-Link einlösen: Schlüssel → Orga-Sitzung für diese Con. */
export async function orgaLogin(req: Request, env: Env, con: ConRow) {
  const lk = 'orga:' + con.id + ':' + clientIp(req);
  await checkLock(env, lk);
  const key = String((await readBody(req)).key ?? '');
  const hit = key.length >= 24 && await env.DB.prepare('SELECT label FROM orga_keys WHERE key_hash = ? AND con_id = ?').bind(await sha256Hex(key), con.id).first<{ label: string }>();
  if (!hit) { await recordFail(env, lk); fail(403, 'Dieser Orga-Link gilt nicht (mehr).'); }
  await clearFails(env, lk);
  const token = randomToken(), now = Date.now();
  await env.DB.prepare("INSERT INTO sessions (token_hash, kind, con_id, expires_ms, created_ms, label) VALUES (?, 'orga', ?, ?, ?, ?)").bind(await sha256Hex(token), con.id, now + SESSION_MS, now, (hit as { label: string }).label || '').run();
  return json({ token, expiresMs: now + SESSION_MS });
}
async function requireAdmin(req: Request, env: Env, con: ConRow) {
  if (!(await orgaOf(req, env, con)).admin) fail(401, 'Nur für den Admin.');
}
export async function listOrgaKeys(req: Request, env: Env, con: ConRow) {
  await requireAdmin(req, env, con);
  const { results } = await env.DB.prepare('SELECT key_hash, label, created_ms, key_enc, printed FROM orga_keys WHERE con_id = ? ORDER BY created_ms').bind(con.id).all<{ key_hash: string; label: string; created_ms: number; key_enc: string | null; printed: number }>();
  return json({ keys: results.map(k => ({ id: k.key_hash.slice(0, 16), label: k.label, createdMs: k.created_ms, viewable: !!k.key_enc, printed: !!k.printed })) });
}
/** Admin: einen vergebenen Orga-Link wieder anzeigen (nur Links, die seit dem Update verschlüsselt mitgespeichert sind). */
export async function showOrgaKey(req: Request, env: Env, con: ConRow) {
  await requireAdmin(req, env, con);
  const id = String((await readBody(req)).id ?? '');
  if (!/^[0-9a-f]{16}$/.test(id)) fail(400, 'Ungültiger Zugang.');
  const k = await env.DB.prepare('SELECT key_enc FROM orga_keys WHERE con_id = ? AND substr(key_hash, 1, 16) = ?').bind(con.id, id).first<{ key_enc: string | null }>();
  if (!k) fail(404, 'Diesen Zugang gibt es nicht mehr.');
  if (!k!.key_enc) fail(409, 'Dieser Orga-Link wurde vor dem Update angelegt und lässt sich nicht mehr anzeigen. Bei Bedarf einen neuen erstellen und diesen sperren.');
  try { return json({ key: await openSecret(env.SETUP_CODE, k!.key_enc!, 'orga-link') }); }
  catch { return fail(409, 'Der Link lässt sich nicht mehr lesen (wurde der Einrichtungscode geändert?). Bitte einen neuen Orga-Link erstellen.'); }
}
/** Neuer Orga-Link; der Schlüssel wird nur jetzt einmal angezeigt. */
export async function createOrgaKey(req: Request, env: Env, con: ConRow) {
  await requireAdmin(req, env, con);
  const b = await readBody(req), label = line(b.label, 40, 'eine Bezeichnung', false);
  const key = randomToken(24);
  // zusätzlich verschlüsselt, damit der Admin den Link später wieder anzeigen kann (ohne Einrichtungscode: nur Prüfwert)
  const enc = await sealSecret(env.SETUP_CODE, key, 'orga-link').catch(() => null);
  await env.DB.prepare('INSERT INTO orga_keys (key_hash, con_id, label, created_ms, key_enc, printed) VALUES (?, ?, ?, ?, ?, ?)').bind(await sha256Hex(key), con.id, label, Date.now(), enc, b.printed === true ? 1 : 0).run(); // printed: steckt im QR-Code der gedruckten Orga-Hinweise
  return json({ key }, 201);
}
/** Orga-Link sperren; laufende Orga-Sitzungen dieser Con enden mit. */
export async function deleteOrgaKey(req: Request, env: Env, con: ConRow) {
  await requireAdmin(req, env, con);
  const id = String((await readBody(req)).id ?? '');
  if (!/^[0-9a-f]{16}$/.test(id)) fail(400, 'Ungültiger Zugang.');
  const [, r] = await env.DB.batch([env.DB.prepare('INSERT INTO erased (id, at_ms) SELECT key_hash, ? FROM orga_keys WHERE con_id = ? AND substr(key_hash, 1, 16) = ? ON CONFLICT(id) DO NOTHING').bind(Date.now(), con.id, id), // bleibt gesperrt, auch wenn eine Sicherung zurückgespielt wird
    env.DB.prepare('DELETE FROM orga_keys WHERE con_id = ? AND substr(key_hash, 1, 16) = ?').bind(con.id, id)]);
  if (!r.meta.changes) fail(404, 'Diesen Zugang gibt es nicht mehr.');
  await env.DB.prepare("DELETE FROM sessions WHERE kind = 'orga' AND con_id = ?").bind(con.id).run();
  await reauthLive(env, [con.id]); // offene Live-Verbindungen dieses Zugangs enden mit
  return json({ ok: true });
}

/* ---------- Räume und Tische (Listen für die Auswahl beim Tisch eröffnen) ---------- */
const PLACES = {
  rooms: { table: 'rooms', col: 'room', key: 'rooms', max: 40, one: 'Raum', many: 'Räume', name: 'einen Raumnamen', inIt: 'Im Raum', at: 'Raum' },
  spots: { table: 'table_spots', col: 'spot', key: 'spots', max: 200, one: 'Tisch', many: 'Tische', name: 'einen Tischnamen', inIt: 'Am Tisch', at: 'Tisch' },
} as const;
export const saveRooms = (req: Request, env: Env, con: ConRow) => savePlaces(req, env, con, PLACES.rooms);
export const saveSpots = (req: Request, env: Env, con: ConRow) => savePlaces(req, env, con, PLACES.spots);
async function savePlaces(req: Request, env: Env, con: ConRow, K: typeof PLACES[keyof typeof PLACES]) {
  await requireOrga(req, env, con);
  return json(await applyPlaces(env, con, K, await readBody(req)));
}
/**
 * Änderungshistorie: Raum- bzw. Tischliste auf einen früheren Stand setzen. Über die gleichen Regeln wie beim Speichern –
 * Einträge, die es (unter anderem Namen) noch gibt, werden umbenannt, damit Partien und Tische mitziehen.
 */
export async function restorePlaces(env: Env, con: ConRow, which: 'rooms' | 'spots', want: { id?: string; name: string; hint?: string; room?: string }[]) {
  const K = PLACES[which];
  const now = (await env.DB.prepare(`SELECT id, name FROM ${K.table} WHERE con_id = ?`).bind(con.id).all<{ id: string; name: string }>()).results;
  const list = want.map(w => ({ name: w.name, hint: w.hint || '', from: now.find(n => n.id === w.id)?.name || '', ...(which === 'spots' ? { room: w.room || '' } : {}) }));
  await applyPlaces(env, con, K, { [K.key]: list });
}
async function applyPlaces(env: Env, con: ConRow, K: typeof PLACES[keyof typeof PLACES], b: Record<string, unknown>) {
  // Die Seite schickt mit, von welchem Stand sie ausgeht: hat inzwischen jemand anderes die Liste geändert, nicht still überschreiben
  if (Array.isArray(b.base)) {
    const cur = (await env.DB.prepare(`SELECT name, hint${K.table === 'table_spots' ? ', room' : ''} FROM ${K.table} WHERE con_id = ?`).bind(con.id).all<Record<string, unknown>>()).results;
    const norm = (list: Record<string, unknown>[]) => list.slice(0, 300).map(x => JSON.stringify([String(x?.name ?? ''), String(x?.hint ?? ''), String(x?.room ?? '')])).sort();
    if (JSON.stringify(norm(cur)) !== JSON.stringify(norm(b.base as Record<string, unknown>[]))) throw new ApiError(409, STALE_LIST, { stale: true });
  }
  const list = Array.isArray(b[K.key]) ? b[K.key] as Record<string, unknown>[] : fail(400, 'Ungültige Liste.');
  if (list.length > K.max) fail(400, 'Höchstens ' + K.max + ' ' + K.many + '.');
  const places = list.map((r: Record<string, unknown>, i: number) => ({ name: line(r?.name, 60, K.name), hint: line(r?.hint, 60, 'einen Hinweis', false), from: r?.from ? String(r.from) : '', sort: i,
    room: r?.room === undefined ? undefined : line(r.room, 60, 'einen Raum', false) }));
  const keys = places.map(r => nameKey(r.name));
  const twin = places.find((r, i) => keys.indexOf(keys[i]) !== i);
  if (twin) {
    const first = places[keys.indexOf(nameKey(twin.name))].name;
    fail(400, first.toLowerCase() === twin.name.toLowerCase() ? 'Jeder ' + K.one + ' darf nur einmal vorkommen: „' + twin.name + '“ gibt es schon.' : '„' + twin.name + '“ und „' + first + '“ gelten als gleich (Satz- und Leerzeichen zählen nicht). Bitte einen deutlicher anderen Namen wählen.');
  }
  // Umbenennen: Partien ziehen mit. Entfernte Einträge dürfen keine kommenden Partien mehr haben.
  const { results: old } = await env.DB.prepare(`SELECT * FROM ${K.table} WHERE con_id = ?`).bind(con.id).all<{ id: string; name: string; name_key: string; room?: string; x?: number | null; y?: number | null }>();
  // „3“ wird überall als „Tisch 3“ gezeigt: daneben kein zweiter Tisch, der wirklich so heißt (was es schon gibt, darf bleiben)
  if (K.table === 'table_spots') {
    const shown = (n: string) => nameKey(n).replace(/^tisch(?=\d)/, ''), known = new Set(old.map(o => o.name_key));
    const same = places.find((r, i) => places.some((x, j) => j < i && shown(x.name) === shown(r.name) && !(known.has(nameKey(x.name)) && known.has(nameKey(r.name)))));
    if (same) fail(400, 'Einen „Tisch ' + shown(same.name) + '“ gibt es schon. Bitte einen anderen Namen wählen, sonst sehen beide gleich aus.');
  }
  // Gleiche Einträge behalten ihre ID (Tischlinks mit QR-Code bleiben beim Umsortieren und Umbenennen gültig)
  const usedIds = new Set<string>();
  const keepId = (r: { name: string; from: string }) => {
    const id = old.find(o => o.name_key === nameKey(r.from || r.name))?.id;
    if (id && !usedIds.has(id)) { usedIds.add(id); return id; }
    return crypto.randomUUID(); // z. B. „A“ heißt jetzt „B“ und ein neues „A“ kommt dazu
  };
  // Tische: Raum aus der Raumliste (leer = in jedem Raum); ohne Angabe bleibt der bisherige Raum des Tisches
  const spotRoom = new Map<string, string>();
  if (K.table === 'table_spots') {
    const rooms = (await env.DB.prepare('SELECT name, name_key FROM rooms WHERE con_id = ?').bind(con.id).all<{ name: string; name_key: string }>()).results;
    for (const r of places) {
      const prev = old.find(o => o.name_key === nameKey(r.from || r.name));
      const want = r.room === undefined ? (prev?.room || '') : r.room;
      const hit = want ? rooms.find(x => x.name_key === nameKey(want)) : null;
      if (want && !hit && r.room !== undefined) fail(400, 'Tisch „' + r.name + '“: Bitte einen Raum aus der Raumliste wählen.');
      spotRoom.set(r.name, hit ? hit.name : '');
    }
  }
  // Was aus jedem bisherigen Eintrag wird: umbenannt (auch nur anders geschrieben), beim Löschen umgezogen – oder ersatzlos weg
  const mv = b.moveTo as { from?: string; to?: string } | undefined, target = new Map<string, string>();
  for (const o of old) {
    const r = places.find(r => r.from && nameKey(r.from) === o.name_key) || places.find(r => nameKey(r.name) === o.name_key && !(r.from && old.some(x => x.name_key === nameKey(r.from))));
    if (r) target.set(o.name_key, r.name);
  }
  const renamed = old.filter(o => target.has(o.name_key) && target.get(o.name_key) !== o.name);
  let movedFrom: typeof old[number] | undefined;
  if (mv?.from) {
    const to = places.find(r => nameKey(r.name) === nameKey(String(mv.to ?? '')));
    movedFrom = old.find(o => o.name_key === nameKey(String(mv.from)));
    if (!to || !movedFrom) fail(400, 'Bitte wähle, wohin die Tische umziehen.');
    target.set(movedFrom!.name_key, to!.name);
  }
  // Eintrag samt seinen kommenden Partien löschen (ausdrücklich gewählt; n = so viele hat die Seite angezeigt)
  const drop = b.dropTables as { from?: string; n?: number } | undefined, dropKey = drop?.from ? nameKey(String(drop.from)) : '';
  const now = Date.now(), ahead = (await env.DB.prepare("SELECT * FROM game_tables WHERE con_id = ? AND status != 'deleted' AND start_ms + duration_min * 60000 > ? ORDER BY start_ms").bind(con.id, now).all<TableRow>()).results;
  const at = (t: TableRow) => nameKey(String((K.col === 'room' ? t.room : t.spot) || ''));
  for (const o of old.filter(o => !target.has(o.name_key))) {
    const n = ahead.filter(t => at(t) === o.name_key).length;
    if (n && o.name_key === dropKey) { if (n !== Number(drop!.n)) throw new ApiError(409, STALE_LIST, { stale: true }); continue; }
    if (n) fail(409, K.inIt + ' „' + o.name + '“ ' + (n === 1 ? 'ist noch eine Partie' : 'sind noch ' + n + ' Partien') + ' geplant. Bitte erst verlegen.');
  }
  const dropped = dropKey && !target.has(dropKey) ? ahead.filter(t => at(t) === dropKey) : [];
  // Umzug: Ein Tisch trägt zur selben Zeit nur eine Partie (Dauerspiele zählen nicht) – wie beim Verlegen einer einzelnen Partie
  const moving = movedFrom ? ahead.filter(t => at(t) === movedFrom!.name_key) : [], dest = movedFrom ? target.get(movedFrom.name_key)! : '';
  if (K.col === 'spot') for (const t of moving.filter(t => !t.multi_day)) {
    const busy = ahead.find(x => !moving.includes(x) && !x.multi_day && target.get(at(x)) === dest && x.start_ms < t.start_ms + t.duration_min * 60e3 && x.start_ms + x.duration_min * 60e3 > t.start_ms);
    if (busy) fail(409, '„' + t.game + '“ (' + whenText(t.start_ms, con.time_zone) + ') kann nicht umziehen: ' + (/^\d/.test(dest) ? 'Tisch ' + dest : '„' + dest + '“') + ' ist dann schon belegt („' + busy.game + '“). Bitte einen anderen Tisch wählen oder die Partie zuerst verlegen.');
  }
  // Alte Schreibweise → neuer Name, in einem Schritt: So geht es auch gut, wenn zwei Einträge ihre Namen tauschen
  const pairsOf = async (table: string, col: string) => JSON.stringify((await env.DB.prepare(`SELECT DISTINCT ${col} AS v FROM ${table} WHERE con_id = ? AND ${col} != ''`).bind(con.id).all<{ v: string }>()).results
    .map(x => [x.v, target.get(nameKey(x.v)) ?? x.v]).filter(([v, to]) => v !== to));
  const follow = async (table: string, col: string) => env.DB.prepare(`UPDATE ${table} SET ${col} = (SELECT json_extract(j.value, '$[1]') FROM json_each(?2) j WHERE json_extract(j.value, '$[0]') = ${table}.${col})
    WHERE con_id = ?1 AND ${col} IN (SELECT json_extract(value, '$[0]') FROM json_each(?2))`).bind(con.id, await pairsOf(table, col));
  const destRoom = K.col === 'spot' && dest ? spotRoom.get(dest) || '' : '';
  const follows = [await follow('game_tables', K.col), ...(K.col === 'room' ? [await follow('programme', 'room'), await follow('table_spots', 'room')] : []),
    // Der neue Tisch steht fest in einem Raum: Die Partien ziehen auch dorthin
    ...(destRoom && moving.length ? [env.DB.prepare("UPDATE game_tables SET room = ? WHERE con_id = ? AND room != '' AND id IN (SELECT value FROM json_each(?))").bind(destRoom, con.id, JSON.stringify(moving.map(t => t.id)))] : [])];
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM ${K.table} WHERE con_id = ?`).bind(con.id),
    ...places.map(r => K.table === 'table_spots'
      ? (() => {
        // Platz auf dem Raumplan bleibt, solange der Tisch im selben Raum steht
        const tid = keepId(r), prev = old.find(o => o.id === tid), room = spotRoom.get(r.name) || '';
        const keep = prev && (prev.room || '') === room;
        return env.DB.prepare('INSERT INTO table_spots (id, con_id, name, name_key, hint, sort, room, x, y) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(tid, con.id, r.name, nameKey(r.name), r.hint, r.sort, room, keep ? prev!.x ?? null : null, keep ? prev!.y ?? null : null);
      })()
      : env.DB.prepare(`INSERT INTO ${K.table} (id, con_id, name, name_key, hint, sort) VALUES (?, ?, ?, ?, ?, ?)`).bind(keepId(r), con.id, r.name, nameKey(r.name), r.hint, r.sort)),
    ...dropped.flatMap(t => [env.DB.prepare("UPDATE game_tables SET status = 'deleted' WHERE id = ?").bind(t.id), logStmt(env, { con: con.id, table: t.id, action: 'geloescht', actor: 'Orga', game: t.game })]),
    // Partien, Programm und Tische ziehen mit; Tische eines ersatzlos gelöschten Raums stehen danach in „jeder Raum“
    ...follows,
    ...(K.table === 'rooms' ? [
      env.DB.prepare("UPDATE table_spots SET room = '' WHERE con_id = ?1 AND room != '' AND room NOT IN (SELECT name FROM rooms WHERE con_id = ?1)").bind(con.id),
      // Tische, die dabei den Raum wechseln, verlieren ihren Platz auf dem Plan; Pläne gelöschter Räume fallen weg
      env.DB.prepare(`UPDATE table_spots SET x = NULL, y = NULL WHERE con_id = ? AND x IS NOT NULL AND room NOT IN (SELECT name FROM rooms WHERE con_id = ?)`).bind(con.id, con.id),
      env.DB.prepare('DELETE FROM room_plans WHERE con_id = ? AND room_id NOT IN (SELECT id FROM rooms WHERE con_id = ?)').bind(con.id, con.id),
    ] : []),
    bump(env, con.id),
  ]);
  // Umgezogene Partien: Nachricht an alle, die damit rechnen (Umbenennen allein ist kein Umzug)
  for (const t of moving) await changePush(env, con, t, { ...t, [K.col]: dest, ...(destRoom && t.room ? { room: destRoom } : {}) }, '');
  for (const t of dropped) await changePush(env, con, t, null, '');
  return { ok: true, renamed: renamed.length, moved: moving.length, dropped: dropped.length };
}

/* ---------- Con-Einstellungen ---------- */
/** Ansprechpersonen für die Fußzeile des Aushangs (gespeichert, damit eine Vorlage sie übernimmt). */
export async function printContact(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  if (req.method === 'GET') return json({ kontakt: (settingsOf(con) as unknown as { printContact?: string }).printContact || '' });
  const kontakt = line((await readBody(req)).kontakt, 80, 'die Ansprechpersonen', false);
  await env.DB.prepare(`UPDATE cons SET settings = ${kontakt ? "json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.printContact', ?)" : "json_remove(COALESCE(NULLIF(settings, ''), '{}'), '$.printContact')"} WHERE id = ?`)
    .bind(...(kontakt ? [kontakt, con.id] : [con.id])).run();
  return json({ kontakt });
}
/** Orga: Name, Zeitraum, „Mitspielen nur während der Con“, „Tische ab“. Kommende Tische müssen im Zeitraum bleiben. */
export async function saveSettings(req: Request, env: Env, con: ConRow) {
  const who = await requireOrga(req, env, con);
  const b = await readBody(req);
  // Seite mit altem Stand (andere Person, anderes Gerät, Demo zurückgesetzt): nicht überschreiben
  if (b.stamp !== undefined && b.stamp !== conFormStamp(con)) {
    throw new ApiError(409, 'Die Einstellungen der Con wurden inzwischen geändert (von jemand anderem oder auf einem anderen Gerät). Bitte die Seite neu laden und die Änderung noch einmal machen.', { stale: true });
  }
  const c = conInput({ ...b, slug: con.slug }, con.time_zone);
  let tablesFrom = String(b.tablesFrom ?? '').trim();
  if (tablesFrom) {
    const m = tablesFrom.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})$/);
    if (!m) fail(400, 'Bitte Datum und Uhrzeit für „Tische eröffnen ab“ wählen.');
    tablesFrom = m![1] + ' ' + m![2];
  }
  const offDays = daysBetween(con.first_day, c.firstDay), oldFrom = settingsOf(con).tablesFrom || '';
  const url = (v: unknown, label: string) => { const u = String(v ?? '').trim(); if (u && (!/^https:\/\/[^\s"'<>]+$/i.test(u) || u.length > 500)) fail(400, label + ': bitte eine vollständige Adresse mit https:// eingeben (oder leer lassen).'); return u; };
  const settings = { ...settingsOf(con), signupOnlyDuring: b.signupOnlyDuring !== false, tablesFrom,
    logoUrl: b.logoUrl === undefined ? settingsOf(con).logoUrl : url(b.logoUrl, 'Logo'), faviconUrl: b.faviconUrl === undefined ? settingsOf(con).faviconUrl : url(b.faviconUrl, 'Favicon'),
    tableFields: b.tableFields === undefined ? settingsOf(con).tableFields : (() => {
      const t = tableFieldsOf(b.tableFields);
      EXTRA_KEYS.forEach((k, i) => {
        const raw = (b.tableFields as any)?.[k], n = i + 1;
        if (raw?.on === true && !String(raw.label ?? '').trim()) fail(400, 'Bitte das eigene Feld ' + n + ' beschriften (z. B. „Tisch-Nr.“) oder ausschalten.');
        if (String(raw?.label ?? '').trim().length > 20) fail(400, 'Die Beschriftung des eigenen Felds ' + n + ' darf höchstens 20 Zeichen haben.');
      });
      return t; })(),
    place: c.place ?? settingsOf(con).place,
    theme: b.theme === undefined ? settingsOf(con).theme : (validTheme(b.theme) ?? fail(400, 'Bitte ein Farbschema aus der Liste oder eigene Farben wie #1e6b3c wählen.')) } as Record<string, unknown>;
  // Name, Zeitraum, Ort und Aussehen gehören zur Vorplanung: Orga-Links ändern hier nur, was die Pinnwand vor Ort betrifft
  const was = settingsOf(con), look = (x: Record<string, unknown>) => JSON.stringify([x.logoUrl, x.faviconUrl, x.place, x.theme]);
  if (!who.admin && (look(settings) !== look(was as unknown as Record<string, unknown>) || c.name !== con.name || c.subtitle !== (con.subtitle || '') || c.firstDay !== con.first_day || c.lastDay !== con.last_day
    || c.startTime !== con.start_time || c.endTime !== con.end_time || c.timeZone !== con.time_zone)) fail(403, PLAN_ADMIN_MSG);
  // Neuer Zeitraum: Was an den alten Tagen hängt, zieht mit, fällt weg oder bleibt. Die Seite fragt (askMove), ohne Antwort wird nichts gespeichert.
  const found = await moveCheck(env, con, c), how = found.ask ? moveChoice(b.move, found.ask) : {};
  if (found.ask && !how) {
    if (b.askMove === true) throw new ApiError(409, 'Zu den bisherigen Con-Tagen gibt es schon Einträge. Bitte wähle, was damit geschehen soll.', { move: found.ask });
    const { n, game } = found.must;
    if (n) fail(409, (n === 1 ? '1 Tisch („' : n + ' Tische (z. B. „') + game + '“) läge' + (n === 1 ? '' : 'n') + ' außerhalb des neuen Zeitraums. Bitte erst verschieben oder löschen.');
  }
  // „Tische eröffnen ab“ zieht mit, wenn es niemand geändert hat und die Tische mitziehen oder es sonst nach dem Con-Ende läge
  const tooLate = (v: string) => !!v && zonedMs(v.slice(0, 10), v.slice(11), c.timeZone) >= zonedMs(c.lastDay, c.endTime, c.timeZone);
  const dragFrom = !!offDays && !!tablesFrom && tablesFrom === oldFrom && (how?.tables === 'shift' || tooLate(tablesFrom));
  if (dragFrom) settings.tablesFrom = tablesFrom = datePlus(tablesFrom.slice(0, 10), offDays) + tablesFrom.slice(10);
  if (tooLate(tablesFrom)) fail(400, '„Tische eröffnen ab“ muss vor dem Con-Ende liegen.');
  // Pinnwand nur für Angemeldete: true/false fest, null = automatisch
  if (b.boardClosed !== undefined) { if (b.boardClosed === null) delete settings.boardClosed; else settings.boardClosed = b.boardClosed === true; }
  if (b.nameMode !== undefined) { if (b.nameMode === 'nick') settings.nameMode = 'nick'; else delete settings.nameMode; } // nur für neue Einträge
  // Entwurf/aktiv/Archiv stellt nur ein Admin um (POST cons/status) – nicht über den Umweg der Con-Einstellungen
  if (b.status !== undefined && b.status !== con.status) fail(403, 'Ob eine Con Entwurf, aktiv oder archiviert ist, stellt nur ein Admin auf der Startseite um.');
  const status = con.status; // nur fürs Protokoll – gespeichert wird der Status hier nie
  // Ende nachträglich in der Vergangenheit: nur Admins, bei eingeschalteter Automatik mit Rückfrage; die Löschfristen zählen ab jetzt
  const oldEnd = range(con).endMs, newEnd = zonedMs(c.lastDay, c.endTime, c.timeZone), now = Date.now(), auto = Object.keys(autoOf(con)).length > 0;
  if (!who.admin && endTooSoon(oldEnd, newEnd, auto, now)) fail(403, PAST_ADMIN_MSG);
  if (movesIntoPast(oldEnd, newEnd, now)) {
    if (auto && b.confirmPast !== true)
      throw new ApiError(409, 'Mit diesem Ende liegt die Con in der Vergangenheit, und automatisches Löschen ist eingeschaltet: Die Fristen laufen ab jetzt, danach sind die Daten weg. Trotzdem speichern?', { confirmPast: true });
  }
  if (newEnd >= now) delete (settings as Record<string, unknown>).endMovedMs;
  else if (Math.abs(newEnd - oldEnd) > 60e3) settings.endMovedMs = now;
  const zoned = c.timeZone !== con.time_zone, { stmts: moved, gone } = await moveStmts(env, con, c, found, how || {}, settings);
  await env.DB.batch([
    env.DB.prepare('UPDATE cons SET name = ?, subtitle = ?, first_day = ?, last_day = ?, start_time = ?, end_time = ?, settings = ?, time_zone = ? WHERE id = ?')
      .bind(c.name, c.subtitle, c.firstDay, c.lastDay, c.startTime, c.endTime, JSON.stringify(settings), c.timeZone, con.id),
    ...moved,
    logStmt(env, { con: con.id, action: 'con-einstellungen', actor: 'Orga', details: c.firstDay + '–' + c.lastDay + ' ' + c.startTime + '–' + c.endTime + (zoned ? ', Zeitzone ' + con.time_zone + ' → ' + c.timeZone : '')
      + (found.ask && how ? moveLog(found.ask, how) : '') }),
    bump(env, con.id),
  ]);
  // fürs Protokoll: was sich geändert hat
  noteChanges(env, { name: con.name, subtitle: con.subtitle, firstDay: con.first_day, lastDay: con.last_day, startTime: con.start_time, endTime: con.end_time, status: con.status, ...settingsOf(con), endMovedMs: undefined },
    { name: c.name, subtitle: c.subtitle, firstDay: c.firstDay, lastDay: c.lastDay, startTime: c.startTime, endTime: c.endTime, status, ...settings, endMovedMs: undefined }, CON_LABELS);
  const fresh = await env.DB.prepare('SELECT * FROM cons WHERE id = ?').bind(con.id).first<ConRow>();
  const warnings: string[] = [];
  if (dragFrom) warnings.push(tf('„Tische eröffnen ab“ ist mit umgezogen: {*}.', await langOf(req, env), whenText(zonedMs(tablesFrom.slice(0, 10), tablesFrom.slice(11), c.timeZone), c.timeZone, await langOf(req, env))));
  if (offDays) {
    const rs = await loadRegSettings(env, con);
    if (rs.enabled && [rs.opensAt, rs.closesAt, rs.editUntil, rs.publicFrom, rs.freeCancelUntil].some(Boolean))
      warnings.push(tf('Die Termine der Anmeldung (Offen ab, Anmeldeschluss, Ändern und Stornieren) sind gleich geblieben. Bitte prüfe sie unter Anmeldung einrichten › Anmeldung.', await langOf(req, env)));
  }
  if (how?.tables && how.tables !== 'keep') {
    const soon = found.tables.some(x => !x.over && (how.tables === 'shift' || gone.includes(x.id)));
    if (soon && fresh!.status === 'active') await movedPush(env, fresh!, how.tables === 'shift', gone.length > 0);
    await kickReminders(env, con.id);
  }
  if (c.firstDay !== con.first_day || c.lastDay !== con.last_day) { // Zeitraum geändert: Wer hat Tage oder Nächte, die es nicht mehr gibt?
    const { results } = await env.DB.prepare(`SELECT DISTINCT g.id, (SELECT TRIM(first_name || ' ' || last_name) FROM registrants WHERE registration_id = g.id ORDER BY sort LIMIT 1) AS name
      FROM registrations g JOIN registrants p ON p.registration_id = g.id, json_each(p.days) d
      WHERE g.con_id = ?1 AND g.status IN ('pending', 'confirmed', 'waitlist') AND (d.value < ?2 OR d.value > ?3 OR (p.stay = 'night' AND d.value = ?3)) ORDER BY g.ref_no`).bind(con.id, c.firstDay, c.lastDay).all<{ name: string }>();
    if (results.length) warnings.push(tf(results.length === 1 ? 'Eine Anmeldung hat noch Tage oder Nächte außerhalb des neuen Zeitraums: {*}. Bitte unter „Anmeldungen“ anpassen.' : '{*} Anmeldungen haben noch Tage oder Nächte außerhalb des neuen Zeitraums: {*}. Bitte unter „Anmeldungen“ anpassen.', await langOf(req, env),
      ...(results.length === 1 ? [] : [results.length]), results.slice(0, 5).map(x => x.name).join(', ') + (results.length > 5 ? ' …' : '')));
  }
  return json({ ok: true, warnings, con: { ...publicCon(fresh!), color: barColor(settingsOf(fresh!).theme), boardClosed: await boardClosed(env, fresh!), boardClosedSetting: settingsOf(fresh!).boardClosed ?? null, nameMode: nameModeOf(fresh!), formStamp: conFormStamp(fresh!) } });
}
