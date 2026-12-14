import { env, exports } from 'cloudflare:workers';
import { runDurableObjectAlarm } from 'cloudflare:test';
import { expect, it } from 'vitest';
import { DB, call, day } from './hilfen-anmeldung';

/* Öffentliche Demo: Besucher sollen nichts an fremde Geräte schicken können und keine echten Admin-Namen sehen. */
it('Demo-Besucher: Push an fremde Geräte und Namen der echten Admins', async () => {
  (env as any).DEMO_MODE = '1';
  const owner = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'Demo', username: 'echter-chef', password: 'geheim-genug-123',
    con: { name: 'Demo', slug: 'vorfuehr', firstDay: day(3), lastDay: day(4), startTime: '10:00', endTime: '18:00' } })).data.token;
  await call('cons/status', { slug: 'vorfuehr', status: 'active' }, { token: owner });
  const C = 'c/vorfuehr/';
  const vis = (await call('demo/login', {})).data.token;
  // ein anderer Besucher hat auf seinem Handy Benachrichtigungen eingeschaltet
  const p = (await call(C + 'identify', { name: 'Fremde', pin: '4839' })).data;
  const b64 = (u: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(u as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const keys = { p256dh: b64(await crypto.subtle.exportKey('raw', kp.publicKey) as ArrayBuffer), auth: b64(crypto.getRandomValues(new Uint8Array(16))) };
  const sub = await (exports as any).default.fetch('https://example.com/api/' + C + 'push/subscribe', { method: 'POST', headers: { 'content-type': 'application/json', 'x-person': p.token },
    body: JSON.stringify({ endpoint: 'https://fcm.googleapis.com/fcm/send/fremdes-geraet', keys }) });
  expect(sub.status).toBe(200);
  const orig = globalThis.fetch, sent: string[] = [];
  globalThis.fetch = (async (i: RequestInfo, init?: RequestInit) => {
    const url = String(typeof i === 'string' ? i : (i as Request).url);
    if (url.startsWith('https://fcm.googleapis.com/')) { sent.push(url); return new Response(null, { status: 201 }); }
    return orig(i as any, init);
  }) as typeof fetch;
  try {
    expect((await call(C + 'orga/messages', { text: 'Beliebiger Text eines Besuchers' }, { token: vis })).status).toBe(200);
    const conId = (await DB().prepare("SELECT id FROM cons WHERE slug = 'vorfuehr'").first()).id;
    const hub = (env as any).HUB.get((env as any).HUB.idFromName(conId));
    for (let i = 0; i < 4 && !sent.length; i++) { await runDurableObjectAlarm(hub); await new Promise(r => setTimeout(r, 200)); }
    expect(sent, 'echte Pushes, ausgelöst von einem Demo-Besucher').toEqual([]);
  } finally { globalThis.fetch = orig; }
  const admins = (await call('admin/admins', undefined, { token: vis })).data?.admins?.map((a: any) => a.username);
  expect(admins || [], 'Besucher sieht echte Admin-Namen').not.toContain('echter-chef');
  // Protokoll und Änderungshistorie ohne Namen echter Admins
  const log = (await call('admin/protokoll', undefined, { token: vis })).data;
  expect(JSON.stringify([log.entries, log.actors])).not.toContain('echter-chef');
  expect(JSON.stringify((await call('admin/protokoll', undefined, { token: owner })).data.actors)).toContain('echter-chef');
  (env as any).DEMO_MODE = '';
});
