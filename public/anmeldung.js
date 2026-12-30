// Anmeldeseite einer Con (/c/<kürzel>/anmeldung) – Infotext, Formular mit Begleitpersonen, Kosten, „Meine Anmeldung“.
// Der Schlüssel für „Meine Anmeldung“ kommt aus dem Link (#t=…) und bleibt auf diesem Gerät gespeichert.
import { plainText, renderRich } from './textformat.js';
import { rateText, taxOn } from './steuer.js';
import { landOf } from './laender.js';
import { nameList, roomName, roomSplitText } from './zimmerwunsch.js';
import { T, tf, pluralT } from './verwaltung-i18n.js';
import { flag, gapText, unflagAll } from './pflichtfelder.js';
import { discountShares } from './zahlwege.js';
const $ = id => document.getElementById(id);
/** Vorschau: echte Seite, nichts wird gesendet. #vorschau (aus der Verwaltung) zeigt die Texte des Entwurfs, #vorschau-con (aus der Leiste) die gespeicherten. */
const inPreview = () => /^#vorschau(-con)?$/.test(location.hash), PREVIEW = inPreview(), SAVED = location.hash === '#vorschau-con';
addEventListener('hashchange', () => { if (PREVIEW !== inPreview()) location.reload(); });
const SLUG = (location.pathname.match(/^\/c\/([a-z0-9-]{3,40})/) || [])[1] || '';
// „/anmeldung“ ohne Con: Auf der Startseite stehen alle Cons mit offener Anmeldung
if (!SLUG) { location.replace('/'); await new Promise(() => { /* Seite wechselt */ }); }
const API = '/api/c/' + SLUG + '/';
const KEY = 'cv.' + SLUG + '.reg';
const store = { get: () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } }, set: v => { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch { /* privat */ } } };

function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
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
async function api(path, body, reg, inviteTok) {
  if (PREVIEW && body !== undefined) throw new Error('Vorschau: Es wird nichts gesendet oder gespeichert.');
  const headers = { 'content-type': 'application/json' };
  if (reg) headers['x-reg'] = reg;
  if (inviteTok) headers['x-invite'] = inviteTok;
  if (path === 'anmeldung/pinnwand') { try { headers['x-account'] = (JSON.parse(localStorage.getItem('cv.account') || 'null') || {}).token || ''; } catch { /* nicht mit Konto angemeldet */ } }
  const t = (() => { try { return localStorage.getItem('cv.' + SLUG + '.orgaSession') || localStorage.getItem('cv.adminToken') || ''; } catch { return ''; } })();
  if (t && path === 'anmeldung' && body) headers.authorization = 'Bearer ' + t; // Orga darf auch außerhalb der Anmeldezeit eintragen
  else if (t) headers['x-cv-orga'] = t; // Entwurf: Orga/Admin kommt hinein (zum Ansehen vor dem Veröffentlichen), zählt aber nicht als Orga
  let res;
  try { res = await fetch(API + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new Error('Keine Verbindung zum Server. Bitte gleich noch einmal versuchen.'); }
  const data = await window.CV.json(res);
  if (!res.ok) { const e = new Error(data.error || 'Unbekannter Fehler (' + res.status + ').'); e.status = res.status; e.data = data; throw e; }
  return data;
}
let toastT = 0;
window.addEventListener('cv-theme-change', e => toast(e.detail, 1800));
function toast(msg, ms = 3500) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms); }

