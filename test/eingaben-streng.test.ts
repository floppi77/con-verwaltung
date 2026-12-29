// Falsche Typen und unmögliche Werte: Der Server weist sie ab, statt sie umzudeuten.
import { expect, it } from 'vitest';
import { C, DB, call } from './hilfen-anmeldung';
import { start } from './hilfen-steuer';

it('Kein „true“, kein „1e4“, keine Rückzahlung über 0, kein Jahr 1, keine Fragezeichen im PDF, kein doppelter Beleg', async () => {
  const { T, neu, tun } = await start(), a = await neu('a@example.org'), b = await neu('b@example.org'), stand = async (id: string) => await DB().prepare('SELECT paid_ms, paid_amount, refund_ms, refund_amount FROM registrations WHERE id = ?').bind(id).first();
  const leer = await stand(a);
  for (const paidAmount of [true, '1e4', '0x10', [100], {}, 1.5, -1, 0, '0', '12,50']) { const r = await tun(a, { paid: true, paidAmount }); expect([paidAmount, r.status]).toEqual([paidAmount, 400]); }
  expect(await stand(a)).toEqual(leer);
  expect((await tun(a, { paid: true, paidAmount: '11900' })).status).toBe(200); expect(await stand(a)).toMatchObject({ paid_amount: 11900 });
  await tun(b, { paid: true }); expect((await tun(b, { status: 'cancelled', notify: false })).status).toBe(200); const vor = await stand(b);
  for (const refundAmount of [0, '0', true, '1e1', 11901]) { const r = await tun(b, { refunded: true, refundAmount }); expect([refundAmount, r.status]).toEqual([refundAmount, 400]); }
  expect(await stand(b)).toEqual(vor); expect((await tun(b, { refunded: true, refundAmount: 100 })).status).toBe(200); expect(await stand(b)).toMatchObject({ refund_amount: 100 });
  const vorschau = (extra: object) => call(C + 'orga/rechnungen/vorschau', { registrationId: a, recipient: { name: 'Anna', address: 'Weg 2' }, ...extra }, T), pos = (x: object) => ({ items: [{ desc: 'Teilnahme', qty: 1, unit: 11900, rate: 19, ...x }] });
  for (const x of [{ qty: true }, { qty: '1e0' }, { unit: true }, { unit: '1.19e4' }, { qty: [1] }]) expect([x, (await vorschau(pos(x))).status]).toEqual([x, 400]);
  for (const x of [{ periodFrom: '0001-01-01' }, { periodFrom: '0000-01-01' }, { taxPoint: '1999-12-31' }, { periodTo: '9999-01-01' }, { periodTo: '2027-02-29' }]) expect([x, (await vorschau(x)).status]).toEqual([x, 400]);

  // Schriftzeichen, die das PDF nicht kennt: keine Rechnung mit Fragezeichen in Name oder Anschrift
  const mach = (recipient: object, pfad = 'erstellen') => call(C + 'orga/rechnungen/' + pfad, { registrationId: a, recipient }, T), n = async () => (await DB().prepare('SELECT COUNT(*) AS n FROM invoices').first()).n;
  for (const r of [{ name: '张伟 李明', address: 'Weg 2' }, { name: 'Anna', address: 'Улица 2' }, { name: 'Anna', company: 'Ελλάς', address: 'Weg 2' }]) for (const pfad of ['erstellen', 'vorschau']) { const x = await mach(r, pfad); expect([r, x.status]).toEqual([r, 400]); expect(x.data.error).toContain('beim Empfänger'); }
  expect((await mach({ name: '张伟', address: 'Weg 2' })).data.error).toContain('张 伟'); expect(await n()).toBe(0);
  const ok = await mach({ name: 'Łukasz Dvořák İpek', company: 'Müller & Söhne 🎲 “Größe”', address: 'Straße 1\n12345 Ort' }); expect(ok.status, JSON.stringify(ok.data)).toBe(201); expect(await n()).toBe(1);

  // Derselbe Ausgabenbeleg in anderer Schreibweise ist doppelt
  await call(C + 'orga/module', { modules: { ausgaben: true } }, T);
  const beleg = (payee: string, number: string) => call(C + 'orga/ausgaben', { category: 'materials', amount: 2380, payee, number, date: '2026-01-05', paidDate: '' }, T);
  const eins = await beleg('Müller & Söhne Straße', 'BA-1'); expect(eins.status, JSON.stringify(eins.data)).toBe(201);
  for (const [p, z] of [['MÜLLER & SÖHNE STRASSE', 'ba-1'], ['müller  & söhne straße', 'BA-1'], ['Mu\u0308ller & So\u0308hne Straße', 'BA-1']]) { const r = await beleg(p, z); expect([p, r.status, r.data.field]).toEqual([p, 409, 'number']); }
  expect((await beleg('MÜLLER & SÖHNE STRASSE', 'BA-2')).status).toBe(201); expect((await beleg('Muller & Sohne Strase', 'BA-1')).status).toBe(201);
  await call(C + 'orga/ausgaben/stornieren', { id: eins.data.id, reason: 'Test' }, T); expect((await beleg('MÜLLER & SÖHNE STRASSE', 'ba-1')).status).toBe(201);
}, 60_000);
