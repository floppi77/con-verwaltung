// Erinnerungen verschickt der Wecker im Live-Objekt, dort gibt es keine Anfrage und damit keine eigene Adresse.
// Ohne Absender („sub“) lehnt Apple die Nachricht ab (403 BadJwtToken) – auf dem iPhone kam dann keine Erinnerung an.
import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { toB64u } from '../src/crypto';
import { sendReminder } from '../src/module/pinnwand/benachrichtigungen';

const call = async (path: string, body?: unknown, person?: string) => {
  const r = await (exports as any).default.fetch('https://con.example.org/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', ...(person ? { 'x-person': person } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const sub = (h: Headers) => JSON.parse(atob(h.get('authorization')!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub as string;

it('Erinnerung aus dem Live-Objekt nennt die Adresse der Instanz als Absender', async () => {
  await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123', con: { name: 'Absender', slug: 'absender', firstDay: day(0), lastDay: day(2), startTime: '00:00', endTime: '23:00' } });
  const token = (await call('c/absender/identify', { name: 'Ida', pin: '4826' })).data.token;
  const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const keys = { p256dh: toB64u(await crypto.subtle.exportKey('raw', ua.publicKey) as ArrayBuffer), auth: toB64u(crypto.getRandomValues(new Uint8Array(16))) };
  expect((await call('c/absender/push/subscribe', { endpoint: 'https://web.push.apple.com/abc', keys }, token)).status).toBe(200);
  const person = await (env as any).DB.prepare("SELECT id FROM people WHERE name = 'Ida'").first();
  const sent: string[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (_i: RequestInfo, init?: RequestInit) => { sent.push(sub(new Headers(init?.headers))); return new Response(null, { status: 201 }); }) as typeof fetch;
  const due = { person_id: person.id, table_id: 't', start_ms: Date.now() + 18e5, game: 'Azul', room: '', spot: '', remind_min: 30, since: 0 };
  try {
    expect(await sendReminder(env as any, { slug: 'absender', time_zone: 'Europe/Berlin' }, due, Date.now())).toBe(1);
    await (env as any).DB.prepare("DELETE FROM settings WHERE key = 'public_origin'").run(); // Abo aus einer älteren Version: Adresse noch unbekannt
    expect(await sendReminder(env as any, { slug: 'absender', time_zone: 'Europe/Berlin' }, due, Date.now())).toBe(1);
  } finally { globalThis.fetch = orig; }
  expect(sent[0]).toBe('https://con.example.org');
  expect(sent[1]).toMatch(/^https:\/\/\S+$/);
});
