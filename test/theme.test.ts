import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { contrast, palette, themeCss, validTheme } from '../src/theme';

const fetchIt = (path: string, init?: RequestInit) => (exports as any).default.fetch('https://example.com' + path, init);
const call = async (path: string, body?: unknown, token?: string) => {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await fetchIt('/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Farbschema: Vorlagen und eigene Farbe mit ausreichendem Kontrast', () => {
  expect(validTheme('Blau')).toBe('blau');
  expect(validTheme('#AA3355')).toBe('#aa3355');
  expect(validTheme('')).toBe('gruen');
  expect(validTheme('red')).toBeNull();
  expect(validTheme('#abc')).toBeNull();
  expect(themeCss('gruen')).toBe('');
  for (const t of ['blau', 'orange', 'grau', '#ffee00', '#0a0a40', '#7fffd4']) {
    const p = palette(t);
    expect(contrast(p.light['--brand'], '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.light['--brand-ink'], p.light['--brand-soft'])).toBeGreaterThanOrEqual(6);
    expect(contrast(p.dark['--brand'], p.dark['--surface'])).toBeGreaterThanOrEqual(5.5);
    expect(contrast(p.dark['--brand-ink'], p.dark['--brand-soft'])).toBeGreaterThanOrEqual(6);
    // Text und Grautöne: auf allen Flächen lesbar
    for (const f of ['#f4f1ea', '#efeadf', p.light['--brand-soft']]) { expect(contrast(p.light['--text'], f)).toBeGreaterThanOrEqual(12); expect(contrast(p.light['--muted'], f)).toBeGreaterThanOrEqual(4.5); }
    for (const f of ['--bg', '--surface', '--surface-2']) expect(contrast(p.dark['--muted'], p.dark[f])).toBeGreaterThanOrEqual(6);
  }
});

it('Farbschema: speichern, in die Pinnwand eingebettet, Symbol und CSS je Con', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Farbe', slug: 'farb-con', firstDay: day(1), lastDay: day(2), startTime: '10:00', endTime: '18:00' } })).data.token;
  const C = 'c/farb-con/';
  const base = { name: 'Farbe', subtitle: '', firstDay: day(1), lastDay: day(2), startTime: '10:00', endTime: '18:00' };
  expect((await call(C + 'orga/settings', { ...base, theme: 'neon' }, admin)).data.error).toMatch(/Farbschema/);
  expect((await call(C + 'orga/settings', { ...base, theme: 'blau' }, admin)).status).toBe(200);
  expect((await call(C + 'board')).data.con.theme).toBe('blau');
  // Ohne theme im Body bleibt das Schema erhalten
  expect((await call(C + 'orga/settings', { ...base, subtitle: 'Neu' }, admin)).status).toBe(200);
  expect((await call(C + 'board')).data.con.theme).toBe('blau');
  const page = await (await fetchIt('/c/farb-con')).text();
  expect(page).toContain('<style id="con-theme" data-theme-key="blau">:root{--brand:');
  expect(page).toContain('/c/farb-con/icon.svg?t=blau');
  const icon = await fetchIt('/c/farb-con/icon.svg');
  expect(icon.headers.get('content-type')).toBe('image/svg+xml');
  expect(await icon.text()).toContain(palette('blau').base);
  expect(await (await fetchIt('/c/farb-con/theme.css?t=%23aa3355')).text()).toContain('--brand:');
});
