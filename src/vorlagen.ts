import type { Env } from './env';
import { ApiError, json, readBody } from './http';
import { line } from './rules';
import { datePlus, zonedMs, zonedParts } from './tz';
import { defaultRegSettings } from './module/anmeldung/registration';
import { backupTermText } from './sicherung-texte';
import { compareSnapshots } from './vorlagen-vergleich';
import { langOf, timeFormatOf } from './i18n/i18n';

/**
 * Con-Vorlagen: Einstellungen einer Con als Schnappschuss – ohne Personen, Anmeldungen, Mails, Nachrichten.
 * Ein Weg für beide Quellen: aus einer bestehenden Con (copyFrom = Kürzel) oder aus einer gesicherten Vorlage (copyFrom = 'tpl:<id>').
 * Schnappschuss ziehen → Termine verschieben (Abstand alter/neuer erster Tag) → in die neue Con schreiben.
 */
type Row = Record<string, any>;
export interface Snapshot {
  v: 1; firstDay: string; lastDay: string; tz: string; subtitle: string;
  settings: Row; reg: Row | null;
  rooms: Row[]; spots: Row[];
  types: (Row & { rooms: Row[] })[];
  polls: (Row & { slots: Row[] })[];
  programme?: Row[]; // Programmpunkte (ältere gesicherte Vorlagen haben keine)
}
export interface Change { what: string; name?: string; from: string; to: string }

/** Diese Con-Einstellungen kommen mit (Termine darin werden verschoben); Personen, Zeitstempel und „bewusst aktiv“ nicht. */
const KEEP = ['signupOnlyDuring', 'place', 'logoUrl', 'faviconUrl', 'theme', 'tableFields', 'mealTimeMode', 'nameMode', 'quickPicks', 'modules', 'boardClosed',
  'tablesFrom', 'essen', 'mealPlan', 'mealCount', 'menu', 'selfCater', 'mealModes', 'mealNotes', 'autoPurge', 'printContact'] as const;
/** Einstellungen mit dem Datum als Schlüssel ({'2027-11-25': …}) */
const DAY_MAPS = ['essen', 'mealPlan', 'menu', 'mealModes', 'mealNotes'] as const;
/** Termine der Anmeldung („JJJJ-MM-TT HH:MM“) mit ihrer Beschriftung für die Vorschau */
const REG_DATES: [string, string][] = [['opensAt', 'Anmeldung offen ab'], ['closesAt', 'Anmeldung offen bis'], ['editUntil', 'Ändern bis'],
  ['publicFrom', 'Für alle offen ab'], ['freeCancelUntil', 'Kostenlos stornieren bis']];

