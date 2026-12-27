/**
 * Echtheit einer Rechnung prüfen (Manipulationsschutz): Jede Rechnung trägt einen Kontrollcode, den nur diese Instanz berechnen kann
 * (HMAC über Rechnungsnummer, Betrag, Konto, Aussteller und Datum, Schlüssel aus dem Einrichtungscode). Auf der öffentlichen Prüfseite
 * gibt man Nummer und Code ein und sieht Konto und Betrag der echten Rechnung. Ändert jemand unterwegs die Kontoverbindung im PDF,
 * passt sie nicht mehr zur Prüfseite – und die digitale Signatur (signatur.ts) wird ungültig. Ohne den Code zeigt die Seite nichts.
 */
import type { Env } from '../../env';
import { ApiError, json } from '../../http';
import { attempt, checkLock, clientIp } from '../../lock';
import type { Snapshot } from './layout';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
async function hmacKey(env: Env) {
  if (!env.SETUP_CODE || env.SETUP_CODE.length < 12) return null;
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('con-verwaltung/rechnung-pruefung/v1\n' + env.SETUP_CODE));
  return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}
/** Fehlende Währung und EUR verwenden dieselbe historische Kodierung. GBP und USD erhalten einen eigenen HMAC-Zusatz.
 * Neue Kontofelder (UK/USA) kommen nur dazu, wenn sie ausgefüllt sind – so bleiben die Codes älterer Rechnungen gültig. */
const message = (s: Snapshot) => [s.number, s.kind, s.gross, s.issuer.iban.replace(/\s+/g, ''), s.issuer.bic.replace(/\s+/g, ''), s.issuer.name, s.issueDate,
  ...(s.issuer.sortCode || s.issuer.accountNo || s.issuer.routing ? [s.issuer.sortCode || '', s.issuer.accountNo || '', s.issuer.routing || ''] : []), ...(s.currency && s.currency !== 'EUR' ? ['currency', s.currency] : [])].join('|');
/** Kontrollcode in Vierergruppen (80 Bit); leer, wenn die Instanz keinen Einrichtungscode hat. */
export async function checkCode(env: Env, s: Snapshot): Promise<string> {
  const key = await hmacKey(env);
  if (!key) return '';
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message(s)))).subarray(0, 10);
  let bits = 0, acc = 0, out = '';
  for (const b of mac) { acc = (acc << 8) | b; bits += 8; while (bits >= 5) { out += ALPHABET[(acc >> (bits - 5)) & 31]; bits -= 5; } }
  return (out.match(/.{4}/g) || []).join('-');
}
export const normCode = (c: unknown) => String(c ?? '').toUpperCase().replace(/[^A-Z2-9]/g, '');
const same = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

/** Öffentlich (ohne Anmeldung): GET /api/rechnung-pruefen?nr=…&code=… – begrenzt je IP; verrät ohne passenden Code nichts. */
export async function rechnungPruefen(req: Request, env: Env) {
  const url = new URL(req.url), ip = 'rv-ip:' + clientIp(req);
  await checkLock(env, ip, 'Zu viele Versuche. Bitte in einer Stunde noch einmal probieren.');
  await attempt(env, ip, 30, 3600e3, 'Zu viele Versuche. Bitte in einer Stunde noch einmal probieren.');
  const nr = String(url.searchParams.get('nr') ?? '').trim().slice(0, 40), code = normCode(url.searchParams.get('code'));
  const r = nr && code.length === 16 ? await env.DB.prepare('SELECT (SELECT code FROM invoice_files WHERE invoice_id=invoices.id) AS archived_code, data, cancelled_by, con_name FROM invoices WHERE number = ?').bind(nr).first<{ archived_code: string | null; data: string; cancelled_by: string | null; con_name: string }>() : null;
  const s = r ? JSON.parse(r.data) as Snapshot : null;
  const want = s ? normCode(r?.archived_code ?? await checkCode(env, s)) : '';
  if (!r || !s || !want || !same(want, code)) throw new ApiError(404, 'Zu dieser Rechnungsnummer und diesem Code gibt es keine Rechnung. Bitte beides genau wie auf der Rechnung eintragen.');
  return json({ ok: true, number: s.number, kind: s.kind, cancelled: !!r.cancelled_by, issuer: s.issuer.name, conName: r.con_name, issueDate: s.issueDate, variant: s.variant,
    currency: s.currency ?? 'EUR', gross: s.gross, iban: s.issuer.iban, bic: s.issuer.bic, bank: s.issuer.bank, sortCode: s.issuer.sortCode || '', accountNo: s.issuer.accountNo || '', routing: s.issuer.routing || '' });
}
