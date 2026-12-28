// Englische Übersetzung prüfen: findet deutsche Oberflächentexte ohne Eintrag in src/i18n/en.json.
// Quellen: Browser-Skripte (public/*.js ohne gebaute Pinnwand, client/pinnwand/*.js), HTML-Seiten (Texte und
// placeholder/aria-label/title/alt) und die Fehlermeldungen des Servers (fail(…), ApiError(…)).
// Zusammengesetzte Texte ('Löscht am ' + x + ' Uhr.') werden zu Mustern mit {*} („Löscht am {*} Uhr.“).
// Aufruf: node tools/pruefe-uebersetzung.mjs            → Zusammenfassung, Fehler bei fehlenden Einträgen
//         node tools/pruefe-uebersetzung.mjs --liste    → fehlende Texte als JSON (Datei:Zeile → Text)
//         node tools/pruefe-uebersetzung.mjs --unbenutzt → Einträge, die im Code nicht (mehr) vorkommen
// Texte, die keine Oberfläche sind (Schlüssel, CSS, Adressen), stehen in src/i18n/nicht-uebersetzen.json.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const EN = JSON.parse(readFileSync(join(ROOT, 'src/i18n/en.json'), 'utf8'));
const SKIP = new Set(JSON.parse(readFileSync(join(ROOT, 'src/i18n/nicht-uebersetzen.json'), 'utf8')));
const SKIP_FILES = new Set(['us-englisch.js', 'stoerung.js', 'pinnwand.js', 'pinnwand-chat.js', 'pinnwand-essen.js', 'pinnwand-spiele.js', 'pinnwand-statistik.js', // gebaut aus client/pinnwand
  'datenschutz-vorlage.js', // gebaut aus docs/Datenschutz-Vorlage.md
  'datenschutz-umstellung.js', // alter Vorlagentext (Daten zum Umstellen älterer Datenschutztexte)
  'impressum-vorlage.js', // gebaut aus docs/Impressum-Vorlage.md (englische Fassung liegt daneben)
  'pauschalreise.js', 'regeln-vorlage.js', // amtliche bzw. eigene Fassungen in beiden Sprachen im selben File
  'sw.js', 'i18n.js']);

/* ---------- Zerlegen: Zeichenketten und Operatoren eines JS/TS-Quelltexts ---------- */
function tokens(src) {
  const out = []; let i = 0, line = 1, last = '';
  const regexOk = () => !last || /[(,=:[!&|?{};+\-*%<>~^]$/.test(last) || /^(return|typeof|case|in|of|new|delete|void|throw|else)$/.test(last);
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); for (let k = i; k < (e < 0 ? src.length : e); k++) if (src[k] === '\n') line++; i = e < 0 ? src.length : e + 2; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1, v = '';
      while (j < src.length && src[j] !== c) { if (src[j] === '\\') { const n = src[j + 1]; v += n === 'n' ? '\n' : n === 't' ? '\t' : n === 'u' ? String.fromCharCode(parseInt(src.slice(j + 2, j + 6), 16)) : n; j += n === 'u' ? 6 : 2; } else { if (src[j] === '\n') break; v += src[j++]; } }
      out.push({ t: 's', v, line, p: i, e: j + 1 }); last = 's'; i = j + 1; continue;
    }
    if (c === '`') { // Vorlage: ${…} wird {*}
      let j = i + 1, v = '', startLine = line, inner = [];
      while (j < src.length && src[j] !== '`') {
        if (src[j] === '\\') { v += src[j + 1] === 'n' ? '\n' : src[j + 1]; j += 2; continue; }
        if (src[j] === '$' && src[j + 1] === '{') {
          let d = 1, k = j + 2; while (k < src.length && d) { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; }
          inner.push(src.slice(j + 2, k - 1)); v += '{*}'; j = k; continue;
        }
        if (src[j] === '\n') line++;
        v += src[j++];
      }
      out.push({ t: 's', v, line: startLine, tpl: true, p: i, e: j + 1, inner });
      for (const x of inner) for (const tk of tokens(x)) if (tk.t === 's') out.push({ ...tk, line: startLine, p: undefined, e: undefined, innerOf: true });
      last = 's'; i = j + 1; continue;
    }
    if (c === '/' && regexOk()) { let j = i + 1, cls = false; while (j < src.length && src[j] !== '\n') { if (src[j] === '\\') { j += 2; continue; } if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; else if (src[j] === '/' && !cls) break; j++; } j++; while (/[a-z]/.test(src[j] || '')) j++; i = j; last = 'r'; continue; }
    const w = src.slice(i).match(/^[A-Za-z_$][\w$]*/);
    if (w) { out.push({ t: 'w', v: w[0], line, p: i, e: i + w[0].length }); last = w[0]; i += w[0].length; continue; }
    const num = src.slice(i).match(/^\d[\d._a-fA-FxXn]*/);
    if (num) { out.push({ t: 'n', v: num[0], line, p: i, e: i + num[0].length }); last = 'n'; i += num[0].length; continue; }
    const op = src.slice(i).match(/^(=>|===|!==|==|!=|<=|>=|&&|\|\||\?\?|\?\.|\.\.\.|\+\+|--|[-+*/%=<>!&|^~?:;,.(){}[\]])/);
    const o = op ? op[0] : c;
    out.push({ t: 'o', v: o, line, p: i, e: i + o.length }); last = o; i += o.length;
  }
  return out;
}

