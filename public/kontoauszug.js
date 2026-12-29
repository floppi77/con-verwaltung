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
};
// Status steht je nach Bank unter „Info“, „Status“, „Buchungsstatus“ …, manchmal in mehreren Spalten: Alle zählen, jede einzelne kann gegen die Buchung sprechen
const isState = n => /^(info|state|zustand)$/.test(n) || (/status$/.test(n) && !/ad+ress|konto|account|versand|shipping|kunde/.test(n));
const KNOWN = /^(EUR|EURO|GBP|USD|CHF|SEK|NOK|DKK|PLN|CZK|HUF|RON|BGN|ISK|TRY|JPY|CNY|CAD|AUD|NZD|€|£|\$)$/i; // i18n-ok: Währungen
function columns(row) {
  const names = row.map(head), out = {};
  for (const [key, list] of Object.entries(COLS)) for (const n of list) { const i = names.indexOf(n); if (i >= 0 && !Object.values(out).includes(i)) { out[key] = i; break; } }
  // „Währung“ steht bei manchen Banken doppelt (Saldo und Betrag): Es zählt die hinter dem Betrag
  if (out.amount !== undefined) { const after = names.findIndex((n, i) => i > out.amount && COLS.currency.includes(n)); if (after >= 0) out.currency = after; }
  const inHead = /\(\s*([A-Z]{3}|€|£|\$)\s*\)|\bin (EUR|GBP|USD|CHF)\b/i.exec(row[out.amount ?? out.credit] || '');
  if (inHead && (out.currency === undefined || KNOWN.test(inHead[1] || inHead[2]))) out.headCurrency = inHead[1] || inHead[2];
  const used = Object.values(out); out.states = names.flatMap((n, i) => isState(n) && !used.includes(i) ? [i] : []);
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
const MONEY = 'EURO|EUR|GBP|USD|CHF|US\\$|€|£|\\$', MONEY_ALL = new RegExp(MONEY, 'gi'), MONEY_START = new RegExp('^(?:' + MONEY + ')', 'i'), MONEY_END = new RegExp('(?:' + MONEY + ')$', 'i'); // i18n-ok: Währungszeichen
/**
 * Betrag in ganzen Cent (mit Vorzeichen) oder null, wenn er nicht eindeutig zu lesen ist. Banken kennzeichnen Abgänge verschieden, manche doppelt
 * („-119,00 S“, „(-119,00)“): Jedes Zeichen dafür heißt Abgang, zwei heben sich nie auf. Widersprüche („-119,00 H“) sind nicht eindeutig.
 */
export function centsOf(value, sign) {
  let t = String(value ?? '').replace(/[\u00a0\u202f\u2009'’]/g, ' ').replace(/[\u2212\u2013]/g, '-').trim(), out = false, into = false, signs = 0, letters = 0;
  for (let was = null; was !== t;) {
    was = t; t = t.replace(MONEY_START, '').trim().replace(MONEY_END, '').trim();
    if (/^\(.*\)$/.test(t)) { out = true; t = t.slice(1, -1).trim(); continue; }
    const mark = /(CR|DR|[SH])$/i.exec(t); if (mark) { letters++; /^(S|DR)$/i.test(mark[1]) ? out = true : into = true; t = t.slice(0, -mark[1].length).trim(); continue; }
    const at = /^[+-]/.test(t) ? 0 : /[+-]$/.test(t) ? t.length - 1 : -1; if (at >= 0) { signs++; t[at] === '-' ? out = true : into = true; t = (at ? t.slice(0, -1) : t.slice(1)).trim(); }
  }
  if (signs > 1 || letters > 1 || (out && into)) return null;
  const neg = out;
  if (t.includes(' ')) { if (!/^[1-9]\d{0,2}(?: \d{3})+(?:[.,]\d{1,2})?$/.test(t)) return null; t = t.replaceAll(' ', ''); } // Leerzeichen nur als Tausenderzeichen
  if (!/^\d[\d.,]*$/.test(t)) return null;
  const thousand = sign === ',' ? '.' : sign === '.' ? ',' : '';
  if (!sign) { // Spalte verrät nichts: nur ganze Zahlen ohne Trennzeichen
    if (!/^\d+$/.test(t)) return null;
  } else {
    const [whole, frac, more] = t.split(sign);
    if (more !== undefined || (frac !== undefined && !/^\d{1,2}$/.test(frac))) return null;
    if (whole.includes(thousand) && !new RegExp('^[1-9]\\d{0,2}(\\' + thousand + '\\d{3})+$').test(whole)) return null;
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
// Status der Bank (verglichen wird der vereinfachte Text). Was hier nicht steht, ist zweifelhaft: Die Zeile bleibt sichtbar, wird aber nie vorausgewählt.
const BOOKED = /^(umsatz |buchung )?(gebucht|verbucht|erledigt|abgeschlossen|ausgefuehrt|erfolgreich|eingegangen|gutgeschrieben)$|^(booked|posted|completed?|settled|cleared|executed|processed|success|successful|succeeded|received|ok)$/;
const WAITING = /vorgemerkt|vormerk|pending|ausstehend|in bearbeitung|processing|geplant|scheduled|^offen$|^open$|nicht gebucht|not booked/;
const UNDONE = /storn|cancel|abgelehnt|abgewiesen|abgebrochen|declin|reject|revers|revert|return|retour|rueckgebucht|rueckgabe|ruecklast|zurueck|recall|fehlgeschlagen|failed|failure|expired|abgelaufen|refunded|erstattet|void|widerrufen|chargeback/;
// Im Buchungstext oder Verwendungszweck: Geld, das vielleicht nur zurückkommt
const ODD = /\b(\w*storn(o|ier)\w*|retouren?|\w*rueck(gabe|ruf|u?eberweisung|buchung|gebucht|lastschrift|laeufer|zahlung|gezahlt)\w*|zurueck\w*|\w*erstatt\w*|chargeback|reversal|reversed|returned|return|recall|refund(ed)?|korrektur)\b/;
/** Zeilen der Datei → { entries: [{ day, cents, purpose, name, doubt }], skipped: { outgoing, pending, undone, foreign, unclear }, left } oder { error }.
 *  doubt: Wortlaut aus dem Auszug, der gegen einen normalen Eingang spricht. left: Zeilen ohne Abbuchungen, die nicht gezählt wurden, im Wortlaut. */
export function readStatement(rows, currency = 'EUR') {
  let at = -1, col = null;
  for (let i = 0; i < Math.min(rows.length, 60); i++) { const c = columns(rows[i]); if (usable(c)) { at = i; col = c; break; } }
  if (!col) return { error: 'columns' };
  const body = rows.slice(at + 1), width = rows[at].length, last = col.purpose === width - 1;
  const get = (r, k) => col[k] === undefined ? '' : String(r[col[k]] ?? '').trim();
  const amountOf = r => col.amount !== undefined ? get(r, 'amount') : get(r, 'credit');
  const sign = decimalSign(body.map(amountOf).filter(Boolean)), style = dayStyle(body.map(r => get(r, 'day')).filter(Boolean), currency);
  const entries = [], skipped = { outgoing: 0, pending: 0, undone: 0, foreign: 0, unclear: 0 }, left = [];
  const drop = (r, why) => { skipped[why]++; if (why !== 'outgoing') left.push({ why, text: r.map(x => String(x ?? '').trim()).filter(Boolean).join(' · ') }); };
  for (const r of body) {
    const raw = amountOf(r), dayRaw = get(r, 'day');
    if (!raw && !dayRaw) continue; // Leer- und Fußzeilen
    if (!raw && col.amount === undefined && get(r, 'debit')) { drop(r, 'outgoing'); continue; }
    let cents = centsOf(raw, sign); const day = dayOf(dayRaw, style), mark = plain(get(r, 'sign')), states = col.states.map(i => String(r[i] ?? '').trim()).filter(Boolean);
    if (cents !== null && cents > 0 && /^(s|soll|d|dr|dt|dbit|debit|belastung|lastschrift|ausgang|-)$/.test(mark)) cents = -cents;
    if (cents !== null && cents < 0) { drop(r, 'outgoing'); continue; }
    if (states.some(x => UNDONE.test(plain(x)))) { drop(r, 'undone'); continue; }
    if (states.some(x => WAITING.test(plain(x)))) { drop(r, 'pending'); continue; }
    // Die Währung kann am Betrag, in der Überschrift und in einer eigenen Spalte stehen: Alle Angaben müssen stimmen
    if ([get(r, 'currency'), col.headCurrency, ...(raw.match(MONEY_ALL) || [])].some(c => c && curOf(c) !== currency)) { drop(r, 'foreign'); continue; }
    if (cents === null || !cents || !day) { drop(r, 'unclear'); continue; }
    // Barclays setzt ein Komma im Text nicht in Anführungszeichen: Der Rest des Verwendungszwecks steht dann in weiteren Spalten
    const more = last && r.length > width ? r.slice(width).map(x => String(x ?? '').trim()) : [];
    const purpose = [get(r, 'purpose'), ...more, col.purpose === undefined ? get(r, 'text') : ''].filter(Boolean).join(' ').replace(/\s+/g, ' ');
    const text = plain(get(r, 'text') + ' ' + purpose), odd = ODD.exec(text);
    const open = states.find(x => !BOOKED.test(plain(x)));
    const doubt = open ? open : mark && !/^(h|haben|c|cr|crdt|credit|gutschrift|eingang|\+)$/.test(mark) ? get(r, 'sign') : odd ? (ODD.test(plain(get(r, 'text'))) ? get(r, 'text') : purpose) : '';
    entries.push({ day, cents, purpose, name: get(r, 'name').replace(/\s+/g, ' '), doubt: doubt.slice(0, 80) });
  }
  return { entries, skipped, left };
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
/** Nummern der Anmeldungen, die im Text stehen („SPIELE27-0042“, auch „spiele27 0042“ oder vom Zeilenumbruch der Bank zerteilt). */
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
 * why: Grund für die Anzeige. Zeilen mit doubt sind nie „exact“.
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
      return e.name && !r.persons.some(p => named(e.name + ' ' + e.purpose, p)) ? row('check', 'other', r) : e.doubt ? row('check', 'doubt', r) : row('exact', '', r);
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
