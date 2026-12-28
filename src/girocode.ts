/*
 * Konto für Überweisungen und Zahl-QR-Code: Die Banking-App liest Empfänger, IBAN, Betrag und Verwendungszweck ein, niemand tippt etwas ab.
 *  - Euro: „GiroCode“ (Norm EPC069-12)
 *  - Schweiz: Swiss QR Code (SIX Implementation Guidelines QR-Rechnung 2.4), für CHF und EUR, nur mit IBAN aus CH/LI und Anschrift des Kontoinhabers
 *  - Großbritannien und USA: kein Code, nur Kontodaten zum Kopieren (Sort Code bzw. Routingnummer und Kontonummer)
 * Der Code wird aus denselben Werten gebaut, die daneben als Text stehen; er löst keine Zahlung aus.
 */
// @ts-ignore – reines JavaScript-Modul (auch im Browser)
import { adresseTeile } from '../public/laender.js';
import { ApiError } from './http';
import { currency } from './currency';
import { type Lang, tf } from './i18n/i18n';
import type { Attachment } from './mailsend';
import { qrMatrix, qrSvg, swissCross } from './qr';

export interface PayAccount { holder: string; iban: string; bic: string; address?: string; sort?: string; routing?: string; account?: string }
export type HasAccount = { payHolder?: string; payIban?: string; payBic?: string; payAddress?: string; paySort?: string; payRouting?: string; payAccount?: string; payTransfer?: boolean };
/** Leere Kontofelder (Vorgabe, „Preise & Zahlung“ aus). */
export const NO_ACCOUNT = { payHolder: '', payIban: '', payBic: '', payAddress: '', paySort: '', payRouting: '', payAccount: '' };
/** Ist ein Konto hinterlegt (egal in welchem Land) und wird Überweisung angeboten? */
export const hasAccount = (s: HasAccount) => s.payTransfer !== false && !!(s.payHolder && (s.payIban || s.payAccount));
export const accountOf = (s: HasAccount): PayAccount | null => hasAccount(s) ? { holder: s.payHolder!, iban: (s.payIban || '').replace(/\s/g, ''), bic: (s.payBic || '').replace(/\s/g, ''),
  address: s.payAddress || '', sort: s.paySort || '', routing: s.payRouting || '', account: s.payAccount || '' } : null;
/** Kontodaten als Zeilen [Bezeichnung, Anzeige, Wert zum Kopieren] – für Mails und „Meine Anmeldung“ dieselben. */
export function accountRows(a: PayAccount): [string, string, string][] {
  const rows: [string, string, string][] = [['Kontoinhaber', a.holder, a.holder], ['Anschrift', isSwiss(a) ? (a.address || '').replace(/\s*\n\s*/g, ', ') : '', a.address || ''], ['Sort Code', a.sort || '', a.sort || ''],
    ['Routingnummer', a.routing || '', a.routing || ''], ['Kontonummer', a.account || '', a.account || ''], ['IBAN', a.iban ? ibanText(a.iban) : '', a.iban], ['BIC', a.bic, a.bic]];
  return rows.filter(r => r[1]);
}

/** UK-Sort-Code: 6 Ziffern, geschrieben als 12-34-56. Leer ist erlaubt. */
export function cleanSortCode(v: unknown): string {
  const t = String(v ?? '').replace(/[\s-]+/g, '');
  if (!t) return '';
  if (!/^\d{6}$/.test(t)) throw new ApiError(400, 'Der Sort Code hat 6 Ziffern (z. B. 12-34-56).');
  return t.replace(/(\d{2})(\d{2})(\d{2})/, '$1-$2-$3');
}
/** US-Routingnummer (ABA): 9 Ziffern mit Prüfsumme. Leer ist erlaubt. */
export function cleanRouting(v: unknown): string {
  const t = String(v ?? '').replace(/[\s-]+/g, '');
  if (!t) return '';
  const d = [...t].map(Number);
  if (!/^\d{9}$/.test(t) || (3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5] + d[8])) % 10 !== 0) throw new ApiError(400, 'Die Routingnummer (ABA) hat 9 Ziffern, die Prüfsumme stimmt nicht. Bitte prüf sie noch einmal.');
  return t;
}
/** Kontonummer (UK/USA): 4 bis 20 Ziffern. Leer ist erlaubt. */
export function cleanAccountNo(v: unknown): string {
  const t = String(v ?? '').trim();
  if (!t) return '';
  if (!/^[0-9][0-9 -]{2,18}[0-9]$/.test(t)) throw new ApiError(400, 'Die Kontonummer besteht aus 4 bis 20 Ziffern.');
  return t;
}
export const ibanText = (iban: string) => iban.replace(/\s/g, '').replace(/(.{4})/g, '$1 ').trim();
/** Prüfsumme nach ISO 7064 (Rest 1 bei Division durch 97). */
export function ibanOk(iban: string): boolean {
  const t = iban.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(t) || (t.startsWith('DE') && t.length !== 22)) return false;
  let rest = 0;
  for (const ch of (t.slice(4) + t.slice(0, 4)).replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55))) rest = (rest * 10 + Number(ch)) % 97;
  return rest === 1;
}
// Länge der IBAN je Land – so lässt sie sich auch mitten in einem Text sicher erkennen
const IBAN_LEN: Record<string, number> = { DE: 22, AT: 20, CH: 21, LI: 21, LU: 20, BE: 16, NL: 18, FR: 27, MC: 27, IT: 27, SM: 27, ES: 24, PT: 25, DK: 18, SE: 24, NO: 15, FI: 18, PL: 28, CZ: 24, SK: 24, HU: 28,
  SI: 19, HR: 21, GR: 27, RO: 24, BG: 22, EE: 20, LV: 21, LT: 20, MT: 31, CY: 28, IE: 22, GB: 22 };
