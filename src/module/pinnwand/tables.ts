import type { Env } from '../../env';
import { afterwards, guarded, onceId } from '../../folge';
import { ApiError, json, readBody } from '../../http';
import { type ConRow, type PersonRow, type Range, EXTRA_KEYS, boardClosed, extrasText, bump, runBump, liveTableFields, display, logStmt, needBoard, orgaOf, personOf, range, settingsOf, when } from '../../con';
import { zonedMs } from '../../tz';
import { DEFAULT_DURATION, duration, durationText, hasCoLead, isQuiz, line, makeGroups, maxPlayers, MAX_DESCRIPTION, MAX_WAITLIST, multiline, namedLine, nameKey, personName, tableClock } from '../../rules';
import { findPerson } from './people';
import { findByFull, freeDisplayName, fullNameIn, nameModeOf } from '../../names';
import { pushTo } from './push';
import { isCustomPick } from './quickpicks';
import { whenText } from '../../tz';
import { defaultLang, tf } from '../../i18n/i18n';
import { changePush, explainerPush, removedPush, favoritePush, seatFreed } from './benachrichtigungen';
import { foundStmt } from '../spielpartner/runde';

export interface TableRow {
  id: string; con_id: string; day: string; clock: string; start_ms: number; duration_min: number; game: string; room: string; spot?: string; extra: string; extra2: string; extra3: string; level?: string; explains?: number; explain_need?: number; explainer_id?: string | null;
  max_players: number; host_id: string; co_lead: string; description: string; status: string; groups_json: string | null; created_ms: number; multi_day?: number;
}
const endOf = (t: TableRow) => t.start_ms + t.duration_min * 60e3;
const fail = (status: number, msg: string, data?: Record<string, unknown>): never => { throw new ApiError(status, msg, data); };

async function loadTable(env: Env, con: ConRow, id: string): Promise<TableRow> {
  const t = await env.DB.prepare("SELECT * FROM game_tables WHERE id = ? AND con_id = ? AND status != 'deleted'").bind(id, con.id).first<TableRow>();
  return t || fail(404, 'Diesen Spieltisch gibt es nicht mehr.');
}
const counts = (env: Env, tableId: string) => env.DB.prepare(
  "SELECT SUM(kind = 'player') AS players, SUM(kind = 'wait') AS waiting FROM seats WHERE table_id = ?").bind(tableId).first<{ players: number | null; waiting: number | null }>()
  .then(r => ({ players: r?.players ?? 0, waiting: r?.waiting ?? 0 }));

/** Anmelden nur während der Con (Einstellung „Mitspielen nur während der Con“); Orga immer. */
function signupOpen(r: Range, orga: boolean) {
  if (orga || !r.settings.signupOnlyDuring) return;
  const now = Date.now();
  if (now < r.startMs) fail(403, 'Anmelden geht erst ab ' + when(r.startMs, r) + ' (Con-Beginn). Bis dahin kannst du dir die Tische schon ansehen.', { signupLater: true });
  if (now >= r.endMs) fail(403, 'Die Con ist vorbei – Anmelden geht nicht mehr.');
}
/** Wartelisten-Plätze rücken nach, solange Plätze frei sind (Teil derselben Transaktion wie das Freiwerden). */
const promoteStmt = (env: Env, tableId: string) => env.DB.prepare(
  `UPDATE seats SET kind = 'player' WHERE id IN (
     SELECT id FROM seats WHERE table_id = ?1 AND kind = 'wait' ORDER BY created_ms, id
     LIMIT max(0, (SELECT max_players FROM game_tables WHERE id = ?1) - (SELECT COUNT(*) FROM seats WHERE table_id = ?1 AND kind = 'player')))`).bind(tableId);
export const waitIds = async (env: Env, tableId: string) =>
  (await env.DB.prepare("SELECT s.id, s.person_id, p.name FROM seats s JOIN people p ON p.id = s.person_id WHERE s.table_id = ? AND s.kind = 'wait'").bind(tableId).all<{ id: string; person_id: string; name: string }>()).results;
/** Nach dem Freiwerden: wer ist nachgerückt? → Protokoll und Push „Du bist nachgerückt“ an deren Geräte. */
export async function logPromoted(env: Env, con: ConRow, t: TableRow, before: { id: string; person_id: string; name: string }[]) {
  if (!before.length) return [];
  const still = new Set((await waitIds(env, t.id)).map(w => w.id));
  const moved = before.filter(w => !still.has(w.id));
  if (moved.length) {
    await env.DB.batch(moved.map(m => logStmt(env, { con: con.id, table: t.id, action: 'nachgerueckt', person: m.name, actor: 'Warteliste', game: t.game })));
    const origin = env.ORIGIN || '', L = await defaultLang(env), job = pushTo(env, moved.map(m => m.person_id), {
      title: tf('Du bist nachgerückt! 🎉', L), body: [t.game, whenText(t.start_ms, con.time_zone, L), t.room, t.spot].filter(Boolean).join(' · '),
      url: origin + '/c/' + con.slug + '?t=' + encodeURIComponent(t.id), tag: 'nachgerueckt' }, origin);
    if (env.CTX) env.CTX.waitUntil(job); else await job;
  }
  return moved.map(m => m.name);
}

