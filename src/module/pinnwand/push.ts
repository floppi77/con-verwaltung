import type { Env } from '../../env';
import { ApiError, json, readBody } from '../../http';
import { fromB64u, toB64u } from '../../crypto';
import { type ConRow, personOf } from '../../con';
import { langOf, tf, timeFormatOf, to12h } from '../../i18n/i18n';
import { isDemo } from '../../demo/demo-basis';
import { publicOrigin } from '../konten/accounts';

/**
 * Web Push (RFC 8291 aes128gcm + VAPID RFC 8292) mit WebCrypto – ohne Fremdbibliothek.
 * Die VAPID-Schlüssel erzeugt die Instanz beim ersten Gebrauch selbst und speichert sie in „settings“.
 */
const enc = new TextEncoder();
const cat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}

/** Nutzlast verschlüsseln. salt/asKeys nur für Tests (RFC 8291, Anhang A). */
export async function encryptPayload(payload: Uint8Array, p256dh: string, authSecret: string, test?: { salt: Uint8Array; asPrivate: string; asPublic: string }) {
  const uaPublic = fromB64u(p256dh), auth = fromB64u(authSecret);
  let asPriv: CryptoKey, asPub: Uint8Array;
  if (test) {
    asPub = fromB64u(test.asPublic);
    asPriv = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d: test.asPrivate, x: toB64u(asPub.slice(1, 33)), y: toB64u(asPub.slice(33, 65)), ext: true }, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  } else {
    const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
    asPriv = kp.privateKey; asPub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey) as ArrayBuffer);
  }
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey } as any, asPriv, 256));
  const ikm = await hkdf(auth, ecdh, cat(enc.encode('WebPush: info\0'), uaPublic, asPub), 32);
  const salt = test ? test.salt : crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(payload, new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 0x10, 0]); // 4096
  return cat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}

/* ---------- VAPID ---------- */
interface Vapid { publicKey: string; privateJwk: JsonWebKey }
async function vapid(env: Env): Promise<Vapid> {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'vapid'").first<{ value: string }>();
  if (r) return JSON.parse(r.value);
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const v: Vapid = { publicKey: toB64u(await crypto.subtle.exportKey('raw', kp.publicKey) as ArrayBuffer), privateJwk: await crypto.subtle.exportKey('jwk', kp.privateKey) as JsonWebKey };
  await env.DB.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('vapid', ?)").bind(JSON.stringify(v)).run();
  const again = await env.DB.prepare("SELECT value FROM settings WHERE key = 'vapid'").first<{ value: string }>(); // bei gleichzeitigem Anlegen gilt der erste
  return JSON.parse(again!.value);
}
async function vapidHeader(v: Vapid, endpoint: string, subject: string) {
  const aud = new URL(endpoint).origin, now = Math.floor(Date.now() / 1000);
  const b = (o: unknown) => toB64u(enc.encode(JSON.stringify(o)));
  const unsigned = b({ typ: 'JWT', alg: 'ES256' }) + '.' + b({ aud, exp: now + 12 * 3600, sub: subject });
  const key = await crypto.subtle.importKey('jwk', v.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned)); // WebCrypto liefert r‖s (64 Byte) – passt für JWT
  return 'vapid t=' + unsigned + '.' + toB64u(sig) + ', k=' + v.publicKey;
}

/* ---------- Abo ---------- */
/** Push-Dienste der Browser: Chrome, Edge, Brave, Opera, Samsung (Google), Firefox (Mozilla), Safari (Apple), Edge unter Windows. */
const PUSH_HOSTS = [/^(fcm|android)\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
/** Nur an diese Dienste schickt der Server – sonst ließe er sich als Absender für Anfragen an beliebige Adressen benutzen. */
export function isPushService(endpoint: string) {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && !u.username && !u.password && PUSH_HOSTS.some(r => r.test(u.hostname));
  } catch { return false; }
}
const MAX_SUBS = 10; // Geräte je Person
export async function pushKey(_req: Request, env: Env) { return json({ publicKey: (await vapid(env)).publicKey }); }

export async function subscribe(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!, b = await readBody(req);
  const endpoint = String(b.endpoint ?? ''), keys = (b.keys || {}) as { p256dh?: string; auth?: string };
  if (!/^https:\/\/[^\s]+$/.test(endpoint) || endpoint.length > 1000 || !keys.p256dh || !keys.auth) throw new ApiError(400, 'Ungültiges Push-Abo.');
  if (!isPushService(endpoint)) throw new ApiError(400, 'Dieser Browser nutzt einen unbekannten Benachrichtigungsdienst – bitte Chrome, Firefox, Safari oder Edge verwenden.');
  await env.DB.prepare(`INSERT INTO push_subs (endpoint, token_hash, person_id, con_id, p256dh, auth, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(endpoint, token_hash) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth`)
    .bind(endpoint, p.tokenHash, p.id, con.id, String(keys.p256dh), String(keys.auth), Date.now()).run();
  // Adresse der Instanz merken, falls noch unbekannt: Der Wecker im Live-Objekt braucht sie als Absender (dort gibt es keine Anfrage)
  const origin = new URL(req.url).origin;
  if (origin.startsWith('https://')) await env.DB.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('public_origin', ?)").bind(JSON.stringify(origin)).run();
  // je Person nur die neuesten Geräte behalten
  await env.DB.prepare('DELETE FROM push_subs WHERE person_id = ?1 AND rowid NOT IN (SELECT rowid FROM push_subs WHERE person_id = ?1 ORDER BY created_ms DESC, rowid DESC LIMIT ?2)').bind(p.id, MAX_SUBS).run();
  return json({ ok: true });
}
export async function unsubscribe(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!, b = await readBody(req);
  await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ? AND token_hash = ?').bind(String(b.endpoint ?? ''), p.tokenHash).run();
  return json({ ok: true });
}