export const TPL = 'con_template:';
const parse = (s: string | null | undefined): Row => { try { const v = JSON.parse(s || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };

export async function snapshotOf(env: Env, slug: string): Promise<Snapshot> {
  const c = await env.DB.prepare('SELECT id, subtitle, settings, first_day, last_day, time_zone FROM cons WHERE slug = ?').bind(slug).first<Row>();
  if (!c) throw new ApiError(404, 'Die Vorlage gibt es nicht.');
  const all = async (sql: string) => (await env.DB.prepare(sql).bind(c.id).all<Row>()).results;
  const s = parse(c.settings), settings: Row = {};
  for (const k of KEEP) if (s[k] !== undefined && s[k] !== null) settings[k] = s[k];
  if (settings.nameMode !== 'nick') delete settings.nameMode; // „frei“ gibt es nur für alte Cons, neue beginnen mit Vor- und Nachnamen
  const rs = await env.DB.prepare('SELECT data FROM reg_settings WHERE con_id = ?').bind(c.id).first<{ data: string }>();
  const reg = rs ? parse(rs.data) : null;
  if (reg) delete reg.purgedMs;
  const [rooms, spots, types, lodgings, polls, slots, programme] = await Promise.all([
    all('SELECT name, name_key, hint, sort FROM rooms WHERE con_id = ? ORDER BY sort'),
    all('SELECT name, name_key, hint, sort, room, x, y FROM table_spots WHERE con_id = ? ORDER BY sort'),
    all('SELECT id, name, short, beds, max_beds, price_night, price_night_meals, sort FROM lodging_types WHERE con_id = ? ORDER BY sort'),
    all('SELECT type_id, label, label_key, sort, beds FROM lodgings WHERE con_id = ? ORDER BY sort'),
    all('SELECT id, title, active, open_from_ms, diets, note, signup, edit_until_ms, kind FROM meal_polls WHERE con_id = ? ORDER BY created_ms'),
    all('SELECT s.poll_id, s.day, s.meal, s.deadline_ms FROM meal_slots s JOIN meal_polls p ON p.id = s.poll_id WHERE p.con_id = ? ORDER BY s.day'),
    all('SELECT title, day, start_ms, end_ms, room, note FROM programme WHERE con_id = ? ORDER BY start_ms'),
  ]);
  return {
    v: 1, firstDay: c.first_day, lastDay: c.last_day, tz: c.time_zone, subtitle: c.subtitle || '', settings, reg, rooms, spots,
    types: types.map(({ id, ...t }) => ({ ...t, rooms: lodgings.filter(l => l.type_id === id).map(({ type_id: _, ...l }) => l) })),
    polls: polls.map(({ id, ...p }) => ({ ...p, slots: slots.filter(x => x.poll_id === id).map(({ poll_id: _, ...x }) => x) })),
    programme,
  };
}

const daysBetween = (a: string, b: string) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 864e5);
const stampTxt = (ms: number, tz: string) => { const p = zonedParts(ms, tz); return p.date + ' ' + p.clock; };

/** Alle Termine um den Abstand der ersten Tage verschieben. Tage außerhalb der neuen Con fallen weg (dropped). */
export function shiftSnapshot(snap: Snapshot, firstDay: string, lastDay: string, tz: string) {
  const off = daysBetween(snap.firstDay, firstDay), changes: Change[] = [], dropped: string[] = [];
  const inRange = (d: string) => d >= firstDay && d <= lastDay;
  const stamp = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(v) ? datePlus(v.slice(0, 10), off) + v.slice(10) : '';
  // Zeitpunkte über die Uhrzeit der Con verschieben – sonst rutscht über Sommer-/Winterzeit eine Stunde
  const ms = (v: unknown) => typeof v === 'number' && v > 0 ? (p => zonedMs(datePlus(p.date, off), p.clock, tz))(zonedParts(v, snap.tz)) : v;
  const out: Snapshot = structuredClone(snap);
  out.firstDay = firstDay; out.lastDay = lastDay; out.tz = tz;

  if (out.reg) for (const [k, what] of REG_DATES) {
    const v = snap.reg?.[k];
    if (typeof v === 'string' && v) { out.reg[k] = stamp(v); changes.push({ what, from: v, to: out.reg[k] }); }
  }
  const tf = snap.settings.tablesFrom;
  if (typeof tf === 'string' && tf) { out.settings.tablesFrom = stamp(tf); changes.push({ what: 'Tische ab', from: tf, to: out.settings.tablesFrom }); }

  // Essensplan, -zeiten, Gerichte, Kochen: je Tag
  const days = new Set<string>();
  for (const k of DAY_MAPS) {
    const m = snap.settings[k];
    if (!m || typeof m !== 'object' || Array.isArray(m)) continue;
    const n: Row = {};
    for (const [d, v] of Object.entries(m as Row)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
      const nd = datePlus(d, off);
      if (inRange(nd)) { n[nd] = v; days.add(d); } else if (!dropped.includes(d)) dropped.push(d);
    }
    out.settings[k] = n;
  }
  for (const d of [...days].sort()) changes.push({ what: 'Essensplan', from: d, to: datePlus(d, off) });

  // Rückfragen zum Essen und Essensfragen der Anmeldung: Tage, Schluss je Mahlzeit, „sichtbar ab“, „Ändern bis“
  out.polls = [];
  for (const p of snap.polls) {
    const slots = p.slots.map(x => ({ ...x, day: datePlus(x.day, off), deadline_ms: ms(x.deadline_ms) }));
    const keep = slots.filter(x => inRange(x.day));
    for (const x of p.slots) if (!inRange(datePlus(x.day, off)) && !dropped.includes(x.day)) dropped.push(x.day);
    if (p.slots.length && !keep.length) continue; // kein Tag mehr in der neuen Con
    // Abfragen auf der Pinnwand kommen ausgeschaltet (die Orga schaltet sie ein); die Mahlzeiten-Abfrage der Anmeldung bleibt wie sie war
    const np = { ...p, active: p.signup ? p.active : 0, open_from_ms: ms(p.open_from_ms), edit_until_ms: ms(p.edit_until_ms), slots: keep };
    out.polls.push(np);
    const first = p.slots.reduce((a: Row | null, x) => !a || x.deadline_ms < a.deadline_ms ? x : a, null);
    // Die Mahlzeiten-Abfrage der Anmeldung und eine Abfrage auf der Pinnwand können denselben Titel tragen: in der Vorschau getrennt benennen
    if (first) changes.push({ what: p.signup ? 'Mahlzeiten-Abfrage der Anmeldung: Schluss' : 'Rückfrage zum Essen', name: p.title, from: stampTxt(first.deadline_ms, snap.tz), to: stampTxt(ms(first.deadline_ms) as number, tz) });
    if (p.open_from_ms > 0) changes.push({ what: p.signup ? 'Mahlzeiten-Abfrage der Anmeldung: sichtbar ab' : 'Rückfrage zum Essen sichtbar ab', name: p.title, from: stampTxt(p.open_from_ms, snap.tz), to: stampTxt(np.open_from_ms as number, tz) });
    if (p.edit_until_ms) changes.push({ what: p.signup ? 'Mahlzeiten-Abfrage der Anmeldung: Ändern bis' : 'Rückfrage zum Essen: Ändern bis', name: p.title, from: stampTxt(p.edit_until_ms, snap.tz), to: stampTxt(np.edit_until_ms as number, tz) });
  }
  // Programmpunkte: Tag und Uhrzeit wie bisher, nur um den Abstand verschoben
  out.programme = [];
  for (const p of snap.programme || []) {
    const day = datePlus(p.day, off);
    if (!inRange(day)) { if (!dropped.includes(p.day)) dropped.push(p.day); continue; }
    const np = { ...p, day, start_ms: ms(p.start_ms), end_ms: ms(p.end_ms) };
    out.programme.push(np);
    changes.push({ what: 'Programmpunkt', name: p.title, from: stampTxt(p.start_ms, snap.tz), to: stampTxt(np.start_ms as number, tz) });
  }
  dropped.sort();
  return { snap: out, changes, dropped, offsetDays: off };
}

/** Schreibt den (verschobenen) Schnappschuss in die neue Con. Anmeldung bleibt zu, Kürzel der Vorgangsnummer neu. */
export function applyStmts(env: Env, snap: Snapshot, conId: string, slug: string): D1PreparedStatement[] {
  const out: D1PreparedStatement[] = [], id = () => crypto.randomUUID(), now = Date.now();
  out.push(env.DB.prepare("UPDATE cons SET settings = ?, subtitle = CASE WHEN subtitle = '' THEN ? ELSE subtitle END WHERE id = ?").bind(JSON.stringify(snap.settings), snap.subtitle, conId));
  for (const r of snap.rooms) out.push(env.DB.prepare('INSERT INTO rooms (id, con_id, name, name_key, hint, sort) VALUES (?, ?, ?, ?, ?, ?)').bind(id(), conId, r.name, r.name_key, r.hint ?? '', r.sort ?? 0));
  for (const r of snap.spots) {
    // Platz auf dem Raumplan (nur sinnvoll, wenn der Plan mitkommt – sonst bleibt er unsichtbar, bis ein Bild hochgeladen ist)
    const xy = (v: unknown) => typeof v === 'number' && v >= 0 && v <= 1 ? v : null, s = r as { room?: string; x?: unknown; y?: unknown };
    out.push(env.DB.prepare('INSERT INTO table_spots (id, con_id, name, name_key, hint, sort, room, x, y) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id(), conId, r.name, r.name_key, r.hint ?? '', r.sort ?? 0, String(s.room ?? ''), xy(s.x), xy(s.y)));
  }
  if (snap.reg) {
    // Pauschalreise: Angaben bleiben als Hilfe, die Entscheidung und die Absage-Frist gelten aber je Con
    const travel = snap.reg.travel && typeof snap.reg.travel === 'object' ? { ...snap.reg.travel, status: '', minUntil: '' } : undefined;
    const reg = { ...snap.reg, ...(travel ? { travel } : {}), ...(typeof snap.reg.privacyText === 'string' ? { privacyText: backupTermText(snap.reg.privacyText) } : {}), enabled: false, refPrefix: defaultRegSettings({ slug }).refPrefix };
    out.push(env.DB.prepare('INSERT OR REPLACE INTO reg_settings (con_id, data, updated_ms) VALUES (?, ?, ?)').bind(conId, JSON.stringify(reg), now));
  }
  for (const t of snap.types) {
    const tid = id();
    out.push(env.DB.prepare('INSERT INTO lodging_types (id, con_id, name, short, beds, max_beds, price_night, price_night_meals, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(tid, conId, t.name, t.short, t.beds, t.max_beds ?? null, t.price_night, t.price_night_meals, t.sort));
    for (const r of t.rooms) out.push(env.DB.prepare('INSERT INTO lodgings (id, con_id, type_id, label, label_key, sort, beds) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id(), conId, tid, r.label, r.label_key, r.sort, r.beds ?? null));
  }
  for (const [i, p] of snap.polls.entries()) {
    const pid = id();
    out.push(env.DB.prepare('INSERT INTO meal_polls (id, con_id, title, active, open_from_ms, diets, note, created_ms, signup, edit_until_ms, kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(pid, conId, p.title, p.active ? 1 : 0, p.open_from_ms || 0, p.diets || '', p.note || '', now + i, p.signup ? 1 : 0, p.edit_until_ms ?? null, p.kind || ''));
    for (const x of p.slots) out.push(env.DB.prepare('INSERT INTO meal_slots (id, poll_id, day, meal, deadline_ms) VALUES (?, ?, ?, ?, ?)').bind(id(), pid, x.day, x.meal, x.deadline_ms));
  }
  for (const p of snap.programme || []) out.push(env.DB.prepare('INSERT INTO programme (id, con_id, title, day, start_ms, end_ms, room, note, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id(), conId, p.title, p.day, p.start_ms, p.end_ms, p.room || '', p.note || '', now));
  return out;
}

/** Quelle laden: Kürzel einer Con oder gesicherte Vorlage 'tpl:<id>'. */
export async function templateSource(env: Env, from: string): Promise<Snapshot> {
  if (!from.startsWith('tpl:')) return snapshotOf(env, from);
  const r = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(TPL + from.slice(4)).first<{ value: string }>();
  const t = r ? parse(r.value) : null;
  if (!t?.snap) throw new ApiError(404, 'Die Vorlage gibt es nicht.');
  return t.snap as Snapshot;
}

/** Name und Zeitraum einer Quelle (Kürzel oder 'tpl:<id>') samt Schnappschuss. */
async function sourceWithName(env: Env, from: string) {
  const snap = await templateSource(env, from);
  const row = from.startsWith('tpl:')
    ? parse((await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(TPL + from.slice(4)).first<{ value: string }>())?.value)
    : await env.DB.prepare('SELECT name FROM cons WHERE slug = ?').bind(from).first<{ name: string }>();
  return { snap, info: { name: String(row?.name || ''), firstDay: snap.firstDay, lastDay: snap.lastDay } };
}
/** Unterschiede zweier Quellen (nur lesend). */
export async function compareTemplates(req: Request, env: Env) {
  const body = await readBody(req), a = String(body.a ?? ''), b = String(body.b ?? '');
  if (!a || !b) throw new ApiError(400, 'Bitte zwei Cons oder Vorlagen wählen.');
  if (a === b) throw new ApiError(400, 'Zweimal dasselbe gewählt. Bitte zwei verschiedene Cons oder Vorlagen wählen.');
  const [x, y] = [await sourceWithName(env, a), await sourceWithName(env, b)];
  return json({ a: x.info, b: y.info, ...compareSnapshots(x.snap, y.snap, await langOf(req, env), await timeFormatOf(env) === '12h') });
}

/* ---------- Gesicherte Vorlagen (Admin) ---------- */
export async function listTemplates(env: Env) {
  const { results } = await env.DB.prepare("SELECT key, value FROM settings WHERE key LIKE 'con_template:%'").all<{ key: string; value: string }>();
  const list = results.map(r => { const t = parse(r.value); return { id: r.key.slice(TPL.length), name: String(t.name || ''), from: String(t.from || ''), savedMs: Number(t.savedMs) || 0, firstDay: t.snap?.firstDay || '', lastDay: t.snap?.lastDay || '', place: t.snap?.settings?.place || '' }; });
  return json({ templates: list.sort((a, b) => a.name.localeCompare(b.name, 'de')) });
}
export async function saveTemplate(req: Request, env: Env, slug: string) {
  const b = await readBody(req);
  const name = line(b.name, 60, 'einen Namen für die Vorlage');
  const con = await env.DB.prepare('SELECT name FROM cons WHERE slug = ?').bind(slug).first<{ name: string }>();
  if (!con) throw new ApiError(404, 'Diese Con gibt es nicht.');
  const { results } = await env.DB.prepare("SELECT key, value FROM settings WHERE key LIKE 'con_template:%'").all<{ key: string; value: string }>();
  // gleicher Name: überschreiben (neuer Stand)
  const same = results.find(r => String(parse(r.value).name || '').toLowerCase() === name.toLowerCase());
  if (!same && results.length >= 30) throw new ApiError(400, 'Höchstens 30 Vorlagen. Bitte erst eine löschen.');
  const key = same ? same.key : TPL + crypto.randomUUID();
  const value = JSON.stringify({ name, from: con.name, savedMs: Date.now(), snap: await snapshotOf(env, slug) });
  await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, value).run();
  return json({ ok: true, id: key.slice(TPL.length), replaced: !!same });
}
export async function deleteTemplate(req: Request, env: Env) {
  const id = String((await readBody(req)).id ?? '');
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new ApiError(400, 'Ungültige Vorlage.');
  await env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(TPL + id).run();
  return json({ ok: true });
}
