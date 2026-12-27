import { expect, it } from 'vitest';
import { C, call, con } from './hilfen-anmeldung';

/* Push-Abos sollten nur an bekannte Push-Dienste gehen – sonst schickt der Server Anfragen an beliebige Adressen. */
it('Push-Abo mit fremder Adresse wird abgelehnt', async () => {
  const admin = await con({ enabled: false });
  const p = (await call(C + 'identify', { name: 'Eve', pin: '4839' })).data;
  const b64 = (u: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(u as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const keys = { p256dh: b64(await crypto.subtle.exportKey('raw', kp.publicKey) as ArrayBuffer), auth: b64(crypto.getRandomValues(new Uint8Array(16))) };
  const endpoint = 'https://irgendein-fremder-server.example/geheim';
  const head = (body: unknown, path: string) => (async () => {
    const { exports } = await import('cloudflare:workers');
    const r = await (exports as any).default.fetch('https://example.com/api/' + C + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-person': p.token }, body: JSON.stringify(body) });
    return { status: r.status, data: await r.json() as any };
  })();
  const sub = await head({ endpoint, keys }, 'push/subscribe');
  const orig = globalThis.fetch, hit: string[] = [];
  globalThis.fetch = (async (i: RequestInfo) => { hit.push(String(typeof i === 'string' ? i : (i as Request).url)); return new Response('ANTWORT DES FREMDEN SERVERS', { status: 500 }); }) as typeof fetch;
  try {
    await head({ endpoint }, 'push/test');
    expect(hit, 'nichts an fremde Adressen').toEqual([]);
  } finally { globalThis.fetch = orig; }
  expect(sub.status, 'fremde Adresse abgelehnt').toBe(400);
});

it('bekannte Push-Dienste', async () => {
  const { isPushService } = await import('../src/module/pinnwand/push');
  for (const ok of ['https://fcm.googleapis.com/fcm/send/abc', 'https://updates.push.services.mozilla.com/wpush/v2/abc', 'https://web.push.apple.com/abc', 'https://wns2-par02p.notify.windows.com/w/?token=abc'])
    expect(isPushService(ok), ok).toBe(true);
  for (const nein of ['https://evil.example/push', 'https://fcm.googleapis.com.evil.example/x', 'https://evilpush.apple.com.example/x', 'https://fcm.googleapis.com:8443/x', 'https://a:b@fcm.googleapis.com/x', 'http://web.push.apple.com/x', 'quatsch'])
    expect(isPushService(nein), nein).toBe(false);
});
