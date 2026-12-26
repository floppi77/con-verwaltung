/*
 * Kontoauszug (CSV oder Excel der Bank) lesen und mit den offenen Anmeldungen vergleichen. Läuft nur im Browser: Der Auszug wird
 * nirgends hochgeladen. Reine Funktionen ohne Oberfläche, geprüft in test/kontoauszug.test.ts.
 * Grundsatz: Was nicht eindeutig ist, wird angezeigt, aber nie vorausgewählt. Beträge sind immer ganze Cent, nie Kommazahlen.
 */
import { sha256Hex } from './pruefsumme.js';
const plain = s => String(s ?? '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const head = s => plain(s).replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

/* ---------- Spalten erkennen ---------- */
// Reihenfolge = Vorrang. Verglichen wird der vereinfachte Spaltenname (klein, ohne Umlaute, Klammern und Satzzeichen).
const COLS = {
  day: ['buchungstag', 'buchungsdatum', 'buchung', 'booking date', 'completed date', 'posting date', 'transaction date', 'date', 'datum', 'valutadatum', 'wertstellung', 'wertstellungsdatum', 'wert', 'valuta', 'value date'],
  amount: ['betrag', 'betrag in eur', 'betrag eur', 'umsatz', 'umsatz in eur', 'amount', 'amount eur', 'brutto', 'gross'],
  credit: ['haben', 'gutschrift', 'eingang', 'credit', 'paid in', 'credit amount'],
  debit: ['soll', 'lastschrift', 'ausgang', 'debit', 'paid out', 'debit amount'],
  sign: ['soll haben', 'soll haben kennzeichen', 's h', 'kennzeichen'],
  purpose: ['verwendungszweck', 'buchungstext verwendungszweck', 'payment reference', 'reference', 'betreff', 'zahlungsreferenz', 'description', 'buchungsdetails', 'transaction description', 'memo'],
  text: ['buchungstext', 'buchungsinformationen', 'hinweis', 'umsatztext'],
  name: ['beguenstigter zahlungspflichtiger', 'name zahlungsbeteiligter', 'zahlungspflichtige r', 'zahlungspflichtiger', 'auftraggeber empfaenger', 'beguenstigter auftraggeber', 'auftraggeber beguenstigter', 'empfaenger auftraggeber', 'auftraggeber',
    'partner name', 'payer', 'name', 'zahlungsbeteiligter', 'gegenpartei'],
  currency: ['waehrung', 'currency'],
  status: ['info', 'status', 'umsatzstatus'],
};
function columns(row) {
  const names = row.map(head), out = {};
  for (const [key, list] of Object.entries(COLS)) for (const n of list) { const i = names.indexOf(n); if (i >= 0 && !Object.values(out).includes(i)) { out[key] = i; break; } }
  // „Währung“ steht bei manchen Banken doppelt (Saldo und Betrag): Es zählt die hinter dem Betrag
  if (out.amount !== undefined) { const after = names.findIndex((n, i) => i > out.amount && COLS.currency.includes(n)); if (after >= 0) out.currency = after; }
  const inHead = /\(\s*([A-Z]{3}|€|£|\$)\s*\)|\bin (EUR|GBP|USD|CHF)\b/i.exec(row[out.amount ?? out.credit] || '');
  if (inHead) out.headCurrency = inHead[1] || inHead[2];
  return out;
}
const usable = c => c.day !== undefined && (c.amount !== undefined || c.credit !== undefined) && (c.purpose !== undefined || c.text !== undefined);
const CUR = { '€': 'EUR', EURO: 'EUR', '£': 'GBP', '$': 'USD', US$: 'USD', FR: 'CHF', 'FR.': 'CHF', SFR: 'CHF' }, curOf = s => { const t = String(s || '').trim().toUpperCase(); return CUR[t] || t; }; // i18n-ok: Währungszeichen

/* ---------- Werte lesen ---------- */
/** Trennzeichen der ganzen Spalte: „,“ oder „.“ – oder '' (nicht zu erkennen, dann gelten nur eindeutige Beträge). */
export function decimalSign(values) {
  let comma = 0, dot = 0;
  for (const v of values) { const m = /([.,])(\d{1,2})\D*$/.exec(String(v)); if (m) m[1] === ',' ? comma++ : dot++; const both = /\d([.,])\d{3}([.,])\d{2}\D*$/.exec(String(v)); if (both && both[1] !== both[2]) both[2] === ',' ? comma += 1000 : dot += 1000; }
  return comma && dot ? (comma > 999 && dot < 1000 ? ',' : dot > 999 && comma < 1000 ? '.' : '') : comma ? ',' : dot ? '.' : '';
}
/** Betrag in ganzen Cent (mit Vorzeichen) oder null, wenn er nicht eindeutig zu lesen ist. */
export function centsOf(value, sign) {
  let t = String(value ?? '').replace(/[\s\u00a0\u202f']/g, '').replace(/[\u2212\u2013]/g, '-').replace(/EUR|EURO|GBP|USD|CHF|€|£|\$/gi, '');
  let neg = false; const mark = /([SH])$/i.exec(t); if (mark) { neg = mark[1].toUpperCase() === 'S'; t = t.slice(0, -1); }
  if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
  if (/^[+-]/.test(t)) { neg = neg !== (t[0] === '-'); t = t.slice(1); } else if (/[+-]$/.test(t)) { neg = neg !== (t.endsWith('-')); t = t.slice(0, -1); }
  if (!/^\d[\d.,]*$/.test(t)) return null;
  const thousand = sign === ',' ? '.' : sign === '.' ? ',' : '';
  if (!sign) { // Spalte verrät nichts: nur ganze Zahlen ohne Trennzeichen
    if (!/^\d+$/.test(t)) return null;
  } else {
    const [whole, frac, more] = t.split(sign);
    if (more !== undefined || (frac !== undefined && !/^\d{1,2}$/.test(frac))) return null;
    if (whole.includes(thousand) && !new RegExp('^\\d{1,3}(\\' + thousand + '\\d{3})+$').test(whole)) return null;
    t = whole.split(thousand).join('') + sign + (frac || '').padEnd(2, '0');
  }
  const [w, f = '00'] = sign ? t.split(sign) : [t];
  if (w.length > 10) return null;
  const c = Number(w) * 100 + Number(f.padEnd(2, '0'));
  return neg ? -c : c;
}
/** Schreibweise der Tage in der ganzen Spalte: 'ymd', 'dmy', 'mdy' oder '' (widersprüchlich). */
export function dayStyle(values, currency) {
  let ymd = 0, dmy = 0, mdy = 0, open = 0;
  for (const v of values) {
    const t = String(v).trim(); if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/.test(t)) { ymd++; continue; }
    const m = /^(\d{1,2})([./-])(\d{1,2})\2(\d{4}|\d{2})\b/.exec(t); if (!m) continue;
    if (m[2] === '.' || Number(m[1]) > 12) dmy++; else if (Number(m[3]) > 12) mdy++; else open++;
  }
  if ((ymd > 0) + (dmy > 0) + (mdy > 0) > 1) return '';
  return ymd ? (open ? '' : 'ymd') : dmy ? 'dmy' : mdy ? 'mdy' : open ? (currency === 'USD' ? 'mdy' : 'dmy') : '';
}
export function dayOf(value, style) {
  const t = String(value ?? '').trim(); let y, m, d, x;
  if (style === 'ymd') { x = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t); if (!x) return ''; [, y, m, d] = x; }
  else { x = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})\b/.exec(t); if (!x || !style) return ''; [y, m, d] = style === 'dmy' ? [x[3], x[2], x[1]] : [x[3], x[1], x[2]]; if (y.length === 2) y = '20' + y; }
  const iso = y + '-' + m.padStart(2, '0') + '-' + d.padStart(2, '0'), ms = Date.parse(iso + 'T12:00:00Z');
  return Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== iso ? '' : iso;
}