/** Raum (Pflicht) bzw. Tisch (darf offen bleiben) prüfen: Eintrag aus der Liste der Orga, ohne Liste freier Text. */
async function checkPlace(env: Env, con: ConRow, kind: 'room' | 'spot', value: unknown, current?: string): Promise<string> {
  const room = kind === 'room';
  const v = line(value, 60, room ? 'einen Raum' : 'einen Tisch', room);
  if (!v) return '';
  const { results } = await env.DB.prepare(`SELECT name, name_key FROM ${room ? 'rooms' : 'table_spots'} WHERE con_id = ?`).bind(con.id).all<{ name: string; name_key: string }>();
  if (!results.length) return v; // ohne Liste: freier Text
  const hit = results.find(r => r.name_key === nameKey(v));
  if (hit) return hit.name;
  if (current && nameKey(current) === nameKey(v)) return current; // Eintrag gibt es nicht mehr, die Partie behält ihn
  return fail(400, room ? 'Bitte einen Raum aus der Liste wählen.' : 'Bitte einen Tisch aus der Liste wählen.');
}

async function manageOf(req: Request, env: Env, con: ConRow, t: TableRow) {
  const o = await orgaOf(req, env, con), p = await personOf(req, env, con, false);
  if (!o.orga && p?.id !== t.host_id) fail(403, 'Nur wer den Tisch eröffnet hat (oder die Orga) darf ihn ändern.');
  return { orga: o.orga, actor: o.orga && p?.id !== t.host_id ? 'Orga' : p!.name, by: p?.id || '' };
}

/* ---------- Eröffnen und Bearbeiten ---------- */
const TABLES_BUSY = 'Gerade werden sehr viele Tische gleichzeitig gespeichert. Bitte noch einmal versuchen.';
export const LEVELS = ['', 'leicht', 'mittel', 'schwer'];
async function tableInput(env: Env, con: ConRow, r: Range, b: Record<string, unknown>, current?: TableRow, orga = false) {
  const day = String(b.day ?? '');
  if (!r.days.some(d => d.date === day)) fail(400, 'Bitte einen Tag der Con wählen.');
  const game = line(b.game, 100, 'den Namen des Spiels');
  // Felder, die die Orga ausgeschaltet hat (oder das Modul „Räume & Tische“), behalten ihren bisherigen Wert (bzw. Standard)
  const F = liveTableFields(con);
  const room = F.room ? await checkPlace(env, con, 'room', b.room, current?.room) : (current?.room ?? '');
  const spot = F.spot ? await checkPlace(env, con, 'spot', b.spot, current?.spot) : (current?.spot ?? '');
  // Tisch mit festem Raum: nur in diesem Raum (mit Feld „Raum“; leer = in jedem Raum)
  if (F.room && spot && room && !(current && current.spot === spot && current.room === room)) {
    const sr = await env.DB.prepare('SELECT room FROM table_spots WHERE con_id = ? AND name = ?').bind(con.id, spot).first<{ room: string }>();
    if (sr?.room && nameKey(sr.room) !== nameKey(room)) fail(400, 'Tisch „' + spot + '“ steht im Raum „' + sr.room + '“. Bitte dort eröffnen oder einen anderen Tisch wählen.');
  }
  const clock = tableClock(b.clock), startMs = zonedMs(day, clock, r.tz);
  // Dauerspiel (Schnitzeljagd, Kennenlern-Bingo …): läuft bis zu einem späteren Tag; Ende wie bei allen Tischen = Beginn + Dauer
  const multi = b.multiDay === true;
  if (multi && !current?.multi_day && !orga && !F.multiDayAll) fail(403, 'Dauerspiele über mehrere Tage eröffnet die Orga.');
  let dur: number;
  if (multi) {
    const untilDay = String(b.untilDay ?? '');
    if (!r.days.some(d => d.date === untilDay) || untilDay < day) fail(400, 'Bitte den letzten Tag des Dauerspiels wählen (ein Tag der Con, nicht vor dem Beginn).');
    const endMs = zonedMs(untilDay, tableClock(b.untilClock), r.tz);
    if (endMs <= startMs) fail(400, 'Das Dauerspiel muss nach seinem Beginn enden.');
    if (endMs > r.endMs) fail(400, 'Die Con endet ' + when(r.endMs, r) + ' – das Dauerspiel bitte bis dahin enden lassen.');
    dur = Math.round((endMs - startMs) / 60e3);
  } else dur = F.duration ? duration(b.durationMin) : (current && !current.multi_day ? current.duration_min : DEFAULT_DURATION);
  const [extra, extra2, extra3] = EXTRA_KEYS.map(k => F[k].on ? namedLine(b[k], 40, F[k].label, F[k].required) : (current?.[k] ?? ''));
  // Spielpartner: Schwierigkeit und „Ich erkläre die Regeln“ (ausgeschaltet: bisheriger Wert)
  const lv = String(b.level ?? '');
  if (F.level && !LEVELS.includes(lv)) fail(400, 'Bitte eine Schwierigkeit wählen: leicht, mittel oder schwer (oder offen lassen).');
  const level = F.level ? lv : (current?.level ?? ''), explains = F.explains ? b.explains === true : !!current?.explains;
  // „Regelerklärer benötigt“ – nicht zusammen mit „Ich erkläre die Regeln“
  const needExplainer = !explains && (F.explainer ? b.needExplainer === true : !!current?.explain_need);
  return {
    day, game, room, spot, clock, dur, startMs, extra, extra2, extra3, multi, level, explains, needExplainer,
    description: F.description ? multiline(b.description, MAX_DESCRIPTION) : (current?.description ?? ''),
    coLead: hasCoLead(game) ? line(b.coLead, 30, 'die Mit-Leitung', false) : '',
  };
}