/* ---------- Text und Zahlen ---------- */
const euro = c => (c / 100).toLocaleString((window.CV?.moneyLocale || 'de-DE'), { style: 'currency', currency: window.CV.currency });
const dTxt = d => new Date(d + 'T12:00:00Z').toLocaleDateString((window.CV?.locale || 'de-DE'), { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
/** Nächte kurz: zusammenhängend „Do., 25.11. – So., 28.11. (3 Nächte)“, sonst die Anreisetage. */
function nightsTxt(days) {
  const n = days.length, run = days.every((d, i) => !i || plus1(days[i - 1]) === d);
  return run ? dTxt(days[0]) + ' – ' + dTxt(plus1(days[n - 1])) + ' (' + n + (n === 1 ? ' Nacht' : ' Nächte') + ')' : days.map(d => dTxt(d) + ' → ' + dTxt(plus1(d))).join(', ');
}
/** Tage eines Tagesgasts: ab drei Tagen am Stück „Mi., 21.4. – Mo., 3.5. (13 Tage)“ statt jeden einzeln. */
function daysTxt(days) {
  const runs = []; for (const d of [...days].sort()) { const r = runs[runs.length - 1]; if (r && plus1(r[r.length - 1]) === d) r.push(d); else runs.push([d]); }
  return runs.flatMap(r => r.length > 2 ? [dTxt(r[0]) + ' – ' + dTxt(r[r.length - 1])] : r.map(dTxt)).join(', ') + (days.length > 2 ? ' (' + days.length + ' Tage)' : '');
}
const plus1 = d => new Date(Date.parse(d + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
/** Text mit Absätzen; https-Adressen werden zu Links (ohne HTML aus dem Text zu übernehmen). */
/** Infotext der Orga: Absätze, **fett**, *kursiv*, Listen, Links (Schreibweise: textformat.js). */
const richText = t => renderRich(t, 'info');

/* ---------- Zustand ---------- */
let F = null;        // Formulardaten der Con (GET anmeldung)
let mine = null;     // eigene Anmeldung (GET anmeldung/meine)
let form = null;     // bearbeitete Eingaben
let invite = null;   // Vorbelegung aus einem Einladungslink
let inviteTok = '';  // Schlüssel dieses Links (Helfer-Einladung: kostenlos)
const token = () => store.get();
const blankPerson = () => ({ firstName: '', lastName: '', nickname: '', usernameWish: '', email: '', stay: F.overnight ? 'night' : 'day', days: null, lodgingTypeId: '', meals: true, diet: 'normal', allergies: '', roommateWish: '', roomGroup: 0, minor: false, guardian: '', gender: '', smoker: '', tariffId: '', mealAnswers: {}, cookOffers: {} });
const rule = stay => F.meals[stay === 'night' ? 'night' : 'day'];
const daysFor = stay => stay === 'night' ? F.nights : F.days;

/* ---------- Entwurf auf diesem Gerät ----------
 * Halb ausgefüllt und Seite zu? Beim nächsten Öffnen sind die Eingaben wieder da – aber nur unkritische:
 * E-Mail, Namen, Nickname, Wunsch-Benutzername, Übernachtung/Tagesgast, Tage, Zimmerart, mit/ohne Verpflegung.
 * Nie gespeichert: Tarif (kann auf Lebensumstände schließen lassen), Ernährung, Allergien, Geschlecht, Rauchen,
 * Minderjährig/Begleitung, Zimmerwunsch und Zimmeraufteilung, Essensantworten, Kommentar, Einwilligungen (geteilte Geräte!).
 * Tarif und Ernährung stehen nach dem Wiederherstellen auf „nicht gewählt“ – sonst ginge eine Vorbelegung
 * (Normalpreis, „Alles“) still als Auswahl durch. Weg beim Absenden, nach der Con und per Knopf. */
const DRAFT = 'cv.' + SLUG + '.entwurf';
const DRAFT_P = ['firstName', 'lastName', 'nickname', 'usernameWish', 'email', 'stay', 'days', 'lodgingTypeId', 'meals'];
let draftBack = false; // Entwurf wurde beim Öffnen wiederhergestellt
const draft = {
  clear() { try { localStorage.removeItem(DRAFT); } catch { /* privat */ } },
  get() {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT) || 'null');
      if (!d || !Array.isArray(d.persons) || !(d.until >= new Date().toLocaleDateString('sv-SE'))) { this.clear(); return null; }
      return d;
    } catch { return null; }
  },
  save() {
    if (!form) return;
    const persons = form.persons.map(p => Object.fromEntries(DRAFT_P.map(k => [k, p[k] ?? null])));
    const any = form.email || persons.some(p => p.firstName || p.lastName || p.nickname);
    try { any ? localStorage.setItem(DRAFT, JSON.stringify({ until: F.con.lastDay, email: form.email, persons })) : this.clear(); } catch { /* voll/privat */ }
  },
  /** Gespeicherten Stand prüfen: nur, was dieses Formular gerade anbietet. */
  apply(d) {
    const ids = new Set((F.lodgingTypes || []).map(t => t.id));
    form.email = typeof d.email === 'string' ? d.email : '';
    form.persons = d.persons.slice(0, F.maxPersons).map(x => {
      const p = blankPerson();
      for (const k of ['firstName', 'lastName', 'nickname', 'usernameWish', 'email']) if (typeof x[k] === 'string') p[k] = x[k];
      if ((x.stay === 'night' && F.overnight) || (x.stay === 'day' && F.dayGuests)) p.stay = x.stay;
      const ok = daysFor(p.stay) || [];
      if (Array.isArray(x.days)) { const days = x.days.filter(v => ok.includes(v)); p.days = days.length ? days : null; }
      if (ids.has(x.lodgingTypeId)) p.lodgingTypeId = x.lodgingTypeId;
      if (typeof x.meals === 'boolean') p.meals = x.meals;
      p.tariffId = null; p.diet = ''; // neu wählen lassen (zählt bis dahin als fehlende Angabe)
      return p;
    });
    if (!form.persons.length) form.persons = [blankPerson()];
  },
};

/* ---------- Sprachwechsel mitten im Formular ----------
 * Er lädt die Seite neu. Damit nichts verloren geht, wandern alle Eingaben dieses eine Mal mit: nur in diesem Reiter (sessionStorage),
 * beim Laden sofort gelöscht und höchstens eine Minute gültig. Der Entwurf oben bleibt davon unberührt. */
const CARRY = 'cv.' + SLUG + '.sprachwechsel';
let editing = false;
let carry = (() => { try { const c = JSON.parse(sessionStorage.getItem(CARRY) || 'null'); sessionStorage.removeItem(CARRY); return c && Date.now() - c.at < 6e4 && Array.isArray(c.form?.persons) && c.form.persons.length ? c : null; } catch { return null; } })();
addEventListener('cv:sprachwechsel', () => {
  if (PREVIEW || !form || !document.querySelector('form.reg-form')) return;
  try { sessionStorage.setItem(CARRY, JSON.stringify({ at: Date.now(), edit: editing, id: editing ? mine.ref : '', step, stepMax, draftBack, form })); } catch { /* privat: dann bleibt nur der Entwurf */ }
});

/* ---------- Namen ---------- */
const fullName = p => ((p.firstName || '') + ' ' + (p.lastName || '')).trim();
/** Kurzname in Kosten und Hinweisen: der Vorname; kommt er mehrfach vor, mit Nachnamen (und Nickname). */
function whoName(list, p, i) {
  const low = s => String(s || '').trim().toLowerCase(), first = String(p.firstName || '').trim(), full = fullName(p);
  if (!first) return i ? 'Begleitperson ' + i : 'Du';
  if (list.filter(q => low(q.firstName) === low(first)).length < 2) return first;
  return list.filter(q => low(fullName(q)) === low(full)).length < 2 || !p.nickname ? full : full + ' (' + p.nickname + ')';
}
/* Aufsichtsperson aus dieser Anmeldung: Wird ihr Name noch geändert, zieht das Feld mit. Ein anderer, selbst eingetragener Name bleibt. */
const guardOf = new WeakMap();
const adults = p => form.persons.filter(x => x !== p && !x.minor && fullName(x));
function linkGuardian(p) { const g = String(p.guardian || '').trim(), x = g && adults(p).find(q => fullName(q) === g); if (x) guardOf.set(p, x); else guardOf.delete(p); }
function nameChanged(x) {
  form.persons.forEach((p, i) => {
    const card = document.querySelectorAll('.person')[i]; if (!card) return;
    if (guardOf.get(p) === x) { p.guardian = fullName(x); const g = card.querySelector('[data-k=guardian]'); if (g) g.value = p.guardian; }
    card.querySelector('datalist')?.replaceChildren(...adults(p).map(q => el('option', { value: fullName(q) })));
  });
  refreshRooms();
}

/* ---------- Wer möchte mit wem in ein Zimmer? ----------
 * form.roomMode ist die gewählte Art: 'any' egal, 'together' alle zusammen, 'apart' getrennt (bei zweien), 'split' selbst aufteilen.
 * p.roomGroup: 0 = egal, 1–6 = Zimmer A–F innerhalb der Anmeldung. Was wirklich gesendet wird, sagt roomGroupOf().
 * Aufgeteilt werden Einheiten: Ein Kind unter 18 kommt immer zu seiner Aufsichtsperson und steht deshalb mit ihr in einer Zeile. */
const sleepers = () => form.persons.filter(p => p.stay === 'night');
/** Aufsichtsperson aus dieser Anmeldung, die auch übernachtet – sonst die Person selbst */
function roomHead(p) {
  const name = String(p.guardian || '').trim(), g = p.minor ? guardOf.get(p) || (name && adults(p).find(q => fullName(q) === name)) : null;
  return g && g.stay === 'night' && form.persons.includes(g) ? g : p;
}
/** Zimmer-Einheiten: [[Bert, Kim], [Lea]] – die Aufsichtsperson steht vorn */
function roomUnits() {
  const units = new Map();
  for (const p of sleepers()) { const h = roomHead(p); if (!units.has(h)) units.set(h, [h]); if (h !== p) units.get(h).push(p); }
  return [...units.values()];
}
const roomsAsked = () => F.overnight && F.roommateWish !== false;
const roomsShown = () => roomsAsked() && roomUnits().length > 1;
/** Die Art aus gespeicherten Werten ableiten. */
function roomModeFrom() {
  const g = roomUnits().map(u => u[0].roomGroup || 0);
  if (g.every(x => !x)) return 'any';
  if (g[0] && g.every(x => x === g[0])) return 'together';
  return g.length === 2 && g[0] && g[1] ? 'apart' : 'split';
}
/** Die Art passend zur Zahl der Einheiten: getrennt gibt es nur bei zweien, selbst aufteilen erst ab drei. */
function roomMode() {
  const n = roomUnits().length;
  if (form.roomMode === 'apart' && n > 2) return 'split';
  if (form.roomMode === 'split' && n === 2) { const m = roomModeFrom(); return m === 'split' ? 'any' : m; }
  return form.roomMode;
}
/** Wert, der mitgeschickt wird. Wird nicht gefragt (Übernachtung gesperrt, abgeschaltet), bleibt Gespeichertes stehen. */
function roomGroupOf(p) {
  if (p.stay !== 'night') return 0;
  if (!roomsAsked()) return p.roomGroup || 0;
  const units = roomUnits(), m = roomMode(), h = roomHead(p);
  if (units.length < 2) return 0;
  return m === 'together' ? 1 : m === 'apart' ? units.findIndex(u => u[0] === h) + 1 : m === 'split' ? h.roomGroup || 0 : 0;
}
function chooseRooms(mode) {
  // Von „zusammen“ oder „getrennt“ zum Aufteilen: mit dem weitermachen, was gerade gilt
  const before = roomMode();
  if (before === 'together' || before === 'apart') sleepers().map(p => [p, roomGroupOf(p)]).forEach(([p, g]) => { p.roomGroup = g; });
  form.roomMode = mode;
}
/** Name im Zimmerteil: wie in den Kosten, Platzhalter („Du“, „Begleitperson 1“) übersetzt. */
const roomWho = p => { const n = whoName(form.persons, p, form.persons.indexOf(p)); return String(p.firstName || '').trim() ? n : T(n); };
/** Wer ist in welchem Zimmer der Aufteilung? [[1, [Tina, Max]], [0, [Lea]]] – „Egal“ steht hinten */
function roomGroups() {
  const groups = new Map();
  for (const p of sleepers()) { const g = roomGroupOf(p); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(p); }
  return [...groups].sort((a, b) => (a[0] || 9) - (b[0] || 9));
}
/** „Zimmer A: Tina und Max · Egal: Lea“ */
const roomLine = groups => groups.map(([g, members]) => roomName(g) + ': ' + nameList(members.map(roomWho))).join(' · ');
/** Zusammenfassung und weiche Hinweise (nichts davon blockiert). */
function roomFeedback(box) {
  const mode = roomMode(), groups = roomGroups(), warns = [];
  for (const [g, members] of groups) {
    if (!g || members.length < 2 || F.roomChoice === false) continue;
    const ids = [...new Set(members.map(p => p.lodgingTypeId).filter(Boolean))], t = F.lodgingTypes.find(x => x.id === ids[0]);
    if (ids.length > 1) warns.push(tf('{*}: Ihr habt verschiedene Zimmerarten gewählt. Wer zusammen in ein Zimmer möchte, wählt am besten dieselbe.', nameList(members.map(roomWho))));
    else if (t && members.length > t.beds) warns.push(tf('In „{*}“ ist normal Platz für {*}, gewünscht sind {*}. Die Orga prüft, ob es trotzdem geht, oder teilt euch auf.', t.name, pluralT(t.beds, 'Person', 'Personen'), members.length));
  }
  const sum = mode !== 'split' ? null : el('p', { class: 'room-split-sum', 'aria-live': 'polite', text: roomLine(groups) });
  box.replaceChildren(...[sum, ...warns.map(text => el('div', { class: 'warn', role: 'note', text }))].filter(Boolean));
}
function fillRooms(card) {
  card.hidden = !roomsShown();
  if (card.hidden) return card.replaceChildren();
  const units = roomUnits(), mode = roomMode(), feedback = el('div', { class: 'room-split-notes', translate: 'no' });
  if (mode === 'apart') units.forEach((u, i) => { u[0].roomGroup = i + 1; });
  const pick = (v, title, hint) => el('label', null,
    el('input', { type: 'radio', name: 'roomsplit', value: v, checked: mode === v, onchange: () => { chooseRooms(v); fillRooms(card); card.querySelector('input:checked')?.focus({ preventScroll: true }); } }),
    el('span', null, el('b', { text: title }), hint ? el('small', { text: hint }) : null));
  const rows = mode !== 'split' ? null : [el('div', { class: 'room-split', translate: 'no' }, units.map(u => {
    const p = u[0], who = nameList(u.map(roomWho)), count = Math.min(6, Math.max(units.length, p.roomGroup || 0));
    return el('div', { class: 'room-split-row' }, el('span', { text: who }),
      el('select', { 'aria-label': tf('Zimmer für {*}', who), onchange: e => { chooseRooms('split'); p.roomGroup = Number(e.target.value); roomFeedback(feedback); } },
        Array.from({ length: count + 1 }, (_, g) => el('option', { value: String(g), selected: g === (p.roomGroup || 0) ? true : null, text: roomName(g) }))));
  })), el('p', { class: 'help' }, el('span', { text: 'A, B, C meint nur eure Aufteilung, nicht die Zimmernummern im Haus.' }),
    units.some(u => u.length > 1) ? [' ', el('span', { text: 'Unter 18 geht es immer mit der Aufsichtsperson in ein Zimmer.' })] : null)];
  card.replaceChildren(...[
    el('h2', { class: 'section-title', id: 'rooms-q' }, 'Wer möchte mit wem in ein Zimmer?', el('span', { class: 'opt', text: ' (freiwillig)' })),
    el('p', { class: 'help', text: 'Eure Angabe berücksichtigt die Orga beim Verteilen der Zimmer. Eine Garantie ist sie nicht.' }),
    el('div', { class: 'rooms-pick', role: 'radiogroup', 'aria-labelledby': 'rooms-q' },
      pick('any', 'Egal', 'Die Orga teilt euch ein, möglichst zusammen.'), pick('together', 'Alle zusammen in ein Zimmer'),
      units.length === 2 ? pick('apart', 'Lieber in getrennte Zimmer') : pick('split', 'Selbst aufteilen')),
    rows, feedback].flat().filter(Boolean));
  roomFeedback(feedback);
}
function roomsCard() { const card = el('div', { class: 'card vw-sec', id: 'rooms-card', 'data-step': 2 }); fillRooms(card); return card; }
function refreshRooms() { const card = $('rooms-card'); if (card) fillRooms(card); }

/* ---------- Kosten (wie auf dem Server; maßgeblich ist der Server) ---------- */
/** „−50 %“, „−5,00 € pro Nacht/Tag“, „−10,00 € einmal“ */
/** Modul „Preise & Zahlung“ an? Aus: kostenlose Con – keine Kosten, kein Tarif, kein Zahlungstext. */
const payOn = () => !(F && F.modules && F.modules.zahlung === false);
/** Kostet diese Anmeldung etwas? Sonst ist von Zahlung keine Rede. */
const costs = m => payOn() && m.amount > 0;
const tariffEffect = t => t.kind === 'percent' ? '−' + t.amount + ' %' : '−' + euro(t.amount) + (t.per === 'once' ? ' einmal' : ' pro Nacht/Tag');
/** Helfer, ohne Kosten: von der Orga festgelegt – oder die eingeladene Person einer Helfer-Einladung (steht zuerst). */
const isHelper = p => !!p.helper || !!(invite && invite.helper && form && form.persons[0] === p);
/** Kostenzeilen einer Person; in den USA kommt die Sales Tax als eigene Zeile dazu (wie src/module/anmeldung/registration.ts). */
function personCost(p, off = 0) {
  const net = reducedCost(p), lines = off > 0 ? [...net, ['Rabatt: ' + payPick().name, -off]] : net, tax = taxOn(lines.reduce((a, l) => a + l[1], 0), F.salesTax || 0);
  return tax > 0 ? [...lines, ['Sales Tax', tax]] : lines;
}
/** Gewählter Zahlungsweg – nur, wenn es für einen Weg Rabatt gibt. */
const payChoice = () => (payOn() && F.payChoice) || [];
const payPick = () => payChoice().find(w => w.key === form.payWay);
/** Muss noch gewählt werden? Eine frühere Anmeldung ohne Wahl darf so bleiben. */
const payOpen = () => payChoice().length > 0 && !payPick() && !(editing && !mine?.payWay) && !form.persons.every(isHelper);
/**
 * Beim Ändern: Ist die Buchung noch dieselbe (Aufenthalt, Tage, Zimmerart, Essen, Tarif, Zahlungsart)? Dann bleibt der vereinbarte Betrag, auch wenn sich die Preise
 * inzwischen geändert haben. Der Server prüft dasselbe (bookKey in signup.ts).
 */
function sameBooking() {
  if (!editing || !mine || !form || mine.persons.length !== form.persons.length || (payPick() && form.payWay !== (mine.payWay || ''))) return false;
  return form.persons.every((p, i) => { const o = mine.persons[i], all = daysFor(p.stay), days = (p.days || all).filter(d => all.includes(d)), r = rule(p.stay);
    return p.stay === o.stay && days.length === o.days.length && (p.stay === 'night' && F.roomChoice !== false ? p.lodgingTypeId || '' : '') === (o.lodgingTypeId || '') && (r === 'required' || (r === 'optional' && !!p.meals)) === !!o.meals
      && ((F.tariffs || []).some(t => t.id === p.tariffId) ? p.tariffId : '') === (o.tariffId || '') && !!p.helper === !!o.helper; });
}
/** Hat die Orga den Betrag festgelegt, bleibt er auch nach einer Änderung der Buchung (der Server rechnet genauso). */
const agreedPrice = () => !!(editing && mine?.agreed && !form.persons.every(isHelper));
/**
 * Preis hat sich beim Absenden geändert und die Seite kommt auch mit der neuen Preisliste auf einen anderen Betrag: Dann gilt der Betrag des Servers, solange die Buchung
 * dieselbe bleibt. { key, amount }
 */
let serverPrice = null;
const bookingKey = () => JSON.stringify([editing, form.payWay || '', form.persons.map(p => [p.stay, p.days, p.lodgingTypeId || '', !!p.meals, p.tariffId || '', !!p.helper])]);
/** Kostenzeile aus dem Server: „Übernachtung im Doppelzimmer × 2“. Der Text wird übersetzt, die Anzahl nicht. */
const costText = l => l.tariff || l.tax ? l.label : [el('span', { text: l.label.replace(' pro Nacht', '').replace(' pro Tag', '') }), ' × ' + l.qty];
/** Kostenzeilen aller Personen, mit dem Rabatt für den Zahlungsweg (ein fester Betrag gilt nur einmal je Anmeldung). */
function allCosts() {
  if (serverPrice && serverPrice.key === bookingKey()) return form.persons.map((_, i) => i ? [] : [['Betrag nach den jetzigen Preisen', serverPrice.amount]]);
  if (agreedPrice()) return form.persons.map((_, i) => i ? [] : [['Betrag wie bisher', mine.amount]]);
  if (sameBooking()) return mine.linesMatch ? mine.persons.map(p => p.cost.map(l => [costText(l), l.sum])) : mine.persons.map((_, i) => i ? [] : [['Betrag wie bisher', mine.amount]]);
  const off = discountShares(payPick()?.discount, form.persons.map(p => reducedCost(p).reduce((a, l) => a + l[1], 0)), form.persons.map(isHelper));
  return form.persons.map((p, i) => personCost(p, off[i]));
}
const discountText = d => (d.kind === 'percent' ? String(d.amount / 100).replace('.', window.CV?.lang === 'en' ? '.' : ',') + ' %' : euro(d.amount));
/** „Wie möchtest du bezahlen?“ */
function payChoiceCard() {
  const ways = payChoice(); if (!ways.length || form.persons.every(isHelper)) return null;
  if (editing && mine.payWayFixed) return null; // schon bezahlt: Der Weg steht fest
  return el('div', { class: 'card vw-sec', id: 'pay-choice', 'data-step': 4 }, el('div', { class: 'f' }, el('span', { class: 'lbl', id: 'pay-q', text: 'Wie möchtest du bezahlen?' }),
    el('div', { class: 'rooms-pick', role: 'radiogroup', 'aria-labelledby': 'pay-q' }, ways.map(w => el('label', null,
      el('input', { type: 'radio', name: 'payway', value: w.key, checked: form.payWay === w.key, onchange: () => { form.payWay = w.key; refreshCost(); } }),
      el('span', null, el('b', { translate: w.own || w.key === 'paypal' || w.key === 'wero' ? 'no' : null, text: w.name }), w.discount ? el('small', { translate: 'no', text: tf('{*} Rabatt', discountText(w.discount)) }) : null)))),
    el('p', { class: 'help', text: editing && mine.status === 'confirmed' ? 'Der Betrag richtet sich nach deiner Wahl.' : 'Der Betrag richtet sich nach deiner Wahl. Bezahlt wird erst nach der Zusage, bis dahin kannst du sie ändern.' })));
}
/** Mit Tarif: Ermäßigung als eigene Zeile, höchstens so viel wie der Preis. */
function reducedCost(p) {
  if (isHelper(p)) return [];
  const base = basePersonCost(p), t = p.tariffId && (F.tariffs || []).find(x => x.id === p.tariffId);
  if (!t || !base.length) return base;
  const n = (p.days || daysFor(p.stay)).length, sum = base.reduce((a, l) => a + l[1], 0);
  const off = Math.min(sum, t.kind === 'percent' ? Math.round(sum * t.amount / 100) : t.per === 'once' ? t.amount : n * t.amount);
  return off > 0 ? [...base, [t.label + ' (' + tariffEffect(t) + ')', -off]] : base;
}
function basePersonCost(p) {
  const n = (p.days || daysFor(p.stay)).length, r = rule(p.stay), chosen = r === 'optional' && p.meals;
  if (!n) return [];
  // „immer dabei“: Preis inkl. Verpflegung; „wählbar“: eigener Preis mit Verpflegung
  const what = r === 'required' ? ' inkl. Verpflegung' : chosen ? ' mit Verpflegung' : '';
  if (p.stay === 'night') {
    const nn = ', ' + n + (n === 1 ? ' Nacht' : ' Nächte');
    if (F.singlePrice) return [['Übernachtung' + what + nn, n * (chosen ? F.prices.nightMeals : F.prices.night)]];
    const t = F.lodgingTypes.find(x => x.id === p.lodgingTypeId);
    return t ? [[t.name + what + nn, n * (chosen ? t.priceNightMeals : t.priceNight)]] : [];
  }
  return [[(F.selfStay ? 'Teilnahme' : 'Tagesgast') + what + ', ' + n + (n === 1 ? ' Tag' : ' Tage'), n * (chosen ? F.prices.dayGuestMeals : F.prices.dayGuest)]];
}

/* ---------- Start ---------- */
/** Formulardaten der Con laden. */
async function loadF() {
  const x = await api('anmeldung');
  x.selfStay = !x.overnight; // vor der nächsten Zeile merken: nur dann kümmert sich wirklich jeder selbst
  if (x.overnight && x.dayGuests && !x.totalPlaces && !x.lodgingTypes.length) x.overnight = false; // noch keine Zimmer angelegt: Übernachtung wäre eine Sackgasse
  F = x;
}
/** Beim Absenden galt ein anderer Preis als angezeigt: neue Preise laden, alle Eingaben behalten, den neuen Betrag zeigen. Gespeichert wird erst beim nächsten Absenden. */
async function priceChanged(edit, was, amount) {
  await loadF();
  if (edit) { mine = await api('anmeldung/meine', undefined, token()); form.baseSum = payOn() ? mine.amount : 0; }
  else if (inviteTok) { try { invite = await api('einladung', undefined, null, inviteTok); } catch { invite = null; } }
  if (!edit) for (const p of form.persons) if (p.tariffId && !(F.tariffs || []).some(t => t.id === p.tariffId)) p.tariffId = null; // Tarif gibt es nicht mehr: neu wählen
  serverPrice = null;
  if (costTotal() !== amount) serverPrice = { key: bookingKey(), amount };
  renderForm(edit);
  const box = $('form-err'), now = costTotal(); if (!box) return;
  box.replaceChildren(el('b', { text: 'Der Preis hat sich geändert, während du das Formular ausgefüllt hast.' }), el('p', { style: 'margin:6px 0 0', text: tf('Bisher {*}, jetzt {*}. Es wurde noch nichts gespeichert. Bitte prüf die Übersicht und sende erst danach ab.', euro(was), euro(now)) }));
  box.tabIndex = -1; box.focus({ preventScroll: true }); box.scrollIntoView({ block: 'center' });
}
async function start() {
  $('open-privacy').onclick = async () => (await import('/melden.js')).openReport({ slug: SLUG, kind: 'privacy' });
  $('to-board').href = '/c/' + SLUG;
  $('home').href = '/c/' + SLUG + '/anmeldung';
  const m = location.hash.match(/^#t=([\w-]{20,})$/), mi = location.hash.match(/^#i=([\w-]{20,})$/), mo = location.hash.match(/^#abmelden=([\w-]{20,})$/);
  if (m) store.set(m[1]);
  if (m || mi || mo) { try { history.replaceState(null, '', location.pathname); } catch { /* egal */ } }
  try {
    await loadF();
    document.title = 'Anmeldung · ' + F.con.name; $('con-name').textContent = F.con.name;
    $('con-when').textContent = 'Anmeldung · ' + dTxt(F.con.firstDay) + (F.con.lastDay !== F.con.firstDay ? ' – ' + dTxt(F.con.lastDay) : '');
    if (F.con.logoUrl) $('con-logo').src = F.con.logoUrl;
    if (F.modules && F.modules.pinnwand === false) $('to-board').hidden = true; // Con ohne Pinnwand
  } catch (e) {
    $('main').replaceChildren(el('div', { class: 'card lock' }, el('div', { style: 'font-size:40px', text: '🔒' }), el('h2', { text: 'Anmeldung nicht verfügbar' }), el('p', { class: 'help', text: e.message })));
    return;
  }
  if (PREVIEW) return showPreview('form');
  if (mo) return showOptout(mo[1]);
  // Einladungslink: Schlüssel für diese Sitzung merken, damit die Vorbelegung ein Neuladen übersteht
  const IK = 'cv.' + SLUG + '.invite', it = mi ? mi[1] : (() => { try { return sessionStorage.getItem(IK) || ''; } catch { return ''; } })();
  if (mi) { try { sessionStorage.setItem(IK, mi[1]); } catch { /* privat */ } }
  if (it && !token()) {
    try { invite = await api('einladung', undefined, null, it); inviteTok = it; } catch (e) { if (mi) toast(e.message, 6000); try { sessionStorage.removeItem(IK); } catch { /* egal */ } }
  }
  if (token()) {
    try { mine = await api('anmeldung/meine', undefined, token()); return carry && carry.edit && mine.canEdit ? showForm(true) : showMine(); }
    catch (e) { if (e.status === 404) { store.set(''); toast(e.message, 6000); } else { $('main').replaceChildren(el('div', { class: 'err', text: e.message })); return; } }
  }
  showForm();
}

/* ---------- Vorschau der Texte ---------- */
const previewData = () => { try { const d = JSON.parse(localStorage.getItem('cv.' + SLUG + '.textVorschau') || 'null'); return d && Date.now() - d.at < 36e5 ? d : null; } catch { return null; } };
const tx = k => window.CV?.T ? window.CV.T(k) : k;
let shownNow = ''; // was Teilnehmende zurzeit statt des Formulars sehen (nur #vorschau-con)
function previewBar(view) {
  if (SAVED) return el('div', { class: 'banner', role: 'note' }, el('b', { text: 'Vorschau der Anmeldeseite' }), 'So sehen Teilnehmende das Formular. Hier wird nichts gesendet oder gespeichert.',
    shownNow ? el('p', { style: 'margin:6px 0 0' }, 'Zurzeit sehen sie stattdessen: ', el('strong', { text: shownNow })) : null,
    el('div', { class: 'actions', style: 'justify-content:flex-start;margin-top:8px' }, el('a', { class: 'btn btn-sm btn-soft', href: '/c/' + SLUG + '/anmeldung', text: 'Echte Anmeldeseite öffnen' })));
  const tab = (v, text) => el('button', { class: 'btn btn-sm ' + (view === v ? 'btn-primary' : 'btn-soft'), type: 'button', 'aria-pressed': view === v ? 'true' : 'false', text, onclick: () => showPreview(v) });
  return el('div', { class: 'banner', role: 'note' }, el('b', { text: 'Vorschau mit deinen Texten' }), '. So sehen es Teilnehmende. Nichts davon ist gespeichert, das Formular sendet nichts.',
    el('div', { class: 'actions', style: 'justify-content:flex-start;margin-top:8px' }, tab('form', 'Anmeldeseite'), tab('mine', 'Nach der Anmeldung (Beispiel)'), tab('mail', 'In E-Mails')));
}
function showPreview(view) {
  if (SAVED && orgaHere()) {
    shownNow = F.state !== 'open' ? F.message : F.inviteOnly ? 'Anmeldung nur mit Einladung' : F.overbooked ? 'Leider ausgebucht' : '';
    Object.assign(F, { state: 'open', inviteOnly: false, overbooked: false, full: false }); return showForm();
  }
  const d = previewData();
  if (!d || !orgaHere()) { $('main').replaceChildren(el('div', { class: 'card lock' }, el('h2', { text: 'Vorschau nicht verfügbar' }), el('p', { class: 'help', text: 'Bitte in der Verwaltung unter „Texte“ oder „Zahlung“ auf „Vorschau: so sehen es Teilnehmende“ gehen.' }))); return; }
  Object.assign(F, { infoText: d.infoText, privacyText: d.privacyOff ? '' : d.privacyText, privacyOff: !!d.privacyOff, state: 'open', inviteOnly: false, overbooked: false, full: false });
  window.scrollTo(0, 0);
  if (view === 'form') showForm();
  else if (view === 'mine') {
    const amount = 4500, m = { status: 'confirmed', helper: false, paid: false, amount, amountText: euro(amount), linesMatch: true, ref: d.ref, payRef: d.ref, paymentText: d.paymentText, pay: d.pay || null, ways: d.ways || [],
      openAmount: 0, persons: [{ firstName: 'Anna', lastName: 'Beispiel', cost: [{ label: 'Übernachtung pro Nacht', qty: 3, sum: amount }] }], cancelPolicy: F.cancelPolicy ? { text: F.cancelPolicy } : null };
    $('main').replaceChildren(el('div', { class: 'card vw-sec' }, el('h2', { text: 'Meine Anmeldung' }), el('p', { class: 'help', text: 'Beispiel: Anna Beispiel, 3 Nächte. Die Zahlungsinfo erscheint, sobald dein Platz zugesagt ist.' })), costCard(m));
  } else {
    $('main').replaceChildren(el('div', { class: 'card vw-sec' }, el('h2', { text: 'In E-Mails' }),
      el('p', { class: 'help', text: 'Mails sind reiner Text: Sternchen und Rauten entfallen, Links erscheinen mit ihrer Adresse.' }),
      d.infoText ? [el('h3', { text: 'Infotext (Einladung, gekürzt)' }), el('pre', { class: 'mail-preview', translate: 'no', text: plainText(d.infoText).slice(0, 700) })] : null,
      d.mail ? [el('h3', { text: 'Zusage-Mail' }),
        el('p', { class: 'help', text: 'So kommt die Zusage bei einer Beispielperson an. Betreff und Text änderst du beim Verschicken unter Teilnehmende › Anmeldungen.' }),
        payOn() ? el('p', { class: 'help', text: 'Bei automatischer Platzvergabe steht die Zahlung stattdessen gleich in der Bestätigung nach dem Anmelden.' }) : null,
        el('p', { class: 'help' }, el('b', { text: 'Betreff: ' }), el('span', { translate: 'no', text: d.mail.subject })), el('pre', { class: 'mail-preview', translate: 'no', text: d.mail.text })] : null,
      d.privacyText && !d.privacyOff ? [el('h3', { text: 'Datenschutz (Auskunft)' }), el('pre', { class: 'mail-preview', translate: 'no', text: plainText(d.privacyText).slice(0, 700) + (d.privacyText.length > 700 ? ' …' : '') })] : null));
  }
  if (view !== 'form') $('main').prepend(previewBar(view)); // im Formular setzt ihn renderForm – sonst verschwände er bei jedem Neuzeichnen (z. B. Tag angekreuzt)
}

/* ---------- Rechnung (freiwillig, wenn die Orga Rechnungen anbietet) ---------- */
const blankBilling = () => ({ want: false, name: '', company: '', address: '', vatId: '', reference: '' });
function billingCard(edit) {
  const b = form.billing;
  return el('div', { class: 'card vw-sec' }, el('h2', { class: 'section-title', text: 'Rechnung' }),
    el('label', { class: 'consent' }, el('input', { type: 'checkbox', checked: b.want, onchange: e => { b.want = e.target.checked; renderForm(edit); } }),
      el('span', { text: 'Ich brauche eine Rechnung (z. B. für meinen Verein oder meine Firma).' })),
    b.want ? el('div', { class: 'vw-sec' },
      field('Name für die Rechnung', inp(() => b.name, v => { b.name = v; }, { max: 120 })),
      field('Firma oder Verein', inp(() => b.company, v => { b.company = v; }, { max: 120 }), null, 'optional'),
      field('Anschrift', inp(() => b.address, v => { b.address = v; }, { multi: true, max: 300, ph: 'Straße Nr.\nPLZ Ort\nLand' })),
      field('USt-IdNr.', inp(() => b.vatId, v => { b.vatId = v; }, { max: 30 }), null, 'optional'),
      field('Deine Referenz (z. B. Bestellnummer)', inp(() => b.reference, v => { b.reference = v; }, { max: 60 }), null, 'optional'),
      el('p', { class: 'help', text: 'Diese Angaben nutzen wir nur für deine Rechnung. Sie werden nach der Con mit den übrigen Anmeldedaten gelöscht; die Rechnung selbst muss der Aussteller gesetzlich aufbewahren.' })) : null);
}
/** Rechnung als PDF holen – direkt von dieser Seite per HTTPS (der sicherste Weg, anders als ein Mailanhang). */
async function openInvoice(x) {
  const w = window.open('', '_blank');
  try {
    const res = await fetch(API + 'anmeldung/rechnung/' + x.id, { headers: { 'x-reg': token() } });
    if (!res.ok) throw new Error('Die Rechnung konnte nicht geladen werden.');
    const url = URL.createObjectURL(await res.blob());
    if (w) w.location.href = url; else window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { if (w) w.close(); toast(e.message); }
}

/* ---------- Formular ---------- */
/* Vier Schritte: Kontakt, Aufenthalt, Essen, Abschluss. Es ist weiter ein einziges Formular – alle Felder sind immer da, gezeigt werden
 * nur die des aktuellen Schritts (data-step). Was gesendet und geprüft wird, ändert sich dadurch nicht. „Essen“ entfällt, wenn es nichts zu fragen gibt. */
let step = 1, stepMax = 1;
const STEP_NAMES = { 1: 'Kontakt', 2: 'Aufenthalt', 3: 'Essen', 4: 'Abschluss' };
/** In welchem Schritt steht dieses Feld? */
const stepAt = n => { while (n && !(n.dataset && n.dataset.step)) n = n.parentElement; return n ? Number(n.dataset.step) : 1; };
/** Zeigt der Schritt etwas an? (Essen: nur mit Verpflegung oder Essensfrage) */
const stepsOf = f => [1, 2, 3, 4].filter(n => n !== 3 || f.querySelector('.person [data-step="3"] > *'));
function goStep(n, o = {}) {
  const f = document.querySelector('form.reg-form'); if (!f) return;
  step = n; stepMax = Math.max(stepMax, n); syncSteps(f);
  if (o.push) { try { history.pushState({ regStep: n }, ''); } catch { /* egal */ } } // „Zurück“ am Handy führt einen Schritt zurück statt aus dem Formular
  if (o.stay) return;
  const nav = f.querySelector('.reg-steps'), head = document.querySelector('.vw-top');
  f.querySelector('.step-h').focus({ preventScroll: true });
  window.scrollTo({ top: PREVIEW || n === stepsOf(f)[0] ? 0 : Math.max(0, nav.getBoundingClientRect().top + window.scrollY - (head ? head.getBoundingClientRect().height : 0) - 10) });
}
addEventListener('popstate', e => { if (document.querySelector('form.reg-form')) goStep(Math.min(stepMax, (e.state && e.state.regStep) || 1)); });
function syncSteps(f) {
  const list = stepsOf(f); if (!list.includes(step)) step = list.filter(n => n < step).pop() || 1;
  f.dataset.at = step; refreshCost(); $('main').classList.toggle('reg-deep', step > 1);
  const i = list.indexOf(step);
  f.querySelector('.reg-steps').replaceChildren(...list.map((n, k) => el('li', null, el('button', { type: 'button', class: n === step ? 'on' : k < i ? 'done' : null, 'aria-current': n === step ? 'step' : null, disabled: n > stepMax ? true : null, onclick: () => goStep(n) },
    el('span', { class: 'nr', text: String(k + 1) }), el('span', { text: STEP_NAMES[n] })))));
  f.querySelector('.step-h').textContent = 'Schritt ' + (i + 1) + ' von ' + list.length + ': ' + STEP_NAMES[step];
  f.querySelector('.reg-back').hidden = i === 0; f.querySelector('.reg-next').hidden = i === list.length - 1; f.querySelector('.reg-go').hidden = i !== list.length - 1;
}
function showForm(edit) {
  serverPrice = null;
  step = 1; stepMax = edit ? 4 : 1; editing = !!edit;
  form = edit ? { email: mine.email, note: mine.note, inviteOk: mine.inviteOk, consent: true, payWay: mine.payWay || '', billing: mine.billing ? { want: true, ...mine.billing } : blankBilling(),
    persons: mine.persons.map(p => ({ id: p.id, helper: !!p.helper, firstName: p.firstName, lastName: p.lastName, nickname: p.nickname, usernameWish: p.usernameWish || '', hasAccount: !!p.hasAccount, hasPassword: !!p.hasPassword, email: p.email || '', stay: p.stay, days: p.days, lodgingTypeId: p.lodgingTypeId || '', typeName: p.typeName || '', meals: p.meals, diet: p.diet, allergies: p.allergies, roommateWish: p.roommateWish, roomGroup: p.roomGroup || 0, minor: !!p.minor, guardian: p.guardian || '', gender: p.gender || '', smoker: p.smoker || '', tariffId: p.tariffId || '', mealAnswers: { ...(p.mealAnswers || {}) }, savedAnswers: { ...(p.mealAnswers || {}) }, cookOffers: { ...(p.cookOffers || {}) } })), edit: true }
    : { email: invite ? invite.email : '', note: '', inviteOk: null, consent: false, payWay: '', billing: blankBilling(), // Einladungen: aktiv Ja oder Nein, nichts vorausgewählt
        persons: [Object.assign(blankPerson(), invite && invite.persons[0] ? { firstName: invite.persons[0].firstName, lastName: invite.persons[0].lastName, nickname: invite.persons[0].nickname || '' } : {})] };
  // Entwurf von diesem Gerät (nicht beim Bearbeiten, nicht mit Einladung – die bringt eigene Angaben mit)
  draftBack = false;
  if (PREVIEW) stepMax = 4;
  if (!edit && !invite && !PREVIEW) { const d = draft.get(); if (d) { draft.apply(d); draftBack = true; } }
  // Gerade die Sprache gewechselt: alles wie eben, auch der Schritt
  if (carry && !PREVIEW && carry.edit === editing && (!edit || carry.id === mine.ref)) { form = { ...form, ...carry.form }; step = carry.step; stepMax = carry.stepMax; draftBack = carry.draftBack; }
  carry = null;
  form.roomMode ||= roomModeFrom();
  renderForm(edit);
}
/** Orga/Admin auf diesem Gerät: darf auch bei ausgebuchter Con eintragen. */
const orgaHere = () => { try { return !!(localStorage.getItem('cv.' + SLUG + '.orgaSession') || localStorage.getItem('cv.adminToken')); } catch { return false; } };
/** Kommt diese Person mit ihrer Auswahl nach heutigem Stand auf die Warteliste? (genau weiß es der Server beim Absenden) */
const fullFor = p => !!F.auto && (p.stay === 'day' ? (p.days || daysFor('day')).some(d => (F.dayFull || []).includes(d))
  : !!F.nightsFull || (F.roomChoice !== false && !!p.lodgingTypeId && F.lodgingTypes.some(t => t.id === p.lodgingTypeId && !t.available)));
const onWaitlist = () => form.persons.some(fullFor);
/** Plätze auf der Warteliste (null = unbegrenzt; die Orga darf immer) */
const waitLeft = () => (F.auto && F.waitlistLeft != null && !orgaHere() ? F.waitlistLeft : null);
/** Beim Ändern einer zugesagten Anmeldung gibt es keine Warteliste: Was voll ist, geht nicht – die eigenen Plätze bleiben. */
const placeSure = () => editing && mine?.status === 'confirmed';
const ownPlace = p => (placeSure() && p.id ? mine.persons.find(x => x.id === p.id && x.stay === p.stay) : null);
const FULL_TXT = () => (waitLeft() === 0 || placeSure() ? 'ausgebucht' : 'ausgebucht, Warteliste');
function waitGap() {
  const left = waitLeft(); if (left === null || !onWaitlist() || form.persons.length <= left) return '';
  return left === 0 ? 'Deine Auswahl ist ausgebucht, und auch die Warteliste ist voll. Bitte wähle etwas anderes oder schau später noch einmal vorbei.'
    : left === 1 ? 'Deine Auswahl ist ausgebucht, und auf der Warteliste ist nur noch 1 Platz frei.' : 'Deine Auswahl ist ausgebucht, und auf der Warteliste sind nur noch ' + left + ' Plätze frei.';
}
const waitNote = () => (onWaitlist() ? [el('div', { class: 'banner', role: 'note' }, el('b', { text: 'Du kommst auf die Warteliste.' }), 'Deine Auswahl ist gerade ausgebucht. Die Orga meldet sich, wenn ein Platz frei wird.')] : []);
function renderForm(edit) {
  const overbooked = !edit && F.state === 'open' && F.overbooked && !orgaHere();
  // Einladungscon: ohne Einladungslink nur der Hinweis (die Orga darf trotzdem eintragen)
  const locked = !edit && F.state === 'open' && F.inviteOnly && !inviteTok && !orgaHere();
  const main = $('main'), open = (F.state === 'open' && !overbooked && !locked) || edit;
  const banner = locked ? el('div', { class: 'banner' }, el('b', { text: 'Anmeldung nur mit Einladung' }), F.inviteOnlyMessage)
    : overbooked ? el('div', { class: 'banner' }, el('b', { text: 'Leider ausgebucht' }), F.overbookedMessage)
    : !edit && F.state !== 'open'
    ? el('div', { class: 'banner' }, el('b', { text: F.message }), F.state === 'before' && F.opensText ? 'Sie öffnet am ' + F.opensText + '.' : null)
    : !edit && F.full ? el('div', { class: 'banner' }, el('b', { text: 'Alle Plätze sind vergeben.' }), 'Du kannst dich trotzdem anmelden und kommst auf die Warteliste. Die Orga meldet sich, wenn ein Platz frei wird.') : null;
  main.replaceChildren(...[
    PREVIEW ? previewBar('form') : null,
    edit ? el('div', { class: 'vw-head' }, el('h2', { text: 'Anmeldung ändern', 'data-edit': '1' }), el('p', { text: 'Änderungen sind bis ' + mine.editUntilText + ' möglich.' })) : null,
    !edit && invite ? el('div', { class: 'banner ok' }, el('b', { text: invite.returning ? 'Schön, dass du wieder dabei sein willst!' : 'Schön, dass du dabei sein willst!' }),
      invite.returning ? 'Deine Angaben vom letzten Mal sind schon eingetragen. Bitte prüfe und ergänze sie.' : 'Du bist eingeladen. Was wir schon wissen, ist eingetragen. Bitte prüfe und ergänze es.') : null,
    !edit && F.infoText ? el('div', { class: 'card reg-only1' }, richText(F.infoText)) : null,
    !edit && !PREVIEW ? linkCard() : null,
    banner,
    open ? formEl(edit) : null,
    locked ? inviteLostCard() : null,
  ].filter(Boolean));
  const f = main.querySelector('form.reg-form'); if (f) syncSteps(f); else main.classList.remove('reg-deep');
}
/** Wunsch-Benutzername (nur mit Teilnehmer-Konten): nur zum Einloggen. Auf der Pinnwand steht weiter der Name (Nickname in Klammern).
 *  Ändern geht jederzeit auf der Pinnwand unter „Dein Konto“; hier nur noch, wenn schon ein Wunsch gespeichert ist (zum Ändern). */
function usernameField(p, i) {
  if (!F.modules || F.modules.konten === false || p.hasAccount || !p.usernameWish) return null;
  const status = el('p', { class: 'help', 'aria-live': 'polite' });
  let timer = 0, seq = 0;
  const check = v => {
    clearTimeout(timer); status.textContent = ''; status.className = 'help';
    const u = v.trim().toLowerCase(); if (!u) return;
    timer = setTimeout(async () => {
      const my = ++seq;
      try {
        const r = await api('anmeldung/benutzername?u=' + encodeURIComponent(u));
        if (my !== seq) return;
        status.textContent = !r.ok ? r.error : r.free ? '✓ „' + u + '“ ist noch frei.' : '„' + u + '“ ist schon vergeben. Bitte wähle einen anderen.';
        status.className = 'help ' + (r.ok && r.free ? 'ok-txt' : 'err-txt');
      } catch { /* Prüfung ist nur eine Hilfe – beim Speichern prüft der Server */ }
    }, 400);
  };
  const input = inp(() => p.usernameWish, v => { p.usernameWish = v.trim(); check(v); }, { max: 32, ac: 'off', ph: 'z. B. ' + ((p.firstName || 'anna').toLowerCase().replace(/[^a-zäöüß0-9]/g, '') || 'anna') + '42' });
  input.setAttribute('autocapitalize', 'none'); input.setAttribute('spellcheck', 'false');
  const f = field('Benutzername zum Einloggen', input,
    'Nur zum Einloggen auf der Pinnwand. Angezeigt wirst du dort weiter mit deinem Namen' + (F.nameMode === 'nick' ? ' (Nickname)' : ' (Nickname in Klammern)') + '. Leer = wir schlagen vorname.nachname vor. Wir vergeben ihn, sobald deine Anmeldung bezahlt ist; ändern kannst du ihn später auf der Pinnwand unter „Dein Konto“.',
    'optional');
  f.append(status);
  if (p.usernameWish) check(p.usernameWish);
  return f;
}
/** Wozu die E-Mail-Adresse einer Begleitperson dient: Dorthin geht ihr eigener Zugang (Benutzerkonto). */
const accountsOn = () => !(F.modules && (F.modules.konten === false || F.modules.pinnwand === false));
/** Eigener Zugang: in Großbritannien und den USA erst ab 13 (UK GDPR Art. 8, COPPA). */
function mateMailHint(p) {
  const from = accountsOn() && !p.hasPassword ? landOf(window.CV_LAND).minAge : 0;
  return mateMailText(p) + (from ? ' Bei Kindern unter ' + from + ' Jahren bitte leer lassen.' : '');
}
function mateMailText(p) {
  if (!accountsOn()) return 'Damit die Orga diese Person direkt erreicht.';
  if (p.hasPassword) return 'Diese Person nutzt ihr Konto schon selbst. Eine neue Adresse für ihre Anmelde-Links trägt nur die Orga ein.';
  return payOn() ? 'Für ein eigenes Benutzerkonto: Sobald ihr bestätigt und bezahlt seid, geht der Zugang zur Pinnwand direkt an diese Adresse. Ohne Adresse steht er in deiner Mail.'
    : 'Für ein eigenes Benutzerkonto: Sobald ihr bestätigt seid, geht der Zugang zur Pinnwand direkt an diese Adresse. Ohne Adresse steht er in deiner Mail.';
}
function field(label, input, hint, opt) {
  const id = input.id || ('f' + Math.random().toString(36).slice(2, 8)); input.id = id;
  return el('div', { class: 'f' }, el('label', { for: id }, label, opt ? el('span', { class: 'opt', text: ' (' + opt + ')' }) : null), input, hint ? el('p', { class: 'help', text: hint }) : null);
}
function inp(get, set, o = {}) {
  const i = el(o.multi ? 'textarea' : 'input', { 'data-k': o.k, type: o.multi ? null : (o.type || 'text'), maxlength: o.max, autocomplete: o.ac, placeholder: o.ph, value: get() ?? '', inputmode: o.mode, required: o.req, style: o.multi ? 'min-height:80px' : null,
    oninput: () => { set(i.value); if (o.cost) refreshCost(); } });
  return i;
}
/**
 * Was fehlt noch? Pflichtangaben, die sich im Browser prüfen lassen: E-Mail, Vor- und Nachname (Nickname, wenn nur er
 * angezeigt wird), jede Auswahl ohne Antwort (Tagesgast/Übernachtung, Zimmer, Geschlecht, Essensfrage), Tage, Datenschutz
 * und Einladungen. Den Rest prüft weiter der Server.
 */
function gapsOf(f, edit, consentBox, inviteEl) {
  const out = [], add = (msg, at) => { if (at) out.push({ msg, at, step: stepAt(at) }); };
  const mail = f.querySelector('[data-k=email]');
  if (!form.email) add('E-Mail-Adresse', mail); else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) add('E-Mail-Adresse (ungültig)', mail);
  f.querySelectorAll('.person').forEach((card, i) => {
    const p = form.persons[i]; if (!p) return;
    const who = i === 0 ? '' : ' – ' + whoName(form.persons, p, i);
    if (!String(p.firstName || '').trim()) add('Vorname' + who, card.querySelector('[data-k=first]'));
    if (!String(p.lastName || '').trim()) add('Nachname' + who, card.querySelector('[data-k=last]'));
    if (F.nameMode === 'nick' && !String(p.nickname || '').trim()) add('Nickname' + who, card.querySelector('[data-k=nick]'));
    if (p.minor && !String(p.guardian || '').trim()) add('Aufsichtsperson' + who, card.querySelector('[data-k=guardian]'));
    const days = card.querySelector('.days');
    if (days && !days.querySelector('input:checked')) add((p.stay === 'night' ? 'Nächte' : 'Tage') + who, days.querySelector('input'));
    const groups = new Map();
    card.querySelectorAll('input[type=radio]').forEach(r => { if (!groups.has(r.name)) groups.set(r.name, []); groups.get(r.name).push(r); });
    for (const rs of groups.values()) {
      if (rs.some(r => r.checked)) continue;
      const box = rs[0].closest('.f'), lbl = box && box.querySelector('.lbl');
      add((lbl ? lbl.textContent.replace(/\s+/g, ' ').trim() : rs[0].closest('[role=radiogroup]')?.getAttribute('aria-label') || 'Auswahl') + who, rs[0]);
    }
  });
  if (payOpen()) add('Zahlungsart', f.querySelector('#pay-choice input'));
  if (!edit && !F.privacyOff && !form.consent) add('Datenschutzhinweis bestätigen', consentBox);
  if (form.inviteOk !== true && form.inviteOk !== false) add('Einladungen zu künftigen Cons (Ja oder Nein)', inviteEl);
  return out;
}
/** Fehlende Angaben am Feld selbst zeigen (public/pflichtfelder.js). Verschwindet, sobald dort etwas eingegeben wird. */
const markGaps = gaps => { unflagAll(); for (const g of gaps) flag(g.at, gapText(g.at)); };
function showGaps(box, gaps) {
  markGaps(gaps);
  const jump = g => { if (g.step !== step) goStep(g.step, { stay: true }); g.at.focus({ preventScroll: true }); g.at.scrollIntoView({ block: 'center' }); };
  box.replaceChildren(el('b', { text: gaps.length === 1 ? 'Es fehlt noch eine Angabe:' : 'Es fehlen noch ' + gaps.length + ' Angaben:' }),
    el('ul', { class: 'gaps' }, gaps.map(g => el('li', null, el('a', { href: '#', onclick: e => { e.preventDefault(); jump(g); } }, g.msg)))));
  // unter die (am Handy zweizeilige) Kopfzeile scrollen – Überschrift und erster Eintrag sichtbar
  const head = document.querySelector('.vw-top'), off = head ? head.getBoundingClientRect().height : 0;
  box.tabIndex = -1; box.focus({ preventScroll: true });
  window.scrollTo({ top: Math.max(0, box.getBoundingClientRect().top + window.scrollY - off - 12) });
}
function formEl(edit) {
  const err = el('div', { class: 'err', role: 'alert', id: 'form-err' });
  if (edit && form.baseSum === undefined) form.baseSum = costTotal();
  const go = el('button', { class: 'btn btn-primary', type: 'submit', id: 'reg-go', text: goLabel(edit) });
  const askErr = el('div', { class: 'err', role: 'alert' });
  const consentBox = el('input', { type: 'checkbox', checked: form.consent, onchange: e => { form.consent = e.target.checked; if (e.target.checked) askErr.textContent = ''; } });
  const inviteRadios = [[true, 'Ja, gern'], [false, 'Nein']].map(([v]) => el('input', { type: 'radio', name: 'inviteOk', checked: form.inviteOk === v, onchange: () => { form.inviteOk = v; askErr.textContent = ''; } }));
  // Entwurf mitschreiben (nur Neuanmeldung); Hinweis, wenn er wiederhergestellt wurde
  if (!edit) draft.save();
  const draftNote = !edit && draftBack ? el('div', { class: 'banner draft-note' },
    el('span', { text: 'Deine Eingaben von diesem Gerät sind wieder da. Bitte wähle Tarif und Ernährung neu. Die werden, wie Allergien, Geschlecht und Kommentar, nie gespeichert. ' }),
    el('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Entwurf löschen', onclick: () => { draft.clear(); showForm(); window.scrollTo(0, 0); } })) : null;
  const draftHelp = !edit ? el('p', { class: 'help', text: 'Namen, E-Mail, Tage, Zimmer und Verpflegung merkt sich dieses Gerät bis zum Absenden (höchstens bis zum Ende der Con). Tarif, Ernährung, Allergien oder Geschlecht merkt es sich nie.' }) : null;
  /** „Weiter“: erst prüfen, was in diesem Schritt fehlt */
  const next = () => {
    err.textContent = ''; unflagAll();
    const gaps = gapsOf(f, edit, consentBox, inviteRadios[0]).filter(g => g.step === step);
    if (gaps.length) return showGaps(err, gaps);
    const wg = !edit && step === 2 ? waitGap() : '';
    if (wg) { err.textContent = wg; err.scrollIntoView({ block: 'center' }); return; }
    goStep(stepsOf(f).find(n => n > step) || 4, { push: true });
  };
  const back = () => { const p = stepsOf(f).filter(n => n < step).pop() || 1; if (history.state && history.state.regStep === step) history.back(); else goStep(p); };
  const f = el('form', { class: 'reg-form', novalidate: true, oninput: () => { if (!edit && !PREVIEW) draft.save(); }, onchange: () => { if (!edit && !PREVIEW) draft.save(); }, onsubmit: async e => {
    e.preventDefault(); if (step < 4) return next(); // Eingabetaste in einem früheren Schritt
    err.textContent = ''; askErr.textContent = ''; unflagAll();
    // Fehlende Angabe unten im Formular: Hinweis direkt dort, hinscrollen und das Feld fokussieren (nicht oben, außer Sicht)
    const missing = (msg, at) => { askErr.textContent = msg; markGaps([{ at, msg }]); at.focus({ preventScroll: true }); askErr.scrollIntoView({ block: 'center' }); };
    // Fehlt mehr als eine Angabe: oben eine Liste mit Sprungmarken; fehlt nur eine, wie bisher direkt beim Feld
    const gaps = gapsOf(f, edit, consentBox, inviteRadios[0]);
    if (gaps.length > 1 || (gaps.length && gaps[0].step !== step)) return showGaps(err, gaps);
    if (!edit && !F.privacyOff && !form.consent) return missing('Bitte den Datenschutzhinweis bestätigen.', consentBox);
    if (form.inviteOk !== true && form.inviteOk !== false) return missing('Bitte angeben, ob wir dich zu künftigen Cons einladen dürfen (Ja oder Nein).', inviteRadios[0]);
    if (gaps.length) return showGaps(err, gaps); // z. B. nur der Tarif nach einem wiederhergestellten Entwurf
    go.disabled = true;
    const shown = costTotal(); // genau dieser Betrag steht auf der Seite
    const body = { priceSeen: shown, email: form.email, note: form.note, inviteOk: form.inviteOk, ...(payPick() ? { payWay: form.payWay } : {}), ...(F.invoicing ? { billing: form.billing.want ? { ...form.billing } : { want: false } } : {}), ...(edit ? {} : { consent: F.privacyOff || !!form.consent }), persons: form.persons.map(p => ({ ...p, days: p.days || daysFor(p.stay), tariffId: p.tariffId || '', diet: p.diet || 'normal', roomGroup: roomGroupOf(p) })) }; // nicht angezeigte Auswahl: Standard
    try {
      if (edit) { mine = await api('anmeldung/meine', body, token()); toast('Änderungen gespeichert.'); showMine(); }
      else {
        const r = await api('anmeldung', body, null, inviteTok || undefined);
        draft.clear(); draftBack = false;
        store.set(r.token); mine = await api('anmeldung/meine', undefined, r.token);
        showMine({ fresh: true, mailReady: r.mailReady, token: r.token });
      }
      window.scrollTo(0, 0);
    } catch (x) {
      if (x.data?.priceChanged) { try { return await priceChanged(edit, shown, x.data.amount); } catch { /* neue Preise nicht geladen: Meldung des Servers zeigen */ } }
      err.textContent = x.message; err.scrollIntoView({ block: 'center' }); go.disabled = false;
    }
  } },
    draftNote,
    el('ol', { class: 'reg-steps', 'aria-label': 'Schritte' }), el('h2', { class: 'step-h', tabindex: '-1' }),
    err,
    el('div', { class: 'card vw-sec', 'data-step': 1 },
      field('E-Mail-Adresse', inp(() => form.email, v => { form.email = v.trim(); }, { type: 'email', ac: 'email', max: 254, mode: 'email', k: 'email' }), F.demo ? null : F.mailReady ? 'Hierhin kommt die Bestätigung mit dem Link zu deiner Anmeldung.' : 'So erreicht dich die Orga. Den Link zu deiner Anmeldung siehst du gleich nach dem Absenden.'),
      !edit && payOn() && F.payWay ? el('p', { class: 'help pay-way' }, el('span', { text: 'Diese Con kostet einen Beitrag. Zahlungsart:' }), ' ', el('b', { text: F.payWay }), F.auto ? null : [' ', el('span', { text: '(erst nach der Zusage)' })]) : null,
      F.demo ? demoNote('Nimm gern eine erfundene Adresse, z. B. anna@example.org. Den Link zu deiner Anmeldung siehst du gleich nach dem Absenden.') : null),
    form.persons.map((p, i) => personEl(p, i)),
    form.persons.length < F.maxPersons ? el('div', { 'data-step': 1 }, el('button', { class: 'btn btn-soft', type: 'button', onclick: () => { form.persons.push(blankPerson()); renderForm(edit); [...document.querySelectorAll('.person')].pop()?.querySelector('input')?.focus(); } }, '+ Begleitperson hinzufügen')) : null,
    roomsCard(),
    el('div', { class: 'card vw-sec', 'data-step': 4 }, field('Bemerkung an die Orga', inp(() => form.note, v => { form.note = v; }, { multi: true, max: 1000, ph: 'z. B. Anreise erst abends' }), null, 'optional')),
    F.invoicing ? step4(billingCard(edit)) : null,
    edit ? null : el('div', { id: 'wait-note', 'data-step': 4 }, waitNote()),
    el('div', { class: 'card vw-sec', 'data-step': 4 },
      edit || F.privacyOff ? null : el('label', { class: 'consent' }, consentBox,
        el('span', null, 'Ich habe den Datenschutzhinweis gelesen und bin einverstanden, dass meine Angaben für die Con gespeichert werden.',
          F.privacyText ? el('details', { class: 'more' }, el('summary', { text: 'Datenschutzhinweis lesen' }), renderRich(F.privacyText, 'priv')) : null)),
      el('div', { class: 'f' }, el('span', { class: 'lbl', id: 'invite-q', text: 'Sollen wir dich zu künftigen Cons per E-Mail einladen?' }),
        el('div', { class: 'seg', role: 'radiogroup', 'aria-labelledby': 'invite-q' }, ['Ja, gern', 'Nein'].map((t, i) => el('label', null, inviteRadios[i], t))),
        el('p', { class: 'help', text: 'Bitte eins auswählen. Jede Einladung hat einen Abmelde-Link, und du kannst das hier jederzeit ändern.' })),
      askErr),
    travelCard(),
    payChoiceCard(),
    // Direkt vor dem Absenden: was gebucht wird, was es kostet und die Pflichthinweise (§ 312j Abs. 2 BGB)
    payOn() ? el('div', { class: 'card vw-sec', id: 'cost', 'data-step': 4 }, costEl()) : null,
    draftHelp ? step1(draftHelp) : null,
    // Leiste unten: Preis läuft mit, daneben Zurück/Weiter bzw. Absenden
    el('div', { class: 'reg-bar' },
      el('div', { class: 'reg-sum', id: 'cost-sum', 'aria-live': 'polite' }, costSum()),
      el('div', { class: 'reg-btns' },
        edit ? el('button', { class: 'btn btn-ghost', type: 'button', text: 'Abbrechen', onclick: () => { $('main').classList.remove('reg-deep'); showMine(); } }) : null,
        el('button', { class: 'btn btn-ghost reg-back', type: 'button', text: 'Zurück', onclick: back }),
        el('button', { class: 'btn btn-primary reg-next', type: 'button', text: 'Weiter', onclick: next }), go)));
  go.classList.add('reg-go');
  return f;
}
/** Schwere Allergien: gehören ins Gespräch mit der Orga, egal ob jemand das freiwillige Feld ausfüllt. */
const allergyTalk = short => el('div', { class: 'warn reg-al', role: 'note' }, el('b', { text: 'Schwere Allergie?' }), ' ',
  el('span', { text: short ? 'Bitte unbedingt direkt mit der Orga absprechen. Die Angabe in der Anmeldung ersetzt das Gespräch nicht.'
    : 'Bitte unbedingt direkt mit der Orga absprechen, bevor die Con beginnt. Das gilt auch, wenn du hier nichts einträgst: Die Angabe ist freiwillig und ersetzt das Gespräch nicht.' }),
  document.querySelector('a.impressum-link')?.hidden === false ? [' ', el('a', { href: '/impressum', target: '_blank', rel: 'noopener', text: 'Kontakt im Impressum' })] : null);
/** Wird für diese Person gekocht (Verpflegung oder Selbstversorger-Con)? */
const eatsHere = p => rule(p.stay) !== 'none' || !!F.cooking;
/** Hinweis der Küche (Eingabe des Veranstalters): bei der ersten Person mit Essen ganz, bei weiteren eingeklappt. */
function kitchenNote(i) {
  const note = F.meals.kitchenNote;
  if (!note) return null;
  const head = 'Hinweis der Küche', body = el('p', { translate: 'no', text: note });
  return form.persons.findIndex(p => rule(p.stay) !== 'none') === i ? el('div', { class: 'note reg-kn', role: 'note' }, el('b', { text: head }), body)
    : el('details', { class: 'note reg-kn more' }, el('summary', { text: head }), body);
}
const step1 = n => { n.dataset.step = 1; return n; }, step4 = n => { n.dataset.step = 4; return n; };
function personEl(p, i) {
  const both = F.dayGuests && F.overnight, list = daysFor(p.stay);
  if (!p.days) p.days = null; // null = alle
  const chosen = new Set(p.days || list), r = rule(p.stay);
  const rerender = () => renderForm(!!mine && !!$('main').querySelector('h2[data-edit]'));
  const dayBoxes = el('div', { class: 'days', role: 'group', 'aria-label': p.stay === 'night' ? 'Nächte' : 'Tage' }, list.map(d =>
    el('label', null, el('input', { type: 'checkbox', checked: chosen.has(d), onchange: e => {
      const s = new Set(p.days || list); e.target.checked ? s.add(d) : s.delete(d); p.days = list.filter(x => s.has(x)); (F.mealQuestions || []).length ? rerender() : refreshCost(); } }),
      p.stay === 'night' ? dTxt(d) + ' → ' + dTxt(plus1(d)) : dTxt(d),
      p.stay === 'day' && F.auto && (F.dayFull || []).includes(d) && !ownPlace(p)?.days.includes(d) ? el('small', { class: 'full' }, ' ', el('span', { text: FULL_TXT() })) : null)));
  const types = F.lodgingTypes;
  // Übernachtung wird nicht mehr angeboten (Modul aus), diese Person hat aber schon eine: bleibt, wie sie ist
  const locked = p.stay === 'night' && !F.overnight;
  const name = String(p.firstName || '').trim(), title = i === 0 ? 'Du' : 'Begleitperson ' + i;
  // Mehrere übernachten: Wer aus dieser Anmeldung zusammen möchte, sagt das in der Karte darunter
  const wishHint = roomsShown() ? 'Für Personen aus anderen Anmeldungen. Wer von euch zusammen möchte, gebt ihr weiter unten an.' : null;
  const together = roomsShown() ? 'Personen dieser Anmeldung kommen möglichst zusammen, wenn du unten nichts anderes angibst.' : 'Personen dieser Anmeldung kommen zusammen.';
  return el('div', { class: 'card person' },
    el('div', { class: 'person-h' }, el('h2', { class: 'section-title' }, title, i > 0 && name ? el('span', { class: 'pn' }, ' – ' + name) : null),
      i > 0 ? el('button', { class: 'btn btn-ghost btn-sm', type: 'button', 'data-step': 1, text: 'Entfernen', onclick: () => { form.persons.splice(i, 1); rerender(); } }) : null),
    el('div', { class: 'pstep', 'data-step': 1 },
    el('div', { class: 'cols' },
      field('Vorname', inp(() => p.firstName, v => { p.firstName = v; nameChanged(p); }, { max: 40, ac: i ? 'off' : 'given-name', k: 'first' })),
      field('Nachname', inp(() => p.lastName, v => { p.lastName = v; nameChanged(p); }, { max: 40, ac: i ? 'off' : 'family-name', k: 'last' }))),
    el('div', { class: 'cols' },
      F.nameMode === 'nick' ? field('Nickname', inp(() => p.nickname, v => { p.nickname = v; }, { max: 8, ph: 'höchstens 8 Zeichen', k: 'nick' }), 'Auf der Pinnwand dieser Con steht nur der Nickname. Vor- und Nachname sieht nur die Orga.')
        : field('Nickname', inp(() => p.nickname, v => { p.nickname = v; }, { max: 8, ph: 'höchstens 8 Zeichen' }), 'Auf der Pinnwand stehst du als Vorname mit den ersten Buchstaben des Nachnamens (z. B. „Anna Al.“), der Nickname in Klammern dahinter.', 'optional'),
      i > 0 ? field('E-Mail-Adresse', inp(() => p.email, v => { p.email = v.trim(); }, { type: 'email', ac: 'off', max: 254, mode: 'email', k: 'mate-mail' }), mateMailHint(p), 'optional') : null),
    usernameField(p, i),
    F.minors ? minorEl(p, i, rerender) : null),
    el('div', { class: 'pstep', 'data-step': 2 },
    F.selfStay && i === 0 && F.nights.length ? el('p', { class: 'help', text: 'Eine Übernachtung ist nicht dabei, darum kümmerst du dich selbst.' }) : null,
    both ? el('div', { class: 'f' }, el('span', { class: 'lbl', text: 'Wie kommst du?' }),
      el('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Wie kommst du?' + (i ? ' – ' + (p.firstName || 'Person ' + (i + 1)) : '') }, [['night', 'Mit Übernachtung'], ['day', 'Als Tagesgast']].map(([v, t]) =>
        el('label', null, el('input', { type: 'radio', name: 'stay' + i, value: v, checked: p.stay === v, onchange: () => { p.stay = v; p.days = null; rerender(); } }), t)))) : null,
    locked ? el('div', { class: 'f' }, el('span', { class: 'lbl', text: 'Übernachtung' }),
      el('p', { class: 'help', text: (p.typeName ? p.typeName + ' · ' : '') + nightsTxt(p.days || []) + ': bleibt, wie sie ist. Nächte oder Zimmer ändert nur die Orga.' }))
    : el('div', { class: 'f' }, el('span', { class: 'lbl', text: p.stay === 'night' ? 'Nächte' : 'Tage' }), dayBoxes),
    locked ? null : p.stay === 'night' && F.roomChoice === false ? el('div', { class: 'f' }, el('span', { class: 'lbl', text: 'Zimmer' }),
      el('p', { class: 'help' }, el('span', { text: F.roommateWish === false ? 'Die Zimmer teilt die Orga zu.' : 'Die Zimmer teilt die Orga zu. Sag uns gern, mit wem du in ein Zimmer möchtest.' }), ' ', el('span', { text: together }),
        F.nightsFull && !ownPlace(p) ? [' ', el('span', { text: waitLeft() === 0 ? 'Gerade sind alle Übernachtungsplätze belegt, und die Warteliste ist voll.' : 'Gerade sind alle Übernachtungsplätze belegt. Du kommst auf die Warteliste.' })] : null),
      F.roommateWish === false ? null : field('Wunsch-Zimmerpartner', inp(() => p.roommateWish, v => { p.roommateWish = v; }, { max: 100, ph: 'Vor- und Nachname, mehrere mit Komma' }), wishHint, 'optional'))
    : p.stay === 'night' ? el('div', { class: 'f' }, el('span', { class: 'lbl', text: 'Zimmer' }),
      types.length ? el('div', { class: 'rooms-pick', role: 'radiogroup', 'aria-label': 'Zimmer' + (i ? ' – ' + (p.firstName || 'Person ' + (i + 1)) : '') }, types.map(t => el('label', null,
        el('input', { type: 'radio', name: 'room' + i, value: t.id, checked: p.lodgingTypeId === t.id, disabled: !t.available && waitLeft() === 0 && p.lodgingTypeId !== t.id, onchange: () => { p.lodgingTypeId = t.id; refreshCost(); } }),
        el('span', null, el('b', { text: t.name }), el('small', null, el('span', { text: t.beds + (t.beds === 1 ? ' Person' : ' Personen') + ' pro Zimmer' }), F.singlePrice ? null : [' · ', el('span', { text: euro(t.priceNight) + ' pro Nacht' + (r === 'required' ? ' inkl. Verpflegung' : '') }), ...(r === 'optional' ? [' · ', el('span', { text: 'mit Verpflegung ' + euro(t.priceNightMeals) })] : [])])),
        t.available || ownPlace(p)?.lodgingTypeId === t.id ? null : el('small', { class: 'full', text: FULL_TXT() })))) : el('p', { class: 'help', text: 'Zurzeit gibt es keine Zimmer. Bitte schau später noch einmal vorbei oder frag die Orga.' }), F.salesTax && !F.singlePrice ? el('p', { class: 'help', text: 'Zu den Preisen kommt Sales Tax (' + rateText(F.salesTax, window.CV?.lang === 'en') + '). In der Übersicht unten ist sie enthalten.' }) : null,
      F.roommateWish === false ? null : field('Wunsch-Zimmerpartner', inp(() => p.roommateWish, v => { p.roommateWish = v; }, { max: 100, ph: 'Vor- und Nachname, mehrere mit Komma' }), wishHint, 'optional')) : null,
    p.stay === 'night' ? roomFacts(p, i) : null,
    tariffEl(p, i)),
    el('div', { class: 'pstep', 'data-step': 3 },
    r === 'none' ? null : el('div', { class: 'f' }, el('span', { class: 'lbl', text: 'Verpflegung' }),
      r === 'required' ? el('p', { class: 'help', text: p.stay === 'night' ? 'Verpflegung ist bei der Übernachtung dabei.' : F.selfStay ? 'Die Verpflegung ist bei der Teilnahme dabei.' : 'Für Tagesgäste ist Verpflegung dabei.' })
        : el('label', { class: 'switch' }, el('span', null, el('b', { text: 'Mit Verpflegung' }), el('small', { text: 'Mahlzeiten an den gewählten Tagen' })),
          el('input', { type: 'checkbox', role: 'switch', 'aria-label': 'Mit Verpflegung', checked: p.meals, onchange: e => { p.meals = e.target.checked; rerender(); } }))),
    r !== 'none' && (r === 'required' || p.meals) && (F.meals.veg || F.meals.vegan) ? el('div', { class: 'f' }, el('span', { class: 'lbl', text: 'Ernährung' }),
      el('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Ernährung' + (i ? ' – ' + (p.firstName || 'Person ' + (i + 1)) : '') }, [['normal', 'Alles'], F.meals.veg ? ['veg', 'Vegetarisch'] : null, F.meals.vegan ? ['vegan', 'Vegan'] : null].filter(Boolean).map(([v, t]) =>
        el('label', null, el('input', { type: 'radio', name: 'diet' + i, value: v, checked: p.diet === v, onchange: () => { p.diet = v; } }), t)))) : null,
    r === 'none' ? null : kitchenNote(i),
    r !== 'none' ? field('Allergien, Unverträglichkeiten', inp(() => p.allergies, v => { p.allergies = v; }, { multi: true, max: 300 }),
      'Mit dieser Angabe willigst du ein, dass Orga und Küche sie nur für dein Essen nutzen. Du kannst sie jederzeit hier löschen.', 'freiwillig') : null,
    form.persons.findIndex(eatsHere) === i ? allergyTalk() : null,
    mealQuestionsEl(p, i, rerender)));
}
/** Selbstversorger: Art der Mahlzeit (kochen/bestellen/selbst) und Hinweis laut Essensplan. */
const cookMode = sl => !F.cooking || !['fruehstueck', 'mittag', 'abend'].includes(sl.meal) ? null : ((F.cooking.modes || {})[sl.day] || {})[sl.meal] || 'kochen';
const cookNote = sl => ((F.cooking && F.cooking.notes || {})[sl.day] || {})[sl.meal] || '';
/** Zusätzlich abgefragte Mahlzeiten: je Mahlzeit an den Tagen der Person ja/nein (Pflicht); nach dem Stichtag nur noch anzeigen. */
function mealQuestionsEl(p, i, rerender) {
  const qs = F.mealQuestions || [];
  if (!qs.length) return null;
  const days = p.days || daysFor(p.stay), here = new Set(p.stay === 'night' ? [...days, ...days.map(plus1)] : days);
  const asked = qs.map(q => [q, q.slots.filter(sl => here.has(sl.day))]).filter(([, l]) => l.length);
  if (!asked.length) return null;
  p.mealAnswers = p.mealAnswers || {};
  const DT = d => new Date(d + 'T12:00:00Z').toLocaleDateString((window.CV?.locale || 'de-DE'), { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
  const MEALN = { ganztag: 'Essen (ganzer Tag)', fruehstueck: 'Frühstück', mittag: 'Mittagessen', abend: 'Abendessen' };
  const row = (q, sl) => {
    const open = !!q.editUntilMs && Date.now() < q.editUntilMs, saved = p.savedAnswers && sl.id in p.savedAnswers;
    const name = MEALN[sl.meal] + ' am ' + DT(sl.day), head = el('span', { class: 'mq-t', text: name });
    if (editing && saved && !open) return el('div', { class: 'mq' }, head, el('span', { text: (p.savedAnswers[sl.id] ? 'Ja' : 'Nein') + (p.cookOffers && sl.id in p.cookOffers ? ' · ' + (cookMode(sl) === 'bestellen' ? 'bestellt: ' : 'kocht mit: ') + (p.cookOffers[sl.id] || '–') : '') }));
    // Selbstversorger: bei „ja“ gleich „Ich koche mit – was?“ bzw. „Ich bestelle mit – was?“ (freiwillig)
    const mode = cookMode(sl);
    p.cookOffers = p.cookOffers || {};
    const extra = p.mealAnswers[sl.id] === true && (mode === 'kochen' || mode === 'bestellen') ? (mode === 'kochen'
      ? el('div', { class: 'f' }, el('label', { class: 'consent' }, el('input', { type: 'checkbox', checked: typeof p.cookOffers[sl.id] === 'string', onchange: e => { p.cookOffers[sl.id] = e.target.checked ? (p.cookOffers[sl.id] || '') : null; rerender(); } }),
          el('span', null, '🧑‍🍳 Ich koche mit', el('small', { class: 'help', style: 'display:block', text: 'Selbstversorger-Con: Wir kochen gemeinsam. Wer mag, übernimmt ein Gericht.' }))),
        typeof p.cookOffers[sl.id] === 'string' ? inp(() => p.cookOffers[sl.id] || '', v => { p.cookOffers[sl.id] = v; }, { max: 120, ph: 'Was kochst du? (optional, z. B. Chili, vegan)' }) : null)
      : el('div', { class: 'f' }, el('span', { class: 'lbl' }, '📦 Ich bestelle mit: Was?', el('span', { class: 'opt', text: ' (optional)' })),
        inp(() => p.cookOffers[sl.id] || '', v => { p.cookOffers[sl.id] = v.trim() ? v : null; }, { max: 120, ph: 'z. B. Pizza Salami (leer = nichts)' }),
        cookNote(sl) ? el('p', { class: 'help', text: cookNote(sl) }) : null)) : null;
    return el('div', { class: 'f mq' }, head,
      el('div', { class: 'seg', role: 'radiogroup', 'aria-label': name }, [[true, 'Ja'], [false, 'Nein']].map(([v, t]) =>
        el('label', null, el('input', { type: 'radio', name: 'mq' + i + sl.id, checked: p.mealAnswers[sl.id] === v, onchange: () => { p.mealAnswers[sl.id] = v; if (!v && p.cookOffers) p.cookOffers[sl.id] = null; if (mode === 'kochen' || mode === 'bestellen') rerender(); } }), t))),
      extra);
  };
  const r = rule(p.stay), eats = r === 'required' || (r === 'optional' && p.meals);
  return el('div', { class: 'mqs' }, el('span', { class: 'lbl', text: i ? 'Isst ' + (p.firstName || 'diese Person') + ' bei diesen Mahlzeiten mit?' : 'Isst du bei diesen Mahlzeiten mit?' }),
    eats && F.meals.fullDays ? el('p', { class: 'help', text: i ? 'Alle anderen Mahlzeiten sind eingeplant, dazu ist keine Angabe nötig.' : 'Bei allen anderen Mahlzeiten rechnet die Küche mit dir, dazu musst du nichts angeben.' }) : null,
    asked.map(([q, l]) => [q.note ? el('p', { class: 'help', text: q.note }) : null, l.map(sl => row(q, sl)),
      el('p', { class: 'help', text: q.editUntilMs && Date.now() < q.editUntilMs ? 'Ändern kannst du das bis ' + q.editUntilText + ' unter „Meine Anmeldung“.' : editing ? 'Ändern nur noch über die Orga.' : 'Ändern danach nur über die Orga.' })]));
}
/** Tarif/Ermäßigung (nur wenn die Orga welche anlegt): Normalpreis oder genau ein Tarif. */
function tariffEl(p, i) {
  const ts = F.tariffs || [];
  if (!ts.length) return null;
  if (p.tariffId && !ts.some(t => t.id === p.tariffId)) p.tariffId = '';
  return el('div', { class: 'f' }, el('span', { class: 'lbl', text: 'Tarif' }),
    el('div', { class: 'rooms-pick', role: 'radiogroup', 'aria-label': 'Tarif' + (i ? ' – ' + (p.firstName || 'Person ' + (i + 1)) : '') },
      [{ id: '', label: 'Normalpreis', hint: '' }].concat(ts).map(t => el('label', null,
        el('input', { type: 'radio', name: 'tariff' + i, value: t.id, checked: p.tariffId != null && (p.tariffId || '') === t.id, onchange: () => { p.tariffId = t.id; refreshCost(); } }),
        el('span', null, el('b', { text: t.label }), t.id || t.hint ? el('small', { text: [t.id ? tariffEffect(t) : '', t.hint].filter(Boolean).join(' · ') }) : null)))),
    el('p', { class: 'help', text: 'Wähle einen Tarif nur, wenn er auf ' + (i ? 'diese Person' : 'dich') + ' zutrifft. Die Orga kann einen Nachweis verlangen.' }));
}
/** Für die Zimmerverteilung (nur bei Übernachtung): Geschlecht (Pflicht, „divers“ nur wenn angeboten) und Rauchen (freiwillig). */
const GENDER = { w: 'weiblich', m: 'männlich', d: 'divers' }, SMOKER = { nein: 'Nichtraucher', ja: 'Raucher' };
function roomFacts(p, i) {
  const radios = (name, opts, get, set) => el('div', { class: 'seg', role: 'radiogroup', 'aria-label': name }, opts.map(([v, t]) =>
    el('label', null, el('input', { type: 'radio', name: name + i, value: v, checked: get() === v, onchange: () => set(v) }), t)));
  const g = [['w', 'weiblich'], ['m', 'männlich']].concat(F.genderDiverse || p.gender === 'd' ? [['d', 'divers']] : []);
  // Was die Con nicht abfragt, fehlt ganz (Datensparsamkeit)
  return [
    F.askGender === false ? null : el('div', { class: 'f' }, el('span', { class: 'lbl', text: 'Geschlecht' }), radios('Geschlecht', g, () => p.gender || '', v => { p.gender = v; }),
      el('p', { class: 'help', text: 'Für die Zimmerverteilung: Wer keinen Zimmerwunsch angibt, kommt mit Personen gleichen Geschlechts in ein Zimmer.' })),
    F.askSmoker === false ? null : el('div', { class: 'f' }, el('span', { class: 'lbl' }, 'Rauchen', el('span', { class: 'opt', text: ' (freiwillig)' })),
      radios('Rauchen', [['', 'Keine Angabe'], ['nein', 'Nichtraucher'], ['ja', 'Raucher']], () => p.smoker || '', v => { p.smoker = v; }),
      el('p', { class: 'help', text: 'Nur für die Zimmer: Nichtraucher kommen möglichst zu Nichtrauchern.' })),
  ];
}
/** „Unter 18“: nur mit volljähriger Aufsichtsperson vor Ort (Name; Vorschläge aus der eigenen Anmeldung). */
function minorEl(p, i, rerender) {
  const others = adults(p).map(fullName); if (p.minor && !guardOf.has(p)) linkGuardian(p);
  const listId = 'guardians' + i;
  const g = inp(() => p.guardian, v => { p.guardian = v; linkGuardian(p); refreshRooms(); }, { k: 'guardian', max: 80, ph: others[0] ? 'z. B. ' + others[0] : 'Vor- und Nachname' });
  g.setAttribute('list', listId);
  return el('div', { class: 'f' },
    el('label', { class: 'switch' }, el('span', null, el('b', { text: 'Unter 18' }), el('small', { text: 'Minderjährige nehmen nur mit einer volljährigen Aufsichtsperson vor Ort teil.' })),
      el('input', { type: 'checkbox', role: 'switch', 'aria-label': 'Unter 18', checked: p.minor, onchange: e => {
        p.minor = e.target.checked; const now = adults(p);
        if (p.minor && !p.guardian && now.length === 1) { p.guardian = fullName(now[0]); linkGuardian(p); }
        if (p.minor) for (const q of form.persons) if (guardOf.get(q) === p) { q.guardian = ''; guardOf.delete(q); } // selbst unter 18: kann nicht mehr Aufsicht sein
        rerender();
      } })),
    p.minor ? el('div', { class: 'sub' }, field('Aufsichtsperson', g, 'Volljährig und während der Con vor Ort, gern eine Person aus dieser Anmeldung.'),
      el('datalist', { id: listId }, others.map(n => el('option', { value: n })))) : null);
}
/** Summe aller Personen in Cent (Helfer und noch Unvollständiges: 0) */
const costTotal = () => payOn() ? allCosts().flat().reduce((a, l) => a + l[1], 0) : 0;
/** Beschriftung des Knopfs: Sobald es etwas kostet, muss er das unmissverständlich sagen – sonst kommt kein Vertrag zustande (§ 312j Abs. 3 BGB). */
function goLabel(edit) {
  const total = costTotal();
  if (edit) return total > (form.baseSum || 0) ? 'Zahlungspflichtig ändern' : 'Änderungen speichern';
  const open = payOn() && !form.persons.every(isHelper) && form.persons.some(p => !isHelper(p) && (!personCost(p).length || ((F.tariffs || []).length > 0 && p.tariffId == null)));
  return total > 0 || open ? 'Zahlungspflichtig anmelden' : 'Anmelden';
}
/** „Donnerstag, 25. November 2027, 14:00 Uhr – Sonntag, …“ */
function conWhen() {
  const d = (x, t) => new Date(x + 'T12:00:00Z').toLocaleDateString((window.CV?.locale || 'de-DE'), { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) + (t ? ', ' + t : '');
  return d(F.con.firstDay, F.con.startTime) + ' – ' + d(F.con.lastDay, F.con.endTime);
}
/** Pauschalreise: amtliches Formblatt vor der Anmeldung. Der Text kommt fertig in der Sprache der Seite vom Server. */
function travelCard() {
  const t = F.travel; if (!t) return null;
  return el('div', { class: 'card vw-sec travel', id: 'travel', 'data-step': 4, translate: 'no' }, el('h2', { class: 'section-title', text: t.title }),
    t.intro.map(x => el('p', { text: x })), el('dl', { class: 'dl' }, t.facts.map(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })])),
    t.rights.length ? el('details', { class: 'more' }, el('summary', { text: t.moreTitle }), el('ul', null, t.rights.map(x => el('li', { text: x })))) : null,
    t.law ? el('p', null, el('a', { href: t.law.url, target: '_blank', rel: 'noopener', text: t.law.label })) : null);
}
/** Hinweise unter dem Gesamtpreis: Zahlungsart, Stornieren, Widerrufsrecht. */
const costNotes = () => [payChoice().length ? (payPick() ? el('p', { class: 'help' }, el('span', { text: 'Zahlungsart:' }), ' ', el('span', { text: payPick().name })) : payOpen() ? el('p', { class: 'help', text: 'Zahlungsart noch wählen: Danach richtet sich der Rabatt.' }) : null) : F.payWay ? el('p', { class: 'help' }, el('span', { text: 'Zahlungsart:' }), ' ', el('span', { text: F.payWay })) : null,
  F.cancelPolicy ? el('p', { class: 'storno', text: '↩ ' + F.cancelPolicy }) : null, F.withdrawText ? el('p', { class: 'help', id: 'withdraw', text: F.withdrawText }) : null];
