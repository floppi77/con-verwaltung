import { createHash, randomBytes } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
// @ts-expect-error – Browser-Modul ohne Typen
import { sha256Hex, sha256Plain } from '../public/pruefsumme.js';
// @ts-expect-error – Browser-Modul ohne Typen
import { keysOf } from '../public/kontoauszug.js';
const ref = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
afterEach(() => vi.unstubAllGlobals());

it('Eigene Prüfsumme: bekannte Werte und jede Länge rund um die Blockgrenzen stimmen mit der des Systems überein', () => {
  const t = (s: string) => sha256Plain(new TextEncoder().encode(s));
  expect(t('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  expect(t('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  expect(t('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  for (let n = 0; n < 260; n++) { const b = new Uint8Array(randomBytes(n)); expect(sha256Plain(b), 'Länge ' + n).toBe(ref(b)); }
  const big = new Uint8Array(300_000).map((_, i) => (i * 31 + (i >> 8)) & 255); expect(sha256Plain(big)).toBe(ref(big));
});
it('Kontoabgleich ohne HTTPS (kein crypto.subtle): dieselben Schlüssel wie mit HTTPS', async () => {
  const e = [{ day: '2026-12-24', cents: 4200, purpose: 'DEMO-0042 Änne', name: 'Änne Ößer' }, { day: '2026-12-24', cents: 4200, purpose: 'DEMO-0042 Änne', name: 'Änne Ößer' }];
  const mit = await keysOf(e); vi.stubGlobal('crypto', { getRandomValues: (a: unknown) => a });
  expect(await keysOf(e)).toEqual(mit); expect(mit[0]).not.toBe(mit[1]); expect(await sha256Hex('abc')).toMatch(/^ba7816bf/);
});