type TableInput = Awaited<ReturnType<typeof tableInput>>;
/**
 * Speichern, ohne dass zwei Partien denselben Tisch zur selben Zeit bekommen (Dauerspiele brauchen keinen festen Tisch und zählen nicht).
 * Prüfen und Speichern sind dann ein Schritt je Tisch; ohne festen Tisch gibt es nichts zu prüfen und niemand wartet auf andere.
 * Beim Bearbeiten nur prüfen, wenn sich Tisch oder Zeit ändern – sonst blockiert ein Umzug der Orga harmlose Änderungen.
 */
async function saveOnSpot<T>(env: Env, con: ConRow, x: TableInput, current: TableRow | undefined, save: (guard: D1PreparedStatement[]) => Promise<T>): Promise<T> {
  const moved = !current || x.spot !== (current.spot ?? '') || x.startMs !== current.start_ms || x.dur !== current.duration_min || !!current.multi_day;
  if (!x.spot || x.multi || !moved) return save([]);
  return guarded(env, 'tisch:' + con.id + ':' + nameKey(x.spot), TABLES_BUSY, async guard => {
    const busy = await env.DB.prepare("SELECT game, clock FROM game_tables WHERE con_id = ? AND spot = ? AND id != ? AND status != 'deleted' AND COALESCE(multi_day, 0) = 0 AND start_ms < ? AND start_ms + duration_min * 60000 > ? LIMIT 1")
      .bind(con.id, x.spot, current?.id ?? '', x.startMs + x.dur * 60e3, x.startMs).first<{ game: string; clock: string }>();
    if (busy) fail(409, (/^\d/.test(x.spot) ? 'Tisch ' + x.spot : '„' + x.spot + '“') + ' ist um diese Zeit schon belegt (' + busy.game + ' ab ' + busy.clock + ' Uhr). Bitte einen anderen Tisch wählen.');
    return save(guard);
  });
}

