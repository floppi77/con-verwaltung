import { expect, it } from 'vitest';
import { C, DB, call, con } from './hilfen-anmeldung';

/* „Einladungslink neu schicken“ bei gestörtem Mailversand: der bisherige Link gilt weiter. */
it('Einladungslink bleibt gültig, wenn keine Mail rausgeht', async () => {
  const admin = await con({ access: 'invite' });
  const url = (await call(C + 'orga/einladungen/manuell', { mode: 'link', entries: [{ email: 'a@example.org', firstName: 'Anna' }] }, { token: admin })).data.url as string;
  const token = url.split('#i=')[1];
  const prefill = async () => (await (await import('cloudflare:workers')).exports as any).default.fetch('https://example.com/api/' + C + 'einladung', { headers: { 'x-invite': token, 'cf-connecting-ip': '198.51.100.3' } }).then((r: Response) => r.status);
  expect(await prefill(), 'Link gilt anfangs').toBe(200);
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, { token: admin });
  const orig = globalThis.fetch;
  globalThis.fetch = (async (i: RequestInfo, init?: RequestInit) => String(typeof i === 'string' ? i : (i as Request).url).startsWith('https://script.google.com/')
    ? new Response('{"ok":false,"error":"secret"}') : orig(i as any, init)) as typeof fetch;
  try {
    expect((await call(C + 'einladung/link', { email: 'a@example.org' })).status).toBe(200);
    await new Promise(s => setTimeout(s, 300));
    expect(await prefill(), 'alter Einladungslink noch gültig').toBe(200);
  } finally { globalThis.fetch = orig; }
});
