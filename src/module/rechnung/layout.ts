/**
 * Rechnung als PDF: ein Aufbau für alle Wege (Ansehen, Drucken, Mailanhang), drei Ausführungen:
 *   de    – deutsche Rechnung (A4, Pflichtangaben nach § 14 UStG: Aussteller, Empfänger, Nummer, Datum, Leistungszeitraum, Steuer bzw. Hinweis)
 *   en-GB – englische Invoice für Großbritannien (A4, VAT-Wording, Datum „14 June 2027“)
 *   en-US – englische Invoice für die USA (Letter, „Bill To“, Datum „June 14, 2027“)
 * Gerendert wird immer aus dem gespeicherten Schnappschuss – eine ausgestellte Rechnung ändert sich nie.
 * Beträge folgen der gespeicherten Währung; Format und Wortlaut folgen der Ausführung.
 * Bezeichnungen, die vom Land des Ausstellers abhängen (UID-Nummer, MWST …), stehen in LAND_LABELS; ältere Schnappschüsse ohne `land` bleiben, wie sie waren.
 */
import { A4, LETTER, Pdf, type Page, textWidth, wrap } from '../../pdf';
import { qrMatrix } from '../../qr';
import { drawSlip, slipOf } from './zahlteil';

export type Variant = 'de' | 'en-GB' | 'en-US';
export const VARIANTS: Variant[] = ['de', 'en-GB', 'en-US'];
export interface Issuer { name: string; address: string; email: string; phone: string; website: string; taxNo: string; vatId: string; bank: string; iban: string; bic: string; footer: string;
  sortCode?: string; accountNo?: string; routing?: string }      // UK: Sort Code + Kontonummer; USA: Routing (ABA) + Kontonummer; nur wenn ausgefüllt
export interface Recipient { name: string; company: string; address: string; vatId: string; reference: string }
export interface InvLine { serviceDays?: string[]; rate?: number | null; net?: number; tax?: number; desc: string; qty: number; unit: number; total: number }
export interface Snapshot {
  land?: string;                                           // Land des Veranstalters beim Ausstellen (nur wenn ausdrücklich gewählt)
  addOn?: boolean;                                         // USA: Steuer aufgeschlagen – Einzelpreise und Positionsbeträge sind netto
  groups?: import('./tax').Group[];
  margin?: { rate: number; cover: number };                // Margenbesteuerung: Die Gruppe ohne Satz ist die Reiseleistung; cover = durch Einkauf gedeckt (nie auf der Rechnung)
  phase?: 'advance' | 'final' | 'regular'; advanceNumber?: string;
  taxPoint?: string; jurisdiction?: string; gbp?: { rate: number; source: string; date: string; amount: number };
  v: 1; currency?: import('../../currency').Currency; variant: Variant; kind: 'invoice' | 'cancellation'; number: string; issueDate: string; // JJJJ-MM-TT in der Zeitzone der Con
  conName: string; ref: string; periodFrom: string; periodTo: string; dueDate: string;
  issuer: Issuer; recipient: Recipient; lines: InvLine[];
  taxMode: 'none' | 'rate'; taxRate: number; taxNote: string; zeroNote?: string; // zeroNote: Grund für Leistungen mit 0 %
  gross: number; net: number; tax: number;                 // Cent; bei Stornorechnung negativ
  paid: { date: string; amount: number; parts?: { date: string; amount: number }[] } | null; // parts: mehrere Zahlungen mit ihrem Tag
           // schon bezahlt zur Zeit der Rechnung
  intro: string; outro: string; payInfo: string;           // Texte der Orga (Klartext)
  cancels?: { number: string; date: string };              // Stornorechnung: zu welcher Rechnung
  ways?: { names: string; only: boolean };                 // weitere Zahlungswege (PayPal, Wero …); only: keine Überweisung angeboten
  app?: string;                                            // Version der App beim Ausstellen (seit 0.98.6)
  sample?: boolean;                                        // Demo: Muster mit erfundenen Daten (Wasserzeichen „MUSTER“)
}

