// Druckansichten für Aushang (alle) und Orga-Hinweise – A4, im Browser „Drucken“ oder „Als PDF sichern“.
// Gleicher Inhalt wie früher druck/build_pdfs.py, aber direkt aus der Verwaltung (PC, iPad, Handy).
import { PAPER, T, tf, pluralT, tH, raw, clk } from './verwaltung-i18n.js';
import { splitSpan } from './essenszeit.js';
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']; // i18n-ok: deutsche Datumsform; die englische steht in span()
const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']; // i18n-ok: deutsche Datumsform

/** „Do–So, 25. – 28. November 2027“ */
export function span(con) {
  const a = new Date(con.firstDay + 'T12:00:00Z'), b = new Date(con.lastDay + 'T12:00:00Z');
  if (window.CV?.lang === 'en') { // „Thu–Sun, 25–28 November 2027“
    const f = (d, o) => d.toLocaleDateString('en-GB', { timeZone: 'UTC', ...o }), wd = d => f(d, { weekday: 'short' });
    if (con.firstDay === con.lastDay) return wd(a) + ', ' + f(a, { day: 'numeric', month: 'long', year: 'numeric' });
    const sameM = a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear(), sameY = a.getUTCFullYear() === b.getUTCFullYear();
    return wd(a) + '–' + wd(b) + ', ' + (sameM ? a.getUTCDate() : f(a, sameY ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' })) + '–' + f(b, { day: 'numeric', month: 'long', year: 'numeric' });
  }
  const wd = d => WD[d.getUTCDay()], m = d => MON[d.getUTCMonth()];
  if (con.firstDay === con.lastDay) return wd(a) + ', ' + a.getUTCDate() + '. ' + m(a) + ' ' + a.getUTCFullYear();
  const same = a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear();
  const left = same ? a.getUTCDate() + '.' : a.getUTCDate() + '. ' + m(a) + (a.getUTCFullYear() === b.getUTCFullYear() ? '' : ' ' + a.getUTCFullYear());
  return wd(a) + '–' + wd(b) + ', ' + left + ' – ' + b.getUTCDate() + '. ' + m(b) + ' ' + b.getUTCFullYear();
}
const mix = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) + (parseInt(b.slice(i, i + 2), 16) - parseInt(a.slice(i, i + 2), 16)) * t).toString(16).padStart(2, '0')).join('');

