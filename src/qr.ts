/**
 * Kleiner QR-Code-Erzeuger (ISO/IEC 18004), z. B. für Links, die Zwei-Faktor-Anmeldung und Überweisungen:
 * Byte-Modus, Fehlerkorrektur M, Versionen 1–25 (bis 997 Bytes, so viel braucht der Schweizer Code). Ergebnis als SVG.
 * Eigene Umsetzung, damit die App ohne Fremdbibliothek auskommt; geprüft mit zbarimg (test/qr-check.mjs).
 */

// Je Version: Fehlerkorrektur-Bytes je Block, Blöcke [Anzahl, Datenbytes]
const EC_M: [number, [number, number][]][] = [
  [10, [[1, 16]]], [16, [[1, 28]]], [26, [[1, 44]]], [18, [[2, 32]]], [24, [[2, 43]]],
  [16, [[4, 27]]], [18, [[4, 31]]], [22, [[2, 38], [2, 39]]], [22, [[3, 36], [2, 37]]], [26, [[4, 43], [1, 44]]],
  [30, [[1, 50], [4, 51]]], [22, [[6, 36], [2, 37]]], [22, [[8, 37], [1, 38]]], [24, [[4, 40], [5, 41]]], [24, [[5, 41], [5, 42]]],
  [28, [[7, 45], [3, 46]]], [28, [[10, 46], [1, 47]]], [26, [[9, 43], [4, 44]]], [26, [[3, 44], [11, 45]]], [26, [[3, 41], [13, 42]]],
  [26, [[17, 42]]], [28, [[17, 46]]], [28, [[4, 47], [14, 48]]], [28, [[6, 45], [14, 46]]], [28, [[8, 47], [13, 48]]],
];
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78], [6, 30, 56, 82], [6, 30, 58, 86],
  [6, 34, 62, 90], [6, 28, 50, 72, 94], [6, 26, 50, 74, 98], [6, 30, 54, 78, 102], [6, 28, 54, 80, 106], [6, 32, 58, 84, 110]];

/* Galois-Feld GF(256) mit Polynom 0x11D */
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
{ let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; }
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function rsRemainder(data: number[], degree: number): number[] {
  // Generatorpolynom (x - α^0)(x - α^1)…; Koeffizienten ohne die führende 1
  let gen = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j++) { next[j] ^= gen[j]; next[j + 1] ^= mul(gen[j], EXP[i]); }
    gen = next;
  }
  const rem = new Array(degree).fill(0);
  for (const b of data) {
    const f = b ^ rem.shift()!; rem.push(0);
    for (let j = 0; j < degree; j++) rem[j] ^= mul(gen[j + 1], f);
  }
  return rem;
}

function codewords(bytes: Uint8Array, version: number): number[] {
  const [ecLen, groups] = EC_M[version - 1];
  const dataLen = groups.reduce((a, [n, d]) => a + n * d, 0);
  const bits: number[] = [];
  const put = (v: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
  put(4, 4); put(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, dataLen * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let p = 0; data.length < dataLen; p++) data.push(p % 2 ? 0x11 : 0xec);
  // In Blöcke teilen, je Block Fehlerkorrektur, dann verschränken
  const blocks: number[][] = [], ecs: number[][] = [];
  let k = 0;
  for (const [n, d] of groups) for (let i = 0; i < n; i++) { const b = data.slice(k, k + d); k += d; blocks.push(b); ecs.push(rsRemainder(b, ecLen)); }
  const out: number[] = [];
  const maxD = Math.max(...blocks.map(b => b.length));
  for (let i = 0; i < maxD; i++) for (const b of blocks) if (i < b.length) out.push(b[i]);
  for (let i = 0; i < ecLen; i++) for (const e of ecs) out.push(e[i]);
  return out;
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
];

/** Matrix (true = dunkel) für einen Text. Wirft, wenn der Text zu lang ist. */
/** mask: feste Maske statt der Suche nach der günstigsten – genauso lesbar, braucht aber nur ein Zehntel der Rechenzeit (für Mails). */
export function qrMatrix(text: string, mask?: number): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  let version = 1;
  for (; version <= 25; version++) {
    const dataLen = EC_M[version - 1][1].reduce((a, [n, d]) => a + n * d, 0);
    if (4 + (version < 10 ? 8 : 16) + bytes.length * 8 <= dataLen * 8) break;
  }
  if (version > 25) throw new Error('Text zu lang für den QR-Code.');
  const size = version * 4 + 17;
  const m = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const fn = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const set = (x: number, y: number, dark: boolean) => { m[y][x] = dark; fn[y][x] = true; };

  // Suchmuster mit Trennrand, Taktlinien, Ausrichtungsmuster, dunkles Modul
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
    }
  }
  for (let i = 8; i < size - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const al = ALIGN[version - 1];
  for (const ax of al) for (const ay of al) {
    if ((ax === 6 && ay === 6) || (ax === 6 && ay === al[al.length - 1]) || (ax === al[al.length - 1] && ay === 6)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  // Formatbereiche vormerken (werden nach der Maskenwahl beschrieben)
  const format = (mask: number) => {
    const data = (0 << 3) | mask; // Fehlerkorrektur M = 00
    let rem = data; for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412, bit = (i: number) => ((bits >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  format(0);
  if (version >= 7) {
    let rem = version; for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (version << 12) | rem;
    for (let i = 0; i < 18; i++) { const b = ((bits >>> i) & 1) === 1, a = size - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, b); set(c, a, b); }
  }
  // Daten im Zickzack von unten rechts
  const cw = codewords(bytes, version);
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < size; v++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - v : v;
      if (fn[y][x]) continue;
      m[y][x] = i < cw.length * 8 ? ((cw[i >>> 3] >>> (7 - (i & 7))) & 1) === 1 : false;
      i++;
    }
  }
  // Maske mit der kleinsten Strafpunktzahl wählen
  const apply = (k: number) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && MASKS[k](x, y)) m[y][x] = !m[y][x]; };
  let best = 0, bestScore = Infinity;
  if (mask !== undefined) { apply(mask); format(mask); return m; }
  for (let k = 0; k < 8; k++) {
    apply(k); format(k);
    const s = penalty(m);
    if (s < bestScore) { bestScore = s; best = k; }
    apply(k);
  }
  apply(best); format(best);
  return m;
}

