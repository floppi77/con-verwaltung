// Tabellen lesen und schreiben, ohne fremde Bibliothek: CSV (Komma, Semikolon oder Tab) und Excel (.xlsx, erstes Blatt).
// Gebraucht von „Von Hand einladen“ (Adressen aus einer Datei übernehmen, Vorlage herunterladen).
// .xlsx ist ein ZIP mit XML-Dateien: Lesen entpackt mit DecompressionStream, Schreiben legt die Dateien unkomprimiert ab.
import { T } from './verwaltung-i18n.js';

/** Datei → Zeilen (Array von Zellen-Texten). Wirft eine verständliche Meldung bei unbekanntem Format. */
export async function readTable(file) {
  const name = (file.name || '').toLowerCase(), buf = new Uint8Array(await file.arrayBuffer());
  if (buf[0] === 0x50 && buf[1] === 0x4b) return readXlsx(buf); // „PK“ = ZIP = .xlsx
  if (name.endsWith('.xls') || (buf[0] === 0xd0 && buf[1] === 0xcf)) throw new Error(T('Alte Excel-Dateien (.xls) kann die Seite nicht lesen – bitte in Excel als .xlsx oder CSV speichern.'));
  let text = new TextDecoder('utf-8').decode(buf);
  if (text.includes('�')) text = new TextDecoder('windows-1252').decode(buf); // CSV aus deutschem Excel
  return parseCsv(text.replace(/^﻿/, ''));
}

/** CSV mit Anführungszeichen; Trennzeichen aus der ersten Zeile (Semikolon, Tab oder Komma). */
export function parseCsv(text) {
  const first = text.split(/\r?\n/, 1)[0] || '';
  const count = c => first.split(c).length - 1;
  const sep = [';', '\t', ','].sort((a, b) => count(b) - count(a))[0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(c => c.trim())).filter(r => r.some(Boolean));
}

/* ---------- ZIP lesen ---------- */
async function unzip(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), files = new Map();
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error(T('Die Datei ist keine gültige Excel-Datei.'));
  let p = dv.getUint32(eocd + 16, true);
  const n = dv.getUint16(eocd + 10, true), dec = new TextDecoder();
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nl));
    files.set(name, { method, size, off });
    p += 46 + nl + xl + cl;
  }
  return async name => {
    const f = files.get(name);
    if (!f) return null;
    const start = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true), raw = buf.subarray(start, start + f.size);
    if (f.method === 0) return dec.decode(raw);
    if (f.method !== 8 || typeof DecompressionStream === 'undefined') throw new Error(T('Diese Excel-Datei kann der Browser nicht entpacken – bitte als CSV speichern.'));
    return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  };
}
async function readXlsx(buf) {
  const get = await unzip(buf), xml = t => new DOMParser().parseFromString(t, 'application/xml');
  const shared = await get('xl/sharedStrings.xml');
  const strings = shared ? [...xml(shared).getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent).join('')) : [];
  const sheet = await get('xl/worksheets/sheet1.xml');
  if (!sheet) throw new Error(T('In der Excel-Datei wurde kein Tabellenblatt gefunden.'));
  // Echte Datumszellen stehen als fortlaufende Tageszahl in der Datei; dass es ein Tag ist, verrät nur das Zellformat
  const styles = await get('xl/styles.xml'), book = await get('xl/workbook.xml'), shift = book && /date1904="(1|true)"/i.test(book) ? 1462 : 0, dates = new Set();
  if (styles) {
    const x = xml(styles), code = new Map([...x.getElementsByTagName('numFmt')].map(f => [f.getAttribute('numFmtId'), f.getAttribute('formatCode') || '']));
    const isDate = id => { const n = Number(id); if ((n >= 14 && n <= 17) || n === 22 || (n >= 27 && n <= 36) || (n >= 50 && n <= 58)) return true;
      const c = (code.get(id) || '').replace(/"[^"]*"|\\.|\[[^\]]*\]/g, ''); return /d/i.test(c) && /[my]/i.test(c); };
    [...(x.getElementsByTagName('cellXfs')[0]?.getElementsByTagName('xf') || [])].forEach((f, i) => { if (isDate(f.getAttribute('numFmtId'))) dates.add(String(i)); });
  }
  const p2 = n => String(n).padStart(2, '0');
  const number = (v, style) => {
    if (!/^-?\d+(\.\d+)?(E[+-]?\d+)?$/i.test(v)) return v;
    if (dates.has(style) && Number(v) + shift >= 61) { const d = new Date((Math.floor(Number(v)) + shift - 25569) * 864e5); return p2(d.getUTCDate()) + '.' + p2(d.getUTCMonth() + 1) + '.' + d.getUTCFullYear(); }
    return /\.\d{3,}|E/i.test(v) ? String(Number(Number(v).toPrecision(15))) : v; // 35.299999999999997 → 35.3 (so speichert Excel Kommazahlen)
  };
  const col = ref => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  const rows = [...xml(sheet).getElementsByTagName('row')].map(r => {
    const out = [];
    [...r.getElementsByTagName('c')].forEach((c, i) => {
      const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0];
      const val = t === 's' ? strings[Number(v && v.textContent)] ?? '' : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map(x => x.textContent).join('') : v ? (t && t !== 'n' ? v.textContent : number(v.textContent, c.getAttribute('s'))) : '';
      out[c.getAttribute('r') ? col(c.getAttribute('r')) : i] = String(val).trim();
    });
    return Array.from(out, x => x || '');
  });
  return rows.filter(r => r.some(Boolean));
}