/** Test für dieses Gerät: schickt eine Probe an das Abo mit dieser Adresse und meldet, was der Push-Dienst antwortet.
 *  Höchstens alle 20 Sekunden je Person. */
export async function testPush(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!, b = await readBody(req), now = Date.now();
  const key = 'pushtest:' + p.id;
  const last = await env.DB.prepare('SELECT last_ms FROM lockouts WHERE key = ?').bind(key).first<{ last_ms: number }>();
  if (last && now - last.last_ms < 20e3) throw new ApiError(429, 'Bitte einen Moment warten und dann noch einmal testen.');
  await env.DB.prepare('INSERT INTO lockouts (key, fails, locked_until, last_ms) VALUES (?, 0, 0, ?) ON CONFLICT(key) DO UPDATE SET last_ms = excluded.last_ms').bind(key, now).run();
  const s = await env.DB.prepare('SELECT endpoint, token_hash, p256dh, auth FROM push_subs WHERE endpoint = ? AND person_id = ?').bind(String(b.endpoint ?? ''), p.id).first<PushSub>();
  if (!s || !isPushService(s.endpoint)) return json({ ok: false, registered: false });
  const v = await vapid(env), origin = new URL(req.url).origin, L = await langOf(req, env);
  const res = await fetch(s.endpoint, { method: 'POST', body: await encryptPayload(enc.encode(JSON.stringify({ title: tf('Test: {*}', L, con.name), body: tf('Benachrichtigungen funktionieren auf diesem Gerät.', L), url: '/c/' + con.slug, tag: 'test' })), s.p256dh, s.auth),
    headers: { TTL: '600', Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: await vapidHeader(v, s.endpoint, origin), Topic: 'test' } });
  const detail = res.ok ? '' : (await res.text().catch(() => '')).slice(0, 200);
  if (res.status === 404 || res.status === 410) await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ? AND token_hash = ?').bind(s.endpoint, s.token_hash).run();
  if (!res.ok) console.warn('push test', new URL(s.endpoint).host, res.status, detail);
  return json({ ok: res.ok, registered: true, status: res.status, service: new URL(s.endpoint).host, detail });
}

export type PushMsg = { title: string; body: string; url: string; tag?: string };
export type PushSub = { endpoint: string; token_hash: string; p256dh: string; auth: string };
/** Push an alle Geräte der Personen. Abgelaufene Abos (404/410) werden entfernt. Fehler nie nach außen. */
export async function pushTo(env: Env, personIds: string[], msg: PushMsg, origin: string) {
  if (!personIds.length) return 0;
  try {
    const { results } = await env.DB.prepare(`SELECT endpoint, token_hash, p256dh, auth FROM push_subs WHERE person_id IN (${personIds.map(() => '?').join(',')})`).bind(...personIds)
      .all<PushSub>();
    return await pushSubs(env, results, msg, origin);
  } catch (e) { console.error('push', e); return 0; }
}
/** An eine Liste von Abos senden (höchstens so viele, wie ein Aufruf Unteranfragen hat – Aufrufer teilen größere Mengen auf). */
export async function pushSubs(env: Env, results: PushSub[], msg: PushMsg, origin: string) {
  // Öffentliche Demo: nichts an die Geräte anderer (wie bei Mails) – nur die Test-Benachrichtigung ans eigene Gerät geht
  if (!results.length || isDemo(env)) return 0;
  try {
    // Zeitformat der Instanz auch in Benachrichtigungen („Di 15.12., 9:00 PM“)
    if ((await timeFormatOf(env)) === '12h') msg = { ...msg, title: to12h(msg.title), body: to12h(msg.body) };
    const v = await vapid(env), payload = enc.encode(JSON.stringify(msg));
    const from = await publicOrigin(env, origin) || 'https://github.com/floppi77/con-verwaltung'; // nie leer: Apple lehnt Nachrichten ohne Absender ab
    let sent = 0;
    for (const s of results) {
      if (!isPushService(s.endpoint)) { // früher angenommene fremde Adresse: nie aufrufen, entfernen
        await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ? AND token_hash = ?').bind(s.endpoint, s.token_hash).run();
        continue;
      }
      try {
        const body = await encryptPayload(payload, s.p256dh, s.auth);
        const res = await fetch(s.endpoint, { method: 'POST', body, headers: {
          TTL: '86400', Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
          Authorization: await vapidHeader(v, s.endpoint, from), Topic: (msg.tag || 'pinnwand').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || 'pinnwand' } });
        if (res.status === 404 || res.status === 410) await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ? AND token_hash = ?').bind(s.endpoint, s.token_hash).run();
        else if (res.ok) sent++;
        else console.warn('push', new URL(s.endpoint).host, res.status, (await res.text().catch(() => '')).slice(0, 200));
      } catch { /* einzelnes Gerät nicht erreichbar */ }
    }
    return sent;
  } catch (e) { console.error('push', e); return 0; }
}
