import { expect, it } from 'vitest';
import { call, con } from './hilfen-anmeldung';

/* Kontaktformular: je Adresse und Stunde ein Zehntel des Tageslimits; Tageslimit für Mails gilt. */
it('60 gleichzeitige Nachrichten von einer Adresse', async () => {
  const admin = await con();
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim', perDay: 40 }, { token: admin });
  await call('admin/impressum', { text: 'Verein\nStraße 1\ninfo@example.org', contact: 'orga@example.org' }, { token: admin });
  const orig = globalThis.fetch; let mails = 0;
  globalThis.fetch = (async (i: RequestInfo, init?: RequestInit) => {
    if (!String(typeof i === 'string' ? i : (i as Request).url).startsWith('https://script.google.com/')) return orig(i as any, init);
    mails++; return new Response('{"ok":true}');
  }) as typeof fetch;
  try {
    const r = await Promise.all(Array.from({ length: 60 }, () => call('kontakt', { name: 'A', email: 'a@example.org', message: 'Hallo dort' }, { ip: '198.51.100.20' })));
    expect(mails, 'Mails von einer Adresse in einer Stunde').toBeLessThanOrEqual(4); // Tageslimit 40 → 4 je Stunde
  } finally { globalThis.fetch = orig; }
});

it('Grenzen folgen dem Tagesmaximum', async () => {
  const { contactLimits } = await import('../src/kontakt');
  expect([20, 40, 90, 300].map(contactLimits)).toEqual([{ hour: 3, day: 10 }, { hour: 4, day: 13 }, { hour: 9, day: 30 }, { hour: 30, day: 100 }]);
});
