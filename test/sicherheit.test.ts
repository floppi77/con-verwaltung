import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { readBytes } from '../src/http';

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

it('Unverschlüsselt über Cloudflare: Seiten leiten auf https um, Schnittstellen antworten nicht; mit https merkt es sich der Browser', async () => {
  const go = (url: string, ray = true) => (exports as any).default.fetch(new Request(url, { redirect: 'manual', headers: ray ? { 'cf-ray': 'abc-FRA' } : {} })) as Promise<Response>;
  const page = await go('http://con.example/c/meine-con?x=1'); expect(page.status).toBe(308); expect(page.headers.get('location')).toBe('https://con.example/c/meine-con?x=1');
  const api = await go('http://con.example/api/status'); expect(api.status).toBe(403); expect((await api.json() as any).error).toContain('https://'); expect(api.headers.get('strict-transport-security')).toBeNull();
  const ok = await go('https://con.example/api/status'); expect(ok.status).toBe(200); expect(ok.headers.get('strict-transport-security')).toBe('max-age=2592000');
  expect((await go('http://127.0.0.1:8787/api/status', false)).status).toBe(200); // beim Entwickeln
});

it('Zu große Anfragen ohne Längenangabe: Einlesen bricht ab, statt alles in den Speicher zu holen', async () => {
  let sent = 0; const chunk = new Uint8Array(65536).fill(32);
  const body = new ReadableStream({ pull(c) { if (sent >= 400) c.close(); else { sent++; c.enqueue(chunk); } } }, { highWaterMark: 0 });
  await expect(readBytes(new Request('https://example.com/', { method: 'POST', body, duplex: 'half' } as RequestInit), 262144)).rejects.toMatchObject({ status: 413 });
  expect(sent).toBeLessThan(12); // 400 Stücke wären 25 MB
  const small = await readBytes(new Request('https://example.com/', { method: 'POST', body: 'Grüße' }), 100); expect(new TextDecoder().decode(small)).toBe('Grüße'); expect(small.byteLength).toBe(small.buffer.byteLength);
  expect((await readBytes(new Request('https://example.com/'), 10)).byteLength).toBe(0);
});
