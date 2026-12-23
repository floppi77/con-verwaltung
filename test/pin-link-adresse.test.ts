// „PIN vergessen“-Links enden mit einer neuen Adresse und mit einer neuen PIN
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { C, con } from './hilfen-anmeldung';
import { call } from './hilfen-konto';
import { bis } from './hilfen-warten';
it('Nach dem Entfernen der E-Mail-Adresse gilt ein alter PIN-Link nicht mehr', async () => {
  const T = { token: await con() }, orig = globalThis.fetch, mails: string[] = [];
  await (env as any).DB.prepare("UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.boardClosed', json('false'))").run();
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);
  globalThis.fetch = (async (i: any, o: any) => { if (String(i.url || i).startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(o.body)).body); return new Response('{"ok":true}'); } return orig(i, o); }) as typeof fetch;
  try {
    const p = await call(C + 'identify', { name: 'Paul', firstName: 'Paul', lastName: 'Person', pin: '4826' }); expect(p.status, JSON.stringify(p.data)).toBe(200);
    await call(C + 'me/email', { email: 'alt@example.org' }, { person: p.data.token });
    await call(C + 'pin-reset/request', { name: p.data.person.name }); await bis(() => mails.length > 0, 1500);
    const link = mails[0].match(/#reset=([\w-]+)/)![1];
    await call(C + 'me/email', { email: '' }, { person: p.data.token });
    expect((await call(C + 'pin-reset/confirm', { token: link, pin: '7391' })).status).toBe(400);
    // Dieselbe Adresse noch einmal gespeichert: Der Link gilt weiter. Neue PIN gesetzt: alle anderen Links enden
    await call(C + 'me/email', { email: 'neu@example.org' }, { person: p.data.token });
    for (const n of [2, 3]) { await call(C + 'pin-reset/request', { name: p.data.person.name }); await bis(() => mails.length >= n, 1500); }
    const [b, c] = mails.slice(1).map(m => m.match(/#reset=([\w-]+)/)![1]);
    await call(C + 'me/email', { email: 'neu@example.org' }, { person: p.data.token });
    expect((await call(C + 'pin-reset/confirm', { token: c, pin: '7391' })).status).toBe(200);
    expect((await call(C + 'pin-reset/confirm', { token: b, pin: '5824' })).status).toBe(400);
  } finally { globalThis.fetch = orig; }
});
