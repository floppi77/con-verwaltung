// Push an Orga und Admins bei neuer Meldung: Wer bekommt sie, wer nicht (mehr), und was steht darin?
import { beforeAll, expect, it } from 'vitest';
import { toB64u } from '../src/crypto';
import { DB, call, con, day } from './hilfen-anmeldung';
import { bis } from './hilfen-warten';

const A = 'c/qa-con/', B = 'c/zweite-con/', HOST = 'https://fcm.googleapis.com/fcm/send/';
let admin = '', orgaA = '', orgaB = '', keys: Record<string, string>, ip = 0;
const orga = async (c: string) => (await call(c + 'orga/login', { key: (await call(c + 'orga/keys', { label: 'Theke' }, { token: admin })).data.key })).data.token as string;
const push = (c: string, token: string | undefined, body: Record<string, unknown>) => call(c + 'orga/push', { keys, ...body }, { token });
const on = async (c: string, token: string, dev: string) => { const r = await push(c, token, { action: 'on', endpoint: HOST + dev }); expect(r.status, JSON.stringify(r.data)).toBe(200); expect(r.data).toEqual({ on: true }); };
/** Meldung abschicken und sammeln, an welche Geräte etwas ging. */
async function sentBy(body: Record<string, unknown>, c = A, status = 201) {
  const sent: string[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (!url.startsWith(HOST)) return orig(input as any, init);
    sent.push(url.slice(HOST.length)); return new Response(null, { status });
  }) as typeof fetch;
  try {
    const r = await call(c + 'melden', { sure: true, reason: 'spam', text: 'Bitte ansehen', ...body }, { ip: '198.51.100.' + ++ip }); expect(r.status, JSON.stringify(r.data)).toBe(201);
    await new Promise(x => setTimeout(x, 250));
  } finally { globalThis.fetch = orig; }
  return sent.sort();
}
const rows = async () => ((await DB().prepare('SELECT endpoint FROM staff_push ORDER BY endpoint').all()).results as { endpoint: string }[]).map(x => x.endpoint.slice(HOST.length));

beforeAll(async () => {
  admin = await con();
  await call('cons', { name: 'Zweite', slug: 'zweite-con', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' }, { token: admin });
  await call('cons/status', { slug: 'zweite-con', status: 'active' }, { token: admin });
  orgaA = await orga(A); orgaB = await orga(B);
  const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  keys = { p256dh: toB64u(await crypto.subtle.exportKey('raw', ua.publicKey) as ArrayBuffer), auth: toB64u(crypto.getRandomValues(new Uint8Array(16))) };
});

it('nur mit Zugang zur Con, nur bekannte Push-Dienste', async () => {
  expect((await push(A, undefined, { action: 'on', endpoint: HOST + 'x' })).status).toBe(401);
  expect((await push(A, orgaB, { action: 'on', endpoint: HOST + 'x' })).status).toBe(401);
  expect((await push(A, orgaA, { action: 'on', endpoint: 'https://boese.example/x' })).status).toBe(400);
  expect((await push(A, orgaA, { action: 'on', endpoint: HOST + 'x', keys: {} })).status).toBe(400);
  expect((await push(A, orgaA, { action: 'quatsch', endpoint: HOST + 'x' })).status).toBe(400);
  expect(await rows()).toEqual([]);
});

it('Admins bekommen Meldungen aller Cons, die Orga nur die ihrer Con; Beschwerden nur Admins; je Gerät einmal', async () => {
  await on(A, admin, 'admin'); await on(A, orgaA, 'orga-a'); await on(B, orgaB, 'orga-b');
  expect(await sentBy({ kind: 'other' })).toEqual(['admin', 'orga-a']);
  expect(await sentBy({ kind: 'other' }, B)).toEqual(['admin', 'orga-b']);
  expect(await sentBy({ kind: 'privacy', email: 'test@example.invalid' })).toEqual(['admin']);
  await on(A, orgaA, 'admin'); // dasselbe Gerät mit beiden Zugängen
  expect(await sentBy({ kind: 'other', reason: 'intim' })).toEqual(['admin', 'orga-a']);
  expect((await push(A, orgaA, { action: 'off', endpoint: HOST + 'admin' })).data).toEqual({ on: false });
  expect((await push(A, admin, { action: 'check', endpoint: HOST + 'admin' })).data).toEqual({ on: true }); // die andere Anmeldung bleibt
});

it('höchstens drei Geräte je Anmeldung, abgelaufene Geräte fliegen raus', async () => {
  for (const d of ['b2', 'b3', 'b4']) { await on(B, orgaB, d); await new Promise(r => setTimeout(r, 3)); }
  expect((await rows()).filter(x => x.startsWith('b') || x === 'orga-b')).toEqual(['b2', 'b3', 'b4']);
  await sentBy({ kind: 'other' }, B, 410);
  await bis(async () => !(await rows()).some(x => x.startsWith('b') || x === 'admin'));
  expect(await rows()).toEqual(['orga-a']);
});

it('Zugang weg = keine Nachricht mehr: Orga-Link gesperrt, Sitzung abgelaufen, Admin abgemeldet', async () => {
  await on(A, admin, 'admin');
  await DB().prepare("UPDATE sessions SET expires_ms = 1 WHERE kind = 'orga'").run();
  expect(await sentBy({ kind: 'other' })).toEqual(['admin']);
  await DB().prepare("UPDATE sessions SET expires_ms = 9999999999999 WHERE kind = 'orga'").run();
  expect(await sentBy({ kind: 'other' })).toEqual(['admin', 'orga-a']);
  const id = (await DB().prepare("SELECT substr(key_hash, 1, 16) AS id FROM orga_keys WHERE con_id = (SELECT id FROM cons WHERE slug = 'qa-con')").first() as { id: string }).id;
  expect((await call(A + 'orga/keys/delete', { id }, { token: admin })).status).toBe(200);
  expect(await rows()).toEqual(['admin']);
  const pw = await DB().prepare('SELECT pw_hash FROM admins WHERE owner = 1').first() as { pw_hash: string };
  await DB().prepare("UPDATE admins SET pw_hash = ''").run(); // wie ein entfernter Admin
  expect(await sentBy({ kind: 'other' })).toEqual([]);
  await DB().prepare('UPDATE admins SET pw_hash = ?').bind(pw.pw_hash).run();
  await DB().prepare("DELETE FROM sessions WHERE kind = 'admin'").run();
  expect(await rows()).toEqual([]);
});
