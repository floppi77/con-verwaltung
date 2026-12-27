import { expect, it } from 'vitest';
import { C, anmelden, call, con } from './hilfen-anmeldung';

it('„Link neu schicken“ bei kaputtem Mailversand: der bisherige Link gilt weiter', async () => {
  const admin = await con();
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, { token: admin });
  const orig = globalThis.fetch;
  // so antwortet das Skript bei falschem Schlüssel
  globalThis.fetch = (async (i: RequestInfo, init?: RequestInit) => String(typeof i === 'string' ? i : (i as Request).url).startsWith('https://script.google.com/')
    ? new Response('{"ok":false,"error":"secret"}') : orig(i as any, init)) as typeof fetch;
  try {
    const r = await anmelden('a@example.org');
    expect((await call(C + 'anmeldung/meine', undefined, { reg: r.data.token })).status).toBe(200);
    const antwort = await call(C + 'anmeldung/link', { email: 'a@example.org' });
    await new Promise(s => setTimeout(s, 300));
    expect((await call(C + 'anmeldung/meine', undefined, { reg: r.data.token })).status, 'alter Link noch gültig').toBe(200);
  } finally { globalThis.fetch = orig; }
});