export async function createTable(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!, o = await orgaOf(req, env, con), r = range(con), now = Date.now();
  if (!o.orga && r.tablesFromMs && now < r.tablesFromMs) fail(403, 'Tische können ab ' + when(r.tablesFromMs, r) + ' eröffnet werden.');
  if (now >= r.overMs) fail(403, 'Die Con ist vorbei – neue Tische gibt es beim nächsten Mal.');
  const b = await readBody(req);
  // Derselbe Vorgang noch einmal (Antwort ging verloren, zweites Antippen): denselben Tisch nennen statt einen zweiten anzulegen
  const id = await onceId(b.once, con.id, p.id), known = () => env.DB.prepare('SELECT 1 AS ok FROM game_tables WHERE id = ? AND con_id = ? AND host_id = ?').bind(id, con.id, p.id).first();
  if (b.once && await known()) return json({ ok: true, id });
  const x = await tableInput(env, con, r, b, undefined, o.orga);
  const saved = await saveOnSpot(env, con, x, undefined, async guard => {
    const hostPlays = b.hostPlays === true, max = maxPlayers(b.maxPlayers, x.game, hostPlays ? 1 : 0, isCustomPick(con, x.game));
    if (x.startMs + x.dur * 60e3 <= now) fail(400, 'Diese Partie liegt bereits in der Vergangenheit.');
    if (x.startMs < r.startMs || x.startMs >= r.endMs) fail(400, 'Die Con läuft von ' + when(r.startMs, r) + ' bis ' + when(r.endMs, r) + '. Bitte eine Startzeit in diesem Zeitraum wählen.');
    // Neuer Tisch mit den Mitspielern eines bestehenden Tisches (Gastgeber oder Orga des alten Tisches)
    let copied: { person_id: string; name: string }[] = [], fromGame = '';
    if (b.copyFrom) {
      const src = await loadTable(env, con, String(b.copyFrom));
      if (!o.orga && src.host_id !== p.id) fail(403, 'Mitspieler übernehmen kann nur, wer den alten Tisch eröffnet hat (oder die Orga).');
      copied = (await env.DB.prepare("SELECT s.person_id, pe.name FROM seats s JOIN people pe ON pe.id = s.person_id WHERE s.table_id = ? AND s.kind = 'player' ORDER BY s.created_ms, s.id")
        .bind(src.id).all<{ person_id: string; name: string }>()).results.filter(x => !(hostPlays && x.person_id === p.id));
      fromGame = src.game;
      if (copied.length + (hostPlays ? 1 : 0) > max) fail(400, hostPlays ? 'Mit dir zusammen sind es ' + (copied.length + 1) + ' Personen – bitte mindestens so viele Plätze wählen.' : 'Am alten Tisch sitzen ' + copied.length + ' Personen – bitte mindestens so viele Plätze wählen.');
    }
    const stmts = [
      env.DB.prepare(`INSERT INTO game_tables (id, con_id, day, clock, start_ms, duration_min, game, room, spot, extra, extra2, extra3, max_players, host_id, co_lead, description, status, created_ms, multi_day, level, explains, explain_need)
                      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?)`)
        .bind(id, con.id, x.day, x.clock, x.startMs, x.dur, x.game, x.room, x.spot, x.extra, x.extra2, x.extra3, max, p.id, x.coLead, x.description, now, x.multi ? 1 : 0, x.level, x.explains ? 1 : 0, x.needExplainer ? 1 : 0),
    ];
    if (hostPlays) stmts.push(env.DB.prepare("INSERT INTO seats (id, table_id, person_id, kind, comment, via, created_ms) VALUES (?, ?, ?, 'player', ?, 'self', ?)")
      .bind(crypto.randomUUID(), id, p.id, multiline(b.comment, 200), now), foundStmt(env, p.id, x.startMs));
    copied.forEach((c, i) => stmts.push(env.DB.prepare("INSERT INTO seats (id, table_id, person_id, kind, comment, via, created_ms) VALUES (?, ?, ?, 'player', '', 'host', ?)")
      .bind(crypto.randomUUID(), id, c.person_id, now + 1 + i)));
    copied.forEach(c => stmts.push(logStmt(env, { con: con.id, table: id, action: 'hinzugefuegt', person: c.name, actor: p.name, details: 'vom Tisch „' + fromGame + '“ übernommen', game: x.game })));
    stmts.push(logStmt(env, { con: con.id, table: id, action: 'eroeffnet', person: hostPlays ? p.name : '', actor: p.name, game: x.game,
      details: [x.day + ' ' + x.clock, durText(x, r), x.room, x.spot, extrasText(settingsOf(con).tableFields, x)].filter(Boolean).join(' · ') + ' · ' + max + (max === 1 ? ' Platz' : ' Plätze') + (hostPlays ? ' · spielt mit' : '') + (x.coLead ? ' · Mit-Leitung: ' + x.coLead : '') }), bump(env, con.id));
    await env.DB.batch([...guard, ...stmts]);
    return { max, hostPlays, copied };
  }).catch(async e => { if (b.once && /UNIQUE.*game_tables\.id/i.test(String((e as Error)?.message)) && await known()) return null; throw e; }); // zweimal zugleich abgeschickt
  // Favoriten: „Neuer Tisch mit …“ – nur, wenn noch Plätze frei sind (Gastgeber und übernommene Mitspieler bekommen nichts)
  if (saved && saved.max > saved.copied.length + (saved.hostPlays ? 1 : 0)) await afterwards(env, 'Favoriten', async () => {
    const t = await env.DB.prepare('SELECT * FROM game_tables WHERE id = ?').bind(id).first<TableRow>();
    if (t) await favoritePush(env, con, t, 'new', saved.copied.map(c => c.person_id));
  });
  return json({ ok: true, id }, 201);
}

/** Dauer fürs Protokoll: „ca. 2 Std.“ bzw. beim Dauerspiel „bis Fr 10.04., 18:00 Uhr“ */
const durText = (x: { multi: boolean; startMs: number; dur: number }, r: Range) => x.multi ? 'Dauerspiel bis ' + when(x.startMs + x.dur * 60e3, r) : durationText(x.dur);

/** Eigene Felder fürs Protokoll „vorher → nachher“: Beschriftung (oder „Feld 2“) → Wert. */
function extrasOf(con: ConRow, t: Record<string, any>) {
  const F = settingsOf(con).tableFields;
  return Object.fromEntries(EXTRA_KEYS.map((k, i) => [F[k].label || 'Feld ' + (i + 1), String(t[k] || '–')]));
}