/** Alle gültigen IBANs in einem Text (ohne Leerzeichen). */
export function ibansIn(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.toUpperCase().matchAll(/(?<![A-Z0-9])([A-Z]{2})\d{2}/g)) {
    let t = '';
    for (let i = m.index; i < text.length && t.length < (IBAN_LEN[m[1]] || 0); i++) { const c = text[i].toUpperCase(); if (/[A-Z0-9]/.test(c)) t += c; else if (!/[ \u00a0-]/.test(c)) break; }
    if (t.length === IBAN_LEN[m[1]] && ibanOk(t)) out.add(t);
  }
  return [...out];
}
const MAX_BYTES = 213; // so viel passt in Version 10 (Fehlerkorrektur M, wie die Norm verlangt)
const oneLine = (s: string) => s.replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ').trim();

/** Inhalt des Codes; null, wenn sich dafür kein gültiger bauen lässt. cents: ganzer Betrag in Cent. */
export function giroText(a: PayAccount | null, cents: number, ref: string): string | null {
  if (!a || currency() !== 'EUR' || !ibanOk(a.iban) || !Number.isSafeInteger(cents) || cents <= 0 || cents > 99999999999) return null;
  const amount = 'EUR' + Math.floor(cents / 100) + '.' + String(cents % 100).padStart(2, '0'), zweck = oneLine(ref);
  if (!zweck || [...zweck].length > 140) return null;
  const build = (bic: string) => ['BCD', '002', '1', 'SCT', bic, [...oneLine(a.holder)].slice(0, 70).join(''), a.iban, amount, '', '', zweck].join('\n');
  // Der BIC ist innerhalb Europas freiwillig: Wird es zu lang, entfällt er zuerst
  return [build(/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(a.bic) ? a.bic : ''), build('')].find(t => new TextEncoder().encode(t).length <= MAX_BYTES) ?? null;
}

