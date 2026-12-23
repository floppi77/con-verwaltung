// Anmeldungen einer Con ohne Teilnehmer-Konten halten die Zugangs-Mails anderer Cons nicht auf.
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { bis } from './hilfen-warten';
import { processAccess } from '../src/module/konten/accounts';
import { C, con, DB, day } from './hilfen-anmeldung';
import { call, kostenlos, person } from './hilfen-konto';

for (const n of [8]) it(`${n} Anmeldungen in einer Con ohne Konten halten die andere Con nicht auf`, async () => {
  const admin = await con(kostenlos), T = { token: admin };
  const mod = await call(C + 'orga/module', { modules: { konten: false } }, T); expect(mod.status, JSON.stringify(mod.data)).toBe(200);
  await call('cons', { name: 'Zweite', slug: 'zweite', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' }, T);
  await call('cons/status', { slug: 'zweite', status: 'active' }, T);
  const s = await call('c/zweite/orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'Z', privacyText: 'D', dayGuests: true, overnight: false, meals: { offered: false }, ...kostenlos }, T); expect(s.status).toBe(200);
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);
  const mails: any[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (i: RequestInfo, o?: RequestInit) => { const u = typeof i === 'string' ? i : (i as Request).url; if (u.startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(o?.body))); return new Response('{"ok":true}'); } return orig(i as any, o); }) as typeof fetch;
  try {
    for (let k = 0; k < n; k++) expect((await call(C + 'anmeldung', { email: 'g' + k + '@example.org', inviteOk: false, persons: [person('Gast' + String.fromCharCode(65 + k))] }, { ip: '192.0.2.' + (k + 1) })).data.status).toBe('confirmed');
    expect((await call('c/zweite/anmeldung', { email: 'zoe@example.org', inviteOk: false, persons: [person('Zoe')] }, { ip: '192.0.2.99' })).data.status).toBe('confirmed');
    for (let k = 0; k < 6; k++) { await processAccess(env as any, undefined, 'https://example.com'); await bis(() => mails.length, 300); }
    const z = mails.filter(m => /Zugang zur Pinnwand/.test(m.subject) && m.to === 'zoe@example.org').length;
    expect(z).toBe(1);
  } finally { globalThis.fetch = orig; }
}, 60000);
