/**
 * Digitale Signatur der Rechnungs-PDFs (Manipulationsschutz auf dem Transportweg).
 * Jede Instanz hat einen eigenen ECDSA-Schlüssel (P-256) mit selbst ausgestelltem Zertifikat. Der private Schlüssel liegt nur
 * verschlüsselt in der Datenbank (Schlüssel aus dem Einrichtungscode, wie die Mail-Zugangsdaten). Wird eine signierte Rechnung
 * danach verändert – etwa die Kontoverbindung –, zeigt jedes PDF-Programm die Signatur als ungültig.
 * Grenze: Das Zertifikat ist selbst ausgestellt; Programme melden den Aussteller deshalb als „unbekannt“. Wer sicher sein will,
 * vergleicht den Fingerabdruck des Zertifikats mit dem, den der Aussteller auf seiner Webseite nennt. Ein Angreifer kann die
 * Signatur auch ganz entfernen – deshalb gibt es zusätzlich die Prüfseite mit Kontrollcode (echtheit.ts).
 */
import type { Env } from '../../env';
import { openSecret, sealSecret } from '../../mailsend';
import { fromB64u, toB64u } from '../../crypto';

/* ---------- DER ---------- */
const cat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const lenBytes = (n: number) => n < 128 ? Uint8Array.of(n) : n < 256 ? Uint8Array.of(0x81, n) : Uint8Array.of(0x82, n >> 8, n & 255);
const tlv = (tag: number, ...c: Uint8Array[]) => { const body = cat(...c); return cat(Uint8Array.of(tag), lenBytes(body.length), body); };
const seq = (...c: Uint8Array[]) => tlv(0x30, ...c);
const set = (...c: Uint8Array[]) => tlv(0x31, ...c);
const oid = (s: string) => {
  const p = s.split('.').map(Number), out = [p[0] * 40 + p[1]];
  for (const n of p.slice(2)) { const t = [n & 127]; let v = n >> 7; while (v) { t.unshift((v & 127) | 128); v >>= 7; } out.push(...t); }
  return tlv(0x06, Uint8Array.from(out));
};
const int = (b: Uint8Array) => { let i = 0; while (i < b.length - 1 && b[i] === 0) i++; let v = b.subarray(i); if (v[0] & 128) v = cat(Uint8Array.of(0), v); return tlv(0x02, v); };
const intN = (n: number) => int(Uint8Array.of(n));
const octets = (b: Uint8Array) => tlv(0x04, b);
const utf8 = (s: string) => tlv(0x0c, new TextEncoder().encode(s));
const bits = (b: Uint8Array, unused = 0) => tlv(0x03, Uint8Array.of(unused), b);
const nul = () => Uint8Array.of(0x05, 0);
const bool = (v: boolean) => tlv(0x01, Uint8Array.of(v ? 0xff : 0));
const utc = (d: Date) => tlv(0x17, new TextEncoder().encode(d.toISOString().replace(/[-:T]/g, '').slice(2, 14) + 'Z'));
const genTime = (d: Date) => tlv(0x18, new TextEncoder().encode(d.toISOString().replace(/[-:T]/g, '').slice(0, 14) + 'Z'));
const timeOf = (d: Date) => d.getUTCFullYear() < 2050 ? utc(d) : genTime(d);
const OID = { ecdsaSha256: '1.2.840.10045.4.3.2', sha256: '2.16.840.1.101.3.4.2.1', data: '1.2.840.113549.1.7.1', signedData: '1.2.840.113549.1.7.2',
  contentType: '1.2.840.113549.1.9.3', messageDigest: '1.2.840.113549.1.9.4', signingTime: '1.2.840.113549.1.9.5', cn: '2.5.4.3', o: '2.5.4.10',
  basic: '2.5.29.19', keyUsage: '2.5.29.15', ski: '2.5.29.14' };
const algEcdsa = () => seq(oid(OID.ecdsaSha256));
const algSha = () => seq(oid(OID.sha256), nul());
/** ECDSA-Signatur aus WebCrypto (r‖s) → DER. */
const ecdsaDer = (raw: Uint8Array) => seq(int(raw.subarray(0, raw.length / 2)), int(raw.subarray(raw.length / 2)));
const sha256 = async (d: Uint8Array) => new Uint8Array(await crypto.subtle.digest('SHA-256', d));
const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, '0')).join('');

/* ---------- Schlüssel und Zertifikat ---------- */
export interface SigningKey { key: CryptoKey; cert: Uint8Array; issuerDer: Uint8Array; serial: Uint8Array; fingerprint: string; created: number }
const SET_KEY = 'rechnung_signatur', PURPOSE = 'rechnung-signatur';
const name = (cn: string, org: string) => seq(set(seq(oid(OID.cn), utf8(cn))), set(seq(oid(OID.o), utf8(org))));

