// Nach „Einladungslink neu schicken“ öffnet der alte Link nichts mehr, „Keine Einladungen mehr“ geht aber weiter.
import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { sha256Hex } from '../src/crypto';
import { C, DB, call, con } from './hilfen-anmeldung';
import { bis } from './hilfen-warten';

it('alter Link: kein Formular mehr, Abmelden geht', async () => {
  const admin = await con({ access: 'invite' });
  const url = (await call(C + 'orga/einladungen/manuell', { mode: 'link', entries: [{ email: 'a@example.org', firstName: 'Anna' }] }, { token: admin })).data.url as string;
  const alt = url.split('#i=')[1];
  const prefill = async (t: string) => (await (exports as any).default.fetch('https://example.com/api/' + C + 'einladung', { headers: { 'x-invite': t, 'cf-connecting-ip': '198.51.100.3' } })).status;
  expect(await prefill(alt)).toBe(200);
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, { token: admin });
  const orig = globalThis.fetch;
  globalThis.fetch = (async (i: RequestInfo, init?: RequestInit) => String(typeof i === 'string' ? i : (i as Request).url).startsWith('https://script.google.com/')
    ? new Response('{"ok":true}') : orig(i as any, init)) as typeof fetch;
  try {
    expect((await call(C + 'einladung/link', { email: 'a@example.org' })).status).toBe(200);
    await bis(async () => (await DB().prepare('SELECT token_hash AS h FROM invites').first()).h !== await sha256Hex(alt));
  } finally { globalThis.fetch = orig; }
  expect((await DB().prepare('SELECT token_hash AS h FROM invites').first()).h).not.toBe(await sha256Hex(alt));
  expect(await prefill(alt), 'alter Link öffnet keine Einladung mehr').not.toBe(200);
  expect((await call(C + 'einladung/abmelden', { token: 'x'.repeat(30) })).status, 'fremder Token').toBe(404);
  const r = await call(C + 'einladung/abmelden', { token: alt });
  expect(r.status).toBe(200);
  expect((await DB().prepare('SELECT COUNT(*) AS n FROM invite_optout WHERE email = ?').bind('a@example.org').first()).n).toBe(1);
});
