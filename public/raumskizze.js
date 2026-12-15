// Raumskizze zeichnen (Verwaltung › Pinnwand › Spielräume & Tische › Raum › Raumplan › „Skizze zeichnen“).
// Eine Skizze sind Daten in Metern: Raumform und -maße, Tische (mit Plätzen → Stühle), Rechtecke mit Text, Türen, Fenster, Texte.
// Daraus zeichnet dieser Code das Bild (Canvas) – im Editor zum Bearbeiten und beim Speichern als WebP für die Pinnwand.
// Server: src/module/pinnwand/raumplan.ts (cleanSketch prüft dieselben Felder).
import { T } from './verwaltung-i18n.js';

/** Rand um den Raum (Meter): Platz für Wände, Türen und Fenster außen. */
export const MARGIN = 0.6;

export const ROOM_SHAPES = [['rect', T('Rechteck')], ['square', T('Quadrat')], ['round', T('Rund')], ['oval', T('Oval')], ['L', T('L-Form')], ['trap', T('Trapez')], ['tri', T('Dreieck')]];
export const CORNERS = [['ne', T('oben rechts')], ['nw', T('oben links')], ['se', T('unten rechts')], ['sw', T('unten links')]];

const C = { floor: '#f7f2e8', wall: '#3d3a36', table: '#c9a273', tableLine: '#7d5f3a', chair: '#8ea3ba', chairLine: '#5d7187',
  box: '#e6dfd2', boxLine: '#7a7064', text: '#2b261f', window: '#cfe8f7', windowLine: '#4a8fc0', door: '#7d5f3a', sel: '#d9480f' };

/** Bildgröße in Pixeln für eine Skizze (längste Seite = maxSide). */
export function sketchSize(sk, maxSide = 1600) {
  const W = sk.room.w + 2 * MARGIN, H = sk.room.h + 2 * MARGIN, s = maxSide / Math.max(W, H);
  return { w: Math.round(W * s), h: Math.round(H * s), scale: s };
}
/** Mitte eines Tisches als Anteil des Bildes (0–1) – so steht er auf der Pinnwand. */
export function tableSpot(sk, it) {
  const W = sk.room.w + 2 * MARGIN, H = sk.room.h + 2 * MARGIN;
  return [Math.round((it.x + MARGIN) / W * 10000) / 10000, Math.round((it.y + MARGIN) / H * 10000) / 10000];
}

/** Umriss des Raums als Pfad (in Metern, ohne Rand). */
function roomPath(g, r, s) {
  g.beginPath();
  if (r.shape === 'round' || r.shape === 'oval') { g.ellipse(r.w / 2 * s, r.h / 2 * s, r.w / 2 * s, r.h / 2 * s, 0, 0, Math.PI * 2); return; }
  if (r.shape === 'trap' || r.shape === 'tri') {
    // Trapez: oben um inL/inR eingezogen; Dreieck: Spitze oben bei apex (m von links). flip stellt die Form auf den Kopf.
    const W = r.w, H = r.h, a = Math.min(W, Math.max(0, r.apex ?? W / 2));
    const top = r.shape === 'tri' ? [[a, 0]] : [[Math.min(W, Math.max(0, r.inL || 0)), 0], [Math.max(0, W - (r.inR || 0)), 0]];
    const pts = [[0, H], ...top, [W, H]].map(([x, y]) => [x, r.flip ? H - y : y]);
    pts.forEach(([x, y], i) => (i ? g.lineTo(x * s, y * s) : g.moveTo(x * s, y * s)));
    g.closePath(); return;
  }
  if (r.shape !== 'L' || !(r.cutW > 0 && r.cutH > 0 && r.cutW < r.w && r.cutH < r.h)) { g.rect(0, 0, r.w * s, r.h * s); return; }
  const W = r.w, H = r.h, cw = r.cutW, ch = r.cutH;
  const pts = { ne: [[0, 0], [W - cw, 0], [W - cw, ch], [W, ch], [W, H], [0, H]], nw: [[cw, 0], [W, 0], [W, H], [0, H], [0, ch], [cw, ch]],
    se: [[0, 0], [W, 0], [W, H - ch], [W - cw, H - ch], [W - cw, H], [0, H]], sw: [[0, 0], [W, 0], [W, H], [cw, H], [cw, H - ch], [0, H - ch]] }[r.corner] || [];
  pts.forEach(([x, y], i) => (i ? g.lineTo(x * s, y * s) : g.moveTo(x * s, y * s)));
  g.closePath();
}

