// Rückzahlungen passen zu Betrag und Tag des Eingangs, auch wenn ein Aufruf mehreres auf einmal ändert.
import { expect, it } from 'vitest';
import { C, DB, call } from './hilfen-anmeldung';
import { alt, start } from './hilfen-steuer';

it('Rückzahlung: nie mehr als der Eingang und nie vor ihm, auch wenn ein Aufruf alles auf einmal ändert', async () => {
  const { T, neu, tun } = await start(), a = await neu('a@example.org'), stand = async (id: string) => (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.find((x: any) => x.id === id);
  const alles = { status: 'cancelled', notify: false, paid: true, paidAmount: 11900, paidOn: alt + '-01-04', refunded: true, refundedOn: alt + '-01-04' };
  const zuviel = await tun(a, { ...alles, refundAmount: 23800 }); expect(zuviel.status).toBe(400); expect(zuviel.data.error).toMatch(/119,00\s€/); expect((await stand(a)).status).toBe('confirmed');
  const frueh = await tun(a, { ...alles, refundedOn: alt + '-01-03' }); expect(frueh.status).toBe(400); expect(frueh.data.error).toBe('Bitte prüf den Tag bei „Überwiesen am“: Die Rückzahlung kann nicht vor dem Zahlungseingang am 04.01.' + alt + ' liegen.');
  expect((await tun(a, { ...alles, refundAmount: 11900 })).status).toBe(200);
  // Den Eingang nachträglich hinter die Rückzahlung schieben: geht nicht
  expect((await tun(a, { paid: true, paidOn: alt + '-01-05' })).status).toBe(400); expect((await tun(a, { paid: true, paidOn: alt + '-01-02' })).status).toBe(200);
  // Zwei Raten: Bis zum Tag der Rückzahlung muss genug da gewesen sein
  const b = await neu('b@example.org'); await tun(b, { paid: true, paidAmount: 5000, paidOn: alt + '-02-01' }); await tun(b, { paid: true, paidAmount: 11900, paidOn: alt + '-03-01' }); await tun(b, { status: 'cancelled', notify: false });
  const knapp = await tun(b, { refunded: true, refundAmount: 5001, refundedOn: alt + '-02-15' }); expect(knapp.status).toBe(400); expect(knapp.data.error).toMatch(/Bis zum 15\.02\.\d{4} waren erst 50,00\s€ eingegangen/);
  expect((await tun(b, { refunded: true, refundAmount: 5000, refundedOn: alt + '-02-15' })).status).toBe(200); expect((await tun(b, { refunded: true, refundAmount: 11900, refundedOn: alt + '-03-01' })).status).toBe(200);
  // Wieder zugesagt und in demselben Aufruf neu bezahlt: Es zählt die neue Zahlung
  expect((await tun(b, { status: 'confirmed', notify: false, paid: true })).status).toBe(200);
  const reg = await DB().prepare('SELECT paid_ms, paid_amount, refund_ms FROM registrations WHERE id = ?').bind(b).first(); expect(reg).toMatchObject({ paid_amount: 11900, refund_ms: null }); expect(Date.now() - reg.paid_ms).toBeLessThan(60_000);
  // Zu viel Gezahltes: ebenfalls nicht vor dem Eingang
  const c = await neu('c@example.org'); await tun(c, { paid: true, paidAmount: 12900, paidOn: alt + '-05-02' });
  expect((await tun(c, { overRefund: 1000, refundedOn: alt + '-05-01' })).status).toBe(400); expect((await tun(c, { overRefund: 1000, refundedOn: alt + '-05-02' })).status).toBe(200);
}, 60_000);
