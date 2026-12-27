// Zahlung in Raten: Jeder Eingang zählt an seinem eigenen Tag. (Bis 0.86.3 landete alles am Tag der ersten Rate, bei Raten über den Jahreswechsel also im falschen Jahr.)
import { describe, expect, it } from 'vitest';
import { paymentParts } from '../src/geldfluss';

const T = (d: string) => Date.parse(d + 'T12:00:00Z'), A = T('2026-12-20'), B = T('2027-01-10'), C = T('2027-02-01');
const e = (paid: number, paid_ms: number | null, recorded_ms: number, received?: number) => ({ registration_id: 'r', paid, paid_ms, recorded_ms, details: received ? JSON.stringify({ method: '', reference: '', received }) : null }) as any;

describe('Raten', () => {
  it('zweite Rate zählt am Tag, an dem sie eingetragen wurde', () => {
    expect(paymentParts(5000, A, [e(2000, A, A), e(5000, A, B)])).toEqual([{ ms: A, amount: 2000 }, { ms: B, amount: 3000 }]);
  });
  it('„Eingegangen am“ geht vor', () => {
    expect(paymentParts(5000, A, [e(2000, A, B, A), e(5000, A, C, B)])).toEqual([{ ms: A, amount: 2000 }, { ms: B, amount: 3000 }]);
  });
  it('Drei Raten, danach eine Korrektur nach unten: gekürzt wird von hinten', () => {
    expect(paymentParts(4000, A, [e(1000, A, A), e(3000, A, B), e(6000, A, C), e(4000, A, C)])).toEqual([{ ms: A, amount: 1000 }, { ms: B, amount: 2000 }, { ms: C, amount: 1000 }]);
  });
  it('„Nicht mehr bezahlt“ und neu erfasst: nur die neue Zahlung zählt', () => {
    expect(paymentParts(2500, B, [e(2500, A, A), e(0, null, A), e(2500, B, B)])).toEqual([{ ms: B, amount: 2500 }]);
  });
  it('nur das Datum berichtigt', () => {
    expect(paymentParts(2500, B, [e(2500, A, A), e(2500, B, C, B)])).toEqual([{ ms: B, amount: 2500 }]);
  });
  it('Bestand aus der Zeit vor dem Zahlungsverlauf und unvollständiger Verlauf: Tag der Anmeldung', () => {
    expect(paymentParts(2500, A, [e(2500, A, C)])).toEqual([{ ms: A, amount: 2500 }]);
    expect(paymentParts(2500, A, [])).toEqual([{ ms: A, amount: 2500 }]);
    expect(paymentParts(2500, A, [e(1000, A, B)])).toEqual([{ ms: A, amount: 2500 }]);
  });
});
