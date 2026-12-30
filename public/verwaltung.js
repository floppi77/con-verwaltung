// Verwaltungsseite einer Con (/c/<kürzel>/verwaltung) – Anmeldung, Texte, Übernachtung & Zimmer, Verpflegung & Preise.
// Anmeldung über die Pinnwand: Admin-Anmeldung oder Orga-Link (gleiche Sitzung, gleicher Browser-Speicher).
// Die Pinnwand-Einstellungen stehen hier mit (verwaltung-pinnwand.js).
import { splitPaths } from './wege.js';
import { pinSections } from './verwaltung-pinnwand.js';
import { enhanceFields } from './anfasser.js';
import { guvDruck, nameBadges, themeColors } from './verwaltung-druck.js';
import { protokollSection } from './verwaltung-protokoll.js';
import { rechnungSection } from './verwaltung-rechnung.js';
import { leaveGuard } from './ungespeichert.js';
import { ausgabenSection } from './verwaltung-ausgaben.js';
import { historieSection } from './verwaltung-historie.js';
import { vorlagenSection } from './verwaltung-vorlagen.js';
import { spieleSection } from './verwaltung-spiele.js';
import { moduleSection } from './verwaltung-module.js';
import { englishTemplate, forgetTemplates, placeholderPicker, problems, textEditor, varInfo } from './textbausteine.js';
import { loadChecks, openCard, showChecks } from './pruefung.js';
import { askTemplate, templateFor, templateMark, templateNote } from './vorlagen-hinweis.js';
import { LAND, landCode, landOf } from './laender.js';
import { splitOn, taxOn, taxRateIn } from './steuer.js';
import { csvBlob, inviteRows, readTable, xlsxBlob } from './verwaltung-tabelle.js';
import { noAllergy } from './allergiegruppen.js';
import { changeAllergy } from './allergie-aendern.js';
import { arrivalState } from './anwesenheit.js';
import { PAPER, T, tf, pluralT, midT, clk, tH, htmlLang, pageFootCss, fold } from './verwaltung-i18n.js';
import { centsIn } from './betrag.js';
import { toolbar } from './textformat.js';
import { nameList, roomSplitText } from './zimmerwunsch.js';
import { ico, mitIco } from './symbole.js';
import { copyNotice, editBooking } from './verwaltung-buchung.js';
import { refresher } from './neu-laden.js';
import { fieldError, liveNumbers, markProblems, needField, regProblems } from './pruefregeln.js';
import { accountIn, ibanText, withoutPayLines } from './konto.js';
import { OTHER_MAX, cardFills, discountOf, linkIn, paypalIn, paypalLink, waysOn, weroIn } from './zahlwege.js';
import { MODULE_WORDS, wordsFor } from './suchwoerter.js';
import { lawTag, rechtlichesSection } from './verwaltung-rechtliches.js';
import { meldungenSection, rulesCard } from './verwaltung-meldungen.js';
import { renewStaffPush } from './verwaltung-push.js';
const $ = id => document.getElementById(id);
const SLUG = (location.pathname.match(/^\/c\/([a-z0-9-]{3,40})/) || [])[1] || '';
// „/verwaltung“ ohne Con: Auf der Startseite stehen alle Cons, hier wäre es eine Sackgasse
if (!SLUG) { location.replace('/'); await new Promise(() => { /* Seite wechselt */ }); }
const API = '/api/c/' + SLUG + '/';
const ls = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
// Admin geht vor (darf mehr), wenn die Admin-Anmeldung noch gilt; sonst Orga-Link.
let isAdmin = false;
const token = () => (isAdmin && ls('cv.adminToken')) || ls('cv.' + SLUG + '.orgaSession') || ls('cv.adminToken');

function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  n.setAttribute('translate', 'no'); // Text ist beim Zusammenbauen schon übersetzt (T()/tf()); Eingaben von Menschen bleiben unangetastet
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'text') n.textContent = v;
    else if (k === 'value') n.value = v;
    else if (k === 'checked') n.checked = !!v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) n.append(kid);
  return n;
}
/**
 * Abgelaufene Anmeldung beim Speichern (401): Fenster über die Seite, Eingaben bleiben; nach neuer Anmeldung bzw.
 * neu geöffnetem Orga-Link wird der Vorgang einmal wiederholt (public/sitzung.js). Nur wenn die Sitzung wirklich
 * nicht mehr gilt – „Nur für den Admin“ bei einem gültigen Orga-Link bleibt eine normale Fehlermeldung.
 */
async function expired(t) {
  const kind = t && t === ls('cv.adminToken') ? 'admin' : 'orga';
  try {
    const r = await fetch(kind === 'admin' ? '/api/admin/me' : API + 'orga/module', { headers: { authorization: 'Bearer ' + t /* i18n-ok: Kopfzeile */ } });
    if (r.status >= 500 || (kind === 'admin' ? (await r.json()).admin : r.ok)) return false; // Server überlastet: heißt nicht „abgelaufen“
  } catch { return false; } // keine Verbindung: normale Fehlermeldung
  return (await import('/sitzung.js')).sessionExpired(kind);
}
const api = (path, body) => (body === undefined ? send(path) : leave.track(send(path, body)));
async function send(path, body, again) {
  const headers = { 'content-type': 'application/json' }, t = token();
  if (t) headers.authorization = 'Bearer ' + t /* i18n-ok: Kopfzeile */;
  let res;
  try { res = await fetch(API + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new Error(T('Keine Verbindung zum Server. Bitte gleich noch einmal versuchen.')); }
  const data = await window.CV.json(res);
  if ((res.status === 401 || res.status === 403) && body !== undefined && !again && t && await expired(t)) return send(path, body, true);
  if (!res.ok) { const e = new Error(data.error ? T(data.error) : tf('Unbekannter Fehler ({*}).', res.status)); e.status = res.status; e.data = data; throw e; }
  // geänderte Angaben der Con (Zeitraum, Fristen, Preise …) → Platzhalter-Werte beim nächsten Zeichnen neu laden
  if (body !== undefined && /^orga\/(settings|anmeldung\/(einstellungen|zimmerarten))/.test(path)) forgetTemplates();
  return data;
}
/** Schnittstelle außerhalb der Con (z. B. Admin-Passwort), immer mit Admin-Anmeldung. */
/** Datei hochladen (Raumplan-Bild): Rumpf ist die Datei selbst, kein JSON. */
async function apiUpload(path, blob, again) {
  let res; const t = token();
  try { res = await fetch(API + path, { method: 'POST', headers: { 'content-type': blob.type || 'application/octet-stream', authorization: 'Bearer ' + t /* i18n-ok: Kopfzeile */ }, body: blob }); }
  catch { throw new Error(T('Keine Verbindung zum Server. Bitte gleich noch einmal versuchen.')); }
  const data = await window.CV.json(res);
  if ((res.status === 401 || res.status === 403) && !again && t && await expired(t)) return apiUpload(path, blob, true);
  if (!res.ok) throw new Error(data.error ? T(data.error) : tf('Unbekannter Fehler ({*}).', res.status));
  return data;
}
const rootApi = (path, body) => (body === undefined ? rootSend(path) : leave.track(rootSend(path, body)));
async function rootSend(path, body, again) {
  let res; const t = ls('cv.adminToken');
  try { res = await fetch(path, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t /* i18n-ok: Kopfzeile */ }, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new Error(T('Keine Verbindung zum Server. Bitte gleich noch einmal versuchen.')); }
  const data = await window.CV.json(res);
  if ((res.status === 401 || res.status === 403) && body !== undefined && !again && t && await expired(t)) return rootSend(path, body, true);
  if (!res.ok) throw new Error(data.error ? T(data.error) : tf('Unbekannter Fehler ({*}).', res.status));
  return data;
}
let toastTimer = 0, toastAt = 0;
window.addEventListener('cv-theme-change', e => toast(e.detail, 1800));
function toast(msg, ms = 3500) {
  fieldError(String(msg)); // meint die Meldung ein Feld, steht sie auch dort
  toastAt = Date.now(); const t = $('toast'); t.textContent = msg; t.hidden = false;
  // Über einem offenen Fenster (dialog) sichtbar bleiben: Hinweis solange dort hineinsetzen
  const top = [...document.querySelectorAll('dialog[open]')].pop();
  if (top && t.parentNode !== top) { top.append(t); top.addEventListener('close', () => document.body.append(t), { once: true }); }
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

/* ---------- Geld und Zeit ---------- */
const euro = c => (c / 100).toLocaleString((window.CV?.locale || 'de-DE'), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const euroTxt = c => window.CV?.lang === 'en' ? (c < 0 ? '−' + window.CV.currencySymbol + euro(-c) : window.CV.currencySymbol + euro(c)) : euro(c) + ' ' + window.CV.currencySymbol;
function parseEuro(s) {
  return centsIn(s, { lang: window.CV?.lang, symbol: window.CV.currencySymbol });
}
const toLocal = s => s ? s.replace(' ', 'T') : '';
const fromLocal = s => s ? s.replace('T', ' ').slice(0, 16) : '';
const fmtDate = d => new Date(d + 'T12:00:00Z').toLocaleDateString((window.CV?.locale || 'de-DE'), { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' });

/* ---------- Zustand ---------- */
let data = null;        // Antwort von GET orga/anmeldung
let draft = null;       // bearbeitete Einstellungen
let saved = '';         // gespeicherter Stand als JSON
const bad = new Map();  // Preisfelder mit ungültiger Eingabe → { at: Bereich, raw: was dort steht }
const clone = o => JSON.parse(JSON.stringify(o));
const dirty = () => !!draft && JSON.stringify(draft) !== saved;
/* Formulare mit Speichern-Leiste: Anmeldung (oben), Con & Aussehen, Essenszeiten (Pinnwand-Teil). Eine Leiste speichert alle geänderten. */
/** Rückfrage beim Wechsel, solange etwas nicht gespeichert ist (ungespeichert.js). */
const leave = leaveGuard({ root: () => $('main'), same: (a, b) => a.hash === b.hash,
  forms: { dirty: () => forms.some(f => f.dirty()) || bad.size > 0, names: () => forms.filter((f, i) => f.dirty() || (!i && bad.size)).map(f => f.label), save: () => saveAll(), discard: () => discardAll() } });
const forms = [{
  label: T('Anmeldung'), dirty,
  async save() {
    if (bad.size) throw new Error(T('Bitte die rot markierten Eingaben prüfen (Preise wie „35,00“).'));
    // Anmeldung wird geöffnet: erst die Vorabprüfung mit den ungespeicherten Einstellungen
    if (draft.enabled && !JSON.parse(saved).enabled) {
      let go;
      try { go = await showChecks(await loadChecks(SLUG, token(), draft), { action: T('Anmeldung öffnen'), title: T('Vor dem Öffnen der Anmeldung') }); }
      catch (e) { go = confirm(tf('{*}\n\nTrotzdem speichern und die Anmeldung öffnen?', e.message)); }
      if (!go) throw new Error(T('Nicht gespeichert. Die Anmeldung bleibt zu.'));
    }
    const kept = await api('orga/anmeldung/einstellungen', { ...draft, stamp: data.stamp }).catch(e => {
      if (!e?.data?.stale) throw e;
      if (confirm(tf('{*}\n\nJetzt neu laden? Deine ungespeicherten Änderungen auf dieser Seite gehen dabei verloren.', e.message))) { draft = JSON.parse(saved); location.reload(); }
      throw new Error(T('Nicht gespeichert: Die Einstellungen wurden inzwischen geändert. Bitte die Seite neu laden.'));
    });
    accept(kept); saveNotes.push(...(kept.warnings || []));
  },
  discard() { draft = JSON.parse(saved); bad.clear(); },
  // was beim Speichern abgelehnt würde – steht schon beim Eingeben unter dem Feld (public/pruefregeln.js)
  problems: () => [...[...bad].map(([k, b]) => ({ key: 'money:' + k, at: b.at, text: 'Bitte einen Betrag wie „35,00“ eingeben.' /* i18n-ok: Anzeige über say() */ })),
    ...regProblems({ ...draft, payment: payOn(), payKind: landOf(window.CV_LAND).pay, currency: window.CV.currency }, data.con).map(p => ({ ...p, at: /^(pay|wero|card|discount|other|ref)/.test(p.key) ? 'zahlung' : p.key.startsWith('tariff') || p.key === 'salesTax' ? 'essen' : p.key === 'stay' || p.key === 'nightPlaces' || (p.key === 'maxDayGuests' && draft.overnight === false && mods().zimmer) ? 'zimmer' : 'anmeldung' }))],
}, {
  // Preise je Zimmerart: stehen unter „Verpflegung & Preise“, gespeichert über die Zimmerart
  label: T('Zimmerpreise'), dirty: () => changedTypePrices().length > 0,
  async save() {
    if (bad.size) throw new Error(T('Bitte die rot markierten Eingaben prüfen (Preise wie „35,00“).'));
    for (const t of changedTypePrices()) {
      const p = typePrices[t.id];
      const d = await api('orga/anmeldung/zimmerarten', { id: t.id, name: t.name, short: t.short, beds: t.beds, maxBeds: t.maxBeds, count: t.count, priceNight: p.priceNight, priceNightMeals: p.priceNightMeals });
      data.lodgingTypes = d.lodgingTypes; if (d.warnings) data.warnings = d.warnings; // Hinweis „Preis fehlt“ gleich neu
    }
    typePrices = {};
  },
  discard() { typePrices = {}; },
}];
/** Zimmerart bei der Anmeldung wählbar? Mit eingetragener Gesamtzahl der Plätze nie (wie auf dem Server). */
const roomPick = () => draft.roomChoice !== false && draft.nightPlaces == null;
/** Ein Übernachtungspreis für alle: ohne Zimmerwahl immer, sonst wenn so gewählt (wie auf dem Server). */
const singlePrice = () => !roomPick() || draft.priceByType === false;
/** Bearbeitete Preise je Zimmerart (id → {priceNight, priceNightMeals}), noch nicht gespeichert. */
let typePrices = {};
const typePrice = t => typePrices[t.id] || { priceNight: t.priceNight, priceNightMeals: t.priceNightMeals };
const changedTypePrices = () => (data ? data.lodgingTypes : []).filter(t => typePrices[t.id] && (typePrices[t.id].priceNight !== t.priceNight || typePrices[t.id].priceNightMeals !== t.priceNightMeals));
const setTypePrice = (t, k, c) => { typePrices[t.id] = { ...typePrice(t), [k]: c }; };
/** Meldung einer Regel in der Sprache der Seite. */
const say = p => p.args && p.args.length ? tf(p.text, ...p.args) : T(p.text);
let saveErr = '', tried = false; // letzte Ablehnung des Servers (bleibt stehen, bis etwas geändert wird); schon einmal „Speichern“ gedrückt
const openProblems = () => forms.flatMap(f => f.problems && (f.dirty() || (f === forms[0] && bad.size)) ? f.problems() : []).filter(p => tried || !p.missing);
function syncSave() {
  const d = forms.filter(f => f.dirty()), idle = !d.length && !bad.size;
  if (idle) { saveErr = ''; tried = false; }
  const list = openProblems(), first = list[0], st = $('save-state');
  const msg = first ? say(first) + (list.length > 1 ? ' ' + tf('(+ {*} weitere)', list.length - 1) : '') : saveErr || T('Nicht gespeichert') + (d.length > 1 ? ' (' + d.map(f => f.label).join(', ') + ')' : '');
  $('savebar').hidden = idle; st.classList.toggle('bad', !!(first || saveErr));
  if (st.textContent !== msg || !!st.firstElementChild !== !!first) st.replaceChildren(first ? el('button', { type: 'button', class: 'save-err', title: T('Zum Feld'), onclick: () => showProblem(openProblems()[0]) }, msg) : msg);
  markProblems($('main'), list, say);
  document.documentElement.style.setProperty('--save-h', $('savebar').offsetHeight + 'px'); // Einblendungen (toast) stehen darüber
}
/** Zum Feld einer Meldung springen – auch in einen anderen Bereich. */
function showProblem(p) {
  if (!p) return;
  const jump = () => { const f = $('main').querySelector('[data-rule="' + CSS.escape(p.key) + '"]'); if (!f) return; // i18n-ok: CSS
    const fold = f.closest('details'); if (fold) fold.open = true;
    f.scrollIntoView({ block: 'center', behavior: window.CV.scrollBehavior() }); (f.matches('input,textarea,select') ? f : f.querySelector('input,textarea,select') || f).focus({ preventScroll: true }); };
  if (p.at && (!current() || current().id !== p.at)) { leave.allow(); window.addEventListener('hashchange', () => setTimeout(jump, 0), { once: true }); location.hash = '#' + p.at; }
  else jump();
}
/** Hinweise des Servers beim Speichern – gezeigt nach „Gespeichert“. */
const saveNotes = [];
const hasAllergy = p => !!p.allergies && !noAllergy(p.allergies); // „keine“ ist keine Allergie
function accept(d) {
  data = d; draft = clone(d.settings); saved = JSON.stringify(d.settings); bad.clear(); syncSave();
}

/* ---------- Rückzahlung nach Stornierung ---------- */
const REFUND_SHORT = { due: T('↩ Rückzahlung fällig'), late: T('↩ nach der Frist'), open: T('↩ Rückzahlung klären'), done: T('✓ zurückgezahlt') };
const REFUND_TXT = {
  due: T('Vor der Frist storniert, die Rückzahlung ist fällig. Überweisen musst du selbst, dann hier vermerken.'),
  late: T('Nach der Frist storniert. Eine Rückzahlung ist nicht garantiert. Du entscheidest; wenn du etwas zurückzahlst, hier vermerken.'),
  open: T('Es gibt keine Stornoregel (Anmeldung einrichten › Anmeldung). Ob und wie viel zurückgezahlt wird, klärst du.'),
};
function bookingFields() {
  const method = el('input', { type: 'text', maxlength: 60, placeholder: T('z. B. Überweisung, PayPal') }), ref = el('input', { type: 'text', maxlength: 120, placeholder: T('z. B. Nummer auf dem Kontoauszug') });
  return { fields: el('div', null, field(T('Zahlungsweg'), method), field(T('Buchungsreferenz'), ref)),
    values: () => ({ paymentMethod: method.value, paymentRef: ref.value }) };
}
/** Heute am Ort der Con: Rund um Mitternacht oder auf Reisen kann der Rechner schon oder noch einen anderen Tag haben. */
const conToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: list?.timeZone }); // i18n-ok: Datumsform für das Feld
const dayTxt = d => new Date(d + 'T12:00:00Z').toLocaleDateString(window.CV?.locale || 'de-DE', { timeZone: 'UTC' }); // i18n-ok: Datumsform
function partialPayment(r) {
  const sofar = r.paidMs ? r.paidAmount ?? r.amount : 0, stored = r.paidMs ? paidDay(r) : '', details = bookingFields(), amount = el('input', { type: 'text', inputmode: 'decimal', value: sofar ? euro(sofar) : '' });
  const today = conToday(), on = el('input', { type: 'date', value: stored || today, max: today, min: '2020-01-01' });
  const day = field(T('Eingegangen am'), on, sofar ? T('Tag des neuen Eingangs laut Kontoauszug. Bleibt der Betrag gleich, berichtigst du hier den Tag. Er zählt für Gewinn & Verlust.') : T('Tag laut Kontoauszug. Er zählt für Gewinn & Verlust.'));
  const cuts = el('ul'), less = el('div', { class: 'warn', hidden: true, role: 'note' },
    tf('Weniger als bisher eingetragen ({*}): Die App kürzt die zuletzt eingetragenen Zahlungen, die Tage der übrigen bleiben. Nutze das nur für Berichtigungen, nicht für zurücküberwiesenes Geld.', euroTxt(sofar)), cuts);
  // Der angezeigte Tag ist immer der, der gespeichert wird: bei gleichem Betrag der bisherige, bei einer neuen Rate heute, bis jemand einen anderen wählt
  let chosen = false; on.addEventListener('input', () => { chosen = true; });
  const sync = () => {
    const c = parseEuro(amount.value), lower = !!c && c < sofar;
    day.hidden = lower; less.hidden = !lower;
    if (!chosen) on.value = sofar && (!c || c === sofar) ? stored : today;
    if (!lower) return;
    // Wie beim Speichern von hinten kürzen. Mehrere Eingänge am selben Tag zusammenfassen.
    const parts = r.paymentParts || [], byDay = new Map();
    for (let rest = sofar - c, i = parts.length - 1; rest > 0 && i >= 0; i--) {
      const { ms, amount } = parts[i], cut = Math.min(rest, amount);
      const date = new Date(ms).toLocaleDateString(window.CV?.locale || 'de-DE', { timeZone: list.timeZone });
      byDay.set(date, (byDay.get(date) || 0) + cut); rest -= cut;
    }
    cuts.replaceChildren(...Array.from(byDay, ([date, cut]) => el('li', { text: tf('Zahlung vom {*} um {*} kürzen.', date, euroTxt(cut)) })));
  };
  amount.addEventListener('input', sync);
  return el('details', null, el('summary', null, T('Zahlung mit Betrag erfassen')),
    field(T('Insgesamt erhalten') + ' (' + window.CV.currency + ')', amount, T('Bei Nachzahlungen den neuen Gesamtbetrag eintragen: Nach 80 und weiteren 30 trägst du 110 ein. Auch Teilzahlungen gelten als Zahlung für den Zugang.')),
    less, day, details.fields,
    el('button', { type: 'button', class: 'btn btn-soft btn-sm', onclick: e => {
      const go = e.currentTarget, paidAmount = parseEuro(amount.value);
      if (!paidAmount) return needField(amount, T('Betrag bitte wie „35,00“ eingeben.'));
      const send = paidAmount > sofar || (paidAmount === sofar && on.value !== stored);
      if (paidAmount >= sofar && !on.value) return needField(on, T('Bitte den Tag eintragen, an dem das Geld geflossen ist.')); // ein geleertes Feld heißt nicht „heute“
      // Ein Tippfehler im Jahr verschiebt die Zahlung in ein anderes Steuerjahr: nachfragen, wenn der Tag in einem früheren Jahr und vor der Anmeldung liegt
      const since = new Date(r.createdMs).toLocaleDateString('sv-SE', { timeZone: list?.timeZone }); // i18n-ok: Datumsform
      if (send && on.value < since && on.value.slice(0, 4) < today.slice(0, 4) && !confirm(tf('Der Zahlungstag {*} liegt vor der Anmeldung vom {*}. Die Zahlung zählt dann im Jahr {*}. Stimmt das?', dayTxt(on.value), dayTxt(since), on.value.slice(0, 4)))) return on.focus();
      bookMoney(r, { paid: true, paidAmount, ...(paidAmount < sofar ? { partsSeen: r.paymentParts } : {}), ...(send ? { paidOn: on.value } : {}), ...details.values() },
        send ? tf('Gespeichert: insgesamt {*}, eingegangen am {*}.', euroTxt(paidAmount), dayTxt(on.value)) : T('Zahlung gespeichert.'), go);
    } }, T('Zahlung speichern')));
}
/** Frühester Tag für „Überwiesen am“: der erste Zahlungseingang (der Server prüft das noch einmal). */
const paidDay = r => r.paidMs ? new Date(r.paidMs).toLocaleDateString('sv-SE', { timeZone: list?.timeZone }) : '2020-01-01'; // i18n-ok: Datumsform für das Feld
function refundBox(r) {
  const details = bookingFields();
  const f = r.refund, done = f.state === 'done', today = conToday(), on = el('input', { type: 'date', value: today, max: today, min: paidDay(r) });
  const amt = el('input', { type: 'text', inputmode: 'decimal', value: f.amount !== null ? euro(f.amount) : '', placeholder: tf('{*} (alles)', euro(f.paid)), 'aria-label': T('Zurückgezahlter Betrag') });
  return el('div', { class: 'card vw-sec', style: 'margin:0' },
    el('b', { text: tf('Rückzahlung · gezahlt {*}', euroTxt(f.paid)) }),
    help(done ? tf('Zurückgezahlt am {*}.', whenTxt(f.ms) + (f.amount !== null ? ': ' + euroTxt(f.amount) : '')) : REFUND_TXT[f.state]),
    done ? null : details.fields,
    done ? null : field(T('Zurückgezahlter Betrag'), amt, T('Leer = alles. Auch ein Teilbetrag geht.'), 'optional'),
    done ? null : field(T('Überwiesen am'), on, T('Tag laut Kontoauszug. Er zählt für Gewinn & Verlust.')),
    el('label', { class: 'switch' }, el('span', null, el('b', { text: T('Zurückgezahlt') }), el('small', { text: done ? T('Haken weg = wieder offen') : T('Anhaken, sobald überwiesen') })),
      el('input', { type: 'checkbox', role: 'switch', 'aria-label': T('Zurückgezahlt'), checked: done, onchange: e => {
        const v = amt.value.trim(), c = v ? parseEuro(v) : null;
        if (e.target.checked && v && (c === null || c === undefined)) { e.target.checked = false; needField(amt, T('Betrag bitte wie „35,00“ eingeben.')); return; }
        if (e.target.checked && c === 0) { e.target.checked = false; needField(amt, T('Eine Rückzahlung über 0 gibt es nicht. Behältst du den Beitrag, lass den Haken bei „Zurückgezahlt“ weg.')); return; }
        if (e.target.checked && !on.value) { e.target.checked = false; needField(on, T('Bitte den Tag eintragen, an dem das Geld geflossen ist.')); return; }
        bookMoney(r, e.target.checked ? { refunded: true, refundAmount: c, refundedOn: on.value, ...details.values() } : { refunded: false },
          e.target.checked ? T('Rückzahlung vermerkt.') : T('Rückzahlung wieder offen.')).then(ok => { if (!ok) e.target.checked = done; }); } })));
}

/** Entwurf: sagen, dass ihn noch niemand sieht – Admins können gleich hier veröffentlichen (mit derselben Prüfung wie auf der Startseite). */
function draftCard() {
  const go = el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: async () => {
    if (forms.some(f => f.dirty())) { toast(T('Bitte erst speichern oder verwerfen.'), 5000); return; }
    try { if (!await showChecks(await loadChecks(SLUG, token()), { action: T('Veröffentlichen'), title: T('Vor dem Veröffentlichen') })) return; }
    catch (e) { if (!confirm(tf('{*}\n\nTrotzdem veröffentlichen?', e.message))) return; }
    go.disabled = true;
    try { await rootApi('/api/cons/status', { slug: SLUG, status: 'active' }); data.con.status = 'active'; setHeader({ ...data.con, name: $('con-name').textContent }); toast(T('Veröffentlicht. Die Con ist jetzt für alle sichtbar.')); loadOverview(true); render(); }
    catch (e) { go.disabled = false; toast(e.message, 6000); }
  } }, T('Veröffentlichen'));
  return el('div', { class: 'card vw-sec draft-card' }, el('div', null, el('b', { text: T('Diese Con ist noch ein Entwurf.') }), el('p', { class: 'help', style: 'margin:2px 0 0', text: isAdmin ? T('Nur Admins und Orga sehen sie. Erst nach dem Veröffentlichen gehen Pinnwand und Anmeldung.') : T('Nur Admins und Orga sehen sie. Veröffentlichen kann sie ein Admin.') })),
    isAdmin ? el('div', { class: 'actions' }, go) : null);
}
/** Zu viel gezahlt, der Platz bleibt: den zurücküberwiesenen Teil vermerken. */
function overBox(r) {
  const today = conToday(), on = el('input', { type: 'date', value: today, max: today, min: paidDay(r) });
  const amt = el('input', { type: 'text', inputmode: 'decimal', value: euro(r.over) });
  return el('div', { class: 'warn vw-sec' }, el('p', { style: 'margin:0', text: tf('{*} zu viel gezahlt. Sobald du das Geld zurücküberwiesen hast, vermerke es hier.', euroTxt(r.over)) }),
    el('div', { class: 'cols' }, field(T('Zurückgezahlter Betrag'), amt), field(T('Überwiesen am'), on)),
    el('div', { class: 'actions' }, el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: e => {
      const go = e.currentTarget, c = parseEuro(amt.value); if (!c || c > r.over) { needField(amt, tf('Bitte einen Betrag bis {*} eingeben.', euroTxt(r.over))); return; }
      if (!on.value) { needField(on, T('Bitte den Tag eintragen, an dem das Geld geflossen ist.')); return; }
      bookMoney(r, { overRefund: c, refundedOn: on.value }, T('Rückzahlung vermerkt.'), go);
    } }, T('Rückzahlung vermerken'))));
}

/** Abgeschlossene Rückzahlungen dieser Anmeldung. War eine doppelt oder falsch eingetragen, hebt ein Admin sie auf: Dann stimmen Eingänge, Rückzahlungen und Steuer wieder. */
function returnedLines(r) {
  if (!payOn() || !(r.returned || []).length) return null;
  return el('div', { class: 'vw-sec returned' }, r.returned.map(x => { const day = new Date(x.ms).toLocaleDateString(window.CV?.locale || 'de-DE', { timeZone: list?.timeZone }), what = euroTxt(x.amount);
    return el('div', { class: 'mail-line' }, el('p', { class: 'help', style: 'margin:0', text: tf('Zurückgezahlt am {*}: {*}', day, what) }),
      isAdmin ? el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: e => {
        if (!confirm(tf('Rückzahlung vom {*} über {*} aufheben?', day, what) + '\n\n' + T('Mach das nur, wenn dieses Geld nicht zurückgeflossen ist, zum Beispiel weil die Rückzahlung doppelt eingetragen wurde. Der Betrag zählt dann wieder als eingegangen, an dem Tag, an dem er kam. Der Zahlungsverlauf hält die Berichtigung fest.') + '\n\n' + T('Hast du diese Zeit schon gemeldet, klär das vorher mit deiner Steuerberatung.'))) return;
        bookMoney(r, { undoRefund: x.at }, T('Rückzahlung aufgehoben.'), e.currentTarget);
      } }, T('War falsch eingetragen')) : null); }));
}

/* ---------- Bausteine ---------- */
/* Lange Erklärungen: erst der erste Satz, „mehr“ zeigt den Rest. Aufgeklappt bleibt aufgeklappt (auch nach dem Neuzeichnen).
   Texte mit Warnungen (Löschen, nicht rückgängig, Einwilligung …) bleiben immer ganz sichtbar. */
const OPENED = new Set();
const KEEP_FULL = /rückgängig|endgültig|gelöscht|löscht |Achtung|Einwillig|einwillig|DSGVO|Art\. \d|Vorsicht|Wichtig|Bitte vor|Gesundheit|verschwinden|noch nicht gefragt/;
const ABBR = new Set(['z', 'B', 'd', 'h', 'u', 'a', 'ca', 'bzw', 'ggf', 'evtl', 'inkl', 'max', 'min', T('Nr'), T('Art'), 'usw', 'vgl', 'bspw', 'etc', T('Std'), T('Min'), T('Mo'), T('Di'), T('Mi'), T('Do'), T('Fr'), T('Sa'), T('So')]);
function firstSentence(t) {
  const re = /([.!?])\s+(?=[A-ZÄÖÜ„"(])/g;
  let m;
  while ((m = re.exec(t))) {
    if (m.index < 25) continue;
    const word = (t.slice(0, m.index).match(/([\p{L}\d]+)$/u) || [, ''])[1];
    if (m[1] === '.' && (ABBR.has(word) || /^\d+$/.test(word))) continue;
    return m.index + 1;
  }
  return -1;
}
const moreBtn = (open, onclick) => el('button', { type: 'button', class: 'more-btn', 'aria-expanded': String(open),
  onclick: e => { e.preventDefault(); e.stopPropagation(); onclick(); } }, open ? T('weniger') : T('mehr'));
function help(t) {
  const de = String(t ?? ''), s = window.CV ? window.CV.t(de) : de; // erst übersetzen, dann kürzen (sonst passt der gekürzte Satz zu keinem Eintrag)
  const cut = s.length > 200 && !KEEP_FULL.test(de) ? firstSentence(s) : -1;
  if (cut < 0 || s.length - cut < 60) return el('p', { class: 'help' }, linked(s));
  const key = de.slice(0, 60), p = el('p', { class: 'help' });
  const draw = () => { const open = OPENED.has(key);
    p.replaceChildren(...linked(open ? s : s.slice(0, cut)), ' ', moreBtn(open, () => { open ? OPENED.delete(key) : OPENED.add(key); draw(); p.querySelector('.more-btn').focus(); })); };
  draw();
  return p;
}
function field(label, input, hint, opt) {
  const target = input.matches('input,textarea,select') ? input : input.querySelector('input,textarea,select') || input;
  const id = target.id || ('f' + Math.random().toString(36).slice(2, 8)); target.id = id; target.removeAttribute('aria-label');
  return el('div', { class: 'f' }, el('label', { for: id }, label, opt ? el('span', { class: 'opt', text: ' (' + opt + ')' }) : null), input, hint ? help(hint) : null);
}
/*
 * Selten gebrauchte Schalter: Stehen sie auf dem Standard, sammelt die Seite sie oben im Bereich unter einem Hinweis, der sie beim
 * Namen nennt; „Einblenden“ klappt sie genau dort auf. Verstellte stehen an ihrem Platz. Erst ab zwei lohnt das Ausblenden –
 * eine einzelne bleibt an ihrem Platz (der Hinweis wäre sonst so groß wie der Schalter). Auf- oder zugeklappt merkt sich das Gerät.
 */
const KEY_ALL = 'cv.vwAll';
let rareOpen = (() => { try { return localStorage.getItem(KEY_ALL) === '1'; } catch (_) { return false; } })(), rareItems = [];
// Einmal verstellt, bleibt ein Schalter an seinem Platz, bis man den Bereich verlässt; einmal oben aufgeklappt, bleibt er oben –
// so springt nichts unter dem Finger weg.
const rareKeep = new Set(), rarePanel = new Set();
let rareSection = '';
/** Platzhalter zurückgeben; wohin der Schalter kommt, entscheidet placeRare() nach dem Aufbau des Bereichs. */
function rare(key, atDefault, node) {
  if (!node) return null;
  if (!atDefault) rareKeep.add(key);
  const slot = el('div', { class: 'rare-slot' });
  rareItems.push({ key, node, slot, fixed: (!atDefault || rareKeep.has(key)) && !rarePanel.has(key) });
  return slot;
}
const rareNodes = r => [].concat(r.node).flat(Infinity).filter(Boolean);
/** Name eines Schalters für den Hinweis (Überschrift des Schalters). */
const rareLabel = r => { const n = rareNodes(r)[0]; return ((n.querySelector && n.querySelector('.switch b, b')) || n).textContent.trim(); };
/** Platzhalter auflösen; liefert den Hinweis mit aufklappbaren Schaltern (oder null). */
function placeRare() {
  const items = rareItems; rareItems = [];
  const hide = items.filter(r => !r.fixed);
  const inPlace = hide.length < 2 ? items : items.filter(r => r.fixed);
  inPlace.forEach(r => r.slot.replaceWith(...rareNodes(r)));
  if (hide.length < 2) return null;
  hide.forEach(r => { r.slot.remove(); rarePanel.add(r.key); });
  const body = el('div', { class: 'vw-rare-body', id: 'vw-rare-body', hidden: !rareOpen }, hide.flatMap(rareNodes));
  const names = el('span', { class: 'vw-rare-names' }, ...hide.flatMap((r, i) => [i ? ', ' : '', el('span', { text: rareLabel(r) })]));
  const btnT = () => rareOpen ? T('Wieder ausblenden') : T('Einblenden');
  const b = el('button', { class: 'btn btn-ghost btn-sm', type: 'button', 'aria-expanded': String(rareOpen), 'aria-controls': 'vw-rare-body', onclick: () => {
    rareOpen = !rareOpen; try { localStorage.setItem(KEY_ALL, rareOpen ? '1' : '0'); } catch (_) { /* nur für diese Seite */ }
    body.hidden = !rareOpen; b.setAttribute('aria-expanded', String(rareOpen)); b.textContent = btnT(); } }, btnT());
  return el('div', { class: 'vw-rare' },
    el('div', { class: 'vw-rare-head' }, el('p', { class: 'help' }, el('span', { text: T('Selten gebraucht:') }), ' ', names), b),
    body);
}
function sw(title, sub, get, set) {
  const i = el('input', { type: 'checkbox', role: 'switch', 'aria-label': title, checked: get(), onchange: () => { set(i.checked); changed(); } });
  return el('label', { class: 'switch' }, el('span', null, el('b', { text: title }), typeof sub === 'string' ? el('small', { text: sub }) : sub || null), i);
}
/** Erklärung für beide Stellungen eines Schalters, je eine Zeile; die aktuelle ist markiert. */
/* Gezeigt wird nur die gültige Stellung; „Und bei Aus?“ bzw. „Und bei An?“ klappt die andere auf (bleibt beim Neuzeichnen offen). */
/** Erklärung zu einer Einstellung: immer sichtbar, was gerade gilt; die andere Möglichkeit öffnet ein Knopf. */
const optInfo = (key, cur, other, ask) => {
  const box = el('small', { class: 'sw-opts' });
  const draw = () => { const open = OPENED.has(key);
    const line = ([label, txt], isCur) => el('span', { class: isCur ? 'cur' : null }, el('b', { text: label }), ' ', txt);
    box.replaceChildren(...[line(cur, true), open ? line(other, false) : null].filter(Boolean),
      el('span', null, el('button', { type: 'button', class: 'more-btn', 'aria-expanded': String(open),
        onclick: e => { e.preventDefault(); e.stopPropagation(); open ? OPENED.delete(key) : OPENED.add(key); draw(); box.querySelector('.more-btn').focus(); } },
        open ? T('weniger') : ask))); };
  draw();
  return box;
};
const onOff = (on, onText, offText) => optInfo('sw:' + String(onText).slice(0, 50), [on ? T('✓ Eingeschaltet:') : T('✓ Ausgeschaltet:'), on ? onText : offText], // „An:“ hieße auf Englisch „To:“
  [on ? T('Ausgeschaltet:') : T('Eingeschaltet:'), on ? offText : onText], on ? T('Und bei Aus?') : T('Und bei An?'));
/** Auswahl mit zwei Möglichkeiten (kein An/Aus): Was gerade gilt, und aufklappbar, was die andere Möglichkeit bewirkt. cur/other: [Name, Erklärung] */
const eitherOr = (key, cur, other) => { const box = optInfo('alt:' + key, [tf('✓ {*}:', cur[0]), cur[1]], [tf('{*}:', other[0]), other[1]], tf('Und bei „{*}“?', other[0])); box.classList.add('help'); return box; };
function seg(name, options, get, set) {
  return el('div', { class: 'seg', role: 'radiogroup' }, options.map(([v, t]) =>
    el('label', null, el('input', { type: 'radio', name, value: v, checked: get() === v, onchange: () => { set(v); changed(); } }), t)));
}
function text(get, set, o = {}) {
  const i = el(o.multi ? 'textarea' : 'input', { type: o.multi ? null : (o.type || 'text'), class: o.big ? 'big' : o.lines ? 'few' : null, 'data-rule': o.rule, rows: o.lines, maxlength: o.max, placeholder: o.ph, value: get() ?? '', inputmode: o.mode,
    oninput: () => { set(i.value); changed(false); } });
  return i;
}
function when(key) {
  return text(() => toLocal(draft[key]), v => { draft[key] = fromLocal(v); if (key === 'freeCancelUntil') { const n = $('after-cancel'); if (n) n.hidden = !draft[key]; } }, { type: 'datetime-local', rule: key });
}
function money(get, set, label, o = {}) {
  const key = label;
  const i = el('input', { type: 'text', inputmode: 'decimal', placeholder: '0,00', value: bad.has(key) ? bad.get(key).raw : get() ? euro(get()) : '', 'aria-label': label, 'data-rule': !bad.has(key) && o.rule || 'money:' + key,
    oninput: () => { const c = parseEuro(i.value); if (c === null) bad.set(key, { at: (current() || {}).id, raw: i.value }); else { bad.delete(key); set(c); } i.dataset.rule = c === null ? 'money:' + key : o.rule || 'money:' + key; changed(false); refreshExamples(); },
    onblur: () => { const c = parseEuro(i.value); if (c !== null) i.value = c ? euro(c) : ''; } });
  return el('div', { class: 'money' }, i);
}
/** Nach einer Änderung: Speichern-Leiste; bei Auswahlfeldern auch neu zeichnen (abhängige Felder). */
function changed(rerender = true) { saveErr = ''; syncSave(); if (rerender) render(); }

/* Admin-Zugang, Admins und Teilnehmer-Konten gelten für alle Cons: Sie stehen jetzt in den Einstellungen der Con-Verwaltung (Startseite). */
const MOVED = { adminpw: 'zugang', admins: 'admins', konten: 'konten' };
const movedTo = h => MOVED[h] ? '/#/einstellungen/' + MOVED[h] : null;
if (movedTo(location.hash.slice(1))) location.replace(movedTo(location.hash.slice(1)));
/* Die Essensabfragen stehen jetzt als Rückfragen unter „Mitteilungen“: alte Links führen dorthin. */
const oldPolls = () => location.hash === '#essensabfragen';
if (oldPolls()) location.replace('#infos');
/* ---------- Überblick (Orga-Cockpit) ---------- */
// Zahlen aus GET orga/ueberblick; jede Kachel führt zum passenden Bereich (Anmeldungen mit Filter). Neu geladen, wenn älter als 30 s.
let ovw = null, ovwAt = 0, ovwErr = '', ovwBusy = false;
function loadOverview(force) {
  if (ovwBusy || (!force && ovwAt && Date.now() - ovwAt < 30000)) return; // auch nach einem Fehler erst nach 30 s wieder (sonst Schleife über render)
  ovwBusy = true; ovwErr = '';
  api('orga/ueberblick').then(d => { ovw = d; ovwAt = Date.now(); }).catch(e => { ovwErr = e.message; ovwAt = Date.now(); })
    .finally(() => { ovwBusy = false; if (current()?.id === 'ueberblick') render(); });
}
// „Aktualisieren“ wie beim Verbrauch: Stand im Knopf, danach ein Haken oder „Keine neuen Werte“
const ovwAgain = refresher({ el, data: () => ({ ...ovw, atMs: ovwAt }), redraw: () => { if (current()?.id === 'ueberblick') render(); },
  load: () => api('orga/ueberblick').then(d => { ovw = d; ovwAt = Date.now(); ovwErr = ''; }) });
function secOverview() {
  loadOverview();
  if (!ovw) return ovwErr ? el('div', { class: 'warn', role: 'alert' }, ovwErr) : el('p', { class: 'help', text: T('Lädt …') });
  const o = ovw, go = hash => () => { location.hash = '#' + hash; };
  const regs = key => () => { regFilter = key; location.hash = '#anmeldungen'; };
  // Offenes aus dem Betrieb: eine Zeile je Aufgabe, führt direkt zu den betroffenen Anmeldungen
  const jobs = [
    isAdmin && o.regs && o.regs.pending ? ['formular', tf('{*} zu entscheiden', pluralT(o.regs.pending, 'Anmeldung', 'Anmeldungen')), regs('pending')] : null,
    o.pay && o.pay.open ? ['geld', tf('{*} noch nicht bezahlt · {*} offen', pluralT(o.pay.open, 'Anmeldung', 'Anmeldungen'), euroTxt(o.pay.sum)), regs('open')] : null,
    o.rooms && o.rooms.noRoom ? ['bett', tf('{*} ohne Zimmer', pluralT(o.rooms.noRoom, 'Anmeldung', 'Anmeldungen')), regs('noroom')] : null,
    o.arrival && o.arrival.missing ? ['koffer', tf('{*} noch nicht angekommen', pluralT(o.arrival.missing, 'Person', 'Personen')), go('ankunft')] : null,
  ].filter(Boolean);
  const row = (icon, txt, sub, attrs, cls) => el('li', null, el(attrs.href ? 'a' : 'button', { class: 'todo' + (cls ? ' ' + cls : ''), type: attrs.href ? null : 'button', ...attrs },
    ico(icon), el('span', null, txt, sub ? el('small', { text: sub }) : null), el('span', { class: 'chev', 'aria-hidden': 'true', text: '›' })));
  const num = (n, label, onclick) => el('button', { type: 'button', class: 'num', onclick }, el('b', { text: String(n) }), ' ', el('span', { text: label }));
  const nums = [
    ...(o.regs ? [num(o.regs.places, o.regs.places === 1 ? T('Platz zugesagt') : T('Plätze zugesagt'), regs('confirmed')), num(o.regs.waiting, T('auf der Warteliste'), regs('waitlist'))] : []),
    ...(o.rooms ? [o.rooms.beds || !o.rooms.places ? num(o.rooms.free + ' / ' + o.rooms.beds, T('Freie Betten im Zimmerplan'), go('zimmerplan')) : num(o.rooms.places, T('Übernachtungsplätze, noch ohne Zimmer'), go('zimmer'))] : []),
    ...(o.arrival ? [num(o.arrival.here + ' / ' + o.arrival.total, T('Angekommen'), go('ankunft'))] : []),
    ...(o.tables ? [num(o.tables.today, o.tables.today === 1 ? T('Partie heute') : T('Partien heute'), () => { location.href = '/c/' + SLUG; }), num(o.tables.players + ' / ' + o.tables.seats, T('Plätze an Tischen belegt'), () => { location.href = '/c/' + SLUG; })] : []),
    ...(o.polls && mods().pinnwand ? [num(o.polls.active, o.polls.active === 1 ? T('Aktive Rückfrage zum Essen') : T('Aktive Rückfragen zum Essen'), go('infos'))] : []),
  ];
  const todo = o.todo || [], crit = todo.filter(c => c.level === 'kritisch'), rest = todo.filter(c => c.level !== 'kritisch');
  const check = c => row('achtung', T(c.text), T(c.label), { href: c.link, onclick: () => openCard(c.text) }, c.level === 'kritisch' ? 'crit' : 'tip');
  return el('div', { class: 'vw-sec' }, data.con.status === 'draft' ? draftCard() : null,
    el('div', { class: 'card vw-sec' }, el('div', { class: 'card-h' }, el('h3', { text: T('Zu erledigen') }),
      ovwAgain.button('ovw-new')), ovwAgain.status(),
      !todo.length && !jobs.length ? el('p', { class: 'help', text: T('Nichts offen.') }) : null,
      crit.length || jobs.length ? el('ul', { class: 'todos' }, crit.map(check), jobs.map(([i, t, fn]) => row(i, t, null, { onclick: fn }))) : null,
      rest.length ? [el('h4', { class: 'sub-h', text: T('Empfehlungen') }), el('ul', { class: 'todos' }, rest.map(check))] : null),
    nums.length ? el('div', { class: 'card vw-sec' }, el('h3', { text: o.during ? T('Während der Con') : o.over ? T('Nach der Con') : T('Stand jetzt') }), el('div', { class: 'nums', style: '--c:' + ({ 1: 1, 2: 2, 3: 3, 5: 3, 6: 3 }[nums.length] || 4) }, nums)) : null,
    isAdmin ? el('div', { class: 'actions' }, el('a', { class: 'btn btn-ghost btn-sm', id: 'ovw-stats', href: '/#/einstellungen/statistik/' + SLUG }, ico('diagramm'), ' ', T('Statistiken dieser Con'))) : null);
}

/* ---------- Bereiche ---------- */
const SECTIONS = [
  { id: 'ueberblick', group: 'start', ic: '🧭', title: T('Überblick'), sub: T('Zahlen auf einen Blick und was zu tun ist'), render: secOverview },
  { id: 'anmeldung', ic: '📝', title: T('Anmeldung'), sub: T('Offen von–bis, Plätze, Warteliste'), render: secGeneral },
  { id: 'texte', ic: '📄', title: T('Texte'), sub: T('Infotext, Datenschutz'), render: secTexts },
  { id: 'zimmer', ic: '🛏️', title: T('Übernachtung & Zimmer'), get sub() { return draft && draft.overnight === false ? T('Jeder kümmert sich selbst, Plätze pro Tag') : T('Tagesgäste, Zimmerarten, Zimmer'); }, render: secRooms },
  { id: 'essen', ic: '🍽️', get title() { return mealPriceName(); }, get sub() { return !payOn() ? T('Essen, vegetarisch/vegan') : mealsOn() ? T('Essen, vegetarisch/vegan, Preise, Tarife') : T('Übernachtung, Tagesgäste, Tarife'); }, render: secMeals },
  { id: 'zahlung', ic: '💶', title: T('Zahlung'), sub: T('Zahlungswege, Konto, Verwendungszweck'), render: secPay },
  { id: 'anmeldungen', group: 'people', ic: '👥', title: T('Anmeldungen'), get sub() { return payOn() ? T('Liste, bezahlt, Warteliste, Bemerkungen') : T('Liste, Warteliste, Bemerkungen'); }, render: secRegs },
  { id: 'zimmerplan', group: 'people', ic: '🗝️', title: T('Zimmerplan'), sub: T('Zimmer zuweisen, Wünsche, Belegung'), render: secRoomPlan },
  { id: 'ankunft', group: 'people', ic: '🧳', title: T('Ankunft'), get sub() { return mods().zimmer ? T('Alle alphabetisch: angekommen abhaken, Zimmer sehen') : T('Alle alphabetisch: angekommen abhaken'); }, render: secArrival },
  { id: 'export', group: 'people', ic: '🖨️', title: T('Export & Druck'), get sub() { return mods().zimmer ? T('CSV, Schlüsselliste, Teilnehmerliste') : T('CSV, Teilnehmerliste, Namensschilder'); }, render: secExport },
  { id: 'einladungen', group: 'people', ic: '✉️', title: T('Einladungen'), sub: T('Frühere Teilnehmende oder einzelne Adressen'), render: secInvites },
];
SECTIONS.splice(6, 0, rechtlichesSection({ el, foldCard: (...a) => foldCard(...a), foldWarn: t => foldWarn(t), help: (...a) => help(...a), field: (...a) => field(...a), text: (...a) => text(...a), seg: (...a) => seg(...a), sw: (...a) => sw(...a), draft: () => draft, payOn: () => payOn(),
  boardCard: (c => () => (mods().pinnwand ? c() : null))(rulesCard({ el, api, toast, help: (...a) => help(...a), field: (...a) => field(...a), render: () => render(), SLUG })) }));
SECTIONS.push(meldungenSection({ SLUG, el, api, toast, help: (...a) => help(...a), field: (...a) => field(...a), render: () => render(), confirmDialog: (a, b) => confirm(a + '\n\n' + b) }));
const PIN = pinSections({ $, el, api, apiUpload, rootApi, toast, help, field, sw, onOff, eitherOr, text, SLUG, rare: (key, d, n) => rare(key, d, n), render: () => render(), changed: (re) => changed(re), mods: () => mods(),
  foldCard: (...a) => foldCard(...a), addForm: f => forms.push(f), fold, notes: list => saveNotes.push(...(list || [])), setHeader: c => setHeader(c), regSettings: () => (data ? JSON.parse(saved) : null), isAdmin: () => isAdmin, popup,
  conMoved: con => { list = null; if (data) { data.days = con.days.map(d => d.date); data.nights = data.days.slice(0, -1); } } });
SECTIONS.push(...PIN.sections);
SECTIONS.push(moduleSection({ el, api, rootApi, toast, help, foldCard: (...a) => foldCard(...a), render: () => render(),
  reload: async () => { const d = await api('orga/anmeldung'); data.modules = d.modules; syncBoardLink(); } }));
SECTIONS.push(spieleSection({ el, api, toast, help, field, SLUG, mods: () => mods(), render: () => render() }));
SECTIONS.push(historieSection({ el, api, toast, help, render: () => render() }));
SECTIONS.push(vorlagenSection({ el, api, rootApi, toast, help, SLUG, conName: () => $('con-name').textContent, render: () => render() }));
SECTIONS.push(rechnungSection({ taxSaved: c => { if (data && data.tax) Object.assign(data.tax, { mode: c.taxMode, split: splitOn(c.split) }); }, el, api, toast, help, field, foldCard: (...a) => foldCard(...a), render: () => render(), apiBase: API, token: () => token(), addForm: f => forms.push(f), syncForms: () => syncSave() }));
SECTIONS.push(ausgabenSection({ el, api, toast, render: () => render(), apiBase: API, token: () => token(), foldCard: (...a) => foldCard(...a),
  printGuv: async o => { const w = window.open('', '_blank'); if (!w) { toast(T('Bitte Pop-ups für diese Seite erlauben.'), 6000); return; } guvDruck(w, { ...o, head: data.con.name, con: { firstDay: data.days[0], lastDay: data.days[data.days.length - 1] }, logo: conLogo(), c: await themeColors(SLUG) }); } }));
function setHeader(c) {
  document.title = tf('{*} · Verwaltung', c.name); $('con-name').textContent = c.name;
  const t = c.theme || (document.getElementById('con-theme') || {}).dataset?.themeKey || 'gruen';
  const st = c.status || 'active'; let bd = $('vw-status'); if (!bd) { bd = el('span', { id: 'vw-status', class: 'badge draft' }); $('con-name').after(bd); }
  bd.hidden = st === 'active'; bd.textContent = st === 'draft' ? T('Entwurf') : st === 'archived' ? T('Archiviert') : '';
  $('con-logo').src = c.logoUrl || '/c/' + SLUG + '/icon.svg?t=' + encodeURIComponent(t);
  window.cvLeiste?.patch(SLUG, { name: c.name, logoUrl: c.logoUrl || '', ...(c.color ? { color: c.color } : {}) });
}
const narrow = () => matchMedia('(max-width:760px)').matches;
/* ---------- Module: Bereiche ausgeschalteter Module ausblenden ---------- */
const ALL_ON = new Proxy({}, { get: () => true });
/** Wirksame Module dieser Con (kommen mit GET orga/anmeldung); bis dahin gilt alles als an. */
const mods = () => (data && data.modules) || ALL_ON;
/** Welches Modul ein Bereich braucht (mehrere: alle). Ohne Eintrag: immer da (Con, Aussehen, Module, Orga-Links …). */
const SECTION_MODULES = {
  anmeldung: ['anmeldung'], texte: ['anmeldung'], zahlung: ['anmeldung', 'zahlung'], rechtliches: ['anmeldung'], essen: ['anmeldung'], zimmer: ['zimmer'],
  anmeldungen: ['anmeldung'], ankunft: ['anmeldung'], export: ['anmeldung'], zimmerplan: ['zimmer'], einladungen: ['einladungen'], rundmail: ['rundmail'],
  essensplan: ['essen'], kueche: ['essen'], kochen: ['selbstversorger'], rezepte: ['rezepte'],
  raeume: ['pinnwand'], schnellauswahl: ['schnellauswahl'], programm: ['programm'], personen: ['pinnwand'], spiele: ['pinnwand'], infos: ['pinnwand'], druck: ['pinnwand'],
  konten: ['konten'], protokoll: ['protokoll'], historie: ['protokoll'], rechnung: ['rechnung', 'anmeldung'], ausgaben: ['ausgaben'],
};
/** Vorplanung: nur für Admins. Die Orga (Orga-Link) hilft vor Ort – der Server sperrt dieselben Bereiche (guardPlanning). */
const PLANNING = ['con', 'aussehen', 'module', 'anmeldung', 'rechtliches', 'texte', 'zimmer', 'essen', 'zahlung', 'einladungen', 'rechnung', 'ausgaben', 'vorlagen'];
const shown = s => (isAdmin || !PLANNING.includes(s.id)) && (SECTION_MODULES[s.id] || []).every(m => mods()[m]) && (s.id !== 'spiele' || !!(mods().spiele || mods().flohmarkt)) && (s.id !== 'essen' || payOn() || mealsOn()); // Spiele & Flohmarkt: eins von beiden reicht
/** Modul „Preise & Zahlung“ an? Aus: kostenlose Con – ohne Preise, Tarife, Zahlungsinfo, Stornoregel und „bezahlt“. */
const payOn = () => mods().zahlung !== false;
/** Essen über die Anmeldung ein Thema? Modul „Essen“ an oder Verpflegung schon angeboten. Sonst heißt der Bereich nur „Preise“. */
const mealsOn = () => !!mods().essen || !!(draft && draft.meals && draft.meals.offered);
const mealPriceName = () => !payOn() ? T('Verpflegung') : mealsOn() ? T('Verpflegung & Preise') : T('Preise');
/** Kopfzeile: „Zur Pinnwand“ – bzw. „Zur Anmeldung“, wenn die Con keine Pinnwand nutzt. */
function syncBoardLink() {
  const b = $('to-board'), board = mods().pinnwand;
  window.cvLeiste?.patch(SLUG, { board: !!board, signups: !!mods().anmeldung });
  b.href = '/c/' + SLUG + (board ? '' : '/anmeldung'); b.replaceChildren(ico(board ? 'pin' : 'formular'), el('span', { text: board ? T('Zur Pinnwand') : T('Zur Anmeldung') }));
}
/** Reihenfolge in der Navigation: Con, Anmeldung einrichten, Teilnehmende, Essen, Pinnwand, Admin. Jede Gruppe klappt einzeln auf. */
const PEOPLE_ORDER = ['anmeldungen', 'zimmerplan', 'ankunft', 'export', 'rundmail', 'einladungen'];
const FOOD_ORDER = ['essensplan', 'kueche', 'kochen', 'rezepte'];
function navOrder() {
  const by = g => SECTIONS.filter(s => (s.group || 'reg') === g && shown(s));
  const sorted = (g, order) => by(g).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return [['start', T('Überblick'), '🧭', by('start')], ['con', T('Con'), '🗓️', by('con')], ['reg', T('Anmeldung einrichten'), '📝', by('reg')],
    ['people', T('Teilnehmende'), '👥', sorted('people', PEOPLE_ORDER)], ['food', T('Essen'), '🍽️', sorted('food', FOOD_ORDER)], ['pin', T('Pinnwand'), '📌', by('pin')],
    ...(isAdmin ? [['admin', T('Admin'), '🛡️', by('admin')]] : [])]
    .filter(([, , , list]) => list.length); // Gruppen ohne Bereiche (Modul aus) ganz weglassen
}
/** Wege, die in Hinweisen vorkommen („Con › Module“), mit ihrem Ziel. Bereiche ausgeschalteter Module und Admin-Seiten für die Orga fehlen. */
function knownPaths() {
  const out = [], add = (group, title, href) => { for (const x of [title, '„' + title + '“', '“' + title + '”']) out.push([group + ' › ' + x, href]); };
  for (const [g, name, , list] of navOrder()) if (g !== 'start') for (const s of list) add(name, trn(s.title), '#' + s.id);
  const reg = T('Anmeldung einrichten');
  if (SECTIONS.some(s => s.id === 'essen' && shown(s))) add(reg, T('Preise'), '#essen');
  if (SECTIONS.some(s => s.id === 'anmeldung' && shown(s))) add(reg, T('Anmeldeschluss'), '#anmeldung');
  if (isAdmin) {
    for (const [title, id] of [[T('E-Mail-Versand'), 'mail'], [T('Updates'), 'updates'], [T('Verbrauch'), 'verbrauch'], [T('Land & Recht'), 'land'], [T('Impressum'), 'impressum'], [T('Daten für die Steuer'), 'finanzamt'], [T('Teilnehmer-Konten'), 'konten']])
      for (const g of [T('Einstellungen'), T('Einstellungen') + ' › ' + T('System')]) add(g, title, '/#/einstellungen/' + id);
    add(T('Startseite'), T('E-Mail-Versand einrichten'), '/#/e-mail-versand');
  }
  return out;
}
/** Fertig übersetzter Text, Wegangaben darin als Links. target: Stelle auf der Zielseite (id), zu der gesprungen wird. */
function linked(text, target) {
  return splitPaths(text, String(text).includes('›') ? knownPaths() : []).map(x => typeof x === 'string' ? x : el('a', { href: x.href, onclick: e => {
    if (!target || !x.href.startsWith('#')) return;
    jumpTarget = { sec: x.href.slice(1), heading: target };
    if (location.hash === x.href) { e.preventDefault(); render(); } // schon auf der Seite: nur hinspringen
  } }, x.text));
}
const current = () => SECTIONS.find(s => s.id === location.hash.slice(1) && shown(s)) || (narrow() ? null : navOrder()[0][3][0]);
/** Aufgeklappte Gruppe: anfangs keine; beim Öffnen über einen Link (#bereich) die Gruppe dieses Bereichs. */
let openGroup;
const openHashGroup = () => { const s = SECTIONS.find(x => x.id === location.hash.slice(1)); if (s) openGroup = s.group || 'reg'; };

/**
 * Sprungleiste („Springe zu …“): erst ab vielen Bereichen – bei schlanken Cons mit wenigen Modulen bleibt die Leiste weg.
 * Sucht in Titel, Untertitel und Gruppe wie angezeigt und in den Suchwörtern (suchwoerter.js, immer deutsch und englisch).
 */
const JUMP_FROM = 14;
/** Ausgeschaltete Module, nach denen man trotzdem sucht (Suchwörter: suchwoerter.js). */
const OFF_HINTS = [['zahlung', T('Preise & Zahlung')], ['zimmer', T('Übernachtung & Zimmer')], ['raeume', T('Räume & Tische')], ['einladungen', T('Einladungen')], ['rundmail', T('Rundmail')], ['essen', T('Essen')], ['programm', T('Programm')], ['schnellauswahl', T('Schnellauswahl')], ['konten', T('Teilnehmer-Konten')]];
let jumpQ = '';
let jumpTarget = null;
const JUMP_TASKS = {
  export: { title: T('Namensschilder'), heading: 'badge-title' },
  anmeldungen: { title: T('Zahlungseingang'), heading: 'reg-list-title', filter: 'open' },
};
const trn = s => (window.CV && window.CV.t ? window.CV.t(s) : s);
// „räume“, „raume“ und „raeume“ finden dasselbe: Umlaute und ae/oe/ue auf beiden Seiten gleich falten
function jumpBox(groups) {
  // Nur Aufgaben der tatsächlich zugänglichen Bereiche anbieten.
  const all = groups.flatMap(([, gt, , list]) => list.map(s => {
    const task = s.id === 'anmeldungen' && !payOn() ? null : JUMP_TASKS[s.id];
    const terms = task ? [fold(task.title), fold(trn(task.title))] : [];
    return { s, task, terms, title: [fold(s.title), fold(trn(s.title))],
      hay: fold([s.title, s.sub, gt, wordsFor(s.id, mods()), trn(s.title), trn(s.sub), trn(gt), ...terms].join(' ')) };
  }));
  if (all.length < JUMP_FROM) return null;
  const res = el('ul', { class: 'vw-jump-res', id: 'vw-jump-res', 'aria-label': T('Treffer') });
  const input = el('input', { type: 'search', id: 'vw-jump', placeholder: T('Springe zu …'), 'aria-label': T('Springe zu Bereich'), 'aria-controls': 'vw-jump-res', autocomplete: 'off', value: jumpQ });
  // Reihenfolge: Titel genau getroffen, Titel beginnt damit, ein Wort beginnt damit, dann der Rest (z. B. „Küche“ vor „Mitteilungen … Küche“, „pin“ vor „shopping“)
  const rank = (x, q) => x.title.includes(q) ? 0 : x.title.some(t => t.startsWith(q)) ? 1 : x.hay.startsWith(q) || x.hay.includes(' ' + q) ? 2 : 3;
  const hits = () => { const q = fold(jumpQ).trim(), w = q.split(/\s+/).filter(Boolean);
    return w.length ? all.filter(x => w.every(v => x.hay.includes(v))).sort((a, b) => rank(a, q) - rank(b, q)).slice(0, 8) : []; };
  // Gesucht, aber das Modul ist aus: Hinweis statt „Nichts gefunden“ (schaltet nichts ein)
  const offHits = () => { const w = fold(jumpQ).split(/\s+/).filter(Boolean);
    return w.length ? OFF_HINTS.filter(([id, title]) => mods()[id] === false && w.every(v => fold(title + ' ' + MODULE_WORDS[id]).includes(v))) : []; };
  const go = (s, task) => {
    jumpQ = '';
    jumpTarget = task;
    if (task?.filter) { regFilter = task.filter; regQuery = ''; }
    if (location.hash === '#' + s.id) route();
    else location.hash = '#' + s.id;
  };
  const fill = () => {
    const h = hits();
    const off = offHits();
    const q = fold(jumpQ).trim();
    res.replaceChildren(...h.map(({ s, task, terms }) => {
      const target = q.length >= 3 && terms.some(t => t.includes(q)) ? task : null;
      return el('li', null, el('a', { href: '#' + s.id, onclick: e => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault(); go(s, target);
      } }, el('span', { class: 'ic' }, ico(s.ic)),
      target ? el('span', null, target.title, el('small', { text: s.title })) : s.title));
    }),
      // Module schalten nur Admins: für sie ein Link, für Orga-Links nur der Hinweis
      ...off.map(([, title]) => el('li', null, isAdmin ? el('a', { href: '#module', onclick: () => { jumpQ = ''; } }, el('span', { class: 'ic' }, ico('🧩')),
        el('span', null, el('span', { text: title }), el('small', { text: T('ist ausgeschaltet · zu den Modulen') })))
        : el('div', { class: 'vw-jump-off' }, el('span', { class: 'ic' }, ico('🧩')),
          el('span', null, el('span', { text: title }), el('small', { text: T('ist ausgeschaltet. Ein Admin kann es unter „Module“ einschalten') }))))));
    res.hidden = !h.length && !off.length;
    if (jumpQ.trim() && !h.length && !off.length) res.replaceChildren(el('li', { class: 'muted', text: T('Nichts gefunden.') })), res.hidden = false;
  };
  input.addEventListener('input', () => { jumpQ = input.value; fill(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); res.querySelector('a')?.click(); }
    else if (e.key === 'ArrowDown' && res.querySelector('a')) { e.preventDefault(); res.querySelector('a').focus(); } // i18n-ok: Taste
    else if (e.key === 'Escape' && jumpQ) { e.preventDefault(); jumpQ = ''; input.value = ''; fill(); }
  });
  // Treffer sind gewöhnliche Links: Pfeile wandern durch, vor dem ersten und mit Escape geht es zurück ins Feld
  res.addEventListener('keydown', e => {
    if (!['ArrowDown', 'ArrowUp', 'Escape'].includes(e.key)) return; // i18n-ok: Taste
    e.preventDefault();
    const links = [...res.querySelectorAll('a')], i = links.indexOf(document.activeElement);
    (e.key === 'ArrowDown' ? links[i + 1] : e.key === 'ArrowUp' ? links[i - 1] || input : input)?.focus(); // i18n-ok: Taste
  });
  fill();
  return el('div', { class: 'vw-jump' }, input, res);
}
function renderNav() {
  const nav = $('nav'), cur = current(), curGroup = cur ? (cur.group || 'reg') : null;
  const chev = () => el('span', { class: 'chev', 'aria-hidden': 'true', text: '›' });
  const link = s => el('a', { href: '#' + s.id, 'aria-current': cur && cur.id === s.id ? 'page' : null }, el('span', { class: 'ic' }, ico(s.ic)), el('span', { text: s.title }), chev());
  const out = (href, ic, title) => el('a', { href }, el('span', { class: 'ic' }, ico(ic)), el('span', { text: title }), chev());
  // „Einstellungen“ und „Cons“ stehen in der Leiste oben (leiste.js)
  const extra = { admin: [out('/#/feedback', '🐞', T('Bug melden / Wunsch'))] };
  const focusJump = document.activeElement && document.activeElement.id === 'vw-jump';
  // Fokus im Menü überlebt das Neuzeichnen (Tastatur, Vorleser)
  const had = nav.contains(document.activeElement) ? ['aria-controls', 'href'].map(a => [a, document.activeElement.getAttribute(a)]).find(([, v]) => v) : null;
  const groups = navOrder();
  nav.replaceChildren(jumpBox(groups) || '', ...groups.map(([g, title, ic, list]) => {
    // Überblick: ein Bereich, ohne Aufklappen
    if (g === 'start') return el('div', { class: 'vw-group open vw-solo' + (g === curGroup ? ' here' : '') }, el('div', { class: 'vw-gitems' }, ...list.map(link)));
    const open = openGroup === g, id = 'nav-' + g;
    return el('div', { class: 'vw-group' + (open ? ' open' : '') + (g === curGroup ? ' here' : '') },
      el('button', { type: 'button', class: 'vw-ghead', 'aria-expanded': String(open), 'aria-controls': id,
        // Aufklappen öffnet gleich den obersten Bereich der Gruppe. Am Handy nur aufklappen: Die Liste ist dort eine eigene Seite und wäre sonst weg.
        onclick: () => { openGroup = open ? null : g; renderNav(); if (!open && !narrow() && g !== curGroup && list.length) location.hash = '#' + list[0].id; } },
        el('span', { class: 'ic' }, ico(ic)), el('b', { class: 'vw-gtitle', text: title }), el('span', { class: 'vw-gchev', 'aria-hidden': 'true', text: '›' })),
      el('div', { class: 'vw-gitems', id, hidden: !open }, ...list.map(link), ...(extra[g] || [])));
  }));
  if (had) [...nav.querySelectorAll('[' + had[0] + ']')].find(x => x.getAttribute(had[0]) === had[1])?.focus({ preventScroll: true }); // i18n-ok: CSS
  if (focusJump && $('vw-jump')) { const i = $('vw-jump'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
}
/** Handy: „⋯“ im Kopf öffnet „Alle Cons“, Sprache und Darstellung (breit stehen sie direkt im Kopf). */
function menu(open) { $('vw-extra').classList.toggle('open', open); $('vw-menu').setAttribute('aria-expanded', String(open)); }
$('vw-menu').addEventListener('click', () => menu(!$('vw-extra').classList.contains('open')));
document.addEventListener('click', e => { if (!e.target.closest('#vw-extra, #vw-menu')) menu(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('vw-extra').classList.contains('open')) { menu(false); $('vw-menu').focus(); } });
/** Aufklappbarer Abschnitt für lange Seiten: am Handy anfangs zu, breit offen; der Stand bleibt beim Neuzeichnen erhalten.
 *  o.keep: anfangs immer zu, und was jemand auf- oder zuklappt, merkt sich dieses Gerät für spätere Aufrufe (gilt für alle Cons). */
const folds = new Map(), KEY_FOLDS = 'cv.vwKlapp';
const keptFolds = () => { try { return JSON.parse(ls(KEY_FOLDS) || '{}') || {}; } catch { return {}; } };
const keepFold = (key, open) => { const f = keptFolds(); if (open) f[key] = 1; else delete f[key]; try { localStorage.setItem(KEY_FOLDS, JSON.stringify(f)); } catch { /* privat: nur für diese Seite */ } };
/** Warnkennzeichen im Kopf einer Karte: Zeichen und Farbe. */
const foldWarn = text => el('span', { class: 'fold-tag warn-tag' }, ico('achtung'), ' ', text);
/** Ein Link auf eine Karte merkt sie vor (auch über das Laden der Seite hinweg); ohne Angabe: die vorgemerkte. */
const openRequest = set => { try { if (set === undefined) return sessionStorage.getItem('cv.openFold'); sessionStorage.setItem('cv.openFold', set); } catch { /* privat: dann bleibt die Karte zu */ } return ''; };
function foldCard(key, title, note, o, ...kids) {
  if (o.keep && !folds.has(key)) folds.set(key, !!keptFolds()[key] || !!o.open);
  if (openRequest() === key) { folds.set(key, true); openRequest(''); } // aus einer Prüfliste angesprungen
  const open = folds.has(key) ? folds.get(key) : o.open ?? !narrow();
  return el('details', { class: 'card fold' + (o.cls ? ' ' + o.cls : ''), id: o.id, open: open ? true : null, 'data-fold': key, ontoggle: e => { folds.set(key, e.target.open); if (o.keep) keepFold(key, e.target.open); } },
    el('summary', null, el('span', { class: 'fold-t' }, title, o.tag || null, note ? el('small', { text: note }) : null), el('span', { class: 'chev', 'aria-hidden': 'true', text: '›' })),
    el('div', { class: 'vw-sec fold-b' }, ...kids));
}
let shownId = null, typed = false; // gezeigter Bereich; darin schon etwas eingetippt?
$('main').addEventListener('input', () => { typed = true; if (saveErr) { saveErr = ''; syncSave(); } }); // eine Ablehnung gilt nur bis zur nächsten Eingabe
function renderFrame(cur) {
  $('vw').classList.toggle('list', !cur);
  $('vw-up').hidden = !cur; $('vw-where').textContent = cur && narrow() ? cur.title : T('Verwaltung'); menu(false);
  renderNav();
}
/** Neu zeichnen, ohne dass jemand etwas getan hat (Handy gedreht, Daten für einen anderen Bereich da): Angefangene Eingaben bleiben stehen. */
function renderQuiet(always) {
  if (!data) return;
  const cur = current();
  if (cur && cur.id === shownId && (always || typed)) renderFrame(cur); else render();
}
/** Fokus in #main übersteht das Neuzeichnen: über die id, bei Knöpfen und Links ohne id über Art und Beschriftung (nur wenn eindeutig),
 *  bei Feldern ohne feste id (field() vergibt laufende) über ihre Stelle im Formular. Die Schreibmarke bleibt, wo sie war: Wer schon tippt, wenn Zusatzdaten ankommen, tippt weiter. */
function keepFocus(main) {
  const a = document.activeElement;
  if (!a || !main.contains(a)) return () => {};
  const name = e => (e.getAttribute('aria-label') || e.textContent).trim();
  const r = a.getBoundingClientRect(), seen = r.bottom > 0 && r.top < innerHeight, { id, tagName } = a, text = name(a);
  const isField = /^(INPUT|TEXTAREA|SELECT)$/.test(tagName), alike = () => [...main.getElementsByTagName(tagName)].filter(e => e.type === a.type && (e.dataset.rule || '') === (a.dataset.rule || '')), nth = isField ? alike().indexOf(a) : -1, count = isField ? alike().length : 0;
  let mark = null; try { if (isField && a.selectionStart != null) mark = [a.selectionStart, a.selectionEnd, a.selectionDirection || 'none']; } catch { /* Felder ohne Schreibmarke */ }
  return () => {
    let to = id ? $(id) : null;
    if (!id && text && (tagName === 'BUTTON' || tagName === 'A')) {
      const same = [...main.getElementsByTagName(tagName)].filter(e => name(e) === text);
      if (same.length === 1) to = same[0];
    }
    if (!to && isField) { const now = alike(); if (now.length === count) to = now[nth]; }
    to?.focus({ preventScroll: seen });
    if (to && mark) try { to.setSelectionRange(...mark); } catch { /* Felder ohne Schreibmarke */ }
  };
}
function render() {
  if (!data) return;
  const cur = current();
  renderFrame(cur);
  shownId = cur ? cur.id : null; typed = false;
  if (!cur) return;
  const main = $('main'), refocus = keepFocus(main);
  rareItems = [];
  if (rareSection !== cur.id) { rareSection = cur.id; rareKeep.clear(); rarePanel.clear(); }
  const body = cur.render(), rareBar = placeRare();
  main.replaceChildren(...[
    el('div', { class: 'vw-head' }, el('h2', { text: cur.title }), el('p', { text: cur.sub })),
    rareBar,
    !cur.group && data.warnings.length ? el('div', { class: 'warn', role: 'note' }, el('b', { text: T('Hinweise') }), el('ul', null, data.warnings.map(w => el('li', null, linked(trn(w), /Datenschutztext/.test(w) ? 'feld-datenschutz' : ''))))) : null,
    body].filter(Boolean));
  enhanceFields(); // gezogene Höhen gleich wieder setzen, vor Fokus und Meldungen
  markProblems(main, openProblems(), say);
  refocus();
  // Die Liste kann beim ersten Aufruf noch laden. Erst nach dem Aufbau zum Ziel springen.
  if (jumpTarget && $(jumpTarget.heading)) {
    const id = jumpTarget.heading;
    jumpTarget = null;
    requestAnimationFrame(() => {
      const heading = $(id);
      if (!heading || current() !== cur) return;
      heading.focus({ preventScroll: true });
      window.scrollBy(0, heading.getBoundingClientRect().top - document.querySelector('.vw-top').getBoundingClientRect().bottom - 24);
    });
  }
}
function route() {
  window.cvLeiste?.sync();
  if (jumpTarget && jumpTarget.sec !== location.hash.slice(1) && jumpTarget !== JUMP_TASKS[location.hash.slice(1)]) jumpTarget = null;
  render();
  if (!current()) return;
  window.scrollTo(0, 0);
  // Breite Ansicht: Die Leiste scrollt für sich und bleibt stehen; nur falls der aktive Eintrag außer Sicht ist, dorthin.
  const nav = $('nav'), a = !narrow() && nav.querySelector('[aria-current=page]');
  if (a && (a.offsetTop < nav.scrollTop || a.offsetTop + a.offsetHeight > nav.scrollTop + nav.clientHeight)) nav.scrollTop = a.offsetTop - 12;
}
window.addEventListener('hashchange', () => { if (oldPolls()) { location.replace('#infos'); return; } if (Date.now() - toastAt > 700) $('toast').hidden = true; if (movedTo(location.hash.slice(1))) { location.assign(movedTo(location.hash.slice(1))); return; } const c = SECTIONS.find(s => s.id === location.hash.slice(1)); if (c) openGroup = c.group || 'reg'; if (c && c.id === 'einladungen' && inv) loadInv(true); if (c && c.refresh) c.refresh(); route(); const m = $('main'); if (current() && narrow()) m.focus({ preventScroll: true }); });
matchMedia('(max-width:760px)').addEventListener('change', () => renderQuiet(true));

/** Adresse der Anmeldeseite zum Weitergeben (Orga sieht sie auch, solange die Anmeldung aus ist). */
function regLink() {
  const url = location.origin + '/c/' + SLUG + '/anmeldung';
  const i = el('input', { type: 'text', readonly: true, value: url, 'aria-label': T('Adresse der Anmeldeseite') });
  return el('div', { class: 'f' }, el('span', { class: 'lbl', text: T('Anmeldeseite') }),
    el('div', { class: 'linkrow' }, i,
      el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: async () => { if (await window.CV.copy(url)) { toast(T('Adresse kopiert.')); } else { i.select(); toast(T('Kopieren ging nicht. Bitte markiere es von Hand.'), 5000); } } }, T('Kopieren')),
      el('a', { class: 'btn btn-ghost btn-sm', href: url, target: '_blank', rel: 'noopener' }, T('Öffnen'))),
    help(!(saved && JSON.parse(saved).enabled) ? T('Noch ausgeschaltet: Die Seite zeigt „noch nicht freigeschaltet“.')
      : draft.access === 'invite' ? T('Nur mit Einladung: Die Adresse allein reicht nicht. Ohne persönlichen Einladungslink zeigt die Seite nur einen Hinweis.')
      : draft.access === 'phase' ? T('Bis „Für alle offen ab“ reicht die Adresse allein nicht (nur mit Einladungslink). Danach diese Adresse an alle weitergeben, z. B. per Mail oder als QR-Code.')
      : T('Diese Adresse an die Teilnehmenden weitergeben (z. B. per Mail oder als QR-Code).')));
}
/** Wer darf sich anmelden? Alle, nur mit Einladung oder erst mit Einladung und ab einem Termin für alle. */
const ACCESS = [['all', T('Alle')], ['invite', T('Nur mit Einladung')], ['phase', T('Erst Einladung, dann alle')]];
const ACCESS_HELP = {
  all: T('Alle, die die Adresse der Anmeldeseite kennen, können sich anmelden. Einladungen füllen das Formular nur vor.'),
  invite: T('Nur mit persönlichem Einladungslink (Teilnehmende › Einladungen). Eine Einladung gilt für eine Anmeldung samt Begleitpersonen. Ohne Link zeigt die Seite einen Hinweis mit „Einladung verloren?“.'),
  phase: T('Bis zum Termin wie „Nur mit Einladung“. Ab dem Termin öffnet sich die Anmeldung von selbst für alle, um die restlichen Plätze zu füllen. Einladungslinks gelten weiter.'),
};
function accessField() {
  const a = draft.access || 'all';
  if (!mods().einladungen) return el('div', { class: 'f' },
    help(tf('Alle, die die Adresse der Anmeldeseite kennen. „Nur mit Einladung“ geht mit dem Modul „Einladungen“ (Con › Module).{*}',
      a !== 'all' ? tf(' Gespeichert ist „{*}“. Das gilt wieder, sobald das Modul an ist.', ((ACCESS.find(x => x[0] === a) || [, a])[1])) : '')));
  return el('div', { class: 'f' },
    (g => { g.setAttribute('aria-label', T('Wer darf sich anmelden?')); return g; })(seg('access', ACCESS, () => a, v => { draft.access = v; if (v !== 'phase') draft.publicFrom = ''; })),
    help(ACCESS_HELP[a]),
    a === 'phase' ? field(T('Für alle offen ab'), when('publicFrom'), T('Ab dann können sich alle anmelden, auch ohne Einladung. Muss zwischen „Offen ab“ und Anmeldeschluss liegen.')) : null,
    a === 'phase' ? remindField() : null);
}
/** Erinnerungen an Eingeladene ohne Anmeldung, ein paar Tage vor „für alle offen“ – mehrere wählbar. */
const REMIND = [[7, T('1 Woche')], [3, T('3 Tage')], [2, T('2 Tage')], [1, T('1 Tag')]];
const remindTxt = d => d === 7 ? T('eine Woche') : d === 1 ? T('einen Tag') : tf('{*} Tage', d);
/** alte Einzelzahl oder Liste → Liste, absteigend */
const remindList = v => [...new Set((Array.isArray(v) ? v : v ? [v] : []).map(Number).filter(Boolean))].sort((a, b) => b - a);
function remindField() {
  const list = remindList(draft.remindDays ?? [2]), info = data.reminder || {};
  const st = !list.length ? T('Keine Erinnerung.')
    : dirty() ? T('Nach dem Speichern steht hier, wann sie rausgehen.')
    : info.times && info.times.length ? info.times.map(t => (t.done ? '✓ ' : '') + tf('{*} vorher: {*}', remindTxt(t.days), T(t.atText))).join(' · ') +
      (info.running ? ' – ' + tf('{*} erinnert', info.sent) + (info.open ? tf(', {*} noch offen', info.open) : '') + '.' : tf('. Zurzeit {*} ohne Anmeldung.', pluralT(info.open, 'eingeladene Person', 'eingeladene Personen')))
    : T('Gehen erst raus, wenn „Anmeldung ist offen“ eingeschaltet ist.');
  const box = el('div', { class: 'seg', role: 'group', 'aria-labelledby': 'rem-lbl' }, REMIND.map(([v, t]) =>
    el('label', null, el('input', { type: 'checkbox', value: String(v), checked: list.includes(v) ? true : null,
      onchange: e => { const cur = remindList(draft.remindDays ?? [2]); draft.remindDays = e.target.checked ? remindList([...cur, v]) : cur.filter(x => x !== v); changed(); } }), t)));
  return el('div', { class: 'f' }, el('span', { class: 'lbl', id: 'rem-lbl', text: T('Erinnerung vorher') }), box,
    help(tf('Eingeladene, die sich noch nicht angemeldet haben, bekommen so lange vor „Für alle offen ab“ eine Mail: Bis dahin ist die Anmeldung nur für Eingeladene offen, danach für alle. Mehrere Zeitpunkte sind möglich. Jede Erinnerung geht an jede Person höchstens einmal, mit eigenem Link. Nichts angekreuzt = keine Erinnerung. {*}', st)));
}
/** Zahl in einer Übersicht als Knopf: antippen filtert die Liste darunter (an = hervorgehoben). */
function statChip(t, on, onclick, cls) {
  return el('button', { type: 'button', class: 'stat-chip' + (on ? ' on' : '') + (cls ? ' ' + cls : ''), 'aria-pressed': String(!!on), title: on ? T('Wieder alle zeigen') : T('Liste danach filtern'), onclick }, t);
}
/** Zahl unter „Plätze und Warteliste“: führt zu Teilnehmende › Anmeldungen, gefiltert. */
function toRegs(t, key) {
  return el('button', { type: 'button', class: 'stat-chip', title: T('Diese Anmeldungen ansehen'), onclick: () => { regFilter = key; location.hash = '#anmeldungen'; } }, t, ' ›');
}
/** Zahlen oben in Anmeldungen zählen Personen, die Liste darunter Anmeldungen. */
const pers = n => pluralT(n, 'Person', 'Personen');
const places = n => pluralT(n, 'Platz', 'Plätze');
const roomsTxt = n => n === 1 ? T('1 Zimmer') : tf('{*} Zimmer', n); // „Zimmer“ ist nur im Englischen in der Mehrzahl anders
/** Was Teilnehmende gerade sehen – aus dem gespeicherten Stand (Schalter, Zeitraum, Einladungen, Entwurf). */
function regStatusLine() {
  const r = data.regStatus;
  if (!r) return null;
  const dot = { open: '🟢', before: '🟡', closed: '🔴', disabled: '⚪' }[r.state] || '⚪';
  return el('p', { class: 'help', role: 'status' }, el('span', { 'aria-hidden': 'true', text: dot + ' ' }),
    el('b', { text: dirty() ? T('Gespeicherter Stand: ') : T('Stand: ') }), r.text);
}
/* Anmeldung allgemein */
function secGeneral() {
  const c = data.counts || {}, total = (c.pending || 0) + (c.confirmed || 0) + (c.waitlist || 0) + (c.ghost || 0);
  const auto = draft.admission === 'auto';
  const beds = draft.nightPlaces ?? data.lodgingTypes.reduce((a, t) => a + (t.capacity ?? t.beds * t.count), 0);
  const card = (title, ...kids) => el('div', { class: 'card vw-sec' }, el('h3', { text: title }), ...kids);
  /** „Danach gilt“ erscheint, sobald eine Stornofrist eingetragen ist. */
  const after = node => el('div', { hidden: draft.freeCancelUntil ? null : true, id: 'after-cancel' }, node);
  return el('div', { class: 'vw-sec' },
    // 1. Ist sie offen, was sehen Teilnehmende, wo ist die Seite, wie viele sind angemeldet?
    card(T('Status'),
      sw(T('Anmeldung ist offen'), onOff(!!draft.enabled, T('Das Formular ist im Zeitraum unten erreichbar.'), T('Niemand sieht das Formular. Vorbereiten kannst du es trotzdem.')), () => draft.enabled, v => { draft.enabled = v; }),
      regStatusLine(),
      regLink(),
      el('div', { class: 'reg-line' }, el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: async () => {
        try { await showChecks(await loadChecks(SLUG, token(), dirty() ? draft : null)); } catch (e) { toast(e.message, 6000); }
      } }, T('Vorab prüfen')), el('div', { class: 'stat' }, total
        ? [c.pending ? toRegs(tf('{*} zu entscheiden', pers(c.pending)), 'pending') : null, toRegs(tf('{*} mit zugesagtem Platz', pers(c.confirmed || 0)), 'confirmed'), toRegs(tf('{*} auf der Warteliste', pers(c.waitlist || 0)), 'waitlist'), c.ghost ? toRegs(tf('{*} geghostet', pers(c.ghost)), 'ghost') : null, c.cancelled ? toRegs(tf('{*} storniert', pers(c.cancelled)), 'cancelled') : null]
        : el('span', { text: T('Noch keine Anmeldungen') })))),
    // 2. Wann: alle Fristen in einer Karte. Stornofrist nur mit „Preise & Zahlung“, ohne Zahlung gibt es nichts zurückzuzahlen
    card(T('Fristen'),
      el('div', { class: 'cols' },
        field(T('Offen ab'), when('opensAt'), null, T('leer = sofort')),
        field(T('Anmeldeschluss'), when('closesAt'), null, T('leer = bis Con-Beginn'))),
      el('div', { class: 'cols' },
        field(T('Ändern und Stornieren bis'), when('editUntil'), T('So lange geht das ohne eure Hilfe.'), T('leer = bis Anmeldeschluss')),
        payOn() ? field(T('Kostenlos stornieren bis'), when('freeCancelUntil'), T('Wer bis dahin storniert, bekommt Gezahltes zurück.'), T('leer = keine Regel')) : null),
      payOn() ? after(field(T('Danach gilt'), text(() => draft.cancelNote ?? '', v => { draft.cancelNote = v; }, { max: 300, ph: T('z. B. Danach ist eine Rückzahlung nicht garantiert.') }),
        T('Steht hinter „Stornierung bis … kostenfrei.“ auf der Anmeldeseite, in den Mails und beim Stornieren.'))) : null),
    // 3. Wer
    card(T('Wer darf sich anmelden?'), accessField(),
      rare('minors', draft.minors !== false, sw(T('„Unter 18“ abfragen'), T('Minderjährige nur mit volljähriger Aufsichtsperson vor Ort (Name Pflicht).'),
        () => draft.minors !== false, v => { draft.minors = v; }))),
    // 4. Plätze
    card(T('Plätze und Warteliste'),
      sw(T('Plätze vergibt die Orga'), onOff(!auto,
          payOn() ? T('Neue Anmeldungen bekommen eine Eingangsbestätigung. Unter Teilnehmende › Anmeldungen gibst du Zusage (mit Zahlungsaufforderung) oder Warteliste.')
            : T('Neue Anmeldungen bekommen eine Eingangsbestätigung. Unter Teilnehmende › Anmeldungen gibst du Zusage oder Warteliste.'),
          payOn() ? T('Automatisch dabei, solange Plätze frei sind. Betrag und Zahlungsinfos stehen gleich in der Bestätigung. Danach Warteliste; nachrücken lässt du die Leute selbst (Zusage unter Teilnehmende › Anmeldungen).')
            : T('Automatisch dabei, solange Plätze frei sind. Danach Warteliste; nachrücken lässt du die Leute selbst (Zusage unter Teilnehmende › Anmeldungen).')),
        () => !auto, v => { draft.admission = v ? 'orga' : 'auto'; }),
      help(!draft.overnight ? T('Es zählt, wie viele an einem Tag da sind.')
        : draft.nightPlaces != null ? tf('Übernachtung: {*} (Gesamtzahl, unter Übernachtung & Zimmer). Tagesgäste zählen je Tag extra.', places(beds))
        : tf('Übernachtung: {*} (Belegung aller Zimmer, unter Übernachtung & Zimmer). Tagesgäste zählen je Tag extra.', places(beds))),
      el('div', { class: 'cols' },
        dayPlacesField(),
        field(T('Warteliste höchstens'), text(() => draft.maxWaitlist ?? '', v => { const n = v.trim() === '' ? null : Number(v); draft.maxWaitlist = Number.isFinite(n) ? n : v; }, { type: 'number', mode: 'numeric', ph: 'unbegrenzt', rule: 'maxWaitlist' }),
          auto ? T('Zählt Personen. Ist auch die Warteliste voll, zeigt die Seite „ausgebucht“. Admins können trotzdem mehr daraufsetzen.') : T('Zählt Personen. Ein Richtwert für dich: Setzt du mehr auf die Warteliste, warnt die App, lässt es aber zu.'), T('leer = unbegrenzt, 0 = keine')))));
}

/** Höchstzahl je Tag: mit eigenen Zimmern für Tagesgäste, sonst für alle. */
const dayPlacesField = () => field(draft.overnight ? T('Tagesgäste pro Tag') : T('Plätze pro Tag'), text(() => draft.maxDayGuests ?? '', v => { const n = v.trim() === '' ? null : Number(v); draft.maxDayGuests = Number.isFinite(n) ? n : v; }, { type: 'number', mode: 'numeric', ph: 'unbegrenzt', rule: 'maxDayGuests' }), null, T('leer = unbegrenzt'));

/* Texte */
/** Stellen wie „[Kontaktadresse]“ aus der Datenschutz-Vorlage, die noch auszufüllen sind. */
const BRACKET = /\[[^\]\n]{2,}\]/g;
const openBrackets = v => (String(v || '').match(BRACKET) || []).length;
/** Offene [Stellen] im Textfeld farbig hinterlegen: eine deckungsgleiche Ebene hinter dem durchsichtigen Feld zeigt die Markierungen. */
function bracketMarks(t) {
  // Für deckungsgleiche Markierungen muss die Kopie exakt dem eingegebenen Text entsprechen.
  const back = el('div', { class: 'hl-back', 'aria-hidden': 'true', translate: 'no' }), wrap = el('div', { class: 'hl-wrap' }, back, t);
  const sync = () => {
    const v = t.value, kids = []; let i = 0;
    for (const m of v.matchAll(BRACKET)) { kids.push(v.slice(i, m.index), el('mark', { text: m[0] })); i = m.index + m[0].length; }
    kids.push(v.slice(i) + '\n'); // wie das Textfeld: eine leere letzte Zeile mitzählen
    back.replaceChildren(...kids); back.scrollTop = t.scrollTop;
  };
  const fit = () => {
    const cs = getComputedStyle(t);
    for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
      'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderRadius', 'tabSize']) back.style[k] = cs[k];
    // Breite ohne Rollbalken des Feldes, damit beide gleich umbrechen
    back.style.width = (t.clientWidth + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth)) + 'px'; back.style.height = t.offsetHeight + 'px';
    back.scrollTop = t.scrollTop;
  };
  t.addEventListener('input', sync); t.addEventListener('scroll', () => { back.scrollTop = t.scrollTop; });
  if (window.ResizeObserver) new ResizeObserver(fit).observe(t);
  requestAnimationFrame(() => { fit(); sync(); });
  return wrap;
}
/** Nächste offene [Stelle] nach dem Cursor markieren (am Ende wieder von vorn). */
function nextBracket(t) {
  const v = t.value, all = [...v.matchAll(BRACKET)]; if (!all.length) return;
  const m = all.find(x => x.index >= (t.selectionEnd || 0)) || all[0];
  t.focus(); t.setSelectionRange(m.index, m.index + m[0].length);
  // ins Bild rollen: Zeile der Stelle grob aus der Zeilenhöhe
  const lh = parseFloat(getComputedStyle(t).lineHeight) || 20, line = v.slice(0, m.index).split('\n').length - 1;
  t.scrollTop = Math.max(0, line * lh - t.clientHeight / 3);
}
/** Ältere Datenschutztexte (aus der Vorlage vor 0.49): Fristen-Sätze, die sich durch die Löschfristen-Platzhalter ersetzen lassen.
 *  Nur Schritte, für die automatisches Löschen an ist – sonst bliebe der Platzhalter leer. */
const PURGE_FIX = [
  ['Löschung sensible Daten', /(Tarif\*{0,2} – löschen wir )([^.;\n]{1,80}?) nach der Con, die am \{Enddatum\} endet;/, '$1{Löschung sensible Daten}; die Con endet am {Enddatum},'],
  ['Löschung Nachrichten', /(Push-Abos löschen wir )([^.;\n]{1,80}?) nach der Con\./, '$1{Löschung Nachrichten}.'],
  ['Löschung Anmeldedaten', /(Anmeldedaten\*{0,2} löschen wir )([^.;\n]{1,80}?) nach der Con\./, '$1{Löschung Anmeldedaten}.'],
  ['Löschung Pinnwand', /(\(Archiv\) und werden )([^.;\n]{1,80}?) nach der Con gelöscht\./, '$1{Löschung Pinnwand} gelöscht.'],
  // Vorlage vor 0.64: fester Satz zum Pinnwand-Konto (mit der eckigen „3 Jahre“-Klammer) → Satz aus Einstellungen › Teilnehmer-Konten
  ['Löschung Konten', /(Dein Pinnwand-Konto\*{0,2} )bleibt für künftige Cons bestehen, bis du es löschst \([^)\n]*\) oder uns bittest, es zu löschen\.( So musst du dich nicht jedes Jahr neu einrichten\.)(?: ?\[Optional, falls ihr das von Hand[^\]\n]*\])?/, '$1{Löschung Konten}$2'],
];
// Vorlage vor 0.65: [eckige Klammern], die die App jetzt aus den Einstellungen füllt (Daten in datenschutz-umstellung.js)
import('./datenschutz-umstellung.js').then(m => { for (const f of m.UMSTELLUNG) PURGE_FIX.push(f); }).catch(() => {});
const purgeFixes = v => PURGE_FIX.filter(([k, re]) => re.test(v) && (!k || k === '-' || !(varInfo('seite', k)?.empty ?? true)) && (k !== 'Zahlungsdienste' || waysOn(draft, window.CV.currency).some(w => w !== 'transfer'))); // i18n-ok: Name eines Platzhalters
function applyPurgeFixes(t) {
  const fx = purgeFixes(t.value); let v = t.value;
  for (const [, re, rep] of fx) v = v.replace(re, rep);
  t.value = v; t.dispatchEvent(new Event('input'));
  toast(fx.length === 1 ? T('Eine Stelle ersetzt. Bitte prüfen und speichern.') : tf('{*} Stellen ersetzt. Bitte prüfen und speichern.', fx.length), 7000);
}
/** Datenschutz-Vorlage (Klartext aus docs/Datenschutz-Vorlage.md) ins Feld setzen – ersetzt einen vorhandenen Text erst nach Rückfrage. */
async function insertPrivacyTemplate(t) {
  try {
    // Vorlage in der Sprache der Oberfläche (englisch: Übersetzung, bei Abweichungen gilt die deutsche)
    const { DATENSCHUTZ_VORLAGE, DATENSCHUTZ_VORLAGE_EN, VORLAGEN_LAND } = await import('./datenschutz-vorlage.js');
    if (!await askTemplate(T('Datenschutz-Vorlage einfügen'), t.value.trim() ? T('Dein bisheriger Text wird durch die Vorlage ersetzt. Er geht verloren, sobald du speicherst („Verwerfen“ holt ihn bis dahin zurück).') : '')) return;
    t.value = templateMark() + templateFor(VORLAGEN_LAND, DATENSCHUTZ_VORLAGE, englishTemplate(DATENSCHUTZ_VORLAGE_EN), englishTemplate); t.dispatchEvent(new Event('input')); t.focus(); t.selectionStart = t.selectionEnd = 0; t.scrollTop = 0;
    toast(T('Vorlage eingefügt. Bitte den Text prüfen, alles in [eckigen Klammern] ausfüllen oder streichen und dann speichern. {Platzhalter} setzt die App selbst ein.'), 10000);
  } catch (e) { toast(tf('Vorlage konnte nicht geladen werden: {*}', e.message), 6000); }
}
/** Textfeld einer Seite mit Knöpfen und Hinweisen darunter; fields sammelt die Felder für die Platzhalter. */
function textBox(fields, label, key, o, note, extra, opt) {
  const t = text(() => draft[key], v => { draft[key] = v; check(); }, o), warn = el('div', { class: 'warn', role: 'status', hidden: true });
  const check = () => {
    const off = key === 'privacyText' && draft.privacyOff;
    const p = off ? [] : problems('seite', [t.value], key), open = key === 'privacyText' && !off ? openBrackets(t.value) : 0;
    if (open) p.push(tf('Noch {*} in [eckigen Klammern] aus der Vorlage (im Feld farbig hinterlegt): bitte ausfüllen oder streichen.', open === 1 ? T('eine Stelle') : tf('{*} Stellen', open)));
    const fix = key === 'privacyText' && !off ? purgeFixes(t.value) : [];
    const vars = fix.filter(f => f[0] && f[0] !== '-'), gone = fix.some(f => f[0] === '-'), fresh = fix.some(f => !f[0]); // '': neue Angaben, die der Text noch nicht nennt; '-': ein Satz, der nicht mehr stimmt
    if (fresh) p.push(T('Dein Text nennt noch nicht alles, was die App inzwischen speichert (z. B. Sicherungen, Papierkorb, Anmelde-Links). Mit „Text ergänzen“ setzt du die fehlenden Sätze ein. Bitte danach prüfen und speichern.'));
    if (gone) p.push(T('Dein Text nennt noch den Abgleich mit dem Kontoauszug. Den gibt es nicht mehr. Der Knopf unten entfernt den Satz. Bitte danach prüfen und speichern.'));
    if (vars.length) p.push(tf('Platzhalter einsetzen? Mit Platzhaltern wie {{*}} passt die App den Text selbst an die Einstellungen an, z. B. Fristen, Abfragen und Mail-Anbieter.', (vars[0][0])));
    warn.hidden = !p.length; warn.replaceChildren(...[el('ul', null, p.map(x => el('li', { text: x }))),
      open ? el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: () => nextBracket(t) }, T('Zur nächsten offenen Stelle')) : null,
      fix.length ? el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: () => applyPurgeFixes(t) }, fresh ? T('Text ergänzen') : vars.length ? T('Platzhalter einsetzen') : T('Satz entfernen')) : null].filter(Boolean));
  };
  fields.push({ key: 'seite:' + key, label: { infoText: T('Infotext'), privacyText: T('Datenschutz'), paymentText: T('Zahlungsinfo') }[key], field: t });
  setTimeout(check);
  return el('div', { class: 'card vw-sec', ...(key === 'privacyText' ? { id: 'feld-datenschutz', tabindex: '-1' } : {}) }, field(label, el('div', { class: 'rich-ed' }, toolbar(t, T), key === 'privacyText' ? bracketMarks(t) : t), note, opt), extra ? extra(t) : null, warn);
}
function secTexts() {
  const fields = [], box = (...a) => textBox(fields, ...a);
  const cards = [
    box(T('Infotext zur Con'), 'infoText', { multi: true, big: true, max: 5000, ph: T('Ort, Anreise, Ablauf, was mitbringen …') },
      T('Steht über dem Anmeldeformular. Absätze mit einer Leerzeile; Adressen mit https:// werden anklickbar. Fett, Kursiv, Listen und Links über die Knöpfe über dem Feld.')),
    box(T('Datenschutz'), 'privacyText', { multi: true, big: true, max: 12000, ph: T('Wer speichert was wofür und wie lange …') },
      T('Teilnehmende müssen diesen Text bei der Anmeldung bestätigen.'),
      t => el('div', null, el('label', { class: 'checks', style: 'margin:0 0 10px' },
        el('input', { type: 'checkbox', checked: draft.privacyOff ? true : null, onchange: e => { draft.privacyOff = e.target.checked; syncSave(); render(); } }),
        T('Kein Datenschutzhinweis (rein private Veranstaltung)')),
        draft.privacyOff ? help(T('Die Anmeldeseite zeigt dann keinen Datenschutzhinweis und fragt keine Bestätigung ab; die Vorabprüfung meldet nichts. Das passt nur für Treffen im privaten Kreis (Freunde, Familie), denn dafür gilt das Datenschutzrecht meist nicht. Für öffentliche Cons oder Veranstaltungen eines Vereins ist ein Datenschutzhinweis Pflicht. Keine Rechtsberatung.')) : null,
        draft.privacyOff ? null : templateNote(),
        el('div', { class: 'actions', style: 'justify-content:flex-start;margin:0 0 10px' },
        el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: () => insertPrivacyTemplate(t) }, T('Datenschutz-Vorlage einfügen')),
        el('a', { class: 'btn btn-ghost btn-sm', href: 'https://github.com/floppi77/con-verwaltung/blob/main/docs/' + (window.CV?.lang === 'en' ? 'Privacy-Template.md' : 'Datenschutz-Vorlage.md'), target: '_blank', rel: 'noopener' }, T('Vorlage mit Erklärungen'))),
        draft.privacyOff ? null : help(T('Die Vorlage beschreibt, was die App speichert und weitergibt. Viele Stellen (Abfragen, Tarife, Mail-Anbieter, Fristen) füllt die App über Platzhalter aus euren Einstellungen.')))),
  ];
  // Platzhalter oben: so sieht man beim Einfügen Zielfeld und Stelle, ohne zu den Feldern zu scrollen
  return el('div', { class: 'vw-sec' },
    el('div', { class: 'card vw-sec' },
      placeholderPicker({ id: 'texte', kind: 'seite', api, rerender: render, targets: fields, intro:
      help(T('Schreibt ihr z. B. „{Con} vom {Startdatum} bis {Enddatum}“, setzt die Anmeldeseite (und jede Mail) die Angaben dieser Con ein. So passen die Texte auch nach „Neue Con aus Vorlage“ ohne Abtippen. Platzhalter antippen: Du siehst, was eingesetzt wird, wählst das Feld und siehst die Stelle. Die Stelle legst du fest, indem du vorher im Feld dorthin tippst. Blasse Platzhalter sind für diese Con gerade leer.')) }),
      el('div', { class: 'actions' }, el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: pageTextsPreview }, T('Vorschau: so sehen es Teilnehmende')),
      help(T('Öffnet die echte Anmeldeseite in einem neuen Fenster, mit den Texten aus diesem Entwurf (auch ungespeichert), dazu „Nach der Anmeldung“ mit der Zahlungsinfo und „In E-Mails“.')))),
    ...cards.filter(Boolean));
}
/** Zahlung: alles, was Teilnehmende zum Bezahlen brauchen (die Preise selbst stehen unter „Verpflegung & Preise“). */
function secPay() {
  const fields = [], own = textBox(fields, T('Zahlungsinfo'), 'paymentText', { multi: true, max: 1000, ph: T('z. B. Zahlungsfrist oder Hinweise zur Ratenzahlung') },
    T('Nur für zusätzliche Hinweise, zum Beispiel eine Frist. Kontodaten und Verwendungszweck gehören nicht hierher, die App zeigt sie von selbst.'), accountHint, T('optional'));
  return el('div', { class: 'vw-sec' },
    help(T('Hier steht, wie bezahlt wird. Teilnehmende sehen es mit ihrer Zusage: in der E-Mail und unter „Meine Anmeldung“.')),
    payWaysCard(), own,
    foldCard('zahlung-platzhalter', T('Platzhalter für die Zahlungsinfo'), T('z. B. Name und Datum der Con'), { open: false, keep: true }, placeholderPicker({ id: 'zahlung', kind: 'seite', api, rerender: render, targets: fields })),
    el('div', { class: 'card vw-sec' }, el('h3', { text: T('Auf der Anmeldeseite') }),
      help(T('Kostet eine Anmeldung etwas, heißt der Knopf automatisch „Zahlungspflichtig anmelden“. Direkt davor stehen Termin, Leistungen und Gesamtpreis.')), payWayBox()),
    el('div', { class: 'actions' }, el('button', { class: 'btn btn-soft', type: 'button', onclick: pageTextsPreview }, T('Vorschau: so sehen es Teilnehmende'))));
}
/** Zahlungsart, wie sie am Anfang der Anmeldung steht: aus den eingeschalteten Wegen, auf Wunsch mit eigenem Wortlaut. Folgt jeder Eingabe oben (payLine). */
let payLine = () => {};
function payWayBox() {
  const cur = window.CV.currency, land = landCode(window.CV_LAND), line = el('p', { class: 'ref-ex', role: 'status' }), miss = el('p', { class: 'note' });
  const ways = () => { const on = waysOn(draft, cur), bank = !['US', 'XX'].includes(land) || !!(draft.payHolder && (draft.payIban || draft.payAccount));
    return [on.includes('transfer') && [T('Überweisung'), bank], on.includes('paypal') && ['PayPal', paypalIn(draft.paypalTo)], on.includes('wero') && ['Wero', weroIn(draft.weroTo) || linkIn(draft.weroLink)], on.includes('card') && [T('Karte'), linkIn(draft.cardLink)], // i18n-ok: Markennamen
      ...(on.includes('other') ? (draft.otherWays || []).map(w => [w.name.trim() || T('Weiterer Zahlungsweg'), w.name.trim() && w.info.trim()]) : [])].filter(Boolean); };
  const own = text(() => draft.payWay || '', v => { draft.payWay = v; draw(); }, { max: 120, ph: T('Überweisung'), rule: 'payWay' });
  const draw = () => {
    const all = ways(), names = all.filter(w => w[1]).map(w => w[0]), open = all.filter(w => !w[1]).map(w => w[0]), auto = names.length < 2 ? names.join('') : tf('{*} oder {*}', names.slice(0, -1).join(', '), names.at(-1));
    line.replaceChildren(...(draft.payWay || auto ? [T('Als Zahlungsart steht dort:'), ' ', el('b', { translate: 'no', text: draft.payWay || auto })] : [T('Noch keine Zahlungsart: Schalte oben einen Zahlungsweg ein.')]));
    miss.hidden = !open.length || !!draft.payWay; miss.textContent = open.length ? tf('Eingeschaltet, aber noch nicht ausgefüllt: {*}. Erscheint, sobald oben alles eingetragen ist.', open.join(', ')) : '';
    own.placeholder = auto || T('Überweisung');
  };
  payLine = draw; draw();
  return [line, miss, el('details', { class: 'more', open: draft.payWay ? true : null }, el('summary', { text: T('Zahlungsart selbst formulieren') }), field(T('Eigener Text'), own, T('Leer lassen, dann nennt die App alle eingeschalteten Zahlungswege.')))];
}
/**
 * Zahlungswege: Überweisung, PayPal, Wero und bis zu drei eigene, beliebig viele zugleich. Teilnehmende sehen sie mit der Zusage;
 * dass gezahlt wurde, trägt weiterhin die Orga ein.
 */
function payWaysCard() {
  const cur = window.CV.currency, land = landCode(window.CV_LAND), others = draft.otherWays || (draft.otherWays = []);
  const inp = (get, set, rule, max, ph, mode) => text(get, v => { set(v); payLine(); }, { rule, max, ph, mode });
  const way = (title, sub, key, body, def = false) => { const on = def ? draft[key] !== false : draft[key] === true;
    return el('div', { class: 'way err-box' + (on ? ' on' : ''), 'data-rule': key }, sw(title, sub, () => on, v => { draft[key] = v; if (key === 'payOther' && v && !others.length) others.push({ name: '', info: '' }); }), on ? el('div', { class: 'way-b vw-sec' }, body()) : null); };
  // Beispiel-Link unter dem Feld: folgt der Eingabe, zum Ausprobieren
  const sample = el('p', { class: 'help' }), drawSample = () => { const p = paypalIn(draft.paypalTo), href = p?.name ? paypalLink(p.name, 4250, cur) : ''; sample.hidden = !href;
    sample.replaceChildren(T('Beispiel:'), ' ', el('a', { href, target: '_blank', rel: 'noopener noreferrer', text: href })); };
  drawSample();
  // Rabatt für diesen Weg: Prozent oder fester Betrag, beides mit bis zu zwei Nachkommastellen
  const dis = draft.wayDiscounts ||= {};
  const rebate = at => { const key = typeof at === 'string' ? () => at : at, a = () => dis[key()], cents = v => { const x = v.replace('%', '').trim(); return x === '' ? 0 : parseEuro(x) ?? v; };
    const put = (kind, amount) => { if (amount === 0) delete dis[key()]; else dis[key()] = { kind, amount }; };
    const shown = () => !a() ? '' : typeof a().amount !== 'number' ? a().amount : String(a().amount / 100).replace('.', window.CV?.lang === 'en' ? '.' : ',');
    const unit = el('select', { 'aria-label': T('Rabatt in'), onchange: () => { put(unit.value, cents(i.value)); syncSave(); } }, [['percent', '%'], ['fixed', window.CV.currencySymbol]].map(([v, t]) => el('option', { value: v, selected: (a()?.kind || 'percent') === v, text: t })));
    const i = text(shown, v => put(unit.value, cents(v)), { rule: 'discount:' + key(), max: 7, ph: '0', mode: 'decimal' });
    return field(T('Rabatt für diesen Weg'), el('div', { class: 'way-dis' }, i, unit), T('Prozent gilt für den ganzen Preis, ein fester Betrag einmal je Anmeldung.'), T('optional')); };
  const rename = (w, v) => { const o = 'other:' + w.name.trim(), n = 'other:' + v.trim(); if (o !== n && dis[o] && !others.some(x => x !== w && 'other:' + x.name.trim() === o)) { dis[n] = dis[o]; delete dis[o]; }
    document.querySelectorAll('.way-o')[others.indexOf(w)]?.querySelector('[data-rule^="discount:"]')?.setAttribute('data-rule', 'discount:' + n); w.name = v; }; // i18n-ok: Schlüssel, kein Text
  return el('div', { class: 'card vw-sec pay-ways' }, el('div', { class: 'card-h' }, el('h3', { text: T('Zahlungswege') }), lawTag(el)),
    help(T('Schalte ein, was ihr anbietet (mehrere sind möglich). Teilnehmende sehen die Wege mit ihrer Zusage. Die App bucht nichts ab: Zahlungseingänge tragt ihr weiter selbst ein.')),
    way(T('Überweisung'), T('Aufs Konto, für Teilnehmende ohne Gebühren.'), 'payTransfer', () => [accountBox(), refBox(), rebate('transfer')], true),
    way('PayPal', T('Mit PayPal.Me steht der Betrag schon im Link.'), 'payPaypal', () => [ // i18n-ok: Markenname
      field(T('PayPal.Me-Name oder PayPal-Adresse'), inp(() => draft.paypalTo || '', v => { draft.paypalTo = v; drawSample(); }, 'paypalTo', 200, T('z. B. MeinVerein')), T('Den Namen findest du in deinem PayPal-Konto unter PayPal.Me. Mit einer E-Mail-Adresse geben Teilnehmende den Betrag selbst ein.')),
      sample,
      help(T('Für eine Con braucht ihr in der Regel ein Geschäftskonto. „Freunde und Familie“ ist für private Zahlungen gedacht. PayPal behält eine Gebühr ein, die ihr tragt.')), rebate('paypal')]),
    cur === 'EUR' ? way('Wero', T('Europäischer Bezahldienst vieler Banken, direkt von Konto zu Konto.'), 'payWero', () => [ // i18n-ok: Markenname
      el('div', { class: 'cols' }, field(T('Handynummer oder E-Mail-Adresse'), inp(() => draft.weroTo || '', v => { draft.weroTo = v; }, 'weroTo', 200, T('z. B. verein@example.org')), T('So, wie euer Konto bei Wero angemeldet ist.')),
        field(T('Zahlungslink'), inp(() => draft.weroLink || '', v => { draft.weroLink = v; }, 'weroLink', 300, 'https://…', 'url'), T('Falls eure Bank einen anbietet. Achtung: Er kann ablaufen.'), T('optional'))),
      help(T('Vereine und Veranstalter brauchen Wero für Geschäftskonten („Wero Pro“) von ihrer Bank. Wero gibt es bisher nur in einigen Ländern und Banken, den Betrag tippen Teilnehmende selbst ein.')), rebate('wero')])
      : draft.payWero ? help(T('Wero gibt es nur in Euro. Mit eurer Währung wird es nicht angezeigt.')) : null,
    way(T('Karte'), T('Kredit- oder Debitkarte über den Zahlungslink eines Anbieters.'), 'payByCard', () => { const fills = help(''), draw = () => { fills.textContent = !linkIn(draft.cardLink) ? T('Bei Stripe setzt die App Betrag und Anmeldenummer von selbst ein. Bei anderen Anbietern geben Teilnehmende den Betrag dort ein.')
        : cardFills(draft.cardLink) ? T('Betrag und Anmeldenummer setzt die App von selbst ein. Lege den Link bei Stripe mit frei wählbarem Betrag an, sonst zeigt er den falschen.') : T('Bei diesem Anbieter geben Teilnehmende den Betrag selbst ein.'); }; draw();
      return [field(T('Zahlungslink'), inp(() => draft.cardLink || '', v => { draft.cardLink = v; draw(); }, 'cardLink', 300, 'https://buy.stripe.com/…', 'url'), T('Den Link legst du beim Anbieter an, zum Beispiel bei Stripe, SumUp oder Mollie. Kartendaten sieht die App nie.')), fills,
        help(T('Der Anbieter behält eine Gebühr ein, die ihr tragt. Vergleiche beim Eingang den Betrag: Zahlende können ihn dort ändern.')), rebate('card')]; }),
    way(T('Weiterer Zahlungsweg'), { CH: T('Zum Beispiel TWINT oder bar vor Ort.'), US: T('Zum Beispiel Venmo, Zelle oder Scheck.'), DE: T('Zum Beispiel SEPA-Lastschrift.'), AT: T('Zum Beispiel SEPA-Lastschrift.') }[land] || T('Zum Beispiel bar vor Ort.'), 'payOther', () => el('div', { class: 'vw-sec err-box', 'data-rule': 'otherWays' }, ['DE', 'AT'].includes(land) ? el('p', { class: 'note', id: 'pay-cash', style: 'margin:0', text: T('Bargeld: Die App ist keine Kasse und hat keine technische Sicherheitseinrichtung. Nehmt ihr vor Ort Bargeld an, führt darüber eigene Aufzeichnungen außerhalb der App oder nutzt eine zugelassene Kasse.') }) : null,
      others.map((w, i) => el('div', { class: 'way-o' }, el('div', { class: 'cols' }, field(T('Name'), inp(() => w.name, v => rename(w, v), 'other:' + i + ':name', 40, { CH: 'TWINT', US: 'Venmo', DE: T('SEPA-Lastschrift'), AT: T('SEPA-Lastschrift') }[land] || T('Bar vor Ort'))), // i18n-ok: Markennamen
        field(T('So geht es (Text oder Link)'), inp(() => w.info, v => { w.info = v; }, 'other:' + i + ':info', 300, ['DE', 'AT'].includes(land) ? T('z. B. Mandat per E-Mail schicken') : T('z. B. am Einlass, bitte passend')), T('Ein Link mit https:// wird zum Knopf.'))),
        rebate(() => 'other:' + w.name.trim()),
        el('button', { class: 'btn btn-ghost btn-sm', type: 'button', 'aria-label': tf('Zahlungsweg {*} entfernen', w.name || i + 1), onclick: () => { delete dis['other:' + w.name.trim()]; others.splice(i, 1); if (!others.length) draft.payOther = false; changed(); } }, T('Entfernen')))),
      others.length < OTHER_MAX ? el('div', { class: 'actions', style: 'justify-content:flex-start' }, el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: () => { others.push({ name: '', info: '' }); changed(); } }, T('Noch einen hinzufügen'))) : null)),
    draft.payTransfer === false ? el('div', { class: 'way way-b' }, refBox()) : null, // ohne Überweisung brauchen ihn die anderen Wege
    help(T('Bietet am besten immer einen üblichen Weg ohne Gebühren an, zum Beispiel Überweisung. Aufschläge bietet die App nicht an, sie sind meist verboten.')),
    Object.keys(dis).some(k => discountOf(draft, k)) || (data.counts || {}).confirmed ? help(T('Ein geänderter Rabatt gilt für neue Anmeldungen. Wer schon angemeldet ist, behält den Betrag, bis sich an der Anmeldung etwas ändert.')) : null);
}
/** Wissen Teilnehmende, wie sie zahlen können (Text, Konto oder ein anderer Weg)? */
const canPay = s => !!(s.paymentText || (s.payTransfer !== false && (s.payIban || s.payAccount)) || waysOn(s, window.CV.currency).some(w => w !== 'transfer'));
/** Verwendungszweck: Anfang nach Wahl, dahinter setzt die App immer die Nummer der Anmeldung, auf Wunsch auch den Namen. */
function refBox() {
  const clean = v => v.toUpperCase().replace(/[^A-Z0-9-]/g, ''), was = JSON.parse(saved).refPrefix || '', sent = (data.counts || {}).confirmed > 0, uk = LAND[landCode(window.CV_LAND)].pay === 'uk';
  const out = el('b', { translate: 'no' }), old = el('p', { class: 'note warn', role: 'status', text: tf('In schon verschickten E-Mails steht noch „{*}“. Achte beim Eintragen der Zahlungen auf beide Nummern.', was) });
  const draw = () => { const no = (draft.refPrefix ? draft.refPrefix + '-' : '') + '0042', full = no + (draft.refName === true ? ' Anna ' + T('Beispiel') : ''); // i18n-ok: Beispielname
    out.textContent = uk && full.length > 18 ? no : full; old.hidden = !(was && sent && was !== draft.refPrefix); };
  const i = text(() => draft.refPrefix, v => { draft.refPrefix = clean(v); draw(); }, { max: 10, ph: T('z. B. SPIEL27'), rule: 'refPrefix' }); i.addEventListener('blur', () => { i.value = draft.refPrefix; });
  draw();
  return el('div', { class: 'vw-sec pay-ref' }, el('h3', { text: T('Verwendungszweck') }),
    help(T('Die Nummer der Anmeldung setzt die App immer von selbst dazu. Du musst sie nirgends eintragen.')),
    field(T('Anfang des Verwendungszwecks'), el('div', { class: 'ref-row' }, i, el('span', { text: T('+ Nummer (automatisch)') })), T('Kurz und eindeutig für diese Con: höchstens 10 Buchstaben, Ziffern oder Bindestriche.')),
    sw(T('Name dahinter setzen'), uk ? T('Vor- und Nachname der anmeldenden Person. Wird es länger als 18 Zeichen, bleibt es bei der Nummer.') : T('Vor- und Nachname der anmeldenden Person. Auf Rechnungen steht nur die Nummer.'), () => draft.refName === true, v => { draft.refName = v; }),
    el('p', { class: 'ref-ex' }, T('So steht es bei Teilnehmenden:'), ' ', out), old);
}
/** Steht im Text der Zahlungsinfo schon ein Konto: in die Felder übernehmen bzw. Doppeltes aus dem Text. */
function accountHint(t) {
  // Nur den Hinweis neu zeichnen, nie die Felder: Sonst verschwindet beim Wechsel ins Feld „Kontoinhaber“ genau dieses Feld
  const hint = el('div', { class: 'pay-found' }), refs = ['{Verwendungszweck}', '{Payment-Reference}']; // i18n-ok: Platzhalter
  const without = () => withoutPayLines(t.value, { iban: draft.payIban, holder: draft.payHolder, bic: draft.payBic }, refs);
  const warn = (msg, label, fn) => el('div', { class: 'warn' }, el('p', { style: label ? 'margin:0 0 8px' : 'margin:0', text: msg }), label ? el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: fn }, label) : null);
  const draw = () => {
    const found = draft.payTransfer !== false && accountIn(t.value), own = String(draft.payIban || '').replace(/\s/g, '').toUpperCase(); let box = null;
    if (found && !own) box = warn(tf('In deiner Zahlungsinfo steht schon ein Konto ({*}).', ibanText(found.iban)), T('Zur Überweisung übernehmen'), () => {
      Object.assign(draft, { payIban: ibanText(found.iban), payHolder: draft.payHolder || found.holder, payBic: draft.payBic || found.bic }); draft.paymentText = without(); syncSave(); render(); });
    else if (found && found.iban === own) box = accountIn(without()) ? warn(T('Deine Kontodaten stehen doppelt: oben bei „Überweisung“ und in diesem Text. Lösche sie hier, die App zeigt sie von selbst.'))
      : warn(T('Deine Kontodaten stehen doppelt: oben bei „Überweisung“ und in diesem Text. Hier brauchst du sie nicht.'), T('Aus dem Text entfernen'), () => { t.value = draft.paymentText = without(); t.dispatchEvent(new Event('input')); toast(T('Entfernt. Bitte prüfen und speichern.'), 5000); });
    hint.replaceChildren(...(box ? [box] : [])); hint.hidden = !box;
  };
  t.addEventListener('input', draw); draw(); return hint;
}
/** Konto für die Überweisung: daraus entstehen QR-Code und Kopier-Knöpfe. */
function accountBox() {
  const inp = (key, attrs, tag = 'input') => { const n = el(tag, { ...(tag === 'input' ? { type: 'text', value: draft[key] || '' } : { rows: '2' }), autocomplete: 'off', spellcheck: 'false', 'data-rule': key, ...attrs, oninput: e => { draft[key] = e.target.value; syncSave(); payLine(); } }); if (tag !== 'input') n.value = draft[key] || ''; return n; };
  // Welche Felder: nach dem Land des Veranstalters; schon Ausgefülltes bleibt immer sichtbar
  const kind = LAND[landCode(window.CV_LAND)].pay, all = kind === 'all', cur = window.CV.currency, swiss = landCode(window.CV_LAND) === 'CH' || cur === 'CHF';
  const uk = kind === 'uk' || all || draft.paySort, us = kind === 'us' || all || draft.payRouting, eu = kind === 'iban' || all || draft.payIban;
  const iban = field('IBAN', inp('payIban', { maxlength: 42, placeholder: swiss ? 'CH00 0000 0000 0000 0000 0' : 'DE00 0000 0000 0000 0000 00', id: 'pay-iban' })), bic = field('BIC', inp('payBic', { maxlength: 11, id: 'pay-bic' }), swiss ? null : T('Innerhalb Europas nicht nötig.'), T('optional')); // i18n-ok: Muster einer IBAN
  const intl = !eu && el('details', { class: 'more' }, el('summary', { text: T('Für Zahlungen aus dem Ausland') }), el('div', { class: 'cols', style: 'margin-top:10px' }, iban, bic));
  return el('div', { class: 'vw-sec pay-acc' }, el('h3', { text: T('Kontodaten') }),
    help(swiss ? T('Du trägst sie nur hier ein. Teilnehmende sehen sie in der Zusage und unter „Meine Anmeldung“, mit Schweizer QR-Code. Betrag und Verwendungszweck sind schon drin.')
      : cur === 'EUR' && eu ? T('Du trägst sie nur hier ein. Teilnehmende sehen sie in der Zusage und unter „Meine Anmeldung“, mit QR-Code für die Banking-App. Betrag und Verwendungszweck sind schon drin.')
      : T('Du trägst sie nur hier ein. Teilnehmende sehen sie in der Zusage und unter „Meine Anmeldung“ und können alles kopieren. Den QR-Code gibt es nur für Überweisungen in Euro oder in der Schweiz.')),
    el('div', { class: 'cols' }, field(T('Kontoinhaber'), inp('payHolder', { maxlength: 70, id: 'pay-holder' })),
      uk ? field('Sort Code', inp('paySort', { maxlength: 8, placeholder: '12-34-56', inputmode: 'numeric', id: 'pay-sort' })) : null, us ? field(T('Routingnummer'), inp('payRouting', { maxlength: 11, inputmode: 'numeric', id: 'pay-routing' })) : null, // i18n-ok: Sort Code heißt überall so
      uk || us ? field(T('Kontonummer'), inp('payAccount', { maxlength: 20, inputmode: 'numeric', id: 'pay-account' })) : null, eu ? [iban, bic] : null),
    swiss ? field(T('Anschrift des Kontoinhabers'), inp('payAddress', { maxlength: 200, placeholder: T('Straße Nr.\nPLZ Ort'), id: 'pay-address' }, 'textarea'), T('Pflicht für den Schweizer QR-Code. Straße und Ort bitte in zwei Zeilen.')) : null,
    intl || null);
}
async function pageTextsPreview() {
  // Fenster sofort öffnen (sonst blockt es z. B. Safari nach dem Warten), dann füllen: die echte Anmeldeseite mit den Texten dieses Entwurfs
  const win = window.open('', '_blank');
  try {
    const r = await api('orga/anmeldung/texte-vorschau', { infoText: draft.infoText, privacyText: draft.privacyText, paymentText: draft.paymentText,
      refPrefix: draft.refPrefix, refName: draft.refName, payHolder: draft.payHolder, payIban: draft.payIban, payBic: draft.payBic, payAddress: draft.payAddress, paySort: draft.paySort, payRouting: draft.payRouting, payAccount: draft.payAccount, payTransfer: draft.payTransfer, payPaypal: draft.payPaypal, paypalTo: draft.paypalTo, payWero: draft.payWero, weroTo: draft.weroTo, weroLink: draft.weroLink, payByCard: draft.payByCard, cardLink: draft.cardLink, payOther: draft.payOther, otherWays: draft.otherWays, mailSubject: decideDraft.zusage.subject, mailBody: decideDraft.zusage.body });
    localStorage.setItem('cv.' + SLUG + '.textVorschau', JSON.stringify({ at: Date.now(), infoText: r.infoText, privacyText: r.privacyText, paymentText: r.pay || r.ways.length ? r.ownPaymentText : r.paymentText, pay: r.pay, ways: r.ways, ref: r.ref, mail: r.mail, privacyOff: !!draft.privacyOff }));
    if (r.empty.length) toast(tf('Gerade leer: {*}', r.empty.map(x => x.split(' ist leer')[0]).join(', ')), 7000); // i18n-ok: Meldung des Servers zerlegen (Platzhaltername vor „ ist leer“)
    if (win) win.location.href = '/c/' + SLUG + '/anmeldung#vorschau'; else toast(T('Das neue Fenster wurde blockiert. Bitte erlaube Pop-ups für diese Seite.'), 7000);
  } catch (e) { if (win) win.close(); toast(e.message, 7000); }
}

/* Übernachtung & Zimmer */
const toRooms = () => el('div', { class: 'actions' }, el('a', { class: 'btn btn-soft btn-sm', href: '#zimmer' }, T('Zimmerarten anlegen …')));
let editType = null; // id der geöffneten Zimmerart oder 'neu'
// Je Entwurf gemerkt, damit Hin- und Herschalten nichts verliert (nach „Verwerfen“ gibt es einen neuen Entwurf)
const dayGuestsBefore = new WeakMap(), placesBefore = new WeakMap();
/** „Wo übernachten die Gäste?“ – selbst organisiert heißt: keine Zimmer, alle melden sich für Tage an. */
function setStayMode(v) {
  if (v === 'self') { dayGuestsBefore.set(draft, draft.dayGuests); draft.overnight = false; draft.dayGuests = true; return; }
  draft.overnight = true;
  if (dayGuestsBefore.has(draft)) draft.dayGuests = dayGuestsBefore.get(draft);
}
const placesMode = () => placesBefore.get(draft)?.mode || (draft.nightPlaces != null ? 'total' : 'rooms');
function setPlacesMode(mode) {
  const old = placesBefore.get(draft), n = draft.nightPlaces ?? old?.n ?? null;
  placesBefore.set(draft, { mode, n });
  draft.nightPlaces = mode === 'total' ? n : null;
}
function radios(label, name, options, get, set) {
  const s = seg(name, options, get, set);
  s.setAttribute('aria-label', label);
  return el('div', { class: 'f' }, el('span', { class: 'lbl', text: label }), s);
}
/** Wie viele Plätze mit Übernachtung gerade gelten – und was zu tun ist, wenn es keine sind. */
function placesNote(types, beds, rooms) {
  const total = Number.isInteger(draft.nightPlaces) && draft.nightPlaces > 0 ? draft.nightPlaces : null;
  const note = (cls, ...kids) => el('div', { class: cls, role: cls === 'warn' ? 'note' : null }, ...kids);
  if (total != null) return note(rooms && beds !== total ? 'warn' : 'help', rooms && beds !== total ? tf('{*} eingetragen, die Zimmer reichen bisher für {*}.', places(total), beds) : tf('{*} mit Übernachtung.', places(total)));
  if (beds) return note('help', tf('{*} mit Übernachtung (aus den angelegten Zimmern).', places(beds)));
  return note('warn', el('b', { text: T('0 Plätze mit Übernachtung') }), ' ', el('span', { text: types.length
    ? T('Trage unten bei einer Zimmerart ein, wie viele Zimmer es gibt, oder wähle „Gesamtzahl eintragen“.')
    : T('Lege unten eine Zimmerart mit Zimmern an oder wähle „Gesamtzahl eintragen“.') }));
}
function secRooms() {
  const types = data.lodgingTypes, beds = types.reduce((a, t) => a + (t.capacity ?? t.beds * t.count), 0), rooms = types.reduce((a, t) => a + t.count, 0);
  const slot = el('div', null, draft.overnight ? placesNote(types, beds, rooms) : null);
  const total = () => field(T('Übernachtungsplätze insgesamt'), text(() => draft.nightPlaces ?? '', v => {
    const n = v.trim() === '' ? null : Number(v); draft.nightPlaces = Number.isFinite(n) ? n : v;
    placesBefore.set(draft, { mode: 'total', n: draft.nightPlaces }); slot.replaceChildren(placesNote(types, beds, rooms));
  }, { type: 'number', mode: 'numeric', rule: 'nightPlaces' }), T('Die Zimmer kannst du auch später anlegen. Verteilt wird dann im Zimmerplan.'), T('leer = aus den Zimmern'));
  return el('div', { class: 'vw-sec' },
    el('div', { class: 'card vw-sec' },
      el('div', { class: 'vw-sec err-box', 'data-rule': 'stay' },
        radios(T('Wo übernachten die Gäste?'), 'stay-mode', [['rooms', T('Wir bieten Zimmer an')], ['self', T('Jeder kümmert sich selbst darum')]], () => draft.overnight ? 'rooms' : 'self', setStayMode),
        help(draft.overnight ? tf('Anmeldung mit Zimmer; Nächte einzeln wählbar ({*}).', data.nights.map(fmtDate).join(', '))
          : T('Es braucht keine Zimmer. Gäste wählen nur die Tage, an denen sie da sind, und kümmern sich selbst um die Übernachtung.')),
        draft.overnight ? sw(T('Tagesgäste'), T('Anmeldung ohne Übernachtung, Tage einzeln wählbar.'), () => draft.dayGuests, v => { draft.dayGuests = v; }) : dayPlacesField()),
      draft.overnight ? radios(T('Wie viele Plätze gibt es?'), 'places-mode', [['rooms', T('Aus den Zimmern berechnen')], ['total', T('Gesamtzahl eintragen')]], placesMode, setPlacesMode) : null,
      draft.overnight && placesMode() === 'total' ? total() : null,
      draft.overnight ? slot : null,
      draft.overnight && placesMode() === 'total' ? help(T('Mit einer Gesamtzahl wählt bei der Anmeldung niemand eine Zimmerart, weil die Zimmer noch nicht feststehen müssen. Es gilt ein Preis für alle.')) : null,
      draft.overnight && placesMode() !== 'total' ? sw(T('Zimmerart bei der Anmeldung wählen'), onOff(draft.roomChoice !== false,
          T('Teilnehmende wählen eine Zimmerart. Ist eine Art voll, steht dort „ausgebucht“. Der Preis gilt je Zimmerart oder einer für alle.'),
          tf('Teilnehmende wählen nur „Übernachtung“{*}. Es gilt ein Preis für alle. Die Zimmer verteilst du im Zimmerplan, auf Wunsch automatisch. Die Zimmerarten legst du trotzdem an, denn daraus ergeben sich die Plätze.', draft.roommateWish === false ? '' : T(' und können einen Wunsch-Zimmerpartner angeben'))),
        () => draft.roomChoice !== false, v => { draft.roomChoice = v; }) : null,
      draft.overnight ? rare('askGender', draft.askGender !== false, askSwitch('askGender', T('Geschlecht abfragen'),
        T('Pflichtfeld bei Übernachtung. „Vorschlag machen“ im Zimmerplan legt nur Personen gleichen Geschlechts zusammen (außer Anmeldungen und Wunschpartner).'),
        T('Das Feld fehlt in der Anmeldung, neu wird nichts gespeichert. „Vorschlag machen“ achtet dann nicht aufs Geschlecht. Sinnvoll, wenn ihr nie Fremde zusammenlegt.'))) : null,
      draft.overnight && draft.askGender !== false ? rare('genderDiverse', draft.genderDiverse !== true, divSwitch()) : null,
      draft.overnight ? rare('askSmoker', draft.askSmoker !== false, askSwitch('askSmoker', T('Rauchen abfragen'),
        T('Freiwillige Angabe bei Übernachtung. „Vorschlag machen“ bringt Nichtraucher möglichst mit Nichtrauchern unter. Wofür? Es geht nicht um Raucherzimmer, sondern um den Schutz von Nichtrauchern, denn auch die Kleidung von Rauchern riecht im Zimmer.'),
        T('Das Feld fehlt in der Anmeldung, neu wird nichts gespeichert. Sinnvoll, wenn ihr nie Fremde zusammen in ein Zimmer legt.'))) : null,
      draft.overnight ? rare('roommateWish', draft.roommateWish !== false, wishSwitch()) : null),
    draft.overnight ? el('div', { class: 'card vw-sec' },
      el('h3', { text: T('Zimmerarten') }),
      help(types.length ? tf('{*} mit {*} (laut Belegung). {*}Belegung = so viele Personen kommen normal in ein Zimmer (zählt für die Anmeldung und „Automatisch zuordnen“). Betten = so viele gehen höchstens. Bis dahin kannst du im Zimmerplan von Hand mehr eintragen. Einzelne Zimmer mit anderer Bettenzahl: unter „Zimmer ändern“.{*}', roomsTxt(rooms), pluralT(beds, 'Platz', 'Plätzen'), roomPick() ? T('Die Anmeldeseite bietet nur Zimmerarten mit freien Plätzen an. ') : '', HPVP) : tf('Lege fest, welche Zimmer es gibt, z. B. Einzel-, Doppel- und Mehrbettzimmer.{*}', HPVP)),
      el('div', { class: 'types' }, types.map(typeCard), editType === 'neu' ? typeForm(null) : null),
      editType === 'neu' ? null : el('div', null, el('button', { class: 'btn btn-soft', type: 'button', onclick: () => { editType = 'neu'; render(); focusFirst('.type-f input'); } }, T('+ Zimmerart hinzufügen')))) : null); /* i18n-ok: Datenwert */
}
const HPVP = T(' Halb- oder Vollpension zur Wahl (HP/VP)? Dafür je Verpflegung eine eigene Zimmerart mit eigenem Preis anlegen, z. B. „Haus 1 · DZ · HP“ und „Haus 1 · DZ · VP“, und die Zimmer auf beide aufteilen.');
const focusFirst = sel => setTimeout(() => { const i = document.querySelector(sel); if (i) i.focus(); }, 0);
/** „Divers“ anbieten: nur ein Admin schaltet um (Orga-Links sehen den Stand). */
function divSwitch() {
  const sw0 = sw(T('Geschlecht „divers“ anbieten'), onOff(draft.genderDiverse === true,
    T('Bei Übernachtung gibt es weiblich, männlich und divers. Die Automatik bringt Personen mit „divers“ zusammen unter.'),
    tf('Bei Übernachtung gibt es weiblich und männlich.{*}', isAdmin ? '' : T(' Umschalten kann nur ein Admin.'))),
    () => draft.genderDiverse === true, v => { draft.genderDiverse = v; });
  if (!isAdmin) sw0.querySelector('input').disabled = true;
  return sw0;
}
/** Geschlecht / Rauchen abfragen (Datensparsamkeit): nur ein Admin schaltet um. Schon gespeicherte Angaben bleiben sichtbar. */
function askSwitch(key, label, on, off) {
  const sw0 = sw(label, onOff(draft[key] !== false, on, tf('{*} Schon gespeicherte Angaben bleiben.{*}', off, isAdmin ? '' : T(' Umschalten kann nur ein Admin.'))),
    () => draft[key] !== false, v => { draft[key] = v; });
  if (!isAdmin) sw0.querySelector('input').disabled = true;
  return sw0;
}
/** „Zimmerwünsche“ abfragen: nur ein Admin schaltet um. */
function wishSwitch() {
  const sw0 = sw(T('Zimmerwünsche abfragen'), onOff(draft.roommateWish !== false,
    T('Freitext für Wunsch-Zimmerpartner und bei Anmeldungen mit mehreren Personen die Frage, wer mit wem in ein Zimmer möchte (beides optional). „Vorschlag machen“ im Zimmerplan berücksichtigt das.'),
    tf('Beides fehlt in der Anmeldung. Schon angegebene Wünsche bleiben sichtbar.{*}', isAdmin ? '' : T(' Umschalten kann nur ein Admin.'))),
    () => draft.roommateWish !== false, v => { draft.roommateWish = v; });
  if (!isAdmin) sw0.querySelector('input').disabled = true;
  return sw0;
}
/** Aufgeklappte Zimmerlisten bleiben beim Neuzeichnen offen. */
const openRoomLists = new Set();
function typeCard(t) {
  const occ = t.rooms.reduce((a, r) => a + r.occupied, 0);
  const nr = nightRule(), price = singlePrice() || !payOn() ? '' : tf('{*} / Nacht{*} pro Person (Preise unter „{*}“)', euroTxt(t.priceNight), nr === 'required' ? T(' inkl. Verpflegung') : nr === 'optional' ? tf(' · mit Verpflegung {*}', euroTxt(t.priceNightMeals)) : '', mealPriceName());
  return el('div', { class: 'type' },
    el('div', { class: 'type-h' },
      el('div', { class: 'grow' }, el('b', { translate: 'no', text: t.name }), el('small', { text: tf('{*} · Belegung {*} · {*}{*}', roomsTxt(t.count), t.beds + (t.maxBeds > t.beds ? tf(' (bis {*} Betten)', t.maxBeds) : ''), places(t.capacity ?? t.beds * t.count), occ ? tf(' · {*} belegt', occ) : '') }), price ? el('small', { text: price }) : null),
      t.rooms.length ? el('button', { class: 'btn btn-ghost btn-sm', type: 'button', 'aria-expanded': String(openRoomLists.has(t.id)), 'aria-label': tf('Zimmer ändern: {*}', t.name), onclick: () => { openRoomLists.has(t.id) ? openRoomLists.delete(t.id) : openRoomLists.add(t.id); render(); } }, T('Zimmer ändern')) : null,
      editType === t.id ? null : el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => { editType = t.id; render(); focusFirst('.type-f input'); } }, T('Bearbeiten'))),
    editType === t.id ? typeForm(t) : null,
    t.rooms.length && openRoomLists.has(t.id) ? el('div', { class: 'rooms' },
      el('p', { class: 'help', style: 'margin:10px 14px 8px', text: tf('Ändere Namen oder Betten und verlasse das Feld (oder Enter). Die App speichert sofort. Betten: wie viele in diesem Zimmer höchstens möglich sind (Zimmerart: {*}); die Belegung bleibt {*}. Daneben: belegt/Belegung.', t.maxBeds, t.beds) }),
      el('div', { class: 'room-list' }, t.rooms.map(r => {
        const i = el('input', { type: 'text', value: r.label, maxlength: 30, 'aria-label': tf('Name von Zimmer {*}', r.label) });
        const save = async () => { const v = i.value.trim(); if (!v || v === r.label) { i.value = r.label; return; }
          try { const d = await api('orga/anmeldung/zimmer/' + r.id, { label: v }); data.lodgingTypes = d.lodgingTypes; r.label = v; toast(T('Zimmer umbenannt.')); }
          catch (e) { toast(e.message, 5000); i.value = r.label; } };
        i.addEventListener('change', save); i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); i.blur(); } });
        // Startwert ist die echte Bettenzahl (sonst springt der Pfeil im leeren Feld auf 1); gespeichert wird erst beim Verlassen
        const bi = el('input', { type: 'number', min: 1, max: 30, inputmode: 'numeric', value: r.maxBeds ?? t.maxBeds, class: 'beds-in', 'aria-label': tf('Betten in {*}', r.label), title: T('Betten in diesem Zimmer') });
        bi.addEventListener('change', async () => {
          const n = Number(bi.value);
          if (!Number.isInteger(n) || n < 1 || n > 30) { toast(T('Betten: 1 bis 30.')); bi.value = r.maxBeds ?? t.maxBeds; return; }
          if (n === (r.maxBeds ?? t.maxBeds)) return;
          try { const d = await api('orga/anmeldung/zimmer/' + r.id, { beds: n === t.maxBeds ? null : n }); data.lodgingTypes = d.lodgingTypes; data.warnings = d.warnings; if (d.over) toast(d.over, 8000); else toast(tf('Betten in {*}: {*}.', r.label, n)); render(); }
          catch (e) { toast(e.message, 6000); bi.value = r.maxBeds ?? t.maxBeds; } });
        bi.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); bi.blur(); } });
        return el('div', { class: 'room' }, i, bi, el('span', { class: 'occ', text: r.occupied + '/' + (r.beds ?? t.beds) }));
      }))) : null);
}
function typeForm(t) {
  const v = t ? { ...t } : { name: '', short: '', beds: 2, maxBeds: 2, count: 1 };
  const err = el('div', { class: 'err', role: 'alert' });
  const name = el('input', { type: 'text', maxlength: 40, value: v.name, placeholder: T('z. B. Doppelzimmer') });
  const short = el('input', { type: 'text', maxlength: 8, value: v.short, placeholder: T('z. B. DZ') });
  const beds = el('input', { type: 'number', min: 1, max: 30, inputmode: 'numeric', value: v.beds });
  const maxBeds = el('input', { type: 'number', min: 1, max: 30, inputmode: 'numeric', value: v.maxBeds ?? v.beds });
  const count = el('input', { type: 'number', min: 0, max: 500, inputmode: 'numeric', value: v.count });
  const go = el('button', { class: 'btn btn-primary', type: 'submit' }, t ? T('Speichern') : T('Anlegen'));
  const f = el('form', { class: 'type-f', novalidate: true, onsubmit: async e => {
    e.preventDefault(); err.textContent = '';
    if (Number(maxBeds.value) < Number(beds.value)) { err.textContent = T('Betten im Zimmer: mindestens so viele wie die Belegung.'); return; }
    go.disabled = true;
    try {
      const d = await api('orga/anmeldung/zimmerarten', { id: t ? t.id : undefined, name: name.value, short: short.value, beds: Number(beds.value), maxBeds: Number(maxBeds.value), count: Number(count.value) });
      data.lodgingTypes = d.lodgingTypes; data.warnings = d.warnings; editType = null; render(); toast(d.over || (t ? T('Zimmerart gespeichert.') : T('Zimmerart angelegt.')), d.over ? 8000 : 3500);
    } catch (x) { err.textContent = x.message; go.disabled = false; }
  } },
    err,
    el('div', { class: 'cols' }, field(T('Name'), name), field(T('Kürzel für Zimmernamen'), short, T('Neue Zimmer heißen z. B. „DZ 1“, „DZ 2“ …'))),
    el('div', { class: 'cols' }, field(T('Belegung (Personen pro Zimmer)'), beds, T('So viele plant die Anmeldung und die automatische Zuordnung je Zimmer ein.')),
      field(T('Betten im Zimmer'), maxBeds, T('Höchstens so viele kannst du im Zimmerplan von Hand eintragen, z. B. 5-Bett-Zimmer mit Belegung 2.'))),
    el('div', { class: 'cols' }, field(T('Anzahl Zimmer'), count, t ? T('Weniger: freie Zimmer fallen von hinten weg.') : null), el('p', { class: 'help', text: tf('Preise pro Nacht stehen unter „{*}“.', mealPriceName()) })),
    el('div', { class: 'row' },
      t ? el('button', { class: 'btn btn-ghost', type: 'button', style: 'margin-right:auto;color:var(--danger)', onclick: async () => {
        if (!confirm(t.count === 1 ? tf('Zimmerart „{*}“ mit ihrem Zimmer löschen?', t.name) : tf('Zimmerart „{*}“ mit allen {*} Zimmern löschen?', t.name, t.count))) return;
        try { const d = await api('orga/anmeldung/zimmerarten/' + t.id + '/delete', {}); data.lodgingTypes = d.lodgingTypes; data.warnings = d.warnings; editType = null; render(); toast(d.over || T('Zimmerart gelöscht.'), d.over ? 8000 : 3500); }
        catch (x) { err.textContent = x.message; } } }, T('Löschen')) : null,
      el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { editType = null; render(); } }, T('Abbrechen')), go));
  return f;
}

/* Verpflegung & Preise */
function secMeals() {
  const m = draft.meals, first = mealsOn(); // Modul „Essen“ aus und nichts angeboten: Es geht nur um Preise, der Schalter steht darunter
  const offer = el('div', { class: 'card vw-sec' },
      sw(T('Verpflegung anbieten'), T('Essen über die Anmeldung buchen. Aus: Es gibt kein Essen über die Con.'), () => m.offered, v => { m.offered = v; }),
      m.offered ? el('div', { class: 'sub' },
        draft.overnight ? el('div', { class: 'f' }, el('span', { class: 'lbl', text: T('Bei Übernachtung') }),
          seg('mo', [['included', T('Immer dabei')], ['optional', T('Wählbar')], ['none', T('Keine')]], () => m.overnight, v => { m.overnight = v; }),
          !payOn() ? null : help(m.overnight === 'included' ? T('Der Übernachtungspreis enthält die Verpflegung. Unter „Preise“ steht ein Preis pro Nacht.') : m.overnight === 'none' ? T('Übernachtungsgäste essen nicht über die Anmeldung. Ein Preis pro Nacht ohne Verpflegung.') : T('Übernachtungsgäste wählen mit oder ohne Verpflegung. Unter „Preise“ stehen zwei Preise.'))) : null,
        draft.dayGuests ? el('div', { class: 'f' }, el('span', { class: 'lbl', text: draft.overnight ? T('Für Tagesgäste') : T('Für Teilnehmende') }),
          seg('md', [['required', T('Immer dabei')], ['optional', T('Wählbar')], ['none', T('Keine')]], () => m.dayGuests, v => { m.dayGuests = v; }),
          !payOn() ? null : help(m.dayGuests === 'required' ? (draft.overnight ? T('Der Tagesgast-Preis enthält die Verpflegung. Ein Preis pro Tag.') : T('Der Teilnahmepreis enthält die Verpflegung: ein Preis pro Tag.'))
            : m.dayGuests === 'optional' ? (draft.overnight ? T('Tagesgäste wählen mit oder ohne Verpflegung. Zwei Preise.') : T('Teilnehmende wählen mit oder ohne Verpflegung: zwei Preise.'))
            : (draft.overnight ? T('Tagesgäste essen nicht über die Anmeldung.') : T('Teilnehmende essen nicht über die Anmeldung.')))) : null,
        el('div', { class: 'f' }, el('span', { class: 'lbl', text: T('Ernährung zur Auswahl') }),
          el('div', { class: 'checks' },
            el('label', null, el('input', { type: 'checkbox', checked: m.veg, onchange: e => { m.veg = e.target.checked; changed(); } }), T('vegetarisch')),
            el('label', null, el('input', { type: 'checkbox', checked: m.vegan, onchange: e => { m.vegan = e.target.checked; changed(); } }), T('vegan'))),
          help(T('Allergien und Unverträglichkeiten können immer als Freitext angegeben werden. Das Formular bittet darum, schwere Allergien zusätzlich direkt mit euch abzusprechen.'))),
        field(T('Hinweis der Küche'), text(() => m.kitchenNote, v => { m.kitchenNote = v; }, { multi: true, lines: 4, max: 600, ph: T('z. B. Wir kochen vegetarisch und vegan. Glutenfrei geht nach Absprache. Spuren von Nüssen können wir nicht ausschließen.') }),
          T('Was die Küche leisten kann und was nicht. Steht auf der Anmeldeseite unter „Essen“ über dem Feld für Allergien und Unverträglichkeiten. Leer: kein Hinweis.'), T('optional'))) : null);
  return el('div', { class: 'vw-sec' },
    first ? offer : null,
    mods().essen ? PIN.signupQuestionCard(m) : null,
    !payOn() ? el('div', { class: 'card vw-sec' }, el('h3', { text: T('Preise') }),
      help(T('Die Teilnahme ist kostenlos, weil das Modul „Preise & Zahlung“ aus ist. Wer Preise, Tarife und Zahlungsinfo braucht, schaltet es unter „Module“ ein.')),
      isAdmin ? el('div', { class: 'actions' }, el('a', { class: 'btn btn-soft btn-sm', href: '#module' }, T('Module …'))) : null) :
    el('div', { class: 'card vw-sec' },
      el('h3', { text: T('Preise') }),
      !first ? null : help(m.offered ? T('Die Felder richten sich nach der Verpflegung oben: „immer dabei“ = ein Preis inkl. Verpflegung, „wählbar“ = ein Preis ohne und einer mit Verpflegung.') : draft.overnight ? T('Ohne Verpflegung: nur die Preise für Übernachtung und Tagesgäste.') : T('Ohne Verpflegung: nur der Preis für die Teilnahme.')),
      // Übernachtung: Preis je Zimmerart oder ein Preis für alle (ohne Zimmerwahl immer ein Preis)
      draft.overnight ? el('div', { class: 'f' }, el('span', { class: 'lbl', text: T('Übernachtung (pro Person und Nacht)') }),
        roomPick() ? seg('pbt', [['type', T('Preis je Zimmerart')], ['single', T('Ein Preis für alle')]], () => draft.priceByType === false ? 'single' : 'type', v => { draft.priceByType = v === 'type'; }) : null,
        help(!roomPick() ? T('Ohne Zimmerwahl bei der Anmeldung gilt ein Preis für alle.')
          : draft.priceByType === false ? T('Alle zahlen denselben Preis, egal welche Zimmerart sie wählen.') : T('Jede Zimmerart hat ihren eigenen Preis.')),
        singlePrice() ? el('div', { class: 'cols' }, pricePair(T('Übernachtung'), nightRule(), () => draft.prices.night, c => { draft.prices.night = c; }, () => draft.prices.nightMeals, c => { draft.prices.nightMeals = c; }))
          : data.lodgingTypes.length ? (pairs => nightRule() === 'optional' ? pairs.map(x => el('div', { class: 'cols' }, x)) : el('div', { class: 'cols c3' }, pairs.map(x => x[0])))(data.lodgingTypes.map(t =>
            pricePair(t.name, nightRule(), () => typePrice(t).priceNight, c => setTypePrice(t, 'priceNight', c), () => typePrice(t).priceNightMeals, c => setTypePrice(t, 'priceNightMeals', c), true)))
          : el('div', null, help(T('Noch keine Zimmerarten. Lege sie erst unter „Übernachtung & Zimmer“ an und trage dann hier die Preise ein.')), toRooms())) : null,
      draft.dayGuests ? el('div', { class: 'f' }, el('span', { class: 'lbl', text: draft.overnight ? T('Tagesgäste (pro Person und Tag)') : T('Teilnahme pro Person und Tag') }),
        el('div', { class: 'cols' }, pricePair(dayName(), dayRule(), () => draft.prices.dayGuest, c => { draft.prices.dayGuest = c; }, () => draft.prices.dayGuestMeals, c => { draft.prices.dayGuestMeals = c; }))) : null,
      landOf(window.CV_LAND).tax.addOn ? el('div', { class: 'cols' }, field(T('Sales Tax in %'), el('input', { type: 'text', inputmode: 'decimal', maxlength: 8, id: 'sales-tax', 'data-rule': 'salesTax', value: draft.salesTax ? String(draft.salesTax) : '', placeholder: '0',
        oninput: e => { draft.salesTax = e.target.value.trim(); syncSave(); const x = $('examples'); if (x) x.replaceWith(examples()); } }), T('Kommt auf alle Preise oben drauf und steht vor dem Anmelden als eigene Zeile in der Übersicht. Leer lassen, wenn keine anfällt oder sie im Preis steckt. Ob und wie viel, hängt vom Ort der Con ab: bitte steuerlich klären.'))) : null,
      examples(), taxHintBox()),
    payOn() ? tariffCard() : null,
    first ? null : offer,
    draft.meals.offered ? el('div', { class: 'card vw-sec' },
      el('h3', { text: T('Auf der Pinnwand') }),
      help(T('Welche Mahlzeiten es an welchem Tag gibt, legst du im Essensplan fest (Essen › Essensplan). Die Küchenübersicht zählt daraus, wer wann mitisst. Wer die Anmeldung mit der Pinnwand verknüpft, sieht dort sein Essen aus der Anmeldung und muss nichts mehr eintragen.')),
      el('div', { class: 'actions' }, el('a', { class: 'btn btn-soft btn-sm', href: '#essensplan' }, T('Essensplan …')), el('a', { class: 'btn btn-soft btn-sm', href: '#kueche' }, T('Küche …')))) : null);
}
/** Unter „Preise“: Hier stehen Gesamtpreise; ob und wo sie nach Leistungen und Steuersätzen getrennt werden, hängt von Steuer und Rechtsform ab. */
function taxHintBox() {
  const x = data.tax, tax = landOf(window.CV_LAND).tax;
  if (!x || tax.addOn || x.form === 'privat' && x.mode === 'none') return null; // Sales Tax hat hier ihr eigenes Feld
  const name = T(tax.name), on = mods().rechnung, link = (t, cls = 'btn btn-soft btn-sm') => el('a', on ? { class: cls, href: '#rechnung', onclick: () => openRequest('inv-cfg') } : { class: cls, href: '#module' }, on ? t : T('Modul „Rechnungen“ einschalten'));
  const box = (cls, title, text, t) => el('div', { class: cls, id: 'preis-steuer', role: 'note' }, el('p', { style: 'margin:0' }, el('b', { text: title }), ' ', text), el('div', { class: 'actions', style: 'margin-top:8px' }, link(t)));
  if (x.mode === 'margin') return box('note', T('Hier stehen Gesamtpreise.'), T('Bei dieser Con wird nur die Marge versteuert. Kosten und eigene Leistungen trägst du unter „Rechnungen“ ein.'), T('Marge und Leistungen ansehen'));
  if (x.mode === 'rate') return x.split
    ? box('note', T('Hier stehen Gesamtpreise.'), T('Unter „Rechnungen“ sind sie nach Leistungen und Steuersätzen aufgeteilt. Änderst du hier einen Preis, prüfe danach die Aufteilung.'), T('Aufteilung prüfen'))
    : box('note', T('Hier stehen Gesamtpreise.'), T('Gelten für Übernachtung, Essen oder Getränke verschiedene Steuersätze, teilst du die Preise unter „Rechnungen“ nach Leistungen auf. Welche Sätze gelten, klär bitte steuerlich.'), T('Preise nach Leistungen aufteilen'));
  if (x.status === 'regel') return box('warn', tf('Für diese Con ist noch keine {*} eingestellt.', name), T('Unter „Land & Recht“ steht, dass du sie ausweist. Stell sie unter „Rechnungen“ ein. Dort lassen sich die Preise auch nach Leistungen mit verschiedenen Steuersätzen aufteilen.'), T('Steuer einstellen'));
  if (x.status === 'klein' || x.status === 'frei') return el('p', { class: 'help', id: 'preis-steuer', text: tf('Laut „Land & Recht“ weist du keine {*} aus. Die Preise müssen deshalb nicht nach Leistungen getrennt werden.', name) });
  return el('p', { class: 'help', id: 'preis-steuer' }, tf('Hier stehen Gesamtpreise. Weist du {*} aus und gelten verschiedene Steuersätze, trennst du die Preise unter „Rechnungen“ nach Leistungen.', name) + ' ', link(T('Zu den Rechnungen'), ''));
}
/** Tarife/Ermäßigungen: frei benannt, beliebig viele (bis 20); jede Person wählt bei der Anmeldung höchstens einen. */
// Ungültige Betragsfelder der Tarife vergessen, wenn sie beim Neuzeichnen verschwinden (Entfernen, Art gewechselt) – sonst bliebe „Speichern“ gesperrt
const dropTariffBad = () => { for (const k of [...bad.keys()]) if (String(k).startsWith(T('Betrag für '))) bad.delete(k); };
const tariffEffect = t => t.kind === 'percent' ? '−' + (t.amount || 0) + ' %' : '−' + euroTxt(t.amount || 0) + (t.per === 'once' ? ' einmal' : T(' pro Nacht/Tag'));
function tariffCard() {
  const ts = draft.tariffs = draft.tariffs || [];
  const row = (t, i) => el('div', { class: 'tariff' },
    el('div', { class: 'cols' },
      field(T('Name'), text(() => t.label, v => { t.label = v; }, { max: 40, rule: 'tariff:' + i + ':label', ph: i === 0 ? T('z. B. Vereinsmitglied') : T('z. B. Kind 6–13 Jahre') })),
      el('div', { class: 'f' }, el('span', { class: 'lbl', text: T('Ermäßigung') }),
        el('div', { class: 'tariff-amt' },
          t.kind === 'percent'
            ? el('input', { type: 'number', min: 1, max: 100, step: 1, value: t.amount || '', placeholder: '50', 'data-rule': 'tariff:' + i + ':amount', 'aria-label': tf('Prozent für {*}', t.label || tf('Tarif {*}', (i + 1))),
                oninput: e => { t.amount = Number(e.target.value) || 0; changed(false); } })
            : money(() => t.amount, c => { t.amount = c; }, tf('Betrag für {*}', t.label ? tf('{*} (Tarif {*})', t.label, i + 1) : tf('Tarif {*}', (i + 1))), { rule: 'tariff:' + i + ':amount' }),
          el('select', { 'aria-label': tf('Art der Ermäßigung für {*}', t.label || tf('Tarif {*}', (i + 1))), onchange: e => { const [k, per] = e.target.value.split(':'); if (k !== t.kind) t.amount = 0; t.kind = k; t.per = per; dropTariffBad(); changed(); } },
            [['percent:unit', T('% vom Preis')], ['fixed:unit', T('€ pro Nacht/Tag').replaceAll('€', window.CV.currencySymbol)], ['fixed:once', T('€ einmal').replaceAll('€', window.CV.currencySymbol)]].map(([v, txt]) => el('option', { value: v, text: txt, selected: v === t.kind + ':' + (t.kind === 'percent' ? 'unit' : t.per) ? true : null })))))),
    el('div', { class: 'cols' },
      field(T('Hinweis'), text(() => t.hint, v => { t.hint = v; }, { max: 120, ph: T('z. B. Mitgliedsausweis bitte beim Check-in zeigen') }), null, 'optional'),
      el('div', { class: 'f', style: 'align-self:end' }, el('button', { class: 'btn btn-ghost btn-sm danger-link', type: 'button', text: T('Tarif entfernen'), onclick: () => {
        if (t.id && !confirm(tf('Tarif „{*}“ entfernen?\n\nWer ihn schon gewählt hat, behält den bisherigen Betrag; beim nächsten Ändern der Anmeldung gilt der Normalpreis.', t.label || ''))) return;
        ts.splice(i, 1); dropTariffBad(); changed(); } }))));
  return el('div', { class: 'card vw-sec' },
    el('h3', { text: T('Tarife und Ermäßigungen') }),
    help(T('Wer keine braucht, lässt das leer. Sonst wählt jede Person bei der Anmeldung „Normalpreis“ oder einen eurer Tarife. Name und Höhe legt ihr selbst fest. Beispiele: „Vereinsmitglied“ mit 5 € weniger pro Nacht, „Kind 6–13 Jahre“ mit 50 % vom Preis, „Schüler/Studierende“ mit 10 € einmal. Die Ermäßigung zieht vom Preis der Person ab, nie unter 0 €. Wer einen Tarif zu Unrecht wählt: in der Liste der Anmeldungen bei der Person ändern.').replaceAll('€', window.CV.currencySymbol)),
    ts.map(row),
    ts.length < 20 ? el('div', null, el('button', { class: 'btn btn-soft', type: 'button', onclick: () => { ts.push({ label: '', kind: 'fixed', per: 'unit', amount: 0, hint: '' }); changed(); focusFirst('.tariff:last-of-type input'); } }, T('+ Tarif hinzufügen'))) : null);
}
const refreshExamples = () => { const o = $('examples'); if (o) o.replaceWith(examples()); };
/** Verpflegung je Aufenthalt wie auf dem Server: keine, immer dabei (required) oder wählbar (optional). */
const nightRule = () => !draft.meals.offered || draft.meals.overnight === 'none' ? 'none' : draft.meals.overnight === 'included' ? 'required' : 'optional';
const dayRule = () => !draft.meals.offered ? 'none' : draft.meals.dayGuests;
/** Preisfelder passend zur Verpflegung: ein Feld (ohne bzw. inkl. Verpflegung) oder zwei (ohne und mit). */
function pricePair(name, rule, get, set, getMeals, setMeals, userName) {
  // Name einer Zimmerart ist Eingabe der Orga: als eigenes Stück, damit die Übersetzung ihn nicht anfasst
  const lbl = suffix => userName ? el('span', null, el('span', { translate: 'no', text: name }), suffix) : name + suffix;
  if (rule === 'optional') return [field(lbl(T(' ohne Verpflegung')), money(get, set, tf('{*} ohne Verpflegung', name))), field(lbl(T(' mit Verpflegung')), money(getMeals, setMeals, tf('{*} mit Verpflegung', name)))];
  const sfx = rule === 'required' ? T(' inkl. Verpflegung') : '';
  return [field(sfx ? lbl(sfx) : userName ? lbl('') : name, money(get, set, name + sfx)), el('div', null)];
}
/** Wie der Tagespreis heißt: ohne eigene Übernachtung gibt es keine „Tagesgäste“. */
const dayName = () => draft.overnight ? T('Tagesgast') : T('Teilnahme');
/** Beispielrechnung, damit die Orga sieht, was herauskommt. */
function examples() {
  const n = data.nights.length, d = data.days.length, rows = [], nn = ', ' + n + (n === 1 ? T(' Nacht') : T(' Nächte'));
  const add = (name, rule, unit, unitMeals, qty, suffix, userName) => {
    const lab = rest => userName ? [el('span', { translate: 'no', text: name }), rest] : name + rest; // Name der Zimmerart bleibt, wie er ist
    if (rule === 'optional') { rows.push([lab(tf(' ohne Verpflegung{*}', suffix)), qty * unit]); rows.push([lab(tf(' mit Verpflegung{*}', suffix)), qty * unitMeals]); }
    else rows.push([lab((rule === 'required' ? T(' inkl. Verpflegung') : '') + suffix), qty * unit]);
  };
  if (draft.overnight && singlePrice()) add(T('Übernachtung'), nightRule(), draft.prices.night, draft.prices.nightMeals, n, nn);
  else if (draft.overnight) for (const t of data.lodgingTypes) { const tp = typePrice(t); add(t.name, nightRule(), tp.priceNight, tp.priceNightMeals, n, nn, true); }
  if (draft.dayGuests) {
    add(dayName(), dayRule(), draft.prices.dayGuest, draft.prices.dayGuestMeals, 1, T(', 1 Tag'));
    if (d > 1) add(dayName(), dayRule(), draft.prices.dayGuest, draft.prices.dayGuestMeals, d, tf(', alle {*} Tage', d));
  }
  if (!rows.length) return el('div', { id: 'examples' });
  const tax = landOf(window.CV_LAND).tax.addOn ? taxRateIn(draft.salesTax) || 0 : 0;
  return el('div', { class: 'f', id: 'examples' }, el('span', { class: 'lbl', text: tax ? T('Beispiele pro Person, mit Sales Tax') : T('Beispiele pro Person') }),
    el('div', { class: 'stat' }, rows.map(([t, c]) => [t, c + taxOn(c, tax)]).map(([t, c]) => Array.isArray(t) ? el('span', null, t[0], t[1] + ': ' + euroTxt(c)) : el('span', { text: t + ': ' + euroTxt(c) }))));
}

/* ---------- Teilnehmende (9c) ---------- */
let list = null, listLoading = null, listErr = '', boardPeople = [], regFilter = '', regQuery = '';
// Auswahl für Zusage/Warteliste und der Text dazu (vorausgefüllt, als Textbaustein speicherbar)
const selRegs = new Set();
let moreFilters = false, kpiOpen = false; // „Mehr Filter“ und „Alle Zahlen“ aufgeklappt
const decideDraft = {
  zusage: { subject: T('Zusage: {Con}'), tpl: '', body: T('Hallo {Vorname},\n\ngute Nachricht: Du bist bei {Con} ({Con-Datum}) dabei!\n\n{Zahlung}\n\nViele Grüße\nDie Orga') },
  warteliste: { subject: T('Deine Anmeldung zu {Con}: Warteliste'), tpl: '', body: T('Hallo {Vorname},\n\nvielen Dank für deine Anmeldung zu {Con}. Leider sind alle Plätze vergeben. Das tut uns sehr leid.\n\nWir haben dich auf die Warteliste gesetzt (Anmeldung {Nummer}). Wird ein Platz frei, melden wir uns sofort bei dir.\n\nViele Grüße\nDie Orga') },
};
const openRegs = new Set();
// Solange ein Finger oder die Maustaste gedrückt ist, wird die Liste nicht neu gezeichnet: Sonst verschwindet der Knopf unter dem Finger und der Klick verpufft
// (Betrag eintippen, dann gleich auf „Bezahlt“: Das Verlassen des Feldes speichert und lädt die Liste neu).
let pressed = false, afterPress = [];
addEventListener('pointerdown', () => { pressed = true; }, true);
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => setTimeout(() => { pressed = false; for (const f of afterPress.splice(0)) f(); }, 0), true);
const calm = f => (pressed ? afterPress.push(f) : f());
/** „Bezahlt“ wird gerade gespeichert: id → gewünschter Stand. Die Liste zeigt ihn, bis der Server geantwortet hat. */
const paying = new Map();
async function setPaid(r, on) {
  paying.set(r.id, on); render();
  const ok = await act('orga/anmeldung/reg/' + r.id, { paid: on, moneySeen: r.moneySeen }, on ? saved => tf('Als bezahlt markiert: {*}, eingegangen am {*}.', euroTxt(saved.paidAmount), dayTxt(conToday())) : T('Nicht mehr bezahlt.'));
  paying.delete(r.id); if (ok) render(); else await loadList(true).catch(() => {}); // abgelehnt: den Stand des Servers zeigen
}
let listNext = null;
function loadList(force) {
  // Läuft schon ein Laden und etwas hat sich inzwischen geändert (zweiter Tipp auf „Bezahlt“): danach noch einmal laden – sonst zeigt die Liste den alten Stand
  if (listLoading) return force ? (listNext ||= listLoading.catch(() => {}).then(() => { listNext = null; return loadList(true); })) : listLoading;
  if (list && !force) return Promise.resolve(list);
  listErr = ''; previewCache = { sig: '', warnings: null }; // Platzhinweise neu berechnen
  const from = current()?.id;
  // Pinnwand-Personen für „verknüpfen“ gleich mitladen (Fehler dort sind nicht schlimm)
  listLoading = Promise.all([api('orga/anmeldung/liste'), api('orga/people').catch(() => ({ people: [] }))])
    .then(async ([d, pp]) => {
      // Bis zum Loslassen gehört der angeklickte Schalter noch zur alten Liste.
      if (pressed) await new Promise(resolve => calm(resolve));
      list = d; ownState.clear(); boardPeople = pp.people || []; return d;
    })
    .catch(e => { listErr = e.message; throw e; }).finally(() => { listLoading = null; calm(() => { if (current()?.id === from) render(); else renderQuiet(); }); });
  return listLoading;
}
/** „Neu laden“: Auch wenn sich nichts geändert hat, kommt eine Rückmeldung. */
const reloadList = () => loadList(true).then(() => toast(T('Liste neu geladen.'))).catch(e => toast(e.message, 6000));
const ST = { pending: [T('Zu entscheiden'), 'draft'], confirmed: [T('Platz zugesagt'), 'active'], waitlist: [T('Warteliste'), 'draft'], ghost: [T('Geghostet'), 'ghost'], cancelled: [T('Storniert'), 'cancelled'] };
const DIET = { normal: '', veg: 'vegetarisch', vegan: 'vegan' }; // i18n-ok: Werte, Anzeige über T(DIET[…])
const plus1 = d => new Date(Date.parse(d + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
const whenTxt = ms => new Date(ms).toLocaleString((window.CV?.locale || 'de-DE'), { timeZone: list.timeZone, weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
const fullName = p => p.firstName + ' ' + p.lastName + (p.nickname ? ' (' + p.nickname + ')' : '');
function nightsTxt(days) {
  if (!days || !days.length) return T('keine Nächte');
  const n = days.length, run = days.every((d, i) => !i || plus1(days[i - 1]) === d);
  return run ? fmtDate(days[0]) + ' – ' + fmtDate(plus1(days[n - 1])) + ' (' + pluralT(n, 'Nacht', 'Nächte') + ')' : tf('{*} (Anreise)', days.map(fmtDate).join(', '));
}
// Ladefehler: Meldung mit „Neu laden“ statt Dauerschleife
const loading = () => listErr
  ? el('div', { class: 'warn', role: 'alert' }, el('p', { style: 'margin:0 0 8px', text: listErr }), el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: () => loadList(true).catch(() => {}) }, T('Neu laden')))
  : (loadList().catch(() => {}), el('p', { class: 'help', text: T('Lädt …') }));
let lastAct = Promise.resolve(); // nacheinander speichern: Die zweite Änderung soll die erste schon vorfinden
/** Eigene Änderung des Betrags je Anmeldung bis zur nächsten Liste. So klappt „Bezahlt“ direkt nach der Eingabe. */
const ownState = new Map();
async function act(path, body, ok) {
  try {
    const key = state => path + ':' + state;
    const call = lastAct.then(() => {
      let seen = body?.moneySeen;
      while (seen && ownState.has(key(seen))) seen = ownState.get(key(seen));
      if (seen) body = { ...body, moneySeen: seen };
      return api(path, body);
    }); lastAct = call.catch(() => {});
    const r = await call;
    if (r.moneySeen && body.moneySeen && r.moneySeen !== body.moneySeen) { ownState.delete(key(r.moneySeen)); ownState.set(key(body.moneySeen), r.moneySeen); }
    const msg = [ok ? (typeof ok === 'function' ? ok(r) : ok) : '', ...(r.warnings || []).map(T)].filter(Boolean).join(' ');
    if (msg) toast(msg, r.warnings && r.warnings.length ? 8000 : 3500);
    await loadList(true);
    return r;
  } catch (e) {
    if (e.data?.confirm) return confirm(e.message) ? act(path, { ...body, [e.data.confirm]: true }, ok) : null; // der Server fragt nach
    toast(e.message, e.data?.stale || e.data?.reload ? 9000 : 6000); if (e.data?.stale) await loadList(true).catch(() => {}); return null;
  }
}
/**
 * Geld buchen: je Anmeldung nur ein Vorgang gleichzeitig, und kurz danach zählt kein weiterer Klick (Doppelklick auf den gerade neu gezeichneten Knopf).
 * moneySeen: Stand, den die Liste zeigt. Hat inzwischen jemand anderes gebucht, lehnt der Server ab und die Liste lädt neu.
 */
const booking = new Set();
async function bookMoney(r, body, ok, button) {
  if (booking.has(r.id)) return null;
  booking.add(r.id); if (button) button.disabled = true;
  try { return await act('orga/anmeldung/reg/' + r.id, { ...body, moneySeen: r.moneySeen }, ok); }
  finally { if (button) button.disabled = false; setTimeout(() => booking.delete(r.id), 700); }
}

/** Anmeldungen über 0, für deren Teilnahmeart inzwischen ein Preis eingetragen ist: nachrechnen oder bewusst bei 0 lassen (nur Admins). */
function unpricedBox() {
  const u = list.unpriced || []; if (!u.length || !payOn() || !isAdmin) return null;
  const rows = u.map(x => ({ ...x, r: list.registrations.find(r => r.id === x.id) })).filter(x => x.r), sum = rows.reduce((a, x) => a + x.now, 0), n = rows.length;
  const go = async (keep, question) => { if (confirm(question)) await act('orga/anmeldung/nachrechnen', { ids: rows.map(x => x.id), ...(keep ? { keep: true } : {}) }, keep ? T('Der Betrag bleibt bei 0.') : T('Beträge nachgerechnet.')); };
  return el('div', { class: 'warn', role: 'note', id: 'unpriced' },
    el('b', { text: n === 1 ? tf('Eine Anmeldung hat den Betrag {*}, obwohl die Teilnahme etwas kostet.', euroTxt(0)) : tf('{*} Anmeldungen haben den Betrag {*}, obwohl die Teilnahme etwas kostet.', n, euroTxt(0)) }),
    el('p', { style: 'margin:4px 0 8px', text: T('Als sie eingingen, war noch kein Preis eingetragen. Mit diesem Betrag gibt es keine Rechnung.') }),
    el('details', { class: 'mini' }, el('summary', null, T('Welche sind das?')), el('ul', null, rows.map(x => el('li', { translate: 'no', text: x.r.ref + ' · ' + x.r.persons.map(fullName).join(', ') + ' · ' + euroTxt(0) + ' → ' + euroTxt(x.now) })))),
    el('div', { class: 'actions' },
      el('button', { type: 'button', class: 'btn btn-primary btn-sm', onclick: () => go(false, [n === 1 ? tf('Den Betrag mit den jetzigen Preisen nachrechnen? Neu: {*}', euroTxt(sum)) : tf('{*} Beträge mit den jetzigen Preisen nachrechnen? Zusammen: {*}', n, euroTxt(sum)),
        T('Es geht keine Mail raus. Sag den Leuten bitte selbst Bescheid, zum Beispiel mit einer Rundmail.')].join('\n\n')) }, T('Mit jetzigen Preisen nachrechnen')),
      el('button', { type: 'button', class: 'btn btn-soft btn-sm', onclick: () => go(true, T('Diese Anmeldungen dauerhaft kostenlos lassen? Den Betrag kannst du später je Anmeldung ändern.')) }, T('Bei 0 lassen'))));
}
function secRegs() {
  if (!list) return loading();
  const S = list.summary, regs = list.registrations;
  const q = regQuery.trim().toLowerCase();
  const filters = [
    ['active', T('Zu entscheiden, Platz zugesagt, Warteliste'), r => r.status === 'pending' || r.status === 'confirmed' || r.status === 'waitlist'],
    ['pending', T('Zu entscheiden: noch keine Zusage oder Warteliste'), r => r.status === 'pending'],
    ['confirmed', T('Platz zugesagt'), r => r.status === 'confirmed'],
    ['waitlist', T('Warteliste'), r => r.status === 'waitlist'],
    ...(payOn() ? [['open', T('Noch nicht bezahlt'), r => r.status === 'confirmed' && (r.paidMs ? r.open > 0 : r.amount > 0)]] : []),
    ...(regs.some(r => r.refund) ? [['refund', T('Rückzahlung offen'), r => r.refund && (r.refund.state === 'due' || r.refund.state === 'open' || r.refund.state === 'late')]] : []),
    [payOn() ? ['helper', T('Helfer (ohne Kosten)'), r => helpersOf(r) && r.status !== 'cancelled'] : ['helper', T('Helfer'), r => helpersOf(r) && r.status !== 'cancelled']][0],
    ...(regs.some(r => r.invited) || (data && data.settings && data.settings.access && data.settings.access !== 'all') ? [
      ['invited', T('Mit Einladung'), r => r.invited && r.status !== 'cancelled'],
      ['uninvited', T('Ohne Einladung'), r => !r.invited && r.status !== 'cancelled']] : []),
    ['allergy', T('Mit Allergie'), r => r.status !== 'cancelled' && r.persons.some(hasAllergy)],
    ['noroom', T('Ohne Zimmer'), r => r.status === 'confirmed' && r.persons.some(p => p.stay === 'night' && !p.lodgingId)],
    ['night', T('Platz zugesagt, mit Übernachtung'), r => r.status === 'confirmed' && r.persons.some(p => p.stay === 'night')],
    ['day', T('Platz zugesagt, als Tagesgast'), r => r.status === 'confirmed' && r.persons.some(p => p.stay !== 'night')],
    ['meals', T('Platz zugesagt, mit Essen'), r => r.status === 'confirmed' && r.persons.some(p => p.meals)],
    ['ghost', T('Geghostet'), r => r.status === 'ghost'],
    ['cancelled', T('Storniert'), r => r.status === 'cancelled'],
    ['trash', T('Papierkorb'), () => false],
    ['all', T('Alle'), () => true],
  ];
  if (!regFilter) regFilter = 'active'; // Standard: alles außer storniert/geghostet (Neues steht oben)
  const f = filters.find(x => x[0] === regFilter) || filters[0], base = f[0];
  let shown = regs.filter(f[2]).filter(r => !q || fold(r.ref + ' ' + r.email + ' ' + r.persons.map(fullName).join(' ')).includes(fold(q)));
  // Warteliste nach Platz (Anmeldezeitpunkt oder von Hand sortiert), sonst neueste zuerst
  shown = regFilter === 'waitlist' ? shown.sort(byWait) : shown.sort((a, b) => b.createdMs - a.createdMs);
  // Filter antippen = Liste danach filtern (nochmal = wieder Standard); die Zahl zählt Anmeldungen wie die Liste darunter
  const count = key => { const x = filters.find(y => y[0] === key); return x ? regs.filter(x[2]).length : 0; };
  const fchip = (key, label, opts = {}) => {
    const n = opts.n ?? count(key);
    if (!n && !opts.always && regFilter !== key) return null;
    return el('button', { type: 'button', id: 'fchip-' + key, class: 'fchip' + (regFilter === key ? ' on' : '') + (opts.attention && n ? ' attention' : ''), 'aria-pressed': String(regFilter === key),
      'aria-label': label.replace(/^[^\p{L}\p{N}]+\s*/u, '') + ': ' + n + (n === 1 ? T(' Anmeldung') : T(' Anmeldungen')) + (regFilter === key ? T(' (angetippt: wieder alle zeigen)') : ''), onclick: () => { regFilter = regFilter === key ? 'active' : key; render(); } },
      el('span', { text: label }), el('span', { class: 'n', text: String(n) }));
  };
  const frow = (label, ...chips) => { const c = chips.filter(Boolean); return c.length ? el('div', { class: 'frow' }, el('span', { class: 'frow-l', text: label }), el('div', { class: 'fchips' }, c)) : null; };
  // Überblick: nur Zahlen (Personen), nichts zum Antippen
  const tile = (label, value, detail, cls) => el('div', { class: 'kpi' + (cls ? ' ' + cls : '') }, el('span', { class: 'kpi-l', text: label }), el('b', { class: 'kpi-v', text: value }), detail ? el('span', { class: 'kpi-d', text: detail }) : null);
  const nightCount = regs.filter(r => r.status === 'confirmed').flatMap(r => r.persons).filter(p => p.stay === 'night').length;
  const showGender = S.genders && (S.genders.m || S.genders.w || S.genders.d || (S.genders.unknown && list.askGender !== false));
  const genderTxt = showGender && !(list.askGender === false && !(S.genders.m || S.genders.w || S.genders.d))
    ? [S.genders.w + ' w', S.genders.m + ' m', S.genders.d ? S.genders.d + ' d' : '', S.genders.unknown ? tf('{*} ohne Angabe', S.genders.unknown) : ''].filter(Boolean) : [];
  const nightDetail = genderTxt.concat(S.smokers ? [S.smokers === 1 ? T('1 Raucher') : tf('{*} Raucher', S.smokers)] : []).join(' · ');
  const perList = (ds, nums) => ds.map((d, i) => fmtDate(d).split(',')[0] + ' ' + nums[i]).join(' · ');
  const search = el('input', { type: 'search', id: 'reg-q', placeholder: T('Name, E-Mail oder Nummer'), value: regQuery, 'aria-label': T('Anmeldungen durchsuchen'),
    oninput: e => { regQuery = e.target.value; render(); } });
  const main = [fchip('active', T('Aktive'), { always: true }), fchip('pending', T('Zu entscheiden'), { attention: true }), fchip('confirmed', T('Platz zugesagt'), { always: true }), fchip('waitlist', T('Warteliste')),
    payOn() ? fchip('open', T('Nicht bezahlt'), { attention: true }) : null, fchip('noroom', T('Ohne Zimmer'), { attention: true }), fchip('refund', T('Rückzahlung offen'), { attention: true })];
  const EXTRA = ['night', 'day', 'meals', 'helper', 'allergy', 'invited', 'uninvited', 'ghost', 'cancelled', 'trash', 'all'], more = moreFilters || EXTRA.includes(regFilter);
  const extra = more ? [fchip('night', T('Übernachtung')), fchip('day', T('Tagesgäste')), fchip('meals', T('Mit Essen')), fchip('helper', T('Helfer')), fchip('allergy', T('🌾 Allergie')),
    fchip('invited', T('Mit Einladung')), fchip('uninvited', T('Ohne Einladung')), fchip('ghost', T('Geghostet')), fchip('cancelled', T('Storniert')), fchip('all', T('Alle'), { always: true }), list.trash ? fchip('trash', T('Papierkorb'), { n: list.trash }) : null] : [];
  const nPers = shown.reduce((a, r) => a + r.persons.length, 0), selectable = isAdmin ? shown.filter(canZusage) : [], allPicked = selectable.length && selectable.every(r => selRegs.has(r.id));
  const kl = (v, t) => el('span', { class: 'kl' }, el('b', { text: v }), ' ' + t);
  return el('div', { class: 'vw-sec' }, unpricedBox(),
    list.accessOpen && mods().konten ? el('div', { class: 'warn', role: 'note' }, el('span', { text: list.accessOpen === 1 ? (payOn() ? T('Eine bezahlte Anmeldung hat noch keinen Pinnwand-Zugang (von vor den Konten). ') : T('Eine Anmeldung mit zugesagtem Platz hat noch keinen Pinnwand-Zugang (von vor den Konten). '))
        : payOn() ? tf('{*} bezahlte Anmeldungen haben noch keinen Pinnwand-Zugang (von vor den Konten). ', list.accessOpen) : tf('{*} Anmeldungen mit zugesagtem Platz haben noch keinen Pinnwand-Zugang (von vor den Konten). ', list.accessOpen) }),
        el('button', { class: 'btn btn-primary btn-sm', type: 'button', disabled: list.mailReady ? null : true, onclick: async e => {
          if (!confirm(list.accessOpen === 1 ? T('Jetzt die Zugangs-Mail mit dem Anmelde-Link schicken?') : payOn() ? tf('Allen {*} bezahlten Anmeldungen ohne Zugang jetzt die Zugangs-Mail mit dem Anmelde-Link schicken?', list.accessOpen) : tf('Allen {*} Anmeldungen mit zugesagtem Platz ohne Zugang jetzt die Zugangs-Mail mit dem Anmelde-Link schicken?', list.accessOpen))) return;
          e.target.disabled = true;
          try { const x = await api('orga/anmeldung/zugang-alle', {}); toast(tf('{*} verschickt', x.sent) + (x.queued > x.sent ? T('. Der Rest folgt automatisch in Portionen.') : '.'), 7000); await loadList(true); } catch (err) { toast(err.message, 6000); } finally { e.target.disabled = false; }
        } }, T('Zugang an alle schicken')), list.mailReady ? null : el('span', { class: 'help', text: T(' Richte erst den E-Mail-Versand ein oder nutze je Anmeldung „Zugang schicken“ (zeigt Links zum Weitergeben).') })) : null,
    el('details', { class: 'card kbox', open: kpiOpen ? true : null, ontoggle: e => { kpiOpen = e.target.open; } },
      el('summary', null, el('span', { class: 'kline' }, el('span', { class: 'kl-h', text: T('Personen:') }), kl(String(S.persons.confirmed), T('zugesagt')), S.persons.pending ? kl(String(S.persons.pending), T('zu entscheiden')) : null, S.persons.waitlist ? kl(String(S.persons.waitlist), T('auf der Warteliste')) : null,
        payOn() ? kl(euroTxt(S.money.paid), tf('von {*} bezahlt', euroTxt(S.money.due))) : null), el('span', { class: 'kmore' }, T('Alle Zahlen'), el('span', { class: 'chev', 'aria-hidden': 'true', text: '›' }))),
      el('div', { class: 'kpis' },
        tile(T('Platz zugesagt'), pers(S.persons.confirmed), [S.persons.pending ? tf('{*} zu entscheiden', S.persons.pending) : '', S.persons.waitlist ? tf('{*} auf der Warteliste', S.persons.waitlist) : ''].filter(Boolean).join(' · ')),
        list.nightPlaces || nightCount ? tile(T('Übernachtung'), list.nightPlaces ? nightCount + ' / ' + list.nightPlaces : String(nightCount), nightDetail) : null,
        list.nights.length ? tile(T('Nächte'), perList(list.nights, S.perNight), null, 'kpi-wide') : null,
        S.perDay.some(Boolean) ? tile(T('Tagesgäste'), perList(list.days, S.perDay), null, 'kpi-wide') : null,
        S.meals.total ? tile(T('Essen'), String(S.meals.total), tf('veg. {*} · vegan {*}', S.meals.veg, S.meals.vegan)) : null,
        payOn() ? tile(T('Bezahlt'), euroTxt(S.money.paid), tf('von {*}', euroTxt(S.money.due)) + (S.money.openCount ? tf(' · {*} offen', S.money.openCount) : '')) : null)),
    el('div', { class: 'reg-tools' }, search,
      el('button', { class: 'btn btn-ghost btn-sm', type: 'button', id: 'reg-reload', onclick: reloadList }, T('Neu laden'))),
    el('div', { class: 'fchips reg-filter' + (more ? ' more' : ''), role: 'group', 'aria-label': T('Liste filtern') }, el('span', { class: 'kl-h', text: T('Anmeldungen:') }), main, el('button', { type: 'button', class: 'fchip fmore', id: 'reg-more', 'aria-expanded': String(more), onclick: () => { moreFilters = !more; if (more && EXTRA.includes(regFilter)) regFilter = 'active'; render(); } }, more ? T('Weniger Filter') : T('Mehr Filter')), extra),
    el('div', { class: 'list-top' },
      el('h3', { id: 'reg-list-title', tabindex: '-1' }, base !== 'active' ? f[1] + (base === 'trash' ? '' : ': ') : null, base === 'trash' ? null : tf('{*} in {*}', pers(nPers), pluralT(shown.length, 'Anmeldung', 'Anmeldungen'))),
      selectable.length ? el('label', { class: 'checks' }, el('input', { type: 'checkbox', id: 'reg-all', checked: allPicked ? true : null, onchange: e => { selectable.forEach(r => e.target.checked ? selRegs.add(r.id) : selRegs.delete(r.id)); render(); } }),
        allPicked ? T('Alle abwählen') : tf('Alle hier auswählen ({*})', selectable.length)) : null),
    regFilter === 'trash' ? trashView() : null,
    regFilter === 'waitlist' && shown.length ? waitInfo(!q && shown.length > 1) : null,
    shown.length ? el('div', { class: 'regs' + (isAdmin ? '' : ' nopick') + (regFilter === 'waitlist' && isAdmin && !q && shown.length > 1 ? ' sortable' : '') }, shown.map(r => regCard(r, regFilter === 'waitlist' && isAdmin && !q && shown.length > 1)))
      : regFilter === 'trash' ? null : el('p', { class: 'help', text: regs.length ? T('Keine Anmeldung passt zu Filter oder Suche.') : T('Noch keine Anmeldungen.') }),
    pickBar(),
    howItWorks(),
    el('p', { class: 'help' }, T('Jemanden selbst eintragen (z. B. ohne Internet): auf der '), el('a', { href: '/c/' + SLUG + '/anmeldung', target: '_blank', rel: 'noopener' }, T('Anmeldeseite')),
      T(' Als Orga geht das auch außerhalb der Anmeldezeit.')));
}

/* ---------- Papierkorb: gelöschte Anmeldungen, 30 Tage ---------- */
let trash = null;
function trashView() {
  if (!trash) { api('orga/anmeldung/papierkorb').then(r => { trash = r; render(); }).catch(e => toast(e.message, 6000)); return el('p', { class: 'help', text: T('Lädt …') }); }
  const go = async (x, what, ok) => { const r = await act('orga/anmeldung/papierkorb/' + x.id + '/' + what, {}, ok); trash = null; if (r && what === 'zurueck' && list && !list.trash) regFilter = 'active'; render(); };
  return el('div', { class: 'vw-sec' },
    el('p', { class: 'help', style: 'margin:0', text: tf('Gelöschte Anmeldungen bleiben {*} Tage hier. Wer die eigene Anmeldung selbst löscht, ist sofort ganz weg.', trash.days) }),
    trash.items.map(x => el('div', { class: 'card sys-row trash-row' },
      el('div', { class: 'sys-top' }, el('b', { text: x.label, translate: 'no' }), el('span', { class: 'help', text: pers(x.persons) + ' · ' + tf('gelöscht am {*}', new Date(x.atMs).toLocaleDateString(window.CV?.locale || 'de-DE')) + (x.byName ? ' (' + T(x.byName) + ')' : '') })),
      el('div', { class: 'actions' }, el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: () => go(x, 'zurueck', r => T(r.roomsFull ? 'Wieder da, mit Zahlung und Link wie vorher.' : 'Wieder da, mit Zahlung, Zimmer und Link wie vorher.') + (r.newRef ? ' ' + tf('Die Nummer war inzwischen vergeben, neu ist {*}.', r.newRef) : '')) }, T('Zurückholen')),
        el('button', { class: 'btn btn-ghost btn-sm danger-link', type: 'button', onclick: () => { if (confirm(tf('{*} jetzt endgültig löschen? Das lässt sich nicht rückgängig machen.', x.label))) go(x, 'loeschen', T('Endgültig gelöscht.')); } }, T('Endgültig löschen'))))),
    trash.items.length ? null : el('p', { class: 'help', text: T('Der Papierkorb ist leer.') }));
}

/* ---------- Warteliste: Reihenfolge (nach Anmeldezeitpunkt; Admins sortieren mit dem Griff oder den Pfeiltasten um) ---------- */
const byWait = (a, b) => a.waitKey - b.waitKey || a.refNo - b.refNo;
const waiting = () => list.registrations.filter(r => r.status === 'waitlist').sort(byWait);
const waitPos = r => waiting().indexOf(r) + 1;
const waitWarn = add => { // wie viele Personen damit warten; Text nur, wenn es mehr als eingestellt sind
  const n = waiting().reduce((a, r) => a + r.persons.length, 0) + add, max = list.maxWaitlist;
  return max === null || max === undefined || n <= max ? '' : n === 1 ? tf(add ? 'Auf der Warteliste steht damit 1 Person, eingestellt sind höchstens {*}.' : 'Auf der Warteliste steht 1 Person, eingestellt sind höchstens {*}.', max) : tf(add ? 'Auf der Warteliste stehen damit {*} Personen, eingestellt sind höchstens {*}.' : 'Auf der Warteliste stehen {*} Personen, eingestellt sind höchstens {*}.', n, max);
};
function waitInfo(sortable) {
  const over = waitWarn(0);
  return el('div', { class: 'vw-sec' },
    over ? el('div', { class: 'warn warn-i' }, ico('achtung'), el('span', { text: over })) : null,
    el('p', { class: 'help', style: 'margin:0' }, list.waitSorted ? T('Von Hand sortiert. Neue Anmeldungen kommen nach ihrem Anmeldezeitpunkt dazu.') : T('Sortiert nach dem Zeitpunkt der Anmeldung: Wer sich zuerst angemeldet hat, steht oben.'),
      isAdmin && sortable ? ' ' + T('Zum Umsortieren am Griff ziehen (oder Griff antippen und Pfeiltasten). Teilnehmende sehen ihren Platz nicht.') : null),
    isAdmin && list.waitSorted ? el('div', { class: 'actions' }, el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: async () => {
      if (!confirm(T('Warteliste wieder nach dem Zeitpunkt der Anmeldung sortieren? Die Reihenfolge von Hand geht verloren.'))) return;
      await act('orga/anmeldung/warteliste', { reset: true }, T('Wieder nach Anmeldezeitpunkt sortiert.')); } }, T('Nach Anmeldezeitpunkt sortieren'))) : null);
}
let waitBusy = false;
/** Eine Anmeldung auf der Warteliste an Platz „to“ (ab 0) setzen: gleich zeigen, dann speichern. */
async function moveWait(r, to, focus) {
  const L = waiting(), from = L.indexOf(r); to = Math.max(0, Math.min(L.length - 1, to));
  if (waitBusy || from < 0 || to === from) return;
  const rest = L.filter(x => x !== r), before = rest[to] ? rest[to].id : null, keys = L.map(x => x.waitKey);
  [...rest.slice(0, to), r, ...rest.slice(to)].forEach((x, i) => { x.waitKey = keys[i] + i / 1e3; }); // sofort zeigen; genau kommt es gleich vom Server
  render();
  const grip = () => focus && document.querySelector('.reg-row[data-id="' + r.id + '"] .reg-grip')?.focus(); // i18n-ok: CSS
  grip(); waitBusy = true;
  try { await api('orga/anmeldung/warteliste', { id: r.id, before }); toast(tf('{*} steht jetzt auf Platz {*}.', r.persons[0] ? fullName(r.persons[0]) : r.ref, to + 1), 2500); }
  catch (e) { toast(e.message, 6000); }
  await loadList(true).catch(() => {}); waitBusy = false; grip();
}
/** Griff zum Ziehen: Maus und Finger über Zeiger-Ereignisse; die Zeilen rücken schon beim Ziehen zur Seite. */
function waitGrip(r, pos) {
  const name = r.persons[0] ? fullName(r.persons[0]) : r.ref;
  const b = el('button', { type: 'button', class: 'reg-grip', title: T('Ziehen zum Umsortieren'), 'aria-label': tf('Platz {*}: {*}. Mit den Pfeiltasten verschieben', pos, name),
    onkeydown: e => { const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (d) { e.preventDefault(); moveWait(r, waitPos(r) - 1 + d, true); } },
    onpointerdown: e => { if (e.button || waitBusy) return; e.preventDefault(); b.focus({ preventScroll: true }); dragWait(e, b, r); } }, ico('griff'));
  return b;
}
function dragWait(e, grip, r) {
  const row = grip.closest('.reg-row'), rows = [...row.parentElement.querySelectorAll(':scope > .reg-row')], from = rows.indexOf(row), gap = 8;
  const top0 = window.scrollY, box = rows.map(x => { const q = x.getBoundingClientRect(); return { top: q.top + top0, h: q.height }; }), startY = e.clientY + top0;
  let y = e.clientY, to = from, raf = 0;
  const draw = () => {
    // am Rand mitscrollen (oben unter der Kopfzeile, unten über der Auswahl-Leiste)
    const edge = y < 110 ? y - 110 : y > innerHeight - 90 ? y - innerHeight + 90 : 0;
    if (edge) window.scrollBy(0, Math.max(-14, Math.min(14, edge / 4)));
    const dy = y + window.scrollY - startY, mid = box[from].top + dy + box[from].h / 2;
    to = from;
    rows.forEach((x, i) => { if (i === from) return; const m = box[i].top + box[i].h / 2; if (i < from && mid < m) to = Math.min(to, i); if (i > from && mid > m) to = Math.max(to, i); });
    rows.forEach((x, i) => { x.style.transform = i === from ? 'translateY(' + dy + 'px)' : i > from && i <= to ? 'translateY(' + -(box[from].h + gap) + 'px)' : i < from && i >= to ? 'translateY(' + (box[from].h + gap) + 'px)' : ''; }); // i18n-ok: CSS
    raf = requestAnimationFrame(draw);
  };
  const move = ev => { if (ev.pointerId === e.pointerId) y = ev.clientY; };
  const end = ev => {
    if (ev.type !== 'keydown' && ev.pointerId !== e.pointerId) return;
    if (ev.type === 'keydown' && ev.key !== 'Escape') return;
    cancelAnimationFrame(raf); row.classList.remove('dragging'); row.parentElement.classList.remove('sorting'); rows.forEach(x => { x.style.transform = ''; });
    for (const t of ['pointermove', 'pointerup', 'pointercancel', 'keydown']) document.removeEventListener(t, t === 'pointermove' ? move : end);
    if (ev.type === 'pointerup') moveWait(r, to, true); // Escape oder Abbruch: alles bleibt, wie es war
  };
  try { grip.setPointerCapture(e.pointerId); } catch { /* ohne Bindung geht es über document */ }
  row.classList.add('dragging'); row.parentElement.classList.add('sorting');
  document.addEventListener('pointermove', move); for (const t of ['pointerup', 'pointercancel', 'keydown']) document.addEventListener(t, end);
  draw();
}

/* Auswahl: Zusage (mit Zahlungsaufforderung) oder Warteliste (mit Entschuldigung) – für mehrere auf einmal */
const canZusage = r => ['pending', 'waitlist', 'ghost'].includes(r.status), canWait = r => r.status === 'pending';
/** Platzhinweise vor der Zusage (Übernachtung laut Belegung, Tagesgäste je Tag) – vom Server, gemerkt je Auswahl. */
let previewCache = { sig: '', warnings: null };
async function capacityPreviewFor(targets) {
  const sig = targets.map(r => r.id).sort().join(',');
  if (previewCache.sig !== sig || !previewCache.warnings) previewCache = { sig, warnings: (await api('orga/anmeldung/plaetze-vorschau', { ids: targets.map(r => r.id) })).warnings };
  return previewCache.warnings;
}
function previewNote(targets, redraw) {
  const sig = targets.map(r => r.id).sort().join(',');
  if (previewCache.sig !== sig || !previewCache.warnings) { capacityPreviewFor(targets).then(redraw).catch(() => {}); return el('p', { class: 'help', text: T('Prüfe die Plätze …') }); }
  return previewCache.warnings.length ? el('div', { class: 'warn', text: tf('Achtung: {*} Du kannst trotzdem zusagen.', previewCache.warnings.join(' ')) })
    : el('p', { class: 'help', text: !draft.overnight || draft.nightPlaces != null ? T('Die Plätze reichen.') : T('Die Plätze reichen (Übernachtung laut Belegung, Tagesgäste je Tag).') });
}
const decideTitle = mode => mode === 'zusage' ? (payOn() ? T('Zusage + Zahlungsaufforderung') : T('Zusage')) : T('Warteliste + Entschuldigung');
/** Leiste unten, sobald etwas angehakt ist: für alle ausgewählten auf einmal zusagen oder auf die Warteliste setzen. */
function pickBar() {
  for (const id of [...selRegs]) if (!list.registrations.some(r => r.id === id && canZusage(r))) selRegs.delete(id); // inzwischen entschieden
  const picked = list.registrations.filter(r => selRegs.has(r.id)), w = picked.filter(canWait);
  if (!isAdmin || !picked.length) return null;
  return el('div', { class: 'pickbar', role: 'group', 'aria-label': T('Auswahl') },
    el('b', { role: 'status', text: tf('{*} ausgewählt', picked.length) }),
    el('button', { class: 'btn btn-primary', type: 'button', id: 'pick-yes', onclick: () => decideDialog('zusage', picked) }, tf('Zusage ({*})', picked.length)),
    el('button', { class: 'btn btn-soft', type: 'button', id: 'pick-wait', disabled: w.length ? null : true, onclick: () => decideDialog('warteliste', w) }, tf('Warteliste ({*})', w.length)),
    el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { selRegs.clear(); render(); } }, T('Auswahl aufheben')));
}
/** Erklärung zum Ablauf, eingeklappt unter der Liste */
function howItWorks() {
  if (!isAdmin) return el('p', { class: 'help', text: T('Zusage und Warteliste vergeben nur Admins. Du siehst die Anmeldungen, kannst bezahlt und Bemerkungen pflegen und stornieren.') });
  return el('details', { class: 'more' }, el('summary', { text: T('So laufen Zusage und Warteliste') }),
    help(tf('{*} Sobald du „Bezahlt“ setzt, kommt automatisch die Zahlungsbestätigung{*}', (data && data.settings.admission === 'auto'
      ? T('So läuft es („Plätze vergibt die Orga“ ist aus): Wer sich anmeldet, ist sofort dabei und bekommt Betrag und Zahlungsinfos gleich mit der Bestätigung. Ist alles voll, kommt man automatisch auf die Warteliste. Von dort rückt niemand von selbst nach: Das machst du hier mit „Zusage“.')
      : T('So läuft es: Wer sich anmeldet, bekommt nur eine Eingangsbestätigung. Hier wählst du aus, wer kommen kann (Zusage mit Betrag und Zahlungsinfos) und wer auf die Warteliste kommt.'))
      , mods().konten ? T(' mit dem Zugang zur Pinnwand. Helfer und kostenlose Anmeldungen bekommen den Zugang gleich mit der Zusage.') : '.')));
}
/** Fenster für Zusage oder Warteliste: Empfänger, Platzhinweis, Mailtext, Abschicken. */
function decideDialog(mode, targets) {
  const d = decideDraft[mode], yes = mode === 'zusage', box = el('div', { class: 'vw-sec' });
  const send = el('button', { class: 'btn btn-primary', type: 'button', onclick: async () => {
    const wrong = list.mailReady ? problems(mode, [d.subject, d.body]) : [];
    if (wrong.length) { toast(tf('Nicht verschickt: {*}.', wrong.join('; ')), 8000); return; }
    send.disabled = true;
    try {
      // Überbuchung vorher zeigen (die Orga darf bewusst mehr zusagen)
      const pv = yes ? await capacityPreviewFor(targets) : [];
      if (pv.length && !confirm(tf('Achtung: {*}', pv.join(' ')) + '\n\n' + T(' Trotzdem zusagen?').trim())) return;
      const x = await api('orga/anmeldung/entscheiden', { decision: mode, ids: targets.map(r => r.id), subject: d.subject, body: d.body });
      targets.forEach(r => selRegs.delete(r.id)); dlg.close();
      toast([pluralT(x.changed, 'Anmeldung', 'Anmeldungen') + (x.mailed ? '. ' + tf('Mails sind unterwegs{*}', x.left ? T(' (der Rest folgt automatisch in Portionen)') : '') : T(', ohne Mail (Mailversand nicht eingerichtet)')) + '.', ...(x.warnings || []).map(T)].join(' '), 8000);
      await loadList(true);
    } catch (e) { toast(e.message, 8000); } finally { send.disabled = false; }
  } }, tf(yes ? 'Zusage an {*} schicken' : 'Warteliste an {*} schicken', pluralT(targets.length, 'Anmeldung', 'Anmeldungen')));
  if (!list.mailReady) send.textContent = tf(yes ? '{*} zusagen (ohne Mail)' : '{*} auf die Warteliste (ohne Mail)', pluralT(targets.length, 'Anmeldung', 'Anmeldungen'));
  const draw = () => {
    const keep = document.activeElement && document.activeElement.id;
    box.replaceChildren(...[
      el('p', { class: 'help', text: tf('An: {*}', targets.map(r => (r.persons[0] ? r.persons[0].firstName + ' ' + r.persons[0].lastName : r.email) + ' (' + r.ref + ')').join(', ')) }),
      yes ? previewNote(targets, draw) : [(w => w ? el('div', { class: 'warn warn-i', role: 'note' }, ico('achtung'), el('span', null, el('b', { text: w }), ' ' + T('Du kannst trotzdem weitermachen.'))) : null)(waitWarn(targets.reduce((a, r) => a + r.persons.length, 0))),
        help(T('Die Plätze auf der Warteliste richten sich nach dem Zeitpunkt der Anmeldung. Umsortieren kannst du danach in der Liste „Warteliste“.'))],
      list.mailReady ? textEditor({ kind: mode, api, toast, draft: d, rerender: draw, subjectPh: yes ? T('Zusage: {Con}') : T('Warteliste: {Con}'),
        note: yes ? T('{Zahlung} setzt Betrag, Verwendungszweck und euren Zahlungstext ein. Bei Helfern und kostenlosen Anmeldungen steht dort „nichts zu überweisen“. Unten hängt die App den persönlichen Link zum Ansehen, Ändern und Stornieren an.')
          : T('Unten hängt die App den persönlichen Link zum Ansehen, Ändern und Stornieren an.') })
        : el('div', { class: 'warn', text: T('Der E-Mail-Versand ist noch nicht eingerichtet: Es ändert sich nur der Status, es geht keine Mail raus. Einrichten: Startseite (als Admin) › „E-Mail-Versand einrichten“.') })].flat().filter(Boolean));
    if (keep && $(keep)) $(keep).focus();
  };
  const dlg = popup({ title: decideTitle(mode), wide: true, foot: d => [send, el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => d.close() }, T('Abbrechen'))] }, box);
  draw();
}

/* Mail an eine einzelne Anmeldung (Hauptadresse oder eigene Adresse einer Person) – mit Platzhaltern und Textbausteinen */
let mailOpen = null;
const MAIL_START = () => T('Hallo {Vorname},\n\n\n\nViele Grüße\nDie Orga');
const mailTargets = r => [{ email: r.email, label: (r.persons[0] ? r.persons[0].firstName + ' ' + r.persons[0].lastName + ' – ' : '') + r.email }]
  .concat(r.persons.slice(1).filter(p => p.email && p.email.toLowerCase() !== r.email.toLowerCase()).map(p => ({ email: p.email, label: p.firstName + ' ' + p.lastName + ' – ' + p.email })));
function mailButton(r) {
  if (!list.mailReady) return el('a', { class: 'btn btn-soft btn-sm', href: 'mailto:' + r.email, title: T('Öffnet dein Mailprogramm (der Mailversand der App ist nicht eingerichtet)') }, mitIco(T('✉️ Mail schreiben')));
  return el('button', { class: 'btn btn-soft btn-sm', type: 'button', 'aria-expanded': String(!!(mailOpen && mailOpen.id === r.id)), onclick: () => {
    mailOpen = mailOpen && mailOpen.id === r.id ? null : { id: r.id, to: r.email, draft: { subject: T('{Con}: '), tpl: '', body: MAIL_START() } };
    openRegs.add(r.id); render();
  } }, mitIco(T('✉️ Mail schreiben')));
}
/** Admin: Nächte, Zimmerart, Essen, Personen ändern – danach liegt der Hinweis an die Person bereit (verwaltung-buchung.js). */
function editButton(r) {
  if (!isAdmin || r.status === 'cancelled') return null;
  const kit = { el, api, toast, field, euroTxt, fmtDate, plus1, fullName, list, accounts: !!mods().konten, reload: () => loadList(true),
    openMail: (id, to, mail) => {
      if (!list.mailReady) { copyNotice(kit, id, mail, popup); return; }
      mailOpen = { id, to, draft: { subject: mail.subject, body: mail.body, tpl: '' } }; openRegs.add(id); render();
      requestAnimationFrame(() => document.querySelector('.mail-compose')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    } };
  return el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: () => editBooking(kit, r) }, ico('stift'), ' ', T('Bearbeiten'));
}
/** Datenauskunft: Vorschau im Fenster, dann verschicken oder Text kopieren. Nur Admins. */
async function dataReport(r, to) {
  let x;
  try { x = await api('orga/anmeldung/reg/' + r.id + '/auskunft', { to }); } catch (e) { toast(e.message, 6000); return; }
  const targets = mailTargets(r);
  const who = targets.length > 1 ? el('select', { 'aria-label': T('Empfänger'), onchange: e => { d.close(); dataReport(r, e.target.value); } },
    targets.map(t => el('option', { value: t.email, selected: t.email.toLowerCase() === x.to ? true : null, text: t.label }))) : null;
  const send = el('button', { class: 'btn btn-primary', type: 'button', disabled: x.mailReady ? null : true, onclick: async () => {
    if (!confirm(tf('Datenauskunft an {*} verschicken?', x.to))) return;
    send.disabled = true;
    try { const y = await api('orga/anmeldung/reg/' + r.id + '/auskunft/senden', { to: x.to }); d.close(); toast(tf('Datenauskunft an {*} ist unterwegs.', y.to), 6000); }
    catch (e) { toast(e.message, 6000); send.disabled = false; }
  } }, T('Verschicken'));
  const copy = el('button', { class: 'btn btn-soft', type: 'button', onclick: async () => {
    if (await window.CV.copy(x.subject + '\n\n' + x.text)) { toast(T('Text kopiert.')); } else { toast(T('Kopieren ging nicht. Bitte markiere den Text.'), 5000); }
  } }, T('Text kopieren'));
  const d = popup(T('Datenauskunft'),
    help(T('Alles, was die Con-Verwaltung zu dieser Person aus allen Cons gespeichert hat. Bitte vor dem Verschicken lesen: Auch die Notiz der Orga und Gesundheitsangaben (Allergien) stehen drin. Nachrichten anderer Personen nicht, Passwörter und PINs nur als „gesetzt“.')),
    who ? field(T('An'), who, T('Die Anmelde-Adresse bekommt die ganze Anmeldung, eine Begleitperson mit eigener Adresse nur ihre eigenen Angaben.')) : el('p', { class: 'help', style: 'margin:0' }, el('b', { text: T('An: ') }), x.to),
    el('p', { class: 'help', style: 'margin:0' }, el('b', { text: T('Betreff: ') }), x.subject),
    el('pre', { class: 'mail-preview', style: 'max-height:50vh;overflow:auto', text: x.text }),
    x.mailReady ? null : el('div', { class: 'warn', text: tf('Der E-Mail-Versand ist nicht eingerichtet: Text kopieren und selbst an {*} schicken.', x.to) }),
    el('div', { class: 'actions' }, send, copy));
}
function mailComposer(r) {
  const m = mailOpen, targets = mailTargets(r);
  const send = el('button', { class: 'btn btn-primary', type: 'button', onclick: async () => {
    const p = problems('rundmail', [m.draft.subject, m.draft.body]);
    if (p.length) { toast(tf('Nicht verschickt: {*}.', p.join('; ')), 8000); return; }
    if (m.draft.body.replace(/\s+/g, '') === MAIL_START().replace(/\s+/g, '')) { toast(T('Nicht verschickt: Die Mail hat noch keinen Text, nur Anrede und Gruß.'), 6000); document.querySelector('.mail-compose textarea')?.focus(); return; }
    send.disabled = true;
    try { const x = await api('orga/anmeldung/reg/' + r.id + '/mail', { to: m.to, subject: m.draft.subject, body: m.draft.body }); mailOpen = null; toast(tf('Mail an {*} ist unterwegs.', x.to), 5000); render(); }
    catch (e) { toast(e.message, 8000); } finally { send.disabled = false; }
  } }, T('Mail verschicken'));
  return el('div', { class: 'card vw-sec mail-compose' },
    el('h3', { text: T('Mail an diese Anmeldung') }),
    targets.length > 1 ? field(T('An'), el('select', { onchange: e => { m.to = e.target.value; } }, targets.map(t => el('option', { value: t.email, selected: t.email === m.to ? true : null, text: t.label }))))
      : el('p', { class: 'help', text: tf('An: {*}', (targets[0].label)) }),
    textEditor({ kind: 'rundmail', api, toast, draft: m.draft, rerender: render, subjectPh: T('Betreff'),
      note: T('Platzhalter wie {Vorname}, {Nummer} oder {Zahlung} werden für diese Person eingesetzt. Unten hängt die App einen kurzen Hinweis zur Anmeldung an.') }),
    el('div', { class: 'actions' }, send, el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { mailOpen = null; render(); } }, T('Abbrechen'))));
}

/** Wie viele Personen der Anmeldung helfen (zahlen nichts); r.helper = alle. */
const helpersOf = r => r.persons.filter(p => p.helper).length;
const helperTxt = n => n === 1 ? T('1 Helfer') : tf('{*} Helfer', n);
/** „Helfer, ohne Kosten“: ein Schalter je Person – wer hilft, zahlt nichts, die übrigen zahlen normal. */
function helperSwitches(r) {
  const many = r.persons.length > 1, n = helpersOf(r), pay = payOn();
  const hint = !pay ? T('Hilft bei der Con mit und zählt im Überblick bei den Helfern.')
    : r.helper ? T('Zahlt nichts. Der Pinnwand-Zugang kommt ohne Zahlung.')
    : !many ? T('Anhaken: Betrag 0 €, keine Zahlung nötig.').replaceAll('€', window.CV.currencySymbol)
    : n && mods().konten && !r.paidMs && r.amount > 0 ? T('Wer angehakt ist, zahlt nichts. Der Pinnwand-Zugang geht an alle zusammen, sobald der Rest bezahlt ist.') : T('Wer angehakt ist, zahlt nichts. Alle anderen zahlen normal.');
  const box = (p, label) => el('input', { type: 'checkbox', role: 'switch', 'aria-label': label, checked: !!p.helper, onchange: e => {
    const on = e.target.checked, name = fullName(p);
    act('orga/anmeldung/person/' + p.id + '/helfer', { helper: on }, x => (on ? (pay ? tf('{*} ist jetzt Helfer, ohne Kosten.', name) : tf('{*} ist jetzt Helfer.', name)) : tf('{*} ist kein Helfer mehr.', name)) + (pay && !x.fixed ? ' ' + tf('Betrag der Anmeldung: {*}.', x.amountText) : '')).then(x => { if (!x) render(); });
  } });
  const title = pay ? T('Helfer, ohne Kosten') : T('Helfer');
  if (!many) return el('label', { class: 'switch' }, el('span', null, el('b', { text: title }), el('small', { text: hint })), box(r.persons[0], title));
  return el('div', { class: 'switch helper-list', role: 'group', 'aria-label': title }, el('span', null, el('b', { text: title }), el('small', { text: hint })),
    r.persons.map(p => el('label', null, el('span', { text: fullName(p) }), box(p, title + ': ' + fullName(p)))));
}
function regCard(r, sortable) {
  const pos = r.status === 'waitlist' ? waitPos(r) : 0;
  const [stTxt, stCls] = ST[r.status] || [r.status, ''];
  const names = r.persons.map(fullName);
  const d = el('details', { class: 'reg', open: openRegs.has(r.id) ? true : null,
    ontoggle: e => { e.target.open ? openRegs.add(r.id) : openRegs.delete(r.id); } },
    el('summary', null,
      // Zwei Zeilen, feste Spalten: Name mit Kennzeichen, darunter Nummer und Datum; rechts Status und Betrag
      el('span', { class: 'reg-names' }, el('span', { class: 'reg-n1' }, el('b', { text: names[0] || '–' }), names.length > 1 ? el('span', { class: 'reg-plus', title: names.slice(1).join(', '), text: '+' + (names.length - 1) }) : null,
          r.persons.some(hasAllergy) ? el('span', { class: 'allergy-tag', title: r.persons.filter(hasAllergy).map(p => fullName(p) + ': ' + p.allergies).join(' · ') }, '🌾', el('span', { class: 'at-w', text: ' ' + T('Allergie') })) : null,
          helpersOf(r) && !(payOn() && r.helper) && r.persons.length > 1 ? el('span', { class: 'badge helper', text: helperTxt(helpersOf(r)) }) : null),
        el('small', null, mods().konten && (r.accessMissed || []).length ? el('b', { class: 'reg-mail', title: tf('Die Zugangs-Mail an {*} ließ sich nicht verschicken. Bitte die Adresse prüfen.', r.accessMissed.join(', ')), text: T('Mail prüfen') + ' · ' }) : null,
          (pos ? tf('Platz {*}', pos) + ' · ' : '') + r.ref + ' · ' + whenTxt(r.createdMs).replace(/, [^,]*$/, ''), el('span', { class: 'reg-tm', text: whenTxt(r.createdMs).match(/, [^,]*$/)?.[0] || '' }), r.invited ? T(' · mit Einladung') : null)),
      el('span', { class: 'reg-st' }, el('span', { class: 'badge ' + stCls, text: stTxt })),
      !payOn() && !r.refund ? el('span', { class: 'reg-money paid', text: r.helper && r.persons.length === 1 ? T('Helfer') : '' }) : el('span', { class: 'reg-money' + ((r.paidMs && !r.open) || r.helper ? ' paid' : '') + (r.helper || r.refund ? ' txt' : ''), text: r.helper ? T('kostenlos') : r.refund ? REFUND_SHORT[r.refund.state] : r.paidMs && r.open ? tf('{*} offen', euroTxt(r.open)) : (r.paidMs ? '✓ ' : '') + euroTxt(r.amount) }),
      el('span', { class: 'chev', 'aria-hidden': 'true', text: '›' })));
  const pick = isAdmin && canZusage(r) ? el('label', { class: 'reg-pick', title: T('Für Zusage oder Warteliste auswählen') }, el('input', { type: 'checkbox', 'aria-label': tf('Auswählen: {*}', (names[0] || r.ref)), checked: selRegs.has(r.id) ? true : null,
    onchange: e => { e.target.checked ? selRegs.add(r.id) : selRegs.delete(r.id); render(); } })) : null;
  d.append(el('div', { class: 'reg-body' },
    el('p', { class: 'help', style: 'margin:0', text: tf('angemeldet {*}', whenTxt(r.createdMs)) + (r.invited ? T(' · mit Einladung') : '') + (r.status !== 'confirmed' && r.statusMs !== r.createdMs ? tf(' · {*} seit {*}', midT(T(stTxt)), whenTxt(r.statusMs)) : '') + (pos ? tf(' · Platz {*} von {*}', pos, waiting().length) : '') }),
    el('div', { class: 'mail-line' }, el('p', { class: 'help', style: 'margin:0' }, el('a', { href: 'mailto:' + r.email, text: r.email }), r.inviteOk ? T(' · möchte Einladungen') : ''), editButton(r), mailButton(r),
      isAdmin ? el('button', { class: 'btn btn-ghost btn-sm', type: 'button', title: T('Auskunft über alle gespeicherten Daten: erst Vorschau, dann verschicken'), onclick: () => dataReport(r, r.email) }, mitIco(T('📄 Datenauskunft'))) : null),
    mailOpen && mailOpen.id === r.id ? mailComposer(r) : null,
    r.note ? el('div', { class: 'warn', text: '„' + r.note + '“' }) : null,
    el('div', { class: 'persons' }, r.persons.map(p => personRow(r, p))),
    el('div', { class: 'cols' },
      field(T('Orga-Bemerkung'), (() => { const t = el('textarea', { maxlength: 2000, rows: 2, value: r.orgaNote, placeholder: T('z. B. kommt mit Hund, reist später an') });
        t.addEventListener('change', () => act('orga/anmeldung/reg/' + r.id, { orgaNote: t.value }, T('Bemerkung gespeichert.'))); return t; })(),
        T('Steht nicht in „Meine Anmeldung“. Die Person kann sie aber über eine Datenauskunft lesen. Bitte schreib so, dass sie das darf, und nichts über andere Personen.')),
      el('div', { class: 'vw-sec' },
        isAdmin && r.persons.length ? helperSwitches(r) : null,
        !isAdmin && helpersOf(r) ? el('p', { class: 'help', text: (payOn() ? T('Helfer, ohne Kosten') : T('Helfer')) + ': ' + r.persons.filter(p => p.helper).map(fullName).join(', ') }) : null,
        !isAdmin || r.helper || !payOn() ? null : field(T('Betrag'), (() => { const i = el('input', { type: 'text', inputmode: 'decimal', value: r.amountOverride !== null ? euro(r.amountOverride) : '', placeholder: tf('{*} (berechnet)', euro(r.amountCalc)) });
          const w = el('div', { class: 'money' }, i);
          i.addEventListener('change', () => { const c = i.value.trim() === '' ? null : parseEuro(i.value); if (c === undefined || (i.value.trim() && c === null)) { needField(i, T('Betrag bitte wie „35,00“ eingeben.')); return; }
            act('orga/anmeldung/reg/' + r.id, { amountOverride: c, moneySeen: r.moneySeen }, c === null ? T('Wieder berechneter Betrag.') : T('Betrag festgesetzt.')); });
          return w; })(), T('Leer = berechneter Betrag. Für Helfer oben den Haken setzen.')),
        payOn() && r.payWayName && !r.helper ? el('p', { class: 'help', style: 'margin:0' }, T('Zahlungsart:'), ' ', el('b', { translate: 'no', text: T(r.payWayName) })) : null, // i18n-ok: Name vom Server
        (!r.helper || r.paidMs) && payOn() && (r.status === 'confirmed' || r.paidMs) ? el('label', { class: 'switch' }, el('span', null, el('b', { text: T('Bezahlt') }), el('small', { text: paying.has(r.id) ? T('Wird gespeichert …') : r.paidMs ? tf('seit {*}', new Date(r.paidMs).toLocaleDateString(window.CV?.locale || 'de-DE', { weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric', timeZone: list?.timeZone })) + (r.paidAmount !== null && r.paidAmount !== undefined ? ' · ' + euroTxt(r.paidAmount) : '') : tf('{*} · Verwendungszweck {*}', euroTxt(r.amount), r.ref) })),
          el('input', { type: 'checkbox', role: 'switch', 'aria-label': T('Bezahlt'), checked: paying.get(r.id) ?? !!r.paidMs, disabled: paying.has(r.id) ? true : null, onchange: e => setPaid(r, e.target.checked) })) : null,
        (!r.helper || r.paidMs) && payOn() && r.status === 'confirmed' ? partialPayment(r) : null,
        payOn() && r.status === 'confirmed' && r.paidMs && r.open ? el('div', { class: 'warn' }, el('p', { style: 'margin:0 0 8px', text: tf('Noch offen: {*}.', euroTxt(r.open)) }),
          el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: e => bookMoney(r, { paid: true, settle: true, openSeen: r.open }, tf('Nachzahlung vermerkt, eingegangen am {*}.', dayTxt(conToday())), e.currentTarget) }, T('Nachzahlung erhalten'))) : null,
        payOn() && r.status === 'confirmed' && r.over ? overBox(r) : null)),
    r.status === 'waitlist' && payOn() && r.paidMs && !r.refund ? el('div', { class: 'warn', text: tf('Steht auf der Warteliste, hat aber schon {*} bezahlt. Bitte nachrücken lassen oder das Geld zurückzahlen.', euroTxt(r.paidAmount ?? r.amount)) }) : null,
    r.refund ? refundBox(r) : null,
    returnedLines(r),
    billingLine(r),
    accessBox(r),
    el('div', { class: 'actions' }, statusButtons(r))));
  return el('div', { class: 'reg-row', 'data-id': r.id }, isAdmin ? pick || el('span') : null, sortable ? waitGrip(r, pos) : null, d); // Platz fürs Kästchen immer freihalten: alle Zeilen gleich breit
}
/** Rechnungsadresse: Stand und Knopf zum Eintragen oder Ändern (nur Admins, nur mit Modul „Rechnungen“). */
function billingLine(r) {
  if (!list.invoicing || r.status === 'cancelled') return null;
  const b = r.billing;
  return el('div', { class: 'mail-line bill-line' }, el('p', { class: 'help', style: 'margin:0' }, el('b', { text: T('Rechnungsadresse') + ': ' }), b ? el('span', { translate: 'no', text: [b.company, b.name, ...b.address.split('\n')].map(x => x.trim()).filter(Boolean).join(', ') }) : T('noch keine')),
    el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => billingDialog(r) }, b ? T('Ändern') : T('Eintragen')));
}
function billingDialog(r) {
  const p = r.persons[0], d = r.billing ? { ...r.billing } : { name: p ? fullName(p) : '', company: '', address: '', vatId: '', reference: '' };
  const inp = (key, max, o = {}) => el(o.multi ? 'textarea' : 'input', { type: o.multi ? null : 'text', rows: o.multi ? 3 : null, maxlength: max, placeholder: o.ph, value: d[key], oninput: e => { d[key] = e.target.value; } });
  const name = inp('name', 120), address = inp('address', 300, { multi: true, ph: T('Straße Nr.\nPLZ Ort\nLand') });
  const store = async (dlg, btn, billing, ok) => { btn.disabled = true; const res = await act('orga/anmeldung/reg/' + r.id, { billing }, ok); if (res) dlg.close(); else btn.disabled = false; };
  popup({ title: tf('Rechnungsadresse · {*}', r.ref), foot: dlg => [
    el('button', { class: 'btn btn-primary', type: 'button', onclick: e => {
      if (!d.name.trim() && !d.company.trim()) return needField(name, T('Bitte einen Namen oder eine Firma eintragen.'));
      if (!d.address.trim()) return needField(address, T('Bitte die Anschrift eintragen.'));
      store(dlg, e.currentTarget, d, T('Rechnungsadresse gespeichert.'));
    } }, T('Speichern')),
    r.billing ? el('button', { class: 'btn btn-ghost', type: 'button', onclick: e => store(dlg, e.currentTarget, null, T('Rechnungsadresse entfernt.')) }, T('Entfernen')) : null,
    el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => dlg.close() }, T('Abbrechen'))].filter(Boolean) },
  el('p', { class: 'help', text: T('Neue Rechnungen zu dieser Anmeldung übernehmen diese Angaben. Schon erstellte Rechnungen bleiben, wie sie sind. Die Person sieht die Adresse unter „Meine Anmeldung“.') }),
  field(T('Name'), name), field(T('Firma oder Verein'), inp('company', 120), null, T('optional')), field(T('Anschrift'), address), field(T('USt-IdNr. / VAT-Nr.'), inp('vatId', 30), null, T('optional')), field(T('Referenz (z. B. Bestellnummer)'), inp('reference', 60), null, T('optional')));
}
/** Pinnwand-Zugang (Konto): Stand und „Zugang schicken“ – sobald bestätigt und bezahlt (oder kostenlos). */
function accessBox(r) {
  const ok = r.status === 'confirmed' && (r.paidMs || r.amount === 0 || !payOn());
  if (!ok || !mods().konten) return null; // ohne Teilnehmer-Konten gibt es keinen Pinnwand-Zugang zu verschicken
  const acc = r.persons.filter(p => p.account);
  const missed = list.mailReady ? r.accessMissed || [] : [];
  const txt = missed.includes(r.email) ? '' : r.accessMs ? (list.mailReady ? tf('Zugang verschickt am {*}', whenTxt(r.accessMs)) : tf('Zugang erzeugt am {*}', whenTxt(r.accessMs)))
    : !list.mailReady ? T('Noch kein Zugang. Ohne Mailversand: „Zugang schicken“ zeigt die Links zum Weitergeben.')
    : r.accessLegacy ? T('Noch kein Zugang verschickt (Anmeldung von vor den Konten).') : T('Zugangs-Mail ist unterwegs (sonst gleich „Zugang schicken“).');
  const send = el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: async () => {
    if (r.accessMs && !confirm(tf('Zugangs-Mail noch einmal an {*} schicken? Wer kein Passwort hat, bekommt einen neuen Anmelde-Link (der alte gilt dann nicht mehr).', r.email))) return;
    send.disabled = true;
    try {
      const x = await api('orga/anmeldung/reg/' + r.id + '/zugang', {});
      if (x.mailed === false && x.people) { accessLinks = { id: r.id, people: x.people }; toast(T('Kein Mailversand eingerichtet. Die Links stehen unten zum Weitergeben.'), 6000); }
      else if (x.missed && x.missed.length) toast(tf('Die Zugangs-Mail an {*} ließ sich nicht verschicken. Bitte die Adresse prüfen.', x.missed.join(', ')), 8000);
      else toast(x.mailed ? tf('Zugang ist an {*} unterwegs.', r.email) : x.limit === false ? T('Gerade nicht verschickt, weil der Mailversand zurzeit gestört ist. Die App versucht es automatisch weiter.') : T('Gerade nicht verschickt, weil das Tageskontingent erreicht ist. Es geht automatisch weiter.'), 6000);
      await loadList(true);
    } catch (e) { toast(e.message, 6000); } finally { send.disabled = false; }
  } }, r.accessMs ? T('Zugang erneut schicken') : T('Zugang schicken'));
  const links = accessLinks && accessLinks.id === r.id ? el('div', { class: 'warn' }, el('b', { text: T('Zum Weitergeben (nur jetzt sichtbar):') }),
    el('ul', null, accessLinks.people.map(p => el('li', null, tf('{*}: „{*}“, Benutzername {*}', p.name, p.display, p.username) + (p.link ? ': ' + p.link : T(' (hat schon ein Passwort)')))))) : null;
  return el('div', { class: 'vw-sec', style: 'border-top:1px solid var(--border);padding-top:10px' },
    el('div', { class: 'cols', style: 'align-items:center' },
      el('div', null, el('b', { text: T('Pinnwand-Zugang') }), txt ? el('div', { class: 'help', text: txt }) : null,
        acc.length ? el('div', { class: 'help', text: acc.map(p => fullName(p) + ': ' + p.account.username + (p.account.hasPassword || p.account.used ? '' : T(' (noch nie angemeldet)'))).join(' · ') }) : null),
      el('div', null, send)),
    missed.length ? el('div', { class: 'err', role: 'note', text: tf('Die Zugangs-Mail an {*} ließ sich nicht verschicken. Stimmt die Adresse? Sobald sie berichtigt ist, geht der Zugang von selbst dorthin.', missed.join(', ')) }) : null,
    links);
}
let accessLinks = null;
function statusButtons(r) {
  const b = (t, cls, fn) => el('button', { class: 'btn btn-sm ' + cls, type: 'button', onclick: fn }, t);
  const set = (st, msg, ok) => () => { if (msg && !confirm(msg)) return; act('orga/anmeldung/reg/' + r.id, { status: st }, ok); };
  const who = r.persons[0] ? fullName(r.persons[0]) : r.ref, rooms = r.persons.some(p => p.stay === 'night') ? ' ' + T('Zimmer werden frei.') : '';
  const paidNote = r.paidMs && r.paidAmount ? '\n\n' + tf('Bezahlt sind schon {*}.', euroTxt(r.paidAmount)) : '', quiet = list.mailReady ? '\n\n' + T('Es geht keine Mail raus. Sag am besten selbst Bescheid, zum Beispiel über „Mail schreiben“.') : '';
  /** Nachrücken: Platzwarnung schon in der Rückfrage, nicht erst nach der Mail. */
  const promoteNow = msg => async () => {
    const pv = await capacityPreviewFor([r]).catch(() => []);
    if (!confirm((pv.length ? tf('Achtung: {*}', pv.join(' ')) + '\n\n' : '') + msg)) return;
    act('orga/anmeldung/reg/' + r.id, { status: 'confirmed' }, x => x.mailed ? T('Nachgerückt. Mail ist raus.') : T('Nachgerückt. (Keine Mail: Mailversand nicht eingerichtet.)'));
  };
  const promote = b(T('Nachrücken lassen'), 'btn-primary', promoteNow(tf('{*} ({*}) nachrücken lassen? {*} einen Platz; {*} bekommt eine Mail.', who, r.ref, r.persons.length + (r.persons.length === 1 ? T(' Person bekommt') : T(' Personen bekommen')), r.email)));
  const del = b(T('Löschen'), 'btn-ghost danger-link', () => {
    const n = prompt(tf('Anmeldung {*} löschen (z. B. Spam)? Sie bleibt 30 Tage im Papierkorb. Zur Bestätigung die Nummer eingeben: {*}', r.ref, r.refNo));
    if (n === null) return; act('orga/anmeldung/reg/' + r.id + '/delete', { confirm: n.trim() }, T('Gelöscht. Unter „Papierkorb“ holst du sie zurück.')).then(x => { if (x) { trash = null; render(); } });
  });
  const cancel = b(T('Stornieren'), 'btn-ghost', set('cancelled', tf('Anmeldung {*} ({*}) stornieren?', r.ref, who) + rooms + paidNote + quiet, T('Storniert.')));
  if (!isAdmin) return [r.status === 'pending' ? el('span', { class: 'help', text: T('Zusage oder Warteliste vergeben die Admins.') }) : null, r.status !== 'cancelled' ? cancel : null, del];
  if (r.status === 'pending') return [b(T('Zusagen …'), 'btn-primary', () => decideDialog('zusage', [r])), b(T('Auf Warteliste …'), 'btn-soft', () => decideDialog('warteliste', [r])), cancel, del];
  if (r.status === 'confirmed') return [b(T('Auf Warteliste'), 'btn-ghost', set('waitlist', tf('{*} auf die Warteliste setzen?', who) + rooms + paidNote + quiet, T('Auf der Warteliste.'))), cancel, del];
  if (r.status === 'waitlist') return [promote, b(T('Ghosten'), 'btn-ghost', set('ghost', T('Ghosten? Die Person sieht weiter „Warteliste“, rückt aber nie nach und zählt nicht mit.'), T('Geghostet.'))), cancel, del];
  if (r.status === 'ghost') return [b(T('Zurück auf Warteliste'), 'btn-soft', set('waitlist', null, T('Wieder auf der Warteliste.'))), promote, cancel, del];
  return [b(T('Wieder auf Warteliste'), 'btn-soft', set('waitlist', null, T('Wieder auf der Warteliste.'))), del];
}
function roomSelect(p, label) {
  const sel = el('select', { 'aria-label': label || tf('Zimmer für {*}', fullName(p)) }, el('option', { value: '' }, T('– kein Zimmer –')));
  for (const t of list.lodgingTypes) {
    const g = el('optgroup', { label: t.name + (t.id === p.lodgingTypeId ? T(' (gebucht)') : '') });
    for (const r of t.rooms) {
      const std = r.beds ?? t.beds, max = r.maxBeds ?? std, full = r.used >= max && r.id !== p.lodgingId;
      g.append(el('option', { value: r.id, selected: r.id === p.lodgingId ? true : null, disabled: full ? true : null },
        r.label + ' (' + r.used + '/' + std + (max > std ? tf(', bis {*}', max) : '') + ')' + (full ? T(' voll') : r.used >= std && r.id !== p.lodgingId ? T(', Normalbelegung voll, Zusatzbett') : '')));
    }
    if (t.rooms.length) sel.append(g);
  }
  sel.addEventListener('change', () => act('orga/anmeldung/person/' + p.id + '/zimmer', { lodgingId: sel.value || null }, sel.value ? T('Zimmer zugewiesen.') : T('Zimmer freigegeben.')));
  return sel;
}
/** Admins: Allergie-Angabe berichtigen (public/allergie-aendern.js). */
const allergyEdit = p => el('button', { class: 'btn btn-ghost btn-sm', type: 'button', 'aria-label': tf('Allergie-Angabe von {*} ändern', fullName(p)), onclick: () => changeAllergy({ el, api, popup, toast, help }, { name: fullName(p), text: p.allergies, ref: { kind: 'reg', id: p.id } }, () => loadList(true)) }, T('Ändern'));
function personRow(r, p) {
  const bits = [p.stay === 'night' ? (p.typeName || T('Übernachtung')) + ' · ' + nightsTxt(p.days) : tf('Tagesgast · {*}', p.days.map(fmtDate).join(', ')),
    p.meals ? T('Essen') + (DIET[p.diet] ? ' ' + T(DIET[p.diet]) : '') : T('ohne Essen')];
  if (p.stay === 'night') bits.push(p.gender ? GENDER[p.gender] : list && list.askGender === false ? '' : T('Geschlecht fehlt'), SMOKER[p.smoker] || '');
  if (p.tariffLabel) bits.push(tf('Tarif: {*}', p.tariffLabel));
  if (p.helper) bits.push(payOn() ? T('Helfer · kostenlos') : T('Helfer'));
  return el('div', { class: 'per' },
    el('div', { class: 'per-h' }, el('b', { text: fullName(p) }), p.email ? el('small', { text: p.email }) : null),
    el('div', { class: 'help', text: bits.filter(Boolean).join(' · ') }),
    hasAllergy(p) ? el('div', { class: 'allergy-box' }, el('b', { text: T('🌾 Allergie: ') }), el('span', { translate: 'no', text: p.allergies }),
      isAdmin ? [' ', allergyEdit(p), ' ', el('button', { class: 'btn btn-ghost btn-sm danger-link', type: 'button', text: T('Löschen'), onclick: () => {
        if (!confirm(tf('Allergie-Angabe von {*} löschen?\n\n„{*}“\n\nNur für offensichtlich falsche oder Spaß-Einträge. Die Küche sieht sie danach nicht mehr.', fullName(p), p.allergies))) return;
        act('orga/kueche/allergie-loeschen', { kind: 'reg', id: p.id }, T('Allergie-Angabe gelöscht.'));
      } })] : null) : isAdmin && p.allergies ? el('div', { class: 'help' }, T('Allergien: '), el('span', { translate: 'no', text: '„' + p.allergies + '“' }), ' ' + T('(zählt als keine)') + ' ', allergyEdit(p)) : null,
    p.roommateWish ? el('div', { class: 'help' }, el('b', { text: T('Zimmerwunsch: ') }), p.roommateWish) : null,
    splitLine(r, p),
    p.minor ? el('div', { class: 'help' }, el('span', { class: 'badge draft', text: T('unter 18') }), T(' Aufsicht: '), el('b', { text: p.guardian })) : null,
    r.status === 'confirmed' ? boardLine(p) : null,
    r.status === 'confirmed' ? el('div', { class: 'per-tools' },
      p.stay === 'night' ? roomSelect(p) : null) : null,
    r.status !== 'cancelled' ? factsLine(p) : null,
    r.status !== 'cancelled' ? mealAnswerLine(p) : null);
}
/** Zimmeraufteilung innerhalb der Anmeldung: „zusammen mit Max; getrennt von Lea“ */
const splitText = (reg, p) => roomSplitText(reg.persons, p, x => (reg.persons.filter(y => y.firstName === x.firstName).length > 1 ? fullName(x) : x.firstName));
function splitLine(reg, p) {
  const text = splitText(reg, p);
  return text ? el('div', { class: 'help' }, el('b', { text: T('Zimmeraufteilung: ') }), el('span', { translate: 'no', text })) : null;
}
/** Essensfrage bei der Anmeldung: Antworten je Mahlzeit; die Orga darf jederzeit ändern oder nachtragen. */
function mealAnswerLine(p) {
  const qs = list.mealQuestions || [];
  if (!qs.length) return null;
  const here = new Set(p.stay === 'night' ? [...p.days, ...p.days.map(plus1)] : p.days), a = p.mealAnswers || {};
  const rows = qs.flatMap(q => q.slots.filter(sl => here.has(sl.day) || sl.id in a).map(sl => [q, sl]));
  if (!rows.length) return null;
  return el('div', { class: 'per-tools' }, rows.map(([q, sl]) => {
    const v = sl.id in a ? String(a[sl.id]) : '';
    return el('label', { class: 'help meal-ans' }, el('span', null, ico('essen'), ' ' + sl.label + (q.active ? '' : T(' (Frage aus)')) + ':'),
      el('select', { 'aria-label': tf('{*} für {*}', sl.label, fullName(p)), onchange: e => act('orga/anmeldung/person/' + p.id + '/essen', { slotId: sl.id, value: e.target.value === '' ? null : e.target.value === 'true' }, T('Gespeichert.')) },
        [['', T('keine Angabe')], ['true', T('isst mit')], ['false', T('isst nicht mit')]].map(([k, t]) => el('option', { value: k, selected: k === v ? true : null, text: t }))));
  }));
}
const GENDER = { w: T('weiblich'), m: T('männlich'), d: T('divers') }, SMOKER = { nein: T('Nichtraucher'), ja: T('Raucher') };
/** Kurz für Zimmerplan und Vorschlag: ♀️ ♂️ ⚧️ (? = keine Angabe); beim Rauchen steht nur, wer raucht – das ist die Ausnahme, auf die es ankommt. */
const GENDER_SIGN = { w: '♀️', m: '♂️', d: '⚧️' };
const factsShort = p => p.stay !== 'night' ? '' : [GENDER_SIGN[p.gender] || '?', p.smoker === 'ja' ? T('raucht') : ''].filter(Boolean).join(' · ');
/** Geschlecht und Rauchen (bei Übernachtung) und den Tarif von Hand nachtragen oder ändern (z. B. ältere Anmeldungen ohne Angabe). */
function factsLine(p) {
  const pick = (label, opts, val, key) => el('select', { 'aria-label': tf('{*} von {*}', label, fullName(p)), onchange: e => act('orga/anmeldung/person/' + p.id + '/angaben', { [key]: e.target.value }, tf('{*} gespeichert.', label)) },
    opts.map(([v, t]) => el('option', { value: v, selected: v === val ? true : null, text: t })));
  return el('div', { class: 'per-tools' },
    // Fragt die Con etwas nicht ab, gibt es hier nur noch „löschen“ für schon gespeicherte Angaben
    p.stay === 'night' && (list.askGender !== false || p.gender) ? pick(T('Geschlecht'), [['', list.askGender === false ? T('– Geschlecht löschen –') : T('– Geschlecht –')]].concat(list.askGender === false ? [[p.gender, GENDER[p.gender]]] : [['w', T('weiblich')], ['m', T('männlich')]].concat(list.genderDiverse || p.gender === 'd' ? [['d', T('divers')]] : [])), p.gender || '', 'gender') : null,
    p.stay === 'night' && (list.askSmoker !== false || p.smoker) ? pick(T('Rauchen'), [['', list.askSmoker === false ? T('Rauchen: Angabe löschen') : T('Rauchen: keine Angabe')]].concat(list.askSmoker === false ? [[p.smoker, SMOKER[p.smoker]]] : [['nein' /* i18n-ok: Wert */, T('Nichtraucher')], ['ja' /* i18n-ok: Wert */, T('Raucher')]]), p.smoker || '', 'smoker') : null,
    isAdmin && ((list.tariffs || []).length || p.tariffId) ? el('select', { 'aria-label': tf('Tarif von {*}', fullName(p)), onchange: e => act('orga/anmeldung/person/' + p.id + '/angaben', { tariffId: e.target.value },
        r => r && r.fixed ? tf('Tarif gespeichert. Der Betrag ist von Hand festgelegt und bleibt {*}.', r.amountText) : r && r.changed ? tf('Tarif gespeichert. Betrag der Anmeldung jetzt {*}.', r.amountText) : T('Tarif gespeichert.')) },
      [['', T('Tarif: Normalpreis')]].concat((list.tariffs || []).map(t => [t.id, tf('Tarif: {*} ({*})', t.label, t.effect)]), p.tariffId && !(list.tariffs || []).some(t => t.id === p.tariffId) ? [[p.tariffId, tf('Tarif: {*}', p.tariffLabel)]] : [])
        .map(([v, t]) => el('option', { value: v, selected: v === (p.tariffId || '') ? true : null, text: t }))) : null);
}

/** Pinnwand-Verknüpfung einer angemeldeten Person: Name auf der Pinnwand, von Hand verknüpfen oder lösen. */
function boardLine(p) {
  const taken = new Set(list.registrations.flatMap(r => r.persons.map(x => x.boardId)).filter(Boolean));
  const sel = el('select', { 'aria-label': tf('Pinnwand-Person für {*}', fullName(p)), onchange: e => {
    const v = e.target.value, b = boardPeople.find(x => x.id === v);
    if (v && !confirm(tf('{*} mit „{*}“ verknüpfen?\n\nWer den persönlichen Anmelde-Link hat, kann sich danach ohne PIN als „{*}“ auf der Pinnwand anmelden. Bitte nur die richtige Person wählen.', fullName(p), b ? b.name : '?', b ? b.name : '?'))) { render(); return; }
    act('orga/anmeldung/person/' + p.id + '/pinnwand', { personId: v || null }, v ? T('Verknüpft.') : T('Verknüpfung gelöst.'));
  } },
    el('option', { value: '', text: p.board ? T('– Verknüpfung lösen –') : T('Mit Pinnwand-Person verknüpfen …') }),
    boardPeople.filter(b => b.id === p.boardId || !taken.has(b.id)).map(b => el('option', { value: b.id, selected: b.id === p.boardId ? true : null, text: b.name + (b.nickname ? ' (' + b.nickname + ')' : '') })));
  return el('div', { class: 'per-tools' },
    el('span', { class: 'badge ' + (p.board ? 'active' : ''), text: p.board ? tf('Pinnwand: {*}', p.board) : T('Nicht auf der Pinnwand') }), sel);
}

/* Zimmerplan */
/* Zimmerplan: von Hand zuweisen – oder „Automatisch zuordnen“: Vorschlag ansehen, ändern, übernehmen */
let roomProp = null;
/** Hinweise zu einem Zimmer: raucht mit Nichtraucher zusammen, Zimmeraufteilung der Anmeldung nicht eingehalten, Minderjährige getrennt von ihrer Aufsicht. Nur Hinweise – entscheiden tut die Orga. */
function roomNotes(inside, all) {
  const out = [], smoke = inside.filter(p => p.smoker === 'ja'), not = inside.filter(p => p.smoker === 'nein');
  if (smoke.length && not.length) out.push(T('Raucher und Nichtraucher zusammen'));
  // Kind mit Aufsichtsperson aus derselben Anmeldung: Es gilt die Angabe der Aufsicht, die beiden gehören ohnehin zusammen
  const group = x => { const g = x.minor && fold(x.guardian || '').trim(), head = g && all.find(y => y.reg.id === x.reg.id && !y.minor && fold(fullName(y)) === g); return (head || x).roomGroup || 0; };
  for (const p of inside.filter(group)) {
    const mates = all.filter(x => x.id !== p.id && x.reg.id === p.reg.id && group(x));
    const away = p.minor ? [] : mates.filter(x => !x.minor && group(x) === group(p) && x.lodgingId && x.lodgingId !== p.lodgingId);
    if (away.length) out.push(tf('{*} möchte mit {*} in ein Zimmer', p.firstName, nameList(away.map(x => x.firstName))));
    for (const q of mates.filter(x => group(x) !== group(p) && x.lodgingId === p.lodgingId && inside.indexOf(p) < inside.findIndex(y => y.id === x.id)))
      out.push(tf('{*} und {*} möchten getrennte Zimmer', p.firstName, q.firstName));
  }
  for (const p of inside.filter(x => x.minor && x.guardian)) {
    const g = fold(p.guardian).trim(), who = all.find(x => x.id !== p.id && fold(fullName(x)) === g);
    if (who && who.lodgingId !== p.lodgingId) out.push(tf('{*} ist unter 18, die Aufsicht ({*}) schläft woanders', p.firstName, fullName(who)));
  }
  return out;
}
function secRoomPlan() {
  if (!list) return loading();
  const people = list.registrations.filter(r => r.status === 'confirmed').flatMap(r => r.persons.map(p => ({ ...p, reg: r }))).filter(p => p.stay === 'night');
  const inRoom = id => people.filter(p => p.lodgingId === id);
  const without = people.filter(p => !p.lodgingId);
  if (!list.lodgingTypes.length) return el('div', { class: 'card' }, el('p', { class: 'help', text: T('Noch keine Zimmerarten. Lege sie erst unter „Übernachtung & Zimmer“ an.') }), isAdmin ? toRooms() : null);
  const beds = r => r.beds ?? 2, maxOf = r => r.maxBeds ?? beds(r);
  return el('div', { class: 'vw-sec' },
    roomProp ? proposalCard(people) : without.length ? el('div', { class: 'card vw-sec' },
      el('div', { class: 'decide-h' }, el('b', { text: T('Automatisch zuordnen') }),
        el('button', { class: 'btn btn-primary', type: 'button', onclick: async e => {
          e.target.disabled = true;
          try { roomProp = await api('orga/anmeldung/zimmer-vorschlag'); if (!roomProp.proposal.length && !roomProp.open.length) { roomProp = null; toast(T('Nichts zuzuordnen.')); } render(); }
          catch (x) { toast(x.message, 6000); e.target.disabled = false; }
        } }, tf('Vorschlag machen ({*})', without.length))),
      help(tf('Ordnet alle ohne Zimmer zu. Die gewünschte Aufteilung innerhalb einer Anmeldung geht vor, getrennt gewünschte Personen kommen nie automatisch zusammen. Sonst: Personen derselben Anmeldung und gewünschte Zimmerpartner zusammen, {*}, zu schon eingeteilten Wunschpartnern. {*} Gespeichert wird erst, wenn du den Vorschlag übernimmst. Vorher kannst du jede Zuordnung ändern.',
        T(list.roomChoice ? 'in die gebuchte Zimmerart' : 'in irgendein freies Zimmer'),
        list.askGender === false
          ? tf('Alle anderen kommen in freie Betten. Diese Con fragt das Geschlecht nicht ab, Personen ohne Angabe können also gemischt zusammenkommen. Bitte den Vorschlag prüfen.{*}', list.askSmoker === false ? '' : T(' Möglichst Nichtraucher zu Nichtrauchern.'))
          : T('Alle anderen nach Geschlecht (nie gemischt) und möglichst nach Rauchen.'))),
      help(T('Zeichen: ♀️ weiblich, ♂️ männlich, ⚧️ divers, ? keine Angabe. „raucht“ steht nur bei Raucherinnen und Rauchern.'))) : null,
    without.length ? el('div', { class: 'card vw-sec' }, el('h3', { text: tf('Noch ohne Zimmer ({*})', without.length) }),
      el('div', { class: 'persons' }, without.map(p => el('div', { class: 'per' },
        el('div', { class: 'per-h' }, el('b', { text: fullName(p) }), el('small', { text: p.reg.ref + (p.typeName ? ' · ' + p.typeName : '') + ' · ' + nightsTxt(p.days) + ' · ' + factsShort(p) })),
        p.roommateWish ? el('div', { class: 'help' }, el('b', { text: T('Wunsch: ') }), p.roommateWish) : null,
        splitLine(p.reg, p),
        el('div', { class: 'per-tools' }, roomSelect(p)))))) : el('div', { class: 'banner-ok', text: people.length ? T('Alle Übernachtungsgäste haben ein Zimmer.') : T('Noch keine bestätigten Übernachtungsgäste.') }),
    ...list.lodgingTypes.map(t => el('div', { class: 'card vw-sec' },
      el('h3', { text: tf('{*} · {*} von {*} belegt', t.name, (t.rooms.reduce((a, r) => a + r.used, 0)), pluralT(t.rooms.reduce((a, r) => a + beds(r), 0), 'Platz', 'Plätzen')) }),
      t.rooms.some(r => maxOf(r) > beds(r)) ? help(tf('Belegung {*} je Zimmer. Von Hand kannst du mehr eintragen, bis zur Bettenzahl (z. B. „2/2, bis 5“).', t.beds)) : null,
      el('div', { class: 'room-grid' }, t.rooms.map(r => el('div', { class: 'room-box' + (r.used >= maxOf(r) ? ' full' : r.used > beds(r) ? ' over' : '') },
        el('div', { class: 'room-box-h' }, el('b', { text: r.label }), el('small', { text: r.used + '/' + beds(r) + (maxOf(r) > beds(r) ? tf(', bis {*}', maxOf(r)) : '') })),
        r.used > beds(r) ? el('small', { class: 'over-note', text: T('über der Belegung') }) : null,
        ...roomNotes(inRoom(r.id), people).map(x => el('small', { class: 'over-note', text: x })),
        inRoom(r.id).map(p => el('div', { class: 'occ-row' }, el('span', { text: fullName(p) + ' · ' + factsShort(p) }),
          el('button', { class: 'x-btn', type: 'button', 'aria-label': tf('{*} aus {*} nehmen', fullName(p), r.label), text: '✕',
            onclick: () => act('orga/anmeldung/person/' + p.id + '/zimmer', { lodgingId: null }, T('Zimmer freigegeben.')) }))),
        r.used < maxOf(r) && without.length ? (() => {
          const sel = el('select', { 'aria-label': tf('Person in {*} einziehen', r.label) }, el('option', { value: '' }, T('+ Person …')),
            without.slice().sort((a, b) => (b.lodgingTypeId === t.id) - (a.lodgingTypeId === t.id)).map(p => el('option', { value: p.id }, fullName(p) + (!p.lodgingTypeId || p.lodgingTypeId === t.id ? '' : ' (' + (p.typeName || T('andere Art')) + ')'))));
          sel.addEventListener('change', () => { if (sel.value) act('orga/anmeldung/person/' + sel.value + '/zimmer', { lodgingId: r.id }, T('Zimmer zugewiesen.')); });
          return sel;
        })() : null))))));
}
/** Vorschlag ansehen und ändern: je Person ein Zimmer (mit Belegung inkl. Vorschlag), dann alles auf einmal übernehmen. */
function proposalCard(people) {
  const P = roomProp, byId = new Map(people.map(p => [p.id, p]));
  const rooms = list.lodgingTypes.flatMap(t => t.rooms.map(r => ({ ...r, typeId: t.id, typeName: t.name })));
  const load = id => rooms.find(r => r.id === id).used + P.proposal.filter(x => x.lodgingId === id).length;
  const std = r => r.beds ?? 2, max = r => r.maxBeds ?? std(r);
  const over = rooms.filter(r => load(r.id) > max(r)), above = rooms.filter(r => load(r.id) > std(r) && load(r.id) <= max(r));
  const row = x => {
    const p = byId.get(x.personId); if (!p) return null;
    const sel = el('select', { 'aria-label': tf('Zimmer für {*}', fullName(p)), onchange: e => { x.lodgingId = e.target.value || null; x.reason = T('von dir geändert'); render(); } },
      el('option', { value: '', text: T('– kein Zimmer –') }),
      list.lodgingTypes.map(t => el('optgroup', { translate: 'no', label: t.name + (p.lodgingTypeId === t.id ? ' ' + T('(gebucht)') : '') },
        t.rooms.map(r => el('option', { value: r.id, selected: r.id === x.lodgingId ? true : null, text: r.label + ' (' + load(r.id) + '/' + std(r) + (max(r) > std(r) ? tf(', bis {*}', max(r)) : '') + ')' })))));
    return el('div', { class: 'prop-row' },
      el('div', null, el('b', { text: fullName(p) }), el('small', { text: p.reg.ref + ' · ' + factsShort(p) + (p.typeName ? ' · ' + p.typeName : '') + (p.roommateWish ? tf(' · Wunsch: {*}', p.roommateWish) : '') + (x.reason && !(p.roommateWish && /^Wunsch: /.test(x.reason)) ? ' · ' + x.reason : p.roommateWish && /^Wunsch: /.test(x.reason || '') ? ' ✓' : '') }),
        [T('gemeinsames Zimmer gewünscht'), tf('getrennt von {*}', '').trim()].some(t => (x.reason || '').includes(t)) ? null : splitLine(p.reg, p)), sel);
  };
  const apply = el('button', { class: 'btn btn-primary', type: 'button', disabled: over.length ? true : null, onclick: async () => {
    apply.disabled = true;
    try { const r = await api('orga/anmeldung/zimmer-zuweisen', { assignments: P.proposal.map(x => ({ personId: x.personId, lodgingId: x.lodgingId })) });
      roomProp = null; toast(tf('{*} übernommen.', pluralT(r.changed, 'Zuordnung', 'Zuordnungen'))); await loadList(true); }
    catch (e) { toast(e.message, 8000); apply.disabled = false; }
  } }, tf('Vorschlag übernehmen ({*})', (P.proposal.filter(x => x.lodgingId).length)));
  return el('div', { class: 'card vw-sec prop' },
    el('h3', { text: T('Vorschlag: Zimmer zuordnen') }),
    help(T('Noch nichts gespeichert. Prüfe die Zuordnungen, ändere sie bei Bedarf und übernimm sie dann auf einmal. In Klammern: belegt/Belegung mit diesem Vorschlag (und „bis“ = Betten, falls mehr gehen).')),
    over.length ? el('div', { class: 'warn', text: tf('Zu voll: {*}. Bitte verteile um.', over.map(r => tf('{*} ({*} von {*})', r.label, load(r.id), pluralT(max(r), 'Bett', 'Betten'))).join(', ')) }) : null,
    above.length ? el('p', { class: 'help', text: tf('Über der üblichen Belegung (geht, die Betten reichen): {*}.', above.map(r => tf('{*} ({*} statt {*})', r.label, load(r.id), std(r))).join(', ')) }) : null,
    el('div', null, P.proposal.map(row)),
    P.open.length ? el('div', { class: 'warn' }, el('b', { text: tf('Kein Platz gefunden ({*}): ', P.open.length) }),
      tf('{*}. Mehr Zimmer anlegen oder von Hand zuweisen.', P.open.map(o => { const p = byId.get(o.personId); return p ? fullName(p) + ' – ' + T(o.reason) : ''; }).filter(Boolean).join('; '))) : null,
    el('div', { class: 'actions' }, apply, el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { roomProp = null; render(); } }, T('Verwerfen'))));
}

/* Export & Druck */
async function downloadCsv() {
  try {
    const res = await fetch(API + 'orga/anmeldung/csv', { headers: { authorization: 'Bearer ' + token() /* i18n-ok: Kopfzeile */ } });
    if (!res.ok) throw new Error(tf('Export ging nicht ({*}).', res.status));
    const url = URL.createObjectURL(await res.blob()), a = el('a', { href: url, download: 'anmeldungen-' + SLUG + '.csv' });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  } catch (e) { toast(e.message, 6000); }
}
const escH = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** Druckansicht in neuem Fenster – „Drucken › Als PDF sichern“ geht so auf PC, iPad und Handy. */
function printList(title, head, rows, o = {}) {
  const w = window.open('', '_blank');
  if (!w) { toast(T('Bitte Pop-ups für diese Seite erlauben.'), 6000); return; }
  const stamp = clk(new Date().toLocaleString((window.CV?.locale || 'de-DE'), { timeZone: list.timeZone, day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }));
  w.document.write('<!doctype html><html lang="' + htmlLang() + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + escH(title) + '</title><style>' + /* i18n-ok: Druckseite */
    '@page{size:' + PAPER.size + ' landscape;margin:12mm 12mm 14mm;' + pageFootCss(tf('{*} · {*} · Stand {*}', list.conName, title, stamp)) + '}body{font:11pt/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#111;margin:16px}h1{font-size:17pt;margin:0 0 2px}p{margin:0 0 12px;color:#555;font-size:9.5pt}' +
    'table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:6px 7px;text-align:left;vertical-align:top}th{background:#eee;font-size:9.5pt}tr{break-inside:avoid}td.box{width:16mm;text-align:center;font-size:14pt}' +
    '.head{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap;margin:0 0 12px}.head p{margin:0}.legend{font-size:9pt;color:#333;border:1px solid #bbb;border-radius:4px;padding:2px 7px;white-space:nowrap}' +
    'tr.grp{break-after:avoid}tr.grp th{background:#ddd;font-size:10.5pt;text-align:left;padding:6px 7px}body.compact{font-size:9.5pt}body.compact th,body.compact td{padding:4px 5px}body.compact td.box{width:11mm;font-size:13pt}td.na{text-align:center;color:#999}thead{display:table-header-group}' +
    '.noprint{margin:0 0 12px}@media print{.noprint{display:none}body{margin:0}}button{font:inherit;padding:8px 14px}</style></head><body>' +
    tH('<div class="noprint"><script src="/druckseite.js" defer></script><button data-drucken>Drucken / als PDF sichern</button> <span style="font-size:12px;color:#555">{*} quer. Zeigt der Druckdialog hochkant (z. B. Safari am iPad), dort „Querformat“ wählen.</span></div>', PAPER.size) + '<h1>' + escH(title) + '</h1>' +
    tH('<div class="head"><p>{*} · Stand {*} · {*}</p>', list.conName, stamp, pluralT(o.count ?? rows.length, 'Eintrag', 'Einträge')) + (o.legend ? '<span class="legend">' + escH(o.legend) + '</span>' : '') + '</div>' +
    '<table><thead><tr>' + head.map(h => '<th>' + escH(h) + '</th>').join('') + '</tr></thead><tbody>' +
    rows.map(r => r.group ? '<tr class="grp"><th colspan="' + head.length + '">' + escH(r.group) + '</th></tr>'
      : '<tr>' + r.map(c => c === '☐' ? '<td class="box">☐</td>' : c === '–' ? '<td class="na">–</td>' : '<td>' + escH(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table></body></html>');
  if (o.compact) w.document.body.classList.add('compact');
  w.document.close(); w.focus();
  setTimeout(() => { try { w.print(); } catch { /* Knopf im Fenster */ } }, 300);
}
const sortName = (a, b) => (a.lastName + ' ' + a.firstName).localeCompare(b.lastName + ' ' + b.firstName, 'de');
/** „2026-12-27 12:00“ → „27.12.2026, 12:00“ (Englisch: 27 Dec 2026, 12:00) */
const dateClock = v => { const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(String(v || '')); return m ? new Date(m[1] + 'T12:00:00Z').toLocaleDateString(window.CV?.locale || 'de-DE', window.CV?.lang === 'en' ? { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' } : { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }) + ', ' + m[2] : String(v || ''); };
const lastFirst = p => p.lastName + ', ' + p.firstName + (p.nickname ? ' (' + p.nickname + ')' : '') + (p.minor ? tf(', U18, Aufsicht: {*}', p.guardian) : '');
function keyList(byRoom) {
  const people = list.registrations.filter(r => r.status === 'confirmed').flatMap(r => r.persons).filter(p => p.stay === 'night');
  const rows = people.slice().sort(byRoom ? (a, b) => (a.roomLabel || '~').localeCompare(b.roomLabel || '~', 'de', { numeric: true }) || sortName(a, b) : sortName)
    .map(p => byRoom ? [p.roomLabel || T('– noch kein Zimmer –'), lastFirst(p), nightsTxt(p.days), '☐', '☐'] : [lastFirst(p), p.roomLabel || T('– noch kein Zimmer –'), nightsTxt(p.days), '☐', '☐']);
  printList(byRoom ? T('Schlüsselausgabe nach Zimmer') : T('Schlüsselausgabe'), byRoom ? [T('Zimmer'), T('Name'), T('Nächte'), T('Schlüssel aus'), T('zurück')] : [T('Name'), T('Zimmer'), T('Nächte'), T('Schlüssel aus'), T('zurück')], rows);
}
/** Alles auf einem Blatt: Teilnehmende, Check-in, Schlüsselausgabe und Essen. Tagesgäste bekommen keine Schlüssel-Kästchen.
 *  sort: 'name' | 'room' | 'arrival' (nach Anreisetag gruppiert – für den Check-in). */
/* Ankunft (bei Con-Beginn): alle bestätigten Personen alphabetisch, „angekommen“ abhaken, zugewiesenes Zimmer */
let arrQuery = '', arrFilter = 'all';
function secArrival() {
  if (!list) return loading();
  const all = list.registrations.filter(r => r.status === 'confirmed').flatMap(r => r.persons.map(p => ({ ...p, reg: r }))).sort(sortName);
  const nAll = list.nights.length, q = arrQuery.trim().toLowerCase();
  const shown = all.filter(p => (!q || fold(fullName(p) + ' ' + (p.nickname || '') + ' ' + (p.roomLabel || '')).includes(fold(q))));
  // Tag in der Zeitzone der Con: Wer erst später kommt oder schon wieder weg ist, fehlt nicht
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: list.timeZone });
  const state = p => (p.checkedInMs ? 'here' : arrivalState(p, today));
  const row = p => {
    const night = p.stay === 'night';
    const cb = el('input', { type: 'checkbox', checked: !!p.checkedInMs, 'aria-label': tf('{*} ist angekommen', fullName(p)), onchange: e => act('orga/anmeldung/person/' + p.id + '/checkin', { in: e.target.checked }, e.target.checked ? tf('{*} ist da.', fullName(p)) : T('Ankunft zurückgenommen.')) });
    return el('label', { class: 'arr-row' + (p.checkedInMs ? ' here' : '') }, cb,
      el('span', { class: 'arr-name' }, el('b', { text: lastFirst(p) }),
        hasAllergy(p) ? el('span', { class: 'allergy-tag', title: p.allergies, text: T('🌾 Allergie!') }) : null,
        el('small', { class: 'arr-sub', text: (state(p) === 'later' ? tf('kommt {*}', fmtDate(p.days.slice().sort()[0])) + ' · ' : '') + (night ? (nAll > 1 && p.days.length === nAll ? tf('alle {*} Nächte', nAll) : nightsTxt(p.days)) : tf('Tagesgast · {*}', p.days.map(d => fmtDate(d).split(',')[0]).join(', '))) + (p.helper ? T(' · Helfer') : !p.reg.paidMs && p.reg.amount > 0 ? T(' · noch nicht bezahlt') : '') })),
      el('span', { class: 'arr-room' + (night && !p.roomLabel ? ' missing' : ''), text: night ? (p.roomLabel || T('kein Zimmer')) : '–' }));
  };
  // Wer heute fehlt, steht oben; darunter Spätere und Vorbeie, dann wer da ist. Leere Gruppen fallen weg.
  const of = (rows, id) => rows.filter(p => state(p) === id);
  const groups = [['due', n => tf('Fehlen noch ({*})', n)], ['later', n => tf('Kommen später ({*})', n)], ['past', n => tf('Zeitraum schon vorbei ({*})', n)], ['here', n => tf('Angekommen ({*} von {*})', n, all.length)]]
    .filter(([id]) => arrFilter === 'all' || (arrFilter === 'here') === (id === 'here'))
    .flatMap(([id, title]) => { const rows = of(shown, id); return rows.length ? [el('h3', { class: 'list-h', text: title(rows.length) }), el('div', { class: 'arr-list' }, rows.map(row))] : []; });
  const nHere = of(all, 'here').length, nDue = of(all, 'due').length, nLater = of(all, 'later').length;
  const none = q ? T('Niemand passt zur Suche.') : arrFilter === 'here' ? T('Noch niemand angekommen.') : T('Alle sind da.');
  return el('div', { class: 'vw-sec' },
    el('div', { class: 'reg-tools' },
      el('input', { type: 'search', id: 'arr-q', placeholder: T('Name oder Zimmer'), value: arrQuery, 'aria-label': T('Ankunft durchsuchen'), oninput: e => { arrQuery = e.target.value; render(); } }),
      el('select', { id: 'arr-f', 'aria-label': T('Filter'), onchange: e => { arrFilter = e.target.value; render(); } },
        [['all', T('Alle')], ['open', T('Noch nicht da')], ['here', T('Angekommen')]].map(([k, t]) => el('option', { value: k, selected: k === arrFilter ? true : null }, t))),
      el('button', { class: 'btn btn-ghost btn-sm', type: 'button', id: 'arrive-reload', onclick: reloadList }, T('Neu laden'))),
    ...(all.length ? [el('div', { class: 'stat', id: 'arr-count' }, el('span', { text: tf('{*} angekommen', nHere) }),
        el('span', { text: nDue === 1 ? T('1 fehlt noch') : tf('{*} fehlen noch', nDue) }), el('span', { text: nLater === 1 ? T('1 kommt später') : tf('{*} kommen später', nLater) })),
      ...(groups.length ? groups : [el('p', { class: 'help', text: none })])]
      : [el('p', { class: 'help', text: T('Noch keine bestätigten Anmeldungen.') })]),
    el('details', { class: 'mini' }, el('summary', { text: T('So geht’s') }),
      help(T('Beim Eintreffen den Namen antippen. Der Haken wird sofort gespeichert. Rechts steht das zugewiesene Zimmer (Zimmer ändern unter „Zimmerplan“). Zum Ausdrucken: „Export & Druck“ › Teilnehmerliste.'))));
}

function peopleList(sort) {
  const people = list.registrations.filter(r => r.status === 'confirmed').flatMap(r => r.persons.map(p => ({ ...p, paid: (!!r.paidMs && !r.open) || r.amount === 0 })));
  const arrival = p => p.days.slice().sort()[0] || '';
  people.sort(sort === 'room' ? (a, b) => (a.roomLabel || '~').localeCompare(b.roomLabel || '~', 'de', { numeric: true }) || sortName(a, b)
    : sort === 'arrival' ? (a, b) => arrival(a).localeCompare(arrival(b)) || sortName(a, b) : sortName);
  const night = p => p.stay === 'night';
  const row = p => [lastFirst(p), night(p) ? T('ÜN') : T('TG'), night(p) ? nightsTxt(p.days) : p.days.map(d => fmtDate(d).split(',')[0]).join(', '),
    night(p) ? p.roomLabel || T('noch offen') : '–', p.meals ? T('ja') + (DIET[p.diet] ? ', ' + T(DIET[p.diet]) : '') : T('nein'), ...(payOn() ? [p.paid ? T('ja') : T('offen')] : []),
    '☐', night(p) ? '☐' : '–', night(p) ? '☐' : '–'];
  const rows = [];
  people.forEach((p, i) => {
    if (sort === 'arrival' && (i === 0 || arrival(people[i - 1]) !== arrival(p))) { const n = people.filter(x => arrival(x) === arrival(p)).length; rows.push({ group: tf('Anreise {*} · {*}', fmtDate(arrival(p)), pluralT(n, 'Person', 'Personen')) }); }
    rows.push(row(p));
  });
  printList(sort === 'arrival' ? T('Teilnehmerliste nach Anreisetag') : T('Teilnehmerliste'), [T('Name'), T('Art'), T('Nächte / Tage'), T('Zimmer'), T('Essen'), ...(payOn() ? [T('bezahlt')] : []), T('da'), T('Schlüssel aus'), T('zurück')],
    rows, { legend: T('ÜN = Übernachtung · TG = Tagesgast'), compact: true, count: people.length });
}
/** Namensschilder: was groß und was klein steht (gemerkt auf diesem Gerät). */
const BADGE_MODES = [['nick-big', T('Nickname groß, Name klein')], ['name-big', T('Name groß, Nickname klein')], ['name', T('Nur Name')], ['nick', T('Nur Nickname')]];
let badgeMode = (() => { try { const v = localStorage.getItem('cv-badge-mode'); return BADGE_MODES.some(m => m[0] === v) ? v : 'nick-big'; } catch { return 'nick-big'; } })();
/** Logo der Con (oder ihr Symbol) als volle Adresse – für Druckseiten in einem neuen Fenster. */
const conLogo = () => data.con.logoUrl ? (/^https?:/.test(data.con.logoUrl) ? data.con.logoUrl : location.origin + data.con.logoUrl)
  : location.origin + '/c/' + SLUG + '/icon.svg?t=' + encodeURIComponent((document.getElementById('con-theme') || {}).dataset?.themeKey || 'gruen');
/** Namensschilder für alle Angemeldeten. */
async function badges() {
  const w = window.open('', '_blank');
  if (!w) { toast(T('Bitte Pop-ups für diese Seite erlauben.'), 6000); return; }
  w.document.write(tH('<p style="font:16px system-ui;padding:20px">Wird vorbereitet …</p>'));
  const people = list.registrations.filter(r => r.status === 'confirmed').flatMap(r => r.persons).sort(sortName);
  nameBadges(w, { people, conName: data.con.name, logo: conLogo(), c: await themeColors(SLUG), mode: badgeMode });
}
function secExport() {
  if (!list) return loading();
  const n = list.summary.persons.confirmed;
  return el('div', { class: 'vw-sec' },
    el('div', { class: 'card vw-sec' }, el('h3', { text: T('Tabelle (CSV)') }),
      help(T('Alle Anmeldungen mit allen Angaben für Haus, Küche und Kasse. Öffnet sich in Excel, Numbers oder LibreOffice.')),
      el('div', null, el('button', { class: 'btn btn-soft', type: 'button', onclick: downloadCsv }, T('CSV herunterladen')))),
    el('div', { class: 'card vw-sec' }, el('h3', { text: T('Teilnehmerliste (alles auf einem Blatt)') }),
      help(tf('{*} mit Art (ÜN/TG), Nächten bzw. Tagen, Zimmer, Essen, bezahlt und Kästchen für Check-in, Schlüssel aus und zurück. Öffnet eine Druckansicht. Dort „Drucken“ oder „Als PDF sichern“.', pluralT(n, 'angemeldete Person', 'angemeldete Personen'))),
      el('div', { class: 'actions' }, el('button', { class: 'btn btn-soft', type: 'button', onclick: () => peopleList('name') }, T('Nach Name')),
        el('button', { class: 'btn btn-soft', type: 'button', onclick: () => peopleList('room') }, T('Nach Zimmer')),
        el('button', { class: 'btn btn-soft', type: 'button', onclick: () => peopleList('arrival') }, T('Nach Anreisetag')))),
    el('div', { class: 'card vw-sec' }, el('h3', { id: 'badge-title', tabindex: '-1', text: T('Namensschilder') }),
      help(T('Ein Schild je angemeldeter Person, 90 × 55 mm (passt in übliche Namensschild-Hüllen), 10 pro A4-Seite.')),
      el('div', { class: 'f' }, el('span', { class: 'lbl', id: 'badge-lbl', text: T('Was steht drauf?') }),
        el('div', { class: 'seg', role: 'radiogroup', 'aria-labelledby': 'badge-lbl' }, BADGE_MODES.map(([v, t]) => el('label', null,
          el('input', { type: 'radio', name: 'badge-mode', value: v, checked: badgeMode === v, onchange: () => { badgeMode = v; try { localStorage.setItem('cv-badge-mode', v); } catch { /* egal */ } render(); } }), t))),
        help(T('Name = Vor- und Nachname. Wer keinen Nickname hat, bekommt bei „Nickname groß“ und „Nur Nickname“ den Vornamen. „Name“ klein bzw. „Nickname“ klein fällt weg, wenn es nichts anderes zeigt.'))),
      el('div', null, el('button', { class: 'btn btn-soft', type: 'button', onclick: badges }, T('Namensschilder öffnen')))),
    el('div', { class: 'card vw-sec' }, el('h3', { text: T('Nur Schlüsselausgabe') }),
      help(T('Nur die Übernachtungsgäste mit Zimmer und Kästchen zum Abhaken.')),
      el('div', { class: 'actions' }, el('button', { class: 'btn btn-soft', type: 'button', onclick: () => keyList(false) }, T('Nach Name')),
        el('button', { class: 'btn btn-soft', type: 'button', onclick: () => keyList(true) }, T('Nach Zimmer'))),
      list.summary.noRoom ? el('p', { class: 'warn', text: list.summary.noRoom === 1 ? T('Ein Übernachtungsgast hat noch kein Zimmer, siehe „Zimmerplan“.') : tf('{*} Übernachtungsgäste haben noch kein Zimmer (siehe „Zimmerplan“).', list.summary.noRoom) }) : null));
}

/* Einladungen (9d, nur Admin) */
const monthYear = d => new Date(d + 'T12:00:00').toLocaleDateString((window.CV?.locale || 'de-DE'), { month: 'long', year: 'numeric' });
/** Zur Auswahl: frühere Cons (neueste zuerst) und die Einladungsliste. Nur wenn es gar keine frühere gibt, auch spätere. */
const invSources = () => { const e = inv.sources.filter(x => x.earlier || !x.firstDay); return e.length ? e : inv.sources; };
let inv = null, invErr = null, invLoading = null, invFrom = '', invScope = '', invLines = '', invResult = null, invHelper = false;
/** Filter der Einladungsliste unter „Stand“ ('' = alle): sent, link, queued, registered, failed, skipped */
let invStat = '';
const INV_FILTER = { queued: x => x.status === 'queued' || x.status === 'sending', registered: x => x.registered };
/** Prüfseite vor dem Versand: { what, count, example, send } – erst dort wird wirklich verschickt. */
let invReview = null;
/** Auf der Prüfseite abgewählte Adressen (gilt, bis die Seite neu geladen wird). */
const invSkip = new Set();
const invDraft = { subject: T('Einladung: {Con}'), tpl: '',
  body: T('Hallo {Vorname},\n\nwir laden dich herzlich ein:\n\n{Con}\n{Con-Datum}\n\nWir würden uns freuen, dich wiederzusehen!') };
/** Vor dem Abschicken: was der Server sicher ablehnen würde, gleich hier melden. */
/** Was am Text noch fehlt (leerer Betreff ist erlaubt, der Server setzt dann seinen ein). */
const invProblems = () => invDraft.body.trim() ? problems('einladung', [invDraft.subject, invDraft.body]) : [T('Bitte einen Einladungstext schreiben.')];
const invStandard = { subject: invDraft.subject, body: invDraft.body };
const invCheck = () => {
  const p = invProblems(); if (!p.length) return true;
  toast(tf('Nicht verschickt: {*}.', p.map(x => x.replace(/\.$/, '')).join('; ')), 8000);
  // Karte aufklappen und zum betroffenen Feld
  const card = $('main').querySelector('[data-fold=invText]'); if (!card) return false; // i18n-ok: Selektor und Tastennamen
  card.open = true;
  const field = invDraft.body.trim() && problems('einladung', [invDraft.subject]).length ? card.querySelector('input[type=text]') : card.querySelector('textarea'); // i18n-ok: Selektor und Tastennamen
  if (field) { field.scrollIntoView({ block: 'center', behavior: window.CV.scrollBehavior() }); field.focus({ preventScroll: true }); }
  return false;
};
/** Kopf der Karte „Einladungstext“: was fehlt, Standardtext oder der Betreff. */
function invTag(box) {
  const s = invDraft.subject.trim();
  box.replaceChildren(invProblems().length ? foldWarn(T('Noch nicht versandfertig'))
    : invDraft.subject === invStandard.subject && invDraft.body === invStandard.body ? el('span', { class: 'fold-tag', text: T('Standardtext') })
    : el('span', { class: 'fold-tag', translate: 'no', text: s.length > 40 ? s.slice(0, 39).trimEnd() + '…' : s || T('Einladung: {Con}') }));
}
function invTextCard() {
  const tag = el('span', { class: 'fold-tags' }), paint = () => invTag(tag);
  const card = foldCard('invText', el('h3', { text: T('Einladungstext') }), '', { keep: true, tag },
    textEditor({ kind: 'einladung', api, toast, draft: invDraft, rerender: render, subjectPh: T('Einladung: {Con}'),
      note: T('Unten hängt die App den persönlichen Anmeldelink (Angaben schon eingetragen) und einen Link zum Abmelden an.') }),
    el('div', { class: 'actions' }, el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: invitePreviewPopup }, T('Mailvorschau ansehen'))));
  card.addEventListener('input', paint);
  paint();
  return card;
}
function loadInv(force) {
  if (invLoading) return invLoading;
  if ((inv || invErr) && !force) return Promise.resolve(inv);
  const from = current()?.id;
  invLoading = api('orga/einladungen').then(d => { inv = d; invErr = null; if (!invFrom || !invSources().some(x => x.slug === invFrom)) invFrom = (invSources()[0] || {}).slug || ''; if (!invScope) invScope = d.last ? 'last' : d.all ? 'all' : 'one'; })
    .catch(e => { invErr = e; }).finally(() => { invLoading = null; if (current()?.id === from) render(); else renderQuiet(); });
  return invLoading;
}
const INV_ST = { queued: T('wartet'), sending: T('wird verschickt'), sent: T('verschickt'), failed: T('fehlgeschlagen'), skipped: T('übersprungen'), link: T('Link erzeugt') };
/** Eine Zeile wie „anna@example.org, Anna Albers“ oder „Anna Albers <anna@example.org>“. */
function parseLine(t) {
  const m = t.match(/[^\s<>,;]+@[^\s<>,;]+/); if (!m) return { bad: t.trim() };
  const name = t.replace(m[0], ' ').replace(/[<>,;]/g, ' ').replace(/\s+/g, ' ').trim().split(' ');
  return { email: m[0], firstName: name[0] || '', lastName: name.slice(1).join(' ') };
}
function secInvites() {
  if (invReview) return reviewPage();
  if (invErr) return el('div', { class: 'card lock' }, el('div', { class: 'lock-ic' }, ico('schloss')),
    el('p', { class: 'help', text: invErr.message }));
  if (!inv) { loadInv(); return el('p', { class: 'help', text: T('Lädt …') }); }
  const c = inv.counts, sources = invSources(), lastSrc = inv.sources.find(x => x.slug === inv.last);
  if (invScope === 'last' && !lastSrc) invScope = 'all';
  if (invScope === 'all' && !inv.all) invScope = 'one'; // keine frühere Con: nur eine bestimmte wählen
  const fromSlug = () => invScope === 'all' ? '_alle' : invScope === 'last' ? inv.last : invFrom;
  const openOf = () => invScope === 'all' ? (inv.all ? inv.all.open : 0) : (inv.sources.find(x => x.slug === fromSlug()) || { open: 0 }).open;
  const src = invScope === 'all' ? { name: T('allen früheren Cons') } : inv.sources.find(x => x.slug === fromSlug()), n = src ? openOf() : 0;
  const warn = [];
  if (!inv.mailReady) warn.push(T('Der E-Mail-Versand ist noch nicht eingerichtet: Startseite der Con-Verwaltung (als Admin) › „E-Mail-Versand einrichten“ (/#/e-mail-versand).'));
  if (inv.regState !== 'open') warn.push({ disabled: T('Die Anmeldung ist noch ausgeschaltet. Der Link in der Einladung zeigt dann nur einen Hinweis. Schalte erst unter Anmeldung einrichten › Anmeldung „Anmeldung ist offen“ ein.'),
    before: T('Die Anmeldung öffnet erst später (Anmeldung einrichten › Anmeldung › „Offen ab“). Bis dahin zeigt der Link in der Einladung nur einen Hinweis.'),
    closed: T('Die Anmeldung ist schon geschlossen (Anmeldeschluss vorbei). Der Link in der Einladung zeigt dann nur einen Hinweis.') }[inv.regState] || T('Die Anmeldung ist gerade nicht offen.'));
  const openTxt = x => tf('{*} von {*} noch nicht eingeladen', x.open, x.consented) + (x.registered ? ' · ' + tf('{*} schon angemeldet, daher ohne Einladung', x.registered) : '');
  const go = el('button', { class: 'btn btn-primary', type: 'button', disabled: !n || !inv.mailReady ? true : null, onclick: () => {
    if (!invCheck()) return;
    const from = fromSlug();
    openReview({ what: invScope === 'all' ? T('an Teilnehmende aller früheren Cons') : tf('an Teilnehmende von „{*}“', src.name), from, example: { Vorname: T('Anna'), Nachname: T('Beispiel') },
      send: async () => { const r = await api('orga/einladungen', { from, only: picked(invReview).map(g => g.email), subject: invDraft.subject, message: invDraft.body }); toast(r.queued === 1 ? T('1 Einladung ist unterwegs.') : tf('{*} Einladungen sind unterwegs. Der Rest geht automatisch in Portionen raus.', r.queued), 6000); } });
  } }, n ? n + (n === 1 ? T(' Einladung prüfen und verschicken …') : T(' Einladungen prüfen und verschicken …')) : T('Niemand mehr einzuladen'));
  return el('div', { class: 'vw-sec' },
    warn.length ? el('div', { class: 'warn', role: 'note' }, el('b', { text: T('Hinweise') }), el('ul', null, warn.map(w => el('li', null, linked(w))))) : null,
    invTextCard(),
    manualCard(),
    !inv.admin ? el('p', { class: 'help', text: T('Teilnehmende früherer Cons einladen kann nur der Admin. Dafür braucht es Adressen anderer Cons, die Orga-Links bewusst nicht sehen.') }) :
    el('div', { class: 'card vw-sec' }, el('h3', { text: T('Teilnehmende früherer Cons einladen') }),
      inv.sources.length ? [
        el('div', { class: 'f' }, el('label', { id: 'inv-scope-l', text: T('Wen einladen?') }),
          el('div', { class: 'seg', role: 'radiogroup', 'aria-labelledby': 'inv-scope-l' }, [
            lastSrc ? ['last', tf('Letzte Con: {*}', lastSrc.name)] : null, inv.all ? ['all', T('Alle früheren Cons')] : null, ['one', T('Bestimmte Con')]].filter(Boolean).map(([v, t]) =>
            el('label', null, el('input', { type: 'radio', name: 'inv-scope', value: v, checked: invScope === v, onchange: () => { invScope = v; render(); } }), t)))),
        invScope === 'one' ? field(T('Teilnehmende von'), el('select', { onchange: e => { invFrom = e.target.value; render(); } }, sources.map(x =>
          el('option', { value: x.slug, selected: x.slug === invFrom ? true : null }, tf('{*}: {*} von {*} noch nicht eingeladen', x.name + (x.firstDay ? ' (' + monthYear(x.firstDay) + ')' : ''), x.open, x.consented))))) : null,
        el('div', { class: 'stat' }, el('span', { text: invScope === 'all'
          ? (inv.all ? openTxt(inv.all) : '–') : src ? openTxt(src) : '–' })),
        invScope === 'all' ? help(T('Alle Cons, die vor dieser begonnen haben, zusammen, dazu die Einladungsliste aus gelöschten Cons. Wer bei mehreren Cons dabei war, bekommt nur eine Einladung, mit dem Namen aus der neuesten Anmeldung.')) : null,
        help(T('Eingeladen wird nur, wer bei der Anmeldung „Sollen wir dich zu künftigen Cons einladen?“ mit „Ja, gern“ beantwortet hat. Das gilt nur für die Hauptperson, nicht für Begleitpersonen. Wer schon angemeldet, schon eingeladen oder abgemeldet ist, wird übersprungen. Wird eine Con gelöscht, bleiben ihre Einwilligungen in der „Einladungsliste (aus gelöschten Cons)“.')),
        el('div', { class: 'actions' }, go),
        help(tf('Die App verschickt höchstens {*} am Tag, in Portionen alle 20 Minuten (Turbo: 2 Minuten). {*} am Tag bleiben für Bestätigungen und PIN-Links frei.', pluralT(inv.perDay, 'Einladung', 'Einladungen'), pluralT(inv.reserve, 'Mail bleibt', 'Mails bleiben')) + ' '
          + (inv.mailLeft - inv.reserve === 1 ? T('Heute geht noch 1 Einladung.') : tf('Heute gehen noch {*} Einladungen.', Math.max(0, inv.mailLeft - inv.reserve)))),
      ] : help(T('Es gibt noch keine andere Con mit Anmeldungen, die einer Einladung zugestimmt haben.'))),
    el('div', { class: 'card vw-sec' }, el('h3', { text: T('Stand') }),
      el('div', { class: 'stat' }, [['sent', c.sent, tf('{*} verschickt', c.sent), true], ['link', c.links, pluralT(c.links, 'Link erzeugt', 'Links erzeugt')], ['queued', c.queued, c.queued === 1 ? T('1 wartet') : tf('{*} warten', c.queued)],
        ['registered', c.registered, tf('{*} angemeldet', c.registered), true], ['failed', c.failed, tf('{*} fehlgeschlagen', c.failed)], ['skipped', c.skipped, tf('{*} übersprungen', c.skipped)]]
        .filter(([k, n, , always]) => n || always || invStat === k)
        .map(([k, n, t]) => n || invStat === k ? statChip(t, invStat === k, () => { invStat = invStat === k ? '' : k; render(); }) : el('span', { text: t }))),
      c.queued ? el('div', null, el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: async () => {
        try { const r = await api('orga/einladungen/senden', {}); toast(r.sent ? tf('{*} weitere verschickt.', r.sent) : T('Gerade nichts verschickt: Die heutige Grenze ist erreicht oder der Versand läuft schon.'), 5000); } catch (e) { toast(e.message, 6000); }
        loadInv(true); } }, T('Jetzt weiter verschicken'))) : null,
      (() => {
        if (!inv.invites.length) return help(T('Noch keine Einladungen verschickt.'));
        const shown = invStat ? inv.invites.filter(INV_FILTER[invStat] || (x => x.status === invStat)) : inv.invites;
        const when = ms => new Date(ms).toLocaleString((window.CV?.locale || 'de-DE'), { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
        const rows = el('div', { class: 'persons' }, shown.map(x => el('div', { class: 'per' },
          el('div', { class: 'per-h' }, el('b', { text: x.name || x.email }), el('small', { text: x.email })),
          el('div', { class: 'help', text: [INV_ST[x.status] || x.status, x.sentMs ? when(x.sentMs) : '', x.remindedMs ? tf('erinnert {*}', when(x.remindedMs)) : '',
            x.registered ? T('angemeldet ✓') : '', x.optout ? T('möchte keine Einladungen mehr') : ''].filter(Boolean).join(' · ') }))));
        // gefiltert: Liste gleich offen, mit „Alle zeigen“; sonst wie bisher zugeklappt
        if (invStat) return el('div', { class: 'vw-sec' }, el('div', { class: 'list-h' },
          el('b', { text: { sent: T('Verschickt'), link: T('Links erzeugt'), queued: T('Warten'), registered: T('Angemeldet'), failed: T('Fehlgeschlagen'), skipped: T('Übersprungen') }[invStat] + ' (' + shown.length + ')' }),
          el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => { invStat = ''; render(); } }, T('Alle zeigen'))),
          shown.length ? rows : help(T('Keine Einladungen in diesem Stand.')));
        return el('details', { class: 'more' }, el('summary', { text: tf('Alle Einladungen ({*})', inv.invites.length) }), rows);
      })()));
}

/* ---------- Prüfseite vor dem Versand von Einladungen ---------- */
/** Prüfseite öffnen: aktuellen Stand (gespeicherte Einstellungen, Essensfrage, Versandlage) neu laden. */
async function openReview(r) {
  invReview = { ...r, loading: true }; render(); window.scrollTo(0, 0);
  try {
    const [reg, iv, sq, g] = await Promise.all([api('orga/anmeldung'), api('orga/einladungen'), api('orga/essensfragen').catch(() => ({ polls: [] })), r.from ? api('orga/einladungen/empfaenger?from=' + encodeURIComponent(r.from)) : null]);
    inv = iv; invReview = { ...invReview, loading: false, reg, sq: sq.polls || [], guests: g ? g.guests : null };
  } catch (e) { toast(e.message, 6000); invReview = null; }
  render();
}
/** Ausgewählte Empfänger der Prüfseite */
const picked = R => R.guests.filter(g => !invSkip.has(g.email));
/** Prüfseite: Liste der Empfänger zum Abwählen. changed: Zahlen und Knopf daneben anpassen, ohne die Seite neu zu zeichnen. */
function guestCard(R, changed) {
  const G = R.guests, FIRST = 10, name = g => [g.firstName, g.lastName].filter(Boolean).join(' '), several = new Set(G.map(g => g.con)).size > 1;
  let q = '', all = G.length <= FIRST + 2;
  const sum = el('b', { role: 'status' }), list = el('div', { class: 'inv-guests', role: 'group', 'aria-label': T('Wer die Einladung bekommt') }), foot = el('div', { class: 'actions' });
  const count = () => { sum.textContent = tf('{*} von {*} ausgewählt', picked(R).length, G.length); changed(); };
  const draw = () => {
    const hits = G.filter(g => (name(g) + ' ' + g.email + ' ' + g.con).toLowerCase().includes(q)), shown = all || q ? hits : hits.slice(0, FIRST);
    list.replaceChildren(...(shown.length ? shown.map(g => {
      const row = el('label', { class: 'inv-guest' + (invSkip.has(g.email) ? ' off' : '') });
      row.append(el('input', { type: 'checkbox', checked: invSkip.has(g.email) ? null : true, onchange: e => { if (e.target.checked) invSkip.delete(g.email); else invSkip.add(g.email); row.classList.toggle('off', !e.target.checked); count(); } }),
        el('span', { class: 'grow' }, el('b', { translate: 'no', text: name(g) || g.email }), el('small', { translate: 'no', text: [name(g) ? g.email : '', several ? g.con : ''].filter(Boolean).join(' · ') })));
      return row;
    }) : [help(T('Niemand gefunden.'))]));
    const set = on => () => { for (const g of hits) if (on) invSkip.delete(g.email); else invSkip.add(g.email); draw(); count(); };
    foot.replaceChildren(...[shown.length < hits.length ? el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: () => { all = true; draw(); } }, tf('Alle {*} anzeigen', hits.length)) : null,
      G.length > 1 && hits.length ? el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: set(true) }, q ? T('Treffer auswählen') : T('Alle auswählen')) : null,
      G.length > 1 && hits.length ? el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: set(false) }, q ? T('Treffer abwählen') : T('Alle abwählen')) : null].filter(Boolean));
  };
  draw(); count();
  return el('div', { class: 'card vw-sec' }, el('div', { class: 'card-h' }, el('h3', { text: T('Wer die Einladung bekommt') }), sum),
    help(T('Nimm das Häkchen weg, wenn jemand diesmal keine Einladung bekommen soll. Später einladen kannst du die Person trotzdem noch.')),
    G.length > FIRST ? el('input', { type: 'search', placeholder: T('Name oder E-Mail suchen'), 'aria-label': T('Name oder E-Mail suchen'), oninput: e => { q = e.target.value.trim().toLowerCase(); draw(); } }) : null, list, foot);
}
function reviewPage() {
  const R = invReview;
  if (R.loading) return el('p', { class: 'help', text: T('Prüfe Einstellungen …') });
  const s = R.reg.settings, types = R.reg.lodgingTypes || [], count = () => R.guests ? picked(R).length : R.count(), sq = (R.sq || []).filter(q => q.active);
  const yes = (t, d, href) => ({ on: true, t, d, href }), no = (t, d, href) => ({ on: false, t, d, href });
  const meals = s.meals || {}, cap = s.nightPlaces ?? types.reduce((a, t) => a + (t.capacity ?? t.beds * t.count), 0);
  const priced = (s.prices.dayGuest || s.prices.night || s.prices.nightMeals || s.prices.dayGuestMeals || types.some(t => t.priceNight)) > 0;
  // oben: was die Einladung ins Leere laufen ließe
  const warn = [];
  const st = inv.regState;
  if (st !== 'open') warn.push(st === 'disabled' ? T('Die Anmeldung ist ausgeschaltet. Der Link in der Einladung zeigt nur „noch nicht offen“.') : st === 'before' ? T('Die Anmeldung öffnet erst später. Bis dahin zeigt der Link nur einen Hinweis.') : st === 'closed' ? T('Der Anmeldeschluss ist vorbei. Der Link zeigt nur einen Hinweis.') : T('Die Anmeldung ist gerade nicht offen.'));
  if (!s.privacyText && !s.privacyOff) warn.push(T('Es fehlt der Datenschutztext (Anmeldung einrichten › Texte).'));
  if (priced && payOn() && !canPay(s)) warn.push(T('Es gibt Preise, aber noch keinen Zahlungsweg (Anmeldung einrichten › Zahlung).'));
  if (!inv.mailReady) warn.push(T('Der E-Mail-Versand ist nicht eingerichtet (Startseite › „E-Mail-Versand einrichten“).'));
  const today = Math.max(0, inv.mailLeft - inv.reserve);
  const late = () => !inv.mailReady || count() <= today ? '' : (today === 1 ? tf('Heute geht noch 1 Einladung raus, der Rest automatisch an den nächsten Tagen (Tagesgrenze {*}).', (inv.perDay + inv.reserve)) : tf('Heute gehen noch {*} Einladungen raus, der Rest automatisch an den nächsten Tagen (Tagesgrenze {*}).', today, (inv.perDay + inv.reserve)));
  if (dirty()) warn.push(T('Unter „Anmeldung einrichten“ gibt es ungespeicherte Änderungen. Die Eingeladenen sehen den gespeicherten Stand. Speichere zuerst (unten in der Leiste).'));
  const items = [
    st === 'open' ? yes(T('Anmeldung ist offen'), s.closesAt ? tf('bis {*} Uhr', dateClock(s.closesAt)) : T('bis zum Beginn der Con'), '#anmeldung') : no(T('Anmeldung ist nicht offen'), T('einschalten bzw. Zeitraum prüfen'), '#anmeldung'),
    s.access === 'invite' ? yes(T('Nur mit Einladung'), T('ohne Einladungslink keine Anmeldung'), '#anmeldung')
      : s.access === 'phase' ? yes(T('Erst mit Einladung'), tf('für alle ab {*} Uhr{*}', dateClock(s.publicFrom), remindList(s.remindDays).length ? tf(', Erinnerung {*} vorher', remindList(s.remindDays).map(remindTxt).join(', ')) : T(', ohne Erinnerung')), '#anmeldung')
      : no(T('Nur mit Einladung'), T('aus: alle mit der Adresse können sich anmelden'), '#anmeldung'),
    s.admission === 'auto' ? no(T('Plätze vergibt die Orga'), T('aus: angemeldet, solange Plätze frei sind, danach Warteliste'), '#anmeldung') : yes(T('Plätze vergibt die Orga'), T('Eingangsbestätigung, Zusage oder Warteliste schickst du selbst'), '#anmeldung'),
    s.overnight ? yes(T('Übernachtung'), tf(s.nightPlaces != null ? '{*} als Gesamtzahl{*}' : '{*} laut Belegung{*}', places(cap), s.roomChoice === false || s.nightPlaces != null ? T(', ohne Zimmerwahl (Zimmer teilt die Orga zu)') : T(', mit Wahl der Zimmerart')), '#zimmer') : no(T('Übernachtung'), T('Jeder kümmert sich selbst darum'), '#zimmer'),
    s.dayGuests ? yes(s.overnight ? T('Tagesgäste') : T('Plätze pro Tag'), s.maxDayGuests ? tf('höchstens {*} pro Tag', s.maxDayGuests) : 'unbegrenzt', '#anmeldung') : no(T('Tagesgäste'), T('nicht angeboten'), '#zimmer'),
    s.admission === 'auto' ? (s.maxWaitlist === 0 ? no(T('Warteliste'), T('keine (wenn voll, „ausgebucht“)'), '#anmeldung') : yes(T('Warteliste'), s.maxWaitlist ? tf('höchstens {*}', pers(s.maxWaitlist)) : 'unbegrenzt', '#anmeldung')) : null,
    s.overnight ? (s.roommateWish !== false ? yes(T('Zimmerwünsche'), T('Teilnehmende können angeben, mit wem sie ein Zimmer teilen möchten'), '#zimmer') : no(T('Zimmerwünsche'), T('aus: wird nicht abgefragt'), '#zimmer')) : null,
    s.overnight ? (s.askGender !== false ? yes(T('Geschlecht (bei Übernachtung, Pflicht)'), T('weiblich, männlich') + (s.genderDiverse ? T(', divers') : T(' („divers“ ist aus)')), '#zimmer') : no(T('Geschlecht'), T('aus: wird nicht abgefragt'), '#zimmer')) : null,
    s.overnight ? (s.askSmoker !== false ? yes(T('Rauchen (bei Übernachtung, freiwillig)'), T('für die Zimmerverteilung'), '#zimmer') : no(T('Rauchen'), T('aus: wird nicht abgefragt'), '#zimmer')) : null,
    meals.offered ? yes(T('Verpflegung'), tf('Übernachtung: {*}', T({ none: 'keine', optional: 'wählbar', included: 'immer dabei' }[meals.overnight] || 'immer dabei')) + (s.dayGuests ? ' · ' + tf(s.overnight ? 'Tagesgäste: {*}' : 'Teilnahme: {*}', T({ none: 'keine', optional: 'wählbar', required: 'immer dabei' }[meals.dayGuests] || '')) : ''), '#essen') : no(T('Verpflegung'), T('kein Essen über die Anmeldung'), '#essen'),
    meals.offered ? (meals.veg || meals.vegan ? yes(T('Ernährungsform'), tf('{*} zur Auswahl', [meals.veg ? T('vegetarisch') : '', meals.vegan ? T('vegan') : ''].filter(Boolean).join(', ')), '#essen') : no(T('Ernährungsform'), T('vegetarisch/vegan nicht zur Auswahl'), '#essen')) : null,
    yes(T('Allergien, Unverträglichkeiten'), T('freiwilliger Freitext (immer), dazu die Bitte, schwere Allergien direkt mit der Orga abzusprechen'), null),
    sq.length ? yes(T('Zusätzlich abgefragte Mahlzeiten'), sq.map(q => q.slots.map(x => x.label).join(', ') + (q.editUntilMs ? ' ' + tf('(änderbar bis {*})', new Date(q.editUntilMs).toLocaleDateString((window.CV?.locale || 'de-DE'))) : T(' (danach nur Orga)'))).join(' · '), '#essen') : no(T('Zusätzlich abgefragte Mahlzeiten'), T('keine: Wer mit Essen angemeldet ist, zählt bei allen Mahlzeiten'), '#essen'),
    s.minors ? yes(T('„Unter 18“'), T('mit volljähriger Aufsichtsperson'), '#anmeldung') : no(T('„Unter 18“'), T('wird nicht abgefragt'), '#anmeldung'),
    yes(T('Einladungen zu künftigen Cons'), T('Pflichtfrage ja/nein (immer)'), null),
    priced ? yes(T('Preise'), [s.dayGuests ? tf(s.overnight ? 'Tagesgast {*}/Tag' : 'Teilnahme {*}/Tag', euroTxt(s.prices.dayGuest)) : '', s.overnight ? (s.roomChoice === false || s.priceByType === false ? tf('Übernachtung {*}/Nacht', euroTxt(s.prices.night)) : T('Übernachtung je Zimmerart')) : ''].filter(Boolean).join(' · '), '#essen') : no(T('Preise'), 'alles kostenlos', '#essen'),
    s.infoText ? yes(T('Infotext'), T('steht oben auf der Anmeldeseite'), '#texte') : no(T('Infotext'), T('leer'), '#texte'),
    s.privacyOff ? yes(T('Datenschutztext'), T('abgeschaltet (private Veranstaltung)'), '#texte') : s.privacyText ? yes(T('Datenschutztext'), 'vorhanden', '#texte') : no(T('Datenschutztext'), 'fehlt', '#texte'),
    priced && payOn() ? (canPay(s) ? yes(T('Zahlungswege'), 'vorhanden', '#zahlung') : no(T('Zahlungswege'), 'fehlt', '#zahlung')) : null,
  ].filter(Boolean);
  // Beispiel: die erste ausgewählte Person mit Namen
  const ex = () => { const g = R.guests && picked(R).find(x => x.firstName || x.lastName); return g ? { Vorname: g.firstName, Nachname: g.lastName } : R.example; };
  const fillEx = t => t.replace(/\{([^{}\n]+)\}/g, (original, key) => {
    const v = varInfo('einladung', key);
    if (v?.key === 'Vorname' /* i18n-ok: Platzhalter-Schlüssel */) return ex().Vorname ?? T('Anna');
    if (v?.key === 'Nachname' /* i18n-ok: Platzhalter-Schlüssel */) return ex().Nachname || '';
    if (v?.key === 'Name' /* i18n-ok: Platzhalter-Schlüssel */) return [ex().Vorname ?? T('Anna'), ex().Nachname].filter(Boolean).join(' ');
    return v?.value ?? original;
  });
  const back = () => { invReview = null; render(); };
  const send = el('button', { class: 'btn btn-primary', type: 'button', onclick: async () => {
    if (st !== 'open' && !confirm(T('Die Anmeldung ist gerade nicht offen. Trotzdem verschicken?'))) return;
    send.disabled = true;
    try { await R.send(); invReview = null; } catch (e) { toast(e.message, 6000); send.disabled = false; return; }
    loadInv(true); render();
  } });
  // Alles, was von der Zahl der Empfänger abhängt; läuft auch beim An- und Abwählen
  const intro = help(''), notes = el('div'), subj = el('span'), mail = el('pre', { class: 'mail-preview' });
  const upd = () => {
    const n = count(), all = [...warn, late()].filter(Boolean);
    send.textContent = n ? tf('Jetzt {*} verschicken', pluralT(n, 'Einladung', 'Einladungen')) : T('Niemand ausgewählt'); send.disabled = !n || !inv.mailReady;
    intro.replaceChildren(tf('{*}. So sieht die Anmeldung für die Eingeladenen aus. Stimmt alles? Mit „ändern“ kommst du zur Einstellung; danach hier wieder „prüfen und verschicken“.', pluralT(n, 'Einladung', 'Einladungen') + ' ' + R.what));
    notes.replaceChildren(all.length ? el('div', { class: 'warn', role: 'alert' }, el('b', { text: T('Bitte beachten') }), el('ul', null, all.map(w => el('li', { text: w })))) : el('div', { class: 'banner-ok', text: T('Keine Probleme gefunden.') }));
    subj.textContent = fillEx(invDraft.subject); mail.textContent = tf('{*}\n\n[persönlicher Anmeldelink]\n[Link zum Abmelden von Einladungen]', fillEx(invDraft.body));
  };
  const who = R.guests ? guestCard(R, upd) : null;
  if (!who) upd();
  return el('div', { class: 'vw-sec' },
    el('div', { class: 'actions' }, el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: back }, T('‹ Zurück und ändern'))),
    el('div', { class: 'card vw-sec' }, el('h3', { text: T('Vor dem Versand prüfen') }), intro, notes),
    who,
    el('div', { class: 'card vw-sec' }, el('h3', { text: T('Was die Anmeldung abfragt') }),
      el('div', { class: 'review-list' }, items.map(x => el('div', { class: 'review-row' + (x.on ? '' : ' off') },
        el('span', { class: 'review-ic', 'aria-hidden': 'true', text: x.on ? '✓' : '–' }),
        el('span', { class: 'grow' }, el('b', { text: x.t }), el('small', { text: x.d })),
        x.href ? el('a', { class: 'btn btn-ghost btn-sm', href: x.href, onclick: () => { invReview = null; } }, T('ändern')) : null)))),
    el('div', { class: 'card vw-sec' }, el('h3', { text: T('Die Einladung (Beispiel)') }),
      el('p', { class: 'help', style: 'margin:0' }, el('b', { text: T('Betreff: ') }), subj),
      mail,
      R.recipients ? el('details', { class: 'more' }, el('summary', { text: tf('An ({*})', R.recipients.length) }), el('p', { class: 'help', text: R.recipients.join(', ') })) : null),
    el('div', { class: 'actions' }, el('button', { class: 'btn btn-ghost', type: 'button', onclick: back }, T('Zurück')), send));
}

/** Kleines Fenster über der Seite (Schließen-Knopf, Esc oder Klick daneben – nur wenn der Klick auch daneben beginnt). */
/** Fenster über der Seite. o: Titel – oder { title, wide, foot(d) } mit eigenen Knöpfen statt „Schließen“. */
function popup(o, ...kids) {
  const title = o.title || o;
  const d = el('dialog', { class: 'vw-pop' + (o.wide ? ' vw-pop-wide' : ''), 'aria-label': title });
  d.append(el('div', { class: 'card vw-sec' }, el('h3', { text: title }), ...kids,
      el('div', { class: 'actions' + (o.foot ? ' pop-foot' : '') }, o.foot ? o.foot(d) : el('button', { class: 'btn btn-primary', type: 'button', onclick: () => d.close() }, T('Schließen')))));
  let down = false;
  d.addEventListener('pointerdown', e => { down = e.target === d; });
  d.addEventListener('click', e => { if (down && e.target === d) d.close(); down = false; });
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal();
  return d;
}
function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob), a = el('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const INV_TEMPLATE = [[T('E-Mail'), T('Vorname'), T('Nachname')], ['anna@example.org', T('Anna'), T('Albers')], ['ben@example.org', T('Ben'), '']];
function importFormatPopup() {
  popup(T('Adressen aus einer Datei'),
    el('p', { class: 'help', text: T('Eine Excel-Datei (.xlsx, erstes Tabellenblatt) oder CSV-Datei (Komma, Semikolon oder Tab getrennt) mit einer Zeile pro Person:') }),
    el('table', { class: 'fmt-table' }, el('thead', null, el('tr', null, INV_TEMPLATE[0].map(h => el('th', { text: h })))),
      el('tbody', null, INV_TEMPLATE.slice(1).map(r => el('tr', null, r.map(c => el('td', { text: c || '–' })))))),
    el('ul', { class: 'help' },
      el('li', { text: T('E-Mail ist Pflicht, Vor- und Nachname sind optional (steht {Vorname} im Text, braucht jede Zeile einen Vornamen).') }),
      el('li', { text: T('Die erste Zeile darf Überschriften haben: „E-Mail“, „Vorname“, „Nachname“ oder eine Spalte „Name“ mit dem ganzen Namen. Ohne Überschrift erkennt die Seite die Adresse am @.') }),
      el('li', { text: T('Alte Excel-Dateien (.xls) bitte in Excel als .xlsx oder CSV speichern.') }),
      el('li', { text: T('Die Adressen landen erst im Feld „E-Mail-Adressen“. Dort kannst du sie prüfen und ändern, bevor du einlädst. Doppelte, Abgemeldete und schon Angemeldete werden übersprungen.') })),
    el('div', { class: 'actions' },
      el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: () => saveBlob(xlsxBlob(INV_TEMPLATE, T('Einladungen')), 'einladungen-vorlage.xlsx') }, T('Vorlage .xlsx')),
      el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: () => saveBlob(csvBlob(INV_TEMPLATE), 'einladungen-vorlage.csv') }, T('Vorlage .csv'))));
}
/** Mailvorschau: so, wie die Einladung verschickt würde (Beispielperson = erste Zeile unter „Von Hand einladen“). */
async function invitePreviewPopup() {
  const first = invLines.split(/\n/).map(x => x.trim()).filter(Boolean).map(parseLine).find(x => !x.bad);
  try {
    const r = await api('orga/einladungen/vorschau', { subject: invDraft.subject, message: invDraft.body, helper: invHelper, example: first ? { firstName: first.firstName, lastName: first.lastName } : {} });
    popup(T('Mailvorschau'),
      el('p', { class: 'help', style: 'margin:0' }, el('b', { text: T('An: ') }), r.to + (first ? T(' (erste Adresse unter „Von Hand einladen“)') : T(' (Beispiel)'))),
      el('p', { class: 'help', style: 'margin:0' }, el('b', { text: T('Betreff: ') }), r.subject),
      el('pre', { class: 'mail-preview', text: r.text }),
      help(T('In der echten Mail steht an den Stellen in <…> der persönliche Link, für jede Person ein anderer. Bei Einladungen an Teilnehmende früherer Cons steht oben deren Name.')));
  } catch (e) { toast(e.message, 6000); }
}
/** Datei mit Adressen lesen und die Zeilen ins Feld übernehmen (anhängen). */
async function importInviteFile(file) {
  try {
    const { entries, bad } = inviteRows(await readTable(file));
    if (!entries.length) { toast(T('In der Datei wurde keine E-Mail-Adresse gefunden. Format: siehe „Welches Format?“.'), 7000); return; }
    const have = new Set(invLines.split(/\n/).map(x => (x.match(/[^\s<>,;]+@[^\s<>,;]+/) || [''])[0].toLowerCase()).filter(Boolean));
    const fresh = entries.filter(x => !have.has(x.email.toLowerCase()) && have.add(x.email.toLowerCase()));
    invLines = (invLines.trim() ? invLines.trim() + '\n' : '') + fresh.map(x => x.email + ([x.firstName, x.lastName].filter(Boolean).length ? ', ' + [x.firstName, x.lastName].filter(Boolean).join(' ') : '')).join('\n');
    render();
    toast(tf('{*} übernommen{*}. Bitte prüfen, dann einladen.', pluralT(fresh.length, 'Adresse', 'Adressen'), (entries.length > fresh.length ? (entries.length - fresh.length === 1 ? T(', 1 war schon im Feld') : tf(', {*} waren schon im Feld', entries.length - fresh.length)) : '') + (bad.length ? tf(', {*} ohne gültige Adresse übersprungen', pluralT(bad.length, 'Zeile', 'Zeilen')) : '')), 8000);
  } catch (e) { toast(e.message, 7000); }
}

/** Von Hand einladen: Adressen eintippen → per Mail, oder für eine Adresse einen Link zum Selbst-Weitergeben. */
/** Persönliche Platzhalter im Einladungstext ohne Wert: [{ key, missing: [E-Mail-Adressen] }] – {Vorname} braucht einen Vornamen,
 *  {Nachname} einen Nachnamen, {Name} wenigstens eins von beiden (wie die Prüfung des Servers). */
function nameGaps(L) {
  const used = new Set([...(invDraft.subject + '\n' + invDraft.body).matchAll(/\{([^{}\n]+)\}/g)].map(m => (varInfo('einladung', m[1])?.key || m[1]).toLowerCase()));
  const has = { vorname: x => !!x.firstName, nachname: x => !!x.lastName, name: x => !!(x.firstName || x.lastName) };
  return ['vorname', 'nachname', 'name'].filter(k => used.has(k)).map(k => ({ key: { vorname: T('Vorname'), nachname: T('Nachname'), name: T('Name') }[k], missing: L.filter(x => !x.bad && !has[k](x)).map(x => x.email) }))
    .filter(g => g.missing.length);
}
const gapText = g => {
  const list = g.missing.slice(0, 5).join(', ') + (g.missing.length > 5 ? ' …' : ''), one = g.missing.length === 1, n = g.missing.length;
  if (g.key === 'Nachname' /* i18n-ok: Platzhalter-Schlüssel */) return one ? tf('{Nachname} steht im Text, aber bei {*} fehlt der Nachname.', (g.missing[0])) : tf('{Nachname} steht im Text, aber bei {*} Adressen fehlt der Nachname: {*}.', n, list);
  if (g.key === 'Name' /* i18n-ok: Platzhalter-Schlüssel */) return one ? tf('{Name} steht im Text, aber bei {*} fehlt der Name.', (g.missing[0])) : tf('{Name} steht im Text, aber bei {*} Adressen fehlt der Name: {*}.', n, list);
  return one ? tf('{Vorname} steht im Text, aber bei {*} fehlt der Vorname.', (g.missing[0])) : tf('{Vorname} steht im Text, aber bei {*} Adressen fehlt der Vorname: {*}.', n, list);
};
function manualCard() {
  const lines = () => invLines.split(/\n/).map(x => x.trim()).filter(Boolean).map(parseLine);
  // Warnung gleich beim Tippen: fehlende Namen, obwohl der Text {Vorname}/{Nachname}/{Name} enthält
  const gapBox = el('div', { class: 'warn', role: 'status', hidden: true });
  const showGaps = () => { const g = nameGaps(lines()); gapBox.hidden = !g.length;
    gapBox.replaceChildren(el('ul', null, g.map(x => el('li', { text: gapText(x) }))), el('p', { class: 'help', style: 'margin:6px 0 0', text: T('Namen hinter die Adresse schreiben (z. B. „ben@example.org, Ben Berg“) oder den Platzhalter aus dem Einladungstext nehmen. So wird nichts verschickt.') })); };
  const ta = el('textarea', { rows: 4, value: invLines, placeholder: T('anna@example.org, Anna Albers\nben@example.org'), 'aria-label': T('E-Mail-Adressen, eine pro Zeile'),
    oninput: e => { invLines = e.target.value; showGaps(); } });
  setTimeout(showGaps);
  const run = async mode => {
    const L = lines(), bad = L.filter(x => x.bad);
    if (!L.length) { toast(T('Bitte mindestens eine E-Mail-Adresse eingeben.')); return; }
    if (bad.length) { toast(tf('Keine E-Mail-Adresse gefunden in: „{*}“', (bad[0].bad)), 6000); return; }
    if (mode === 'link' && L.length !== 1) { toast(T('Ein persönlicher Link geht immer nur für eine Adresse. Bitte nur eine Zeile.'), 6000); return; }
    if (mode === 'mail') {
      if (!invCheck()) return;
      const gaps = nameGaps(L);
      if (gaps.length) { showGaps(); toast(tf('Nicht verschickt: {*}', gapText(gaps[0])), 9000); return; }
      // Beispiel in der Vorschau: die erste Zeile mit Namen (nie ein erfundener Name, wenn der Text Namen einsetzt)
      const ex = L.find(x => x.firstName || x.lastName) || L[0];
      openReview({ what: T('von Hand') + (invHelper ? T(' (als Helfer, ohne Kosten)') : ''), count: () => L.length, example: { Vorname: ex.firstName || '', Nachname: ex.lastName || '' }, recipients: L.map(x => x.email),
        send: async () => {
          // der Server nimmt höchstens 50 Adressen auf einmal – größere Listen in Portionen
          const r = { queued: 0, skipped: [] };
          for (let i = 0; i < L.length; i += 50) {
            const x = await api('orga/einladungen/manuell', { mode, subject: invDraft.subject, message: invDraft.body, entries: L.slice(i, i + 50), helper: invHelper });
            r.queued += x.queued || 0; r.skipped.push(...(x.skipped || []));
          }
          invResult = r; invLines = ''; invHelper = false; toast(r.queued ? (r.queued === 1 ? T('1 Einladung ist unterwegs.') : tf('{*} Einladungen sind unterwegs.', r.queued)) : T('Niemand neu eingeladen.'), 5000); } });
      return;
    }
    try {
      const r = await api('orga/einladungen/manuell', { mode, subject: invDraft.subject, message: invDraft.body, entries: L, helper: invHelper });
      invResult = r; if (mode === 'mail' || r.url) { invLines = ''; invHelper = false; }
      toast(mode === 'link' ? (r.url ? T('Link erzeugt.') : T('Nichts erzeugt.')) : (r.queued ? (r.queued === 1 ? T('1 Einladung ist unterwegs.') : tf('{*} Einladungen sind unterwegs.', r.queued)) : T('Niemand neu eingeladen.')), 5000);
    } catch (e) { toast(e.message, 6000); }
    loadInv(true);
  };
  const res = invResult;
  let linkBox = null;
  if (res && res.url) {
    const i = el('input', { type: 'text', readonly: true, value: res.url, 'aria-label': T('Persönlicher Einladungslink') });
    linkBox = el('div', { class: 'f' }, el('span', { class: 'lbl', text: T('Persönlicher Link') }),
      el('div', { class: 'linkrow' }, i,
        el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: async () => { if (await window.CV.copy(res.url)) { toast(T('Link kopiert.')); } else { i.select(); toast(T('Kopieren ging nicht. Bitte markiere es von Hand.'), 5000); } } }, T('Kopieren')),
        navigator.share ? el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => navigator.share({ title: T('Einladung'), text: T('Deine Einladung zur Anmeldung:'), url: res.url }).catch(() => null) }, T('Teilen')) : null),
      help(T('Gilt nur für diese Person (Name und E-Mail sind vorbelegt). Ein neuer Link für dieselbe Adresse ersetzt diesen.')));
  }
  return el('div', { class: 'card vw-sec' }, el('h3', { text: T('Von Hand einladen') }),
    field(T('E-Mail-Adressen'), ta, T('Eine pro Zeile, gern mit Namen, dann ist er bei der Anmeldung schon eingetragen. Stehen {Vorname}, {Nachname} oder {Name} im Text, braucht jede Zeile den passenden Namen. Nur an Leute schicken, die das auch möchten. Verschickt wird der Einladungstext oben.')),
    el('div', { class: 'actions' },
      el('label', { class: 'btn btn-soft btn-sm file-btn' }, T('Aus Datei übernehmen (.xlsx, .csv) …'),
        el('input', { type: 'file', accept: '.xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', class: 'sr-only',
          onchange: e => { const f = e.target.files[0]; e.target.value = ''; if (f) importInviteFile(f); } })),
      el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: importFormatPopup }, T('Welches Format? · Vorlage'))),
    el('label', { class: 'switch' }, el('span', null, el('b', { text: T('Helfer, ohne Kosten') }), el('small', { text: T('Für alle Adressen oben: Die Einladung sagt, dass sie nichts zahlen; wer sich über den Link anmeldet, ist gleich als Helfer markiert (0 €). Begleitpersonen zahlen normal; Haken je Person in der Anmeldung.').replaceAll('€', window.CV.currencySymbol) })),
      el('input', { type: 'checkbox', role: 'switch', 'aria-label': T('Helfer, ohne Kosten'), checked: invHelper, onchange: e => { invHelper = e.target.checked; } })),
    gapBox,
    el('div', { class: 'actions' },
      el('button', { class: 'btn btn-primary', type: 'button', disabled: inv.mailReady ? null : true, onclick: () => run('mail') }, T('Per Mail einladen')),
      el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => run('link') }, T('Link erzeugen (eine Adresse)'))),
    inv.mailReady ? null : help(T('Ohne eingerichteten Mailversand geht nur „Link erzeugen“. Den Link schickst du dann selbst, z. B. per Messenger.')),
    res && res.skipped && res.skipped.length ? el('div', { class: 'warn' }, el('b', { text: T('Übersprungen') }), el('ul', null, res.skipped.map(x => el('li', { text: x.email + ' – ' + x.reason })))) : null,
    linkBox);
}

/* ---------- Speichern ---------- */
/** Alles aus der Leiste speichern; true = es hat geklappt. */
async function saveAll() {
  tried = true; saveErr = '';
  const open = openProblems()[0];
  if (open) { syncSave(); showProblem(open); return false; } // Meldung steht am Feld und in der Leiste
  // Bis die Antwort da ist, nimmt der Bereich nichts an: Sie ersetzt den Entwurf, Getipptes ginge sonst unbemerkt verloren
  const b = $('save'), no = $('discard'), main = $('main'); b.disabled = no.disabled = main.inert = true; $('save-state').textContent = T('Wird gespeichert …');
  try {
    for (const f of forms.filter(x => x.dirty() || (x === forms[0] && bad.size))) await f.save();
    inv = null; // Einladungen zeigen den Stand der Anmeldung – nach dem Speichern neu laden
    const notes = saveNotes.splice(0); syncSave(); render(); toast([T('Gespeichert.'), ...notes].join(' '), notes.length ? 15000 : undefined); return true;
  }
  catch (e) { saveErr = e.message; if (/Pauschalreise|package/i.test(e.message)) folds.set('travel', true); syncSave(); render(); return false; } // steht in der Leiste, bis etwas geändert wird
  finally { b.disabled = no.disabled = main.inert = false; }
}
$('save').addEventListener('click', saveAll);
liveNumbers(document, say);
const discardAll = () => { forms.forEach(f => { if (f.dirty() || (f === forms[0] && bad.size)) f.discard(); }); syncSave(); render(); };
$('discard').addEventListener('click', discardAll);

/* ---------- Start ---------- */
async function start() {
  $('to-board').href = '/c/' + SLUG; $('vw-home').href = '/c/' + SLUG + '/verwaltung';
  // „Verwaltung“ in der Leiste oben, wenn man schon hier ist: ohne Neuladen an den Anfang
  document.addEventListener('click', e => { if (e.target.closest?.('#ls-verwaltung') && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); history.pushState(null, '', location.pathname); route(); } });
  for (const id of ['vw-home', 'vw-up']) $(id).addEventListener('click', e => { e.preventDefault(); history.pushState(null, '', location.pathname); route(); });
  try {
    if (ls('cv.adminToken')) isAdmin = !!(await rootApi('/api/admin/me').catch(() => ({}))).admin;
    if (isAdmin) SECTIONS.push(...PIN.adminSections, protokollSection({ el, rootApi, toast, help, SLUG, render: () => render() }));
    openHashGroup(); // erst jetzt sind auch die Admin-Bereiche dabei
    const d = await api('orga/anmeldung');
    renewStaffPush({ api, SLUG, admin: isAdmin }); // nebenher
    accept(d);
    syncBoardLink();
    setHeader(d.con);
    // ohne #bereich immer am Anfang: am PC der Überblick, am Handy das Menü
    route();
  } catch (e) {
    if (e instanceof TypeError || e instanceof ReferenceError) throw e; // Dateien passen nicht zusammen (kurz nach einem Update): stoerung.js lädt neu
    if (e.status !== 410 && (!token() || e.status === 403)) e.status = 401; // ohne Anmeldung: Entwürfe melden 404 – trotzdem den Hinweis zur Anmeldung zeigen
    $('vw').classList.remove('list'); $('nav').replaceChildren();
    if (e.status === 401 && ls('cv.adminToken')) { // hier stand eine Anmeldung, die der Server nicht mehr kennt
      localStorage.removeItem('cv.adminToken'); dispatchEvent(new Event('cv-admin'));
      const demo = await fetch('/api/demo').then(r => r.json()).then(d => !!d.demo).catch(() => false);
      $('main').replaceChildren(el('div', { class: 'card lock' }, el('div', { class: 'lock-ic' }, ico('schloss')), el('h2', { text: T('Deine Anmeldung ist abgelaufen') }),
        el('p', { class: 'help', text: T('Melde dich neu an, dann geht es hier weiter.') }),
        demo ? el('button', { class: 'btn btn-primary', type: 'button', onclick: () => document.querySelector('.demo-main')?.click() }, T('Als Demo-Admin ausprobieren')) : el('button', { class: 'btn btn-primary', type: 'button', onclick: async () => { if (await (await import('/sitzung.js')).sessionExpired('admin', true)) location.reload(); } }, T('Neu anmelden'))));
      return;
    }
    $('main').replaceChildren(el('div', { class: 'card lock' },
      el('div', { class: 'lock-ic' }, ico(e.status === 410 ? 'archiv' : 'schloss')),
      el('h2', { text: e.status === 410 ? T('Diese Con ist vorbei') : e.status === 401 || e.status === 403 ? T('Nur für die Orga') : T('Das hat nicht geklappt') }),
      el('p', { class: 'help', text: e.status === 401 || e.status === 403
        ? T('Als Admin meldest du dich hier an. Mit einem Orga-Link: Öffne den Link noch einmal, dann kommst du hinein.')
        : e.message }),
      e.status === 401 || e.status === 403 ? el('button', { class: 'btn btn-primary', type: 'button', onclick: async () => { if (await (await import('/sitzung.js')).sessionExpired('admin', 'neu')) location.reload(); } }, // i18n-ok: Schalter
        T('Als Admin anmelden')) : null,
      el('a', { class: 'btn ' + (e.status === 401 || e.status === 403 ? 'btn-ghost' : 'btn-primary'), href: '/c/' + SLUG }, T('Zur Pinnwand'))));
  }
}
start().then(() => window.CV_READY?.());