export async function editTable(req: Request, env: Env, con: ConRow, id: string) {
  const t = await loadTable(env, con, id), m = await manageOf(req, env, con, t), r = range(con);
  const b = await readBody(req);
  const x = await tableInput(env, con, r, b, t, m.orga);
  const { max, wait } = await saveOnSpot(env, con, x, t, async guard => {
    const c = await counts(env, t.id), max = maxPlayers(b.maxPlayers, x.game, c.players, isCustomPick(con, x.game) || Number(b.maxPlayers) === t.max_players); // bisherige Platzzahl geht immer (z. B. Titel inzwischen aus der Schnellauswahl genommen)
    if (x.startMs + x.dur * 60e3 <= Date.now()) fail(400, 'Diese Uhrzeit liegt bereits in der Vergangenheit.');
    if (x.startMs !== t.start_ms && (x.startMs < r.startMs || x.startMs >= r.endMs)) fail(400, 'Die Con läuft von ' + when(r.startMs, r) + ' bis ' + when(r.endMs, r) + '.');
    const before: Record<string, string> = { Spiel: t.game, Tag: t.day, Zeit: t.clock, Dauer: durText({ multi: !!t.multi_day, startMs: t.start_ms, dur: t.duration_min }, r), Raum: t.room || '–', Tisch: t.spot || '–', ...extrasOf(con, t), Plätze: String(t.max_players), 'Mit-Leitung': t.co_lead || '–' };
    const after: Record<string, string> = { Spiel: x.game, Tag: x.day, Zeit: x.clock, Dauer: durText(x, r), Raum: x.room || '–', Tisch: x.spot || '–', ...extrasOf(con, x), Plätze: String(max), 'Mit-Leitung': x.coLead || '–' };
    const diff = Object.keys(after).filter(k => before[k] !== after[k]).map(k => k + ': ' + before[k] + ' → ' + after[k]).join(' · ');
    const wait = await waitIds(env, t.id);
    await env.DB.batch([
      ...guard,
      env.DB.prepare('UPDATE game_tables SET day = ?, clock = ?, start_ms = ?, duration_min = ?, game = ?, room = ?, spot = ?, extra = ?, extra2 = ?, extra3 = ?, max_players = ?, co_lead = ?, description = ?, multi_day = ?, level = ?, explains = ?, explain_need = ?, explainer_id = CASE WHEN ? = 1 THEN explainer_id ELSE NULL END WHERE id = ?')
        .bind(x.day, x.clock, x.startMs, x.dur, x.game, x.room, x.spot, x.extra, x.extra2, x.extra3, max, x.coLead, x.description, x.multi ? 1 : 0, x.level, x.explains ? 1 : 0, x.needExplainer ? 1 : 0, x.needExplainer ? 1 : 0, t.id),
      promoteStmt(env, t.id), // mehr Plätze: Warteliste rückt nach
      logStmt(env, { con: con.id, table: t.id, action: 'bearbeitet', actor: m.actor, details: diff || 'Hinweise geändert', game: x.game }),
      bump(env, con.id),
    ]);
    return { max, wait };
  });
  const promoted = await logPromoted(env, con, { ...t, game: x.game }, wait);
  // Gesucht war jemand zum Erklären, jetzt erklärt die eröffnende Person selbst: auch das ist „gefunden“
  if (t.explain_need && !t.explainer_id && x.explains) await explainerPush(env, con, { ...t, game: x.game, start_ms: x.startMs, room: x.room, spot: x.spot }, t.host_id);
  await changePush(env, con, t, { ...t, game: x.game, start_ms: x.startMs, room: x.room, spot: x.spot }, m.by);
  if (max > t.max_players) await seatFreed(env, con, t.id); // mehr Plätze, als die Warteliste füllt
  return json({ ok: true, promoted });
}

export async function setStatus(req: Request, env: Env, con: ConRow, id: string) {
  const t = await loadTable(env, con, id), m = await manageOf(req, env, con, t);
  const s = String((await readBody(req)).status);
  if (!['open', 'closed', 'deleted'].includes(s)) fail(400, 'Ungültige Aktion.');
  await env.DB.batch([
    env.DB.prepare('UPDATE game_tables SET status = ? WHERE id = ?').bind(s, t.id),
    logStmt(env, { con: con.id, table: t.id, action: s === 'open' ? 'wieder-geoeffnet' : s === 'closed' ? 'geschlossen' : 'geloescht', actor: m.actor, game: t.game }),
    bump(env, con.id),
  ]);
  if (s === 'deleted' && t.status !== 'deleted') await changePush(env, con, t, null, m.by);
  return json({ ok: true });
}

/* ---------- Regeln erklären ---------- */
/** POST tables/<id>/explain {on}: sich zum Erklären eintragen (jede Person der Pinnwand, auch ohne mitzuspielen) bzw. wieder austragen (selbst, Gastgeber oder Orga). */
export async function explain(req: Request, env: Env, con: ConRow, id: string) {
  const on = (await readBody(req)).on !== false, t = await loadTable(env, con, id);
  if (!on) {
    if (!t.explainer_id) fail(404, 'Hier ist niemand zum Erklären eingetragen.');
    const me = await personOf(req, env, con, false), actor = me?.id === t.explainer_id ? me!.name : (await manageOf(req, env, con, t)).actor;
    const was = await env.DB.prepare('SELECT name FROM people WHERE id = ?').bind(t.explainer_id).first<{ name: string }>();
    await env.DB.batch([env.DB.prepare('UPDATE game_tables SET explainer_id = NULL WHERE id = ? AND explainer_id = ?').bind(t.id, t.explainer_id),
      logStmt(env, { con: con.id, table: t.id, action: 'erklaert-nicht', person: was?.name || '', actor, game: t.game }), bump(env, con.id)]);
    return json({ ok: true });
  }
  const p = (await personOf(req, env, con))!;
  if (endOf(t) <= Date.now()) fail(409, 'Diese Partie ist schon vorbei.');
  if (!t.explain_need || !liveTableFields(con).explainer) fail(409, 'Für diesen Tisch wird niemand zum Erklären gesucht.');
  // Nur eintragen, wenn noch niemand erklärt – Prüfung und Eintrag in EINER Anweisung
  const r = await runBump(env, con.id, env.DB.prepare("UPDATE game_tables SET explainer_id = ?, explainer_ms = ? WHERE id = ? AND explain_need = 1 AND explainer_id IS NULL AND status != 'deleted'").bind(p.id, Date.now(), t.id));
  if (!r.meta.changes) fail(409, 'Hier erklärt schon jemand die Regeln.');
  await env.DB.batch([logStmt(env, { con: con.id, table: t.id, action: 'erklaert', person: p.name, actor: p.name, game: t.game }), bump(env, con.id)]);
  await explainerPush(env, con, t, p.id);
  return json({ ok: true });
}

