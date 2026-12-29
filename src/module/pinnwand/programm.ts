/* ================= Programmpunkte, „Mein Plan“ und Kalender-Abo ================= */
import type { Env } from '../../env';
import { modulesOf } from '../../modulkatalog';
import { ApiError, json, readBody } from '../../http';
import { sha256Hex } from '../../crypto';
import { type ConRow, boardClosed, runBump, personOf, range, requireOrga, settingsOf } from '../../con';
import { mealPlanOf } from '../essen/plan';
import { line } from '../../rules';
import { datePlus, zonedMs } from '../../tz';
import { icsDate, icsFold, icsText } from './extras';
import { mealsOfStay } from '../essen/zaehlung';
import { boardAnswers, verdicts } from '../essen/antworten';
import { loadRegSettings, mealRule } from '../anmeldung/registration';
import { REVOKED } from '../konten/accounts';
import { defaultLang } from '../../i18n/i18n';
import { placeText } from './benachrichtigungen';

const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_POINTS = 60;

/** point: ohne Ende (gespeichert mit end_ms = start_ms); endMs ist dann intern Beginn + 30 Minuten, angezeigt wird nur der Beginn. */
export type Programme = { id: string; title: string; day: string; startMs: number; endMs: number; room: string; note: string; point?: boolean };
type Row = { id: string; title: string; day: string; start_ms: number; end_ms: number; room: string; note: string };

/** Alle Programmpunkte der Con, nach Beginn. Öffentlich wie die übrigen Infos (keine Personendaten). */
export async function programmeOf(env: Env, con: ConRow): Promise<Programme[]> {
  if (!modulesOf(con).programm) return []; // Modul „Programm“ aus: nirgends Programmpunkte (Daten bleiben)
  const { results } = await env.DB.prepare('SELECT id, title, day, start_ms, end_ms, room, note FROM programme WHERE con_id = ? ORDER BY start_ms, title').bind(con.id).all<Row>();
  return results.map(r => ({ id: r.id, title: r.title, day: r.day, startMs: r.start_ms, room: r.room, note: r.note,
    ...(r.end_ms > r.start_ms ? { endMs: r.end_ms } : { endMs: r.start_ms + 30 * 60e3, point: true }) }));
}

