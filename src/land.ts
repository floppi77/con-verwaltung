/*
 * Land des Veranstalters: gilt für die ganze Instanz und bestimmt Vorlagen, Hinweise, Rechnungen, Zahlungswege und Fristen.
 * Unabhängig von der Sprache. Ohne eigene Wahl: Deutschland (Stand aller Instanzen vor 0.92). Die Regeln stehen in public/laender.js.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Env } from './env';
import { ApiError } from './http';
// @ts-ignore – reines JavaScript-Modul, gemeinsam mit der Oberfläche
import { LAENDER, LAND, landCode } from '../public/laender.js';

export type Land = 'DE' | 'AT' | 'CH' | 'GB' | 'US' | 'XX';
export interface LandRules {
  name: string; currency: string; paper: 'A4' | 'Letter'; money: string; pay: 'iban' | 'uk' | 'us' | 'all'; office: string;
  page: string; pageMust: boolean; pageLaw: string; pageHelp: string; pageNeeds: string; replyDays: number; withdraw: string;
  keepYears: number; keepText: string; prefix: string; cash: string; datev: boolean; mailAddress?: boolean; minAge?: number;
  tax: { name: string; rate: number; rates: string; small: string; smallNote: string; smallNoteEn: string };
  travel: { law: string; short: string; occasional: string; nonprofit: string; closed: string };
}
// Wie bei der Währung: je Anfrage, keine globale Variable (Worker-Isolate bearbeiten parallele Anfragen)
const context = new AsyncLocalStorage<{ code: Land; chosen: boolean }>();
export const land = (): Land => context.getStore()?.code ?? 'DE';
/** Format für Datum und Uhrzeit: deutsch, britisch oder – mit Land USA – amerikanisch. */
export const dateLocale = (lang: 'de' | 'en' = 'de'): string => lang === 'en' ? (land() === 'US' ? 'en-US' : 'en-GB') : 'de-DE';
/** Hat der Admin das Land ausdrücklich gewählt? (Bestand ohne Wahl: Deutschland als Vorgabe) */
export const landChosen = (): boolean => context.getStore()?.chosen ?? false;
export const rules = (code: Land = land()): LandRules => (LAND as unknown as Record<string, LandRules>)[code];
export const runWithLand = <T>(code: unknown, run: () => T): T => context.run({ code: landCode(code) as Land, chosen: LAENDER.includes(code as string) }, run);

export async function saveLand(env: Env, code: unknown): Promise<Land> {
  if (typeof code !== 'string' || !LAENDER.includes(code)) throw new ApiError(400, 'Bitte ein Land aus der Liste wählen.');
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('land', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(code)).run();
  return code as Land;
}

/** Postanschrift für Einladungs-Mails (in den USA Pflicht, sonst freiwillig). */
export async function postalAddress(env: Env): Promise<string> {
  const v = await env.DB.prepare("SELECT value FROM settings WHERE key = 'postanschrift'").first<string>('value').catch(() => null);
  try { const s = v ? JSON.parse(v) : ''; return typeof s === 'string' ? s : ''; } catch { return ''; }
}
/** Darf ohne Postanschrift nicht verschickt werden? (USA: CAN-SPAM Act verlangt sie in Werbemails) */
export const addressMissing = async (env: Env) => !!rules().mailAddress && !(await postalAddress(env));
export async function savePostalAddress(env: Env, v: unknown): Promise<string> {
  const s = typeof v === 'string' ? v.replace(/\r\n?/g, '\n').split('\n').map(x => x.trim()).filter(Boolean).join('\n') : '';
  if (s.length > 300) throw new ApiError(400, 'Die Postanschrift ist zu lang (höchstens 300 Zeichen).');
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('postanschrift', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(s)).run();
  return s;
}
