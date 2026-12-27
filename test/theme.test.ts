import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { chips, contrast, distance, iconSvg, palette, SCHEMES, themeCss, validTheme } from '../src/theme';
// @ts-expect-error – Browser-Modul ohne Typen
import { colorsOf, GROUPS, isOwn, SIGNALS } from '../public/farben.js';
// @ts-expect-error – Datei als Text
import conHtml from '../public/con.html?raw';

const fetchIt = (path: string, init?: RequestInit) => (exports as any).default.fetch('https://example.com' + path, init);
const call = async (path: string, body?: unknown, token?: string) => {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await fetchIt('/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

/** Signalfarben gehören zu keinem Schema (gleiche Werte in con.html, style.css und der Auswahl) */
const SIG = SIGNALS as Record<'light' | 'dark', Record<string, [string, string]>>;
const PAIRS: [string, string, number][] = [
  ['--on-brand', '--brand', 4.5], ['--on-brand', '--brand-hover', 4.5], ['--brand-ink', '--brand-soft', 6], ['--brand-ink', '--bg', 4.5], ['--gold', '--gold-soft', 5.9], ['--gold', '--surface', 5], ['--third', '--third-soft', 5.9], ['--third', '--surface', 5],
  ['--text', '--bg', 12], ['--text', '--surface-2', 12], ['--text', '--gold-soft', 7], ['--text', '--third-soft', 7], ['--muted', '--bg', 4.5], ['--muted', '--surface', 4.5], ['--muted', '--surface-2', 4.5], ['--text', '--field', 12], ['--muted', '--field', 4.5],
  // Kästen in der Verwaltung: Fläche und Rahmen heben sich in jedem Schema sichtbar vom Hintergrund ab, Eingabefelder nach WCAG 1.4.11 mit 3:1
  ['--surface', '--bg', 1.15], ['--border', '--bg', 1.4], ['--border', '--surface', 1.6], ['--border-strong', '--surface', 3]];
function readable(t: string) {
  const { light: l, dark: d } = palette(t);
  for (const [mode, p] of [['light', l], ['dark', d]] as const) {
    for (const [a, b, min] of PAIRS) expect(contrast(p[a], p[b]), [t, mode, a, 'auf', b].join(' ')).toBeGreaterThanOrEqual(min);
    for (const [k, [ink, soft]] of Object.entries(SIG[mode])) { expect(contrast(ink, p['--bg']), t + ' ' + k).toBeGreaterThanOrEqual(4.5); expect(contrast(ink, p['--surface'])).toBeGreaterThanOrEqual(4.5); expect(contrast(ink, soft)).toBeGreaterThanOrEqual(4.5); }
  }
  // Punkte, Balken und Rahmen heben sich ab; auf dem Druckkopf steht weiße Schrift
  expect(contrast(l['--mark'], l['--surface']), t).toBeGreaterThanOrEqual(3);
  expect(contrast(l['--print'] || l['--brand'], '#ffffff'), t).toBeGreaterThanOrEqual(4.5);
  // Was Hell überschreibt, muss Dunkel auch setzen – sonst bliebe dort der helle Wert stehen
  for (const k of Object.keys(l)) if (k !== '--print') expect(Object.keys(d), t + ' ' + k).toContain(k);
}

it('Farbschemen: gültige Werte – Vorlage, drei eigene Farben oder nur eine', () => {
  expect(validTheme('Blau')).toBe('blau');
  expect(validTheme('#AA3355')).toBe('#aa3355');
  expect(validTheme('#AA3355, #112233,#445566')).toBe('#aa3355,#112233,#445566');
  expect(validTheme('')).toBe('gruen');
  for (const x of ['red', '#abc', '#aa3355,#112233', '#aa3355,#112233,#445566,#778899', '#aa3355,,#445566', '#aa3355,#112233,</style>', 'constructor']) expect(validTheme(x), x).toBeNull();
  // Eingesetzt wird nur, was geprüft ist: Unbekanntes wird zu Grün
  expect(themeCss('</style><script>')).toBe(themeCss('gruen'));
});

it('Farbschemen: drei Farben und Hintergrund, lesbar in Hell und Dunkel, Auswahl und Server kennen dieselben', () => {
  const list = GROUPS.flatMap((g: [string, string[][]]) => g[1]) as string[][];
  expect(list.map(x => x[0])).toEqual(Object.keys(SCHEMES));
  for (const [key, label, ...c] of list) { expect(label).toBe(SCHEMES[key].label); expect(c, key).toEqual(chips(key)); expect(colorsOf(key)).toEqual(c.slice(0, 3)); }
  // Kein Schema gleicht einem anderen
  expect(new Set(Object.values(SCHEMES).map(s => s.second[0] + '/' + s.third[0])).size).toBe(list.length);
  for (const [t] of list) {
    readable(t); const p = palette(t);
    for (const mode of ['light', 'dark'] as const) {
      const [m, a, b] = [p[mode]['--brand-ink'], p[mode]['--gold'], p[mode]['--third']];
      // Zweite und dritte Farbe: weit genug von „Läuft“, „Warnung“ und „Fehler“, voneinander und von der Hauptfarbe
      for (const [k, [ink]] of Object.entries(SIG[mode])) for (const x of [a, b]) expect(distance(x, ink), [t, mode, k].join(' ')).toBeGreaterThanOrEqual(9);
      for (const [x, y] of [[a, b], [a, m], [b, m]]) expect(distance(x, y), t + ' ' + mode).toBeGreaterThanOrEqual(6);
    }
    expect(themeCss(t)).toContain('--third:' + p.light['--third']);
    expect(iconSvg(t)).toContain('fill="' + p.light['--brand'] + '"');
  }
});

it('Eigene Farben bleiben lesbar, auch sehr helle, dunkle und graue; bei nur einer wählt die App zwei passende', () => {
  for (const t of ['#ffee00', '#0a0a40', '#7fffd4', '#000000', '#ffffff', '#808080', '#aa3355,#00ff00,#ffcc00', '#808080,#ffffff,#000000', '#ffff00,#ff0000,#0000ff']) readable(t);
  for (const t of ['#ffee00', '#0a0a40', '#7fffd4', '#aa3355', '#1f5fa8']) { const l = palette(t).light; for (const x of [l['--gold'], l['--third']]) for (const [ink] of Object.values(SIG.light)) expect(distance(x, ink), t).toBeGreaterThanOrEqual(9); expect(distance(l['--gold'], l['--third']), t).toBeGreaterThanOrEqual(6); }
  expect(isOwn('#aa3355')).toBe(true); expect(isOwn('#aa3355,#112233,#445566')).toBe(true); expect(isOwn('blau')).toBe(false); expect(isOwn('')).toBe(false);
});

it('Signalfarben: in Seiten und Auswahl gleich, kein Schema überschreibt sie', async () => {
  const styleCss = await (await fetchIt('/style.css')).text();
  for (const [name, css] of Object.entries({ con: conHtml, style: styleCss })) {
    const blocks = [...css.matchAll(/:root[^{]*\{([^}]*--gold:[^}]*)\}/g)].map(m => m[1]); expect(blocks.length, name).toBe(3);
    blocks.forEach((b, i) => { const mode = i ? 'dark' : 'light', p = palette('gruen')[mode];
      for (const [k, [ink, soft]] of Object.entries(SIG[mode])) if (b.includes('--' + k + ':')) expect(b, name + ' ' + k).toMatch(new RegExp('--' + k + ':' + ink + ';--' + k + '-soft:' + soft));
      for (const k of ['--brand', '--gold', '--gold-soft', '--third', '--third-soft', '--bg', '--surface', '--surface-2', '--field', '--border', '--border-strong', '--muted']) expect(b, name + ' ' + k).toContain(k + ':' + p[k] + ';'); });
  }
  for (const t of ['rot', '#b42318,#825815,#b03a0a']) expect(themeCss(t)).not.toMatch(/--(live|warn|danger)/);
});

it('Farbschema: speichern, in die Pinnwand eingebettet, Symbol und CSS je Con', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Farbe', slug: 'farb-con', firstDay: day(1), lastDay: day(2), startTime: '10:00', endTime: '18:00' } })).data.token;
  const C = 'c/farb-con/';
  const base = { name: 'Farbe', subtitle: '', firstDay: day(1), lastDay: day(2), startTime: '10:00', endTime: '18:00' };
  expect((await call(C + 'orga/settings', { ...base, theme: 'neon' }, admin)).data.error).toMatch(/Farbschema/);
  expect((await call(C + 'orga/settings', { ...base, theme: 'blau' }, admin)).status).toBe(200);
  expect((await call(C + 'board')).data.con.theme).toBe('blau');
  expect((await call(C + 'orga/settings', { ...base, theme: 'himmel-minze' }, admin)).status).toBe(200);
  expect((await call(C + 'board')).data.con.theme).toBe('himmel-minze');
  expect((await call(C + 'orga/settings', { ...base, theme: 'blau' }, admin)).status).toBe(200);
  // Ohne theme im Body bleibt das Schema erhalten
  expect((await call(C + 'orga/settings', { ...base, subtitle: 'Neu' }, admin)).status).toBe(200);
  expect((await call(C + 'board')).data.con.theme).toBe('blau');
  const page = await (await fetchIt('/c/farb-con')).text();
  expect(page).toContain('<style id="con-theme" data-theme-key="blau">:root{--bg:');
  expect(page).toContain('/c/farb-con/icon.svg?t=blau');
  const icon = await fetchIt('/c/farb-con/icon.svg');
  expect(icon.headers.get('content-type')).toBe('image/svg+xml');
  expect(await icon.text()).toContain(palette('blau').base);
  expect(await (await fetchIt('/c/farb-con/theme.css?t=%23aa3355')).text()).toContain('--brand:');
  // Drei eigene Farben: gespeichert, eingebettet, auch auf der Startseite
  const own = '#aa3355,#1155aa,#118855'; expect((await call(C + 'orga/settings', { ...base, theme: own.toUpperCase() }, admin)).status).toBe(200);
  expect((await call(C + 'board')).data.con.theme).toBe(own); expect(await (await fetchIt('/c/farb-con')).text()).toContain('--third:' + palette(own).light['--third']);
  expect(await (await fetchIt('/c/farb-con/icon.svg')).text()).toContain(palette(own).light['--brand']);
  expect((await call('admin/theme', { theme: own }, admin)).data).toEqual({ theme: own, auto: false }); expect((await call('status')).data.theme).toBe(own); expect((await call('admin/theme', { theme: '#aa3355,#1155aa' }, admin)).status).toBe(400);
});
it('Farben werden je Schema gemerkt: gleiche Werte, nicht veränderbar, viele eigene Farben verdrängen nichts Falsches', () => {
  const a = palette('blau'), vorher = JSON.stringify(a); expect(palette('blau')).toBe(a); expect(palette('gibt es nicht')).toBe(palette('gruen'));
  expect(() => { (a.dark as Record<string, string>)['--brand'] = '#000000'; }).toThrow();
  for (let i = 0; i < 120; i++) palette('#' + (0x102030 + i * 4099).toString(16).padStart(6, '0'));
  expect(JSON.stringify(palette('blau'))).toBe(vorher); expect(palette('#aa3355').base).not.toBe(palette('blau').base);
});
