// Rechnen für Zuschnitt und Drehung, ohne DOM: Papier auf dem Foto finden und Rahmen umrechnen.
// Rahmen { x, y, w, h } zählen in Bildpunkten ab der Bildmitte, und zwar im gedrehten Bild. Winkel in Grad, im Uhrzeigersinn.
export const MIN_SIDE = 50;
const rad = d => d * Math.PI / 180;

export function rotatePoint(x, y, deg) {
  const c = Math.cos(rad(deg)), s = Math.sin(rad(deg));
  return [x * c - y * s, x * s + y * c];
}
/** Größe des Feldes, das das gedrehte Bild ganz umschließt. */
export function rotatedSize(W, H, deg) {
  const c = Math.abs(Math.cos(rad(deg))), s = Math.abs(Math.sin(rad(deg)));
  return { w: W * c + H * s, h: W * s + H * c };
}
/** Vierteldrehung (dir 1 = nach rechts, -1 = nach links): Der Rahmen bleibt auf demselben Bildinhalt. */
export const turnRect = (r, dir) => (dir > 0 ? { x: -(r.y + r.h), y: r.x, w: r.h, h: r.w } : { x: r.y, y: -(r.x + r.w), w: r.h, h: r.w });
/** Feines Drehen: Die Mitte des Rahmens wandert mit dem Bild, die Größe bleibt. */
export function tiltRect(r, delta) {
  const [x, y] = rotatePoint(r.x + r.w / 2, r.y + r.h / 2, delta);
  return { x: x - r.w / 2, y: y - r.h / 2, w: r.w, h: r.h };
}
const limit = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** Rahmen ins Feld holen und nicht kleiner als min werden lassen; ohne Rahmen gilt das ganze Feld. */
export function clampRect(r, box, min = MIN_SIDE) {
  if (!r) return { x: -box.w / 2, y: -box.h / 2, w: box.w, h: box.h };
  const w = limit(r.w, Math.min(min, box.w), box.w), h = limit(r.h, Math.min(min, box.h), box.h);
  return { x: limit(r.x, -box.w / 2, box.w / 2 - w), y: limit(r.y, -box.h / 2, box.h / 2 - h), w, h };
}
/** Griff ziehen: hx/hy -1, 0, 1 (linke/keine/rechte bzw. obere/keine/untere Kante); beide 0 = ganzen Rahmen verschieben. */
export function dragRect(rect, hx, hy, dx, dy, box, min = MIN_SIDE) {
  const r = clampRect(rect, box, min);
  if (!hx && !hy) return clampRect({ x: r.x + dx, y: r.y + dy, w: r.w, h: r.h }, box, min);
  const side = (a, len, h, d, size) => {
    let lo = a, hi = a + len; const m = Math.min(min, len, size);
    if (h < 0) lo = limit(lo + d, -size / 2, hi - m);
    if (h > 0) hi = limit(hi + d, lo + m, size / 2);
    return [lo, hi - lo];
  };
  const [x, w] = side(r.x, r.w, hx, dx, box.w), [y, h] = side(r.y, r.h, hy, dy, box.h);
  return { x, y, w, h };
}
/** Nichts gedreht und nichts abgeschnitten? */
export function isWhole(state, W, H) {
  if (state.turn || state.tilt) return false;
  const r = state.rect;
  return !r || (r.w >= W - 1 && r.h >= H - 1);
}

/* ---------- Erkennung: helles Papier auf dunklerem Grund ---------- */
const MIN_AREA = .05, MAX_AREA = .92, MIN_FILL = .85, MIN_CONTRAST = 35, MIN_PAPER = 90, PAD = .015, STEP = .35, WARM = 1.08;

/** Schwächster Farbkanal: Papier bleibt hell, Haut, Holz und farbige Dinge werden dunkel. */
function paleOf(data, n) {
  const g = new Uint8Array(n);
  for (let i = 0; i < n; i++) g[i] = Math.min(data[4 * i], data[4 * i + 1], data[4 * i + 2]);
  return g;
}
/** Kleines Fenster über das Bild legen: pick wählt aus Summe und Anzahl der gültigen Nachbarn den neuen Wert (erst zeilen-, dann spaltenweise). */
function filter(src, W, H, radius, pick) {
  let a = src;
  for (const [step, len, lines, skip] of [[1, W, H, W], [W, H, W, 1]]) {
    const out = new Uint8Array(a.length);
    for (let l = 0; l < lines; l++) {
      const o = l * skip; let sum = 0, n = 0; // laufende Summe: vorn kommt ein Punkt dazu, hinten fällt einer weg
      for (let k = 0; k < Math.min(radius, len); k++) { sum += a[o + k * step]; n++; }
      for (let i = 0; i < len; i++) {
        if (i + radius < len) { sum += a[o + (i + radius) * step]; n++; }
        if (i > radius) { sum -= a[o + (i - radius - 1) * step]; n--; }
        out[o + i * step] = pick(sum, n);
      }
    }
    a = out;
  }
  return a;
}
const mean = (s, n) => s / n, grow = s => (s ? 1 : 0), shrink = (s, n) => (s === n ? 1 : 0);

