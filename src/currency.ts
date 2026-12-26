import { AsyncLocalStorage } from 'node:async_hooks';
import type { Env } from './env';
import { ApiError } from './http';
import { land, runWithLand } from './land';

export type Currency = 'EUR' | 'CHF' | 'GBP' | 'USD';
export const CURRENCIES: Currency[] = ['EUR', 'CHF', 'USD', 'GBP'];
const valid = (v: unknown): v is Currency => CURRENCIES.includes(v as Currency);
// Worker-Isolate bearbeiten parallele Anfragen. Keine globale mutable Währung.
const context = new AsyncLocalStorage<Currency>();
export const currency = () => context.getStore() ?? 'EUR';
export const symbol = () => ({ EUR: '€', CHF: 'CHF', GBP: '£', USD: '$' })[currency()];
/** Betrag in der Schreibweise der Sprache: „42,00 €“, „€42.00“; Franken in der Schweiz „CHF 42.00“. */
export const moneyLocale = (lang: 'de' | 'en' = 'de') => lang === 'en' ? (land() === 'US' ? 'en-US' : 'en-GB') : currency() === 'CHF' ? 'de-CH' : 'de-DE';
export const money = (cents: number, lang: 'de' | 'en' = 'de') => (cents / 100).toLocaleString(moneyLocale(lang), { style: 'currency', currency: currency() });
export async function withCurrency<T>(env: Env, run: () => Promise<T>) {
  // Währung und Land des Veranstalters gelten für die ganze Anfrage – eine Abfrage für beides
  const { results } = await env.DB.prepare("SELECT key, value FROM settings WHERE key IN ('currency', 'land')").all<{ key: string; value: string }>();
  const get = (k: string) => { const v = results.find(r => r.key === k)?.value; return v ? JSON.parse(v) : undefined; };
  const code = get('currency');
  return runWithLand(get('land'), () => context.run(valid(code) ? code : 'EUR', run));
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
