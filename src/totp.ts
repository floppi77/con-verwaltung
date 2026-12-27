/**
 * Zwei-Faktor-Anmeldung für den Admin: Einmal-Codes nach RFC 6238 (TOTP, HMAC-SHA1, 6 Ziffern, 30 Sekunden).
 * Funktioniert mit jeder Authenticator-App (Google Authenticator, Microsoft Authenticator, 2FAS, Aegis, 1Password …).
 */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const STEP_S = 30;

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0, value = 0, out = '';
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(s: string): Uint8Array {
  const clean = s.toUpperCase().replace(/[\s=-]/g, '');
  const out: number[] = [];
  let bits = 0, value = 0;
  for (const ch of clean) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new Error('Ungültiger Schlüssel.');
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
}

/** Neuer Schlüssel: 20 Zufallsbytes (160 Bit), Base32 ohne Auffüllzeichen. */
export const newSecret = () => base32Encode(crypto.getRandomValues(new Uint8Array(20)));
export const stepOf = (ms: number) => Math.floor(ms / 1000 / STEP_S);

/** Code für einen Zeitschritt (HOTP nach RFC 4226). digits = 6, für die RFC-Testwerte auch 8. */
export async function codeAt(secret: Uint8Array, step: number, digits = 6): Promise<string> {
  const msg = new Uint8Array(8);
  let x = step;
  for (let i = 7; i >= 0; i--) { msg[i] = x & 255; x = Math.floor(x / 256); }
  const key = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
  const o = h[19] & 15;
  const bin = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(bin % 10 ** digits).padStart(digits, '0');
}

/**
 * Prüft einen Code (±1 Zeitschritt für ungenaue Uhren). Liefert den passenden Zeitschritt oder null.
 * Schritte bis einschließlich `usedStep` gelten als verbraucht (kein zweites Mal denselben Code).
 */
export async function verifyCode(secretB32: string, code: unknown, nowMs: number, usedStep = 0): Promise<number | null> {
  const c = String(code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c) || !secretB32) return null;
  const secret = base32Decode(secretB32), now = stepOf(nowMs);
  for (const s of [now - 1, now, now + 1]) {
    if (s <= usedStep) continue;
    if (await codeAt(secret, s) === c) return s;
  }
  return null;
}

/** Adresse für die Authenticator-App. Standardwerte (SHA1, 6 Ziffern, 30 s) bleiben weg – kürzer, kleinerer QR-Code. */
export function otpauthUri(secretB32: string, issuer: string, account = 'Admin'): string {
  // Kurz halten, damit der QR-Code klein bleibt (höchstens 40 Zeichen nach dem Kodieren)
  const ch = [...(issuer.replace(/[:]/g, ' ').trim() || 'Con-Verwaltung')]; // nach Zeichen kürzen (Emoji/Umlaute bleiben ganz)
  while (encodeURIComponent(ch.join('')).length > 40) ch.pop();
  const iss = ch.join('').trim();
  return 'otpauth://totp/' + encodeURIComponent(iss) + ':' + encodeURIComponent(account) + '?secret=' + secretB32 + '&issuer=' + encodeURIComponent(iss);
}
/** Schlüssel zum Abtippen: Vierergruppen. */
export const groupSecret = (s: string) => s.replace(/(.{4})/g, '$1 ').trim();
