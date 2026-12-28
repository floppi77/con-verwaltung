// Gewinn- und Verlustrechnung über alle Cons: Zeitraum, Teilzahlungen über den Jahreswechsel, Rückzahlungen, gelöschte Cons, Rechte.
import { expect, it } from 'vitest';
import { paymentParts } from '../src/geldfluss';
import { anmelden, C, call, con, DB, day } from './hilfen-anmeldung';

const ms = (d: string) => Date.parse(d + 'T12:00:00Z');
const e = (paid: number, d: string | null) => ({ registration_id: 'x', paid, paid_ms: d ? ms(d) : null, recorded_ms: ms('2026-06-01') });

it('Teilzahlungen zählen an ihrem Tag, Korrekturen nehmen von der letzten weg', () => {
  const parts = (amount: number, ...ev: ReturnType<typeof e>[]) => paymentParts(amount, ms('2026-02-01'), ev).map(p => [new Date(p.ms).toISOString().slice(0, 10), p.amount]);
  expect(parts(5000)).toEqual([['2026-02-01', 5000]]);
  expect(parts(5000, e(2000, '2025-12-20'), e(5000, '2026-01-10'))).toEqual([['2025-12-20', 2000], ['2026-01-10', 3000]]);
  expect(parts(3000, e(2000, '2025-12-20'), e(5000, '2026-01-10'), e(3000, '2026-01-10'))).toEqual([['2025-12-20', 2000], ['2026-01-10', 1000]]);
  expect(parts(2500, e(2500, '2025-12-20'), e(0, null), e(2500, '2026-01-10')), 'zurückgenommen und neu eingetragen').toEqual([['2026-01-10', 2500]]);
  expect(parts(2500, e(2500, '2025-12-20'), e(2500, '2026-01-02')), 'nur das Datum geändert').toEqual([['2026-01-02', 2500]]);
  expect(parts(4000, e(2500, '2025-12-20')), 'Verlauf passt nicht zum Betrag').toEqual([['2026-02-01', 4000]]);
});

it('Kalenderjahr, Geschäftsjahr, je Con – auch gelöschte Cons, nur für Admins', async () => {
  const T = { token: await con({ admission: 'auto' }) };
  const rec = (id: string, conId: string, amount: number, paid: string, refund?: [string, number]) => DB().prepare(
    "INSERT INTO payment_records (id, con_id, con_name, ref, name, amount, paid_ms, refund_ms, refund_amount, created_ms, currency) VALUES (?, ?, ?, ?, 'N', ?, ?, ?, ?, 0, 'EUR')")
    .bind(id, conId, 'Alt ' + conId, id, amount, ms(paid), refund ? ms(refund[0]) : null, refund ? refund[1] : null).run();
  const cost = (id: string, conId: string, amount: number, paid: string, category = 'venue', cancelled = false) => DB().prepare(
    "INSERT INTO expenses (id, con_id, con_name, category, date, number, payee, note, amount, currency, paid_date, created_ms, cancelled_ms) VALUES (?, ?, ?, ?, '2024-01-01', ?, 'P', '', ?, 'EUR', ?, 0, ?)")
    .bind(id, conId, 'Alt ' + conId, category, id, amount, paid, cancelled ? 1 : null).run();
  await rec('a', 'x', 10000, '2023-11-20'); await rec('b', 'x', 5000, '2024-01-15', ['2024-02-01', 2000]); await rec('c', 'y', 4000, '2024-08-01');
  await cost('1', 'x', 7000, '2023-12-31'); await cost('2', 'x', 1000, '2024-01-01', 'food'); await cost('3', 'y', 6000, '2024-08-02'); await cost('4', 'y', 999, '', 'food'); await cost('5', 'y', 999, '2024-08-03', 'food', true);
  await DB().prepare("INSERT INTO con_kennzahlen (con_id, con_name, slug, first_day, last_day, updated_ms) VALUES ('x', 'X-Con', 'x', '2024-01-05', '2024-01-07', 0)").run();
  const get = async (q: string) => { const r = await call('admin/guv?' + q, undefined, T); expect(r.status, JSON.stringify(r.data)).toBe(200); return r.data.cons.map((c: any) => [c.name, c.paid, c.refunded, c.spent, c.byCategory]); };
  expect(await get('von=2023-01-01&bis=2023-12-31')).toEqual([['X-Con', 10000, 0, 7000, { venue: 7000 }]]);
  expect(await get('von=2024-01-01&bis=2024-12-31')).toEqual([['X-Con', 5000, 2000, 1000, { food: 1000 }], ['Alt y', 4000, 0, 6000, { venue: 6000 }]]);
  expect(await get('von=2023-07-01&bis=2024-06-30'), 'Geschäftsjahr').toEqual([['X-Con', 15000, 2000, 8000, { venue: 7000, food: 1000 }]]);
  expect(await get('von=2023-01-01&bis=2023-12-31&nach=con'), 'X-Con beginnt erst 2024').toEqual([]);
  expect(await get('von=2024-01-01&bis=2024-06-30&nach=con')).toEqual([['X-Con', 15000, 2000, 8000, { venue: 7000, food: 1000 }]]);

  // laufende Con: Zahlung im Verlauf, nach dem Löschen der Anmeldung dieselbe Summe (kein doppeltes Zählen)
  const a = await anmelden('anna@example.org'), list = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations;
  expect(a.data.status, JSON.stringify(a.data)).toBe('confirmed');
  const paid = await call(C + 'orga/anmeldung/reg/' + list[0].id, { paid: true }, T); expect(paid.status, JSON.stringify(paid.data)).toBe(200);
  const now = `von=${day(-1)}&bis=${day(1)}`;
  expect(await get(now)).toEqual([['Q', 2500, 0, 0, {}]]);
  const conId = (await DB().prepare("SELECT id FROM cons WHERE slug = 'qa-con'").first()).id;
  await rec(list[0].id, conId, 2500, day(0));
  expect(await get(now), 'aufbewahrte Zahlung nicht doppelt').toEqual([['Q', 2500, 0, 0, {}]]);

  for (const q of ['', 'von=2024-02-30&bis=2024-12-31', 'von=2024-12-31&bis=2024-01-01', 'von=x&bis=y']) expect((await call('admin/guv?' + q, undefined, T)).status, q).toBe(400);
  expect((await call('admin/guv?von=2024-01-01&bis=2024-12-31')).status).toBe(401);
  await DB().prepare("UPDATE expenses SET currency = 'GBP' WHERE id = '3'").run();
  expect((await call('admin/guv?von=2024-01-01&bis=2024-12-31', undefined, T)).status, 'gemischte Währungen').toBe(409);
});