function costEl() {
  const rows = [], all = allCosts(), kept = sameBooking() || agreedPrice() || serverPrice?.key === bookingKey();
  // Tarif noch nicht gewählt (z. B. nach dem Wiederherstellen eines Entwurfs): Betrag steht noch nicht fest
  const noTariff = p => (F.tariffs || []).length > 0 && p.tariffId == null && !isHelper(p);
  let total = 0;
  form.persons.forEach((p, i) => {
    const when = p.days || daysFor(p.stay);
    rows.push(el('div', { class: 'cost-who' }, el('span', { text: whoName(form.persons, p, i) }), when.length ? el('small', { text: p.stay === 'night' ? nightsTxt(when) : daysTxt(when) }) : null));
    if (isHelper(p)) rows.push(el('div', { class: 'cost-row' }, el('span', { text: 'Helfer, ohne Kosten' }), el('span', { text: euro(0) })));
    else if (!all[i].length && !kept) rows.push(el('div', { class: 'cost-row' }, el('span', { class: 'help', text: p.stay === 'night' ? 'Bitte Zimmer und Nächte wählen.' : 'Bitte Tage wählen.' }), el('span')));
    all[i].forEach(([t, c]) => { total += c; rows.push(el('div', { class: 'cost-row' }, typeof t === 'string' ? el('span', { text: t }) : el('span', null, t), el('span', { text: euro(c) }))); });
    if (all[i].length && noTariff(p)) rows.push(el('div', { class: 'cost-row' }, el('span', { class: 'help', text: 'Tarif noch wählen' }), el('span', { text: '?' })));
  });
  const open = form.persons.some(noTariff), split = roomsShown() ? roomGroups() : [];
  const free = form.persons.every(isHelper);
  if (free && !(invite && invite.helper)) return [el('h2', { class: 'section-title', text: 'Kosten' }), el('div', { class: 'banner ok' }, el('b', { text: 'Du bist als Helfer dabei. Das ist kostenlos, du musst nichts überweisen.' }))];
  if (free) return [el('h2', { class: 'section-title', text: 'Kosten' }), el('div', { class: 'banner ok' }, el('b', { text: 'Du bist als Helfer eingeladen. Für dich ist die Teilnahme kostenlos.' })),
    el('p', { class: 'help', text: 'Du musst nichts überweisen. Das ist mit deinem Einladungslink schon vermerkt.' })];
  return [el('h2', { class: 'section-title', text: 'Übersicht und Kosten' }),
    el('div', { class: 'cost-con' }, el('b', { translate: 'no', text: F.con.name }), el('span', { text: conWhen() }), F.place ? el('span', { translate: 'no', text: F.place.replace(/\n/g, ', ') }) : null),
    el('div', { class: 'cost' }, rows, el('div', { class: 'cost-row sum' }, el('span', { text: open ? 'Grundpreis · Tarif noch wählen' : 'Gesamtpreis' }), el('span', { text: euro(total) }))),
    split.some(([g]) => g) ? el('p', { class: 'help', translate: 'no', text: tf('Zimmeraufteilung: {*}', split.length > 1 ? roomLine(split) : T('Alle zusammen in ein Zimmer')) }) : null,
    el('p', { class: 'help', text: open ? 'Den Endbetrag zeigen wir, sobald für jede Person ein Tarif gewählt ist (auch „Normalpreis“).' : total ? 'Zahlungsinfo und Verwendungszweck bekommst du mit der Bestätigung.' : 'Du musst nichts überweisen.' }), ...(total || open ? costNotes() : [])].filter(Boolean);
}
/** Kurzfassung für die Leiste unten: „Gesamt 85,00 €“ (oder was noch fehlt) */
function costSum() {
  if (!payOn()) return null;
  if (form.persons.every(isHelper)) return el('b', { text: 'Kostenlos' });
  const all = allCosts(), sum = all.flat().reduce((a, l) => a + l[1], 0);
  if (stepMax === 1) return null; // vor dem Schritt „Aufenthalt“ steht noch kein Preis fest
  const noDays = form.persons.find(p => !(p.days || daysFor(p.stay)).length);
  const note = noDays ? (noDays.stay === 'night' ? 'Nächte noch wählen' : 'Tage noch wählen') : all.some((x, i) => !x.length && !isHelper(form.persons[i])) ? 'Zimmer noch wählen' : (F.tariffs || []).length && form.persons.some(p => p.tariffId == null && !isHelper(p)) ? 'Tarif noch wählen' : payOpen() && sum ? 'Zahlungsart noch wählen' : '';
  return [el('span', { text: 'Gesamt' }), ' ', el('b', { text: sum || !note ? euro(sum) : '–' }), note ? el('small', { text: note }) : null];
}
function refreshCost() { const c = $('cost'), b = $('cost-sum'), g = $('reg-go'); if (g) g.textContent = goLabel(editing); if (c) c.replaceChildren(...costEl()); if (b) b.replaceChildren(...[costSum()].flat().filter(Boolean)); const w = $('wait-note'); if (w) w.replaceChildren(...waitNote()); refreshRooms(); }