/* ---------- Einheiten: einzelne Texte und zusammengesetzte Muster ---------- */
const CLASSES = new Set(['notranslate', 'no', 'yes']);
for (const f of readdirSync(join(ROOT, 'public')).filter(f => f.endsWith('.css'))) for (const m of readFileSync(join(ROOT, 'public', f), 'utf8').matchAll(/\.([a-zA-Z_][\w-]*)/g)) CLASSES.add(m[1]);
const FIRST = new Set(Object.keys(EN).map(k => k.split(/\s+/)[0]).filter(w => /^[a-zäöüß]{3,}$/.test(w)));
const letters = s => /[A-Za-zÄÖÜäöüß]{2,}/.test(s);
/** Sieht nach Oberflächentext aus (nicht nach Schlüssel, CSS, Adresse, Selektor …). */
function uiText(s) {
  const x = s.trim();
  if (!x || !letters(x) || SKIP.has(x)) return false;
  if (/^(https?:|mailto:|\/|#|\.|data:|[a-z]+:\/\/)/.test(x)) return false;
  if (/^[a-z][\w.$-]*$/.test(x)) return false; // schlüssel, klasse, id
  if (/^[a-z-]+(:| )[^ ]*;/.test(x) || /^[\w-]+:\s*[^;]+;?$/.test(x) && /(\d(px|em|rem|%|s)\b|var\(|#[0-9a-f]{3}\b|\b(none|auto|flex|grid|block|solid|inherit)\b)/.test(x) && !/[.!?] [A-ZÄÖÜ]/.test(x)) return false; // CSS
  if (/^[\w.-]+\.(js|css|png|svg|json|html|pdf|csv|ics|webmanifest)$/.test(x)) return false;
  if (/^[A-Z_]{2,}$/.test(x) && !/^(LÖSCHEN|OK)$/.test(x)) return false; // KONSTANTE
  if (/^(GET|POST) /.test(x)) return false;
  if (/^\s*(SELECT|FROM|INSERT|UPDATE|DELETE|WITH|CREATE|REPLACE)\b/.test(x) && /\b(FROM|INTO|SET|WHERE|TABLE)\b/.test(x)) return false; // SQL
  if (/\bjson_(extract|object)\(|\bCOALESCE\(/.test(x)) return false; // SQL-Bruchstück
  if (/^<\?xml|^\[Content_Types\]|^xl\//.test(x)) return false; // Excel-Innereien
  if (/^[a-z0-9{}*\/._-]+$/.test(x) && x.includes('/')) return false; // API-Pfad
  if (/^[a-z]+(\.[a-z]+)+$/i.test(x)) return false; // cv.adminToken
  if (/^[\w-]+(\s+[\w-]+)*$/.test(x) && /^[a-z]/.test(x) && !/[äöüß]/.test(x) && !/\b(und|oder|der|die|das|mit|für|nicht|ist|ein|eine)\b/.test(x) && (!/\s/.test(x) || CLASSES.has(x.split(/\s+/)[0]) || !FIRST.has(x.split(/\s+/)[0]))) return false; // „btn btn-ghost“ (Klassenliste, es sei denn das erste Wort ist ein deutsches Wort aus dem Wörterbuch)
  if (/[<>]/.test(x) && /<\/?[a-z]/i.test(x) && !/[A-ZÄÖÜ][a-zäöüß]+ [a-zäöüß]/.test(x)) return false; // HTML ohne Satz
  return true;
}
const CLOSE = { '(': ')', '[': ']', '{': '}' };
const ENK = new Set(Object.keys(EN).map(k => k.replace(/\{~\}/g, '{*}')));
function units(src, file, loose) {
  const tk = tokens(src), res = [], used = new Set();
  /** Steht Token i innerhalb von T(…) / tf(…)? (Klammern rückwärts abzählen; höchstens 600 Zeichen zurück.) */
  const inT = i => { let d = 0; for (let k = i - 1; k >= 0 && k > i - 600; k--) { const v = tk[k].v; if (tk[k].t !== 'o') continue; if (')]}'.includes(v)) d++; else if ('([{'.includes(v)) { if (d) d--; else if (v === '(' && (tk[k - 1]?.v === 'T' || tk[k - 1]?.v === 'tf' || tk[k - 1]?.v === 'pluralT' || tk[k - 1]?.v === 'plural' || tk[k - 1]?.v === 'tH')) return true; } } return false; };
  for (let i = 0; i < tk.length; i++) {
    if (tk[i].t !== 's' || used.has(i)) continue;
    // Kette aus Operanden mit + auf gleicher Klammerebene
    const parts = [], idx = [], ops = [];
    let j = i, ok = true;
    // Ein Operand vor dem Text („x + ' Tage'“)? Dann gehört er als {*} davor.
    if (i >= 2 && tk[i - 1].v === '+' && tk[i - 2].t !== 's') { parts.push('{*}'); ops.push({ s: false, lead: true, a: i - 2 }); }
    for (;;) {
      // Operand lesen
      if (tk[j] && tk[j].t === 's' && (tk[j + 1]?.v === '+' || tk[j + 1]?.v !== '.' && tk[j + 1]?.v !== '[')) { parts.push(tk[j].v); idx.push(j); ops.push({ s: true, a: j, b: j }); j++; }
      else {
        let d = 0, k = j;
        while (k < tk.length) { const v = tk[k].v; if (tk[k].t === 'o') { if (v in CLOSE) d++; else if (')]}'.includes(v)) { if (!d) break; d--; } else if (!d && (v === '+' || /^(,|;|\?|:|&&|\|\||\?\?|=>|===|!==|==|!=)$/.test(v))) break; } k++; }
        if (k === j) { ok = false; break; }
        parts.push('{*}'); ops.push({ s: false, a: j, b: k - 1 }); j = k;
      }
      if (tk[j] && tk[j].t === 'o' && tk[j].v === '+') { j++; continue; }
      break;
    }
    if (!ok || idx.length < 1) { idx.length = 0; }
    const joined = parts.join('').replace(/(\{\*\}){2,}/g, '{*}');
    if (parts.length > 1 && idx.length && letters(joined.replace(/\{\*\}/g, ''))) {
      idx.forEach(x => used.add(x));
      if (!/^[\w{}*\/.?=#:-]+$/.test(joined) && (uiText(joined.replace(/\{\*\}/g, ' x ')) || loose && ENK.has(joined.trim()))) res.push({ key: joined.trim(), line: tk[i].line, file, wrapped: inT(i), chain: ops, ui: uiText(joined.replace(/\{\*\}/g, ' x ')) });
      continue;
    }
    const cmpAdj = /^(===|!==|==|!=)$/.test(tk[i - 1]?.v || '') || /^(===|!==|==|!=)$/.test(tk[i + 1]?.v || '') || tk[i - 1]?.v === 'case';
    if (uiText(tk[i].v) || loose && !cmpAdj && ENK.has(tk[i].v.trim()) && /[a-zäöüß]{2}/.test(tk[i].v)) res.push({ key: tk[i].v.trim(), line: tk[i].line, file, wrapped: inT(i), single: i, ui: uiText(tk[i].v) });
  }
  return res;
}
function htmlUnits(html, file) {
  const res = [], body = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, m => m.replace(/[^\n]/g, ' ')).replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '));
  const lineAt = p => body.slice(0, p).split('\n').length;
  const ent = s => s.replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  for (const m of body.matchAll(/>([^<]+)</g)) { const v = ent(m[1]).trim(); if (uiText(v)) res.push({ key: v.replace(/\s+/g, ' '), line: lineAt(m.index), file }); }
  for (const m of body.matchAll(/\s(placeholder|aria-label|title|alt)="([^"]*)"/g)) { const v = ent(m[2]).trim(); if (uiText(v)) res.push({ key: v, line: lineAt(m.index), file }); }
  return res;
}
// Wo Meldungen des Servers entstehen: direkt im Aufruf, als Konstante (DEMO_BLOCKED_MSG = '…'), als Text einer Sperre (checkLock, attempt),
// als Feldname in line(…)/text(…) („Bitte {*} eingeben.“) oder als Rückmeldung in der Antwort (message, why, reason, warnings)
const MESSAGE = /\b(fail|bad|ApiError|MailError|checkLock|attempt|expect|line|oneLine)\(|\b(text|date|clock)\((b|d)\.|error:|throw |\b(message|why|reason|warnings):|\bconst [A-Z][A-Z0-9_]{3,}(: string)? = (\(.*?\) => )?['`]/;
function serverUnits(src, file) {
  const res = [];
  for (const u of units(src, file)) {
    const lines = src.split('\n'), l = lines[u.line - 1] || '';
    if (MESSAGE.test(l) || /fail\(|ApiError\(/.test(lines[u.line - 2] || '')) { if (!/i18n-ok/.test(l)) res.push(u); }
    // Texte, die der Server für die Oberfläche liefert: Hinweise (w.push), Beschreibungen von Modulen, Platzhaltern, Schnellauswahl, Allergenen
    else if (/\b(w|warn|warnings|hints)\.push\(|\b(desc|hint|label|info|title|name|sub|cat|what|example):\s*['`]/.test(l)) res.push(u);
  }
  return res;
}
export { tokens, units, uiText };
if (import.meta.url !== 'file://' + process.argv[1]) { /* als Bibliothek geladen */ }
const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

const all = [];
for (const f of readdirSync(join(ROOT, 'public')).sort()) {
  const p = join(ROOT, 'public', f);
  // rechtsform.js: Zeilen mit [Platzhaltern] sind Bausteine der Impressum-Vorlage und liegen dort zweisprachig nebeneinander
  if (f.endsWith('.js') && !SKIP_FILES.has(f)) all.push(...units(readFileSync(p, 'utf8'), 'public/' + f).filter(u => f !== 'rechtsform.js' || !/\[[^\]]+\]/.test(u.text ?? u.key ?? u.v ?? '')));
  if (f.endsWith('.html')) all.push(...htmlUnits(readFileSync(p, 'utf8'), 'public/' + f));
}
for (const p of walk(join(ROOT, 'client/pinnwand')).filter(p => p.endsWith('.js'))) all.push(...units(readFileSync(p, 'utf8'), relative(ROOT, p)));
for (const p of walk(join(ROOT, 'src')).filter(p => p.endsWith('.ts') && !p.includes('/demo/daten') && !p.includes('/demo/belege') && !p.includes('/demo/demo-rechnungen') && !p.includes('/i18n/') && !p.endsWith('rechnung/layout.ts') && !p.endsWith('rechnung/zahlteil.ts') && !p.endsWith('src/finanzamt.ts') && !p.endsWith('rechnung/mailtext.ts')) /* Rechnungsvorlage und -mail: Wortlaut je Ausführung, keine Oberfläche */) all.push(...serverUnits(readFileSync(p, 'utf8'), relative(ROOT, p)));

// Umgestellter Code (Weg 1): Text der App geht dort durch T('…') bzw. tf('… {*}', wert); Namen und Texte von Menschen werden nie übersetzt.
// Jede Stelle mit deutschem Text ohne T()/tf() in diesen Dateien ist ein Fehler. Ausnahme: „// i18n-ok“ in derselben Zeile.
// Die Dateien stehen in tools/i18n-umgestellt.json.
const MIGRATED = JSON.parse(readFileSync(join(ROOT, 'tools/i18n-umgestellt.json'), 'utf8'));
const unwrapped = [], unknownT = [];
for (const f of MIGRATED) {
  const src = readFileSync(join(ROOT, f), 'utf8'), lines = src.split('\n');
  for (const u of units(src, f, true)) if (!u.wrapped && !/i18n-ok/.test(lines[u.line - 1] || '')) unwrapped.push(u);
  // T('…') / tf('…') mit einem Text, den das Wörterbuch nicht kennt (auch einzelne kleine Wörter): bliebe auf Englisch deutsch
  const tk0 = tokens(src);
  for (let i = 2; i < tk0.length; i++) {
    const v = tk0[i].v;
    if (tk0[i].t !== 's' || tk0[i - 1].v !== '(' || !['T', 'tf'].includes(tk0[i - 2].v) || !(tk0[i + 1]?.v === ')' || tk0[i + 1]?.v === ',')) continue;
    if (!/[A-Za-zÄÖÜäöüß]{2}/.test(v) || ENK.has(v.trim()) || SKIP.has(v.trim()) || /i18n-ok/.test(lines[tk0[i].line - 1] || '')) continue;
    unknownT.push({ key: v.trim(), line: tk0[i].line, file: f });
  }
  // tH('<p>Text <b>fett</b></p>', werte…): Druckseiten – jeder Text zwischen den Tags muss im Wörterbuch stehen; kein + mit Nicht-Text im ersten Argument
  for (let i = 2; i < tk0.length; i++) {
    if (tk0[i].t !== 's' || tk0[i - 1].v !== '(' || tk0[i - 2].v !== 'tH') continue;
    let j = i, html = tk0[i].v;
    while (tk0[j + 1]?.v === '+' && tk0[j + 2]?.t === 's') { html += tk0[j + 2].v; j += 2; }
    if (tk0[j + 1]?.v === '+') { unknownT.push({ key: '(tH: Text mit + zusammengesetzt – Werte gehören als Argument dahinter)', line: tk0[i].line, file: f }); continue; }
    if (/i18n-ok/.test(lines[tk0[i].line - 1] || '')) continue;
    for (const seg of html.split(/<\/?(?:div|p|h[1-6]|li|ul|ol|table|thead|tbody|tr|td|th|span|main|footer|header|section|button|a|img|script|style)\b[^>]*>/i)) {
      const key = seg.replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
      if (/[A-Za-zÄÖÜäöüß]{2}/.test(key) && !ENK.has(key) && !SKIP.has(key)) unknownT.push({ key, line: tk0[i].line, file: f });
    }
  }
  // pluralT(n, 'Person', 'Personen') / plural(...): beide Wörter müssen im Wörterbuch stehen
  for (let i = 0; i < tk0.length - 2; i++) {
    if (tk0[i].t !== 'w' || !['pluralT', 'plural'].includes(tk0[i].v) || tk0[i + 1].v !== '(') continue;
    let d = 0;
    for (let k = i + 1; k < tk0.length; k++) {
      const x = tk0[k];
      if (x.t === 'o' && '([{'.includes(x.v)) d++; else if (x.t === 'o' && ')]}'.includes(x.v)) { d--; if (!d) break; }
      else if (x.t === 's' && d === 1 && tk0[k - 1].v === ',' && (tk0[k + 1]?.v === ',' || tk0[k + 1]?.v === ')') && !ENK.has(x.v.trim()) && !SKIP.has(x.v.trim()) && !/i18n-ok/.test(lines[x.line - 1] || '')) unknownT.push({ key: x.v.trim(), line: x.line, file: f });
    }
  }
  // Auch einzelne kleingeschriebene Wörter („frei“, „voll“), die im Wörterbuch stehen: units() hält sie für Schlüssel/Klassen
  const tk = tokens(src);
  for (let i = 0; i < tk.length; i++) {
    const v = tk[i].v;
    if (tk[i].t !== 's' || !/^[a-zäöüß]{3,}$/.test(v) || !Object.prototype.hasOwnProperty.call(EN, v) || /i18n-ok/.test(lines[tk[i].line - 1] || '')) continue;
    if (tk[i + 1]?.v === ':' && tk[i - 1]?.v !== '?') continue; // Objektschlüssel
    const opsBefore = [tk[i - 3], tk[i - 2], tk[i - 1]].filter(x => x?.t === 'o').map(x => x.v).join(''), opsAfter = [tk[i + 1], tk[i + 2], tk[i + 3]].filter(x => x?.t === 'o').map(x => x.v).join('');
    if (/(===|!==|==|!=)$/.test(opsBefore) || /^(===|!==|==|!=)/.test(opsAfter) || (tk[i - 1]?.v === 'case')) continue; // Vergleich mit Datenwert
    let wrapped = false, d = 0;
    for (let k = i - 1; k >= 0 && k > i - 600; k--) { const x = tk[k].v; if (tk[k].t !== 'o') continue; if (')]}'.includes(x)) d++; else if ('([{'.includes(x)) { if (d) d--; else if (x === '(' && ['T', 'tf', 'pluralT', 'plural', 'tH'].includes(tk[k - 1]?.v)) { wrapped = true; break; } } }
    if (!wrapped && !unwrapped.some(u => u.file === f && u.line === tk[i].line && u.key === v)) unwrapped.push({ key: v, line: tk[i].line, file: f });
  }
}

const keys = Object.keys(EN);
const EN_KEYS = new Set(Object.keys(EN).map(k => k.replace(/\{~\}/g, '{*}')));
const covered = k => EN_KEYS.has(k) || SKIP.has(k);
const lineCache = new Map(), okLine = u => { if (!MIGRATED.includes(u.file)) return false; if (!lineCache.has(u.file)) lineCache.set(u.file, readFileSync(join(ROOT, u.file), 'utf8').split('\n')); return /i18n-ok/.test(lineCache.get(u.file)[u.line - 1] || ''); };
const missing = all.filter(u => !covered(u.key) && !okLine(u) && !(u.wrapped && /<[a-z\/]/i.test(u.key)));
const uniq = new Map(); for (const u of missing) if (!uniq.has(u.key)) uniq.set(u.key, u.file + ':' + u.line);

if (process.argv.includes('--liste')) {
  const byFile = {}; for (const [k, w] of uniq) (byFile[w.split(':')[0]] ||= []).push([w.split(':')[1], k]);
  console.log(JSON.stringify(byFile, null, 1));
} else if (process.argv.includes('--unbenutzt')) {
  const seen = new Set(all.map(u => u.key));
  console.log(keys.filter(k => !seen.has(k)).join('\n'));
} else {
  const files = {}; for (const [, w] of uniq) { const f = w.split(':')[0]; files[f] = (files[f] || 0) + 1; }
  console.log(`Übersetzung: ${uniq.size} Texte ohne Englisch (von ${new Set(all.map(u => u.key)).size}), ${keys.length} Einträge.`);
  for (const [f, n] of Object.entries(files).sort((a, b) => b[1] - a[1])) console.log('  ' + String(n).padStart(4) + '  ' + f);
  if (unknownT.length) {
    console.log(`\nT()/tf() mit Text ohne Wörterbucheintrag: ${unknownT.length}`);
    for (const u of unknownT) console.log('  ' + u.file + ':' + u.line + '  ' + u.key.slice(0, process.env.VOLL ? 9999 : 90));
  }
  if (unwrapped.length) {
    console.log(`\nUmgestellte Dateien: ${unwrapped.length} Texte ohne T() / tf():`);
    for (const u of unwrapped.slice(0, process.argv.includes('--alle') ? Infinity : 40)) console.log('  ' + u.file + ':' + u.line + '  ' + u.key.slice(0, process.env.VOLL ? 9999 : 90));
    if (unwrapped.length > 40 && !process.argv.includes('--alle')) console.log('  … und ' + (unwrapped.length - 40) + ' weitere');
  } else if (MIGRATED.length) console.log(`Umgestellte Dateien (${MIGRATED.length}): alle Texte gehen durch T() / tf().`);
  process.exit((uniq.size || unwrapped.length || unknownT.length) && process.argv.includes('--streng') ? 1 : 0);
}
