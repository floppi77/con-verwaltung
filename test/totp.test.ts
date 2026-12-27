import { expect, it } from 'vitest';
import { base32Decode, base32Encode, codeAt, otpauthUri, verifyCode } from '../src/totp';

const enc = new TextEncoder();
const rfc = enc.encode('12345678901234567890'); // RFC 6238, Anhang B (SHA1)

it('TOTP: RFC-6238-Testwerte (SHA1, 8 Ziffern) und 6-stellige Codes', async () => {
  const cases: [number, string][] = [[59, '94287082'], [1111111109, '07081804'], [1111111111, '14050471'], [1234567890, '89005924'], [2000000000, '69279037'], [20000000000, '65353130']];
  for (const [t, want] of cases) expect(await codeAt(rfc, Math.floor(t / 30), 8)).toBe(want);
  expect(await codeAt(rfc, Math.floor(59 / 30))).toBe('287082');
  expect(await codeAt(rfc, Math.floor(1111111109 / 30))).toBe('081804');
});

it('TOTP: Base32 hin und zurück, Fenster ±1, verbrauchte Schritte', async () => {
  const b32 = base32Encode(rfc);
  expect(b32).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  expect([...base32Decode(b32.toLowerCase().replace(/(.{4})/g, '$1 '))]).toEqual([...rfc]);
  const now = 1111111109 * 1000, step = Math.floor(1111111109 / 30);
  expect(await verifyCode(b32, '081804', now)).toBe(step);
  expect(await verifyCode(b32, '081 804', now + 30_000)).toBe(step);       // einen Schritt später noch gültig
  expect(await verifyCode(b32, '081804', now + 61_000)).toBeNull();        // zwei Schritte später nicht mehr
  expect(await verifyCode(b32, '081804', now, step)).toBeNull();           // schon benutzt
  expect(await verifyCode(b32, '12345', now)).toBeNull();
  expect(otpauthUri(b32, 'Spiele: Con')).toBe('otpauth://totp/Spiele%20%20Con:Admin?secret=' + b32 + '&issuer=Spiele%20%20Con');
});