/* ---------- Link neu schicken ---------- */
/** Demo: Es geht keine Mail raus – im Formular und nach dem Anmelden gleich dazusagen (bei „Link schicken“ sagt es die Antwort). */
const demoNote = text => el('div', { class: 'banner', role: 'note' }, el('b', { text: '🧪 Demo: Es wird keine Mail verschickt.' }), text);
function mailHint(box) {
  if (!F.mailReady) box.append(el('p', { class: 'help', text: 'Hinweis: Der Mailversand ist noch nicht eingerichtet. Dann hilft die Orga.' }));
}
function linkCard() {
  const box = el('details', { class: 'more again reg-only1' }, el('summary', { text: 'Schon angemeldet? Link neu schicken' }));
  const mail = el('input', { type: 'email', autocomplete: 'email', inputmode: 'email', placeholder: 'deine@e-mail.de', 'aria-label': 'E-Mail-Adresse' });
  const msg = el('p', { class: 'help' });
  box.append(el('div', { class: 'linkbox', style: 'margin-top:10px' }, mail, el('button', { class: 'btn btn-soft', type: 'button', text: 'Link schicken', onclick: async () => {
    msg.textContent = '';
    try { msg.textContent = (await api('anmeldung/link', { email: mail.value })).message; } catch (e) { msg.textContent = e.message; }
  } })), msg);
  mailHint(box);
  return box;
}

