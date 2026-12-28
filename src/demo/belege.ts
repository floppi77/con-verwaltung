// Demo: erfundene Belege zu den Ausgaben (PDF). Jeder Beleg entsteht aus der Ausgabe selbst: Empfänger, Nummer, Datum, Betrag und Steuer
// stimmen deshalb immer überein. Alles ist als MUSTER gekennzeichnet.
import { A4, Pdf, wrap } from '../pdf';
import { currency, money } from '../currency';

/** [Text, Betrag in Cent] */
export type ReceiptLine = [string, number];
export interface DemoReceipt { payee: string; number: string; date: string; amount: number; lines: ReceiptLine[]; kind?: 'invoice' | 'till' | 'trip' | 'tax'; open?: boolean }

/** Umsatzsteuer der erfundenen Betriebe. Ohne Eintrag: keine (Herberge, Versicherung, erstattete Fahrten). */
const RATE: Record<string, number> = { 'Druckerei Spielstein': 19, 'Spieleladen Würfelglück': 19, 'Hausservice Musterstadt': 19, 'Musterküche': 7, 'Bäckerei Musterkorn': 7, 'Bäckerei Krümelglück': 7 };
const FREE: Record<string, string> = { 'Muster-Assekuranz': 'Versicherungsteuer enthalten, keine Umsatzsteuer.' };
/** Enthaltene Steuer in Cent, kaufmännisch gerundet; nur in Euro, sonst passen die deutschen Sätze nicht. */
export const demoTax = (payee: string, amount: number) => currency() === 'EUR' && RATE[payee] ? Math.round(amount * RATE[payee] / (100 + RATE[payee])) : 0;

export function demoReceipt(r: DemoReceipt): Uint8Array {
  if (r.lines.reduce((s, l) => s + l[1], 0) !== r.amount) throw new Error('Demo-Beleg: Summe passt nicht zu ' + r.payee);
  const day = r.date.split('-').reverse().join('.'), rate = RATE[r.payee], tax = demoTax(r.payee, r.amount);
  const taxText = tax ? `darin ${rate} % Umsatzsteuer: ${money(tax)} (netto ${money(r.amount - tax)})` : FREE[r.payee] || 'Ohne Umsatzsteuer.';
  if (r.kind === 'till') { // schmaler Kassenbon ohne Nummer
    const w = 226, pdf = new Pdf({ w, h: 250 + r.lines.length * 16 }, { title: 'MUSTER: Kassenbon' }), p = pdf.addPage(), mid = w / 2; let y = 34;
    p.text(mid, y, r.payee, { size: 13, bold: true, align: 'center' }); p.text(mid, y += 16, 'Beispielgasse 5, 12345 Musterstadt', { size: 8, align: 'center' });
    p.text(mid, y += 20, 'TESTBELEG – MUSTER', { size: 9, bold: true, align: 'center' }); p.line(16, y += 12, w - 16, y);
    for (const [t, n] of r.lines) { p.text(16, y += 16, t, { size: 9 }); p.text(w - 16, y, money(n), { size: 9, align: 'right' }); }
    p.line(16, y += 10, w - 16, y); p.text(16, y += 20, 'SUMME', { size: 12, bold: true }); p.text(w - 16, y, money(r.amount), { size: 12, bold: true, align: 'right' });
    p.text(16, y += 16, 'Bar bezahlt', { size: 9 }); if (tax) { p.text(16, y += 18, `${rate} % MwSt.`, { size: 9 }); p.text(w - 16, y, money(tax), { size: 9, align: 'right' }); }
    p.line(16, y += 12, w - 16, y); p.text(mid, y += 18, 'Datum: ' + day, { size: 9, align: 'center' }); p.text(mid, y += 22, 'Vielen Dank für den Einkauf!', { size: 9, align: 'center' });
    return new Uint8Array(pdf.build());
  }
  const title = { invoice: 'Rechnung', trip: 'Fahrtkostenerstattung', tax: 'Zahlungsbeleg Umsatzsteuer' }[r.kind || 'invoice'];
  const pdf = new Pdf(A4, { title: 'MUSTER: ' + title }), p = pdf.addPage(), L = 56, R = 540; let y = 64;
  p.text(L, y, r.payee, { size: 16, bold: true }); p.text(R, y, 'MUSTER', { size: 16, bold: true, align: 'right', gray: 0.55 }); p.text(L, y += 16, 'Beispielstraße 3, 12345 Musterstadt', { size: 9, gray: 0.35 });
  p.line(L, y += 16, R, y); p.text(L, y += 34, r.kind === 'trip' ? 'Eingereicht bei' : r.kind === 'tax' ? 'Gezahlt von' : 'Rechnung an', { size: 9, gray: 0.35 });
  for (const t of ['MUSTER – Demo-Verein e. V.', 'Musterweg 1', '12345 Musterstadt']) p.text(L, y += 15, t, { size: 11 });
  p.text(R, y - 30, 'Datum: ' + day, { size: 11, align: 'right' }); p.text(R, y - 15, 'Nr.: ' + r.number, { size: 11, align: 'right' });
  p.text(L, y += 44, title, { size: 15, bold: true }); y += 12;
  for (const [t, n] of r.lines) { const rows = wrap(t, 370, 11); rows.forEach((x, i) => { p.text(L, y += i ? 14 : 20, x, { size: 11 }); if (!i) p.text(R, y, money(n), { size: 11, align: 'right' }); }); }
  p.line(L, y += 12, R, y); p.text(L, y += 22, r.kind === 'trip' ? 'Erstattet' : 'Gesamtbetrag', { size: 13, bold: true }); p.text(R, y, money(r.amount), { size: 13, bold: true, align: 'right' });
  if ((r.kind || 'invoice') === 'invoice') p.text(L, y += 18, taxText, { size: 10 });
  p.text(L, y += 34, r.open ? 'Zahlbar innerhalb von 14 Tagen.' : r.kind === 'trip' ? 'Betrag erhalten am ' + day + '.' : 'Bezahlt am ' + day + '.', { size: 11 });
  p.text(L, 800, 'MUSTER – Demodaten, erfundener Beleg. Kein Zahlungsnachweis.', { size: 9, gray: 0.35 });
  return new Uint8Array(pdf.build());
}
