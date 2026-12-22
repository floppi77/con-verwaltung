import { AsyncLocalStorage } from 'node:async_hooks';
import type { Env } from './env';
import { ApiError } from './http';

export type Currency = 'EUR' | 'GBP' | 'USD';
const valid = (v: unknown): v is Currency => v === 'EUR' || v === 'GBP' || v === 'USD';
// Worker-Isolate bearbeiten parallele Anfragen. Keine globale mutable Währung.
const context = new AsyncLocalStorage<Currency>();
export const currency = () => context.getStore() ?? 'EUR';
export const symbol = () => ({ EUR: '€', GBP: '£', USD: '$' })[currency()];
export async function withCurrency<T>(env: Env, run: () => Promise<T>) {
  const raw = await env.DB.prepare("SELECT value FROM settings WHERE key='currency'").first<string>('value');
  const code = raw ? JSON.parse(raw) : 'EUR';
  return context.run(valid(code) ? code : 'EUR', run);
}
export async function changeCurrency(env: Env, code: unknown) {
  if (!valid(code)) throw new ApiError(400, 'Unbekannte Währung.');
  const result = await env.DB.prepare(`INSERT INTO settings (key,value)
    SELECT 'currency', ?1 WHERE NOT EXISTS (SELECT 1 FROM settings WHERE key='currency_locked')
      OR ?1=COALESCE((SELECT value FROM settings WHERE key='currency'), '"EUR"')
    ON CONFLICT(key) DO UPDATE SET value=excluded.value`).bind(JSON.stringify(code)).run();
  if (!result.meta.changes) throw new ApiError(409, 'Die Währung ist gesperrt, weil bereits Zahlungen, Zahlungsunterlagen, Ausgaben oder Rechnungen angelegt wurden.');
  return code;
}