const LETTER = PAPER.size === 'Letter';
/** Farben des Farbschemas (heller Modus) aus theme.css der Con; ohne eigenes Schema Grün. */
export async function themeColors(slug, theme) {
  let v = {};
  try {
    const css = await (await fetch(slug ? '/c/' + slug + '/theme.css' : '/api/theme.css?t=' + encodeURIComponent(theme || ''), { cache: 'no-cache' })).text(), m = css.match(/:root\{([^}]*)\}/);
    if (m) for (const [, k, c] of m[1].matchAll(/(--[\w-]+):(#[0-9a-fA-F]{6})/g)) v[k] = c;
  } catch { /* Grün */ }
  const brand = v['--print' /* i18n-ok: CSS */] || v['--brand'] || '#1e6b3c'; // Pastell: kräftigerer Ton, weil auf dem Kopf weiße Schrift steht
  return { brand, soft: v['--brand-soft'] || '#e2efe5', ink: v['--brand-ink'] || '#1a5c34', text: v['--text' /* i18n-ok: CSS */] || '#17231c', muted: v['--muted' /* i18n-ok: CSS */] || '#5b6a60', gold: v['--gold' /* i18n-ok: CSS */] || '#8a5d12', goldSoft: v['--gold-soft' /* i18n-ok: CSS */] || '#f7ead0', box: v['--bg' /* i18n-ok: CSS */] || '#f4f1ea', line: v['--border' /* i18n-ok: CSS */] || '#e2dacb', light: mix(brand, '#ffffff', 0.4), dark: mix(brand, '#000000', 0.32), kicker: mix(brand, '#ffffff', 0.72), sub: mix(brand, '#ffffff', 0.86) };
}

/* Mehrseitige Dokumente: werden beim Öffnen in echte A4-Blätter aufgeteilt (Bildschirm = Druck),
   jedes Blatt mit Fußzeile und „Seite x von y“ – in allen Browsern, auch Safari. */
const SHEETS = c => `.sheet{width:${PAPER.w}mm;height:${PAPER.h}mm;margin:12px auto;background:#fff;position:relative;overflow:hidden;box-shadow:0 2px 12px rgb(0 0 0/.2)}
.sheet-body{position:absolute;left:0;right:0;top:14mm;bottom:15mm;overflow:hidden}
.sheet.first .sheet-body{top:0}
.sheet-body>:not(.band):not(.warnband){margin-left:18mm;margin-right:18mm}
.sheet-body>table{width:calc(100% - 36mm)}
.sheet-body>:first-child{margin-top:0}
.sheet-body>.band+:not(.warnband),.sheet-body>.warnband+*{margin-top:6mm}
.sheet-foot{position:absolute;left:18mm;right:18mm;bottom:0;height:15mm;display:flex;justify-content:space-between;align-items:center;gap:6mm;border-top:.8pt solid ${c.line};font:8.5pt system-ui,sans-serif;color:${c.muted}}
#src{display:none}
@media print{.sheet{margin:0;box-shadow:none;break-after:page}.sheet:last-child{break-after:auto}}`;
function css(c, multi) {
  return '@page{size:' + PAPER.size + ';margin:0}' + (multi ? SHEETS(c) : '') + /* i18n-ok: CSS */ `*{box-sizing:border-box}html,body{margin:0}
body{font:10.5pt/1.4 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif;color:${c.text};background:#ddd;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bar{position:sticky;top:0;display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:10px 14px;background:#fff;border-bottom:1px solid #ccc;font-size:13px;z-index:2}
.bar button{font:inherit;font-weight:700;padding:9px 16px;border-radius:10px;border:0;background:${c.brand};color:#fff;cursor:pointer}
.page{width:${PAPER.w}mm;min-height:${PAPER.h}mm;margin:12px auto;background:#fff;position:relative;display:flex;flex-direction:column;box-shadow:0 2px 12px rgb(0 0 0/.2)}
.band{background:${c.brand};color:#fff;display:flex;align-items:center;gap:7mm;padding:7mm 18mm;min-height:44mm}
.band.dark{background:${c.dark}}
.band img{width:30mm;height:30mm;border-radius:50%;background:#fff;object-fit:contain;padding:2mm;flex:none}
.kicker{font-size:9.5pt;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:${c.kicker}}
.band h1{margin:1mm 0;font-size:28pt;line-height:1.05;font-weight:900}
.band .sub{color:${c.sub};font-weight:500;font-size:12pt}
.warnband{background:#b4380a;color:#fff;text-align:center;font-weight:900;font-size:10.5pt;padding:2.5mm;letter-spacing:.04em}
main{padding:6mm 18mm 0;flex:1}
h2{margin:0;font-size:21pt;line-height:1.15;font-weight:900}
h3{margin:6mm 0 2.5mm;font-size:13.5pt;font-weight:900}
.hero{display:flex;gap:9mm;align-items:center}
.qr{width:49mm;height:49mm;flex:none;border:1.2pt solid ${c.line};border-radius:4mm;padding:4mm;background:#fff}
.qr svg{display:block;width:100%;height:100%}
.hero p{margin:3mm 0 0;color:${c.muted};font-size:10.8pt}
.hero .url{color:${c.brand};font-weight:600;font-size:8.6pt;margin-top:2mm;word-break:break-all}
.steps{display:grid;grid-template-columns:1fr 1fr;gap:2.2mm 5mm;position:relative}
.step{border-radius:4mm;padding:2.8mm 4mm 2.8mm 6mm;background:${c.box}}
.step.first{background:${c.soft}}
.step b.t{display:flex;align-items:center;gap:2.5mm;font-size:11.5pt;margin-bottom:1mm}
.step b.t::before{content:"";width:3.2mm;height:3.2mm;border-radius:50%;background:${c.brand};flex:none}
.step.first b.t::before{background:${c.dark}}
.step p{margin:0;font-size:9pt;line-height:1.3}
.steps>.step:nth-of-type(odd):last-of-type{grid-column:1/-1}
.url-big{color:${c.brand};font-weight:700;font-size:13pt;margin:1.5mm 0 0;word-break:break-all}.lead p{margin:2mm 0 0;font-size:10.8pt}.lead .url-big{font-size:13pt}
.glance{display:grid;grid-template-columns:1fr 1fr;gap:2.5mm 5mm}.box{border:1pt solid ${c.line};border-radius:4mm;padding:2.5mm 4mm;font-size:9.5pt;line-height:1.35;min-width:0;overflow-wrap:anywhere}
.box>b.t{display:block;color:${c.ink};font-size:11.5pt;margin-bottom:1mm}.box p{margin:0}.box p+p{margin-top:.6mm}.glance>.wide,.glance>.prog{grid-column:1/-1}
.prog .row{display:grid;grid-template-columns:var(--when) minmax(0,1fr);gap:3mm;padding:.7mm 0;border-top:.5pt solid ${c.line}}.prog .row:first-child{border-top:0}.prog .row b{font-variant-numeric:tabular-nums}.prog .row span span{color:${c.muted}}
.prog .more{margin-top:1.2mm;font-weight:700}.prog .more[hidden]{display:none}.asof{margin:1.5mm 0 0;color:${c.muted};font-size:8.5pt}.page.eng .box{padding:1.8mm 4mm}.page.eng .prog .row{padding:.4mm 0}
.page.eng .band{min-height:34mm;padding:5mm 18mm}.page.eng .band img{width:24mm;height:24mm}.page.eng .band h1{font-size:23pt}.page.eng main{padding-top:4mm}
.page.eng h3{margin:4mm 0 2mm}.page.eng .qr{width:44mm;height:44mm}.page.eng .step{padding:2mm 4mm 2mm 6mm}.page.eng .pin{margin-top:3.5mm;padding:2.5mm 6mm}.page.eng .help{padding:1.5mm 4mm}.page.eng footer{margin-top:3mm;padding-bottom:5mm}
.or{position:absolute;left:50%;top:5mm;transform:translateX(-50%);background:${c.gold};color:#fff;font-weight:900;font-size:9pt;border-radius:3mm;padding:.6mm 2.6mm}
.pin{margin-top:5mm;background:${c.goldSoft};border-radius:4mm;padding:3.5mm 6mm}
.pin b.t{display:block;color:${c.gold};font-size:12pt;font-weight:900;margin-bottom:1mm}
.pin p{margin:0;font-size:9.4pt}
.help{border-radius:2.5mm;padding:2mm 4mm;font-size:9.1pt}
.help:nth-child(odd){background:${c.soft}}
.help b.t{color:${c.ink}}
footer{margin:4mm 18mm 0;border-top:.8pt solid ${c.line};padding:3mm 0 6mm;color:${c.muted};font-weight:500;font-size:9.5pt;display:flex;justify-content:space-between}
.orga-qr{display:flex;gap:7mm;align-items:center;margin-bottom:2mm}
.orga-qr .qr{width:43mm;height:43mm;border:1.6pt solid #b4380a}
.orga-qr p{margin:1.5mm 0 0;font-size:9.6pt}
.orga-qr .key{color:#b4380a;font-size:9.1pt}
table{width:100%;border-collapse:collapse}
td{padding:1.8mm 3mm;vertical-align:top;font-size:8.9pt;line-height:1.3}
td:first-child{width:50mm;font-weight:700;font-size:9.1pt}
tr:nth-child(odd) td{background:${c.box}}
tr{break-inside:avoid}
ul{margin:0;padding-left:5mm}
li{margin:0 0 1.4mm;font-size:9.1pt;line-height:1.32}
li::marker{color:${c.brand}}
h3{break-after:avoid}
li,.orga-qr,.step,.help,.pin{break-inside:avoid}h3{break-after:avoid}h3+table tr:first-child,h3+ul li:first-child{break-before:avoid}
@media print{body{background:#fff}.bar{display:none}.page{margin:0;box-shadow:none;min-height:auto}.page.one{height:297mm;overflow:hidden}}` +
    // Der Aushang ist genau für A4 gesetzt: auf US Letter als Ganzes etwas kleiner, mittig
    (LETTER ? /* i18n-ok: CSS */ '.page.one{width:210mm;min-height:297mm;zoom:.939}@media print{.page.one{margin:0 auto;min-height:auto}}' : '') +
    // Orga-Hinweise: Letter ist 18 mm kürzer – etwas enger, damit es bei zwei Seiten bleibt
    (LETTER && multi ? /* i18n-ok: CSS */ 'td{padding:1.1mm 3mm}li{margin-bottom:.8mm}' : '');
}
/** Wort mitten im Satz: im Englischen klein („first and last name“). */
const mid = s => (window.CV?.lang === 'en' ? s.charAt(0).toLowerCase() + s.slice(1) : s);
function shell(w, title, c, body, multi) {
  w.document.open();
  w.document.write('<!doctype html><html lang="' + (window.CV?.lang === 'en' ? 'en' : 'de') + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(title) + '</title><style>' + css(c, multi) + '</style></head><body>' +
    tH('<div class="bar"><script src="/druckseite.js" defer></script><button data-drucken>Drucken / als PDF sichern</button><span>Tipp: im Druckdialog „Hintergrundgrafiken“ einschalten, falls die Farben fehlen.</span></div>') +
    (multi ? '<div id="src" data-foot="' + esc(multi) + '" data-page-of="' + esc(tf('Seite {*} von {*}', '\u0001', '\u0002')) + '">' + body + '</div><div id="sheets"></div>' : body) + '</body></html>');
  w.document.close(); w.focus();
}

const stepBox = (t, b, first) => '<div class="step' + (first ? ' first' : '') + '"><b class="t">' + t + '</b><p>' + b + '</p></div>';
const helpBox = (t, b) => '<div class="help"><b class="t">' + t + '</b>  ' + b + '</div>';
/**
 * Aushang auf genau eine Seite bringen: Erst messen (Schrift und Textlängen sind je Gerät, Sprache und Con verschieden), dann so viele
 * Zusatzpunkte einsetzen, wie noch passen. Ist schon der Grundtext zu lang, wird enger gesetzt und zur Not verkleinert – nie abgeschnitten.
 */
function seite(w) {
  const page = w.document.querySelector('.page.one'); if (!page) return null;
  const max = page.offsetWidth * 297 / 210 + 1, fits = () => page.offsetHeight <= max, main = page.querySelector('main');
  const node = h => { const t = w.document.createElement('template'); t.innerHTML = h; return t.content.firstChild; };
  const put = (box, html) => { const n = html.map(node); box.append(...n); if (fits()) return true; n.forEach(x => x.remove()); return false; };
  /** Grundtext passt nicht: enger setzen, dann verkleinern (bis min Prozent). true = musste verkleinert werden. */
  const shrink = min => { if (!fits()) page.classList.add('eng'); for (let z = 98; z >= min && !fits(); z -= 2) main.style.zoom = z / 100; return !!main.style.zoom; };
  return { page, main, fits, put, node, shrink };
}
/** Schritte füllen immer ganze Zeilen (zwei nebeneinander); bleibt einer übrig, nimmt er die volle Breite. */
function zusaetze({ main, put }, steps, helps) {
  const stepsEl = main.querySelector('.steps'), helpsEl = main.lastElementChild;
  const rest = steps.slice(); if (stepsEl.querySelectorAll('.step').length % 2 && rest.length) { if (put(stepsEl, rest.slice(0, 1))) rest.shift(); }
  while (rest.length && put(stepsEl, rest.slice(0, 2))) rest.splice(0, 2);
  if (rest.length) put(stepsEl, rest.slice(0, 1));
  helps.forEach(h => put(helpsEl, [h]));
}
function fuelleSeite(w, steps, helps) {
  const s = seite(w); if (!s || s.shrink(70)) return;
  zusaetze(s, steps, helps);
}
/** Ohne QR-Code: erst so viele Programmzeilen wie möglich, dann weitere Schritte, PIN-Tipp und Hilfen. */
function fuelleOhneQr(w, rows, steps, pinBox, helps) {
  const s = seite(w); if (!s) return;
  const list = s.main.querySelector('.prog .rows'), more = s.main.querySelector('.prog .more');
  const show = n => { if (!list) return; list.innerHTML = rows.slice(0, n).join(''); more.hidden = n === rows.length; };
  let n = Math.min(3, rows.length); show(n);
  const small = s.shrink(50); // ein paar Programmzeilen gehören zum Grundtext
  show(rows.length);
  if (!s.fits()) { while (n < rows.length) { show(n + 1); if (!s.fits()) break; n++; } show(n); return; }
  if (small) return;
  zusaetze(s, steps, []);
  if (pinBox) { const el = s.node(pinBox); s.main.querySelector('.steps').after(el); if (!s.fits()) el.remove(); }
  zusaetze(s, [], helps);
}

/* ---------- Aushang ohne QR-Code: „Auf einen Blick“ ---------- */
const dayMs = d => Date.parse(d + 'T12:00:00Z');
/** Aufeinanderfolgende Tage zusammenfassen: ['…-26', '…-27', '…-28', '…-30'] → [['…-26', '…-28'], ['…-30', '…-30']]. */
export function dayRuns(dates) {
  const out = [];
  for (const d of [...dates].sort()) { const last = out[out.length - 1]; if (last && dayMs(d) - dayMs(last[1]) === 864e5) last[1] = d; else out.push([d, d]); }
  return out;
}
/** Essenszeit für die Anzeige („8-10 Uhr“ → „08:00–10:00“); leer, wenn keine Uhrzeit darin steht. */
export function mealTime(text) {
  const t = String(text ?? '').trim(), p = splitSpan(t);
  if (p && p.from) return p.to ? p.from + '–' + p.to : p.from;
  return /\d\s*(?:[:.]\d{2}|uhr\b|[ap]\.?m\b)/i.test(t) ? t : '';
}
/** Angebotene Mahlzeiten mit Uhrzeit, gleiche Zeiten je Mahlzeit zusammengefasst: [{ meal, times: [{ time, dates }] }]. */
export function mealGroups(essen, plan, dates) {
  return ['fruehstueck', 'mittag', 'abend'].map(meal => {
    const times = new Map();
    for (const d of dates) {
      const time = (plan?.[d] || []).includes(meal) ? mealTime(essen?.[d]?.[meal]) : '';
      if (time) times.set(time, [...(times.get(time) || []), d]);
    }
    return { meal, times: [...times].map(([time, list]) => ({ time, dates: list })) };
  }).filter(g => g.times.length);
}
/** Programmpunkte für den Aushang, nach Beginn sortiert; läuft die Con schon, nur die kommenden. */
export function upcoming(items, conStartMs, now) {
  return (items || []).filter(p => now < conStartMs || p.startMs >= now).sort((a, b) => a.startMs - b.startMs);
}

/** Kästen „Auf einen Blick“ – nur was diese Con eingestellt hat. Alles von Menschen Eingegebene geht durch esc(). */
function glance({ con, rooms, infos }, has, now) {
  const loc = window.CV?.locale || 'de-DE', zone = con.timeZone || 'Europe/Berlin', dates = con.days.map(d => d.date);
  const fmt = (ms, o, tz = 'UTC') => new Date(ms).toLocaleString(loc, { timeZone: tz, ...o });
  const wd = d => fmt(dayMs(d), { weekday: 'short' }).replace(/\.$/, ''), dm = d => fmt(dayMs(d), { day: 'numeric', month: 'numeric' });
  const day = d => wd(d) + (dates.length > 7 ? ' ' + dm(d) : ''), uhr = hm => tf('{*} Uhr', hm);
  const dateIn = ms => new Date(ms).toLocaleDateString('sv-SE', { timeZone: zone }), hmIn = ms => new Date(ms).toLocaleTimeString('de-DE', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const at = (d, hm) => wd(d) + ' ' + dm(d) + ', ' + uhr(hm);
  const box = (title, body, cls) => '<div class="box' + (cls ? ' ' + cls : '') + '"><b class="t">' + esc(title) + '</b>' + body + '</div>';
  const p = x => '<p>' + x + '</p>';
  const boxes = [box(T('Zeiten'), p(esc(tf('Beginn: {*}', at(con.firstDay, con.startTime)))) + p(esc(tf('Ende: {*}', at(con.lastDay, con.endTime)))) +
    (con.tablesFromMs > now ? p(esc(tf('Tische eröffnen ab {*}', at(dateIn(con.tablesFromMs), hmIn(con.tablesFromMs))))) : ''))];
  const meals = has('essen') ? mealGroups(infos?.essen, infos?.plan, dates) : [];
  const name = { fruehstueck: T('Frühstück'), mittag: T('Mittagessen'), abend: T('Abendessen') };
  const span = ([a, b]) => a === b ? day(a) : day(a) + (dayMs(b) - dayMs(a) === 864e5 ? ', ' : '–') + day(b);
  if (meals.length) boxes.push(box(T('Essenszeiten'), meals.map(g => p('<b>' + esc(name[g.meal]) + '</b> ' + g.times.map(t =>
    esc(clk(t.time)) + (dates.length > 1 ? ' (' + esc(dayRuns(t.dates).map(span).join(', ')) + ')' : '')).join(', '))).join('')));
  if (has('raeume') && con.tableFields?.room !== false && rooms?.length) boxes.push(box(T('Räume'), p(rooms.map(r => esc(r.name) + (r.hint ? ' (' + esc(r.hint) + ')' : '')).join(', '))));
  const items = has('programm') ? upcoming(infos?.programm, con.startMs, now) : [];
  const rows = items.map(x => '<div class="row"><b>' + esc((dates.length > 1 ? day(dateIn(x.startMs)) + ' ' : '') + clk(hmIn(x.startMs))) + '</b><span>' + esc(x.title) + (x.room ? ' <span>· ' + esc(x.room) + '</span>' : '') + '</span></div>');
  // Zwei Kästen nebeneinander; lange Essenszeiten und Raumlisten brauchen die volle Breite, ein einzelner Rest ebenso
  const wide = h => h.replace('<div class="box', '<div class="box wide');
  let half = -1; // Platz eines Kastens, der noch allein in seiner Zeile steht
  boxes.forEach((h, i) => { if (h.replace(/<[^>]*>/g, '').length > 220) { if (half >= 0) boxes[half] = wide(boxes[half]); half = -1; boxes[i] = wide(h); } else half = half < 0 ? i : -1; });
  if (half >= 0) boxes[half] = wide(boxes[half]);
  // Breite der Zeitspalte: je nach Wochentag, Datum und AM/PM
  const when = (dates.length > 7 ? 29 : dates.length > 1 ? 19 : 11) + (clk('13:00') !== '13:00' ? 7 : 0);
  if (rows.length) boxes.push(box(T('Programm'), '<div class="rows"></div><p class="more" hidden>' + esc(T('Weitere Programmpunkte stehen auf der Pinnwand unter „Infos“.')) + '</p>', 'prog').replace('<div ', '<div style="--when:' + when + 'mm" '));
  const asOf = fmt(now, { day: 'numeric', month: 'numeric', year: 'numeric' }, zone);
  return { html: '<h3>' + esc(T('Auf einen Blick')) + '</h3><div class="glance">' + boxes.join('') + '</div><p class="asof">' + esc(tf('Stand: {*}. Änderungen stehen auf der Pinnwand.', asOf)) + '</p>', rows };
}

/** Aushang für alle: QR-Code zur Pinnwand, so funktioniert’s, PIN, Hilfe. Ohne qr stehen dort Zeiten, Essen, Räume und Programm. */
export function aushang(w, o) {
  const { con, url, logo, qr, kontakt, c } = o;
  const zu = !!con.boardClosed; // Pinnwand nur für Angemeldete (Konto) – sonst Name + PIN
  const nick = con.nameMode === 'nick', NAME = raw(nick ? tH('<b>Nickname</b>') : tH('<b>Vor- und Nachnamen</b>')); // Namensregel der Con
  const on = { ...(con.modules || {}) }, has = m => on[m] !== false, F = con.tableFields || {};
  // Nur beschreiben, was diese Con auch benutzt
  const common = [
    has('spiele') && has('flohmarkt') ? [tH('Spiele &amp; Flohmarkt'), tH('Zeigen, welche Spiele du <b>mitbringst</b>; bei anderen <b>„Will ich spielen“</b> tippen. Spiele <b>verkaufen</b> oder kaufen.')]
      : has('spiele') ? [tH('Mitgebrachte Spiele'), tH('Zeigen, welche Spiele du <b>mitbringst</b>; bei anderen <b>„Will ich spielen“</b> tippen.')]
        : has('flohmarkt') ? [tH('Flohmarkt'), tH('Spiele <b>verkaufen</b> oder kaufen. Der Verkäufer bekommt deine Nachricht.')] : null,
    has('essen') ? [tH('Infos &amp; Essen'), tH('<b>„Infos“</b>: Mitteilungen, Essenszeiten, Gerichte mit Allergenen. <b>Rückfragen zum Essen</b> beantworten, ändern unter <b>„Mein Essen“</b>. <b>Schwere Allergie?</b> Direkt mit der Orga absprechen.')]
      : [tH('Infos'), tH('<b>„Infos“</b>: Mitteilungen und Programm der Orga.')],
  ].filter(Boolean);
  // Zusätzliches, das nur erscheint, solange alles auf eine Seite passt (wichtigstes zuerst, siehe fuelleSeite)
  const moreSteps = [
    F.explainer ? [tH('Regeln erklären'), tH('Am Tisch steht <b>„Regelerklärer benötigt“</b> und du kennst das Spiel? Tipp auf <b>„Ich erkläre die Regeln“</b>, auch ohne mitzuspielen.')] : null,
    has('meinplan') ? [tH('Mein Plan'), tH('<b>„Mein Plan“</b>: deine Partien, Essen und Programm der Reihe nach, auf Wunsch auch im <b>Kalender</b> deines Handys.')] : null,
    has('spielpartner') ? [tH('Noch keine Runde?'), tH('<b>„Runde suchen“</b>: Zeit und Vorlieben angeben. Du siehst passende Tische und kannst eingeladen werden.')] : null,
    [tH('Doch keine Zeit?'), tH('Tipp am Tisch auf <b>„Abmelden“</b>. Dann ist der Platz wieder frei und die Warteliste rückt nach.')],
  ].filter(Boolean);
  const moreHelps = [
    [tH('Kein Handy dabei?'), tH('Die Orga trägt dich gern an einem Tisch ein.')],
    zu ? [tH('Zwei Personen, ein Handy?'), tH('Öffne nacheinander die <b>Anmelde-Links</b> beider Personen. Beide bleiben auf dem Handy.')]
      : [tH('Zwei Personen, ein Handy?'), tH('An deinem Tisch: <b>„⋯“</b> › <b>„Weitere Person“</b>, mit eigenem Namen und eigener PIN.')],
    zu ? [tH('Schneller zur Pinnwand?'), tH('Wähl im Browser-Menü <b>„Zum Home-Bildschirm“</b>, dann ist sie mit einem Tipp da.')] : null,
  ].filter(Boolean);
  const steps = zu ? [
    [tH('Anmelden'), tH('Tipp den <b>Link in deiner Zugangs-Mail</b> an. Fertig, ganz ohne Passwort. Abgelaufen? Tipp ihn trotzdem an, dann gibt es einen neuen.')],
    [tH('Mitspielen'), tH('Tisch antippen › <b>„Mitspielen“</b>. Oder selbst <b>„Tisch eröffnen“</b> und Mitspieler aus der Liste wählen.')],
    [tH('Tisch voll?'), tH('<b>„Auf die Warteliste“</b>: Wird ein Platz frei, rückst du automatisch nach. Mit <b>„Benachrichtigen“</b> meldet sich dein Handy.')],
    [tH('Absprechen'), tH('Am Tisch: <b>„Chat“</b> für Ersteller und Mitspieler. Noch nicht dabei? Über die <b>Sprechblase</b> schreibst du dem Ersteller.')],
    ...common,
  ] : [
    [tH('Mitspielen'), tH('<b>„Mitspielen“</b> antippen, {*} und eine eigene <b>4-stellige PIN</b> eintragen.{*}', NAME, nick ? T(' Auf der Pinnwand steht nur dein Nickname.') : T(' Angezeigt wird z. B. „Anna Al.“.'))],
    [tH('Tisch eröffnen'), tH('<b>„Tisch eröffnen“</b>: Spiel, Tag, Uhrzeit und Plätze. Noch eine Runde? <b>„Neuer Tisch mit diesen Mitspielern“</b>.')],
    [tH('Tisch voll?'), tH('<b>„Auf die Warteliste“</b>: Wird ein Platz frei, rückst du automatisch nach. Mit <b>„Benachrichtigen“</b> meldet sich dein Handy.')],
    [tH('Absprechen'), tH('Am Tisch: <b>„Chat“</b> für Ersteller und Mitspieler. Noch nicht dabei? Über die <b>Sprechblase</b> schreibst du dem Ersteller.')],
    ...common,
  ];
  const helps = zu ? [
    [tH('Link nicht zur Hand?'), tH('Unten auf der Pinnwand <b>„Anmelden &amp; Benachrichtigungen“</b>: E-Mail-Adresse eintragen, <b>„Anmelde-Link per Mail schicken“</b>.')],
    [tH('Neues Handy?'), tH('Auch dort den <b>Link aus der Zugangs-Mail</b> öffnen. Älter als 14 Tage? Trotzdem antippen, dann gibt es einen neuen.')],
    [tH('Keine Benachrichtigung?'), tH('Unten <b>„Anmelden &amp; Benachrichtigungen“</b> › <b>Test senden</b>. iPhone: erst <b>Teilen › „Zum Home-Bildschirm“</b>.')],
    [tH('Seite bleibt leer?'), tH('Im <b>WhatsApp-Browser</b>: Menü › <b>„Im Browser öffnen“</b>. Sonst Internet prüfen.')],
  ] : [
    [tH('Erkennt mich nicht mehr?'), tH('Unten <b>„Anmelden &amp; Benachrichtigungen“</b>: {*} und deine <b>PIN</b> eingeben.', NAME)],
    [tH('„Name ist schon vergeben“'), tH('Bist du das? Dann <b>PIN</b> eingeben. Sonst {*}', nick ? T('einen anderen Nickname wählen.') : T('die Orga fragen.'))],
    [tH('PIN vergessen?'), tH('Mit E-Mail: <b>„PIN vergessen?“</b> antippen. Sonst gibt dir die Orga eine neue.')],
    [tH('Keine Benachrichtigung?'), tH('Unten <b>„Anmelden &amp; Benachrichtigungen“</b> › <b>Test senden</b>. iPhone: erst <b>Teilen › „Zum Home-Bildschirm“</b>.')],
    [tH('Seite bleibt leer?'), tH('Im <b>WhatsApp-Browser</b>: Menü › <b>„Im Browser öffnen“</b>. Sonst Internet prüfen.')],
  ];
  // Mit Konten kein Kasten zur Anmeldung: Der Aushang hängt auf der Con, die Anmeldung (und die Zugangs-Mail) ist dann längst vorbei.
  const tip = zu ? ''
    : '<b class="t">' + tH('Deine PIN gut merken!') + '</b>' + tH('<p>Mit {*} und PIN erkennt dich die Pinnwand auf jedem Gerät wieder. <b>Tipp:</b> Zum Home-Bildschirm hinzufügen, dann ist sie mit einem Tipp da. Eine <b>E-Mail</b> (optional) hilft, wenn du die PIN vergisst.</p>', mid(nick ? T('Nickname') : T('Vor- und Nachnamen')));
  const pinBox = tip ? '<div class="pin">' + tip + '</div>' : '';
  const band = '<div class="band"><img src="' + esc(logo) + '" alt=""><div><div class="kicker">' + T('Spieltisch-Pinnwand') + '</div><h1>' + esc(con.name) + '</h1><div class="sub">' + esc(con.subtitle || span(con)) + '</div></div></div>';
  const stepsHtml = list => '<h3>' + T('So funktioniert’s') + '</h3><div class="steps">' + list.map(([t, b], i) => stepBox(t, b, i < 2)).join('') + (zu ? '' : '<span class="or">' + T('oder') + '</span>') + '</div>';
  const helpsHtml = list => '<h3>' + T('Hilfe, es klappt nicht') + '</h3><div>' + list.map(([t, b]) => helpBox(t, b)).join('') + '</div></main>' +
    '<footer>' + tH('<span>Fragen oder Probleme? Sprich {*} an.</span>', kontakt || T('die Orga')) + '</footer></div>';
  if (!qr) {
    // Grundtext: die vier wichtigsten Schritte und drei Hilfen; alles Weitere nur, wenn Platz ist
    const first = zu ? [0, 1, 2] : [0, 2, 3], info = glance(o, has, o.now ?? Date.now());
    shell(w, con.name + ' – ' + T('Aushang'), c, '<div class="page one">' + band +
      '<main><div class="lead"><h2>' + T('Alle Spieltische auf dem Handy') + '</h2>' +
      (zu ? tH('<p>Die Pinnwand mit allen Tischen öffnest du mit dem Link aus deiner Zugangs-Mail.</p>') : tH('<p>Die Pinnwand mit allen Tischen findest du hier:</p>') + '<p class="url-big">' + esc(url.replace(/^https?:\/\//, '')) + '</p>') + '</div>' +
      info.html + stepsHtml(steps.slice(0, 4)) + helpsHtml(first.map(i => helps[i])));
    fuelleOhneQr(w, info.rows, [...steps.slice(4), ...moreSteps].map(([t, b]) => stepBox(t, b)), pinBox, [...helps.filter((_, i) => !first.includes(i)), ...moreHelps].map(([t, b]) => helpBox(t, b)));
    return;
  }
  shell(w, con.name + ' – ' + T('Aushang'), c, '<div class="page one">' +
    band +
    '<main><div class="hero"><div class="qr">' + qr + '</div><div>' + tH('<h2>Scannen. Partie wählen.<br>Mitspielen.</h2>') +
    tH('<p>Alle Spieltische mit freien Plätzen, Räumen und Uhrzeiten: {*}. Mitspielen, selbst einen Tisch eröffnen, Spiele tauschen. {*}</p>', span(con),
      raw(zu ? tH('<b>Ohne App</b>, mit deinem Zugang aus der Zahlungsbestätigung.') : tH('<b>Ohne App, ohne Konto.</b>'))) +
    '<p class="url">' + esc(url.replace(/^https?:\/\//, '')) + '</p></div></div>' +
    stepsHtml(steps) + pinBox + helpsHtml(helps));
  fuelleSeite(w, moreSteps.map(([t, b]) => stepBox(t, b)), moreHelps.map(([t, b]) => helpBox(t, b)));
}

/** Orga-Hinweise: Zugang (optional QR eines Orga-Links), was die Verwaltung kann, am Tisch, häufige Fälle. */
export function orgaHinweise(w, o) {
  const { con, logo, orgaUrl, orgaQr, c } = o;
  const table = rows => '<table>' + rows.map(([t, b]) => '<tr><td>' + t + '</td><td>' + b + '</td></tr>').join('') + '</table>';
  const list = items => '<ul>' + items.map(t => '<li>' + t + '</li>').join('') + '</ul>';
  const body =
    '<div class="band dark"><img src="' + esc(logo) + '" alt=""><div><div class="kicker">' + T('Spieltisch-Pinnwand · Orga') + '</div><h1>' + T('Orga-Hinweise') + '</h1><div class="sub">' + esc(con.name + ' · ' + span(con)) + '</div></div></div>' +
    (orgaUrl ? '<div class="warnband">' + T('NUR FÜR DIE ORGA · NICHT AUSHÄNGEN · ENTHÄLT EINEN ORGA-ZUGANG') + '</div>' : '') +
    '<main>' +
    (orgaUrl ? '<div class="orga-qr"><div class="qr">' + orgaQr + '</div><div><h2 style="font-size:15pt">' + T('Orga-Modus einschalten') + '</h2>' +
      tH('<p>QR-Code mit dem eigenen Handy scannen. Oben erscheint die Leiste <b>„Orga“</b> mit <b>„Verwaltung“</b>, <b>„Anmeldungen“</b> und <b>„Pinnwand“</b>. Der Modus bleibt auf diesem Gerät, bis du <b>„Beenden“</b> tippst.</p>') +
      tH('<p class="key"><b>Der QR-Code ist ein Schlüssel:</b> nicht fotografieren lassen, nicht teilen, Blatt nicht liegen lassen. Weitergegeben oder Gerät verloren: Der Admin sperrt den Link unter <b>Admin › Orga-Links</b>.</p>') + '</div></div>' : '') +
    '<h3>' + T('Zugang') + '</h3>' + table([
      [tH('Admin'), tH('Ganz unten auf der Pinnwand <b>„Admin-Anmeldung“</b> mit Benutzername und Passwort (und, falls eingeschaltet, dem Code aus der Authenticator-App). Dann oben <b>„Verwaltung“</b>: die Verwaltung mit sechs Gruppen zum Aufklappen.')],
      [tH('Teilnehmende'), tH('Mit <b>Konto</b>: Der Link in der Zugangs-Mail meldet direkt an (kommt automatisch, sobald <b>bezahlt</b>). Ohne Anmeldung: <b>Person anlegen</b> mit PIN.')],
      [tH('Helfer (Orga-Link)'), tH('<b>Admin › Orga-Links</b> › Orga-Link erstellen (mit Bezeichnung, z. B. „Anna“). Wer den Link öffnet, ist auf diesem Gerät ohne Passwort im Orga-Modus. Sperren geht jederzeit.')],
      [tH('Wichtig'), tH('Orga-Links und Admin-Passwörter nie in Gruppen-Chats posten. Zum Teilen der Pinnwand nur die normale Adresse oder den <b>„Teilen“</b>-Knopf benutzen.')],
    ]) +
    '<h3>' + T('Was die Verwaltung kann') + '</h3>' + table([
      [tH('Teilnehmende'), tH('<b>Anmeldungen</b> (Zusage und Warteliste vergeben die Admins; du trägst Zahlungen und Bemerkungen ein und schreibst Mails; 🌾 = Allergie), <b>Zimmerplan</b> (automatisch zuordnen), <b>Ankunft</b> (abhaken, mit Zimmer; wer fehlt, steht oben), <b>Export &amp; Druck</b> (CSV, Teilnehmerliste, Namensschilder), <b>Rundmail</b>.')],
      [tH('Essen'), tH('<b>Essensplan</b> (Mahlzeiten, Zeiten, Gerichte), <b>Küche</b> (mit Allergien), <b>Kochen &amp; Einkaufen</b> und <b>Rezeptsammlung</b> (Selbstversorger).')],
      [tH('Pinnwand'), tH('<b>Spielräume &amp; Tische</b> („Tische eröffnen ab“, Mitspielen nur während der Con, Felder beim Tisch-Eröffnen, Räume, Tischliste), <b>Schnellauswahl</b> (Kneipenquiz, Clocktower, Fillergames, Werwölfe, eigene Spiele), <b>Personen &amp; PINs</b> (wer darf drauf, Person anlegen, Name, PIN, löschen), <b>Mitteilungen</b> (mit Rückfragen zum Essen und Push), Aushang &amp; Orga-Hinweise, <b>Spiele &amp; Flohmarkt</b>.')],
      [tH('Admin (nur Admins)'), tH('<b>Con und Anmeldung einrichten</b> (Zeitraum, Aussehen, Module, Texte, Zimmerarten, Preise), Zusagen, <b>Einladungen</b>, <b>Rechnungen</b>, <b>Orga-Links</b>, <b>Ausgaben</b> (mit Gewinn- und Verlustrechnung), <b>Daten nach der Con</b> (sensible Daten, Nachrichten, Anmelde- und Pinnwand-Daten; Reihenfolge frei), <b>Protokoll</b>, <b>Bug melden / Wunsch</b>. Für alle Cons auf der Startseite unter <b>Einstellungen</b>: Admin-Zugang, <b>Admins</b>, <b>Teilnehmer-Konten</b>, <b>Gewinn &amp; Verlust</b>, E-Mail-Versand.')],
    ]) +
    '<h3>' + T('Am Tisch (im Orga-Modus)') + '</h3>' + list([
      tH('Jeden Tisch <b>bearbeiten</b> (Zeit, Dauer, Raum, Plätze, Hinweise), Anmeldung <b>schließen/öffnen</b>, Tisch <b>löschen</b>. Bei neuer Zeit, neuem Ort oder Absage bekommen alle am Tisch Bescheid.'),
      tH('Mitspieler <b>eintragen</b> (auch vor Con-Beginn) und <b>entfernen</b>. Die Warteliste rückt automatisch nach; wer Benachrichtigungen an hat, bekommt eine Nachricht. Beim Tippen grenzt sich die Liste der Personen ein; ist die Pinnwand nur für Angemeldete, geht nur jemand aus der Liste.'),
      tH('<b>Kneipenquiz</b> und <b>Blood on the Clocktower</b>: <b>Mit-Leitung</b> eintragen (belegt keinen Platz). Kneipenquiz: <b>Gruppen auslosen</b>.'),
      tH('<b>„Regelerklärer benötigt“</b>: Wer die Regeln kennt, trägt sich auf der Karte ein, alle am Tisch bekommen Bescheid. Austragen: am Tisch über das Zahnrad („Verwalten“). Einschalten: Verwaltung › Pinnwand › Spielräume &amp; Tische.'),
      tH('Verwaltung › Pinnwand › <b>Spiele &amp; Flohmarkt</b>: Einträge prüfen, ändern, unpassende entfernen. In der Zeile steht, wie oft ein Spiel mitgebracht wird und wie viele es spielen wollen. Das hilft beim Planen der Tische.'),
      tH('Alle Orga-Änderungen stehen im Verlauf des Tisches als <b>„von Orga“</b>.'),
    ]) +
    '<h3>' + T('Häufige Fälle') + '</h3>' + table([
      [tH('Wichtige Ansage an alle'), tH('Pinnwand › <b>Mitteilungen</b> › Mitteilung veröffentlichen. Alle sehen einen Hinweis; wer Benachrichtigungen an hat, bekommt sie aufs Handy.')],
      [tH('Wer darf auf die Pinnwand?'), tH('Pinnwand › <b>Personen &amp; PINs</b>: automatisch nur Angemeldete, sobald die Con eine Anmeldung nutzt (oder fest offen/zu). Offen: alle mit Name + PIN. Zu: Helfer und Gäste dort mit <b>„Person anlegen“</b> eintragen, nur sie brauchen eine PIN.')],
      [tH('Pinnwand-Zugang'), tH('Kommt per Mail, sobald <b>bezahlt</b>, an Begleitpersonen mit eigener E-Mail-Adresse direkt. Nochmal: Teilnehmende › Anmeldungen › <b>„Zugang erneut schicken“</b>. Neuer Anmelde-Link: selbst auf der Pinnwand oder Einstellungen › Teilnehmer-Konten.')],
      [tH('Bereich gesucht?'), tH('<b>„Springe zu …“</b> oben im Menü findet jeden Bereich.')],
      [tH('PIN vergessen'), tH('Mit hinterlegter E-Mail geht es selbst über <b>„PIN vergessen?“</b>. Sonst: Pinnwand › Personen &amp; PINs › <b>Neue PIN</b>, persönlich sagen.')],
      [tH('Person ohne Handy'), tH('Am Tisch <b>Zahnrad › „Mitspieler verwalten“</b>, aus der Liste wählen und eintragen. Ist sie nicht angemeldet (z. B. Helfer): erst <b>Personen &amp; PINs › Person anlegen</b>.')],
      [tH('Zwei Personen, ein Handy'), tH('Mit Konto: Öffne nacheinander die Anmelde-Links beider Personen, beide bleiben auf dem Handy. Ohne Konto: am Tisch <b>„⋯“ › „Weitere Person“</b> mit eigenem Namen und PIN.')],
      [tH('Namen'), tH('Alle geben <b>Vor- und Nachnamen</b> ein, angezeigt wird „Anna Al.“ (bei Gleichstand „Anna Alb.“). Oder <b>nur Nicknamen</b>: Pinnwand › Personen &amp; PINs. Ändern: dort je Person.')],
      [tH('Spaß- oder Doppeleintrag'), tH('Personen &amp; PINs › <b>Person löschen</b>. Eröffnete Tische bleiben. Bei Bedarf einzeln löschen.')],
      [tH('Ankunft und Schlüssel'), tH('Teilnehmende › <b>Ankunft</b>: Namen antippen = angekommen, daneben das Zimmer. Auf Papier: Export &amp; Druck › <b>Teilnehmerliste</b>.')],
      [tH('Helfer (kostenlos)'), tH('Das stellt ein Admin ein: Anmeldungen › <b>„Helfer, ohne Kosten“</b> je Person, oder gleich so einladen.')],
      [tH('Essen und Allergien'), tH('Essen › <b>Küche</b>: Zahlen je Tag und Mahlzeit, darunter die <b>Allergien</b> nach Gruppen (wer es ist: „Mehr“). Drucken geht mit oder ohne Namen, der Wortlaut steht immer dabei. Schwere Allergien persönlich klären. Selbstversorger: <b>Kochen &amp; Einkaufen</b> druckt Kochplan (mit Allergenen) und Einkaufsliste.')],
    ]) +
    '<h3>' + T('Gut zu wissen') + '</h3>' + list([
      tH('<b>Entwurf</b> sehen nur Admin und Orga, <b>aktiv</b> alle. <b>Eine Woche nach dem Ende</b> wird die Con archiviert, dann sieht sie nur noch der Admin. Nächste Con: <b>neue Con aus Vorlage</b>.'),
      tH('Partien bleiben bis <b>1 Std. nach ihrem geplanten Ende</b> auf der Pinnwand, danach im <b>Archiv</b>.'),
      tH('Alle Zeiten gelten in der Zeitzone der Con, egal wie das Handy eingestellt ist. Die Pinnwand aktualisiert sich live.'),
      tH('<b>„Will ich spielen“</b> bei mitgebrachten Spielen: nur wer bestätigt angemeldet ist und bezahlt hat (ohne Anmeldung: alle auf der Pinnwand). Sichtbar ist nur die Anzahl, keine Namen.'),
      tH('<b>Konten</b> gelten über die Con hinaus, bis die Person oder der Admin sie löscht.'),
    ]) + '</main>' +
    '<footer>' + (orgaUrl ? tH('<span>Vertraulich, nur für die Orga der {*}.</span>', con.name) : tH('<span>Für die Orga der {*}.</span>', con.name)) + '</footer>';
  const foot = orgaUrl ? tf('Vertraulich, nur für die Orga der {*}', con.name) : tf('Orga-Hinweise · {*}', con.name);
  shell(w, con.name + ' – ' + T('Orga-Hinweise') + (orgaUrl ? ' ' + T('(vertraulich)') : ''), c, body, foot);
}

/**
 * Schriftgröße der Namensschilder (läuft im Druckfenster, nachdem die Schrift geladen ist): eine Größe für alle –
 * die größte, bei der mindestens 9 von 10 Namen in eine Zeile passen. Nur Namen, die dann nicht passen, werden
 * einzeln kleiner (bis 16 pt); noch längere brechen um.
 */
/** Namensschilder: 10 je A4-Seite, 8 je US-Letter-Seite (90 × 55 mm, Visitenkartengröße, passt in übliche Namensschild-Hüllen), mit Schnittlinien. */
export function nameBadges(w, o) {
  const { people, conName, logo, c, mode = 'nick-big' } = o;
  // mode: nick-big = Nickname groß, Name klein (Standard) · name-big = Name groß, Nickname klein · name = nur Name · nick = nur Nickname
  // (ohne Nickname steht dort der Vorname). Leere Zeile klein fällt weg, ebenso wenn sie gleich groß wäre.
  const badge = p => {
    const full = (p.firstName + ' ' + p.lastName).trim(), nick = p.nickname || '';
    const [big, small] = mode === 'name-big' ? [full, nick] : mode === 'name' ? [full, ''] : mode === 'nick' ? [nick || p.firstName, ''] : [nick || p.firstName, full];
    return '<div class="badge"><div class="top"><img src="' + esc(logo) + '" alt=""><span>' + esc(conName) + '</span></div>' +
      '<div class="name">' + esc(big) + '</div>' + (small && big !== small ? '<div class="full">' + esc(small) + '</div>' : '') + '</div>';
  };
  const pages = [], per = LETTER ? 8 : 10;
  for (let i = 0; i < people.length; i += per) pages.push(people.slice(i, i + per));
  const pad = LETTER ? '29mm 18mm' : '11mm 15mm'; // i18n-ok: CSS
  const extra = `.sheet{width:${PAPER.w}mm;height:${PAPER.h - 1}mm;margin:12px auto;background:#fff;padding:${pad};display:grid;grid-template-columns:90mm 90mm;grid-auto-rows:55mm;align-content:start;box-shadow:0 2px 12px rgb(0 0 0/.2);break-after:page}
.badge{border:.3mm dashed #aaa;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:4mm 5mm;overflow:hidden;position:relative}
.badge .top{position:absolute;top:0;left:0;right:0;height:11mm;background:${c.brand};color:#fff;display:flex;align-items:center;gap:2.5mm;padding:0 4mm;font-weight:700;font-size:9pt}
.badge .top img{width:7mm;height:7mm;border-radius:50%;background:#fff;padding:.4mm;object-fit:contain}
.badge .name{margin-top:8mm;font-size:28pt;font-weight:900;line-height:1.25;padding:0 0 .06em;color:${c.text};width:100%;white-space:nowrap;overflow:hidden}
.badge .name.wrap{white-space:normal;overflow-wrap:anywhere}
.badge .full{margin-top:1.5mm;font-size:11pt;color:${c.muted}}
@media print{.sheet{margin:0;box-shadow:none}.sheet:last-child{break-after:auto}}.badge{break-inside:avoid}`;
  w.document.open();
  w.document.write('<!doctype html><html lang="' + (window.CV?.lang === 'en' ? 'en' : 'de') + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(conName) + ' – ' + esc(T('Namensschilder')) + '</title><style>' + css(c) + extra + '</style></head><body>' +
    tH('<div class="bar"><script src="/druckseite.js" defer></script><button data-drucken>Drucken / als PDF sichern</button><span>{*} · 90 × 55 mm, an den gestrichelten Linien ausschneiden. Beim Drucken „Tatsächliche Größe“ (100 %) wählen.</span></div>', pluralT(people.length, 'Namensschild', 'Namensschilder')) +
    pages.map(pg => '<div class="sheet">' + pg.map(badge).join('') + '</div>').join('') + '</body></html>');
  w.document.close(); w.focus();
}

/** Gewinn- und Verlustrechnung (Daten: guvPrintData in guv.js): Ergebnis mit zwei Balken, Einnahmen und Ausgaben nebeneinander, Ausblick, bei Jahren je Con eine Zeile. */
export function guvDruck(w, o) {
  const { c } = o, rows = list => list.map(([l, n, pct]) => '<li><span>' + esc(l) + (pct ? ' <small>' + pct + ' %</small>' : '') + '</span><b>' + esc(n) + '</b></li>').join('');
  const bar = (label, n, width, cls) => '<div class="gb"><span>' + esc(label) + '</span><i><u class="' + cls + '" style="width:' + width.toFixed(1) + '%"></u></i><b>' + esc(n) + '</b></div>';
  const col = (title, cls, list, none, label, sum) => '<section><h3><i class="' + cls + '"></i>' + esc(title) + '</h3><ul>' + (rows(list) || '<li><span>' + esc(none) + '</span></li>') + '</ul><div class="gs"><span>' + esc(label) + '</span><b>' + esc(sum) + '</b></div></section>';
  const extra = /* i18n-ok: CSS */ `<style>.gh{display:grid;grid-template-columns:auto minmax(0,1fr);gap:12mm;align-items:center;padding:7mm 8mm;border-radius:4mm;background:${o.neg ? '#fdecea;box-shadow:inset 0 0 0 1pt #b42318' : c.soft}}.gh .gr span{display:block;font-size:11pt;font-weight:700;color:${o.neg ? '#b42318' : c.text}}.gh .gr b{display:block;margin-top:1mm;font-size:23pt;line-height:1.1;white-space:nowrap;font-variant-numeric:tabular-nums;color:${o.neg ? '#b42318' : c.text}}
.gb{display:grid;grid-template-columns:21mm minmax(0,1fr) 25mm;gap:3mm;align-items:center;font-size:10.5pt}.gb+.gb{margin-top:3mm}.gb i{display:block;height:4mm}.gb u{display:block;height:4mm;min-width:.6mm;border-radius:0 1mm 1mm 0}.gb b{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}u.in,h3 i.in{background:${c.brand}}u.out,h3 i.out{background:${c.light}}
.g2{display:grid;grid-template-columns:1fr 1fr;gap:10mm;margin-top:9mm}.g2 section{display:flex;flex-direction:column}.g2 h3,.go h3,h3.gt{margin:0 0 2mm;font-size:12.5pt;color:${c.text}}h3.gt{margin-top:9mm}.g2 h3 i{display:inline-block;width:3mm;height:3mm;border-radius:1mm;margin-right:2mm}
.g2 ul,.go ul{list-style:none;margin:0;padding:0;flex:1}.g2 li,.go li,.gs{display:flex;justify-content:space-between;gap:4mm;padding:2.2mm 0;border-top:.5pt solid ${c.line};font-size:10.5pt}.g2 li b,.go li b,.gs b{white-space:nowrap;font-variant-numeric:tabular-nums;font-weight:500}.g2 small{color:${c.muted};font-size:8.5pt}.gs{border-top:1.3pt solid ${c.text};margin-top:1mm;font-weight:800}.gs b{font-weight:800}
.go{margin-top:9mm;padding:5mm 6mm;border:.8pt solid ${c.line};border-radius:3mm}.go li:last-child,.go li:last-child b{font-weight:800}
table.gc{border-collapse:collapse;font-size:10pt}table.gc th,table.gc td{background:none!important;width:auto!important;padding:2.2mm 1mm;border-top:.5pt solid ${c.line};text-align:right;white-space:nowrap;font-weight:500;font-size:10pt;font-variant-numeric:tabular-nums;color:${c.text}}table.gc th:first-child,table.gc td:first-child{width:46%!important;text-align:left;white-space:normal}table.gc tr.k th{border:0;font-size:9pt;font-weight:700;color:${c.muted}}table.gc small{display:block;color:${c.muted}}table.gc td:last-child{font-weight:800}table.gc td.neg{color:#b42318}
.gn{margin-top:7mm!important;font-size:9pt;color:${c.muted}}</style>`;
  const cons = o.cons ? '<h3 class="gt">' + esc(T('Je Con')) + '</h3><table class="gc"><tr class="k">' + [T('Con'), T('Einnahmen'), T('Ausgaben'), T('Ergebnis')].map(x => '<th>' + esc(x) + '</th>').join('') + '</tr>' +
    o.cons.map(([name, sub, a, b, r, neg]) => '<tr><td>' + esc(name) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</td><td>' + esc(a) + '</td><td>' + esc(b) + '</td><td' + (neg ? ' class="neg"' /* i18n-ok: CSS */ : '') + '>' + esc(r) + '</td></tr>').join('') + '</table>' : '';
  const title = o.title || T('Gewinn- und Verlustrechnung');
  shell(w, o.head + ' – ' + title, c, extra + '<div class="band">' + (o.logo ? '<img src="' + esc(o.logo) + '" alt="">' : '') + '<div><div class="kicker">' + esc(o.head) + '</div><h1>' + esc(title) + '</h1><div class="sub">' + esc(o.con ? span(o.con) : o.sub) + '</div></div></div>' +
    (o.demo ? '<div class="warnband">' + esc(T('MUSTER: Demodaten, alles erfunden')) + '</div>' : '') +
    '<main><div class="gh"><div class="gr"><span>' + esc(o.head2 || tf('Ergebnis: {*}', o.word)) + '</span><b>' + esc(o.result) + '</b></div><div>' + bar(T('Einnahmen'), o.incomeSum, o.bars[0], 'in') + bar(T('Ausgaben'), o.costSum, o.bars[1], 'out') + '</div></div>' +
    '<div class="g2">' + col(T('Einnahmen'), 'in', o.income, T('Noch keine Zahlungen.'), T('Summe Einnahmen'), o.incomeSum) + col(T('Ausgaben'), 'out', o.costs, T('Noch keine bezahlten Ausgaben'), T('Summe Ausgaben'), o.costSum) + '</div>' +
    (o.outlook ? '<div class="go"><h3>' + esc(T('Ausblick mit offenen Posten')) + '</h3><ul>' + rows(o.outlook) + '</ul></div>' : '') + cons +
    '<p class="gn">' + (o.by ? esc(o.by) + ' ' : '') + esc(o.note) + '</p></main>', o.head + ' · ' + tf('Stand: {*}', o.date));
}

/** Tischaufsteller: je Tisch ein A6-Aufsteller zum Falten (zwei je A4 quer), Tischname, Raum, QR-Code zur Tischansicht. */
export function tischAufsteller(w, o) {
  const { conName, logo, c, spots } = o;
  const face = s => '<div class="face"><div class="top"><img src="' + esc(logo) + '" alt=""><span>' + esc(conName) + '</span></div>' +
    '<div class="mid"><div class="who"><div class="nr">' + esc(s.label) + '</div>' + (s.room ? '<div class="room">' + esc(s.room) + '</div>' : '') +
    tH('<p>Scannen: Wer spielt hier? Mitspielen oder Tisch eröffnen.</p>') + '</div><div class="qr">' + s.qr + '</div></div></div>';
  const tent = s => '<div class="tent"><div class="half up">' + face(s) + '</div><div class="half">' + face(s) + '</div></div>';
  const pages = [];
  for (let i = 0; i < spots.length; i += 2) pages.push(spots.slice(i, i + 2));
  const half = PAPER.h / 2, row = (PAPER.w - 1) / 2, extra = /* i18n-ok: CSS */ `@page{size:${PAPER.size} landscape;margin:0}
.sheet{width:${PAPER.h}mm;height:${PAPER.w - 1}mm;margin:12px auto;background:#fff;display:grid;grid-template-columns:${half}mm ${half}mm;box-shadow:0 2px 12px rgb(0 0 0/.2);break-after:page;overflow:hidden}
.tent{display:grid;grid-template-rows:${row}mm ${row}mm;border-right:.3mm dashed #bbb}
.tent:last-child{border-right:0}
.half{position:relative;overflow:hidden}
.half.up{transform:rotate(180deg);border-bottom:.3mm dashed #888}
.face{position:absolute;inset:6mm 7mm;display:flex;flex-direction:column;border:1.2pt solid ${c.soft};border-radius:4mm;overflow:hidden}
.face .top{height:13mm;background:${c.brand};color:#fff;display:flex;align-items:center;gap:3mm;padding:0 5mm;font-weight:700;font-size:11pt}
.face .top img{width:8mm;height:8mm;border-radius:50%;background:#fff;padding:.4mm;object-fit:contain}
.face .mid{flex:1;display:flex;align-items:center;gap:5mm;padding:3mm 5mm}
.face .who{flex:1;min-width:0}
.face .nr{font-size:34pt;font-weight:900;line-height:1.05;color:${c.text};overflow-wrap:anywhere}
.face .room{margin-top:1.5mm;font-size:14pt;font-weight:700;color:${c.ink}}
.face p{margin:3mm 0 0;font-size:9.5pt;color:${c.muted}}
.face .qr{width:46mm;height:46mm;flex:none;padding:2mm;background:#fff;border:0}
.face .qr svg{display:block;width:100%;height:100%}
@media print{.sheet{margin:0;box-shadow:none}.sheet:last-child{break-after:auto}}`;
  w.document.open();
  w.document.write('<!doctype html><html lang="' + (window.CV?.lang === 'en' ? 'en' : 'de') + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(conName) + ' – ' + esc(T('Tischaufsteller')) + '</title><style>' + css(c) + extra + '</style></head><body>' +
    tH('<div class="bar"><script src="/druckseite.js" defer></script><button data-drucken>Drucken / als PDF sichern</button><span>{*} · {*} quer, je Blatt zwei. An der gestrichelten Linie in der Mitte schneiden, dann jede Hälfte an der Linie falten. Beim Drucken „Tatsächliche Größe“ (100 %) wählen.</span></div>', spots.length === 1 ? T('1 Tischaufsteller') : tf('{*} Tischaufsteller', spots.length), PAPER.size) +
    pages.map(pg => '<div class="sheet">' + pg.map(tent).join('') + '</div>').join('') + '</body></html>');
  w.document.close(); w.focus();
}