/* ---------- Mitspielen, Warteliste ---------- */
async function ownSeat(env: Env, t: TableRow, p: PersonRow) {
  return env.DB.prepare('SELECT id, kind FROM seats WHERE table_id = ? AND person_id = ?').bind(t.id, p.id).first<{ id: string; kind: string }>();
}
function joinable(t: TableRow) {
  if (t.status !== 'open') fail(409, 'Die Anmeldung für diesen Tisch ist geschlossen.');
  if (endOf(t) <= Date.now()) fail(409, 'Diese Partie ist schon vorbei.');
}
/** Platz nur, wenn noch einer frei ist – Prüfung und Eintrag in EINER Anweisung (kein Doppelbelegen). */
const seatIfFree = (env: Env, tableId: string, personId: string, comment: string, via: 'self' | 'host', id: string = crypto.randomUUID()) => env.DB.prepare(
  `INSERT INTO seats (id, table_id, person_id, kind, comment, via, created_ms)
   SELECT ?1, ?2, ?3, 'player', ?4, ?5, ?6
   WHERE (SELECT COUNT(*) FROM seats WHERE table_id = ?2 AND kind = 'player')
       < (SELECT max_players FROM game_tables WHERE id = ?2 AND ${via === 'host' ? "status != 'deleted'" : "status = 'open'"})`)
  .bind(id, tableId, personId, comment, via, Date.now());
const isUnique = (e: unknown) => /UNIQUE/i.test(String((e as Error)?.message));
/** Protokolleintrag zu einem Platz, je Platz nur einmal – auch wenn derselbe Vorgang ein zweites Mal ankommt. */
const logSeat = (env: Env, con: ConRow, t: TableRow, p: PersonRow, seat: string, action: string) => env.DB.prepare(
  `INSERT INTO activity (con_id, table_id, action, person, actor, details, game, at_ms) SELECT ?1, ?2, ?3, ?4, ?4, '', ?5, ?6
   WHERE NOT EXISTS (SELECT 1 FROM activity WHERE table_id = ?2 AND action = ?3 AND person = ?4 AND at_ms >= (SELECT created_ms FROM seats WHERE id = ?7))`)
  .bind(con.id, t.id, action, p.name, t.game, Date.now(), seat);

export async function join(req: Request, env: Env, con: ConRow, id: string) {
  const p = (await personOf(req, env, con))!, o = await orgaOf(req, env, con), t = await loadTable(env, con, id);
  const b = await readBody(req), id2 = await onceId(b.once, con.id, p.id, t.id), s = await ownSeat(env, t, p);
  if (!b.once || s?.id !== id2) { // sonst: derselbe Vorgang noch einmal, der Platz ist schon gespeichert
    joinable(t); signupOpen(range(con), o.orga);
    if (s) fail(409, s.kind === 'wait' ? 'Du stehst hier schon auf der Warteliste.' : 'Du bist hier bereits eingetragen.');
    const comment = multiline(b.comment, 200);
    let changes = 0;
    try { changes = (await runBump(env, con.id, seatIfFree(env, t.id, p.id, comment, 'self', id2))).meta.changes; }
    catch (e) { if (!isUnique(e)) throw e; if (!b.once || (await ownSeat(env, t, p))?.id !== id2) fail(409, 'Du bist hier bereits eingetragen.'); changes = 1; } // zweimal zugleich abgeschickt
    if (!changes) fail(409, 'Leider ist der Tisch inzwischen voll. Du kannst dich auf die Warteliste setzen.', { full: true });
  }
  await env.DB.batch([logSeat(env, con, t, p, id2, 'beigetreten'), foundStmt(env, p.id, t.start_ms), bump(env, con.id)]);
  return json({ ok: true });
}

export async function leave(req: Request, env: Env, con: ConRow, id: string) {
  const p = (await personOf(req, env, con))!, t = await loadTable(env, con, id);
  const s = await ownSeat(env, t, p);
  if (!s || s.kind !== 'player') fail(404, 'Keine eigene Anmeldung gefunden.');
  const wait = await waitIds(env, t.id);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM seats WHERE id = ?').bind(s!.id), promoteStmt(env, t.id),
    logStmt(env, { con: con.id, table: t.id, action: 'abgemeldet', person: p.name, actor: p.name, game: t.game }), bump(env, con.id),
  ]);
  const promoted = await logPromoted(env, con, t, wait);
  await seatFreed(env, con, t.id);
  return json({ ok: true, promoted });
}