/** Satz zu PayPal, Wero und Co.: allein („Bitte zahlen Sie …“) oder als Ergänzung zur Überweisung. */
export function waysText(s: Snapshot): string {
  const w = s.ways!.names, d = dateText(s.dueDate || s.issueDate, s.variant);
  if (s.variant === 'de') return s.ways!.only ? 'Bitte zahlen Sie den Betrag bis zum ' + d + ' unter Angabe von „' + s.ref + '“ mit ' + w + '. Wie das geht, steht in der Zusage und unter „Meine Anmeldung“.' : 'Auch möglich: ' + w + '. Wie das geht, steht in der Zusage und unter „Meine Anmeldung“.';
  return s.ways!.only ? 'Please pay by ' + d + ' with ' + w + ', quoting “' + s.ref + '”. How to pay is explained in your confirmation and under “My registration”.' : 'Also possible: ' + w + '. How to pay is explained in your confirmation and under “My registration”.';
}

const LOCALE: Record<Variant, string> = { de: 'de-DE', 'en-GB': 'en-GB', 'en-US': 'en-US' };
export const localeOf = (s: Pick<Snapshot, 'variant' | 'land'>) => s.variant === 'de' && s.land === 'CH' ? 'de-CH' : LOCALE[s.variant];

const MONTH_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** JJJJ-MM-TT → Datum in der Schreibweise der Ausführung. */
export function dateText(iso: string, v: Variant): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); if (!m) return iso || '';
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return v === 'de' ? `${String(d).padStart(2, '0')}.${String(mo).padStart(2, '0')}.${y}` : v === 'en-GB' ? `${d} ${MONTH_EN[mo - 1]} ${y}` : `${MONTH_EN[mo - 1]} ${d}, ${y}`;
}
const period = (a: string, b: string, v: Variant) => !a ? '' : a === b || !b ? dateText(a, v) : dateText(a, v) + ' – ' + dateText(b, v);

interface Labels { invoice: string; credit: string; no: string; date: string; ref: string; period: string; due: string; over: string; customerVat: string; billTo: string;
  pos: string; desc: string; qty: string; unit: string; amount: string; net: string; tax: string; total: string; totalNet: string; paid: string; balance: string;
  page: string; subject: string; cancelOf: string; payBy: string; payByNoAcct: string; paidOn: string; bank: string; iban: string; bic: string; sortCode: string; accountNo: string; routing: string; taxNo: string; vatId: string; inclTax: string; creditNote: string; contact: string }