/* ---------- Auszug lesen ---------- */
/** Zeilen der Datei → { entries: [{ day, cents, purpose, name }], skipped: { outgoing, pending, foreign, unclear } } oder { error }. */
export function readStatement(rows, currency = 'EUR') {
  let at = -1, col = null;
  for (let i = 0; i < Math.min(rows.length, 60); i++) { const c = columns(rows[i]); if (usable(c)) { at = i; col = c; break; } }
  if (!col) return { error: 'columns' };
  const body = rows.slice(at + 1), width = rows[at].length, last = col.purpose === width - 1;
  const get = (r, k) => col[k] === undefined ? '' : String(r[col[k]] ?? '').trim();
  const amountOf = r => col.amount !== undefined ? get(r, 'amount') : get(r, 'credit');
  const sign = decimalSign(body.map(amountOf).filter(Boolean)), style = dayStyle(body.map(r => get(r, 'day')).filter(Boolean), currency);
  const entries = [], skipped = { outgoing: 0, pending: 0, foreign: 0, unclear: 0 };
  for (const r of body) {
    const raw = amountOf(r), dayRaw = get(r, 'day');
    if (!raw && !dayRaw) continue; // Leer- und Fußzeilen
    if (!raw && col.amount === undefined && get(r, 'debit')) { skipped.outgoing++; continue; }
    let cents = centsOf(raw, sign); const day = dayOf(dayRaw, style), mark = get(r, 'sign');
    if (cents !== null && cents > 0 && /^(s|soll|d|debit)$/i.test(mark)) cents = -cents;
    if (cents !== null && cents < 0) { skipped.outgoing++; continue; }
    if (/vorgemerkt|vormerk|pending|ausstehend|storniert|abgelehnt|declined|reverted/i.test(get(r, 'status'))) { skipped.pending++; continue; }
    const cur = curOf(get(r, 'currency') || (/(EUR|GBP|USD|CHF|€|£|\$)/i.exec(raw) || [])[1] || col.headCurrency || currency);
    if (cur !== currency) { skipped.foreign++; continue; }
    if (cents === null || !cents || !day) { skipped.unclear++; continue; }
    // Barclays setzt ein Komma im Text nicht in Anführungszeichen: Der Rest des Verwendungszwecks steht dann in weiteren Spalten
    const more = last && r.length > width ? r.slice(width).map(x => String(x ?? '').trim()) : [];
    const purpose = [get(r, 'purpose'), ...more, col.purpose === undefined ? get(r, 'text') : ''].filter(Boolean).join(' ').replace(/\s+/g, ' ');
    entries.push({ day, cents, purpose, name: get(r, 'name').replace(/\s+/g, ' ') });
  }
  return { entries, skipped };
}