export async function joinWaitlist(req: Request, env: Env, con: ConRow, id: string) {
  const p = (await personOf(req, env, con))!, o = await orgaOf(req, env, con), t = await loadTable(env, con, id);
  const b = await readBody(req), id2 = await onceId(b.once, con.id, p.id, t.id, 'warteliste'), s = await ownSeat(env, t, p);
  if (!b.once || s?.id !== id2) { // sonst: derselbe Vorgang noch einmal, der Platz ist schon gespeichert
    joinable(t); signupOpen(range(con), o.orga);
    if (s) fail(409, s.kind === 'wait' ? 'Du stehst hier schon auf der Warteliste.' : 'Du bist hier bereits eingetragen.');
    const c = await counts(env, t.id);
    if (c.players < t.max_players) fail(409, 'Es ist wieder ein Platz frei. Melde dich direkt an.', { free: true });
    if (c.waiting >= MAX_WAITLIST) fail(409, 'Die Warteliste ist voll (' + MAX_WAITLIST + ' Personen).');
    const comment = multiline(b.comment, 200);
    // Platz auf der Liste nur, wenn noch einer frei ist – Prüfung und Eintrag in EINER Anweisung
    const added = await runBump(env, con.id, env.DB.prepare(`INSERT INTO seats (id, table_id, person_id, kind, comment, via, created_ms)
      SELECT ?1, ?2, ?3, 'wait', ?4, 'self', ?5 WHERE (SELECT COUNT(*) FROM seats WHERE table_id = ?2 AND kind = 'wait') < ?6`)
      .bind(id2, t.id, p.id, comment, Date.now(), MAX_WAITLIST)).catch(async e => {
        if (!isUnique(e)) throw e;
        if (!b.once || (await ownSeat(env, t, p))?.id !== id2) fail(409, 'Du bist hier bereits eingetragen.');
        return { meta: { changes: 1 } }; // zweimal zugleich abgeschickt
      });
    if (!added.meta.changes) fail(409, 'Die Warteliste ist voll (' + MAX_WAITLIST + ' Personen).');
  }
  await env.DB.batch([promoteStmt(env, t.id), /* falls gerade ein Platz frei wurde */ logSeat(env, con, t, p, id2, 'warteliste'), bump(env, con.id)]);
  const pos = await env.DB.prepare("SELECT COUNT(*) AS n FROM seats WHERE table_id = ? AND kind = 'wait' AND (created_ms, id) <= (SELECT created_ms, id FROM seats WHERE table_id = ? AND person_id = ?)").bind(t.id, t.id, p.id).first<{ n: number }>();
  return json({ ok: true, position: pos?.n || 0 });
}

export async function leaveWaitlist(req: Request, env: Env, con: ConRow, id: string) {
  const p = (await personOf(req, env, con))!, t = await loadTable(env, con, id);
  const s = await ownSeat(env, t, p);
  if (!s || s.kind !== 'wait') fail(404, 'Du stehst hier nicht auf der Warteliste.');
  await env.DB.batch([env.DB.prepare('DELETE FROM seats WHERE id = ?').bind(s!.id),
    logStmt(env, { con: con.id, table: t.id, action: 'warteliste-verlassen', person: p.name, actor: p.name, game: t.game }), bump(env, con.id)]);
  return json({ ok: true });
}

export async function updateComment(req: Request, env: Env, con: ConRow, id: string) {
  const p = (await personOf(req, env, con))!, t = await loadTable(env, con, id);
  const s = await ownSeat(env, t, p);
  if (!s) fail(404, 'Du bist bei dieser Partie nicht angemeldet.');
  await env.DB.batch([env.DB.prepare('UPDATE seats SET comment = ? WHERE id = ?').bind(multiline((await readBody(req)).comment, 200), s!.id), bump(env, con.id)]);
  return json({ ok: true });
}

/* ---------- Gastgeber/Orga: Mitspieler verwalten ---------- */
/**
 * Mitspieler ohne Handy eintragen. Gibt es den Namen in dieser Con schon, muss bestätigt werden, dass es dieselbe Person ist
 * (same=true) – dann bekommt diese Person den Platz (und sieht ihn auf ihrem Handy).
 */