it('Eine Con: alle Jahre zusammen, mit offenen Posten, gleich wie unter „Ausgaben“', async () => {
  const T = { token: (await call('admin/login', { username: 'admin', password: 'geheim-genug-123' })).data.token };
  await DB().prepare("UPDATE expenses SET currency = 'EUR'").run();
  const one = async (id: string) => { const r = await call('admin/guv?con=' + id, undefined, T); expect(r.status, JSON.stringify(r.data)).toBe(200); return r.data; };
  const x = await one('x');
  expect(x.cons).toMatchObject([{ name: 'X-Con', paid: 15000, refunded: 2000, spent: 8000, exists: false }]);
  expect(x).toMatchObject({ con: 'x', open: 0, outstanding: 0, flowFrom: '2023-11-20', flowTo: '2024-02-01' });
  expect(await one('y')).toMatchObject({ outstanding: 999, cons: [{ paid: 4000, spent: 6000 }] });
  expect(x.choice.map((c: any) => [c.name, c.exists])).toEqual([['Q', true], ['X-Con', false], ['Alt y', false]]);

  // laufende Con mit offener Anmeldung und unbezahlter Ausgabe: dieselben Zahlen wie in der Con unter „Ausgaben“
  await anmelden('offen@example.org');
  await call(C + 'orga/module', { modules: { ausgaben: true } }, T);
  for (const [number, amount, paidDate] of [['B1', 1234, ''], ['B2', 777, day(0)]]) expect((await call(C + 'orga/ausgaben', { category: 'food', date: day(0), number, payee: 'Markt', note: '', amount, paidDate }, T)).status).toBeLessThan(300);
  const id = x.choice[0].id, q = await one(id), sum = (await call(C + 'orga/ausgaben', undefined, T)).data.sum, c = q.cons[0] || { paid: 0, refunded: 0, spent: 0 };
  expect([c.paid, c.refunded, c.spent, q.open, q.outstanding]).toEqual([sum.paid, sum.refunded, sum.spent, sum.open, sum.outstanding]);
  expect(q.open).toBe(2500);
  expect((await call('admin/guv?con=gibtsnicht', undefined, T)).status).toBe(404);
  expect((await call('admin/guv?con=x')).status).toBe(401);
});
