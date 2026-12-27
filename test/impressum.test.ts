import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { impressumPage } from '../src/impressum';

/* Impressum der Instanz (§ 5 DDG): nur Admins speichern, /impressum zeigt es, die Seiten verlinken es, die Vorabprüfung erinnert. */
const go = (path: string, init?: RequestInit) => (exports as any).default.fetch('https://example.com' + path, init);
const call = async (path: string, body?: unknown, token?: string) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + Math.floor(Math.random() * 200) };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await go('/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => null) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Impressum: speichern, Seite, Links und Vorabprüfung', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Impcon', slug: 'impcon', firstDay: day(20), lastDay: day(22), startTime: '14:00', endTime: '13:00' } })).data.token;

  // ohne Impressum: kein Link, Seite sagt es, Vorabprüfung erinnert
  expect((await call('status')).data.impressum).toBe(false);
  expect(await (await go('/impressum')).text()).toContain('noch kein Impressum');
  let page = await (await go('/c/impcon')).text();
  expect(page).not.toContain('data-impressum');
  expect(page).toMatch(/class="impressum-link"[^>]*hidden/);
  expect((await call('c/impcon/orga/pruefung', undefined, admin)).data.checks.some((c: any) => /^Es gibt kein Impressum/.test(c.text) && c.link === '/#/einstellungen/impressum')).toBe(true);

  // nur Admins; zu lang abgelehnt
  expect((await call('admin/impressum', { text: 'x' })).status).toBe(401);
  expect((await call('admin/impressum')).status).toBe(401);
  expect((await call('admin/impressum', { text: 'x'.repeat(4001) }, admin)).status).toBe(400);

  // speichern: mit offener [Stelle] und HTML, das nicht ausgeführt werden darf
  const text = 'Spieleverein Musterstadt e. V.\r\nMusterstraße 1\n<script>alert(1)</script>\nE-Mail: kontakt@example.org\nTelefon: [Telefonnummer]';
  expect((await call('admin/impressum', { text }, admin)).data.text).toBe(text.replace(/\r\n/g, '\n'));
  expect((await call('admin/impressum', undefined, admin)).data.text).toContain('Musterstraße 1');
  expect((await call('status')).data.impressum).toBe(true);
  const html = await (await go('/impressum')).text();
  expect(html).toContain('Musterstraße 1');
  expect(html).toContain('&lt;script&gt;');
  expect(html).not.toContain('<script>alert');
  expect(html).toContain('<a href="mailto:kontakt@example.org">');
  page = await (await go('/c/impcon')).text();
  expect(page).toContain('data-impressum="1"');
  expect(page).not.toMatch(/class="impressum-link"[^>]*hidden/);
  expect(await (await go('/c/impcon/anmeldung')).text()).not.toMatch(/class="impressum-link"[^>]*hidden/);
  let checks = (await call('c/impcon/orga/pruefung', undefined, admin)).data.checks;
  expect(checks.some((c: any) => /kein Impressum/.test(c.text))).toBe(false);
  expect(checks.some((c: any) => /Im Impressum sind noch Stellen/.test(c.text))).toBe(true);

  // leeren entfernt es wieder
  expect((await call('admin/impressum', { text: '  ' }, admin)).data.text).toBe('');
  expect((await call('status')).data.impressum).toBe(false);
});

it('Impressum: Ein Link mit „@“ bleibt ein Link', async () => {
  const h = await impressumPage('Mastodon: https://mastodon.social/@verein@example.social, Mail: orga@example.org', 'de').text();
  expect(h).toContain('<a href="https://mastodon.social/@verein@example.social,"');
  expect(h).toContain('<a href="mailto:orga@example.org">orga@example.org</a>');
  expect(h.match(/href="mailto:/g)).toHaveLength(1);
});
