import { env as rawEnv, exports } from 'cloudflare:workers';
import type { Env } from '../src/env';
import { expect, it } from 'vitest';
import { A4, LETTER, Pdf, textWidth, wrap } from '../src/pdf';
import { renderInvoice, dateText, type Snapshot } from '../src/module/rechnung/layout';
import { cleanIban } from '../src/module/rechnung/rechnung';
import { checkCode } from '../src/module/rechnung/echtheit';

const env = rawEnv as unknown as Env;
const call = async (path: string, body?: unknown, o: { token?: string; reg?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + (10 + Math.floor(Math.random() * 200)) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.reg) headers['x-reg'] = o.reg;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, data: ct.includes('json') ? ((await r.json()) as any) : null, bytes: ct.includes('pdf') ? new Uint8Array(await r.arrayBuffer()) : null, ct };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
/** Die Automatik läuft im Hintergrund (waitUntil): kurz warten, bis sie fertig ist. */
const settle = (ms = 400) => new Promise(r => setTimeout(r, ms));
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

let ADMIN = '';
it('Rechnungen: Modul standardmäßig aus, Aussteller, Nummern, Doppelschutz, Storno, bleibt nach Löschen der Anmeldung', async () => {
  const T = { token: (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Rechnung', slug: 'rechnung', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' } })).data.token };
  ADMIN = T.token;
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
  expect((await call(C + 'orga/rechnungen/einstellungen', { variant: 'de', taxMode: 'rate', taxRate: '' }, T)).status).toBe(400); // 0 % geht (rechnung-nummern.test.ts)
  const es = await call(C + 'orga/rechnungen/einstellungen', { variant: 'en-US', taxMode: 'rate', taxRate: 7, dueDays: 10, gbpRate: 0.85, rateSource: 'Test', rateDate: day(0) }, T); expect(es.data.error ?? '').toBe(''); expect(es.status).toBe(200);
  // ohne Empfängeranschrift keine Rechnung
  expect((await call(C + 'orga/rechnungen/erstellen', { registrationId: reg.registrationId, recipient: { name: 'X' } }, T)).status).toBe(400);
  // Mehrere Vorschauen vor der ersten Rechnung verändern weder Nummernkreis noch Währungssperre.
  const preview = C + 'orga/rechnungen/vorschau';
  expect((await call(preview, reg)).status).toBe(401);
  expect((await call(preview, { ...reg, items: [{ desc: 'Zimmer', unit: 1, qty: 1, rate: 7 }] }, T)).status).toBe(400);
  for (const variant of ['de', 'en-GB', 'en-US']) {
    const items = Array.from({ length: 40 }, () => ({ desc: 'Testposition', qty: 1, unit: 50, rate: 19 }));
    const response = await call(preview, { ...reg, variant, items }, T);
    expect(response.status, JSON.stringify(response.data)).toBe(200);
    expect(response.ct).toContain('application/pdf');
    const pdf = text(response.bytes!);
    const encoded = (v: string) => Array.from(new TextEncoder().encode(v), b => b.toString(16).padStart(2, '0')).join('');
    const pages = pdf.match(/\/Type \/Page\b/g)!.length;
    expect(pages).toBeGreaterThan(1);
    expect(pdf.split(encoded(variant === 'de' ? 'VORSCHAU' : 'PREVIEW')).length - 1).toBe(pages);
    expect(pdf).toContain(encoded('Testposition'));
    expect(pdf).not.toContain('/ByteRange');
    expect(pdf).not.toContain(encoded('Check code:'));
    expect(pdf).not.toContain(encoded('Kontrollcode:'));
  }
  for (const table of ['invoices', 'invoice_files', 'invoice_counters'])
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM ' + table).first('n')).toBe(0);
  expect((await call('admin/me', undefined, T)).data.currencyLocked).toBe(false);
  // erstellen: Nummer, Betrag brutto/netto/Steuer, PDF
  const c1 = await call(C + 'orga/rechnungen/erstellen', reg, T);
  expect(c1.status).toBe(201);
  expect((await call('admin/currency', { currency: 'USD' }, T)).status).toBe(409);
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