/** Text in ein Rechteck einpassen (waagerecht oder senkrecht von unten nach oben). */
function label(g, txt, cx, cy, w, h, s, vertical, maxM = 0.45, bold = true) {
  if (!txt) return;
  const room = vertical ? [h, w] : [w, h];
  let size = Math.min(maxM * s, room[1] * s * 0.7);
  g.font = (bold ? '700 ' : '600 ') + size + 'px system-ui, sans-serif'; // i18n-ok: Schriftangabe
  const tw = g.measureText(txt).width;
  if (tw > room[0] * s * 0.92) { size *= room[0] * s * 0.92 / tw; g.font = (bold ? '700 ' : '600 ') + size + 'px system-ui, sans-serif'; } // i18n-ok: Schriftangabe
  g.save(); g.translate(cx, cy); if (vertical) g.rotate(-Math.PI / 2);
  g.fillStyle = C.text; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 0, 0); g.restore();
}

function roundRect(g, x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }

/** Stühle um einen Tisch (Mittelpunkte in Metern, relativ zur Tischmitte). */
export function chairsOf(it) {
  const n = Math.max(0, Math.min(24, it.seats | 0)), out = [], gap = 0.32;
  if (!n) return out;
  if (it.round) {
    const rx = it.w / 2 + gap, ry = it.h / 2 + gap;
    for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / n; out.push([Math.cos(a) * rx, Math.sin(a) * ry]); }
    return out;
  }
  const long = it.w >= it.h, L = long ? it.w : it.h, S = long ? it.h : it.w;
  const ends = n % 2 ? 1 : n >= 6 && L >= 1.4 ? 2 : 0, side = n - ends, a = Math.ceil(side / 2), b = side - a;
  const along = (k, i) => -L / 2 + (i + 0.5) * L / k;
  for (let i = 0; i < a; i++) out.push([along(a, i), -S / 2 - gap]);
  for (let i = 0; i < b; i++) out.push([along(b, i), S / 2 + gap]);
  if (ends >= 1) out.push([L / 2 + gap, 0]);
  if (ends >= 2) out.push([-L / 2 - gap, 0]);
  return long ? out : out.map(([x, y]) => [y, x]);
}

/** Skizze zeichnen. opts: {scale, sel (Teil), names: Map spotId → Name} */
export function drawSketch(g, sk, opts = {}) {
  const s = opts.scale, r = sk.room, m = MARGIN * s;
  g.save();
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, (r.w + 2 * MARGIN) * s, (r.h + 2 * MARGIN) * s);
  g.translate(m, m);
  // Boden und Wände
  roomPath(g, r, s); g.fillStyle = C.floor; g.fill();
  g.lineWidth = Math.max(3, 0.16 * s); g.strokeStyle = C.wall; g.lineJoin = 'round'; g.stroke();
  const order = { window: 0, door: 1, box: 2, table: 3, text: 4 };
  const items = (sk.items || []).slice().sort((a, b) => order[a.t] - order[b.t]);
  for (const it of items) {
    const cx = it.x * s, cy = it.y * s, w = it.w * s, h = it.h * s, x = cx - w / 2, y = cy - h / 2;
    if (it.t === 'window') {
      g.fillStyle = C.window; g.strokeStyle = C.windowLine; g.lineWidth = Math.max(1.5, 0.03 * s);
      g.fillRect(x, y, w, h); g.strokeRect(x, y, w, h);
      g.beginPath(); if (w >= h) { g.moveTo(x, cy); g.lineTo(x + w, cy); } else { g.moveTo(cx, y); g.lineTo(cx, y + h); } g.stroke();
    } else if (it.t === 'door') {
      // Öffnung in der Wand und Türblatt mit Aufschlag (flip: zur anderen Seite)
      g.fillStyle = C.floor; g.fillRect(x, y, w, h);
      const horiz = w >= h, len = horiz ? w : h, dir = it.flip ? -1 : 1;
      g.strokeStyle = C.door; g.lineWidth = Math.max(1.5, 0.04 * s); g.beginPath();
      if (horiz) { const hx = x, hy = cy; g.moveTo(hx, hy); g.lineTo(hx, hy + dir * len); g.moveTo(hx, hy + dir * len); g.arc(hx, hy, len, dir > 0 ? Math.PI / 2 : -Math.PI / 2, 0, dir > 0); }
      else { const hx = cx, hy = y; g.moveTo(hx, hy); g.lineTo(hx + dir * len, hy); g.moveTo(hx + dir * len, hy); g.arc(hx, hy, len, dir > 0 ? 0 : Math.PI, Math.PI / 2, dir > 0 ? false : true); }
      g.stroke();
    } else if (it.t === 'box') {
      g.fillStyle = C.box; g.strokeStyle = C.boxLine; g.lineWidth = Math.max(1.5, 0.03 * s);
      roundRect(g, x, y, w, h, Math.min(w, h) * 0.08); g.fill(); g.stroke();
      label(g, it.label, cx, cy, it.w, it.h, s, it.vertical, 0.36, false);
    } else if (it.t === 'table') {
      g.fillStyle = C.chair; g.strokeStyle = C.chairLine; g.lineWidth = Math.max(1, 0.02 * s);
      const cs = 0.42 * s;
      for (const [dx, dy] of chairsOf(it)) { roundRect(g, cx + dx * s - cs / 2, cy + dy * s - cs / 2, cs, cs, cs * 0.25); g.fill(); g.stroke(); }
      g.fillStyle = C.table; g.strokeStyle = C.tableLine; g.lineWidth = Math.max(1.5, 0.035 * s);
      if (it.round) { g.beginPath(); g.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2); } else roundRect(g, x, y, w, h, Math.min(w, h) * 0.08);
      g.fill(); g.stroke();
      // Name nur im Editor bzw. bei Tischen ohne Pinnwand-Tisch: auf der Pinnwand steht der Punkt mit dem Namen genau hier
      const name = (opts.names && opts.names.get(it.spot)) || it.label || '';
      if (!opts.forBoard || !it.spot) label(g, name, cx, cy, it.w, it.h, s, it.h > it.w * 1.6, 0.4);
    } else if (it.t === 'text') {
      label(g, it.label, cx, cy, it.w, it.h, s, it.vertical, it.vertical ? it.w : it.h, true);
    }
    if (opts.sel === it) {
      g.save(); g.setLineDash([6, 4]); g.strokeStyle = C.sel; g.lineWidth = 2;
      const pad = it.t === 'table' && it.seats ? 0.62 * s : 0.08 * s; g.strokeRect(x - pad, y - pad, w + 2 * pad, h + 2 * pad); g.restore();
    }
  }
  g.restore();
}

