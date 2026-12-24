// SHA-256 als Hex-Text. Browser bieten crypto.subtle nur über HTTPS an; im Heimnetz (http://192.168.…) rechnet diese Datei selbst.
const K = [], H0 = [];
for (let n = 2, i = 0; i < 64; n++) { let prime = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; } if (!prime) continue;
  const frac = x => Math.floor((x - Math.floor(x)) * 2 ** 32) >>> 0; if (i < 8) H0.push(frac(Math.sqrt(n))); K.push(frac(Math.cbrt(n))); i++; }
const rot = (x, n) => (x >>> n) | (x << (32 - n));
/** Nur für Tests einzeln erreichbar; sonst sha256Hex benutzen. */
export function sha256Plain(bytes) {
  const len = bytes.length, data = new Uint8Array(((len + 72) >> 6) << 6), v = new DataView(data.buffer), h = H0.slice(), w = new Int32Array(64);
  data.set(bytes); data[len] = 0x80; v.setUint32(data.length - 8, Math.floor(len / 2 ** 29)); v.setUint32(data.length - 4, len * 8 >>> 0);
  for (let o = 0; o < data.length; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = v.getInt32(o + i * 4);
    for (let i = 16; i < 64; i++) { const a = w[i - 15], b = w[i - 2]; w[i] = w[i - 16] + (rot(a, 7) ^ rot(a, 18) ^ (a >>> 3)) + w[i - 7] + (rot(b, 17) ^ rot(b, 19) ^ (b >>> 10)) | 0; }
    let [a, b, c, d, e, f, g, x] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = x + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i] | 0, t2 = (rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c)) | 0;
      x = g; g = f; f = e; e = d + t1 | 0; d = c; c = b; b = a; a = t1 + t2 | 0;
    }
    [a, b, c, d, e, f, g, x].forEach((y, i) => { h[i] = h[i] + y | 0; });
  }
  return h.map(y => (y >>> 0).toString(16).padStart(8, '0')).join('');
}
export async function sha256Hex(data) {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  return globalThis.crypto?.subtle ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('') : sha256Plain(bytes);
}