/* ---------- Einladung verloren ---------- */
function inviteLostCard() {
  const box = el('details', { class: 'card more', open: true }, el('summary', { text: 'Eingeladen, aber den Link nicht mehr? Einladungslink neu schicken' }));
  const mail = el('input', { type: 'email', autocomplete: 'email', inputmode: 'email', placeholder: 'deine@e-mail.de', 'aria-label': 'E-Mail-Adresse, an die die Einladung ging' });
  const msg = el('p', { class: 'help' });
  box.append(el('p', { class: 'help', text: 'Die Adresse eingeben, an die die Einladung ging. Der Link kommt nur an diese Adresse.' }),
    el('div', { class: 'linkbox', style: 'margin-top:10px' }, mail, el('button', { class: 'btn btn-soft', type: 'button', text: 'Link schicken', onclick: async () => {
      msg.textContent = '';
      try { msg.textContent = (await api('einladung/link', { email: mail.value })).message; } catch (e) { msg.textContent = e.message; }
    } })), msg);
  mailHint(box);
  return box;
}

/* ---------- Keine Einladungen mehr ---------- */
function showOptout(tok) {
  const msg = el('p', { class: 'help' });
  const go = el('button', { class: 'btn btn-primary', type: 'button', text: 'Ja, keine Einladungen mehr', onclick: async () => {
    go.disabled = true;
    try { const r = await api('einladung/abmelden', { token: tok }); card.replaceChildren(el('h2', { text: 'Erledigt' }), el('p', { text: 'An ' + r.email + ' schicken wir keine Einladungen mehr.' }),
      el('a', { class: 'btn btn-ghost', href: '/c/' + SLUG + '/anmeldung', text: 'Zur Anmeldung' })); }
    catch (e) { msg.textContent = e.message; go.disabled = false; }
  } });
  const card = el('div', { class: 'card vw-sec' }, el('h2', { text: 'Keine Einladungen mehr?' }),
    el('p', { text: 'Wenn du bestätigst, bekommst du keine Einladungen zu künftigen Cons mehr. Deine bestehenden Anmeldungen bleiben, wie sie sind.' }),
    el('div', { class: 'actions' }, go, el('a', { class: 'btn btn-ghost', href: '/c/' + SLUG + '/anmeldung', text: 'Abbrechen' })), msg);
  $('main').replaceChildren(card);
}

