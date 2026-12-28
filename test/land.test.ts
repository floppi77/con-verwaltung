import { env as rawEnv, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { Env } from '../src/env';
import { currency, money, withCurrency } from '../src/currency';
import { land, landChosen, rules } from '../src/land';
import EN from '../src/i18n/en.json';
// @ts-ignore – Browser-Dateien ohne Typen
import { LAND, LAENDER, REISE_FRAGEN, adresseTeile, reiseFrage, reiseHilfe, reiseHinweis } from '../public/laender.js';
// @ts-ignore
import { RECHTSPUNKTE, punkteFuer } from '../public/rechtspunkte.js';
// @ts-ignore
import { VORLAGEN_LAND as PRIVACY, DATENSCHUTZ_VORLAGE } from '../public/datenschutz-vorlage.js';
// @ts-ignore
import { VORLAGEN_LAND as IMPRINT } from '../public/impressum-vorlage.js';
const env = rawEnv as unknown as Env;
const call = async (path: string, body?: unknown, token = '') => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + (10 + Math.floor(Math.random() * 200)) };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await (exports as any).default.fetch('https://example.com' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  return { status: r.status, text, data: (r.headers.get('content-type') || '').includes('json') ? JSON.parse(text) : null };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DICT = EN as Record<string, string>;

it('Land: Vorgabe Deutschland, nur Admins ändern es, es gilt für Kontaktseite, Prüfliste und Franken', async () => {
  const T = (await call('/api/setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Land', slug: 'land', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' } })).data.token;
  expect((await call('/api/status')).data.land).toBe('DE');
  expect((await call('/api/admin/land', undefined, T)).data).toMatchObject({ land: 'DE', chosen: false, address: '', form: null });
  expect((await call('/api/admin/land')).status).toBe(401);
  expect((await call('/api/admin/land', { land: 'CH' })).status).toBe(401);
  expect((await call('/api/admin/land', { land: 'FR' }, T)).status).toBe(400);
  const texts = async () => ((await call('/api/c/land/orga/pruefung', undefined, T)).data.checks as { text: string }[]).map(c => c.text).join('\n');
  expect(await texts()).toContain('Das Land des Veranstalters ist noch nicht gewählt');
  expect(await texts()).toContain('Es gibt kein Impressum');

  expect((await call('/api/admin/land', { land: 'US' }, T)).data).toMatchObject({ land: 'US', chosen: true });
  expect(await texts()).not.toContain('noch nicht gewählt');
  expect(await texts()).toContain('Es gibt keine Seite mit euren Kontaktangaben');
  expect(await texts()).toContain('Es fehlt eure Postanschrift');
  expect((await call('/api/admin/land', { address: ' Club \n\n 1 Main St ' }, T)).data).toEqual({ land: 'US', chosen: true, address: 'Club\n1 Main St' });
  expect(await texts()).not.toContain('Es fehlt eure Postanschrift');
  expect((await call('/api/sprache.js')).text).toContain('window.CV_LAND="US"');
  expect((await call('/impressum')).text).toContain('<h1 style="margin:0;font-size:26px">Über uns &');
  await withCurrency(env, async () => { expect([land(), landChosen(), rules().paper, currency()]).toEqual(['US', true, 'Letter', 'EUR']); expect(money(123450, 'en')).toBe('€1,234.50'); });

  await call('/api/admin/land', { land: 'CH' }, T);
  expect((await call('/api/admin/currency', { currency: 'CHF' }, T)).data.currency).toBe('CHF');
  await withCurrency(env, async () => { expect(money(123450).replace(/\s/g, ' ')).toMatch(/^CHF 1.234\.50$/); expect(money(5, 'en').replace(/\s/g, ' ')).toBe('CHF 0.05'); });
  // ohne Anfrage-Kontext: Deutschland
  expect(land()).toBe('DE');
});

it('Jedes Land ist vollständig: Regeln, Übersetzungen, Vorlagen und offene Rechtsfragen', () => {
  const keys = Object.keys(LAND.DE).filter(k => k !== 'datev');
  for (const c of LAENDER) {
    const r = LAND[c];
    for (const k of keys) expect(r, c + ' ' + k).toHaveProperty(k);
    for (const x of [r.name, r.page, r.pageHelp, r.pageNeeds, r.withdraw, r.keepText, r.cash, r.tax.name, r.tax.rates, r.tax.small, r.travel.short, r.travel.occasional, r.travel.nonprofit, r.travel.closed].filter(Boolean)) expect(DICT, c + ': ' + x).toHaveProperty([x]);
    expect(punkteFuer(c).length).toBeGreaterThan(2);
    if (c === 'DE') continue;
    for (const [set, need] of [[PRIVACY, ['{Con}', '{Löschung Anmeldedaten}', '{Löschung sensible Daten}', '{Löschung Pinnwand}', '{Mail-Anbieter}', '{Angaben Zimmer}']], [IMPRINT, ['Con-Verwaltung']]] as [any, string[]][]) {
      expect(set[c].en, c).toBeTruthy();
      if (!['GB', 'US'].includes(c)) expect(set[c].de, c).toBeTruthy();
      for (const t of Object.values(set[c]) as string[]) for (const n of need) expect(t, c + ' ' + n).toContain(n);
    }
    // kein deutsches Recht in Vorlagen anderer Länder; die DSGVO nur in Österreich und als Hinweis in der Schweiz
    const all = (Object.values(PRIVACY[c]).concat(Object.values(IMPRINT[c])) as string[]).join('\n');
    expect(all).not.toMatch(/§ 147|DDG\b|Landesbehörde|German Fiscal Code|German version applies/);
    if (!['AT', 'CH'].includes(c)) expect(all.replace(/UK GDPR/g, '')).not.toMatch(/DSGVO|\bGDPR/);
  }
  for (const p of RECHTSPUNKTE) for (const x of [p.title, p.text]) expect(DICT, x).toHaveProperty([x]);
  expect(DATENSCHUTZ_VORLAGE).toContain('§ 147 AO');
});

describe('Pauschalreise: Einschätzung', () => {
  const open3 = { occasional: false, nonprofit: false, closed: false };
  it('Jugendherberge mit Vollverpflegung, eigene Anreise, kein festes Programm: spricht dagegen', () => {
    for (const c of ['DE', 'AT', 'CH', 'GB']) expect(reiseHilfe(c, { stay: true, transport: false, extras: false })).toEqual({ ask: ['stay', 'transport', 'extras'], result: 'nein', why: 'stay' });
  });
  it('Con auf einem Kreuzfahrtschiff: spricht dafür, ohne Frage nach Extras', () => {
    for (const c of ['DE', 'AT', 'GB']) expect(reiseHilfe(c, { stay: true, transport: true, ...open3 })).toEqual({ ask: ['stay', 'transport', 'occasional', 'nonprofit', 'closed'], result: 'ja', why: 'both' });
    expect(reiseHilfe('CH', { stay: true, transport: true, occasional: false })).toEqual({ ask: ['stay', 'transport', 'occasional'], result: 'ja', why: 'both' });
  });
  it('Extras zählen nur mit Gewicht; die Ausnahme gilt nur mit allen drei Punkten', () => {
    const hotel = { stay: true, transport: false, extras: true };
    for (const c of ['DE', 'AT', 'GB']) {
      expect(reiseHilfe(c, { ...hotel, major: false }).why).toBe('minor');
      expect(reiseHinweis(c, { ...hotel, major: true })).toBe('offen');
      expect(reiseHilfe(c, { ...hotel, major: true, ...open3 })).toMatchObject({ result: 'ja', why: 'major' });
      expect(reiseHinweis(c, { ...hotel, major: true, occasional: true, nonprofit: true })).toBe('offen');
      expect(reiseHinweis(c, { ...hotel, major: true, occasional: true, nonprofit: true, closed: false })).toBe('ja');
      expect(reiseHilfe(c, { ...hotel, major: true, occasional: true, nonprofit: true, closed: true })).toMatchObject({ result: 'nein', why: 'exempt' });
    }
    expect(reiseHilfe('CH', { ...hotel, major: true, occasional: true })).toMatchObject({ result: 'nein', why: 'occasional' });
  });
  it('Tagesfahrt ohne Übernachtung und fehlende Reiseleistungen', () => {
    const bus = { stay: false, transport: true, extras: true, major: true };
    for (const c of ['DE', 'AT', 'CH', 'GB']) {
      expect(reiseHilfe(c, bus).ask).toContain('short'); expect(reiseHilfe(c, { ...bus, short: true })).toMatchObject({ result: 'nein', why: 'short' });
      expect(reiseHilfe(c, { stay: false, transport: false })).toEqual({ ask: ['stay', 'transport'], result: 'nein', why: 'none' });
      expect(reiseHilfe(c, { stay: false, transport: true, extras: false }).why).toBe('transport');
      expect(reiseHinweis(c, {})).toBe('offen'); expect(reiseHinweis(c, { stay: true })).toBe('offen');
      // Mit Übernachtung wird nie nach „weniger als 24 Stunden“ gefragt
      expect(reiseHilfe(c, { stay: true, transport: true }).ask).not.toContain('short');
    }
    expect(reiseHilfe('US', { stay: true, transport: true })).toEqual({ ask: [], result: 'offen', why: '' });
  });
  it('Jede Frage und Erklärung gibt es auf Englisch, auch die Fassungen je Land', () => {
    for (const c of ['DE', 'AT', 'CH', 'GB']) for (const k of Object.keys(REISE_FRAGEN)) for (const x of reiseFrage(c, k)) if (x) expect(DICT, x).toHaveProperty([x]);
    expect(reiseFrage('DE', 'short')[0]).toContain('500 €'); expect(reiseFrage('AT', 'short')[0]).not.toContain('500'); expect(reiseFrage('CH', 'major')[0]).toContain('beträchtlichen');
  });
});

it('Anschrift für den Schweizer QR-Code: Straße, Nummer, PLZ und Ort', () => {
  expect(adresseTeile('Bahnhofstrasse 12a\n8001 Zürich')).toEqual({ street: 'Bahnhofstrasse', no: '12a', zip: '8001', town: 'Zürich', country: 'CH' });
  expect(adresseTeile('Postfach\nCH-3000 Bern 7')).toEqual({ street: 'Postfach', no: '', zip: '3000', town: 'Bern 7', country: 'CH' });
  expect(adresseTeile('Weg 1, 9490 Vaduz, Liechtenstein')).toEqual({ street: 'Weg', no: '1', zip: '9490', town: 'Vaduz', country: 'LI' });
  expect(adresseTeile('8001 Zürich')).toMatchObject({ street: '', no: '', zip: '8001' });
  expect(adresseTeile('Zürich')).toBeNull(); expect(adresseTeile('')).toBeNull();
});