it('Rechnung per Mail mit PDF, Rechnungsadresse im Formular, Automatik, Download durch die Person, Echtheitsprüfung, Signatur', async () => {
  const T = { token: ADMIN };
  expect((await call('cons', { name: 'Mail-Con', slug: 'mail-con', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' }, T)).status).toBe(201);
  const C = 'c/mail-con/';
  await call('cons/status', { slug: 'mail-con', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'MC', dayGuests: true, overnight: false, admission: 'orga', prices: { dayGuest: 1000 } }, T);
  await call(C + 'orga/module', { modules: { rechnung: true } }, T);
  expect((await call(C + 'orga/rechnungen/aussteller', { name: 'Verein e. V.', address: 'Weg 1\n12345 Ort', iban: 'DE89 3704 0044 0532 0130 00', bic: 'COBADEFFXXX', bank: 'Bank', taxNo: '12/345/678' }, T)).status).toBe(200);
  expect((await call(C + 'orga/rechnungen/einstellungen', { variant: 'de', taxMode: 'none', taxNote: 'Keine Umsatzsteuer nach § 19 UStG.', dueDays: 14, auto: 'confirm', approve: false, checked: true }, T)).status).toBe(200);
  // Formular kennt die Rechnungsadresse; Pflichtangaben
  expect((await call(C + 'anmeldung')).data.invoicing).toBe(true);
  const sign = (mail: string, billing?: unknown) => call(C + 'anmeldung', { inviteOk: false, email: mail, ...(billing === undefined ? {} : { billing }), persons: [{ firstName: 'Mia', lastName: 'Muster', stay: 'day', days: [day(30), day(31)] }] });
  expect((await sign('x@example.org', { want: true, name: 'Mia Muster' })).status).toBe(400); // Anschrift fehlt
  const a = await sign('a@example.org', { want: true, name: 'Mia Muster', company: 'Würfel GmbH', address: 'Lange Str. 1\n12345 Stadt', vatId: 'DE123456789' });
  const b = await sign('b@example.org'); // ohne Rechnungsadresse
  expect(a.data.status).toBe('pending');
  const mine = (await call(C + 'anmeldung/meine', undefined, { reg: a.data.token })).data;
  expect(mine.billing).toMatchObject({ name: 'Mia Muster', company: 'Würfel GmbH', vatId: 'DE123456789' });
  expect(mine.invoices).toEqual([]);
  // Änderung ohne „billing“ (alter Client) lässt die Adresse stehen
  const upd = await call(C + 'anmeldung/meine', { email: 'a@example.org', note: 'x', inviteOk: false, persons: mine.persons.map((p: any) => ({ ...p })) }, { reg: a.data.token });
  expect(upd.status).toBe(200);
  expect(upd.data.billing).toMatchObject({ name: 'Mia Muster' });
  // Automatik bei Zusage: mit Adresse → Rechnung (Mail klappt hier nicht, kein Versandweg), ohne Adresse → nichts
  const regs = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations;
  const idA = regs.find((r: any) => r.email === 'a@example.org').id, idB = regs.find((r: any) => r.email === 'b@example.org').id;
  expect((await call(C + 'orga/anmeldung/reg/' + idA, { status: 'confirmed', notify: false }, T)).status).toBe(200);
  expect((await call(C + 'orga/anmeldung/reg/' + idB, { status: 'confirmed', notify: false }, T)).status).toBe(200);
  await settle();
  let ov = (await call(C + 'orga/rechnungen', undefined, T)).data;
  expect(ov.invoices, 'ov').toHaveLength(1);
  expect(ov.invoices[0]).toMatchObject({ registrationId: idA, total: 2000, recipient: 'Würfel GmbH', sentMs: null });
  expect(ov.candidates.map((c: any) => c.id)).toEqual([idB]);
  expect(ov.fingerprint).toMatch(/^([0-9A-F]{4} ){15}[0-9A-F]{4}$/);
  // Person lädt ihre Rechnung selbst herunter; fremde Anmeldung nicht
  const inv = ov.invoices[0];
  const mine2 = (await call(C + 'anmeldung/meine', undefined, { reg: a.data.token })).data;
  expect(mine2.invoices, 'mine2').toHaveLength(1);
  const dl = await call(C + 'anmeldung/rechnung/' + inv.id, undefined, { reg: a.data.token });
  expect(dl.status).toBe(200);
  expect(dl.ct).toMatch(/pdf/);
  expect((await call(C + 'anmeldung/rechnung/' + inv.id, undefined, { reg: b.data.token })).status).toBe(404);
  expect((await call(C + 'anmeldung/rechnung/' + inv.id)).status).toBe(404);
  // PDF ist digital signiert: Signaturfeld, ByteRange, CMS
  const pdf = text(dl.bytes!);
  expect(pdf).toMatch(/\/SubFilter \/adbe\.pkcs7\.detached/);
  expect(pdf).toMatch(/\/ByteRange \[0 \d{10} \d{10} \d{10}\]/);
  expect(pdf).toMatch(/\/Contents <3082/); // DER-Folge (SEQUENCE) beginnt
  const m = /\/ByteRange \[0 (\d{10}) (\d{10}) (\d{10})\]/.exec(pdf)!;
  expect(Number(m[2]) + Number(m[3])).toBe(dl.bytes!.length);
  // Echtheitsprüfung: Kontrollcode aus dem Schnappschuss; falscher Code und geänderte Kontoverbindung fallen durch
  const row = await env.DB.prepare('SELECT number, data FROM invoices WHERE id = ?').bind(inv.id).first<{ number: string; data: string }>();
  const snap = JSON.parse(row!.data);
  const code = await checkCode(env, snap);
  expect(snap.currency).toBe('EUR');
  expect(await checkCode(env, { ...snap, currency: undefined })).toBe(code);
  expect(await checkCode(env, { ...snap, currency: 'USD' })).not.toBe(code);
  expect(await checkCode(env, { ...snap, currency: 'GBP' })).not.toBe(code);
  expect(code).toMatch(/^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/);
  const ok = await call('rechnung-pruefen?nr=' + row!.number + '&code=' + code);
  expect(ok.status).toBe(200);
  expect(ok.data).toMatchObject({ ok: true, iban: 'DE89 3704 0044 0532 0130 00', gross: 2000, cancelled: false });
  expect(ok.data.recipient).toBeUndefined(); // keine Empfängerdaten
  expect((await call('rechnung-pruefen?nr=' + row!.number + '&code=AAAA-AAAA-AAAA-AAAA')).status).toBe(404);
  expect((await call('rechnung-pruefen?nr=RE-1999-0001&code=' + code)).status).toBe(404);
  expect(await checkCode(env, { ...snap, issuer: { ...snap.issuer, iban: 'DE02 1203 0000 0000 2020 51' } })).not.toBe(code); // geänderte IBAN → anderer Code
  // Mail mit PDF (Demo-Postausgang hält Betreff, Text und Anhangname fest)
  const E = env as any; E.DEMO_MODE = '1';
  try {
    const sent = await call(C + 'orga/rechnungen/' + inv.id + '/senden', {}, T);
    expect(sent.status).toBe(200);
    expect(sent.data.to).toBe('a@example.org');
    const out = await env.DB.prepare('SELECT to_addr, subject, body FROM demo_outbox ORDER BY id DESC LIMIT 1').first<any>();
    expect(out.to_addr).toBe('a@example.org');
    expect(out.subject).toContain(row!.number);
    expect(out.body).toContain(code);
    expect(out.body).toContain('/rechnung-pruefen');
    expect(out.body).toContain('[Anhang: Rechnung-' + row!.number + '.pdf]');
    expect(out.body).toContain('Kontoverbindung');
  } finally { delete E.DEMO_MODE; }
  ov = (await call(C + 'orga/rechnungen', undefined, T)).data;
  expect(ov.invoices[0].sentTo).toBe('a@example.org');
  // Datenauskunft nennt Rechnungsadresse und Rechnung
  const rep = (await call(C + 'orga/anmeldung/reg/' + idA + '/auskunft', {}, T)).data.text as string;
  expect(rep).toContain('Rechnungsadresse: Würfel GmbH, Mia Muster, Lange Str. 1, 12345 Stadt, USt-IdNr. DE123456789');
  expect(rep).toContain('Rechnung: ' + row!.number);
  // „Daten nach der Con“ leert die Rechnungsadresse; die Rechnung bleibt
  await env.DB.prepare("UPDATE registrations SET billing = '' WHERE id = ?").bind(idA).run();
  // erneutes Zusagen erzeugt keine zweite Rechnung
  await call(C + 'orga/anmeldung/reg/' + idA, { status: 'waitlist', notify: false }, T);
  await call(C + 'orga/anmeldung/reg/' + idA, { status: 'confirmed', notify: false }, T);
  await settle();
  const fin = await call(C + 'orga/rechnungen', undefined, T);
  expect(fin.data.invoices, 'fin').toHaveLength(1);
});
