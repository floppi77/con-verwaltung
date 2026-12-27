// Wartende Einladungen einer archivierten Con gehen nicht mehr raus.
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { processInvites } from '../src/module/einladungen/invites';
import { con, DB } from './hilfen-anmeldung';
import { call } from './hilfen-konto';

for (const [was, tu] of [['archiviert', (a: string) => call('cons/status', { slug: 'qa-con', status: 'archived' }, { token: a })]] as const)
it('Con ' + was + ': keine Einladungen mehr', async () => {
  const admin = await con(), T = { token: admin };
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);
  const c = await DB().prepare('SELECT id FROM cons').first() as any;
  await DB().prepare("INSERT INTO invites (id, con_id, email, persons, status, created_ms, tries, origin) VALUES ('i1', ?, 'zoe@example.org', '[{\"firstName\":\"Zoe\",\"lastName\":\"T\"}]', 'queued', ?, 0, 'https://example.com')").bind(c.id, Date.now()).run();
  const mails: any[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (i: RequestInfo, o?: RequestInit) => { const u = typeof i === 'string' ? i : (i as Request).url; if (u.startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(o?.body))); return new Response('{"ok":true}'); } return orig(i as any, o); }) as typeof fetch;
  try {
    const s = await tu(admin); expect(s.status, JSON.stringify(s.data)).toBe(200);
    await processInvites(env as any); console.log('verschickt trotz „' + was + '“:', mails.map(m => m.to + ' ' + m.subject).join(', ') || 'nichts');
    expect(mails).toHaveLength(0);
  } finally { globalThis.fetch = orig; }
}, 60000);
