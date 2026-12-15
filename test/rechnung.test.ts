import { env as rawEnv, exports } from 'cloudflare:workers';
import type { Env } from '../src/env';
import { expect, it } from 'vitest';
import { A4, LETTER, Pdf, textWidth, wrap } from '../src/pdf';
import { renderInvoice, dateText, type Snapshot } from '../src/module/rechnung/layout';
import { cleanIban } from '../src/module/rechnung/rechnung';

const env = rawEnv as unknown as Env;
const call = async (path: string, body?: unknown, o: { token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + (10 + Math.floor(Math.random() * 200)) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, data: ct.includes('json') ? ((await r.json()) as any) : null, bytes: ct.includes('pdf') ? new Uint8Array(await r.arrayBuffer()) : null, ct };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const text = (b: Uint8Array) => new TextDecoder('latin1').decode(b);

it('PDF-Schreiber: gültige Datei (Kopf, Ende, Querverweis-Offsets), Umbruch, Zeichenersatz', () => {
  const d = new Pdf(A4, { title: 'Prüfung ÄÖÜ' }), p = d.addPage();
  p.text(50, 50, 'Größe € £ Łukasz Čapek “x” (a) \\ b', { bold: true });
  d.addPage().text(50, 50, 'Seite zwei');
  const b = d.build(), s = text(b);
  expect(s.startsWith('%PDF-1.4')).toBe(true);
  expect(s.trimEnd().endsWith('%%EOF')).toBe(true);
  const sx = Number(/startxref\n(\d+)\n%%EOF/.exec(s)![1]);
  expect(s.slice(sx, sx + 4)).toBe('xref');
  const offs = [...s.slice(sx).matchAll(/(\d{10}) 00000 n /g)].map(m => Number(m[1]));
  expect(offs.length).toBeGreaterThan(5);
  offs.forEach((o, i) => expect(s.slice(o, o + 12)).toMatch(new RegExp('^' + (i + 1) + ' 0 obj')));
  expect(/\/Count 2/.test(s)).toBe(true);
  expect(textWidth('Hallo', 10)).toBeCloseTo(22.78, 1);
  expect(wrap('Donaudampfschifffahrtsgesellschaftskapitaensmuetzenabzeichen', 60, 10).length).toBeGreaterThan(1);
  expect(wrap('a\nb', 500, 10)).toEqual(['a', 'b']);
});

it('Rechnungsblatt: DE/UK auf A4, USA auf Letter, Seitenumbruch bei vielen Positionen, Datumsformate', () => {
  const snap = (variant: 'de' | 'en-GB' | 'en-US', n = 2): Snapshot => ({ v: 1, variant, kind: 'invoice', number: 'RE-2027-0001', issueDate: '2027-06-14', conName: 'Test Con', ref: 'T-0001', periodFrom: '2027-11-25', periodTo: '2027-11-28',
    dueDate: '2027-06-28', issuer: { name: 'Verein e. V.', address: 'Weg 1\n12345 Ort', email: '', phone: '', website: '', taxNo: '1', vatId: '', bank: '', iban: '', bic: '', footer: '' },
    recipient: { name: 'Zoë Łukasz', company: '', address: 'Gasse 2\n54321 Stadt', vatId: '', reference: '' },
    lines: Array.from({ length: n }, (_, i) => ({ desc: 'Position ' + (i + 1), qty: 1, unit: 1000, total: 1000 })), taxMode: 'rate', taxRate: 7, taxNote: '', gross: n * 1000, net: Math.round(n * 1000 / 1.07), tax: n * 1000 - Math.round(n * 1000 / 1.07),
    paid: null, intro: '', outro: '', payInfo: '' });
  const size = (b: Uint8Array) => /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(text(b))!.slice(1).map(Number);
  expect(size(renderInvoice(snap('de')))).toEqual([A4.w, A4.h]);
  expect(size(renderInvoice(snap('en-GB')))).toEqual([A4.w, A4.h]);
  expect(size(renderInvoice(snap('en-US')))).toEqual([LETTER.w, LETTER.h]);
  expect((text(renderInvoice(snap('de', 60))).match(/\/Type \/Page /g) || []).length).toBeGreaterThan(1);
  expect(dateText('2027-06-14', 'de')).toBe('14.06.2027');
  expect(dateText('2027-06-14', 'en-GB')).toBe('14 June 2027');
  expect(dateText('2027-06-14', 'en-US')).toBe('June 14, 2027');
});

it('IBAN-Prüfung (Modulo 97)', () => {
  expect(cleanIban('de89 3704 0044 0532 0130 00')).toBe('DE89 3704 0044 0532 0130 00');
  expect(cleanIban('')).toBe('');
  expect(() => cleanIban('DE89 3704 0044 0532 0130 01')).toThrow();
  expect(() => cleanIban('abc')).toThrow();
});

it('Rechnungen: Modul standardmäßig aus, Aussteller, Nummern, Doppelschutz, Storno, bleibt nach Löschen der Anmeldung', async () => {
  const T = { token: (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Rechnung', slug: 'rechnung', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' } })).data.token };
  const C = 'c/rechnung/';
  await call('cons/status', { slug: 'rechnung', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'RG', dayGuests: true, overnight: false, admission: 'auto', prices: { dayGuest: 1000 } }, T);
  // aus (Standard): Adressen antworten nicht
  expect((await call(C + 'orga/rechnungen', undefined, T)).status).toBe(404);
  expect((await call(C + 'orga/module', { modules: { rechnung: true } }, T)).status).toBe(200);
  expect((await call(C + 'orga/module', undefined, T)).data.choice.rechnung).toBe(true);
  expect((await call(C + 'orga/rechnungen')).status).toBe(401);
  // ohne Aussteller keine Rechnung
  const sign = (mail: string, name: string) => call(C + 'anmeldung', { inviteOk: false, email: mail, persons: [{ firstName: name, lastName: 'Gast', stay: 'day', days: [day(30), day(31)] }] });
  const r1 = (await sign('a@example.org', 'Anna')).data;
  expect(r1.status).toBe('confirmed');
  let ov = (await call(C + 'orga/rechnungen', undefined, T)).data;
  expect(ov.ready).toBe(false);
  expect(ov.candidates).toHaveLength(1);
  expect(ov.candidates[0]).toMatchObject({ amount: 2000, name: 'Anna Gast' });
  const reg = { registrationId: ov.candidates[0].id, recipient: { name: 'Anna Gast', address: 'Gasse 1\n12345 Ort' } };
  expect((await call(C + 'orga/rechnungen/erstellen', reg, T)).status).toBe(400);
  // Aussteller: IBAN geprüft
  const issuer = { name: 'Verein e. V.', address: 'Weg 1\n12345 Ort', iban: 'DE89 3704 0044 0532 0130 00', numberPrefix: 'RE-{JJJJ}-', taxNo: '12/345/678' };
  expect((await call(C + 'orga/rechnungen/aussteller', { ...issuer, iban: 'DE00 1234' }, T)).status).toBe(400);
  expect((await call(C + 'orga/rechnungen/aussteller', { ...issuer, address: '' }, T)).status).toBe(400);
  const is = await call(C + 'orga/rechnungen/aussteller', issuer, T); expect(is.data.error ?? '').toBe(''); expect(is.status).toBe(200);
  // deutsche Rechnung braucht Steuernummer oder USt-IdNr. des Ausstellers
  expect((await call(C + 'orga/rechnungen/aussteller', { ...issuer, taxNo: '' }, T)).status).toBe(200);
  expect((await call(C + 'orga/rechnungen/erstellen', { ...reg, variant: 'de' }, T)).status).toBe(400);
  expect((await call(C + 'orga/rechnungen/aussteller', issuer, T)).status).toBe(200);
  // Einstellungen: Steuersatz geprüft
  expect((await call(C + 'orga/rechnungen/einstellungen', { variant: 'de', taxMode: 'rate', taxRate: 0 }, T)).status).toBe(400);
  const es = await call(C + 'orga/rechnungen/einstellungen', { variant: 'en-US', taxMode: 'rate', taxRate: 7, dueDays: 10 }, T); expect(es.data.error ?? '').toBe(''); expect(es.status).toBe(200);
  // ohne Empfängeranschrift keine Rechnung
  expect((await call(C + 'orga/rechnungen/erstellen', { registrationId: reg.registrationId, recipient: { name: 'X' } }, T)).status).toBe(400);
  // erstellen: Nummer, Betrag brutto/netto/Steuer, PDF
  const c1 = await call(C + 'orga/rechnungen/erstellen', reg, T);
  expect(c1.status).toBe(201);
  const year = new Date().getFullYear();
  expect(c1.data.number).toBe('RE-' + year + '-0001');
  const row = await env.DB.prepare('SELECT variant, total, data FROM invoices WHERE id = ?').bind(c1.data.id).first<{ variant: string; total: number; data: string }>();
  const snap = JSON.parse(row!.data);
  expect(row).toMatchObject({ variant: 'en-US', total: 2000 });
  expect(snap).toMatchObject({ number: c1.data.number, gross: 2000, net: 1869, tax: 131, taxRate: 7, ref: 'RG-0001' });
  expect(snap.lines.reduce((a: number, l: any) => a + l.total, 0)).toBe(2000);
  const pdf = await call(C + 'orga/rechnungen/' + c1.data.id + '/pdf', undefined, T);
  expect(pdf.status).toBe(200);
  expect(pdf.ct).toMatch(/application\/pdf/);
  expect(text(pdf.bytes!).startsWith('%PDF-1.4')).toBe(true);
  expect((await call(C + 'orga/rechnungen/' + c1.data.id + '/pdf')).status).toBe(401);
  // doppelt: nicht, und die Kandidatenliste ist leer
  expect((await call(C + 'orga/rechnungen/erstellen', reg, T)).status).toBe(409);
  ov = (await call(C + 'orga/rechnungen', undefined, T)).data;
  expect(ov.candidates).toHaveLength(0);
  expect(ov.invoices).toHaveLength(1);
  // zweite Anmeldung: nächste Nummer, fortlaufend
  const r2 = (await sign('b@example.org', 'Ben')).data;
  expect(r2.status).toBe('confirmed');
  ov = (await call(C + 'orga/rechnungen', undefined, T)).data;
  const c2 = await call(C + 'orga/rechnungen/erstellen', { registrationId: ov.candidates[0].id, variant: 'de', recipient: { name: 'Ben Gast', company: 'Spiele GmbH', address: 'Weg 3\n11111 Dorf', vatId: 'DE123456789' } }, T);
  expect(c2.data.number).toBe('RE-' + year + '-0002');
  // Storno: Gutschrift mit negativen Beträgen, Original bleibt, neue Rechnung danach möglich
  const st = await call(C + 'orga/rechnungen/' + c1.data.id + '/stornieren', {}, T);
  expect(st.status).toBe(201);
  expect(st.data.number).toBe('RE-' + year + '-0003');
  expect((await call(C + 'orga/rechnungen/' + c1.data.id + '/stornieren', {}, T)).status).toBe(409);
  expect((await call(C + 'orga/rechnungen/' + st.data.id + '/stornieren', {}, T)).status).toBe(409);
  const cred = await env.DB.prepare('SELECT kind, total, cancels_id, data FROM invoices WHERE id = ?').bind(st.data.id).first<any>();
  expect(cred).toMatchObject({ kind: 'cancellation', total: -2000, cancels_id: c1.data.id });
  expect(JSON.parse(cred.data)).toMatchObject({ gross: -2000, net: -1869, tax: -131, cancels: { number: c1.data.number } });
  expect((await env.DB.prepare('SELECT cancelled_by FROM invoices WHERE id = ?').bind(c1.data.id).first<any>()).cancelled_by).toBe(st.data.id);
  expect((await call(C + 'orga/rechnungen/erstellen', reg, T)).data.number).toBe('RE-' + year + '-0004');
  // Anmeldung löschen: Rechnungen bleiben erhalten (Aufbewahrung)
  const dl = await call(C + 'orga/anmeldung/reg/' + reg.registrationId + '/delete', { confirm: '1' }, T); expect(dl.data.error ?? '').toBe(''); expect(dl.status).toBe(200);
  expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM invoices').first<{ n: number }>())!.n).toBe(4);
  expect((await call(C + 'orga/rechnungen/' + c1.data.id + '/pdf', undefined, T)).status).toBe(200);
  // ausschalten: Adressen antworten nicht, Daten bleiben
  expect((await call(C + 'orga/module', { modules: { rechnung: false } }, T)).status).toBe(200);
  expect((await call(C + 'orga/rechnungen', undefined, T)).status).toBe(404);
  expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM invoices').first<{ n: number }>())!.n).toBe(4);
});
