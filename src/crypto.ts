const enc = new TextEncoder();

export const toB64u = (bytes: ArrayBuffer | Uint8Array): string => {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const fromB64u = (s: string): Uint8Array => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
};

export const randomToken = (bytes = 32): string => toB64u(crypto.getRandomValues(new Uint8Array(bytes)));

export async function sha256Hex(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Vergleich ohne Zeitunterschied (beide Seiten erst hashen → gleiche Länge). */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([sha256Hex(a), sha256Hex(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

/** PBKDF2-SHA256. Runden je Hash gespeichert, damit sie sich später ändern lassen. */
export const PBKDF2_ITERATIONS = 20_000; // Free-Plan: 10 ms CPU je Aufruf; ältere Hashes (100.000) werden beim Anmelden umgestellt
export async function hashPassword(password: string, salt?: string, iterations = PBKDF2_ITERATIONS) {
  const s = salt ? fromB64u(salt) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: s, iterations }, key, 256);
  return { hash: toB64u(bits), salt: toB64u(s), iterations };
}
export async function verifyPassword(password: string, stored: { hash: string; salt: string; iterations: number }) {
  const { hash } = await hashPassword(password, stored.salt, stored.iterations);
  return safeEqual(hash, stored.hash);
}