/** Prüfsumme je Zeile: Dieselbe Zeile, noch einmal eingelesen, ergibt denselben Wert. Gleiche Zeilen im selben Auszug werden durchgezählt. */
export async function keysOf(entries) {
  const seen = new Map();
  return Promise.all(entries.map(async e => {
    const id = [e.day, e.cents, plain(e.purpose).replace(/[^a-z0-9]/g, ''), plain(e.name).replace(/[^a-z0-9]/g, '')].join('|'), n = (seen.get(id) || 0) + 1; seen.set(id, n);
    return sha256Hex(id + '|' + n);
  }));
}

/* ---------- Zuordnen ---------- */
/** Nummern der Anmeldungen, die im Text stehen („VPSCON27-0042“, auch „vpscon27 0042“ oder vom Zeilenumbruch der Bank zerteilt). */
export function refsIn(text, prefix, known) {
  const up = String(text || '').toUpperCase(), out = new Set();
  if (!prefix) return out;
  const p = prefix.toUpperCase().replace(/[^A-Z0-9]/g, '').split('').join('[^A-Z0-9]*');
  for (const m of up.matchAll(new RegExp('(?<![A-Z0-9])' + p + '(?=[^A-Z]*\\d)', 'g'))) {
    const rest = up.slice(m.index + m[0].length), one = /^[^A-Z0-9]*(\d{1,6})(?!\d)/.exec(rest), split = /^[^A-Z0-9]*(\d(?: ?\d){3})(?!\d)/.exec(rest);
    for (const x of [one, split]) if (x) { const n = Number(x[1].replace(/ /g, '')); if (known.has(n) && (x !== one || x[1].length >= 4 || !split)) out.add(n); }
  }
  return out;
}
const words = s => plain(s).split(/[^a-z0-9]+/).filter(Boolean);
/** Stehen Vor- und Nachname einer Person als ganze Wörter im Text? */
const named = (text, p) => { const w = new Set(words(text)), f = words(p.firstName), l = words(p.lastName); return f.length > 0 && l.length > 0 && l.every(x => w.has(x)) && f.some(x => x.length > 1 && w.has(x)); };