/* ---------- Meine Anmeldung ---------- */
/** Was beim Stornieren mit dem Geld passiert – für die Rückfrage. */
function stornoHint(m) {
  const p = m.cancelPolicy, paid = m.paid && m.paidAmount > 0 ? euro(m.paidAmount) : '';
  if (m.helper || !(m.amount > 0)) return '';
  if (!p) return paid ? '\n\nGezahlt: ' + paid + '. Wegen einer Rückzahlung meldet sich die Orga.' : '';
  if (p.free) return '\n\nDas ist noch kostenfrei (bis ' + p.untilText + ').' + (paid ? ' Deine Zahlung über ' + paid + ' zahlt dir die Orga zurück.' : '');
  return '\n\nDie kostenlose Stornierung endete am ' + p.untilText + '.' + (paid ? ' Gezahlt: ' + paid + '.' : '') + (p.note ? ' ' + p.note : '');
}
const STATUS = { pending: ['Eingegangen', '📨'], confirmed: ['Angemeldet', '✓'], waitlist: ['Auf der Warteliste', '⏳'], cancelled: ['Storniert', '✕'] };
/** Karte „Kosten“: Betrag, Zahlungsinfo der Orga und Verwendungszweck (auch in der Vorschau aus der Verwaltung). */
function costCard(m) {
  return m.status !== 'cancelled' && payOn() ? el('div', { class: 'card vw-sec' },
      el('h2', { class: 'section-title', text: 'Kosten' }),
      m.helper ? el('div', { class: 'banner ok' }, el('b', { text: 'Du bist als Helfer dabei. Das ist kostenlos, du musst nichts überweisen.' })) : el('div', { class: 'cost' },
        m.persons.filter(p => p.helper).map(p => el('div', { class: 'cost-row' }, el('span', null, whoName(m.persons, p, 0) + ': ', el('span', { text: 'Helfer, ohne Kosten' })), el('span', { text: euro(0) }))),
        m.linesMatch ? m.persons.flatMap(p => p.cost.map(l => el('div', { class: 'cost-row' }, el('span', null, whoName(m.persons, p, 0) + ': ', [costText(l)].flat().map(x => typeof x === 'string' && (l.tariff || l.tax) ? el('span', { text: x }) : x)), el('span', { text: euro(l.sum) })))) : m.agreed ? el('p', { class: 'help', text: 'Diesen Betrag hat die Orga für dich festgelegt.' }) : null,
        el('div', { class: 'cost-row sum' }, el('span', { text: 'Gesamt' }), el('span', { text: euro(m.amount) }))),
      m.payWayName && !m.helper && m.amount > 0 ? el('p', { class: 'help' }, el('span', { text: 'Zahlungsart:' }), ' ', el('b', { text: m.payWayName }), !m.payWayFixed && m.canEdit ? [' ', el('span', { text: '(ändern kannst du sie unten unter „Anmeldung ändern“)' })] : null) : null,
      m.paid && m.openAmount > 0 ? [el('div', { class: 'banner' }, el('b', { text: 'Gezahlt: ' + euro(m.paidAmount) + ' · noch offen: ' + euro(m.openAmount) })),
          payText(m)]
        : m.paid ? el('div', { class: 'banner ok' }, el('b', { text: 'Zahlung ist eingegangen. Danke!' }))
        : !m.helper && m.status === 'confirmed' && m.amount > 0 ? [payText(m)] : null,
      !m.helper && m.amount > 0 && m.cancelPolicy ? el('p', { class: 'storno', text: '↩ ' + m.cancelPolicy.text }) : null) : null;
}
/** Zahlungsinfo der Orga (mit Auszeichnung) und darunter der Verwendungszweck dieser Anmeldung – außer er steht schon in der Zahlungsinfo. */
const payText = m => el('div', { class: 'pay' }, m.paymentText ? renderRich(m.paymentText, 'info') : null,
  m.pay || m.ways?.length || (m.paymentText || '').includes(m.payRef || m.ref) ? null : el('p', null, 'Verwendungszweck: ', el('span', { translate: 'no', text: m.payRef || m.ref })), m.ways?.length ? payWays(m) : payBox(m.pay));