/** Platzzahl aus Name oder Zusatz eines Tisches („bis 8 Personen“, „Großer Tisch“). */
export function seatsGuess(spot) {
  const m = String(spot.hint || '').match(/(\d{1,2})\s*(Personen|Pers\.?|Plätze|Leute|Spieler)/i);
  if (m) return Math.min(24, Math.max(1, Number(m[1])));
  return /gro(ß|ss)/i.test(spot.name) ? 8 : 4;
}

/** Skizze vorschlagen: rechteckiger Raum, Tische im Raster, Tür unten links, Fenster oben. */
export function suggestSketch(spots) {
  const n = Math.max(1, spots.length), cols = Math.max(1, Math.ceil(Math.sqrt(n * 1.4))), rows = Math.ceil(n / cols);
  const CW = 3.4, CH = 2.8, w = Math.round((cols * CW + 0.8) * 10) / 10, h = Math.round((rows * CH + 1.2) * 10) / 10;
  const items = spots.map((sp, i) => {
    const seats = seatsGuess(sp), big = seats > 6, c = i % cols, row = Math.floor(i / cols);
    return { t: 'table', spot: sp.id, label: sp.name, round: false, seats, w: big ? 2.4 : 1.6, h: big ? 1.0 : 0.9,
      x: Math.round((0.4 + c * CW + CW / 2) * 10) / 10, y: Math.round((0.4 + row * CH + CH / 2) * 10) / 10 };
  });
  items.push({ t: 'door', x: 1.2, y: h, w: 1.0, h: 0.2, flip: true });
  items.push({ t: 'window', x: Math.round(w / 2 * 10) / 10, y: 0, w: Math.min(3, w / 2), h: 0.2 });
  return { v: 1, room: { shape: 'rect', w, h, corner: 'ne', cutW: 0, cutH: 0 }, items };
}

/** Skizze als Bild (WebP, sonst JPEG) für die Pinnwand. */
export async function sketchBlob(sk, names) {
  const { w, h, scale } = sketchSize(sk, 1600), c = document.createElement('canvas'); c.width = w; c.height = h;
  drawSketch(c.getContext('2d'), sk, { scale, names, forBoard: true });
  const blob = (type, q) => new Promise(r => c.toBlob(r, type, q));
  let b = await blob('image/webp', 0.86);
  if (!b || b.type !== 'image/webp') b = await blob('image/jpeg', 0.88); // Safari: kein WebP
  if (!b) throw new Error(T('Das Bild der Skizze ließ sich nicht erzeugen.'));
  return { blob: b, w, h };
}
