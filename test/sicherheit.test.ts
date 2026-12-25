import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const get = (path: string) => (exports as any).default.fetch('https://example.com' + path) as Promise<Response>;

it('Sicherheits-Header: kein Einbetten, kein Typ-Raten, keine Adresse an fremde Seiten', async () => {
  for (const path of ['/api/status', '/api/gibt-es-nicht', '/c/gibt-es-nicht']) {
    const r = await get(path);
    expect(r.headers.get('x-frame-options'), path).toBe('DENY');
    expect(r.headers.get('content-security-policy'), path).toContain("frame-ancestors 'none'");
    expect(r.headers.get('content-security-policy'), path).toMatch(/(^|; )script-src 'self'(;|$)/); // nie 'unsafe-inline'
    expect(r.headers.get('x-content-type-options'), path).toBe('nosniff');
    expect(r.headers.get('referrer-policy'), path).toBe('same-origin');
    await r.arrayBuffer();
  }
  expect((await get('/c/gibt-es-nicht')).status).toBe(404);
});
