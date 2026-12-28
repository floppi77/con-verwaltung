// Demo-Ausgaben: Jede hat einen Beleg, und auf ihm stehen Empfänger, Nummer, Datum und Betrag der Ausgabe.
import { env as rawEnv } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import type { Env } from '../src/env';
import { demoReset } from '../src/demo/demo';
import { money } from '../src/currency';
import { DEMO_RECEIPT, DEMO_RECEIPT_HASH } from '../src/demo/bon-bild';
import { demoReceipt, demoTax } from '../src/demo/belege';

const env = { ...(rawEnv as unknown as Env), DEMO: '1' } as unknown as Env;
const sha = async (b: Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b as Uint8Array<ArrayBuffer>)), x => x.toString(16).padStart(2, '0')).join('');
const bytes = (b64: string) => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
/** Alle Texte eines PDFs der App (hexadezimal, Windows-1252) */
const texts = (raw: string) => [...raw.matchAll(/<([0-9A-Fa-f]*)> Tj/g)].map(m => new TextDecoder('windows-1252').decode(Uint8Array.from(m[1].match(/../g) || [], h => parseInt(h, 16)))).join('\n').replace(/\u00a0/g, ' ');

it('Jede Demo-Ausgabe hat einen stimmigen Beleg', async () => {
  await demoReset(env);
  const rows = (await env.DB.prepare('SELECT e.*, f.content FROM expenses e LEFT JOIN expense_files f ON f.expense_id = e.id ORDER BY e.con_name, e.date').all<any>()).results;
  expect(rows).toHaveLength(12 + 6 + 4 + 4);
  for (const e of rows) {
    const who = e.con_name + ' / ' + e.payee + ' / ' + e.number, b = bytes(e.content || '');
    expect(b.length, who).toBeGreaterThan(500); expect(await sha(b), who).toBe(e.receipt_hash);
    if (e.receipt === 'jpg') { expect(e).toMatchObject({ payee: 'Markt Beispiel', number: '000123', date: '2025-03-15', amount: 1998 }); continue; }
    const raw = atob(e.content), t = texts(raw); expect(raw.startsWith('%PDF-'), who).toBe(true); expect(t, who).toContain('MUSTER');
    expect(t, who).toContain(e.payee); expect(t, who).toContain(e.date.split('-').reverse().join('.')); expect(t, who).toContain(money(e.amount).replace(/\u00a0/g, ' '));
    if (e.number.startsWith('Bon ')) expect(t, who).not.toMatch(/Nr\.|Bon-Nr/); else expect(t, who).toContain('Nr.: ' + e.number); // Kürzel nur, weil auf dem Bon keine Nummer steht
    if (e.tax) expect(t, who).toContain('Umsatzsteuer: ' + money(e.tax).replace(/\u00a0/g, ' '));
    if (!e.paid_date && !e.cancelled_ms) expect(t, who).toContain('Zahlbar innerhalb');
  }
  expect(DEMO_RECEIPT_HASH).toBe(await sha(bytes(DEMO_RECEIPT)));
  // Nur der Spieletag berechnet Umsatzsteuer und zieht Vorsteuer ab; Gegenrechnung von Hand: 46,00 × 7/107 = 3,01 und 14,50 × 19/119 = 2,32
  expect(rows.filter(e => e.tax).map(e => [e.con_name, e.payee, e.tax]).sort()).toEqual([['Demo-Spieletag', 'Bäckerei Musterkorn', 301], ['Demo-Spieletag', 'Druckerei Spielstein', 232]]);
  expect(demoTax('Jugendherberge Musterstadt', 78000)).toBe(0);
  expect(() => demoReceipt({ payee: 'X', number: '1', date: '2026-01-01', amount: 100, lines: [['a', 99]] })).toThrow('Summe');
});