/** Orga: Programmpunkt anlegen oder ändern (id). Zeit „bis“ vor „von“ = über Mitternacht. */
export async function saveProgramme(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const b = await readBody(req), r = range(con);
  const title = line(b.title, 80, 'einen Titel');
  const day = String(b.day ?? '');
  if (!r.days.some(d => d.date === day)) fail(400, 'Bitte einen Tag der Con wählen.');
  const from = String(b.from ?? ''), to = String(b.to ?? '');
  if (!CLOCK.test(from)) fail(400, 'Bitte eine Uhrzeit für den Beginn eingeben (z. B. 19:00).');
  if (to && !CLOCK.test(to)) fail(400, 'Bitte eine Uhrzeit für das Ende eingeben (z. B. 21:00) oder das Feld leer lassen.');
  if (to && to === from) fail(400, 'Beginn und Ende sind gleich. Bitte ein späteres Ende wählen oder das Feld leer lassen.');
  const startMs = zonedMs(day, from, r.tz);
  let endMs = to ? zonedMs(day, to, r.tz) : startMs; // ohne Ende: Zeitpunkt (end = start)
  if (to && endMs <= startMs) endMs = zonedMs(datePlus(day, 1), to, r.tz); // über Mitternacht
  if (endMs - startMs > 12 * 36e5 && to <= from) fail(400, 'Das Ende liegt vor dem Beginn. Bitte die Uhrzeiten prüfen.'); // 20:00–19:00 ist ein Vertipper, 22:00–02:00 nicht
  const room = line(b.room, 60, 'einen Raum', false), note = line(b.note, 200, 'einen Hinweis', false);
  const id = String(b.id ?? '');
  if (id) {
    const u = await runBump(env, con.id, env.DB.prepare('UPDATE programme SET title = ?, day = ?, start_ms = ?, end_ms = ?, room = ?, note = ? WHERE id = ? AND con_id = ?')
      .bind(title, day, startMs, endMs, room, note, id, con.id));
    if (!u.meta.changes) fail(404, 'Diesen Programmpunkt gibt es nicht mehr.');
  } else {
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM programme WHERE con_id = ?').bind(con.id).first<{ n: number }>();
    if ((n?.n || 0) >= MAX_POINTS) fail(409, 'Es gibt schon ' + MAX_POINTS + ' Programmpunkte. Bitte zuerst alte löschen.');
    await runBump(env, con.id, env.DB.prepare('INSERT INTO programme (id, con_id, title, day, start_ms, end_ms, room, note, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(crypto.randomUUID(), con.id, title, day, startMs, endMs, room, note, Date.now()));
  }
  return json({ programme: await programmeOf(env, con) });
}
export async function deleteProgramme(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const r = await runBump(env, con.id, env.DB.prepare('DELETE FROM programme WHERE id = ? AND con_id = ?').bind(String((await readBody(req)).id ?? ''), con.id));
  if (!r.meta.changes) fail(404, 'Diesen Programmpunkt gibt es nicht mehr.');
  return json({ programme: await programmeOf(env, con) });
}

/* ---------- Mein Plan ---------- */
export type PlanItem = { uid: string; kind: 'host' | 'player' | 'explain' | 'wait' | 'meal' | 'programm'; title: string; startMs: number; endMs: number; room: string; spot?: string; note: string; tableId?: string; multiDay?: boolean; point?: boolean };
export const MEAL_LABEL: Record<string, string> = { fruehstueck: 'Frühstück', mittag: 'Mittagessen', abend: 'Abendessen' };
// „12:30“, „12:00–13:30“ und im 12-Stunden-Format „6:00 PM“, „12:00 PM–1:30 PM“
const MEAL_RANGE = /(\d{1,2})[:.](\d{2})(?:\s*([ap])\.?\s?m\b\.?)?(?:\s*(?:–|-|bis|to)\s*(\d{1,2})[:.](\d{2})(?:\s*([ap])\.?\s?m\b\.?)?)?/i;
/** Stunde in 24 Stunden: „6 PM“ → 18, „12 AM“ → 0, „12 PM“ → 12; ohne AM/PM bleibt sie. */
const h24 = (h: string, ap?: string) => { const n = +h; if (!ap) return n; return ap.toLowerCase() === 'p' ? (n % 12) + 12 : n % 12; };
/** Essenszeiten als Zeitpunkt („12:30“) oder Zeitraum („12:30–13:30“). Nicht eingestellt: Zeitraum, wenn schon ein Zeitraum eingetragen ist, sonst Zeitpunkt. */
/** Steht in der Angabe eine Uhrzeit, mit der „Mein Plan“ und der Kalender etwas anfangen können? */
export const hasClock = (text: string) => !!mealSpan('2026-07-01', text, 'Europe/Berlin', 'span');
export function mealTimeMode(st: { mealTimeMode?: unknown; essen?: Record<string, Record<string, string>> }): 'point' | 'span' {
  if (st.mealTimeMode === 'point' || st.mealTimeMode === 'span') return st.mealTimeMode;
  return Object.values(st.essen || {}).some(day => Object.values(day || {}).some(t => !!String(t || '').match(MEAL_RANGE)?.[4])) ? 'span' : 'point';
}
/** Essenszeit aus dem Essensplan („12:30“, „12:30–13:30 Uhr“). Zeitpunkt (oder Zeitraum ohne Ende): point, intern 30 Minuten,
 *  damit „läuft“ und „vorbei“ stimmen – angezeigt wird nur der Beginn. Nicht lesbar: null (dann kein Termin). */
export function mealSpan(date: string, text: string, tz: string, mode: 'point' | 'span' = 'span'): { s: number; e: number; point: boolean } | null {
  const m = String(text || '').match(MEAL_RANGE);
  if (!m) return null;
  const eh = m[4] ? h24(m[4], m[6] || m[3]) : 0;
  let sh = h24(m[1], m[3]);
  if (!m[3] && m[6] && sh < 12 && sh + 12 <= eh) sh += 12; // „6:00–7:30 PM“: PM gilt für beide; „11:00–1:30 PM“ nicht
  if (sh > 23 || +m[2] > 59) return null;
  const s = zonedMs(date, String(sh).padStart(2, '0') + ':' + m[2], tz);
  const e = mode === 'span' && m[4] && eh < 24 && +m[5] < 60 ? zonedMs(date, String(eh).padStart(2, '0') + ':' + m[5], tz) : 0;
  return e > s ? { s, e, point: false } : { s, e: s + 30 * 60e3, point: true };
}

/** Termine einer Person: eigene Tische, Mitspielen, Warteliste, Mahlzeiten (Essensabfragen, Anmeldung) und alle Programmpunkte. */
export async function planOf(env: Env, con: ConRow, personId: string): Promise<PlanItem[]> {
  const mods = modulesOf(con), tz = con.time_zone, items: PlanItem[] = [];
  const [own, seats, expl] = await env.DB.batch([
    env.DB.prepare("SELECT id, game, room, spot, start_ms, duration_min, multi_day FROM game_tables WHERE con_id = ? AND host_id = ? AND status != 'deleted'").bind(con.id, personId),
    env.DB.prepare(`SELECT t.id, t.game, t.room, t.spot, t.start_ms, t.duration_min, t.multi_day, s.kind FROM seats s JOIN game_tables t ON t.id = s.table_id
       WHERE t.con_id = ? AND s.person_id = ? AND t.status != 'deleted'`).bind(con.id, personId),
    // zum Regelerklären eingetragen (auch ohne mitzuspielen)
    env.DB.prepare("SELECT id, game, room, spot, start_ms, duration_min, multi_day FROM game_tables WHERE con_id = ? AND explainer_id = ? AND status != 'deleted'").bind(con.id, personId),
  ]);
  type T = { id: string; game: string; room: string; spot: string; start_ms: number; duration_min: number; multi_day: number; kind?: string };
  const seen = new Set<string>();
  for (const t of [...(own.results as T[]).map(t => ({ ...t, kind: 'host' })), ...(expl.results as T[]).map(t => ({ ...t, kind: 'explain' })), ...(seats.results as T[])]) {
    if (seen.has(t.id)) continue; seen.add(t.id);
    items.push({ uid: 't-' + t.id, kind: t.kind === 'wait' ? 'wait' : t.kind === 'player' ? 'player' : t.kind === 'explain' ? 'explain' : 'host', title: t.game, startMs: t.start_ms, endMs: t.start_ms + t.duration_min * 60e3,
      room: t.room, ...(t.spot ? { spot: t.spot } : {}), note: '', tableId: t.id, ...(t.multi_day ? { multiDay: true } : {}) });
  }
  if (mods.essen) {
    const st = settingsOf(con) as unknown as { essen?: Record<string, Record<string, string>>; mealTimeMode?: string }, plan = mealPlanOf(con), timeMode = mealTimeMode(st);
    const want = new Set<string>(); // "<Tag>|<Mahlzeit>"
    const answers = await boardAnswers(env, con, personId), later = new Map<string, number>(); // later: wann die Anmeldung zu dieser Mahlzeit zuletzt beantwortet wurde
    // Anmeldung: Fragen bei der Anmeldung (Ja je Mahlzeit) bzw. „mit Essen“ an den Tagen, an denen die Person da ist
    const reg = await env.DB.prepare(`SELECT p.stay, p.days, p.meals, p.meal_answers, p.meal_answers_at FROM registrants p JOIN registrations g ON g.id = p.registration_id
       WHERE p.person_id = ? AND p.con_id = ? AND g.status = 'confirmed'`).bind(personId, con.id).first<{ stay: 'day' | 'night'; days: string; meals: number; meal_answers: string; meal_answers_at: string }>();
    if (reg) {
      let said: Record<string, boolean> = {}, saidAt: Record<string, number> = {};
      try { said = JSON.parse(reg.meal_answers || '{}'); saidAt = JSON.parse(reg.meal_answers_at || '{}'); } catch { /* leer */ }
      // „mit Essen“ an den Tagen, an denen die Person da ist (je nach Regel der Anmeldung)
      if (mods.anmeldung) {
        const rule = mealRule(await loadRegSettings(env, con), reg.stay);
        if (rule === 'required' || (rule === 'optional' && reg.meals)) {
          let days: string[] = [];
          try { days = JSON.parse(reg.days || '[]'); } catch { /* leer */ }
          for (const [d, k] of mealsOfStay(con, { stay: reg.stay, days }, () => true)) want.add(d + '|' + k);
        }
      }
      // Fragen bei der Anmeldung (z. B. „Mittagessen am Abreisetag?“) ergänzen das: Ja nimmt die Mahlzeit dazu, Nein nimmt sie heraus
      if (Object.keys(said).length) {
        const { results } = await env.DB.prepare(`SELECT s.id, s.day, s.meal FROM meal_slots s JOIN meal_polls m ON m.id = s.poll_id WHERE m.con_id = ? AND m.signup = 1 AND m.active = 1`).bind(con.id).all<{ id: string; day: string; meal: string }>();
        for (const s of results) {
          const keys = s.meal === 'ganztag' ? Object.keys(MEAL_LABEL).map(k => s.day + '|' + k) : [s.day + '|' + s.meal];
          if (s.id in said) keys.forEach(k => later.set(k, Math.max(later.get(k) || 0, saidAt[s.id] || 0)));
          if (said[s.id] === true) keys.forEach(k => want.add(k));
          else if (said[s.id] === false) keys.forEach(k => want.delete(k));
        }
      }
    }
    // Rückfragen auf der Pinnwand: Die neueste Antwort gilt. „Stattdessen“ ersetzt die Mahlzeit, „zusätzlich“ kommt daneben
    const mealsOf = (x: { day: string; meal: string }) => x.meal === 'ganztag' ? (plan[x.day] || []) : [x.meal], own = new Map<string, string>();
    for (const [key, v] of verdicts(answers, mealsOf).get(personId) || []) {
      if ((later.get(key) || 0) > v.a.at) continue;
      if (v.how === 'out') want.delete(key); else want.add(key);
      if (v.how === 'instead') own.set(key, v.a.title);
    }
    for (const key of want) {
      const [date, meal] = key.split('|');
      const meals = meal === 'ganztag' ? Object.keys(MEAL_LABEL) : [meal];
      for (const k of meals) {
        if (!MEAL_LABEL[k] || !(own.has(key) || (plan[date] || []).includes(k))) continue;
        const span = mealSpan(date, (st.essen?.[date] || {})[k] || '', tz, timeMode);
        if (!span || items.some(i => i.uid === 'm-' + date + '-' + k)) continue;
        items.push({ uid: 'm-' + date + '-' + k, kind: 'meal', title: own.get(key) || MEAL_LABEL[k], startMs: span.s, endMs: span.e, room: '', note: '', ...(span.point ? { point: true } : {}) });
      }
    }
    for (const a of answers) if (a.kind === 'extra' && a.yes) {
      const k = a.meal === 'ganztag' ? '' : a.meal, span = k ? mealSpan(a.day, (st.essen?.[a.day] || {})[k] || '', tz, timeMode) : null;
      if (span) items.push({ uid: 'e-' + a.slot_id, kind: 'meal', title: a.title, startMs: span.s, endMs: span.e, room: '', note: '', ...(span.point ? { point: true } : {}) });
    }
  }
  for (const p of await programmeOf(env, con)) items.push({ uid: 'p-' + p.id, kind: 'programm', title: p.title, startMs: p.startMs, endMs: p.endMs, room: p.room, note: p.note, ...(p.point ? { point: true } : {}) });
  return items.sort((a, b) => a.startMs - b.startMs || a.title.localeCompare(b.title));
}

/** Kalender-Abo einer Person: eingerichtet am, zuletzt vom Kalender abgerufen am (null = noch nie). */
async function calendarOf(env: Env, personId: string) {
  const k = await env.DB.prepare('SELECT created_ms, fetched_ms FROM calendar_keys WHERE person_id = ?').bind(personId).first<{ created_ms: number; fetched_ms: number | null }>();
  return k ? { createdMs: k.created_ms, fetchedMs: k.fetched_ms ?? null } : null;
}
/** GET plan (Kopfzeile x-person): Termine der Person und ob ein Kalender-Abo besteht. */
export async function myPlan(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!;
  return json({ personId: p.id, items: await planOf(env, con, p.id), calendar: await calendarOf(env, p.id) });
}
/** GET plan/kalender: nur der Stand des Abos (für die Pinnwand: Knöpfe „In den Kalender“ ausblenden, wenn das Abo läuft). */
export async function calendarStatus(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!;
  return json({ personId: p.id, calendar: await calendarOf(env, p.id) });
}

const b64url = (a: Uint8Array) => btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** POST plan/kalender: neuen Abo-Schlüssel erzeugen (der alte gilt nicht mehr). Den Schlüssel sieht nur das Gerät, gespeichert wird der Hash. */
export async function newCalendarKey(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!;
  const key = b64url(crypto.getRandomValues(new Uint8Array(24)));
  await env.DB.prepare(`INSERT INTO calendar_keys (person_id, con_id, key_hash, created_ms) VALUES (?, ?, ?, ?)
     ON CONFLICT (person_id) DO UPDATE SET key_hash = excluded.key_hash, created_ms = excluded.created_ms, fetched_ms = NULL`).bind(p.id, con.id, await sha256Hex(key), Date.now()).run();
  return json({ key, path: '/c/' + con.slug + '/kalender/' + key + '.ics' });
}
/** POST plan/kalender/aus: Abo beenden. */
export async function deleteCalendarKey(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!;
  await env.DB.prepare('DELETE FROM calendar_keys WHERE person_id = ?').bind(p.id).run();
  return json({ ok: true });
}

const notFound = () => new Response('Diesen Kalender gibt es nicht (mehr).', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
/** /c/<kürzel>/kalender/<schlüssel>.ics – Kalender-Abo einer Person (aktualisiert sich im Kalender des Handys selbst). */
export async function calendarFeed(env: Env, origin: string, slug: string, key: string): Promise<Response> {
  const con = await env.DB.prepare('SELECT * FROM cons WHERE slug = ?').bind(slug).first<ConRow>();
  if (!con || !modulesOf(con).meinplan) return notFound();
  const k = await env.DB.prepare('SELECT person_id FROM calendar_keys WHERE key_hash = ? AND con_id = ?').bind(await sha256Hex(key), con.id).first<{ person_id: string }>();
  if (!k) return notFound();
  // Pinnwand nur für Angemeldete: nur solange die Person Zugang hat – Konto nicht entzogen (Storno, gelöschtes Konto)
  // bzw. ohne Konto mit PIN. Abmelden auf einem Gerät beendet das Abo nicht.
  if (await boardClosed(env, con)) {
    const who = await env.DB.prepare('SELECT account_id, pin_hash FROM people WHERE id = ?').bind(k.person_id).first<{ account_id: string | null; pin_hash: string | null }>();
    if (!who || (who.account_id ? who.account_id === REVOKED : !who.pin_hash)) return notFound();
  }
  const items = await planOf(env, con, k.person_id), now = Date.now(), base = origin + '/c/' + con.slug;
  // Abruf merken (höchstens alle 15 Minuten ein Schreibzugriff) – daran sieht die Pinnwand, dass das Abo läuft
  await env.DB.prepare('UPDATE calendar_keys SET fetched_ms = ? WHERE person_id = ? AND (fetched_ms IS NULL OR fetched_ms < ?)').bind(now, k.person_id, now - 15 * 60e3).run();
  const icon: Record<PlanItem['kind'], string> = { host: '🎲 ', player: '🎲 ', explain: '📖 Regeln erklären: ', wait: '⏳ Warteliste: ', meal: '🍽️ ', programm: '📅 ' };
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Con-Verwaltung//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:' + icsText(con.name), 'X-PUBLISHED-TTL:PT1H', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H'];
  const L = await defaultLang(env);
  for (const i of items) {
    const link = i.tableId ? base + '?t=' + encodeURIComponent(i.tableId) : base;
    lines.push('BEGIN:VEVENT', 'UID:' + i.uid + (i.kind === 'meal' ? '-' + k.person_id : '') + '@con-verwaltung', 'DTSTAMP:' + icsDate(now),
      'DTSTART:' + icsDate(i.startMs), 'DTEND:' + icsDate(i.point ? i.startMs : i.endMs), 'SUMMARY:' + icsText(icon[i.kind] + i.title),
      ...(i.room || i.spot ? ['LOCATION:' + icsText(placeText({ room: i.room, spot: i.spot }, L).replace(' · ', ', '))] : []),
      'DESCRIPTION:' + icsText([i.note, con.name, link].filter(Boolean).join('\n')), 'URL:' + link,
      'STATUS:' + (i.kind === 'wait' ? 'TENTATIVE' : 'CONFIRMED'), 'TRANSP:' + (i.kind === 'meal' || i.kind === 'programm' || i.multiDay ? 'TRANSPARENT' : 'OPAQUE'), 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return new Response(lines.map(icsFold).join('\r\n') + '\r\n', { headers: {
    'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'inline; filename="' + con.slug + '.ics"', 'cache-control': 'no-store' } });
}