/** Schwelle nach Otsu: trennt hell und dunkel so, dass beide Gruppen möglichst verschieden sind. */
function otsu(g) {
  const hist = new Array(256).fill(0); let all = 0;
  for (const v of g) { hist[v]++; all += v; }
  let n = 0, sum = 0, best = -1, t = 127;
  for (let i = 0; i < 255; i++) {
    n += hist[i]; sum += i * hist[i];
    if (!n || n === g.length) continue;
    const d = sum / n - (all - sum) / (g.length - n), score = n * (g.length - n) * d * d;
    if (score > best) { best = score; t = i; }
  }
  return t;
}
/** Alle mit start zusammenhängenden Punkte, für die ok gilt, in seen markieren und zurückgeben. */
function flood(start, W, H, ok, seen) {
  const list = [start]; seen[start] = 1;
  for (let at = 0; at < list.length; at++) {
    const i = list[at], x = i % W;
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < W * H && !seen[j] && ok(j)) { seen[j] = 1; list.push(j); }
  }
  return list;
}
/** Größte helle Fläche samt eingeschlossener Löcher (dunkle Schrift) als Maske. */
function largest(mask, W, H) {
  const seen = new Uint8Array(W * H); let best = [];
  for (let i = 0; i < W * H; i++) if (mask[i] && !seen[i]) { const l = flood(i, W, H, j => mask[j], seen); if (l.length > best.length) best = l; }
  const part = new Uint8Array(W * H), outside = new Uint8Array(W * H);
  for (const i of best) part[i] = 1;
  for (let i = 0; i < W * H; i++) {
    const x = i % W, y = (i - x) / W;
    if ((x === 0 || y === 0 || x === W - 1 || y === H - 1) && !part[i] && !outside[i]) flood(i, W, H, j => !part[j], outside);
  }
  return outside.map(v => (v ? 0 : 1));
}
/** Konvexe Hülle (Andrew) der Ecken aller Randpunkte. */
function hull(part, W, H) {
  const pts = [];
  for (let y = 0; y < H; y++) {
    let a = -1, b = -1;
    for (let x = 0; x < W; x++) if (part[y * W + x]) { if (a < 0) a = x; b = x; }
    if (a >= 0) pts.push([a, y], [a, y + 1], [b + 1, y], [b + 1, y + 1]);
  }
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = list => { const h = []; for (const p of list) { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  return [...half(pts), ...half(pts.slice().reverse())];
}

/**
 * Bilddaten (RGBA, längste Seite etwa 320 px) → { tilt, rect } oder null, wenn kein Blatt sicher zu erkennen ist.
 * tilt: um so viel muss das Bild gedreht werden, damit das Blatt gerade steht; rect: Rahmen im gedrehten Bild.
 */
export function detectPaper({ data, width: W, height: H }) {
  if (W < 16 || H < 16) return null;
  const gray = filter(paleOf(data, W * H), W, H, 1, mean), t = otsu(gray), at = v => paperAt(gray, data, W, H, v);
  // Liegt ein Schatten auf dem Bon, trennt die erste Schwelle Licht von Schatten statt Papier von Tisch: dann noch einmal nur unter den dunkleren Punkten
  const found = [at(t), at(otsu(gray.filter(v => v <= t)))].filter(Boolean);
  // Vor unruhigem Hintergrund (Regal, heller Boden) hängt der Bon erst bei höheren Schwellen frei; es zählt nur, was zwei Schwellen nacheinander gleich sehen
  for (let v = t + 8, last = null; v < 235; v += 8) {
    const now = at(v);
    if (now && last && Math.abs(now.area - last.area) < .1 * last.area) found.push(last);
    last = now;
  }
  if (!found.length) return null;
  // Im Zweifel der größere Rahmen: lieber etwas Tisch als ein fehlendes Stück Bon
  const top = Math.max(...found.map(f => f.fill)), best = found.filter(f => f.fill > top - .06).reduce((m, f) => (f.area > m.area ? f : m));
  return { tilt: best.tilt, rect: best.rect };
}
/** Verhältnis Rot zu Blau über alle Punkte: bei Holz, Haut und Fliesen höher als bei weißem Papier, auch im Schatten. */
const warmth = (data, list) => { let r = 1, b = 1; for (const i of list) { r += data[4 * i]; b += data[4 * i + 2]; } return r / b; };
/** Geht das Papier hinter einer Kante weiter (im Schatten)? Dann ist es dort heller als der Tisch links und rechts daneben auf gleicher Höhe und so weiß wie der Bon. */
function goesOn(gray, data, W, H, { tilt, x0, x1, y0, y1 }, step, white) {
  const at = (u, v) => { const [x, y] = rotatePoint(u, v, -tilt), i = Math.floor(x + W / 2), j = Math.floor(y + H / 2); return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i; };
  const avg = l => (l.length > 5 ? l.reduce((s, i) => s + gray[i], 0) / l.length : -1), valid = l => l.filter(i => i >= 0);
  /** Streifen knapp hinter der Kante, linke und rechte Hälfte getrennt, jeweils gegen den Tisch gleich daneben: Schatten laufen oft schräg. */
  const beyond = (a0, a1, edge, dir, point) => [[a0, 1], [a1, -1]].some(([a, inward]) => {
    const paper = [], table = [], span = (a1 - a0) * .5;
    for (let d = 5; d <= 14; d++) {
      for (let k = 3; k <= span; k += 2) paper.push(at(...point(a + inward * k, edge + dir * d)));
      for (let k = 5; k <= 14; k += 2) table.push(at(...point(a - inward * k, edge + dir * d)));
    }
    const on = valid(paper), m = avg(on), n = avg(valid(table));
    return m >= 0 && n >= 0 && m > n * step + 4 && warmth(data, on) < white * WARM;
  });
  const across = (a, e) => [a, e], along = (a, e) => [e, a];
  return beyond(x0, x1, y0, -1, across) || beyond(x0, x1, y1, 1, across) || beyond(y0, y1, x0, -1, along) || beyond(y0, y1, x1, 1, along);
}
/** Größte Fläche über der Schwelle t, wenn sie wie ein Blatt aussieht. */
function paperAt(gray, data, W, H, t) {
  let mask = gray.map(v => (v > t ? 1 : 0));
  mask = filter(filter(mask, W, H, 2, grow), W, H, 2, shrink); // schließen: Trennlinien quer über den Bon überbrücken
  const part = largest(mask, W, H), area = part.reduce((s, v) => s + v, 0);
  if (area < MIN_AREA * W * H || area > MAX_AREA * W * H) return null;
  // Reicht die Fläche an drei Bildränder, ist es eher der beleuchtete Teil des Tisches als ein Blatt
  const edge = [0, 0, 0, 0];
  for (let x = 0; x < W; x++) { edge[0] |= part[x]; edge[1] |= part[(H - 1) * W + x]; }
  for (let y = 0; y < H; y++) { edge[2] |= part[y * W]; edge[3] |= part[y * W + W - 1]; }
  if (edge[0] + edge[1] + edge[2] + edge[3] > 2) return null;
  // Helligkeit auf dem Blatt gegen einen schmalen Streifen darum herum
  const near = filter(part, W, H, 5, grow);
  let inner = 0, ring = 0, ringN = 0;
  for (let i = 0; i < W * H; i++) if (part[i]) inner += gray[i]; else if (near[i]) { ring += gray[i]; ringN++; }
  if (!ringN || inner / area < MIN_PAPER || inner / area - ring / ringN < MIN_CONTRAST) return null;
  // kleinstes umschließendes Rechteck: alle Winkel durchprobieren
  const pts = hull(part, W, H).map(([x, y]) => [x - W / 2, y - H / 2]);
  let best = null;
  for (let step = -180; step <= 180; step++) {
    const tilt = step / 4; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [px, py] of pts) { const [x, y] = rotatePoint(px, py, tilt); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const size = (x1 - x0) * (y1 - y0);
    if (!best || size < best.size - 1e-6 || (size < best.size + 1e-6 && Math.abs(tilt) < Math.abs(best.tilt))) best = { size, tilt, x0, x1, y0, y1 };
  }
  const sheet = []; for (let i = 0; i < W * H; i++) if (part[i] && gray[i] > t) sheet.push(i);
  if (area / best.size < MIN_FILL || goesOn(gray, data, W, H, best, 1 + STEP * (inner / area / Math.max(1, ring / ringN) - 1), warmth(data, sheet))) return null;
  const { tilt, x0, x1, y0, y1 } = best, pad = Math.max(2, PAD * Math.min(x1 - x0, y1 - y0)); // Sicherheitsrand: lieber etwas Tisch als ein fehlendes Stück Bon
  const rect = clampRect({ x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad }, rotatedSize(W, H, tilt), 1);
  return { tilt, rect, area, fill: area / best.size };
}