/* ---------- .xlsx schreiben (für Vorlagen) ---------- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name), d = enc.encode(text), crc = crc32(d);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint32(14, crc, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
    parts.push(new Uint8Array(h.buffer), n, d);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true);
    c.setUint16(28, n.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), n);
    off += 30 + n.length + d.length;
  }
  const size = central.reduce((a, x) => a + x.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Zeilen → .xlsx (ein Blatt, nur Text, erste Zeile fett). */
export function xlsxBlob(rows, sheetName = 'Tabelle1') {
  const colName = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  const data = rows.map((r, y) => '<row r="' + (y + 1) + '">' + r.map((v, x) => '<c r="' + colName(x) + (y + 1) + '" t="inlineStr"' + (y === 0 ? ' s="1"' : '') + '><is><t xml:space="preserve">' + esc(v) + '</t></is></c>').join('') + '</row>').join('');
  const ns = 'http://schemas.openxmlformats.org/', rel = ns + 'officeDocument/2006/relationships';
  return zip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="' + ns + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="' + ns + 'package/2006/relationships"><Relationship Id="rId1" Type="' + rel + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="' + ns + 'spreadsheetml/2006/main" xmlns:r="' + rel + '"><sheets><sheet name="' + esc(sheetName) + '" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="' + ns + 'package/2006/relationships"><Relationship Id="rId1" Type="' + rel + '/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' + rel + '/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="' + ns + 'spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>'],
    ['xl/worksheets/sheet1.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="' + ns + 'spreadsheetml/2006/main"><cols><col min="1" max="1" width="32" customWidth="1"/><col min="2" max="3" width="18" customWidth="1"/></cols><sheetData>' + data + '</sheetData></worksheet>'],
  ]);
}
/** Zelle für CSV: Was Excel als Formel ausführen würde (beginnt mit = + - @), bekommt ein ' davor – Zahlen bleiben Zahlen. */
export const csvSafe = x => { const v = String(x ?? ''); return /^[=+\-@\t\r]/.test(v) && !/^-?\d+([.,]\d+)?$/.test(v) ? "'" + v : v; };
/** Zeilen → CSV mit Semikolon und BOM (öffnet in deutschem Excel richtig). */
export function csvBlob(rows) {
  const q = x => { const v = csvSafe(x); return /[";\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return new Blob(['﻿' + rows.map(r => r.map(q).join(';')).join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
}

/**
 * Zeilen → Einladungs-Einträge { email, firstName, lastName }. Mit Überschrift („E-Mail“, „Vorname“, „Nachname“ bzw. „Name“)
 * nach Spalten, sonst: Zelle mit @ ist die Adresse, die übrigen sind Vor- und Nachname (oder ein ganzer Name).
 */
export function inviteRows(rows) {
  if (!rows.length) return { entries: [], bad: [] };
  const head = rows[0].map(c => c.toLowerCase());
  const hasHead = head.some(c => /mail/.test(c)) && !rows[0].some(c => /@/.test(c));
  const ix = re => head.findIndex(c => re.test(c));
  const iMail = hasHead ? ix(/mail/) : -1, iFirst = hasHead ? ix(/vorname|first/) : -1, iLast = hasHead ? ix(/nachname|last|familien/) : -1;
  const iName = hasHead && iFirst < 0 ? ix(/^name$|^namen$/) : -1;
  const entries = [], bad = [];
  for (const r of hasHead ? rows.slice(1) : rows) {
    let email, first = '', last = '';
    if (hasHead) {
      email = r[iMail] || '';
      if (iFirst >= 0) { first = r[iFirst] || ''; last = iLast >= 0 ? r[iLast] || '' : ''; }
      else if (iName >= 0) { const w = (r[iName] || '').split(/\s+/); first = w[0] || ''; last = w.slice(1).join(' '); }
    } else {
      email = r.find(c => /@/.test(c)) || '';
      const rest = r.filter(c => c && c !== email);
      if (rest.length >= 2) [first, last] = rest; else if (rest.length === 1) { const w = rest[0].split(/\s+/); first = w[0]; last = w.slice(1).join(' '); }
    }
    email = email.trim();
    if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)) { if (r.some(Boolean)) bad.push(r.filter(Boolean).join(', ')); continue; }
    entries.push({ email, firstName: first.trim(), lastName: last.trim() });
  }
  return { entries, bad };
}
