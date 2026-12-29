// Der Tag einer Zahlung ändert sich nur, wenn ihn jemand berichtigt. Rückzahlung, Storno und erneute Zusage lassen ihn stehen.
import { describe, expect, it } from 'vitest';
import { paymentParts } from '../src/geldfluss';
import { DB } from './hilfen-anmeldung';
import { Y, alt, satz, start } from './hilfen-steuer';

const T = (d: string) => Date.parse(d + 'T12:00:00Z'), DEZ = T('2025-12-30'), APR = T('2026-04-04'), MAI = T('2026-05-05');
const e = (paid: number, paid_ms: number | null, recorded_ms: number, received?: number) => ({ registration_id: 'r', paid, paid_ms, recorded_ms, details: received ? JSON.stringify({ received }) : null }) as any;

describe('Verlauf lesen', () => {
  it('frühere Rate zurückgenommen, danach eine Rückzahlung vermerkt: Der Tag der übrigen Zahlung bleibt (Verläufe bis 0.98.8)', () => {
    const list = [e(14000, APR, APR, APR), e(23800, DEZ, APR, DEZ), e(14000, DEZ, APR), e(14000, DEZ, MAI)];
    expect(paymentParts(14000, DEZ, list)).toEqual([{ ms: APR, amount: 14000 }]);
  });
  it('ausdrücklich berichtigter Tag gilt', () => {
    expect(paymentParts(14000, DEZ, [e(14000, APR, APR, APR), e(14000, DEZ, MAI, DEZ)])).toEqual([{ ms: DEZ, amount: 14000 }]);
  });
});

const D = (m: string) => alt + '-' + m, vor = String(alt - 1) + '-12-30';
it('ganzer Ablauf: Rückzahlung, ihre Rücknahme und erneute Zusage verschieben keine Zahlung in ein anderes Jahr', async () => {
  const { neu, tun, euer } = await start(), id = await neu('a@example.org'), ok = async (b: object) => { const r = await tun(id, b); expect(r.status, JSON.stringify(r.data)).toBe(200); };
  const jahre = async () => [satz(await euer(alt - 1)), satz(await euer(alt)), satz(await euer(Y))], tag = async () => new Date((await DB().prepare('SELECT paid_ms FROM registrations WHERE id = ?').bind(id).first()).paid_ms).toISOString().slice(0, 10);
  await ok({ paid: true, paidAmount: 7000, paidOn: D('04-04') }); await ok({ paid: true, paidAmount: 11900, paidOn: vor }); expect(await tag()).toBe(vor);
  await ok({ paid: true, paidAmount: 7000 }); expect(await tag()).toBe(D('04-04')); // die Zahlung vom Dezember ist weg, also auch ihr Tag
  const soll = [[], [[19, 5882, 1118, 7000]], []]; expect(await jahre()).toEqual(soll);
  await ok({ status: 'cancelled', notify: false }); expect(await jahre()).toEqual(soll);
  await ok({ refunded: true, refundAmount: 3000, refundedOn: D('04-08') }); expect(await jahre()).toEqual([[], [[19, 3361, 639, 4000]], []]);
  await ok({ refunded: false }); expect(await jahre()).toEqual(soll);
  await ok({ refunded: true, refundAmount: 3000, refundedOn: D('04-08') }); await ok({ status: 'confirmed', notify: false }); expect((await jahre()).map(j => j.map((x: any) => x[3]))).toEqual([[], [4000], []]);
  await ok({ paid: true, paidAmount: 4000, paidOn: vor }); expect((await jahre()).map(j => j.reduce((a: number, x: any) => a + x[3], 0))).toEqual([4000, 0, 0]); // nur diese ausdrückliche Berichtigung verschiebt sie
  // Alles zurückgezahlt: Eingang und Rückzahlung bleiben im selben Jahr
  const b = await neu('b@example.org'); for (const x of [{ paid: true, paidAmount: 7000, paidOn: D('04-04') }, { paid: true, paidAmount: 11900, paidOn: vor }, { paid: true, paidAmount: 7000 }, { status: 'cancelled', notify: false }, { refunded: true, refundedOn: D('04-08') }]) expect((await tun(b, x)).status).toBe(200);
  expect((await jahre()).map(j => j.reduce((a: number, x: any) => a + x[3], 0))).toEqual([4000, 0, 0]);
}, 60_000);
