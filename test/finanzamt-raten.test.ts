// Listen fürs Finanzamt: Raten stehen an ihrem eigenen Tag, „ohne Rechnung“ zählt richtig.
import { expect, it } from 'vitest';
import { C, DB, call } from './hilfen-anmeldung';
import { Y, alt, start } from './hilfen-steuer';

it('Finanzamt: jede Rate an ihrem Tag, Summen gleich; „ohne Rechnung“ zählt Storniertes mit und voll Zurückgezahltes nicht', async () => {
  const { T, neu, tun } = await start(), a = await neu('a@example.org'), b = await neu('b@example.org');
  await tun(a, { paid: true, paidAmount: 5950, paidOn: alt + '-12-31' }); await tun(a, { paid: true, paidAmount: 11900, paidOn: Y + '-01-01' });
  const conId = (await DB().prepare('SELECT id FROM cons').first()).id, holen = async () => (await call('admin/finanzamt', { conId }, T)).data, zeilen = (t: string) => t.replace(/^\ufeff/, '').trim().split('\r\n').map(l => l.split(';'));
  let x = await holen(), z = zeilen(x.paymentsCsv); const sp = (n: string) => z[0].findIndex(h => h.startsWith(n));
  expect(z.slice(1).map(l => [l[sp('Bezahlt am')], l[sp('Betrag bezahlt')], l[sp('Saldo')], l[sp('Teilzahlung')]])).toEqual([['31.12.' + alt, '59,50', '59,50', '1 von 2'], ['01.01.' + Y, '59,50', '59,50', '2 von 2']]);
  const v = zeilen(x.eventsCsv), am = v[0].indexOf('Bezahlt am'), plus = v[0].indexOf('Zahlung Änderung'); expect(v.slice(1).map(l => [l[am], l[plus]])).toEqual([['31.12.' + alt, '59,50'], ['01.01.' + Y, '59,50']]); expect(v[2][v[0].indexOf('Art')]).toBe('Änderung');
  expect(x.sum).toMatchObject({ paid: 11900, noInvoiceCount: 1, noInvoice: 11900 });
  const r = await call(C + 'orga/rechnungen/erstellen', { registrationId: a, recipient: { name: 'Anna', address: 'Weg 2' } }, T); expect(r.status).toBe(201); expect((await holen()).sum).toMatchObject({ noInvoiceCount: 0, noInvoice: 0 });
  await call(C + 'orga/rechnungen/' + r.data.id + '/stornieren', {}, T); expect((await holen()).sum).toMatchObject({ noInvoiceCount: 1, noInvoice: 11900 });
  // Rückzahlung in einer eigenen Zeile, nach voller Rückzahlung fehlt keine Rechnung mehr
  await tun(a, { status: 'cancelled', notify: false }); await tun(a, { refunded: true, refundAmount: 4000 }); expect((await holen()).sum).toMatchObject({ noInvoiceCount: 1, noInvoice: 7900 });
  await tun(a, { refunded: true, refundAmount: 11900 }); x = await holen(); z = zeilen(x.paymentsCsv); expect(z).toHaveLength(4); expect([z[3][sp('Bezahlt am')], z[3][sp('Betrag zurückgezahlt')], z[3][sp('Saldo')]]).toEqual(['', '119,00', '-119,00']);
  expect(x.sum).toMatchObject({ noInvoiceCount: 0, noInvoice: 0, balance: 0 }); expect(zeilen(x.eventsCsv).slice(3).map(l => l[am])).toEqual(['', '']);
  // Eine Zahlung und Rückzahlung bleiben in einer Zeile
  await tun(b, { paid: true }); await tun(b, { status: 'cancelled', notify: false }); await tun(b, { refunded: true, refundAmount: 100 });
  expect(zeilen((await holen()).paymentsCsv).filter(l => l[sp('Betrag bezahlt')] === '119,00' && l[sp('Betrag zurückgezahlt')] === '1,00')).toHaveLength(1);
}, 60_000);
