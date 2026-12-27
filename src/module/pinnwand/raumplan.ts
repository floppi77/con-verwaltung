import type { Env } from '../../env';
import { type ConRow, bump, runBump, requireOrga } from '../../con';
import { ApiError, json, readBody } from '../../http';

/**
 * Raumplan (für Fortgeschrittene): je Raum ein Bild, darauf die Tische des Raums platziert (x/y als Anteil 0–1).
 * Die Pinnwand zeigt in der Raumübersicht dann wahlweise den Plan statt der Kacheln. Eingeschaltet über tableFields.roomPlan.
 * Das Bild verkleinert der Browser vorher (höchstens 1600 Pixel, JPEG/WebP – dabei fallen auch Ortsangaben aus Fotos weg);
 * es kommt nie mit den Pinnwand-Daten, sondern einzeln über GET raumplan/<raum-id>?v=<stand> (lange zwischengespeichert).
 */
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
/** Höchstgröße eines Bildes (D1: höchstens 2 MB je Wert) */
export const PLAN_MAX_BYTES = 1_500_000;
const UUID = /^[0-9a-f-]{36}$/;

/** Bildart an den ersten Bytes erkennen – nur JPEG, PNG, WebP (nie SVG: könnte Skripte enthalten). */
export function sniffImage(b: Uint8Array): string | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b.length > 12 && String.fromCharCode(...b.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...b.subarray(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}
const roomOf = async (env: Env, con: ConRow, id: unknown) => {
  const r = UUID.test(String(id ?? '')) ? await env.DB.prepare('SELECT id, name FROM rooms WHERE con_id = ? AND id = ?').bind(con.id, String(id)).first<{ id: string; name: string }>() : null;
  return r || fail(404, 'Diesen Raum gibt es nicht (mehr).');
};

/** POST orga/raumplan/bild?raum=<id>&w=<breite>&h=<höhe> – Rumpf: das Bild selbst (kein JSON). */
export async function uploadPlan(req: Request, env: Env, con: ConRow, url: URL) {
  await requireOrga(req, env, con);
  const room = await roomOf(env, con, url.searchParams.get('raum'));
  const w = Math.round(Number(url.searchParams.get('w'))), h = Math.round(Number(url.searchParams.get('h')));
  if (!(w >= 50 && w <= 4000 && h >= 50 && h <= 4000)) fail(400, 'Ungültige Bildgröße.');
  if (Number(req.headers.get('content-length') || 0) > PLAN_MAX_BYTES) fail(413, 'Das Bild ist zu groß (höchstens 1,5 MB).');
  const buf = new Uint8Array(await req.arrayBuffer());
  if (buf.length > PLAN_MAX_BYTES) fail(413, 'Das Bild ist zu groß (höchstens 1,5 MB).');
  const type = sniffImage(buf) || fail(400, 'Bitte ein Bild als JPEG, PNG oder WebP hochladen.');
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO room_plans (con_id, room_id, image, type, w, h, rev) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (con_id, room_id) DO UPDATE SET image = excluded.image, type = excluded.type, w = excluded.w, h = excluded.h, rev = excluded.rev, sketch = NULL`)
      .bind(con.id, room.id, buf, type, w, h, Date.now()),
    bump(env, con.id),
  ]);
  return json({ ok: true, room: room.name });
}

/** POST orga/raumplan/loeschen {raum}: Bild weg, Plätze der Tische dieses Raums auch. */
export async function deletePlan(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const room = await roomOf(env, con, (await readBody(req)).raum);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM room_plans WHERE con_id = ? AND room_id = ?').bind(con.id, room.id),
    env.DB.prepare('UPDATE table_spots SET x = NULL, y = NULL WHERE con_id = ? AND room = ?').bind(con.id, room.name),
    bump(env, con.id),
  ]);
  return json({ ok: true, room: room.name });
}

/** POST orga/raumplan/plaetze {raum, tische: [{id, x, y}]} – x/y 0–1, null = vom Plan nehmen. Nur Tische dieses Raums. */
export async function savePositions(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const b = await readBody(req), room = await roomOf(env, con, b.raum);
  const list = Array.isArray(b.tische) ? b.tische as Record<string, unknown>[] : fail(400, 'Ungültige Liste.');
  if (list.length > 200) fail(400, 'Höchstens 200 Tische.');
  const mine = new Set((await env.DB.prepare('SELECT id FROM table_spots WHERE con_id = ? AND room = ?').bind(con.id, room.name).all<{ id: string }>()).results.map(r => r.id));
  const pos = (v: unknown) => v === null || v === undefined ? null : Number.isFinite(Number(v)) ? Math.min(1, Math.max(0, Math.round(Number(v) * 10000) / 10000)) : fail(400, 'Ungültige Position.');
  const stmts = list.map(t => {
    if (!mine.has(String(t?.id))) fail(400, 'Dieser Tisch steht nicht im Raum „' + room.name + '“.');
    const x = pos(t.x), y = pos(t.y);
    return env.DB.prepare('UPDATE table_spots SET x = ?, y = ? WHERE con_id = ? AND id = ?').bind(x === null || y === null ? null : x, x === null || y === null ? null : y, con.id, String(t.id));
  });
  await env.DB.batch([...stmts, bump(env, con.id)]);
  return json({ ok: true, room: room.name, placed: list.filter(t => t.x != null && t.y != null).length });
}

/* ---------- Raumskizze: gezeichneter Plan als Daten (Maße in Metern) ---------- */
export const SKETCH_MAX_CHARS = 60_000;
const SHAPES = ['rect', 'square', 'round', 'oval', 'L', 'trap', 'tri'], KINDS = ['table', 'box', 'door', 'window', 'text'], CORNERS = ['ne', 'nw', 'se', 'sw'];
/** Skizze prüfen und auf bekannte Felder kürzen (nie fremde Felder speichern). */
export function cleanSketch(v: unknown): Record<string, unknown> {
  const o = (v && typeof v === 'object' ? v : fail(400, 'Ungültige Skizze.')) as Record<string, unknown>;
  const num = (x: unknown, lo: number, hi: number) => { const n = Number(x); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n * 100) / 100)) : fail(400, 'Ungültige Zahl in der Skizze.'); };
  const str = (x: unknown, max: number) => String(x ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
  const r = (o.room || {}) as Record<string, unknown>;
  const shape = SHAPES.includes(String(r.shape)) ? String(r.shape) : 'rect';
  const room = { shape, w: num(r.w, 2, 100), h: num(r.h, 2, 100), corner: CORNERS.includes(String(r.corner)) ? String(r.corner) : 'ne', cutW: num(r.cutW ?? 0, 0, 99), cutH: num(r.cutH ?? 0, 0, 99),
    inL: num(r.inL ?? 0, 0, 100), inR: num(r.inR ?? 0, 0, 100), apex: num(r.apex ?? 0, 0, 100), flip: r.flip === true };
  const items = Array.isArray(o.items) ? o.items : [];
  if (items.length > 300) fail(400, 'Höchstens 300 Teile in einer Skizze.');
  return { v: 1, room, items: items.map(x => {
    const i = (x || {}) as Record<string, unknown>, t = KINDS.includes(String(i.t)) ? String(i.t) : fail(400, 'Unbekanntes Teil in der Skizze.');
    const base = { t, x: num(i.x, -5, 105), y: num(i.y, -5, 105), w: num(i.w, 0.1, 100), h: num(i.h, 0.05, 100) };
    if (t === 'table') return { ...base, spot: UUID.test(String(i.spot ?? '')) ? String(i.spot) : '', label: str(i.label, 40), round: i.round === true, seats: Math.round(num(i.seats ?? 0, 0, 24)) };
    if (t === 'box' || t === 'text') return { ...base, label: str(i.label, 60), vertical: i.vertical === true };
    return { ...base, flip: i.flip === true }; // Tür: Aufschlag zur anderen Seite
  }) };
}
/** GET orga/raumplan/skizze?raum=<id> → {sketch} oder {sketch: null} */
export async function getSketch(req: Request, env: Env, con: ConRow, url: URL) {
  await requireOrga(req, env, con);
  const room = await roomOf(env, con, url.searchParams.get('raum'));
  const r = await env.DB.prepare('SELECT sketch FROM room_plans WHERE con_id = ? AND room_id = ?').bind(con.id, room.id).first<{ sketch: string | null }>();
  let sketch = null; try { sketch = r?.sketch ? JSON.parse(r.sketch) : null; } catch { /* kaputt = keine */ }
  return json({ sketch });
}
/** POST orga/raumplan/skizze {raum, sketch}: nach dem Hochladen des daraus gezeichneten Bildes (das Bild löscht eine alte Skizze). */
export async function saveSketch(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const b = await readBody(req), room = await roomOf(env, con, b.raum);
  const text = JSON.stringify(cleanSketch(b.sketch));
  if (text.length > SKETCH_MAX_CHARS) fail(413, 'Die Skizze ist zu groß.');
  const r = await runBump(env, con.id, env.DB.prepare('UPDATE room_plans SET sketch = ? WHERE con_id = ? AND room_id = ?').bind(text, con.id, room.id));
  if (!r.meta.changes) fail(409, 'Bitte zuerst das Bild der Skizze speichern.');
  return json({ ok: true, room: room.name });
}

/** GET raumplan/<raum-id>: das Bild. Mit ?v=<stand> lange zwischenspeicherbar (neuer Stand = neue Adresse). */
export async function planImage(env: Env, con: ConRow, roomId: string, url: URL) {
  const r = await env.DB.prepare('SELECT image, type, rev FROM room_plans WHERE con_id = ? AND room_id = ?').bind(con.id, roomId).first<{ image: ArrayBuffer | number[]; type: string; rev: number }>();
  if (!r) fail(404, 'Für diesen Raum gibt es keinen Plan.');
  const bytes = r!.image instanceof ArrayBuffer ? new Uint8Array(r!.image) : new Uint8Array(r!.image as number[]);
  const fixed = url.searchParams.get('v') === String(r!.rev);
  return new Response(bytes, { headers: {
    'content-type': sniffImage(bytes) || 'application/octet-stream', 'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; sandbox", 'cache-control': fixed ? 'public, max-age=31536000, immutable' : 'no-cache',
  } });
}
