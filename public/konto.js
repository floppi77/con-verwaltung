// Kontodaten im Browser prüfen und aus einem Text herauslesen (Gegenstück zu src/girocode.ts; test/girocode.test.ts vergleicht beide).
const LEN = { DE: 22, AT: 20, CH: 21, LI: 21, LU: 20, BE: 16, NL: 18, FR: 27, MC: 27, IT: 27, SM: 27, ES: 24, PT: 25, DK: 18, SE: 24, NO: 15, FI: 18, PL: 28, CZ: 24, SK: 24, HU: 28,
  SI: 19, HR: 21, GR: 27, RO: 24, BG: 22, EE: 20, LV: 21, LT: 20, MT: 31, CY: 28, IE: 22, GB: 22 };
export const ibanText = v => v.replace(/\s/g, '').replace(/(.{4})/g, '$1 ').trim();
export function ibanOk(v) {
  const t = v.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(t) || (t.startsWith('DE') && t.length !== 22)) return false;
  let rest = 0; for (const ch of (t.slice(4) + t.slice(0, 4)).replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55))) rest = (rest * 10 + Number(ch)) % 97;
  return rest === 1;
}
/** QR-IBAN der Schweiz (Institutsnummer 30000–31999): nur mit QR-Referenz verwendbar. */
export const isQrIban = v => /^(CH|LI)\d{2}3[01]\d{3}/.test(v.replace(/\s/g, '').toUpperCase());
/** US-Routingnummer: 9 Ziffern mit Prüfsumme. */
export function routingOk(v) { const t = v.replace(/[\s-]/g, ''), d = [...t].map(Number); return /^\d{9}$/.test(t) && (3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5] + d[8])) % 10 === 0; }
/** Erstes Konto in einem Text: { iban, holder, bic } oder null. Inhaber und BIC nur, wenn sie in einer eigenen Zeile beschriftet sind. */
export function accountIn(text) {
  const up = String(text || '').toUpperCase();
  for (const m of up.matchAll(/(?<![A-Z0-9])([A-Z]{2})\d{2}/g)) {
    let t = ''; for (let i = m.index; i < up.length && t.length < (LEN[m[1]] || 0); i++) { if (/[A-Z0-9]/.test(up[i])) t += up[i]; else if (!/[ \u00a0-]/.test(up[i])) break; }
    if (t.length !== LEN[m[1]] || !ibanOk(t)) continue;
    const holder = /^[ \t*•-]*(?:name|kontoinhaber(?:in)?|inhaber(?:in)?|empf[äa]nger(?:in)?|account holder|payee)[ \t]*:[ \t]*(.+)$/im.exec(text), bic = /\bBIC\b[^A-Z0-9]*([A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?)\b/.exec(up);
    return { iban: t, holder: holder ? holder[1].replace(/[*_]/g, '').trim().slice(0, 70) : '', bic: bic ? bic[1] : '' };
  }
  return null;
}
/**
 * Zahlungstext ohne die Zeilen, die nur wiederholen, was die App daneben ohnehin zeigt: den Verwendungszweck (refs) und – steht das
 * eingetragene Konto (acc) mit im Text – Inhaber, IBAN bzw. Kontonummer und BIC. Es fallen nur ganze Zeilen weg („IBAN: DE…“), nie Sätze.
 */
export function withoutPayLines(text, acc, refs = []) {
  const bare = v => String(v || '').replace(/[\s*_-]/g, '').toUpperCase(), src = String(text || ''), all = bare(src);
  const named = acc && [acc.iban, acc.account].some(v => bare(v) && all.includes(bare(v)));
  const drop = new Set([...refs, ...(named ? [acc.holder, acc.iban, acc.bic, acc.account, acc.sort, acc.routing] : [])].map(bare).filter(Boolean));
  const rows = src.split('\n'), left = rows.filter(l => !drop.has(bare(l.replace(/^\s*[•*-]\s+/, ''))) && !drop.has(bare(l.replace(/^[^:]{1,40}:/, ''))));
  return left.length === rows.length ? src : left.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