/* ---------- Schweiz ---------- */
const isSwiss = (a: { iban: string }) => /^(CH|LI)/.test(a.iban);
/** QR-IBAN (Institutsnummer 30000–31999): nur mit QR-Referenz verwendbar, die App vergibt keine. */
export const isQrIban = (iban: string) => /^(CH|LI)\d{2}3[01]\d{3}/.test(iban.replace(/\s/g, '').toUpperCase());
/** Nur Zeichen, die der Swiss QR Code erlaubt (Kapitel 4.1.1); alles andere, z. B. Emojis, entfällt. */
const swissText = (s: string, max: number) => [...oneLine([...s.normalize('NFC')].filter(c => /[\u0020-\u007e\u00a0-\u017f\u0218-\u021b\u20ac\s]/.test(c)).join(''))].slice(0, max).join('').trim();
export interface SwissParty { name: string; street: string; no: string; zip: string; town: string; country: string }
/** Name und Anschrift für den Code; null, wenn Postleitzahl und Ort nicht eindeutig zu erkennen sind. */
export function swissParty(name: string, address: string): SwissParty | null {
  const t = adresseTeile(address, 'CH') as { street: string; no: string; zip: string; town: string; country: string } | null;
  if (!t || !swissText(name, 70)) return null;
  return { name: swissText(name, 70), street: swissText(t.street, 70), no: swissText(t.no, 16), zip: swissText(t.zip, 16), town: swissText(t.town, 35), country: t.country };
}
/** Inhalt des Swiss QR Codes; null, wenn sich dafür kein gültiger bauen lässt. */
export function swissQrText(a: PayAccount | null, cents: number, ref: string, cur: string, debtor: SwissParty | null = null): string | null {
  if (!a || !isSwiss(a) || a.iban.length !== 21 || !ibanOk(a.iban) || isQrIban(a.iban) || (cur !== 'CHF' && cur !== 'EUR') || !Number.isSafeInteger(cents) || cents <= 0 || cents > 99999999999) return null;
  const to = swissParty(a.holder, a.address || ''), msg = swissText(ref, 140);
  if (!to || !msg) return null;
  const party = (p: SwissParty | null) => p ? ['S', p.name, p.street, p.no, p.zip, p.town, p.country] : ['', '', '', '', '', '', ''];
  const text = ['SPC', '0200', '1', a.iban, ...party(to), ...party(null), Math.floor(cents / 100) + '.' + String(cents % 100).padStart(2, '0'), cur, ...party(debtor), 'NON', '', msg, 'EPD'].join('\n');
  return new TextEncoder().encode(text).length <= 997 ? text : null;
}
/** Passender Code zum Konto und zur Währung der Instanz. */
export function payCode(a: PayAccount | null, cents: number, ref: string): { text: string; swiss: boolean } | null {
  const swiss = a && (currency() === 'CHF' || (currency() === 'EUR' && isSwiss(a) && !!a.address)) ? swissQrText(a, cents, ref, currency()) : null;
  if (swiss) return { text: swiss, swiss: true };
  const giro = giroText(a, cents, ref);
  return giro ? { text: giro, swiss: false } : null;
}

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/** QR-Code als PNG (schwarz-weiß, 1 Bit je Punkt) – Mailprogramme zeigen kein SVG. */
export async function qrPng(text: string, scale = 8, swiss = false): Promise<Uint8Array> {
  const m = qrMatrix(text, 1), quiet = 4, n = (m.length + 2 * quiet) * scale, stride = Math.ceil(n / 8) + 1;
  const raw = new Uint8Array(stride * n).fill(255);
  for (let y = 0; y < n; y++) {
    raw[y * stride] = 0; // Zeilenfilter „keiner“
    const row = m[Math.floor(y / scale) - quiet];
    if (row) row.forEach((on, x) => { if (on) for (let i = (x + quiet) * scale; i < (x + quiet + 1) * scale; i++) raw[y * stride + 1 + (i >> 3)] &= ~(128 >> (i & 7)); });
  }
  if (swiss) for (const [cx, cy, w, h, dark] of swissCross(m.length)) {
    const px = (v: number) => Math.round((v + quiet) * scale);
    for (let y = px(cy); y < px(cy + h); y++) for (let x = px(cx); x < px(cx + w); x++) { const at = y * stride + 1 + (x >> 3), bit = 128 >> (x & 7); if (dark) raw[at] &= ~bit; else raw[at] |= bit; }
  }
  const packed = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
    v.setUint32(0, data.length); out.set(new TextEncoder().encode(type), 4); out.set(data, 8); v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };
  const head = new Uint8Array(13), hv = new DataView(head.buffer); hv.setUint32(0, n); hv.setUint32(4, n); head[8] = 1; // 1 Bit Graustufen
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', packed), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** Anhang für Mails, in denen etwas zu überweisen ist (null: kein Konto hinterlegt, nichts offen oder kein Code für dieses Konto). */
export async function payImage(s: HasAccount, cents: number, ref: string): Promise<Attachment | null> {
  const code = payCode(accountOf(s), cents, ref);
  return code ? { name: 'QR-Code-Ueberweisung.png', type: 'image/png', data: await qrPng(code.text, 8, code.swiss) } : null;
}
/** Satz in der Mail zum Anhang. */
export const PAY_IMAGE_NOTE = 'Im Anhang ist ein QR-Code für die Überweisung: in deiner Banking-App als Bild öffnen oder vom Bildschirm abscannen. Bitte prüfe dort Empfänger und Betrag.';
export const payImageNote = (L: Lang) => tf(PAY_IMAGE_NOTE, L);
/** Für „Meine Anmeldung“: Angaben zum Kopieren und der QR-Code (Euro und Schweiz). */
export function payCard(s: HasAccount, cents: number, ref: string) {
  const a = accountOf(s);
  if (!a || cents <= 0) return null;
  const code = payCode(a, cents, ref);
  return { holder: a.holder, iban: a.iban ? ibanText(a.iban) : '', bic: a.bic, rows: accountRows(a), cents, ref, swiss: !!code?.swiss, qr: code ? qrSvg(code.text, 'QR-Code für die Überweisung', 1, code.swiss) : '' };
}