const L: Record<Variant, Labels> = {
  de: { invoice: 'Rechnung', credit: 'Stornorechnung', no: 'Rechnungsnummer', date: 'Rechnungsdatum', ref: 'Anmeldenummer', period: 'Leistungszeitraum', due: 'Zahlbar bis', customerVat: 'USt-IdNr. des Empfängers', billTo: '',
    pos: 'Pos.', desc: 'Beschreibung', qty: 'Menge', unit: 'Einzelpreis', amount: 'Betrag', net: 'Nettobetrag', tax: 'Umsatzsteuer {r} %', total: 'Gesamtbetrag', totalNet: 'Gesamtbetrag', paid: 'Bereits bezahlt', balance: 'Noch zu zahlen', over: 'Zu viel bezahlt',
    page: 'Seite {n} von {m}', subject: 'Teilnahme an „{c}“', cancelOf: 'Storno zu Rechnung {n} vom {d}. Der Betrag wird gutgeschrieben.', payBy: 'Bitte überweisen Sie den Betrag bis zum {d} unter Angabe von „{r}“ auf folgendes Konto:', payByNoAcct: 'Bitte überweisen Sie den Betrag bis zum {d} unter Angabe von „{r}“.',
    paidOn: 'Der Betrag wurde am {d} bezahlt. Vielen Dank!', bank: 'Bank', iban: 'IBAN', bic: 'BIC', sortCode: 'Sort Code', accountNo: 'Kontonummer', routing: 'Routing-Nr.', taxNo: 'Steuernummer', vatId: 'USt-IdNr.', inclTax: 'Alle Preise enthalten {r} % Umsatzsteuer.', creditNote: '', contact: 'Kontakt' },
  'en-GB': { invoice: 'Invoice', credit: 'Credit note', no: 'Invoice number', date: 'Invoice date', ref: 'Registration no.', period: 'Date of supply', due: 'Payment due', customerVat: 'Customer VAT no.', billTo: 'Bill to',
    pos: 'No.', desc: 'Description', qty: 'Qty', unit: 'Unit price', amount: 'Amount', net: 'Net amount', tax: 'VAT {r}%', total: 'Total (incl. VAT)', totalNet: 'Total', paid: 'Amount paid', balance: 'Balance due', over: 'Overpaid',
    page: 'Page {n} of {m}', subject: 'Participation in “{c}”', cancelOf: 'Credit note for invoice {n} dated {d}. The amount is credited.', payBy: 'Please pay by {d} by bank transfer, quoting “{r}”, to:', payByNoAcct: 'Please pay by {d} by bank transfer, quoting “{r}”.',
    paidOn: 'Paid in full on {d}. Thank you!', bank: 'Bank', iban: 'IBAN', bic: 'BIC/SWIFT', sortCode: 'Sort code', accountNo: 'Account no.', routing: 'Routing no.', taxNo: 'Tax reference', vatId: 'VAT reg. no.', inclTax: 'All prices include VAT at {r}%.', creditNote: '', contact: 'Contact' },
  'en-US': { invoice: 'Invoice', credit: 'Credit memo', no: 'Invoice #', date: 'Date', ref: 'Registration #', period: 'Service period', due: 'Due date', customerVat: 'Customer tax ID', billTo: 'Bill To',
    pos: '#', desc: 'Description', qty: 'Qty', unit: 'Rate', amount: 'Amount', net: 'Subtotal', tax: 'Tax {r}%', total: 'Total', totalNet: 'Total', paid: 'Amount paid', balance: 'Balance due', over: 'Overpaid',
    page: 'Page {n} of {m}', subject: 'Registration for “{c}”', cancelOf: 'Credit memo for invoice {n} dated {d}. The amount is credited.', payBy: 'Please pay by {d} by bank transfer, referencing “{r}”:', payByNoAcct: 'Please pay by {d} by bank transfer, referencing “{r}”.',
    paidOn: 'Paid in full on {d}. Thank you!', bank: 'Bank', iban: 'IBAN', bic: 'BIC/SWIFT', sortCode: 'Sort code', accountNo: 'Account #', routing: 'Routing #', taxNo: 'Tax ID', vatId: 'VAT ID', inclTax: 'All prices include tax at {r}%.', creditNote: '', contact: 'Contact' },
};
/** Andere Bezeichnungen je Land des Ausstellers (nur wo sie vom Standard der Ausführung abweichen). */
const LAND_LABELS: Record<string, Partial<Record<Variant, Partial<Labels>>>> = {
  AT: { de: { vatId: 'UID-Nummer', customerVat: 'UID-Nummer des Empfängers' }, 'en-GB': { vatId: 'VAT ID (UID)' }, 'en-US': { vatId: 'VAT ID (UID)' } },
  CH: { de: { tax: 'MWST {r} %', vatId: 'MWST-Nr.', customerVat: 'UID des Empfängers', inclTax: 'Alle Preise enthalten {r} % MWST.' }, 'en-GB': { vatId: 'VAT no. (UID)' }, 'en-US': { vatId: 'VAT no. (UID)', tax: 'VAT {r}%', inclTax: 'All prices include VAT at {r}%.' } },
  US: { 'en-US': { tax: 'Sales tax {r}%' }, 'en-GB': { tax: 'Sales tax {r}%', total: 'Total', taxNo: 'Tax ID' }, de: { tax: 'Sales Tax {r} %', vatId: 'Tax ID', taxNo: 'Tax ID' } },
};
const labelsOf = (s: Pick<Snapshot, 'variant' | 'land'>): Labels => ({ ...L[s.variant], ...(LAND_LABELS[s.land || '']?.[s.variant] || {}) });
const fill = (s: string, o: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(o[k] ?? ''));

