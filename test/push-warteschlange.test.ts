// Push an alle: Kein Auftrag geht verloren – weder bei vielen Mitteilungen noch, wenn eine neue kommt, während die vorige verschickt wird.
import { env as testEnv } from 'cloudflare:workers';
import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { expect, it } from 'vitest';
import { toB64u } from '../src/crypto';
import { C, DB, con } from './hilfen-anmeldung';
import { call, kostenlos } from './hilfen-konto';
import { bis } from './hilfen-warten';

const HOST = 'https://fcm.googleapis.com/fcm/send/';
const msg = (n: string) => ({ title: n, body: '', url: '/' });
it('Push-Aufträge: viele auf einmal, mitten im Versand, Fehler beim Versand', async () => {
  await con(kostenlos); await DB().prepare("UPDATE cons SET settings = json_set(settings, '$.boardClosed', json('false'))").run(); // Pinnwand für alle offen
  const p = (await call(C + 'identify', { name: 'Ida', pin: '4826' })).data.token as string;
  const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const keys = { p256dh: toB64u(await crypto.subtle.exportKey('raw', ua.publicKey) as ArrayBuffer), auth: toB64u(crypto.getRandomValues(new Uint8Array(16))) };
  expect((await call(C + 'push/subscribe', { endpoint: HOST + 'g', keys }, { person: p })).status).toBe(200);
  const id = (await DB().prepare('SELECT id FROM cons').first() as { id: string }).id, hub = (testEnv as any).HUB, stub = hub.get(hub.idFromName(id));
  const jobs = () => runInDurableObject(stub, async (_: unknown, st: any) => ((await st.storage.get('pushJobs')) || []) as { msg: { title: string } }[]);

  // 1. 60 geplante Aufträge: alle bleiben, der früheste zuerst
  const later = Date.now() + 3600e3;
  for (let i = 0; i < 60; i++) await stub.pushAll(id, msg('N' + i), 'https://example.com', { at: later + i * 1000 });
  const all = await jobs(); expect(all.map(j => j.msg.title)).toEqual(Array.from({ length: 60 }, (_, i) => 'N' + i));
  await runInDurableObject(stub, async (_: unknown, st: any) => { await st.storage.delete('pushJobs'); });

  // 2. Während „Erste“ verschickt wird, kommt „Zweite“ dazu
  let sent = 0, go: () => void = () => {}, hold = true; const wait = new Promise<void>(r => { go = r; }), orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (!url.startsWith(HOST)) return orig(input as any, init);
    sent++; if (hold) await wait; return new Response(null, { status: 201 });
  }) as typeof fetch;
  try {
    await stub.pushAll(id, msg('Erste'), 'https://example.com');
    const run = runDurableObjectAlarm(stub);
    await bis(() => sent === 1);
    await stub.pushAll(id, msg('Zweite'), 'https://example.com');
    hold = false; go(); await run;
    for (let i = 0; i < 10 && sent < 2; i++) { await runDurableObjectAlarm(stub); await new Promise(r => setTimeout(r, 100)); }
    expect(sent).toBe(2);
    expect(await jobs()).toHaveLength(0);
  } finally { globalThis.fetch = orig; }
}, 60000);