function penalty(m: boolean[][]): number {
  const n = m.length; let score = 0, dark = 0;
  const line = (get: (i: number) => boolean) => {
    let run = 1, s = 0;
    for (let i = 1; i <= n; i++) {
      if (i < n && get(i) === get(i - 1)) run++;
      else { if (run >= 5) s += run - 2; run = 1; }
    }
    // Muster 1:1:3:1:1 mit 4 hellen Modulen davor oder danach
    for (let i = 0; i + 10 < n; i++) {
      const p = [1, 0, 1, 1, 1, 0, 1].every((b, k) => get(i + 4 + k) === !!b) || [1, 0, 1, 1, 1, 0, 1].every((b, k) => get(i + k) === !!b);
      if (!p) continue;
      if ([0, 1, 2, 3].every(k => !get(i + k)) && [1, 0, 1, 1, 1, 0, 1].every((b, k) => get(i + 4 + k) === !!b)) s += 40;
      else if ([7, 8, 9, 10].every(k => !get(i + k)) && [1, 0, 1, 1, 1, 0, 1].every((b, k) => get(i + k) === !!b)) s += 40;
    }
    return s;
  };
  for (let y = 0; y < n; y++) score += line(i => m[y][i]);
  for (let x = 0; x < n; x++) score += line(i => m[i][x]);
  for (let y = 0; y + 1 < n; y++) for (let x = 0; x + 1 < n; x++) {
    const c = m[y][x]; if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) score += 3;
  }
  for (const r of m) for (const c of r) if (c) dark++;
  score += Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
  return score;
}

/**
 * Schweizer Kreuz in der Mitte des Codes (Swiss QR Code, SIX-Vorgabe: 7 × 7 mm bei 46 × 46 mm Kantenlänge, mit weißem Rand).
 * Rechtecke [x, y, Breite, Höhe, dunkel] in Kästchen des Codes ohne Ruhezone; die Fehlerkorrektur gleicht die Fläche aus.
 */
export function swissCross(size: number): [number, number, number, number, boolean][] {
  const mm = size / 46, c = size / 2, box = (w: number, h: number, dark: boolean): [number, number, number, number, boolean] => [c - w * mm / 2, c - h * mm / 2, w * mm, h * mm, dark];
  return [box(7, 7, false), box(6.5, 6.5, true), box(3.9, 1.17, false), box(1.17, 3.9, false)];
}

/** QR-Code als SVG (schwarz auf weiß, mit Ruhezone), skaliert über CSS. */
export function qrSvg(text: string, label = 'QR-Code', mask?: number, swiss = false): string {
  const m = qrMatrix(text, mask), q = 4, n = m.length + 2 * q;
  let d = '';
  m.forEach((row, y) => row.forEach((on, x) => { if (on) d += 'M' + (x + q) + ' ' + (y + q) + 'h1v1h-1z'; }));
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + n + ' ' + n + '" shape-rendering="crispEdges" role="img" aria-label="' + label.replace(/[<>&"]/g, '') + '">' +
    '<rect width="' + n + '" height="' + n + '" fill="#fff"/><path fill="#000" d="' + d + '"/>' + (swiss ? swissCross(m.length).map(([x, y, w, h, dark]) => `<rect x="${x + q}" y="${y + q}" width="${w}" height="${h}" fill="${dark ? '#000' : '#fff'}"/>`).join('') : '') + '</svg>';
}