export async function addPlayer(req: Request, env: Env, con: ConRow, id: string) {
  const t = await loadTable(env, con, id), m = await manageOf(req, env, con, t);
  signupOpen(range(con), m.orga);
  if (t.status === 'deleted') fail(404, 'Diesen Spieltisch gibt es nicht mehr.');
  const b = await readBody(req);
  // Aus der Liste (Pinnwand-Name) oder neu: Vor- und Nachname (Standard) bzw. Nickname („nur Nicknamen“)
  const full = nameModeOf(con) === 'voll' ? fullNameIn(b) : null;
  let person = full ? await findByFull(env, con.id, full) : null;
  let raw = person ? person.name : String(b.name ?? b.nickname ?? '').trim();
  if (!raw && full) raw = await freeDisplayName(env, con.id, full.first, full.last);
  if (!raw) fail(400, 'Bitte den Namen eingeben.');
  if (!person && !full) person = await findPerson(env, con, raw);
  const closed = await boardClosed(env, con);
  if (person?.account_id === '-' || (!person && closed)) fail(404, '„' + raw + '“ ist auf dieser Pinnwand nicht angemeldet. Bitte aus der Liste wählen' + (closed ? ' – eintragen kann man nur angemeldete Teilnehmende.' : '.'));
  const stmts: D1PreparedStatement[] = [];
  if (person) {
    const here = await ownSeat(env, t, person);
    if (here) fail(409, '„' + person.name + '“ ist an diesem Tisch schon eingetragen.');
    if (b.same !== true) {
      const { results } = await env.DB.prepare(
        `SELECT t.day, t.clock, t.game, t.host_id = ?1 AS host FROM game_tables t WHERE t.con_id = ?2 AND t.status != 'deleted'
           AND (t.host_id = ?1 OR EXISTS (SELECT 1 FROM seats s WHERE s.table_id = t.id AND s.person_id = ?1)) ORDER BY t.start_ms LIMIT 12`)
        .bind(person.id, con.id).all<{ day: string; clock: string; game: string; host: number }>();
      fail(409, '„' + person.name + '“ gibt es schon. Ist das dieselbe Person? Sonst bitte einen eindeutigen Namen eintragen, z. B. „' + person.name.slice(0, 9) + ' P.“.',
        { samePerson: { name: person.name, where: results.map(r => ({ day: r.day, clock: r.clock, game: r.game, host: !!r.host })) } });
    }
  } else {
    needBoard(con);
    if (nameModeOf(con) === 'voll' && !full) fail(400, '„' + raw + '“ steht noch nicht auf der Pinnwand. Für eine neue Person bitte Vor- und Nachnamen eingeben.', { needFull: true });
    const name = full ? raw : personName(raw);
    person = { id: crypto.randomUUID(), con_id: con.id, name, name_key: nameKey(name), nickname: '', pin_hash: null, pin_salt: null, email: null };
    stmts.push(env.DB.prepare('INSERT INTO people (id, con_id, name, name_key, nickname, created_ms, first_name, last_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(person.id, con.id, name, person.name_key, '', Date.now(), full?.first || '', full?.last || ''));
  }
  stmts.push(seatIfFree(env, t.id, person.id, multiline(b.comment, 200), 'host'));
  let res: D1Result[];
  try { res = await env.DB.batch(stmts); }
  catch (e) { if (isUnique(e)) fail(409, 'Den Namen hat gerade jemand anderes eingetragen. Bitte noch einmal versuchen.'); throw e; }
  if (!res[res.length - 1].meta.changes) {
    if (stmts.length === 2) await env.DB.prepare('DELETE FROM people WHERE id = ? AND NOT EXISTS (SELECT 1 FROM seats WHERE person_id = ?)').bind(person.id, person.id).run();
    fail(409, 'Der Spieltisch ist bereits voll.');
  }
  await env.DB.batch([logStmt(env, { con: con.id, table: t.id, action: 'hinzugefuegt', person: person.name, actor: m.actor, game: t.game,
    details: person.pin_hash ? 'dem Handy von ' + person.name + ' zugeordnet' : 'ohne Handy eingetragen' }), bump(env, con.id)]);
  return json({ ok: true, name: person.name }, 201);
}

export async function removeSeat(req: Request, env: Env, con: ConRow, id: string) {
  const t = await loadTable(env, con, id), m = await manageOf(req, env, con, t);
  const seatId = String((await readBody(req)).seatId ?? '');
  const s = await env.DB.prepare('SELECT s.id, s.kind, s.person_id, p.name FROM seats s JOIN people p ON p.id = s.person_id WHERE s.id = ? AND s.table_id = ?').bind(seatId, t.id).first<{ id: string; kind: string; person_id: string; name: string }>();
  if (!s) fail(404, 'Mitspieler nicht gefunden. Bitte die Seite aktualisieren.');
  const wait = await waitIds(env, t.id);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM seats WHERE id = ?').bind(s!.id), promoteStmt(env, t.id),
    logStmt(env, { con: con.id, table: t.id, action: s!.kind === 'wait' ? 'warteliste-entfernt' : 'entfernt', person: s!.name, actor: m.actor, game: t.game }), bump(env, con.id),
  ]);
  const promoted = await logPromoted(env, con, t, wait.filter(w => w.id !== s!.id));
  if (s!.kind !== 'wait') await seatFreed(env, con, t.id);
  await removedPush(env, con, t, s!.person_id, m.by);
  return json({ ok: true, promoted });
}

/** Kneipenquiz: Gruppen auslosen (Vierer, Rest Dreier). Für alle sichtbar. */
export async function drawGroups(req: Request, env: Env, con: ConRow, id: string) {
  const t = await loadTable(env, con, id), m = await manageOf(req, env, con, t);
  if (!isQuiz(t.game)) fail(400, 'Gruppen gibt es nur beim Kneipenquiz.');
  const { results } = await env.DB.prepare("SELECT person_id FROM seats WHERE table_id = ? AND kind = 'player'").bind(t.id).all<{ person_id: string }>();
  if (results.length < 2) fail(400, 'Für Gruppen müssen mindestens 2 Personen angemeldet sein.');
  const ids = results.map(r => r.person_id), groups = makeGroups(ids);
  await env.DB.batch([
    env.DB.prepare('UPDATE game_tables SET groups_json = ? WHERE id = ?').bind(JSON.stringify({ groups, sig: ids.slice().sort().join(',') }), t.id),
    logStmt(env, { con: con.id, table: t.id, action: 'gruppen', actor: m.actor, details: groups.length + (groups.length === 1 ? ' Gruppe' : ' Gruppen'), game: t.game }), bump(env, con.id),
  ]);
  return json({ ok: true, groups: groups.length });
}

export { display };