/** Überweisen ohne Abtippen: QR-Code für die Banking-App, dazu jeder Wert zum Kopieren (am Handy lässt sich der eigene Bildschirm ja nicht scannen). */
const payCopy = (label, shown, value) => el('div', { class: 'pay-row' }, el('span', { class: 'pay-l', text: label }), el('span', { class: 'pay-v', translate: 'no', text: shown }),
    el('button', { class: 'btn btn-ghost btn-sm', type: 'button', 'aria-label': label + ' kopieren', text: 'Kopieren', onclick: async () => {
      if (await window.CV.copy(value)) { toast('Kopiert.'); } else { toast('Kopieren ging nicht. Bitte markiere es von Hand.', 5000); } } }));
/** Betrag und Verwendungszweck: bei jedem Zahlungsweg gleich. */
const payDue = (cents, ref) => [payCopy('Betrag', euro(cents), (cents / 100).toFixed(2).replace('.', window.CV?.lang === 'en' ? '.' : ',')), payCopy('Verwendungszweck', ref, ref)];
function payBox(p, due = true) {
  if (!p) return null;
  const svg = p.qr ? new DOMParser().parseFromString(p.qr, 'image/svg+xml').documentElement : null;
  return el('div', { class: 'pay-box' },
    svg ? el('figure', { class: 'pay-qr' }, document.importNode(svg, true), el('figcaption', null, p.swiss ? 'Swiss QR Code: nur für E-Banking und Mobile-Banking, nicht für den Schalter.' : 'Mit der Banking-App scannen oder das Bild dort öffnen.'),
      el('button', { class: 'btn btn-soft btn-sm', type: 'button', text: 'Als Bild speichern', onclick: () => saveQr(p.qr) })) : null,
    el('div', { class: 'pay-rows' }, ...p.rows.map(([label, shown, value]) => payCopy(label, shown, value)), ...(due ? payDue(p.cents, p.ref) : [])));
}
/** Mehrere Zahlungswege (oder keine Überweisung): oben Betrag und Verwendungszweck, darunter jeder Weg für sich. */
function payWays(m) {
  const cents = m.pay?.cents ?? (m.paid ? m.openAmount : m.amount), n = m.ways.length + (m.pay ? 1 : 0);
  const go = (href, label) => el('a', { class: 'btn btn-primary btn-sm', href, target: '_blank', rel: 'noopener noreferrer', text: label });
  const way = (name, ...kids) => el('section', { class: 'pay-way' }, el('h4', { translate: 'no', text: name }), ...kids.filter(Boolean));
  return el('div', { class: 'pay-ways' }, el('div', { class: 'pay-box' }, el('div', { class: 'pay-rows' }, ...payDue(cents, m.payRef || m.ref))),
    n > 1 ? el('p', { class: 'help', text: 'Such dir einen Weg aus, einer genügt.' }) : null,
    m.pay ? el('section', { class: 'pay-way' }, el('h4', { text: 'Überweisung' }), payBox(m.pay, false)) : null,
    m.ways.map(w => w.kind === 'paypal' ? way(w.name, w.link ? go(w.link, 'Mit PayPal bezahlen') : el('div', { class: 'pay-rows' }, payCopy('Senden an', w.to, w.to)),
        el('p', { class: 'help', text: w.link ? 'Öffnet PayPal in einem neuen Fenster. Bitte prüfe dort Empfänger, Betrag und Währung und schreib den Verwendungszweck in die Nachricht.' : 'Bitte schreib den Verwendungszweck in die Nachricht.' }))
      : w.kind === 'wero' ? way(w.name, w.to ? el('div', { class: 'pay-rows' }, payCopy('Senden an', w.to, w.to)) : null, w.link ? go(w.link, 'Mit Wero bezahlen') : null,
        el('p', { class: 'help', text: 'In deiner Banking- oder Wero-App. Bitte gib den Betrag ein und schreib den Verwendungszweck in die Nachricht.' }))
      : w.kind === 'card' ? el('section', { class: 'pay-way' }, el('h4', { text: 'Karte' }), go(w.link, 'Mit Karte bezahlen'), el('p', { class: 'help' }, el('span', { text: w.filled ? 'Öffnet die Seite des Anbieters in einem neuen Fenster. Bitte prüfe dort den Betrag.' : 'Öffnet die Seite des Anbieters in einem neuen Fenster. Bitte gib dort den Betrag ein und, wenn es geht, den Verwendungszweck.' }), ' ', el('span', { translate: 'no', text: new URL(w.link).hostname })))
      : way(w.name, w.link ? go(w.link, 'Zur Zahlung') : el('p', { translate: 'no', text: w.info }), w.link ? el('p', { class: 'help', translate: 'no', text: new URL(w.link).hostname }) : null)));
}
function saveQr(svg) {
  const img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  img.onload = () => {
    const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 640; x.imageSmoothingEnabled = false; x.fillStyle = '#fff'; x.fillRect(0, 0, 640, 640); x.drawImage(img, 0, 0, 640, 640); URL.revokeObjectURL(url);
    c.toBlob(b => { const a = el('a', { href: URL.createObjectURL(b), download: 'QR-Code-Ueberweisung.png' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); }, 'image/png');
  };
  img.src = url;
}
function showMine(o = {}) {
  $('main').classList.remove('reg-deep');
  const m = mine, [stTxt, stIc] = STATUS[m.status] || [m.status, ''];
  const link = location.origin + '/c/' + SLUG + '/anmeldung#t=' + token();
  const linkIn = el('input', { type: 'text', readonly: true, value: link, 'aria-label': 'Persönlicher Link' });
  $('main').replaceChildren(...[
    o.fresh ? el('div', { class: 'banner ok', role: 'status' }, el('b', { text: m.status === 'pending' ? 'Danke, deine Anmeldung ist eingegangen!' : m.status === 'confirmed' ? 'Danke, du bist angemeldet!' : 'Danke, du stehst auf der Warteliste.' }),
      F.demo ? '' : m.status === 'pending' ? !o.mailReady ? 'Bitte speichere den Link unten. Damit kannst du deine Anmeldung später ansehen und ändern.' : (costs(m) ? 'Eine Eingangsbestätigung geht an ' + m.email + '. Die Orga meldet sich per Mail mit einer Zusage und den Infos zur Zahlung oder mit einem Platz auf der Warteliste.'
        : 'Eine Eingangsbestätigung geht an ' + m.email + '. Die Orga meldet sich per Mail mit einer Zusage oder mit einem Platz auf der Warteliste.')
        : o.mailReady ? 'Eine Bestätigung mit deinem persönlichen Link geht an ' + m.email + '.' : 'Bitte speichere den Link unten. Damit kannst du deine Anmeldung später ansehen und ändern.') : null,
    F.demo ? demoNote('Auch Zusage, Warteliste und Zahlungsinfos kommen hier nicht per Mail an. Deine Anmeldung öffnest du über den Link unten. Als Demo-Admin siehst du oben im Postausgang, was verschickt worden wäre.') : null,
    el('div', { class: 'card vw-sec' },
      el('div', { class: 'person-h' }, el('h2', { text: 'Meine Anmeldung' }), el('span', { class: 'status ' + m.status, text: stIc + ' ' + stTxt })),
      m.status === 'waitlist' ? el('p', { class: 'help', text: 'Sobald ein Platz frei wird, meldet sich die Orga bei dir.' }) : null,
      m.status === 'pending' ? el('p', { class: 'help', text: !F.mailReady && !F.demo ? 'Deine Anmeldung ist eingegangen. Die Orga sichtet alle Anmeldungen und meldet sich bei dir. Den Stand siehst du auch hier.' : costs(m) ? 'Deine Anmeldung ist eingegangen. Die Orga sichtet alle Anmeldungen und meldet sich per Mail: mit einer Zusage und den Infos zur Zahlung oder mit einem Platz auf der Warteliste.' : 'Deine Anmeldung ist eingegangen. Die Orga sichtet alle Anmeldungen und meldet sich per Mail mit einer Zusage oder mit einem Platz auf der Warteliste.' }) : null,
      el('dl', { class: 'kv' }, el('dt', { text: 'Nummer' }), el('dd', { text: m.ref }), el('dt', { text: 'E-Mail' }), el('dd', { text: m.email }),
        m.note ? [el('dt', { text: 'Bemerkung' }), el('dd', { text: m.note })] : null)),
    m.invoices && m.invoices.length ? el('div', { class: 'card vw-sec' }, el('h2', { class: 'section-title', text: 'Rechnung' }),
      el('p', { class: 'help', text: 'Hier lädst du deine Rechnung direkt von dieser Seite herunter. Das ist der sicherste Weg: Prüfe Kontoverbindung und Betrag lieber hier als in einem Mailanhang.' }),
      ...m.invoices.map(x => el('div', { class: 'actions' }, el('button', { class: 'btn btn-soft', type: 'button', onclick: () => openInvoice(x) }, (x.kind === 'cancellation' ? 'Stornorechnung ' : x.phase === 'advance' ? 'Anzahlungsrechnung ' : x.phase === 'final' ? 'Schlussrechnung ' : 'Rechnung ') + x.number + (x.cancelled ? ' (storniert)' : ''))))) : null,
    ...m.persons.map((p, i) => el('div', { class: 'card vw-sec' },
      el('h2', { class: 'section-title', text: p.firstName + ' ' + p.lastName + (p.nickname ? ' (' + p.nickname + ')' : '') }),
      el('dl', { class: 'kv' },
        i && (p.email || accountsOn()) && m.status !== 'cancelled' ? [el('dt', { text: 'E-Mail' }), el('dd', null, el('span', { text: p.email || 'keine eigene' }),
          !accountsOn() || p.hasPassword ? null : el('small', { class: 'help', style: 'display:block;margin:2px 0 0;font-weight:400', text: p.email ? 'Der Zugang zur Pinnwand geht direkt dorthin.'
            : m.canEdit ? 'Der Zugang zur Pinnwand kommt per Mail an dich. Soll er direkt an diese Person gehen: unten „Anmeldung ändern“ und Adresse eintragen.' : 'Der Zugang zur Pinnwand kommt per Mail an dich.' }))] : null,
        p.usernameWish && !p.hasAccount ? [el('dt', { text: 'Benutzername (Wunsch)' }), el('dd', { text: p.usernameWish })] : null,
        el('dt', { text: p.stay === 'night' ? 'Übernachtung' : F.selfStay ? 'Teilnahme' : 'Tagesgast' }), el('dd', { text: p.stay === 'night' ? p.typeName + ' · ' + nightsTxt(p.days) : daysTxt(p.days) }),
        rule(p.stay) !== 'none' ? [el('dt', { text: 'Essen' }), el('dd', { text: p.meals ? 'ja' + (p.diet === 'veg' ? ', vegetarisch' : p.diet === 'vegan' ? ', vegan' : '') : 'nein' })] : null,
        p.roommateWish ? [el('dt', { text: 'Zimmerwunsch' }), el('dd', { text: p.roommateWish })] : null,
        (split => (split ? [el('dt', { text: 'Zimmeraufteilung' }), el('dd', { translate: 'no', text: split })] : null))(roomSplitText(m.persons, p, (x, k) => whoName(m.persons, x, k))),
        p.stay === 'night' && p.gender ? [el('dt', { text: 'Geschlecht' }), el('dd', { text: GENDER[p.gender] || '' })] : null,
        p.stay === 'night' && p.smoker ? [el('dt', { text: 'Rauchen' }), el('dd', { text: SMOKER[p.smoker] || '' })] : null,
        ...(F.mealQuestions || []).flatMap(q => q.slots.filter(sl => p.mealAnswers && sl.id in p.mealAnswers).map(sl => [el('dt', { text: q.slots.length > 1 ? ({ ganztag: 'Essen', fruehstueck: 'Frühstück', mittag: 'Mittagessen', abend: 'Abendessen' })[sl.meal] + ' ' + new Date(sl.day + 'T12:00:00Z').toLocaleDateString((window.CV?.locale || 'de-DE'), { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' }) : q.title }), el('dd', { text: (p.mealAnswers[sl.id] ? 'isst mit' : 'isst nicht mit') + (p.cookOffers && sl.id in p.cookOffers ? (cookMode(sl) === 'bestellen' ? ' · bestellt: ' : ' · kocht mit') + (p.cookOffers[sl.id] ? (cookMode(sl) === 'bestellen' ? '' : ': ') + p.cookOffers[sl.id] : '') : '') + (q.editUntilMs ? ' (änderbar bis ' + q.editUntilText + ')' : '') })])),
        p.minor ? [el('dt', { text: 'Unter 18' }), el('dd', { text: 'Aufsicht: ' + p.guardian })] : null,
        p.tariffId ? [el('dt', { text: 'Tarif' }), el('dd', { text: ((F.tariffs || []).find(t => t.id === p.tariffId) || { label: 'gelöscht' }).label })] : null,
        p.allergies ? [el('dt', { text: 'Allergien' }), el('dd', { text: p.allergies })] : null))),
    m.status !== 'cancelled' && m.persons.some(eatsHere) ? allergyTalk(true) : null,
    m.boardOk && (F.boardOpen !== false || m.paid || m.amount === 0 || !payOn()) ? boardCard(m) : null,
    costCard(m),
    m.status === 'cancelled' && m.refund ? el('div', { class: 'card vw-sec' }, el('h2', { class: 'section-title', text: 'Rückzahlung' }), el('p', { text: m.refund.text })) : null,
    el('div', { class: 'card vw-sec' },
      el('h2', { class: 'section-title', text: 'Dein persönlicher Link' }),
      el('p', { class: 'help', text: 'Damit siehst und änderst du deine Anmeldung auf jedem Gerät. Nicht weitergeben.' }),
      el('div', { class: 'linkbox' }, linkIn, el('button', { class: 'btn btn-ghost', type: 'button', text: 'Kopieren', onclick: async () => {
        if (await window.CV.copy(link)) { toast('Link kopiert.'); } else { linkIn.select(); toast('Bitte markierten Link kopieren.'); } } }))),
    el('div', { class: 'actions' },
      m.canEdit ? el('button', { class: 'btn btn-primary', type: 'button', text: 'Anmeldung ändern', onclick: () => { showForm(true); window.scrollTo(0, 0); } }) : null,
      boardLink(m) ? el('a', { class: 'btn btn-ghost', href: '/c/' + SLUG, text: 'Zur Pinnwand' }) : null,
      m.canEdit ? el('button', { class: 'btn btn-ghost danger-link', type: 'button', text: 'Stornieren', onclick: async () => {
        if (!confirm('Anmeldung ' + m.ref + ' wirklich stornieren? Der Platz wird frei.' + stornoHint(m))) return;
        try { mine = await api('anmeldung/meine/storno', {}, token()); showMine(); toast('Anmeldung storniert.'); } catch (e) { toast(e.message, 6000); } } }) : null,
      el('button', { class: 'btn btn-ghost', type: 'button', text: 'Andere Anmeldung', onclick: () => { store.set(''); mine = null; showForm(); } })),
    !m.canEdit && m.status !== 'cancelled' ? el('p', { class: 'help', text: 'Ändern geht nur noch über die Orga.' }) : null,
    boardHint(m),
    reportCard(m),
    deleteCard(m),
  ].filter(Boolean));
}

/** „Zur Pinnwand“ nur, wenn man auch hineinkommt: Pinnwand an und für alle offen – oder Zugang da (bestätigt und bezahlt bzw. kostenlos). */
function boardLink(m) {
  if (F.modules && F.modules.pinnwand === false) return false;
  return F.boardOpen !== false || !!(m && m.boardOk && (m.paid || m.amount === 0 || !payOn()));
}
function boardHint(m) {
  if ((F.modules && F.modules.pinnwand === false) || boardLink(m) || m.status === 'cancelled') return null;
  return el('p', { class: 'help', text: costs(m) ? 'Die Pinnwand ist nur für Teilnehmende. Den Zugang bekommst du mit der Zahlungsbestätigung.' : 'Die Pinnwand ist nur für Teilnehmende. Den Zugang bekommst du mit der Zusage.' });
}

/* ---------- Eigene Daten löschen ---------- */
/** Datenauskunft (Art. 15 DSGVO) anfordern. Wessen Daten und wohin, entscheidet allein der Server anhand des persönlichen Links. */
function reportCard(m) {
  const out = el('p', { class: 'help', role: 'status' });
  const go = el('button', { class: 'btn btn-soft', type: 'button', text: 'Meine Daten anfordern', onclick: async () => {
    if (!confirm('Datenauskunft an ' + m.email + ' schicken?')) return;
    go.disabled = true;
    try { out.textContent = (await api('anmeldung/meine/auskunft', {}, token())).message; } catch (e) { toast(e.message, 7000); go.disabled = false; }
  } });
  return el('details', { class: 'card more' }, el('summary', { text: 'Welche Daten sind über mich gespeichert?' }),
    el('p', { class: 'help', text: 'Du bekommst eine Mail mit allem, was zu dir gespeichert ist: Anmeldungen, Pinnwand und Konto. Sie geht nur an ' + m.email + '.' }),
    el('div', { class: 'actions' }, go), out);
}
function deleteCard(m) {
  const word = el('input', { type: 'text', maxlength: 10, placeholder: 'LÖSCHEN', autocomplete: 'off', 'aria-label': 'Zur Bestätigung LÖSCHEN eintippen' });
  word.style.maxWidth = '12em';
  const go = el('button', { class: 'btn btn-ghost danger-link', type: 'button', text: 'Anmeldung und Daten löschen', onclick: async () => {
    if (!/^(LÖSCHEN|DELETE)$/.test(word.value.trim().toUpperCase())) { word.focus(); return toast('Zur Bestätigung bitte LÖSCHEN eintippen.'); }
    if (!confirm('Anmeldung ' + m.ref + ' mit allen Angaben endgültig löschen?' + (m.status !== 'cancelled' ? ' Dein Platz wird frei.' : ''))) return;
    go.disabled = true;
    try {
      await api('anmeldung/meine/loeschen', { confirm: 'LÖSCHEN' }, token());
      store.set(''); mine = null;
      $('main').replaceChildren(el('div', { class: 'card vw-sec' }, el('h2', { text: 'Gelöscht' }),
        el('p', { text: 'Deine Anmeldung und alle Angaben dazu sind gelöscht. Der persönliche Link gilt nicht mehr.' }),
        boardLink() ? el('div', { class: 'actions' }, el('a', { class: 'btn btn-ghost', href: '/c/' + SLUG, text: 'Zur Pinnwand' })) : null));
      window.scrollTo(0, 0);
    } catch (e) { toast(e.message, 7000); } finally { go.disabled = false; }
  } });
  return el('details', { class: 'card more' }, el('summary', { text: 'Meine Daten löschen' }),
    el('div', { class: 'vw-sec', style: 'margin-top:10px' },
      el('p', { class: 'help', text: 'Löscht deine Anmeldung mit allen Personen und Angaben endgültig.' + (m.status !== 'cancelled' ? ' Sie ist damit auch storniert.' : '') +
        ' Was du auf der Pinnwand eingetragen hast, bleibt. Das löschst du dort oder über die Orga.' + (m.paid ? ' Da deine Zahlung schon verbucht ist, geht das nur über die Orga.' : '') }),
      el('div', { class: 'linkbox' }, word, go)));
}

/* ---------- Pinnwand-Zugang: angemeldete Personen kommen ohne Umweg auf die Pinnwand ---------- */
const boardOpen = new Set(), boardHere = new Set(), boardLogin = new Map(); // boardLogin: hat schon ein Konto → Hinweis, sich dort anzumelden
function handoff(r) {
  const k = 'cv.' + SLUG + '.handoff';
  try { const h = JSON.parse(localStorage.getItem(k) || '[]'); h.push({ token: r.token, person: r.person }); localStorage.setItem(k, JSON.stringify(h.slice(-10))); } catch { /* privat */ }
}
async function boardGo(p, body, btn) {
  btn.disabled = true;
  try {
    let r;
    try { r = await api('anmeldung/pinnwand', { personId: p.id, ...body }, token()); }
    catch (e) {
      if (!(e.data && e.data.claimName)) throw e;
      if (!confirm('„' + e.data.claimName + '“ steht schon auf der Pinnwand, eingetragen von jemand anderem, ohne Handy. Bist du das? Dann übernimmst du diese Einträge mit deiner neuen PIN.')) return;
      r = await api('anmeldung/pinnwand', { personId: p.id, ...body, claim: true }, token());
    }
    handoff(r); boardHere.add(p.id); boardOpen.delete(p.id);
    mine = await api('anmeldung/meine', undefined, token()); showMine();
    toast(r.person.name + (r.created ? ' steht jetzt auf der Pinnwand.' : ' ist auf diesem Gerät angemeldet.') + ' Weiter mit „Zur Pinnwand“.', 6000);
  } catch (e) {
    if (e.data && e.data.accountLogin) { boardLogin.set(p.id, e.message); showMine(); } else toast(e.message, 7000);
  }
  finally { btn.disabled = false; }
}
function boardCard(m) {
  const rows = m.persons.map(p => {
    const who = p.firstName + ' ' + p.lastName;
    if (boardLogin.has(p.id) && !boardHere.has(p.id)) return el('div', { class: 'board-row' }, el('div', null, el('b', { text: who }), el('small', { role: 'status', text: boardLogin.get(p.id) })),
      el('a', { class: 'btn btn-primary btn-sm', href: '/c/' + SLUG + '#anmelden', text: 'Zur Anmeldung auf der Pinnwand' }));
    if (p.board) {
      const b = el('button', { class: 'btn btn-soft btn-sm', type: 'button', text: boardHere.has(p.id) ? 'Auf diesem Gerät angemeldet ✓' : 'Auf diesem Gerät anmelden', onclick: () => boardGo(p, {}, b) });
      return el('div', { class: 'board-row' }, el('div', null, el('b', { text: who }), el('small', { text: 'Auf der Pinnwand als „' + p.board.name + '“' + (p.board.nickname ? ' (' + p.board.nickname + ')' : '') })), b);
    }
    if (!boardOpen.has(p.id)) return el('div', { class: 'board-row' }, el('div', null, el('b', { text: who }), el('small', { text: 'Noch nicht auf der Pinnwand' })),
      el('button', { class: 'btn btn-primary btn-sm', type: 'button', text: 'Auf die Pinnwand', onclick: () => { boardOpen.add(p.id); showMine(); } }));
    // Name auf der Pinnwand nach der Regel der Con: aus Vor- + Nachname („Anna Al.“), nur Nickname oder (früher) frei
    const mode = F.nameMode || 'voll';
    const name = el('input', { type: 'text', maxlength: 12, value: mode === 'nick' ? (p.nickname || '') : p.boardSuggest.name, autocomplete: 'off' });
    const nick = el('input', { type: 'text', maxlength: 8, value: p.boardSuggest.nickname, autocomplete: 'off' });
    const pin = el('input', { type: 'password', inputmode: 'numeric', maxlength: 4, autocomplete: 'new-password', placeholder: '4 Ziffern' });
    const go = el('button', { class: 'btn btn-primary', type: 'button', text: 'Auf die Pinnwand', onclick: () => {
      if (mode !== 'voll' && !name.value.trim()) { name.focus(); return toast(mode === 'nick' ? 'Bitte einen Nickname für die Pinnwand eingeben.' : 'Bitte einen Namen für die Pinnwand eingeben.'); }
      if (!/^\d{4}$/.test(pin.value)) { pin.focus(); return toast('Die PIN hat genau 4 Ziffern.'); }
      boardGo(p, mode === 'voll' ? { nickname: nick.value.trim(), pin: pin.value } : { name: name.value.trim(), nickname: mode === 'nick' ? '' : nick.value.trim(), pin: pin.value }, go);
    } });
    pin.addEventListener('keydown', e => { if (e.key === 'Enter') go.click(); });
    return el('div', { class: 'board-form' }, el('b', { text: who }),
      mode === 'voll' ? [el('p', { class: 'help', text: 'Auf der Pinnwand stehst du mit Vornamen und den ersten Buchstaben des Nachnamens aus deiner Anmeldung (z. B. „Anna Al.“).' }), field('Nickname', nick, 'Steht in Klammern dahinter.', 'optional')]
        : mode === 'nick' ? field('Nickname auf der Pinnwand', name, 'Höchstens 12 Zeichen. Auf dieser Pinnwand steht nur der Nickname.')
        : el('div', { class: 'cols' }, field('Name auf der Pinnwand', name, 'Höchstens 12 Zeichen, so sehen ihn alle.'), field('Nickname', nick, null, 'optional')),
      field('PIN', pin, 'Selbst gewählt, 4 Ziffern. Damit meldest du dich auf anderen Geräten an.'),
      el('p', { class: 'help', text: mode === 'voll' ? 'Schon auf der Pinnwand (mit demselben Vor- und Nachnamen)? Dann gib deine bisherige PIN ein und wir verknüpfen beides.' : 'Schon auf der Pinnwand? Dann gib genau diesen Namen und deine bisherige PIN ein und wir verknüpfen beides.' }),
      el('div', { class: 'actions' }, el('button', { class: 'btn btn-ghost', type: 'button', text: 'Abbrechen', onclick: () => { boardOpen.delete(p.id); showMine(); } }), go));
  });
  return el('div', { class: 'card vw-sec' },
    el('h2', { class: 'section-title', text: 'Pinnwand' }),
    el('p', { class: 'help', text: 'Auf der Pinnwand verabredet ihr euch zu Spielen. Von hier kommt jede Person mit einem Klick dorthin, ohne erneut zu tippen.' }),
    ...rows);
}

start().then(() => window.CV_READY?.());
