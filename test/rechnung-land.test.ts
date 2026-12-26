// Rechnungen, Preise und Konten je Land: Schweizer Zahlteil, Pflichtnummern des Ausstellers, aufgeschlagene US-Steuer (mit unabhängiger Gegenrechnung),
// Kontofelder für Großbritannien und die USA, Postanschrift in US-Einladungen.
import { expect, it } from 'vitest';
import { C, DB, anmelden, call, con, day } from './hilfen-anmeldung';
import { renderInvoice, type Snapshot } from '../src/module/rechnung/layout';
import { slipOf } from '../src/module/rechnung/zahlteil';
import { payCard } from '../src/girocode';
import { runWithLand } from '../src/land';
// @ts-ignore – Browser-Modul ohne Typen
import { rateText, taxOn, taxRateIn } from '../public/steuer.js';

const latin = (b: Uint8Array) => new TextDecoder('latin1').decode(b);
const hex = (v: string) => Array.from(v, c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
const has = (pdf: string, v: string) => pdf.includes(hex(v)) || pdf.includes(v);
const pages = (pdf: string) => pdf.match(/\/Type \/Page\b/g)!.length;
/** Steuer auf Papier: Betrag × Satz als Bruch mit großen Ganzzahlen, halbe Cent aufgerundet. */
const paper = (cents: number, rate: string) => { const [a, b = ''] = rate.split('.'), z = BigInt(cents) * BigInt(a + b), n = 100n * 10n ** BigInt(b.length); return Number(z / n + (z % n * 2n >= n ? 1n : 0n)); };

const snap = (o: Partial<Snapshot> = {}): Snapshot => ({ v: 1, variant: 'de', kind: 'invoice', land: 'CH', currency: 'CHF', number: 'RE-1', issueDate: '2027-06-14', conName: 'C', ref: 'B-0042', periodFrom: '2027-11-25', periodTo: '2027-11-28', dueDate: '2027-06-28',
  issuer: { name: 'Verein', address: 'Gasse 12a\n3011 Bern', email: '', phone: '', website: '', taxNo: '', vatId: 'CHE-1', bank: '', iban: 'CH93 0076 2011 6238 5295 7', bic: '', footer: '' }, recipient: { name: 'Zoe M', company: '', address: 'Rue du Lac 7\n1003 Lausanne', vatId: '', reference: '' },
  lines: [{ desc: 'Zimmer', qty: 1, unit: 135150, total: 135150, rate: 3.8 }], groups: [{ rate: 3.8, net: 130202, tax: 4948, gross: 135150 }], taxMode: 'rate', taxRate: 3.8, taxNote: '', gross: 135150, net: 130202, tax: 4948, paid: null, intro: '', outro: '', payInfo: '', ...o });

it('Schweizer Zahlteil: Inhalt nach SIX 2.4, eigene Seite, nur wenn er stimmt und noch etwas offen ist', () => {
  const s = slipOf(snap())!;
  expect(s.code.split('\n')).toEqual(['SPC', '0200', '1', 'CH9300762011623852957', 'S', 'Verein', 'Gasse', '12a', '3011', 'Bern', 'CH', '', '', '', '', '', '', '', '1351.50', 'CHF', 'S', 'Zoe M', 'Rue du Lac', '7', '1003', 'Lausanne', 'CH', 'NON', '', 'RE-1, B-0042', 'EPD']);
  expect(slipOf(snap({ paid: { date: '2027-06-01', amount: 35150 } }))!.code).toContain('\n1000.00\n');
  expect(slipOf(snap({ recipient: { ...snap().recipient, address: 'irgendwo' } }))!.code).toContain('\nCHF\n\n\n\n\n\n\n\nNON');
  for (const no of [{ paid: { date: '2027-06-01', amount: 135150 } }, { kind: 'cancellation' as const, gross: -135150 }, { land: 'DE', currency: 'EUR' as const }, { issuer: { ...snap().issuer, iban: 'DE89 3704 0044 0532 0130 00' } }, { issuer: { ...snap().issuer, address: 'Bern' } }]) {
    expect(slipOf(snap(no)), JSON.stringify(no)).toBeNull(); expect(pages(latin(renderInvoice(snap(no))))).toBe(1);
  }
  const pdf = latin(renderInvoice(snap())); expect(pages(pdf)).toBe(2);
  for (const t of ['Zahlteil', 'Empfangsschein', 'Konto / Zahlbar an', 'Zahlbar durch', 'Annahmestelle', '1 351.50', 'MWST-Nr.', 'MWST 3.8 %']) expect(has(pdf, t), t).toBe(true);
  // Entwurf: Seite ja, bezahlbarer Code nein (deutlich weniger Rechtecke)
  const draft = latin(renderInvoice(snap(), { preview: true })); expect(pages(draft)).toBe(2); expect(has(draft, 'ENTWURF')).toBe(true); expect(draft.split(' re f').length).toBeLessThan(pdf.split(' re f').length / 4);
});

it('Rechnungen ohne gespeichertes Land bleiben, wie sie waren', () => {
  const alt = { ...snap({ currency: 'EUR' }) }; delete alt.land;
  const pdf = latin(renderInvoice(alt)); expect(pages(pdf)).toBe(1); expect(has(pdf, 'MWST')).toBe(false);
  expect(latin(renderInvoice({ ...alt, land: 'DE' }))).toBe(pdf);
});

it('US-Steuer: Formel gegen Bruchrechnung auf Papier, Eingabe geprüft', () => {
  for (const [v, w] of [['', 0], ['8,875', 8.875], ['8.875 %', 8.875], [0, 0], ['25', 25], ['25.1', null], ['1.23456', null], ['-1', null], ['x', null]] as const) expect(taxRateIn(v), String(v)).toBe(w);
  let n = 0; for (const r of ['0.0001', '4', '6.25', '7.375', '8.875', '10.25', '13.0375', '24.9999', '25']) for (let c = 0; c < 1_000_000; c += 1 + (c * 7 + 13) % 977) { n++; if (taxOn(c, Number(r)) !== paper(c, r)) throw new Error(c + ' × ' + r + ': ' + taxOn(c, Number(r)) + ' statt ' + paper(c, r)); }
  expect(n).toBeGreaterThan(9000); expect(taxOn(-500, 8)).toBe(0);
  expect([rateText(8.875), rateText(8.875, true)]).toEqual(['8,875 %', '8.875%']);
});

it('Konten je Land: Sort Code, Routingnummer und Schweizer QR-Code auf der Zahlkarte', () => {
  const none = { payHolder: 'Club', payIban: '', payBic: '', payAddress: '', paySort: '', payRouting: '', payAccount: '' };
  expect(payCard({ ...none }, 100, 'X')).toBeNull();
  const gb = payCard({ ...none, paySort: '12-34-56', payAccount: '12345678' }, 100, 'X')!; expect(gb).toMatchObject({ iban: '', qr: '', swiss: false }); expect(JSON.stringify(gb.rows)).toMatch(/12-34-56.*12345678/);
  expect(JSON.stringify(payCard({ ...none, payRouting: '021000021', payAccount: '99887766' }, 100, 'X')!.rows)).toMatch(/021000021.*99887766/);
  expect(payCard({ ...none, payIban: 'CH93 0076 2011 6238 5295 7', payAddress: 'Gasse 1\n3011 Bern' }, 100, 'X')).toMatchObject({ swiss: true });
  expect(payCard({ ...none, payIban: 'DE89 3704 0044 0532 0130 00' }, 100, 'X')).toMatchObject({ swiss: false });
});

it('Über die Schnittstelle: Pflichtnummern je Land, US-Steuer von der Anmeldung bis zum Export, Postanschrift', async () => {
  const T = { token: await con({ prices: { dayGuest: 3333 } }) }, land = (l: string) => call('admin/land', { land: l }, T);
  await call(C + 'orga/module', { modules: { rechnung: true, zahlung: true, einladungen: true } }, T);
  const aussteller = (x: object = {}) => call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n3011 Bern', numberPrefix: 'RE-{JJJJ}-', ...x }, T);
  const cfg = (x: object = {}) => call(C + 'orga/rechnungen/einstellungen', { variant: 'de', taxMode: 'rate', taxRate: 8.1, dueDays: 14, auto: 'off', ...x }, T);
  const g = (n: string, days = 1) => ({ firstName: n, lastName: 'Test', stay: 'day', days: Array.from({ length: days }, (_, i) => day(30 + i)) });
  const liste = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[];
  const erstellen = (id: string, x: object = {}) => call(C + 'orga/rechnungen/erstellen', { registrationId: id, recipient: { name: 'Eva', address: 'Weg 2\n8000 Zürich' }, ...x }, T);
  expect((await anmelden('a@example.org', [g('Ana', 3)] as any)).status).toBe(201); // 99,99
  const a = (await liste())[0]; expect(a.amount).toBe(9999);

  // Ohne Registrierung keine Steuer ausweisen (CH, GB); deutsche Regel nur in Deutschland
  await land('CH'); expect((await aussteller()).status).toBe(200); expect((await cfg()).status).toBe(200);
  let r = await erstellen(a.id); expect(r.status).toBe(400); expect(r.data.error).toMatch(/Register der Steuerpflichtigen/);
  await land('GB'); r = await erstellen(a.id, { variant: 'en-GB' }); expect(r.status).toBe(400);
  await land('DE'); r = await erstellen(a.id); expect(r.status).toBe(400); expect(r.data.error).toMatch(/Steuernummer oder USt-IdNr/);
  await land('AT'); expect((await call(C + 'orga/rechnungen', undefined, T)).data.warnings && JSON.stringify((await call(C + "orga/rechnungen", undefined, T)).data.warnings)).toMatch(/UID-Nummer/);
  await land('CH'); expect((await cfg({ taxMode: 'none', basis: 'small' })).status).toBe(200); r = await erstellen(a.id); expect(r.status, JSON.stringify(r.data)).toBe(201);
  expect(JSON.parse(await DB().prepare('SELECT data FROM invoices WHERE id = ?').bind(r.data.id).first('data'))).toMatchObject({ land: 'CH', taxNote: '', gross: 9999, tax: 0 });

  // USA: Satz bei den Preisen eintragen – wirkt nur dort und nur auf neue Anmeldungen
  const set = async () => (await call(C + 'orga/anmeldung', undefined, T)).data.settings, save = async (x: object) => call(C + 'orga/anmeldung/einstellungen', { ...await set(), ...x }, T);
  expect((await save({ salesTax: '26' })).status).toBe(400);
  expect((await save({ salesTax: '8,875' })).status).toBe(200);
  expect((await call(C + 'anmeldung')).data.salesTax, 'Schweiz: kein Aufschlag').toBe(0);
  await land('US'); await save({ salesTax: '' }); expect((await save({ salesTax: '8,875' })).status).toBe(200);
  expect((await call(C + 'anmeldung')).data.salesTax).toBe(8.875);
  expect((await call(C + 'orga/rechnungen', undefined, T)).data.cfg).toMatchObject({ taxMode: 'rate', taxRate: 8.875 });
  expect((await cfg({ taxMode: 'none', variant: 'en-US' })).status).toBe(200); // der Satz lässt sich hier nicht abschalten
  expect((await call(C + 'orga/rechnungen', undefined, T)).data.cfg).toMatchObject({ taxMode: 'rate', taxRate: 8.875, variant: 'en-US' });

  // Zufällige Preise und Gruppen: je Person gerundet, Summe = Anmeldung = Rechnung = Export
  let seed = 41; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  const soll = new Map<string, { net: number; tax: number }>();
  for (let i = 0; i < 14; i++) {
    const price = 1 + rnd(20000), rate = ['8.875', '7', '6.25', '10.0375'][i % 4]; expect((await save({ prices: { ...(await set()).prices, dayGuest: price }, salesTax: rate })).status).toBe(200);
    const tage = Array.from({ length: 1 + rnd(3) }, () => 1 + rnd(3)), mail = 'u' + i + '@example.org', x = await anmelden(mail, tage.map((t, k) => g('P' + k, t)) as any); expect(x.status, JSON.stringify(x.data)).toBe(201);
    const net = tage.reduce((s, t) => s + t * price, 0), tax = tage.reduce((s, t) => s + paper(t * price, rate), 0); soll.set(mail, { net, tax });
    const reg = (await liste()).find(y => y.email === mail); expect(reg.amount, mail).toBe(net + tax);
    if (reg.status !== 'confirmed') await call(C + 'orga/anmeldung/entscheiden', { decision: 'zusage', ids: [reg.id], subject: 'Z', body: 'Hallo' }, T);
    r = await erstellen(reg.id); expect(r.status, JSON.stringify(r.data)).toBe(201);
    const s = JSON.parse(await DB().prepare('SELECT data FROM invoices WHERE id = ?').bind(r.data.id).first('data')) as Snapshot;
    expect(s).toMatchObject({ land: 'US', addOn: true, net, tax, gross: net + tax, taxRate: Number(rate) });
    expect(s.lines.reduce((n, l) => n + l.total, 0)).toBe(net); expect(s.lines.reduce((n, l) => n + (l.tax ?? 0), 0)).toBe(tax); expect(s.lines.every(l => (l.tax ?? 0) >= 0 && l.unit * l.qty === l.total)).toBe(true);
    const pdf = latin(renderInvoice(s)); expect(has(pdf, 'Sales tax ' + Number(rate) + '%')).toBe(true); expect(has(pdf, 'All prices include')).toBe(false);
  }
  const conId = await DB().prepare("SELECT id FROM cons WHERE slug = 'qa-con'").first('id'), ex = (await call('admin/finanzamt', { conId }, T)).data;
  // Positionen-Export: Brutto je Rechnung = Betrag der Anmeldung (Netto + Steuer), Betrag im Export mit Punkt oder Komma
  const rows = String(ex.positionsCsv).replace(/^\uFEFF/, '').trim().split(/\r?\n/).slice(1).map(l => l.split(/[;,](?=(?:[^"]*"[^"]*")*[^"]*$)/).map(x => x.replace(/^"|"$/g, ''))), cent = (t: string) => Math.round(Number(t.replace(',', '.')) * 100);
  for (const x of await liste()) { const no = await DB().prepare("SELECT number FROM invoices WHERE registration_id = ? AND kind = 'invoice'").bind(x.id).first('number'), mine = rows.filter(l => l[0] === no);
    expect(mine.length, no).toBeGreaterThan(0); expect(mine.reduce((n, l) => n + cent(l[8]), 0), no).toBe(x.amount); const w = soll.get(x.email); if (w) expect(mine.reduce((n, l) => n + cent(l[7]), 0), no).toBe(w.tax); }
  // Fester Betrag: nichts kommt oben drauf, die Steuer steckt darin. Anzahlung und Schlussrechnung ergeben zusammen genau den Betrag.
  const invoiceOf = async (id: string) => (await DB().prepare("SELECT id, data FROM invoices WHERE registration_id = ? ORDER BY issued_ms DESC, rowid DESC").bind(id).all()).results.map((x: any) => ({ id: x.id, s: JSON.parse(x.data) as Snapshot }));
  const one = (await liste()).find(y => y.email === 'u0@example.org'), two = (await liste()).find(y => y.email === 'u1@example.org');
  for (const x of [one, two]) { const d = await call(C + 'orga/rechnungen/' + (await invoiceOf(x.id))[0].id + '/stornieren', {}, T); expect(d.status, JSON.stringify(d.data)).toBeLessThan(300); }
  expect((await call(C + 'orga/anmeldung/reg/' + one.id, { amountOverride: 10000 }, T)).status).toBe(200); r = await erstellen(one.id); expect(r.status, JSON.stringify(r.data)).toBe(201);
  const fest = (await invoiceOf(one.id)).find((x: any) => x.id === r.data.id)!.s; expect(fest.addOn).toBeUndefined(); expect(fest.gross).toBe(10000); expect(fest.net + fest.tax).toBe(10000);
  expect((await call(C + 'orga/anmeldung/reg/' + two.id, { paid: true, paidAmount: 77 }, T)).status).toBe(200);
  const an = await erstellen(two.id, { advance: true }); expect(an.status, JSON.stringify(an.data)).toBe(201); const zu = await erstellen(two.id); expect(zu.status, JSON.stringify(zu.data)).toBe(201);
  const teile = (await DB().prepare('SELECT data FROM invoices WHERE id IN (?, ?)').bind(an.data.id, zu.data.id).all()).results.map((x: any) => JSON.parse(x.data) as Snapshot); expect(teile.map((t: any) => t.gross).sort((p: number, q: number) => p - q)).toEqual([77, two.amount - 77].sort((p, q) => p - q)); for (const t of teile) expect(t.net + t.tax).toBe(t.gross);

  // Einladungen: ohne Postanschrift gehen in den USA keine Mails raus, mit Anschrift steht sie darin
  const v = () => call(C + 'orga/einladungen/vorschau', { subject: 'S', message: 'Hallo' }, T);
  expect((await v()).data.text).not.toContain('1 Main St'); await call('admin/land', { address: 'Club\n1 Main St\nSpringfield, IL 62701' }, T);
  expect((await v()).data.text.trim().endsWith('Club\n1 Main St\nSpringfield, IL 62701')).toBe(true);
}, 90000);