const M = 57;           // Seitenrand links und rechts (20 mm)
const GRAY = 0.45;

/** Angaben zur Echtheitsprüfung (kommen vom Server, nicht aus dem Schnappschuss): Adresse der Instanz und Kontrollcode. */
export type VerifyExt = { origin: string; code: string; preview?: false } | { preview: true };
/** Rechnung → PDF-Bytes (ohne Signatur). */
/** Lässt sich auf dieses Konto überweisen? Der Name der Bank allein genügt nicht. */
export const hasAccount = (i: Pick<Issuer, 'iban' | 'accountNo'>) => !!(i.iban || i.accountNo);
export const renderInvoice = (s: Snapshot, ext?: VerifyExt): Uint8Array => invoicePdf(s, ext).build();
/** Rechnung → PDF-Aufbau (zum Signieren oder Bauen). */
export function invoicePdf(s: Snapshot, ext?: VerifyExt): Pdf {
  const money = (c: number, v: Variant) => new Intl.NumberFormat(v === s.variant ? localeOf(s) : LOCALE[v], { style: 'currency', currency: s.currency ?? 'EUR' }).format(c / 100);
  const v = s.variant, t = labelsOf(s), size = v === 'en-US' ? LETTER : A4, W = size.w, H = size.h, R = W - M;
  const credit = s.kind === 'cancellation', rateText = (r: number) => String(r).replace('.', v === 'de' && s.land !== 'CH' ? ',' : '.');
  const title = credit ? t.credit : s.phase === 'advance' ? (v === 'de' ? 'Anzahlungsrechnung' : 'Advance invoice')
    : s.phase === 'final' ? (v === 'de' ? 'Schlussrechnung' : 'Final invoice') : t.invoice;
  const pdf = new Pdf(size, { title: title + ' ' + s.number, author: s.issuer.name, subject: fill(t.subject, { c: s.conName }) });
  const pages: Page[] = [];
  const addPage = () => {
    const p = pdf.addPage(); pages.push(p);
    if (ext?.preview) {
      const de = v === 'de';
      p.text(W / 2, H / 2 + 40, de ? 'ENTWURF' : 'DRAFT', { size: 88, bold: true, align: 'center', gray: 0.88 });
      const label = de ? 'VORSCHAU – keine gültige Rechnung – bitte nicht bezahlen' : 'PREVIEW – not a valid invoice – please do not pay';
      p.text(W / 2, 28, (s.sample ? (de ? 'MUSTER · ' : 'SAMPLE · ') : '') + label, { size: 9, bold: true, align: 'center', gray: 0.3 });
    } else if (s.sample) { // Muster: großes graues Wort hinter dem Inhalt und ein Hinweis oben auf jeder Seite
      p.text(W / 2, H / 2 + 40, 'MUSTER', { size: 120, bold: true, align: 'center', gray: 0.9 });
      p.text(W / 2, 28, v === 'de' ? 'MUSTER – Demo-Rechnung mit erfundenen Daten · keine echte Forderung · bitte nichts überweisen' : 'SAMPLE – demo invoice with made-up data · not a real claim · please do not pay', { size: 8, bold: true, align: 'center', gray: 0.35 });
    }
    return p;
  };
  let p = addPage();
  const FOOT = 92; // Platz für die Fußzeile

  /* ----- Kopf: Aussteller links, Titel rechts ----- */
  // Langer Name: erst kleiner, dann höchstens zwei Zeilen – nie in den Titel hinein
  const room = R - textWidth(title, 22, true) - M - 16;
  let ns = 14; while (ns > 9 && wrap(s.issuer.name, room, ns, true).length > (ns > 11 ? 1 : 2)) ns -= 0.5;
  const nameLines = wrap(s.issuer.name, room, ns, true);
  nameLines.forEach((ln, i) => p.text(M, 62 + i * (ns + 2), ln, { size: ns, bold: true }));
  let y = 78 + (nameLines.length - 1) * (ns + 2);
  for (const ln of wrap(s.issuer.address, 230, 9)) { p.text(M, y, ln, { size: 9, gray: GRAY }); y += 11.5; }
  p.text(R, 66, title, { size: 22, bold: true, align: 'right' });
  p.text(R, 84, s.number, { size: 11, align: 'right', gray: GRAY });

  /* ----- Empfängerfeld (DIN-5008-Lage) und Angaben rechts ----- */
  const top = 168;
  const small = [s.issuer.name, ...s.issuer.address.split('\n')].map(x => x.trim()).filter(Boolean).join(' · ');
  let tiny = 7; while (tiny > 5.5 && wrap(small, 250, tiny).length > 1) tiny -= 0.25; // die ganze Absenderzeile zeigen; reicht der Platz trotzdem nicht, endet sie ohne loses Trennzeichen
  p.text(M, top - 8, wrap(small, 250, tiny)[0].replace(/[\s·]+$/, ''), { size: tiny, gray: GRAY });
  p.line(M, top - 5, M + 250, top - 5, 0.3, 0.6);
  let ry = top + 8;
  if (t.billTo) { p.text(M, ry, t.billTo, { size: 8, gray: GRAY }); ry += 12; }
  for (const ln of [s.recipient.company, s.recipient.name, ...s.recipient.address.split('\n')].filter(x => x && x.trim()))
    for (const w of wrap(ln, 250, 10.5)) { p.text(M, ry, w, { size: 10.5 }); ry += 13.5; }
  const meta: [string, string][] = [[t.no, s.number], [t.date, dateText(s.issueDate, v)], [t.ref, s.ref], [t.period, period(s.periodFrom, s.periodTo, v)]];
  if (s.currency) meta.push([v === 'de' ? 'Währung' : 'Currency', s.currency]);
  if (s.dueDate && !credit && !(s.paid && s.paid.amount >= s.gross)) meta.push([t.due, dateText(s.dueDate, v)]);
  if (s.recipient.vatId) meta.push([t.customerVat, s.recipient.vatId]);
  if (s.recipient.reference) meta.push([v === 'de' ? 'Ihre Referenz' : 'Your reference', s.recipient.reference]);
  let my = top + 8;
  for (const [k, val] of meta) {
    if (!val) continue;
    p.text(330, my, k, { size: 8.5, gray: GRAY });
    const ls = wrap(val, R - 330, 9.5);
    ls.forEach((l, i) => p.text(330, my + 11.5 + i * 12, l, { size: 9.5 }));
    my += 11.5 + ls.length * 12 + 3;
  }

  /* ----- Betreff und Einleitung ----- */
  y = Math.max(ry, my) + 30;
  p.text(M, y, credit ? title + ' ' + s.number : fill(t.subject, { c: s.conName }), { size: 12, bold: true }); y += 8;
  const body = (text: string, gray = 0) => { for (const ln of wrap(text, R - M, 9.5)) { y += 12.5; ensure(14); p.text(M, y, ln, { size: 9.5, gray }); } y += 3; };
  function ensure(space: number) {
    if (y + space <= H - FOOT) return;
    p = addPage(); y = 70;
    p.text(M, 40, title + ' ' + s.number, { size: 10, bold: true }); p.text(R, 40, s.issuer.name, { size: 9, align: 'right', gray: GRAY });
    p.line(M, 48, R, 48, 0.4, 0.7);
    if (stage === 'table') tableHead();
  }
  let stage: 'head' | 'table' | 'tail' = 'head';
  if (credit && s.cancels) body(fill(t.cancelOf, { n: s.cancels.number, d: dateText(s.cancels.date, v) }));
  if (s.taxPoint) body((v === 'de' ? 'Steuerzeitpunkt ' : 'Tax point ') + dateText(s.taxPoint,v));
  if (s.jurisdiction) body(s.jurisdiction);
  if (s.intro) body(s.intro);

  /* ----- Positionen ----- */
  const cPos = M + 4, cDesc = M + 30, cQty = R - 190, cUnit = R - 100, cAmt = R - 4;
  function tableHead() {
    y += 14; p.rect(M, y - 11, R - M, 17, 0.92);
    p.text(cPos, y, t.pos, { size: 8.5, bold: true }); p.text(cDesc, y, t.desc, { size: 8.5, bold: true });
    p.text(cQty, y, t.qty, { size: 8.5, bold: true, align: 'right' }); p.text(cUnit, y, t.unit, { size: 8.5, bold: true, align: 'right' }); p.text(cAmt, y, t.amount, { size: 8.5, bold: true, align: 'right' });
    y += 6;
  }
  y += 10; stage = 'table'; tableHead();
  s.lines.forEach((l, i) => {
    const ls = wrap(l.desc, cQty - 52 - cDesc, 9.5);
    if (l.serviceDays?.length) {
      const days = l.serviceDays;
      const spans: string[] = [];
      for (let j = 0; j < days.length; j++) {
        const first = days[j];
        while (j + 1 < days.length && Date.parse(days[j+1]) - Date.parse(days[j]) === 86400000) j++;
        spans.push(dateText(first,v) + (first === days[j] ? '' : ' – ' + dateText(days[j],v)));
      }
      ls.push(...wrap(spans.join(', '), cQty - 52 - cDesc, 9.5));
    }
    if (l.net !== undefined && l.rate != null && !s.addOn) {
      const detail = t.unit + ' (' + (v === 'de' ? 'netto' : 'net') + ') ' + money(l.net / l.qty,v) + ' · ' + t.net + ' ' + money(l.net,v);
      ls.push(...wrap(detail, cQty - 52 - cDesc, 9.5), ...wrap(fill(t.tax,{r:rateText(l.rate)}) + ' ' + money(l.tax!,v), cQty - 52 - cDesc, 9.5));
    }
    ensure(ls.length * 12 + 12);
    y += 13;
    p.text(cPos, y, String(i + 1), { size: 9.5 });
    ls.forEach((x, j) => p.text(cDesc, y + j * 12, x, { size: 9.5 }));
    p.text(cQty, y, String(l.qty), { size: 9.5, align: 'right' });
    p.text(cUnit, y, money(l.unit, v), { size: 9.5, align: 'right' });
    p.text(cAmt, y, money(l.total, v), { size: 9.5, align: 'right' });
    y += (ls.length - 1) * 12 + 5;
    p.line(M, y, R, y, 0.3, 0.8);
  });
  stage = 'tail';

  /* ----- Summen ----- */
  const sumRow = (label: string, amount: string, bold = false, ruled = false) => {
    ensure(20); y += 15;
    if (ruled) p.line(R - 230, y - 11, R, y - 11, 0.6, 0.2);
    p.text(R - 100, y, label, { size: bold ? 10.5 : 9.5, bold, align: 'right' }); p.text(cAmt, y, amount, { size: bold ? 10.5 : 9.5, bold, align: 'right' });
  };
  y += 4;
  if (s.taxMode === 'rate') {
    if (s.groups?.length) for (const g of s.groups) {
      if (s.margin && g.rate === null) { sumRow(v === 'de' ? 'Reiseleistungen' : 'Travel services', money(g.gross, v)); continue; }
      const rate = rateText(g.rate ?? 0);
      sumRow(t.net + ' (' + rate + (v === 'de' ? ' %)' : '%)'), money(g.net,v));
      sumRow(fill(t.tax,{r:rate}), money(g.tax,v));
    } else { sumRow(t.net, money(s.net, v)); sumRow(fill(t.tax, { r: rateText(s.taxRate) }), money(s.tax, v)); }
    sumRow(t.total, money(s.gross, v), true, true);
  } else sumRow(t.totalNet, money(s.gross, v), true, true);
  if (s.paid && !credit) { sumRow(t.paid, '−' + money(s.paid.amount, v).replace(/^-/, '')); s.paid.amount > s.gross ? sumRow(t.over, money(s.paid.amount - s.gross, v), true, true) : sumRow(t.balance, money(s.gross - s.paid.amount, v), true, true); }
  y += 6;
  if (s.gbp) body('VAT in GBP: ' + new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(s.gbp.amount/100)
    + ' · 1 ' + s.currency + ' = ' + s.gbp.rate + ' GBP · ' + s.gbp.date + ' · ' + s.gbp.source);
  if (s.taxMode === 'rate' && !s.groups) body(fill(t.inclTax, { r: rateText(s.taxRate) }), GRAY);
  if (s.groups && s.taxMode === 'rate' && !s.addOn) body(v === 'de' ? 'Einzelpreise und Positionsbeträge sind Bruttopreise.' : 'Unit prices and line amounts include tax.');
  if (s.zeroNote) body((v === 'de' ? 'Leistungen mit 0 %: ' : 'Items at 0%: ') + s.zeroNote);
  if (s.taxNote) body(s.taxNote);

  /* ----- Zahlung ----- */
  if (!credit) {
    y += 8;
    const paidFull = !!s.paid && s.paid.amount >= s.gross;
    if (paidFull && s.paid!.parts) {
      const all = s.paid!.parts.map(p => dateText(p.date, v) + ' (' + money(p.amount, v) + ')').join(', ');
      body(v === 'de' ? 'Der Betrag wurde in mehreren Zahlungen bezahlt: ' + all + '. Vielen Dank!' : 'Paid in several payments: ' + all + '. Thank you!');
      if (s.phase === 'advance' && !s.taxPoint) body(v === 'de' ? 'Steuerzeitpunkt ist für jede Zahlung ihr Eingangstag.' : 'The tax point of each payment is the date it was received.');
    } else if (paidFull) body(fill(t.paidOn, { d: dateText(s.paid!.date, v) }));
    else {
      const is = s.issuer, hasAcct = hasAccount(is);
      const only = !!s.ways?.only; // ohne Überweisung nennt die Rechnung kein Konto als Zahlungsweg
      body(only ? waysText(s) : fill(hasAcct ? t.payBy : t.payByNoAcct, { d: dateText(s.dueDate || s.issueDate, v), r: s.ref }));
      const rows: [string, string][] = [[t.bank, is.bank], [t.sortCode, is.sortCode || ''], [t.routing, is.routing || ''], [t.accountNo, is.accountNo || ''], [t.iban, is.iban], [t.bic, is.bic]];
      if (!only && hasAcct) for (const [k, val] of rows) if (val) { ensure(14); y += 12.5; p.text(M + 8, y, k, { size: 9.5, gray: GRAY }); p.text(M + 80, y, val, { size: 9.5, bold: k === t.iban || k === t.accountNo }); }
      y += 3;
      if (slipOf(s)) body(v === 'de' ? 'Der Zahlteil mit QR-Code steht auf der letzten Seite.' : 'The payment part with QR code is on the last page.');
      if (s.ways && !only) body(waysText(s));
    }
    if (s.payInfo) body(s.payInfo, GRAY);
  }
  if (s.outro) { y += 6; body(s.outro); }

  /* ----- Echtheit prüfen (Kontrollcode und QR-Code zur Prüfseite) ----- */
  if (ext && !ext.preview && ext.code) {
    const host = ext.origin.replace(/^https?:\/\//, '').replace(/\/$/, ''), qrUrl = ext.origin.replace(/\/$/, '') + '/rechnung-pruefen?nr=' + encodeURIComponent(s.number) + '&code=' + ext.code;
    const head = v === 'de' ? 'Echtheit prüfen' : 'Verify this invoice';
    const text = v === 'de'
      ? 'Vergleichen Sie Kontoverbindung und Betrag mit der echten Rechnung: Geben Sie auf ' + host + '/rechnung-pruefen die Rechnungsnummer und den Kontrollcode ein (Adresse bitte selbst eintippen). Hat sich die Kontoverbindung geändert, fragen Sie bitte immer telefonisch beim Aussteller nach.'
      : 'Check the bank details and amount against the genuine invoice: enter the invoice number and the check code at ' + host + '/rechnung-pruefen (please type the address yourself). If the bank details have changed, always confirm them with the issuer by phone.';
    const tl = wrap(text, R - M - 90, 7.5);
    ensure(Math.max(80, 36 + tl.length * 10)); y += 14;
    const bx = M, by = y, mx = qrMatrix(qrUrl), cell = Math.min(2.2, 70 / mx.length);
    p.rect(bx, by - 8, R - M, Math.max(78, 40 + tl.length * 10), 0.96);
    const q0 = bx + 6, q1 = by - 2;
    mx.forEach((row, ry) => { let x = 0; while (x < row.length) { if (!row[x]) { x++; continue; } let e = x; while (e < row.length && row[e]) e++; p.rect(q0 + x * cell, q1 + ry * cell, (e - x) * cell + 0.2, cell + 0.2, 0); x = e; } });
    const tx = bx + 6 + mx.length * cell + 12;
    p.text(tx, by + 4, head, { size: 8.5, bold: true });
    tl.forEach((l, i) => p.text(tx, by + 16 + i * 10, l, { size: 7.5, gray: 0.25 }));
    p.text(tx, by + 22 + tl.length * 10, (v === 'de' ? 'Kontrollcode: ' : 'Check code: ') + ext.code, { size: 9, bold: true });
    y = by + Math.max(78, 40 + tl.length * 10);
  }

  /* ----- Fußzeile je Seite ----- */
  // Drei Spalten mit höchstens fünf Zeilen: Langes wird erst umbrochen, dann kleiner, ragt aber nie in die Nachbarspalte oder in die Zeile darunter
  const col = (x: number, width: number, lines: string[], p2: Page) => {
    let size = 7.5, out: string[] = [];
    for (; size >= 5; size -= 0.5) { out = lines.filter(Boolean).flatMap(l => wrap(l, width, size)); if (out.length <= 5) break; }
    out.slice(0, 5).forEach((l, i) => p2.text(x, H - 62 + i * 9, l, { size, gray: GRAY }));
  };
  const ids = [s.issuer.taxNo ? t.taxNo + ': ' + s.issuer.taxNo : '', s.issuer.vatId ? t.vatId + ': ' + s.issuer.vatId : ''];
  const codes = [s.issuer.sortCode ? t.sortCode + ' ' + s.issuer.sortCode : '', s.issuer.routing ? t.routing + ' ' + s.issuer.routing : ''].filter(Boolean).join(' · '); // je Zeile nur so viel, wie in die schmale Spalte passt
  const bankLine = [s.issuer.bank, codes, s.issuer.accountNo ? t.accountNo + ' ' + s.issuer.accountNo : '', s.issuer.iban ? 'IBAN ' + s.issuer.iban : '', s.issuer.bic ? 'BIC ' + s.issuer.bic : ''];
  const footLine = (pg: Page) => { let size = 7.5; while (size > 5 && wrap(s.issuer.footer, R - M - 80, size).length > 1) size -= 0.5; pg.text(M, H - 14, wrap(s.issuer.footer, R - M - 80, size)[0], { size, gray: GRAY }); };
  pages.forEach((pg, i) => {
    pg.line(M, H - 72, R, H - 72, 0.4, 0.7);
    col(M, 160, [s.issuer.name, ...s.issuer.address.split('\n').slice(0, 3)], pg);
    col(M + 170, 150, [s.issuer.email, s.issuer.phone, s.issuer.website], pg);
    col(M + 330, R - M - 330, [...ids, ...bankLine], pg);
    if (s.issuer.footer) footLine(pg);
    if (pages.length > 1) pg.text(R, H - 14, fill(t.page, { n: i + 1, m: pages.length }), { size: 7.5, gray: GRAY, align: 'right' });
  });
  // Schweiz: Zahlteil mit Empfangsschein als eigene Seite (ohne Fußzeile); in Entwurf und Muster ohne lesbaren Code
  const slip = slipOf(s);
  if (slip) drawSlip(pdf.addPage(A4), s, slip, ext?.preview ? (v === 'de' ? 'ENTWURF' : 'DRAFT') : s.sample ? (v === 'de' ? 'MUSTER' : 'SAMPLE') : '');
  return pdf;
}
