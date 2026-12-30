// Abgetrennte Rückzahlungen gehören zu ihrer Anmeldung: Solange es sie gibt, gelten sie nicht als gelöscht und lassen sich nicht löschen.
import { expect, it } from 'vitest';
import { C, DB, call, day } from './hilfen-anmeldung';
import { Y, alt, satz, start } from './hilfen-steuer';
// @ts-ignore – Text der Migration
import migration from '../migrations/0083_rueckzahlung_anmeldung.sql?raw';

it('Überzahlung zurück: kein „gelöscht“, kein Löschen, gleiche Steuer in beiden Jahren', async () => {
  const { T, neu, tun, euer } = await start(), get = async (p: string) => (await call(p, undefined, T)).data as any;
  const ok = async (id: string, b: object) => { const r = await tun(id, b); expect(r.status, JSON.stringify(r.data)).toBe(200); };
  const a = await neu('a@example.org'), b = await neu('b@example.org');
  await ok(a, { paid: true, paidAmount: 9000, paidOn: alt + '-11-20' }); await ok(a, { paid: true, paidAmount: 15000, paidOn: alt + '-12-20' });
  await ok(a, { overRefund: 3100, refundedOn: day(0) }); // 3.100 Cent stammen aus der zweiten Zahlung
  const stand = async () => [satz(await euer(alt)), satz(await euer(Y))], vorher = await stand();
  expect(vorher).toEqual([[[19, 12605, 2395, 15000]], [[19, -2605, -495, -3100]]]);

  const gruppe = async () => { const g = (await get('admin/finanzamt')).groups[0]; return [g.payments, g.sum, g.back]; }, conId = (await get('admin/finanzamt')).groups[0].conId;
  expect(await gruppe()).toEqual([1, 15000, 3100]);
  const liste = async () => { const x = (await call('admin/finanzamt', { conId }, T)).data as any; return [x.paymentsCsv.includes('gelöscht'), (x.paymentsCsv.match(/Platz zugesagt/g) || []).length]; };
  expect(await liste()).toEqual([false, 3]); // zwei Raten und der zurückgezahlte Teil
  // nicht unter „Zahlungsunterlagen“, und auch ein direkter Aufruf löscht nichts
  expect((await get('admin/zahlungen')).groups).toEqual([]);
  const weg = () => call('admin/zahlungen/loeschen', { conId, confirm: 'LÖSCHEN' }, T);
  expect((await weg()).data).toEqual({ ok: true, deleted: 0 }); expect(await stand()).toEqual(vorher);

  // Bestand vor 0.98.11: Die Migration ordnet über den Verwendungszweck zu
  await DB().prepare('UPDATE payment_records SET registration_id = NULL').run(); expect((await get('admin/zahlungen')).groups).toHaveLength(1);
  const update = String(migration).split(';').find(s => s.includes('UPDATE payment_records'))!.replace(/^\s*--.*$/gm, '');
  await DB().prepare(update).run(); expect((await get('admin/zahlungen')).groups).toEqual([]); expect(await DB().prepare('SELECT registration_id FROM payment_records').first('registration_id')).toBe(a);

  const del = async (id: string) => call(C + 'orga/anmeldung/reg/' + id + '/delete', { confirm: String(await DB().prepare('SELECT ref_no FROM registrations WHERE id = ?').bind(id).first('ref_no')) }, T);
  // Eine andere, gelöschte Anmeldung derselben Con: nur ihre Unterlagen lassen sich löschen
  await ok(b, { paid: true, paidOn: alt + '-10-01' }); expect((await del(b)).status).toBe(200);
  expect((await get('admin/zahlungen')).groups.map((g: any) => [g.count, g.sum])).toEqual([[1, 11900]]); expect(await gruppe()).toEqual([2, 26900, 3100]);
  const csv = (await call('admin/zahlungen/csv', { conId }, T)).data.csv as string; expect(csv.trim().split('\r\n')).toHaveLength(2);
  expect((await weg()).data).toEqual({ ok: true, deleted: 1 }); expect(await stand()).toEqual(vorher);

  // Ist die Anmeldung selbst gelöscht, gehören alle ihre Teile zu den Unterlagen und zählen als eine Anmeldung
  expect((await del(a)).status).toBe(200); expect(await stand()).toEqual(vorher);
  expect((await get('admin/zahlungen')).groups.map((g: any) => [g.count, g.sum])).toEqual([[2, 15000]]); expect(await gruppe()).toEqual([1, 15000, 3100]); expect((await liste())[0]).toBe(true);
  expect((await call(C + 'orga/anmeldung/papierkorb/' + a + '/zurueck', {}, T)).status).toBe(200); expect(await stand()).toEqual(vorher); expect((await get('admin/zahlungen')).groups).toEqual([]);
});