async function makeKey(orgName: string) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey) as ArrayBuffer);
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey) as ArrayBuffer);
  const serial = crypto.getRandomValues(new Uint8Array(12)); serial[0] &= 0x7f; serial[0] |= 0x01;
  const now = Date.now(), from = new Date(now - 864e5), to = new Date(now + 3650 * 864e5);
  const subject = name('Rechnungssignatur', (orgName || 'Con-Verwaltung').slice(0, 60));
  const ski = await sha256(spki);
  const exts = tlv(0xa3, seq(
    seq(oid(OID.basic), bool(true), octets(seq())),
    seq(oid(OID.keyUsage), bool(true), octets(bits(Uint8Array.of(0xc0), 6))),
    seq(oid(OID.ski), octets(octets(ski.subarray(0, 20)))),
  ));
  const tbs = seq(tlv(0xa0, intN(2)), int(serial), algEcdsa(), subject, seq(timeOf(from), timeOf(to)), subject, spki, exts);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, tbs));
  const cert = seq(tbs, algEcdsa(), bits(ecdsaDer(sig)));
  return { pkcs8, cert };
}
async function toKey(pkcs8: Uint8Array, cert: Uint8Array, created: number): Promise<SigningKey> {
  const key = await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  return { key, cert, ...parseCert(cert), fingerprint: hex(await sha256(cert)), created };
}
/** Neuer Schlüssel ohne zu speichern (Tests). */
export async function freshKey(orgName: string): Promise<SigningKey> { const m = await makeKey(orgName); return toKey(m.pkcs8, m.cert, Date.now()); }
async function load(env: Env, row: { value: string }): Promise<SigningKey | null> {
  try {
    const v = JSON.parse(row.value) as { enc: string; cert: string; created: number };
    return await toKey(fromB64u(await openSecret(env.SETUP_CODE, v.enc, PURPOSE)), fromB64u(v.cert), v.created);
  } catch { return null; }
}
/** Aussteller-Name und Seriennummer aus dem Zertifikat (für „IssuerAndSerialNumber“ der Signatur). */
function parseCert(c: Uint8Array) {
  const rd = (b: Uint8Array, i: number) => { const tag = b[i]; let l = b[i + 1], h = 2; if (l & 128) { const n = l & 127; l = 0; for (let k = 0; k < n; k++) l = l * 256 + b[i + 2 + k]; h = 2 + n; } return { tag, h, l, end: i + h + l }; };
  const outer = rd(c, 0), tbs = rd(c, outer.h);
  let i = outer.h + tbs.h; const first = rd(c, i); // [0] version
  i = first.end; const ser = rd(c, i), serial = c.subarray(i + ser.h, ser.end);
  i = ser.end; const alg = rd(c, i); i = alg.end; const iss = rd(c, i);
  return { serial, issuerDer: c.subarray(i, iss.end) };
}
/** Schlüssel der Instanz (wird beim ersten Mal erzeugt). Ohne lesbaren Einrichtungscode: null (dann bleibt die Rechnung unsigniert). */
export async function signingKey(env: Env, orgName: string): Promise<SigningKey | null> {
  if (!env.SETUP_CODE || env.SETUP_CODE.length < 12) return null;
  const get = () => env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(SET_KEY).first<{ value: string }>();
  let row = await get();
  if (row) { const k = await load(env, row); if (k) return k; } // sonst: nicht lesbar (Einrichtungscode geändert) → neuer Schlüssel; alte PDFs bleiben gültig
  const made = await makeKey(orgName);
  const value = JSON.stringify({ enc: await sealSecret(env.SETUP_CODE, toB64u(made.pkcs8), PURPOSE), cert: toB64u(made.cert), created: Date.now() });
  if (row) await env.DB.prepare('UPDATE settings SET value = ? WHERE key = ?').bind(value, SET_KEY).run();
  else await env.DB.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').bind(SET_KEY, value).run(); // zwei gleichzeitige: einer gewinnt
  row = await get();
  return row ? load(env, row) : null;
}
/** Fingerabdruck (SHA-256) des Zertifikats, in Vierergruppen – den veröffentlicht der Aussteller (Webseite, Brief). */
export async function certFingerprint(env: Env, orgName: string): Promise<string> {
  const k = await signingKey(env, orgName);
  return k ? (k.fingerprint.toUpperCase().match(/.{1,4}/g) || []).join(' ') : '';
}

/* ---------- CMS (PKCS#7, abgetrennt) ---------- */
export async function cmsSign(k: SigningKey, data: Uint8Array, time: Date): Promise<Uint8Array> {
  const attrs = [
    seq(oid(OID.contentType), set(oid(OID.data))),
    seq(oid(OID.messageDigest), set(octets(await sha256(data)))),
    seq(oid(OID.signingTime), set(utc(time))),
  ];
  const signedAttrs = cat(...attrs); // in DER-Reihenfolge (nach Kennung sortiert, siehe OIDs …09.03 < …09.04 < …09.05)
  const toSign = tlv(0x31, signedAttrs); // signiert wird die SET-Kodierung
  const sig = ecdsaDer(new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.key, toSign)));
  const signerInfo = seq(intN(1), seq(k.issuerDer, int(k.serial)), algSha(), tlv(0xa0, signedAttrs), algEcdsa(), octets(sig));
  const signedData = seq(intN(1), set(algSha()), seq(oid(OID.data)), tlv(0xa0, k.cert), set(signerInfo));
  return seq(oid(OID.signedData), tlv(0xa0, signedData));
}
