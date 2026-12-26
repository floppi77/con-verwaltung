/**
 * Schweizer QR-Rechnung: Zahlteil (148 × 105 mm) mit Empfangsschein (62 × 105 mm) nach den „Swiss Implementation Guidelines QR-bill“ 2.4 (SIX),
 * auf einer eigenen A4-Seite unten. Masse, Schriftgrade und Begriffe stehen dort in Kapitel 3 und Anhang D.
 * Bezahlt wird im E-Banking oder Mobile-Banking; ausgedruckt gelten die Vorgaben fürs Papier (perforiert oder abgetrennt).
 */
import { A4, type Page, wrap } from '../../pdf';
import { qrMatrix, swissCross } from '../../qr';
import { ibanText, swissParty, swissQrText } from '../../girocode';
import type { Snapshot } from './layout';

const mm = (v: number) => v * 72 / 25.4;
const DE = { pay: 'Zahlteil', receipt: 'Empfangsschein', to: 'Konto / Zahlbar an', info: 'Zusätzliche Informationen', by: 'Zahlbar durch', byBlank: 'Zahlbar durch (Name/Adresse)', cur: 'Währung', amount: 'Betrag', point: 'Annahmestelle', cut: 'Vor der Einzahlung abzutrennen', head: 'Zahlteil zu Rechnung {n}' };
const EN = { pay: 'Payment part', receipt: 'Receipt', to: 'Account / Payable to', info: 'Additional information', by: 'Payable by', byBlank: 'Payable by (name/address)', cur: 'Currency', amount: 'Amount', point: 'Acceptance point', cut: 'Separate before paying in', head: 'Payment part for invoice {n}' };

/** Angaben für den Zahlteil – null, wenn die Rechnung keinen bekommt (nicht CHF/EUR, keine Schweizer IBAN, Anschrift nicht lesbar, bezahlt, Storno). */
export function slipOf(s: Snapshot) {
  const open = s.gross - (s.paid?.amount ?? 0), cur = s.currency ?? 'EUR';
  if (s.kind !== 'invoice' || open <= 0 || s.ways?.only || (cur !== 'CHF' && s.land !== 'CH')) return null;
  const account = { holder: s.issuer.name, iban: s.issuer.iban.replace(/\s/g, ''), bic: '', address: s.issuer.address };
  const to = swissParty(account.holder, account.address), by = swissParty(s.recipient.company || s.recipient.name, s.recipient.address), msg = s.number + (s.ref ? ', ' + s.ref : '');
  const code = swissQrText(account, open, msg, cur, by);
  return code && to ? { code, to, by, msg, open, cur, iban: ibanText(account.iban) } : null;
}
const address = (p: { name: string; street: string; no: string; zip: string; town: string; country: string }) =>
  [p.name, [p.street, p.no].filter(Boolean).join(' '), (p.country === 'CH' || p.country === 'LI' ? '' : p.country + '-') + p.zip + ' ' + p.town].filter(Boolean);

/** Zahlteil auf eine leere A4-Seite zeichnen. blank: Muster/Entwurf – statt des Codes steht dort dieses Wort, damit niemand versehentlich bezahlt. */
export function drawSlip(p: Page, s: Snapshot, d: NonNullable<ReturnType<typeof slipOf>>, blank = '') {
  const t = s.variant === 'de' ? DE : EN, top = A4.h - mm(105), X = mm(62);
  p.text(mm(20), mm(20), t.head.replace('{n}', s.number), { size: 12, bold: true });
  p.text(A4.w / 2, top - 5, t.cut, { size: 8, align: 'center' });
  p.line(0, top, A4.w, top, 0.5); p.line(X, top, X, A4.h, 0.5);
  /** Überschrift und Werte untereinander; gibt die nächste Zeile zurück (in Punkten). */
  const block = (x: number, y: number, width: number, head: string, lines: string[], hs: number, vs: number, lead: number) => {
    p.text(x, y, head, { size: hs, bold: true }); y += lead;
    for (const l of lines) for (const w of wrap(l, width, vs)) { p.text(x, y, w, { size: vs }); y += lead; }
    return y + lead * 0.75;
  };
  /** Leeres Feld zum Ausfüllen: nur Eckmarken (0,75 pt). */
  const corners = (x: number, y: number, w: number, h: number) => { const k = mm(3);
    for (const [cx, dx] of [[x, 1], [x + w, -1]]) for (const [cy, dy] of [[y, 1], [y + h, -1]]) { p.line(cx, cy, cx + dx * k, cy, 0.75); p.line(cx, cy, cx, cy + dy * k, 0.75); } };
  const amount = Math.floor(d.open / 100).toString().replace(/\B(?=(\d{3})+$)/g, ' ') + '.' + String(d.open % 100).padStart(2, '0');

  // Empfangsschein
  p.text(mm(5), top + mm(5) + 8, t.receipt, { size: 11, bold: true });
  let y = block(mm(5), top + mm(12) + 5, mm(52), t.to, [d.iban, ...address(d.to)], 6, 8, 9);
  if (d.by) block(mm(5), y, mm(52), t.by, address(d.by), 6, 8, 9);
  else { p.text(mm(5), y, t.byBlank, { size: 6, bold: true }); corners(mm(5), y + 3, mm(52), mm(20)); }
  p.text(mm(5), top + mm(68) + 5, t.cur, { size: 6, bold: true }); p.text(mm(5), top + mm(68) + 15, d.cur, { size: 8 });
  p.text(mm(18), top + mm(68) + 5, t.amount, { size: 6, bold: true }); p.text(mm(18), top + mm(68) + 15, amount, { size: 8 });
  p.text(mm(57), top + mm(82) + 5, t.point, { size: 6, bold: true, align: 'right' });

  // Zahlteil
  p.text(X + mm(5), top + mm(5) + 8, t.pay, { size: 11, bold: true });
  const qx = X + mm(5), qy = top + mm(17), side = mm(46);
  if (blank) { p.rect(qx, qy, side, side, 0.92); p.text(qx + side / 2, qy + side / 2 + 5, blank, { size: 16, bold: true, align: 'center', gray: 0.5 }); }
  else {
    const m = qrMatrix(d.code), c = side / m.length;
    m.forEach((row, r) => { let x = 0; while (x < row.length) { if (!row[x]) { x++; continue; } let e = x; while (e < row.length && row[e]) e++; p.rect(qx + x * c, qy + r * c, (e - x) * c + 0.05, c + 0.05, 0); x = e; } });
    for (const [x, r, w, h, dark] of swissCross(m.length)) p.rect(qx + x * c, qy + r * c, w * c, h * c, dark ? 0 : 1);
  }
  p.text(X + mm(5), top + mm(68) + 6, t.cur, { size: 8, bold: true }); p.text(X + mm(5), top + mm(68) + 19, d.cur, { size: 10 });
  p.text(X + mm(19), top + mm(68) + 6, t.amount, { size: 8, bold: true }); p.text(X + mm(19), top + mm(68) + 19, amount, { size: 10 });
  const ix = X + mm(56), iw = mm(87);
  y = block(ix, top + mm(5) + 6, iw, t.to, [d.iban, ...address(d.to)], 8, 10, 11);
  y = block(ix, y, iw, t.info, [d.msg], 8, 10, 11);
  if (d.by) block(ix, y, iw, t.by, address(d.by), 8, 10, 11);
  else { p.text(ix, y, t.byBlank, { size: 8, bold: true }); corners(ix, y + 4, mm(65), mm(25)); }
}
