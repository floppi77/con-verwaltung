// „Sensible Daten löschen“ nimmt den Tarif weg: Der Betrag je Person muss trotzdem stehen bleiben, auch mit festem Rabatt für den Zahlungsweg.
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { C, call, con, gast } from './hilfen-anmeldung';

const DB = () => (env as any).DB as D1Database;
const meine = async (t: string) => (await call(C + 'anmeldung/meine', undefined, { reg: t })).data;
it('Sensible Daten löschen: Betrag je Person bleibt, auch mit Tarif, Helfer und festem Rabatt', async () => {
  const token = await con({ payPaypal: true, paypalTo: 'VereinQ', prices: { dayGuest: 3333 }, tariffs: [{ label: 'Studierende', kind: 'percent', amount: 10, per: 'day', hint: '' }], wayDiscounts: { transfer: { kind: 'fixed', amount: 500 } } }), T = { token };
  const t = (await call(C + 'anmeldung')).data.tariffs[0].id, a = (await call(C + 'anmeldung', { email: 'anna@example.org', inviteOk: false, payWay: 'transfer', persons: [{ ...gast('Anna'), tariffId: t }, { ...gast('Ari'), tariffId: t }, gast('Alf')] })).data.token;
  const full = 3000 + 3000 + 3333 - 500; expect((await meine(a)).amount).toBe(full); // 3333 − 10 % = 3000 (gerundet)
  await call(C + 'orga/anmeldung/person/' + (await meine(a)).persons[0].id + '/helfer', { helper: true }, T); expect((await meine(a)).amount).toBe(3000 + 3333 - 500);
  expect((await call(C + 'orga/datenschutz/sensibel', { confirm: 'LÖSCHEN' }, T)).status).toBe(200);
  const m = await meine(a); expect(m).toMatchObject({ amount: 5833, linesMatch: true }); expect(m.persons.map((p: any) => p.cost.reduce((x: number, l: any) => x + l.sum, 0))).toEqual([0, 2763, 3070]);
  const c = (await DB().prepare('SELECT cost_kept FROM registrants ORDER BY sort').all<{ cost_kept: number }>()).results.map(x => x.cost_kept); expect(c).toEqual([3000, 2763, 3070]);
  await call(C + 'orga/anmeldung/person/' + m.persons[0].id + '/helfer', { helper: false }, T); expect((await meine(a)).amount).toBe(full);
}, 30_000);