/**
 * Jede Zeile bewerten. regs: [{ id, refNo, status, helper, open, paid (bisher, Cent), paidMs, persons }], keys: Prüfsummen, booked: schon verbuchte.
 * kind: 'exact' (Nummer und Betrag stimmen, noch nichts gezahlt – einzige vorausgewählte Art) | 'check' (Nummer stimmt, bitte ansehen)
 *       | 'name' (nur Name und Betrag passen) | 'done' (schon verbucht oder schon bezahlt) | 'manual' (nicht hier buchbar) | 'none'
 * why: Grund für die Anzeige.
 */
export function matchPayments(entries, keys, regs, { prefix = '', booked = [] } = {}) {
  const byNo = new Map(regs.map(r => [r.refNo, r])), had = new Set(booked);
  const out = entries.map((e, i) => {
    const row = (kind, why, reg = null, others = []) => ({ ...e, key: keys[i], kind, why, reg, others });
    if (had.has(keys[i])) return row('done', 'booked');
    const refs = [...refsIn(e.purpose, prefix, byNo)];
    if (refs.length > 1) return row('manual', 'several', null, refs.map(n => byNo.get(n)));
    if (refs.length === 1) {
      const r = byNo.get(refs[0]);
      if (r.helper) return row('manual', 'helper', r);
      if (r.status !== 'confirmed') return row('manual', 'status', r);
      if (r.open <= 0) return row('done', 'paid', r);
      if (r.paidMs) return row('check', e.cents > r.open ? 'more' : 'partial', r);
      if (e.cents !== r.open) return row('check', e.cents > r.open ? 'more' : 'less', r);
      // Nummer und Betrag stimmen, aber auf dem Auszug steht nur ein fremder Name (Eltern, Partner – oder eine alte Nummer): bitte ansehen
      return e.name && !r.persons.some(p => named(e.name + ' ' + e.purpose, p)) ? row('check', 'other', r) : row('exact', '', r);
    }
    const text = e.name + ' ' + e.purpose, fits = regs.filter(r => r.persons.some(p => named(text, p))), can = fits.filter(r => r.status === 'confirmed' && !r.helper && r.open === e.cents);
    if (can.length === 1) return row('name', can[0].paidMs ? 'partial' : 'name', can[0]);
    if (can.length > 1) return row('manual', 'several', null, can);
    if (fits.length === 1 && fits[0].status === 'confirmed' && !fits[0].helper) return fits[0].open > 0 ? row('manual', 'amount', fits[0]) : row('done', 'paid', fits[0]);
    return row('none', '');
  });
  // Zwei Zeilen für dieselbe Anmeldung (Raten oder doppelt überwiesen): keine davon vorauswählen
  const n = new Map(); for (const x of out) if (x.kind === 'exact' || x.kind === 'check' || x.kind === 'name') n.set(x.reg.id, (n.get(x.reg.id) || 0) + 1);
  for (const x of out) if (x.kind === 'exact' && n.get(x.reg.id) > 1) { x.kind = 'check'; x.why = 'twice'; }
  return out;
}
