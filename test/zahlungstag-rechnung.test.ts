// Rechnung, Rechnungsliste und Auswertung nennen dieselben Zahlungstage. Eine Berichtigung ist kein neuer Eingang, mehrere Raten sind keine Sammelzahlung.
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { collect, invoicesCsv } from '../src/finanzamt';
import { C, DB, call } from './hilfen-anmeldung';
import { Y, alt, start } from './hilfen-steuer';

it('Zahlungstag und Steuerzeitpunkt auf Anzahlungs-, Schluss- und normaler Rechnung', async () => {
  const { T, neu, tun } = await start(), D = (m: string) => alt + '-' + m; let n = 0;
  const reg = async (...schritte: object[]) => { const id = await neu('p' + ++n + '@example.org'); for (const s of schritte) { const r = await tun(id, s); expect(r.status, JSON.stringify(r.data)).toBe(200); } return id; };
  const beleg = async (id: string, advance = false) => { const r = await call(C + 'orga/rechnungen/erstellen', { registrationId: id, advance, ask: true, recipient: { name: 'Anna', address: 'Weg 2' } }, T); expect(r.status, JSON.stringify(r.data)).toBe(201);
    const s = JSON.parse((await DB().prepare('SELECT data FROM invoices WHERE id = ?').bind(r.data.id).first()).data); return { paid: s.paid, punkt: s.taxPoint, nr: s.number }; };
  const zahl = (paidAmount: number, paidOn?: string) => ({ paid: true, paidAmount, ...(paidOn ? { paidOn } : {}) });

  // Zu hoch eingetragen und berichtigt, mit und ohne genannten Tag: Es bleibt bei der einen Zahlung im August
  expect(await beleg(await reg(zahl(11900, D('08-03')), zahl(8900)), true)).toMatchObject({ paid: { date: D('08-03'), amount: 8900 }, punkt: D('08-03') });
  expect(await beleg(await reg(zahl(11900, D('08-03')), zahl(8900, Y + '-01-01')), true)).toMatchObject({ paid: { date: D('08-03'), amount: 8900 }, punkt: D('08-03') });
  // Zweite Rate ganz zurückgenommen
  expect(await beleg(await reg(zahl(5000, D('08-03')), zahl(8000, D('10-10')), zahl(5000)), true)).toMatchObject({ paid: { date: D('08-03'), amount: 5000 }, punkt: D('08-03') });
  // Tag berichtigt
  expect(await beleg(await reg(zahl(5000, D('08-03')), zahl(5000, D('09-04'))), true)).toMatchObject({ paid: { date: D('09-04'), amount: 5000 }, punkt: D('09-04') });
  // Zu viel gezahlt und zurücküberwiesen: Tag der Zahlung, nicht der Rückgabe
  expect((await beleg(await reg(zahl(15000, D('08-03')), { overRefund: 3100, refundedOn: D('11-11') }))).paid).toEqual({ date: D('08-03'), amount: 11900 });

  // Mehrere Raten: jede mit Betrag und Tag, auch rückwärts eingetragen; am selben Tag zusammen
  const zwei = { date: D('10-10'), amount: 8000, parts: [{ date: D('08-03'), amount: 5000 }, { date: D('10-10'), amount: 3000 }] };
  const x = await reg(zahl(5000, D('08-03')), zahl(8000, D('10-10'))), a = await beleg(x, true); expect([a.paid, a.punkt]).toEqual([zwei, '']);
  expect((await beleg(await reg(zahl(3000, D('10-10')), zahl(8000, D('08-03'))), true)).paid).toEqual(zwei);
  expect((await beleg(await reg(zahl(3000, D('10-10')), zahl(11900, D('10-10'))))).paid).toEqual({ date: D('10-10'), amount: 11900 });
  // Schlussrechnung: nur, was nach der Anzahlungsrechnung kam
  await tun(x, zahl(11900, D('12-12'))); const s = await beleg(x); expect(s.paid).toEqual({ date: D('12-12'), amount: 3900 });

  // Dieselben Tage in der Liste für die Steuer, und das PDF lässt sich mit mehreren Tagen erzeugen
  const de = (d: string) => d.split('-').reverse().join('.'), con = await DB().prepare('SELECT id FROM cons LIMIT 1').first(), zeilen = invoicesCsv(await collect(env as any, con.id)).split('\r\n');
  const felder = zeilen.find(z => z.includes(a.nr))!; expect(felder.split(de(D('08-03')) + ' / ' + de(D('10-10'))).length).toBe(3); // „Bezahlt am“ und „Steuerzeitpunkt“
}, 60_000);
