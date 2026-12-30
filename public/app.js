// Con-Verwaltung – Startseite und Einstellungen (Einrichtung, Admin-Anmeldung, Cons anlegen und auflisten)
const $ = id => document.getElementById(id);
import { backupBeforeUpdate, backupSection, incidentSection, reportSection } from './system.js';
import { usageSection } from './verbrauch.js';
import { tfaSetup } from './zwei-faktor.js';
import { loadChecks, showChecks } from './pruefung.js';
import { askTemplate, templateFor, templateMark, templateNote } from './vorlagen-hinweis.js';
import { landOf } from './laender.js';
import { draftNote, financeNote, landFacts, landRechtSection, landSelect } from './land-recht.js';
import { rechtsformCard } from './rechtsform-karte.js';
import { leaveGuard } from './ungespeichert.js';
import { vorlageFuer } from './rechtsform.js';
import { instanceSections } from './verwaltung-instanz.js';
import { protokollSection } from './verwaltung-protokoll.js';
import { statistikSection } from './statistik.js';
import { finanzamtSection } from './verwaltung-finanzamt.js';
import { guvSection } from './guv.js';
import { setupWizard, newConWizard, startWizard, wizBackLink } from './assistent.js';
import { ico } from './symbole.js';
import { saveAsTemplate } from './vorlagen-sichern.js';
import { schemePicker } from './farben.js';
import { conProblems, liveNumbers, markProblems, needField } from './pruefregeln.js';
import { deviceZone, zoneSelect } from './zeitzone.js';
const KEY_ADMIN = 'cv.adminToken', KEY_USER = 'cv.adminUser', KEY_SENDER = 'cv.feedbackSender', KEY_FBMAIL = 'cv.feedbackMail';
const store = {
  get: k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
  set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* privates Fenster */ } if (k === KEY_ADMIN) dispatchEvent(new Event('cv-admin')); }, // Demo-Leiste zeichnet sich neu
};
let status = null, cons = [], adminToken = store.get(KEY_ADMIN), archiveMonths = 0, demoAdmin = false; // demoAdmin: Besucher-Admin der Demo-Instanz (eingeschränkt)

/* ---------- Helfer ---------- */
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
/** Rückfrage beim Wechsel, wenn eine Karte noch nicht gespeichert ist (ungespeichert.js). */
const leave = leaveGuard({ root: () => $('main'), same: (a, b) => a.hash.split('/').slice(0, 3).join('/') === b.hash.split('/').slice(0, 3).join('/') });
const api = (path, body) => (body === undefined ? send(path) : leave.track(send(path, body)));
async function send(path, body, again) {
  const headers = { 'content-type': 'application/json' }, t = adminToken;
  if (t) headers.authorization = 'Bearer ' + t;
  let res;
  try { res = await fetch('/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw Object.assign(new Error('Keine Verbindung zum Server.'), { offline: true }); }
  const data = await window.CV.json(res);
  // Anmeldung beim Speichern abgelaufen: neu anmelden im Fenster darüber, Eingaben bleiben, dann einmal wiederholen (sitzung.js)
  if ((res.status === 401 || res.status === 403) && body !== undefined && !again && t && path !== 'admin/login' && await adminExpired(t)) {
    adminToken = store.get(KEY_ADMIN); syncAdminBtn(); return send(path, body, true);
  }
  if (!res.ok) { const e = new Error(data.error || 'Keine Verbindung zum Server.'); e.status = res.status; e.data = data; throw e; }
  return data;
}
async function adminExpired(t) {
  try { if ((await fetch('/api/admin/me', { headers: { authorization: 'Bearer ' + t } }).then(r => { if (r.status >= 500) throw 0; return r.json(); })).admin) return false; } catch { return false; } // Server überlastet: heißt nicht „abgelaufen“
  return (await import('/sitzung.js')).sessionExpired('admin');
}
window.addEventListener('cv-theme-change', e => toast(e.detail, 1800));
let toastAt = 0;
function toast(msg, ms = 3500) {
  toastAt = Date.now();
  const t = el('div', { class: 'toast', role: 'status', text: msg });
  // mehrere Meldungen stehen untereinander statt übereinander
  let box = document.querySelector('body > .toasts'); if (!box) { box = el('div', { class: 'toasts' }); document.body.append(box); } // i18n-ok: Selektor
  for (const x of box.children) if (x.textContent === t.textContent) x.remove();
  box.append(t); setTimeout(() => t.remove(), ms);
}
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const EN = window.CV?.lang === 'en';
const dayTxt = d => { const x = new Date(d + 'T12:00:00Z');
  return EN ? x.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : WD[x.getUTCDay()] + ' ' + d.slice(8, 10) + '.' + d.slice(5, 7) + '.'; };
const rangeTxt = c => dayTxt(c.firstDay) + (c.lastDay !== c.firstDay ? (EN ? ' – ' : '–') + dayTxt(c.lastDay) : '') + (EN ? ' ' : '') + c.lastDay.slice(0, 4);
const today = c => new Date().toLocaleDateString('sv-SE', { timeZone: (c && c.timeZone) || undefined }); // JJJJ-MM-TT am Con-Ort
const slugify = s => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/* ---------- Felder für eine Con (Einrichtung und „Neue Con“) ---------- */
/** Meldung einer Eingaberegel in der Sprache der Seite (public/pruefregeln.js). */
const say = p => { const C = window.CV; return !C?.T ? p.text : p.args && p.args.length ? C.tf(p.text, ...p.args) : C.T(p.text); };
liveNumbers(document, say);
function conFields(prefix, tz) {
  const f = (id, label, input, help) => el('div', { class: 'f' }, el('label', { for: prefix + id }, ...label), input, help ? el('p', { class: 'help', text: help }) : null);
  const name = el('input', { type: 'text', id: prefix + 'name', maxlength: 60, placeholder: 'z. B. Spiele-Con 2027', autocomplete: 'off', required: true });
  const slug = el('input', { type: 'text', id: prefix + 'slug', maxlength: 40, placeholder: 'z. B. spiele-2027', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', required: true });
  let slugTouched = false, timesTouched = false;
  slug.addEventListener('input', () => { slugTouched = true; });
  name.addEventListener('input', () => { if (!slugTouched) slug.value = slugify(name.value); });
  const sub = el('input', { type: 'text', id: prefix + 'sub', maxlength: 200, placeholder: 'z. B. Vier Tage, viele Spiele.', autocomplete: 'off' });
  const place = el('textarea', { id: prefix + 'place', class: 'few', rows: 3, maxlength: 120, placeholder: 'Jugendherberge Musterstadt\nBurgweg 1\n12345 Musterstadt', autocomplete: 'off' });
  const from = el('input', { type: 'date', id: prefix + 'from', required: true });
  const to = el('input', { type: 'date', id: prefix + 'to', required: true });
  const start = el('input', { type: 'time', id: prefix + 'start', value: '14:00', required: true });
  const end = el('input', { type: 'time', id: prefix + 'end', value: '12:00', required: true });
  for (const i of [start, end]) i.addEventListener('input', () => { timesTouched = true; });
  from.addEventListener('change', () => { if (!to.value || to.value < from.value) to.value = from.value; });
  const zone = zoneSelect(tz || deviceZone(), null, { id: prefix + 'zone', class: 'wiz-select' });
  const nodes = [
    f('name', ['Name der Con'], name),
    f('slug', ['Kürzel für die Adresse'], slug, 'Erscheint in der Adresse, z. B. …/c/spiele-2027. Kleinbuchstaben, Ziffern, Bindestriche.'),
    f('sub', ['Untertitel ', el('span', { class: 'opt', text: '(optional)' })], sub),
    f('place', ['Ort ', el('span', { class: 'opt', text: '(optional)' })], place, 'Wird in Texten und E-Mails für {Con-Ort} eingesetzt. Mit Enter beginnt eine neue Zeile.'),
    el('div', { class: 'grid2' }, f('from', ['Erster Tag'], from), f('start', ['Beginn'], start)),
    el('div', { class: 'grid2' }, f('to', ['Letzter Tag'], to), f('end', ['Ende'], end)),
    f('zone', ['Zeitzone'], zone, 'Alle Uhrzeiten dieser Con gelten in dieser Zeitzone, auch auf Handys, die woanders eingestellt sind.'),
  ];
  const values = () => ({ name: name.value, slug: slug.value, subtitle: sub.value, place: place.value, firstDay: from.value, lastDay: to.value, startTime: start.value, endTime: end.value, timeZone: zone.value });
  // Zeitraum und Ort gleich beim Eingeben prüfen; die Meldung steht unter dem Feld
  const rules = { name, slug, firstDay: from, lastDay: to, startTime: start, endTime: end, place };
  for (const [k, i] of Object.entries(rules)) {
    i.dataset.rule = k;
    i.addEventListener('change', () => { const list = conProblems(values()).filter(p => !p.missing); for (const n of nodes) markProblems(n, list, say); });
  }
  /** Vor dem Weiterklicken: alles prüfen, auch Fehlendes. Meldungen stehen an den Feldern, das erste kommt in den Blick. */
  const check = () => {
    const list = conProblems(values()); for (const n of nodes) markProblems(n, list, say);
    const first = Object.entries(rules).find(([k]) => list.some(p => p.key === k));
    if (first) { first[1].focus({ preventScroll: true }); first[1].scrollIntoView({ block: 'center' }); }
    return !list.length;
  };
  /** Kürzel vom Server abgelehnt (vergeben, reserviert): Meldung an das Feld. */
  const slugError = msg => needField(slug, msg);
  /** Beginn und Ende der Vorlage übernehmen – nur, solange niemand die Uhrzeiten selbst geändert hat. */
  const times = src => { if (timesTouched) return; start.value = (src && src.startTime) || '14:00'; end.value = (src && src.endTime) || '12:00'; };
  return { nodes, values, check, place, slugError, times, focus: () => name.focus() };
}

/* ---------- Einrichtung (einmalig) ---------- */
function renderSetup(main) {
  if (!status.setupPossible) {
    main.replaceChildren(el('div', { class: 'card narrow' },
      el('h2', { style: 'margin-top:0', text: 'Einrichtung noch gesperrt' }),
      el('p', { class: 'help', text: 'Für die Einrichtung fehlt der Einrichtungscode. Bitte im Cloudflare-Dashboard beim Worker „con-verwaltung“ unter Einstellungen › Variablen und Secrets ein Secret „SETUP_CODE“ mit mindestens 12 Zeichen anlegen und diese Seite neu laden.' })));
    return;
  }
  let step = 1;
  const err = el('div', { class: 'err', role: 'alert' });
  const bar = el('div', { class: 'steps', 'aria-hidden': 'true' }, el('span'), el('span'));
  const code = el('input', { type: 'password', id: 's-code', autocomplete: 'off', required: true });
  const inst = el('input', { type: 'text', id: 's-inst', maxlength: 60, placeholder: 'z. B. Spieletreffen Musterstadt', autocomplete: 'off', required: true });
  const user = el('input', { type: 'text', id: 's-user', maxlength: 32, autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', placeholder: 'z. B. flo', required: true });
  const pw = el('input', { type: 'password', id: 's-pw', autocomplete: 'new-password', required: true });
  const pw2 = el('input', { type: 'password', id: 's-pw2', autocomplete: 'new-password', required: true });
  const s1 = el('div', { class: 'f' },
    el('div', { class: 'f' }, el('label', { for: 's-code', text: 'Einrichtungscode' }), code, el('p', { class: 'help', text: 'Den Code hast du beim Veröffentlichen festgelegt (Secret „SETUP_CODE“).' })),
    el('div', { class: 'f' }, el('label', { for: 's-inst', text: 'Name eurer Seite' }), inst, el('p', { class: 'help', text: 'Steht oben auf der Startseite, über allen Cons.' })));
  const s2 = el('div', { class: 'f' },
    el('div', { class: 'f' }, el('label', { for: 's-user', text: 'Dein Benutzername' }), user, el('p', { class: 'help', text: 'Du bist der Haupt-Admin: Du kannst später weitere Admins einladen. 3–32 Zeichen, ohne Leerzeichen.' })),
    el('div', { class: 'f' }, el('label', { for: 's-pw', text: 'Admin-Passwort' }), pw, el('p', { class: 'help', text: 'Mindestens 10 Zeichen. Damit legst du später Cons an. Gut aufbewahren. Vergessen? Dann setzt du es mit dem Einrichtungscode neu. Den also auch aufheben.' })),
    el('div', { class: 'f' }, el('label', { for: 's-pw2', text: 'Passwort wiederholen' }), pw2));
  const back = el('button', { class: 'btn btn-ghost', type: 'button', text: 'Zurück' });
  const next = el('button', { class: 'btn btn-primary', type: 'submit', text: 'Weiter' });
  const h = el('h2', { style: 'margin:0' });
  const show = () => {
    [s1, s2].forEach((s, i) => { s.hidden = i + 1 !== step; });
    [...bar.children].forEach((s, i) => s.classList.toggle('on', i < step));
    h.textContent = ['Einrichten · 1 von 2: Zugang', 'Einrichten · 2 von 2: Admin-Zugang'][step - 1];
    back.hidden = step === 1; next.textContent = step === 2 ? 'Einrichten' : 'Weiter'; err.textContent = '';
    ({ 1: () => code.focus(), 2: () => user.focus() })[step]();
  };
  back.addEventListener('click', () => { step--; show(); });
  const form = el('form', { class: 'card narrow', novalidate: true }, bar, h, err, s1, s2,
    el('p', { class: 'help', text: 'Danach führt dich ein kurzer Assistent durch die Grundeinstellungen und die erste Con. Jeden Schritt kannst du überspringen.' }),
    el('div', { class: 'row' }, back, next));
  form.addEventListener('submit', async ev => {
    ev.preventDefault(); err.textContent = '';
    if (step === 1) {
      if (!code.value.trim()) return (err.textContent = 'Bitte den Einrichtungscode eingeben.'); if (!inst.value.trim()) return (err.textContent = 'Bitte einen Namen eingeben.');
      // Code gleich prüfen, damit niemand drei Schritte umsonst ausfüllt
      next.disabled = true;
      try { await api('setup', { setupCode: code.value.trim(), checkOnly: true }); }
      catch (e) { err.textContent = e.message; code.focus(); return; }
      finally { next.disabled = false; }
      step = 2; return show(); }
    if (!/^[a-zA-Z0-9äöüÄÖÜß._-]{3,32}$/.test(user.value.trim())) return (err.textContent = 'Der Benutzername braucht 3 bis 32 Zeichen: Buchstaben, Ziffern, Punkt, Bindestrich oder Unterstrich, ohne Leerzeichen.');
    if (pw.value.length < 10) return (err.textContent = 'Das Passwort braucht mindestens 10 Zeichen.');
    if (pw.value !== pw2.value) return (err.textContent = 'Die beiden Passwörter sind verschieden.');
    next.disabled = true;
    try {
      // die erste Con legt der Assistent danach an (oder später „+ Neue Con“)
      const r = await api('setup', { setupCode: code.value.trim(), instanceName: inst.value, username: user.value.trim(), password: pw.value });
      adminToken = r.token; store.set(KEY_ADMIN, adminToken); store.set(KEY_USER, r.username || '');
      toast('Eingerichtet. Willkommen!');
      startWizard(); history.replaceState(null, '', '#/einrichtung'); await load();
    } catch (e) {
      err.textContent = e.message;
      if (/Einrichtungscode/.test(e.message)) { step = 1; show(); err.textContent = e.message; }
      else if (/Benutzername/.test(e.message)) { step = 2; show(); err.textContent = e.message; }
    } finally { next.disabled = false; }
  });
  main.replaceChildren(form); show();
}

/* ---------- Startseite: Cons ---------- */

/** „Mo 21.12., 15 Uhr bis Do 24.12., 14 Uhr“ (Jahr nur, wenn es nicht das laufende ist) */
function spanTxt(c) {
  const year = c.firstDay.slice(0, 4) === today().slice(0, 4) && c.lastDay.slice(0, 4) === today().slice(0, 4) ? '' : c.lastDay.slice(0, 4);
  const t = x => EN ? x : x.replace(/^0/, '').replace(/:00$/, '') + ' Uhr';
  return EN ? dayTxt(c.firstDay) + ', ' + t(c.startTime) + ' to ' + dayTxt(c.lastDay) + (year ? ' ' + year : '') + ', ' + t(c.endTime) // i18n-ok
    : dayTxt(c.firstDay) + ', ' + t(c.startTime) + ' bis ' + dayTxt(c.lastDay) + year + ', ' + t(c.endTime);
}
function conCard(c) {
  const over = c.lastDay < today(c), st = c.status === 'draft' ? ['draft', 'Entwurf'] : c.status === 'archived' ? ['', 'Archiviert'] : over ? ['', 'Vorbei'] : ['active', c.firstDay <= today(c) ? 'Läuft' : 'Kommt'];
  const board = c.board !== false, base = '/c/' + c.slug, main = base + (board ? '' : '/anmeldung'), open = c.signup === 'open' && !over;
  const when = el('span', { class: 'when' }, spanTxt(c)); if (window.CV?.clock && EN) when.textContent = window.CV.clock(when.textContent);
  const link = (href, text, cls) => el('a', { class: 'btn btn-sm ' + cls, href, 'aria-label': null }, text);
  const acts = [
    adminToken ? link(base + '/verwaltung', 'Verwaltung', 'btn-primary') : null,
    board ? link(base, 'Zur Pinnwand', adminToken ? 'btn-soft' : 'btn-primary') : null,
    open || !board ? link(base + '/anmeldung', open ? 'Anmelden' : 'Zur Anmeldung', board || adminToken ? 'btn-soft' : 'btn-primary') : null,
  ];
  return el('article', { class: 'card con' },
    el('span', { class: 'badge ' + st[0], text: st[1] }), el('h2', null, el('a', { href: main, text: c.name })),
    c.subtitle ? el('p', { class: 'help', text: c.subtitle }) : null,
    when,
    adminToken && c.archiveAtMs && over ? el('span', { class: 'help', text: 'Wird am ' + new Date(c.archiveAtMs).toLocaleDateString((window.CV?.locale || 'de-DE'), { weekday: 'short', day: 'numeric', month: 'numeric' }) + ' archiviert. Danach sieht sie nur noch der Admin.' }) : null,
    adminToken && c.deleteAtMs ? el('span', { class: 'help', text: 'Wird am ' + new Date(c.deleteAtMs).toLocaleDateString((window.CV?.locale || 'de-DE'), { day: 'numeric', month: 'numeric', year: 'numeric' }) + ' endgültig gelöscht.' }) : null,
    el('div', { class: 'row con-acts' }, acts, adminToken ? adminActions(c) : null));
}
/** Admin: archivierte Cons nach 3 Monaten automatisch löschen – ein- und ausschaltbar. */
const ARCHIVE_MONTHS = 3;
function archiveDeleteCard() {
  const on = archiveMonths > 0;
  const set = async months => {
    if (months && !confirm('Archivierte Cons ' + ARCHIVE_MONTHS + ' Monate nach dem Archivieren automatisch löschen?\n\nGelöscht wird jeweils die ganze Con: Anmeldungen, Tische, Pinnwand. Wer Einladungen zu künftigen Cons zugestimmt hat, bleibt mit Name und E-Mail in der Einladungsliste. Teilnehmer-Konten und Finanzunterlagen einschließlich Ausgaben und Belegen bleiben. Das lässt sich nicht rückgängig machen.')) return;
    try { await api('admin/archiv-loeschen', { months }); toast(months ? 'Eingeschaltet.' : 'Ausgeschaltet. Archivierte Cons bleiben.'); await load(); } catch (e) { toast(e.message); }
  };
  return el('div', { class: 'note', style: 'display:grid;gap:8px;margin:14px 0' },
    el('div', null, el('b', { text: 'Archivierte Cons automatisch löschen: ' + (on ? 'an (nach ' + archiveMonths + ' Monaten)' : 'aus') })),
    el('p', { class: 'help', style: 'margin:0', text: on
      ? 'Jede archivierte Con wird ' + archiveMonths + ' Monate nach dem Archivieren gelöscht (Anmeldungen, Tische, Pinnwand). Wer Einladungen zugestimmt hat, bleibt in der Einladungsliste. Finanzunterlagen einschließlich Ausgaben und Belegen bleiben. Der Termin steht bei der Con. „Wieder aktiv“ hält sie an.'
      : 'Archivierte Cons bleiben, bis du sie selbst löschst. Eingeschaltet wird jede Con ' + ARCHIVE_MONTHS + ' Monate nach dem Archivieren gelöscht. Finanzunterlagen einschließlich Ausgaben und Belegen bleiben.' }),
    el('div', null, el('button', { class: 'btn btn-sm ' + (on ? 'btn-ghost' : 'btn-soft'), type: 'button', text: on ? 'Ausschalten' : 'Einschalten (nach ' + ARCHIVE_MONTHS + ' Monaten)', onclick: () => set(on ? 0 : ARCHIVE_MONTHS) })));
}
const NO_INVOICE = 'Teilnehmende können ihre Rechnung danach nicht mehr über „Meine Anmeldung“ herunterladen. Schick sie ihnen vorher per Mail oder bitte sie, die Rechnung zu sichern.';
/* Admin: seltene Schritte je Con (Status, Löschen) im Menü „⋯“, Entwürfe zusätzlich mit „Veröffentlichen“ */
function adminActions(c) {
  const b = (text, fn, cls) => el('button', { class: 'btn btn-sm ' + (cls || 'btn-ghost'), type: 'button', text, onclick: ev => { ev.preventDefault(); ev.stopPropagation(); fn(); } });
  const setStatus = async (status, msg) => { try { await api('cons/status', { slug: c.slug, status }); toast(msg); await load(); } catch (e) { toast(e.message); } };
  if (demoAdmin) return null; // Demo: Status ändern und Löschen gehen nur für den echten Admin
  // Seltene Schritte (Status, Löschen) hinter „⋯“: ein Menü, per Tastatur bedienbar, Escape schließt
  const menu = el('div', { class: 'con-menu', role: 'menu', hidden: true, onkeydown: e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); more.focus(); } } });
  const close = () => { menu.hidden = true; more.setAttribute('aria-expanded', 'false'); };
  const more = el('button', { class: 'btn btn-ghost btn-sm', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': 'Weitere Aktionen für ' + c.name, text: '⋯',
    onclick: ev => { ev.preventDefault(); ev.stopPropagation(); const open = menu.hidden; menu.hidden = !open; more.setAttribute('aria-expanded', String(open)); if (open) menu.querySelector('button')?.focus(); } });
  const out = [more, menu];
  const item = (text, fn, cls) => { const x = b(text, () => { close(); fn(); }, cls); x.setAttribute('role', 'menuitem'); menu.append(x); };
  // Vorabprüfung: kritische Punkte muss man bewusst bestätigen (pruefung.js)
  const publish = async () => {
    try { if (!await showChecks(await loadChecks(c.slug, adminToken), { action: 'Veröffentlichen', title: 'Vor dem Veröffentlichen' })) return; }
    catch (e) { if (!confirm(e.message + '\n\nTrotzdem veröffentlichen?')) return; }
    setStatus('active', 'Für alle sichtbar.');
  };
  if (c.status === 'draft') out.unshift(b('Veröffentlichen', publish, 'btn-soft'));
  if (c.status === 'active') { item('Als Entwurf', () => { if (c.invoices && !confirm('„' + c.name + '“ zum Entwurf machen? ' + NO_INVOICE)) return; setStatus('draft', 'Nur noch für Admin und Orga sichtbar.'); }); item('Archivieren', () => {
    const now = today(c), running = c.firstDay <= now && now <= c.lastDay;
    const early = now > c.lastDay ? '' : running ? '„' + c.name + '“ läuft gerade. Trotzdem archivieren? Teilnehmende und Orga kommen dann nicht mehr auf Pinnwand und Anmeldung.'
      : '„' + c.name + '“ hat noch nicht stattgefunden. Trotzdem archivieren? Pinnwand und Anmeldung sind dann nur noch für Admins sichtbar.';
    if ((early || c.invoices) && !confirm([early || '„' + c.name + '“ archivieren?', c.invoices ? NO_INVOICE : ''].filter(Boolean).join('\n\n'))) return;
    setStatus('archived', 'Archiviert, nur noch für Admins sichtbar.');
  }); }
  if (c.status === 'archived') item('Wieder aktiv', () => { if (c.lastDay < today(c) && !confirm('„' + c.name + '“ wieder für alle sichtbar machen? Sie wird dann nicht mehr automatisch archiviert. Das machst du später selbst.')) return; setStatus('active', 'Wieder aktiv und für alle sichtbar.'); });
  item('Als Vorlage sichern', async () => {
    try { await saveAsTemplate({ conName: c.name, load: () => api('admin/vorlagen'), save: name => api('c/' + c.slug + '/orga/vorlage', { name }), toast }); }
    catch (e) { toast(e.message); }
  });
  item('Löschen …', async () => {
    const typed = prompt('„' + c.name + '“ endgültig löschen, mit allen Anmeldungen, Tischen, Personen, Nachrichten, Spielen und Flohmarkt-Angeboten? Wer Einladungen zugestimmt hat, bleibt in der Einladungsliste. Das lässt sich nicht rückgängig machen.\n\nZur Bestätigung das Kürzel eintippen: ' + c.slug);
    if (typed == null) return;
    try { await api('cons/delete', { slug: c.slug, confirm: typed }); toast('„' + c.name + '“ gelöscht.'); await load(); } catch (e) { toast(e.message); }
  }, 'btn-ghost danger-link');
  return out;
}
function renderHome(main) {
  const admin = !!adminToken;
  const drafts = cons.filter(c => c.status === 'draft');
  const live = cons.filter(c => c.status === 'active' && c.lastDay >= today(c)).sort((a, b) => a.firstDay.localeCompare(b.firstDay));
  // Vergangen: vorbei, aber noch nicht archiviert (eine Woche lang für alle sichtbar); archiviert: nur für Admins
  const byNewest = (a, b) => b.firstDay.localeCompare(a.firstDay);
  const past = cons.filter(c => c.status === 'active' && !live.includes(c)).sort(byNewest);
  const archived = cons.filter(c => c.status === 'archived').sort(byNewest);
  // Nur Bereiche mit Cons (bzw. mit Knopf) – leere Bereiche bleiben weg.
  const sec = (title, list, extra) => list.length || extra ? [el('div', { class: 'section-h' }, el('h2', { text: title }), extra || null),
    list.length ? el('div', { class: 'cons' }, list.map(conCard)) : null] : [];
  const quiet = admin && WIZARD().quiet(); // „Einrichtung fortsetzen“ sagt schon, was fehlt – E-Mail- und Update-Hinweis schweigen dann
  const nodes = [
    admin ? updateCard(quiet) : null, // Update-Hinweis ganz oben, direkt unter der Kopfzeile
    quiet ? WIZARD().resumeCard() : null,
    ...sec('Laufende und kommende Cons', live, admin ? el('div', { class: 'row', style: 'gap:6px' },
      el('a', { class: 'btn btn-ghost btn-sm narrow-only con-set-btn', href: '#/einstellungen' }, ico('zahnrad'), ' ', el('span', { text: 'Einstellungen' })), // am Handy: statt oben in der Kopfzeile
      el('a', { class: 'btn btn-primary btn-sm', href: '#/neu', text: '+ Neue Con' })) : null),
    ...(live.length ? [] : [el('div', { class: 'card empty' }, el('div', { class: 'big', text: '🎲' }), el('p', { text: 'Gerade ist keine Con geplant.' }))]),
    ...(admin ? sec('Entwürfe (nur für Admins sichtbar)', drafts) : []),
    ...sec('Vergangene Cons', past),
    ...(admin ? sec('Archivierte Cons (nur für Admins sichtbar)', archived) : []),
    admin && !quiet ? mailHint() : null,
  ].filter(Boolean);
  main.replaceChildren(...nodes);
}

/* ---------- Update-Hinweis (Admin): neue Version im Original-Projekt? ---------- */
const UPSTREAM = 'floppi77/con-verwaltung';
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
/** Startseite: Hinweis, der nur bei Bedarf erscheint. Mit full (Einstellungen › System › Updates): immer sichtbar, alles nachträglich änderbar. */
function updateCard(quiet, full) {
  const box = el('div', { class: full ? 'card' : 'note', style: (full ? '' : 'margin-top:14px;') + 'display:grid;gap:12px', hidden: full ? null : true });
  if (full) box.append(help('Lädt …'));
  const hide = v => { box.hidden = !full && v; };
  if (demoAdmin) return box; // Demo-Besucher: Updates sind Sache des echten Admins
  const a = (href, text, cls) => el('a', { href, target: '_blank', rel: 'noopener', text, class: cls || null });
  const WF = '.github/workflows/update-holen.yml';
  Promise.all([
    fetch('https://raw.githubusercontent.com/' + UPSTREAM + '/main/package.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(e => { if (!full) throw e; return null; }),
    api('admin/github').catch(e => { if (full) throw e; return { repo: '' }; }),
  ]).then(([p, gh]) => {
    if (!status) return;
    const muted = !!(p && p.version) && gh.dismissed === p.version;
    // Hinweis für genau diese Version ausgeblendet: erst bei der nächsten wieder zeigen
    const isNew = !!(p && p.version && newer(p.version, status.version)) && (full || !muted);
    if (p && p.version) window.cvLeiste?.update(newer(p.version, status.version) && !muted ? p.version : ''); // Streifen oben auf den anderen Seiten
    let own = gh.repo === '-', repo = own ? '' : (gh.repo || ''), last = repo; // own: „Brauche ich nicht“ (z. B. selbst vom PC veröffentlicht)
    if (own && !isNew && !full) return;
    if (!isNew && !full && !status.owner) return; // „Updates vorbereiten“ ist Sache des Haupt-Admins
    if (quiet && !repo && !isNew) return; // fragt der Einrichtungsassistent
    // Ohne neue Version nur zeigen, solange die Update-Funktion noch nicht eingerichtet ist (Projekt unbekannt oder Workflow fehlt)
    hide(!isNew && !!repo);
    const news = () => a('https://github.com/' + UPSTREAM + '/blob/main/CHANGELOG' + (window.CV?.lang === 'en' ? '.en' : '') + '.md', 'Was neu ist');
    const head = full
      ? el('div', { style: 'display:grid;gap:8px' }, el('h2', { style: 'margin:0;font-size:18px', text: isNew ? 'Neue Version ' + p.version + ' verfügbar' : p ? '✓ Du hast die neueste Version' : 'Neueste Version unbekannt' }),
          el('div', null, 'Installiert: ' + status.version + ' · ', news()),
          p ? null : help('GitHub war gerade nicht erreichbar. Versuch es später noch einmal.'),
          isNew && muted ? el('div', { class: 'row', style: 'justify-content:flex-start;align-items:center;gap:8px;flex-wrap:wrap' }, el('span', { class: 'help', text: 'Der Hinweis dazu ist ausgeblendet.' }),
            el('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Wieder anzeigen', onclick: async e => { const row = e.target.parentNode; try { await api('admin/update-ausblenden', { version: '' }); window.cvLeiste?.update(p.version); row.remove(); toast('Der Hinweis steht wieder oben auf jeder Seite.'); } catch (err) { toast(err.message); } } })) : null)
      : isNew
      ? el('div', null, el('b', { text: 'Neue Version ' + p.version + ' verfügbar' }), ' (installiert: ' + status.version + '). ', news(), '. ',
          el('button', { class: 'btn btn-ghost btn-sm', type: 'button', style: 'min-height:0;padding:2px 8px', text: 'Nicht mehr anzeigen', title: 'Bis zur nächsten neuen Version ausblenden (für alle Admins)',
            onclick: async () => { try { await api('admin/update-ausblenden', { version: p.version }); window.cvLeiste?.update(''); box.hidden = true; toast('Ausgeblendet. Der Hinweis kommt bei der nächsten neuen Version wieder.'); } catch (e) { toast(e.message); } } }))
      : el('div', null, el('b', { text: 'Updates vorbereiten (einmalig)' }), '. Danach holst du neue Versionen mit einem Klick. Das dauert eine Minute.');
    const body = el('div', { style: 'display:grid;gap:10px' });
    const change = () => el('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'ändern', style: 'min-height:0;padding:2px 8px', onclick: () => { repo = ''; box.hidden = false; draw(); } });
    const draw = () => {
      if (own) {
        body.replaceChildren(el('div', null, el('b', { text: 'Du veröffentlichst neue Versionen selbst' }), isNew ? ' (z. B. vom PC aus).' : ' (z. B. vom PC aus). Solange es keine neue Version gibt, zeigt die Startseite dazu nichts an.'),
          el('div', null, el('button', { class: 'btn btn-soft btn-sm', type: 'button', text: '„Update holen“ über GitHub nutzen', onclick: () => { own = false; draw(); body.querySelector('input').focus(); } })));
        return;
      }
      if (!repo) {
        // GitHub-Projekt einmal eintragen – danach führen die Knöpfe direkt an die richtige Stelle
        const inp = el('input', { type: 'text', placeholder: 'https://github.com/dein-name/con-verwaltung', 'aria-label': 'Adresse deines GitHub-Projekts', autocapitalize: 'none', spellcheck: 'false', style: 'flex:1 1 260px;min-width:0', value: last ? 'https://github.com/' + last : '' });
        const err = el('div', { class: 'err', role: 'alert' });
        const save = el('button', { class: 'btn btn-primary btn-sm', type: 'button', text: 'Speichern', onclick: async () => {
          err.textContent = ''; save.disabled = true;
          try { repo = last = (await api('admin/github', { repo: inp.value })).repo; hide(!isNew); draw(); } catch (e) { err.textContent = e.message; } finally { save.disabled = false; }
        } });
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') save.click(); });
        const skip = isNew && !full ? null : el('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: full ? 'Ich veröffentliche selbst' : 'Brauche ich nicht', title: 'Z. B. wenn du selbst vom PC aus veröffentlichst',
          onclick: async () => { try { await api('admin/github', { repo: '-' }); own = true; last = ''; if (full) draw(); else { box.hidden = true; toast('Ausgeblendet. Ändern kannst du das unter Einstellungen › System › Updates.', 6000); } } catch (e) { err.textContent = e.message; } } });
        body.replaceChildren(
          el('div', null, el('b', { text: full ? 'Wo liegt dein Projekt auf GitHub?' : 'Einmalig: Wo liegt dein Projekt auf GitHub?' }), ' Die Adresse steht in GitHub oben, z. B. github.com/anna/con-verwaltung (die Kopie, die der Deploy-Knopf angelegt hat). Danach bringen dich die Knöpfe hier direkt an die richtige Stelle.'),
          el('div', { class: 'row', style: 'justify-content:flex-start;gap:8px;flex-wrap:wrap' }, inp, save, skip), err);
        return;
      }
      const base = 'https://github.com/' + repo;
      const setup = el('div', { style: 'display:grid;gap:6px' });
      if (!isNew) { // nur noch prüfen, ob die Update-Funktion da ist
        body.replaceChildren(el('div', null, 'Dein GitHub-Projekt: ', a(base, repo), ' · ', change()),
          full ? help('Gibt es eine neue Version, steht hier und auf der Startseite der Knopf „Update holen (GitHub)“.') : '', setup);
      } else body.replaceChildren(
        el('div', null, 'Dein GitHub-Projekt: ', a(base, repo), ' · ', change()),
        el('div', { class: 'row', style: 'justify-content:flex-start;gap:8px;flex-wrap:wrap' },
          a(base + '/actions/workflows/update-holen.yml', 'Update holen (GitHub)', 'btn btn-primary btn-sm')),
        el('div', { class: 'help', style: 'margin:0' }, 'Dort rechts ', el('b', { text: '„Run workflow“' }), ' und den grünen Knopf ', el('b', { text: '„Run workflow“' }),
          ' klicken. Cloudflare veröffentlicht danach in ein paar Minuten von selbst. Deine Daten und Einstellungen bleiben. Am besten nicht während einer Con. GitHub fragt vorher nach deiner Anmeldung, falls nötig.'),
        setup);
      // Fehlt der Workflow (Kopien vom Deploy-Knopf haben ihn anfangs nicht)? Bei öffentlichen Projekten prüfbar.
      fetch('https://api.github.com/repos/' + repo + '/contents/' + WF, { headers: { accept: 'application/vnd.github+json' } }).then(r => {
        if (r.ok) { hide(!isNew); if (full) setup.replaceChildren(help('✓ Die Update-Funktion ist in deinem Projekt eingerichtet.')); return; } // vorhanden – ohne neue Version nichts zu tun
        return fetch('https://raw.githubusercontent.com/' + UPSTREAM + '/main/' + WF, { cache: 'no-store' }).then(x => x.ok ? x.text() : '').then(yml => {
          if (!yml) return;
          box.hidden = false;
          const newFile = base + '/new/main?filename=' + encodeURIComponent(WF) + '&value=' + encodeURIComponent(yml);
          setup.replaceChildren(
            el('div', null, el('b', { text: 'Kein „Update holen“ in deinem Projekt? ' }), r.status === 404 ? 'GitHub findet die Update-Funktion bei dir nicht (oder dein Projekt ist privat). ' : '',
              'Kopien über den Deploy-Knopf bekommen sie anfangs nicht mit. Richte sie einmal ein. GitHub öffnet eine neue Datei mit fertigem Inhalt:'),
            el('div', { class: 'row', style: 'justify-content:flex-start;gap:8px;flex-wrap:wrap' }, a(newFile, 'Update-Funktion einrichten (GitHub)', 'btn btn-soft btn-sm'),
              el('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Inhalt kopieren', onclick: async () => {
                if (await window.CV.copy(yml)) { toast('Kopiert. Füge es auf GitHub ins leere Textfeld ein.'); } else { toast('Kopieren ging nicht. Bitte nutze die Anleitung.'); }
              } })),
            el('div', { class: 'help', style: 'margin:0' }, 'Dort oben rechts ', el('b', { text: '„Commit changes …“' }), ' und im Fenster noch einmal ', el('b', { text: '„Commit changes“' }),
              '. Ist das Textfeld leer, vorher „Inhalt kopieren“ und dort einfügen. Danach den Knopf „Update holen“ oben benutzen. Steht bei Actions ein Hinweis, dass Workflows aus sind: „I understand my workflows, go ahead and enable them“.'));
        });
      }).catch(() => {});
    };
    draw();
    const step2 = isNew ? el('b', { text: '2. Neue Version holen' }) : null;
    box.replaceChildren(...[head, isNew ? backupBeforeUpdate(el, rootApi) : null, step2, body].filter(Boolean), el('div', { class: 'help', style: 'margin:0' }, a('https://github.com/' + UPSTREAM + '/blob/main/docs/Update.md', 'Ausführliche Anleitung')));
  }).catch(e => { if (full) box.replaceChildren(el('div', { class: 'err', role: 'alert', text: e.message })); });
  return box;
}
function mailCard() {
  const st = el('div', { class: 'help', text: 'Lädt …' });
  const go = el('a', { class: 'btn btn-primary btn-sm', href: '#/e-mail-versand', text: 'E-Mail-Versand einrichten' });
  const box = el('div', { class: 'card', style: 'display:grid;gap:10px' },
    el('p', { class: 'help', text: 'Für Anmeldebestätigungen, Zusagen, Rundmails, Einladungen und „PIN vergessen“, über ein eigenes Postfach (z. B. GMX, WEB.DE), einen Versanddienst (Brevo, Mailjet, Mailgun) oder ein Google-Konto.' }),
    st, el('div', { class: 'row', style: 'justify-content:flex-start' }, go));
  api('admin/mail').then(r => {
    if (r.configured) {
      st.replaceChildren(el('span', { style: 'display:inline-flex;align-items:center;gap:8px;background:var(--brand-soft);color:var(--brand-ink);font-weight:700;border-radius:999px;padding:6px 14px' }, el('span', { 'aria-hidden': 'true', style: 'font-size:18px', text: '✓' }), 'Eingerichtet: ' + mailName(r) + ' · höchstens ' + r.perDay + ' am Tag'));
      go.textContent = 'E-Mail-Versand ändern'; go.className = 'btn btn-ghost btn-sm';
    } else st.textContent = 'Noch nicht eingerichtet.';
  }).catch(e => { st.textContent = e.message; });
  return box;
}

/** Startseite: nur ein Hinweis, solange der E-Mail-Versand fehlt (eingerichtet wird er in den Einstellungen). */
function mailHint() {
  const box = el('div', { class: 'note', style: 'margin-top:20px;display:flex;flex-wrap:wrap;gap:10px;align-items:center', hidden: true },
    el('span', { class: 'grow', text: 'E-Mail-Versand ist noch nicht eingerichtet. Ohne ihn gehen keine Anmeldebestätigungen, Zusagen oder Rundmails raus.' }),
    el('a', { class: 'btn btn-primary btn-sm', href: '#/e-mail-versand', text: 'Einrichten' }));
  api('admin/mail').then(r => { box.hidden = !!r.configured; }).catch(() => {});
  return box;
}

/* ---------- Einstellungen der Con-Verwaltung (gilt für alle Cons) ---------- */
const help = t => el('p', { class: 'help', text: t });
function field(label, input, hint) {
  const target = input.matches('input,textarea,select') ? input : input.querySelector('input,textarea,select') || input;
  const id = target.id || ('f' + Math.random().toString(36).slice(2, 8)); target.id = id; target.removeAttribute('aria-label');
  return el('div', { class: 'f' }, el('label', { for: id }, label), input, hint ? help(hint) : null);
}
const rootApi = (path, body) => api(path.replace(/^\/api\//, ''), body);
const rerenderSettings = () => { if (/^#\/einstellungen/.test(location.hash)) { const keep = document.activeElement && document.activeElement.id; route(); if (keep && $(keep)) $(keep).focus(); } };
let SETTINGS = null, lastSettingsId = '', setGroup = null; // setGroup: aufgeklappte Gruppe im Seitenmenü (höchstens eine, wie in der Verwaltung)
/** Reihenfolge im Seitenmenü: erst, was alle sehen, dann wer hineindarf, dann Geld und Zahlen, zuletzt die Technik. */
/** Regeln für das Land des Veranstalters (Einstellungen › Land & Recht). */
const LAW = landOf(window.CV_LAND);
const SETTINGS_GROUPS = [
  ['Auftritt', ['allgemein', 'sprache', 'land', 'impressum'], '🎨'],
  ['Zugang & Konten', ['zugang', 'admins', 'konten', 'auskunft'], '🔒'],
  ['Finanzen & Zahlen', ['guv', 'finanzamt', 'zahlungen', 'statistik'], '💶'],
  ['System', ['mail', 'sicherung', 'stoerungen', 'updates', 'verbrauch', 'leistung', 'archiv', 'protokoll'], '⚙️'],
];
/** Demo-Admin: Karte nur ansehen – Eingaben gesperrt, ein Hinweis sagt es dazu. Links bleiben benutzbar. Für alle anderen unverändert. */
function viewOnly(card) {
  if (!demoAdmin) return card;
  card.querySelectorAll('input,select,button').forEach(n => { n.disabled = true; });
  card.querySelectorAll('textarea').forEach(n => { n.readOnly = true; });
  card.classList.add('view-only'); card.append(el('p', { class: 'note', text: 'In der Demo nur zum Ansehen. In deiner eigenen Con-Verwaltung kannst du das ändern.' }));
  return card;
}
function settingsSections() {
  if (SETTINGS) return SETTINGS;
  const kit = { el, rootApi, toast, help, field, viewOnly, render: rerenderSettings, token: () => adminToken, isOwner: () => !!(status && status.owner), instanceName: () => (status && status.instanceName) || '', theme: () => (status && status.theme) || '', cons: () => cons };
  const proto = protokollSection({ ...kit, SLUG: '' });
  const byId = Object.fromEntries([
    { id: 'allgemein', ic: '🏷️', title: 'Name & Farbschema', sub: 'Name der Seite, Währung, Farben der Startseite', render: () => el('div', { class: 'vw-sec' }, viewOnly(nameCard()), viewOnly(currencyCard()), themeCard()) },
    { id: 'sprache', ic: '🌐', title: 'Sprache · Language', sub: 'Voreingestellte Sprache und Zeitformat für alle', render: () => el('div', { style: 'display:grid;gap:16px' }, viewOnly(langCard()), viewOnly(timeCard())) },
    landRechtSection(kit),
    { id: 'impressum', ic: '📄', title: LAW.page, sub: LAW.pageMust ? 'Pflichtangaben für Startseite, Pinnwand und Anmeldung' : 'Wer hinter den Seiten steht und wie man euch erreicht', render: () => viewOnly(impressumCard()) },
    ...instanceSections(kit),
    guvSection(kit), finanzamtSection(kit), statistikSection(kit), backupSection(kit), incidentSection(kit), reportSection(kit), usageSection(kit),
    { id: 'zahlungen', ic: '🧾', title: 'Zahlungsunterlagen', sub: 'Zahlungen aus gelöschten Anmeldungen', render: paymentsCard, real: true },
    { id: 'mail', ic: '✉️', title: 'E-Mail-Versand', sub: 'Postfach oder Versanddienst für alle Mails', render: mailCard },
    { id: 'updates', ic: '🔄', title: 'Updates', sub: 'Installierte Version und wie neue Versionen zu dir kommen', render: () => updateCard(false, true), real: true },
    { id: 'leistung', ic: '⚡', title: 'Leistung', sub: 'Wie schnell Änderungen und Mails ankommen (Turbo)', render: performanceCard, real: true },
    { id: 'archiv', ic: '🗄️', title: 'Archiv', sub: 'Archivierte Cons automatisch löschen', render: archiveDeleteCard, real: true },
    { ...proto, sub: 'Wer hat wann was geändert: alle Cons und die Instanz' },
  ].map(x => [x.id, x]));
  SETTINGS = SETTINGS_GROUPS.flatMap(([title, ids]) => ids.map(id => ({ ...byId[id], area: title })));
  return SETTINGS;
}
/** Seitenmenü der Einstellungen: gleicher Aufbau und gleiches Verhalten wie renderNav in verwaltung.js – Gruppen zum Aufklappen, höchstens eine offen. */
function settingsNav(nav, list, cur) {
  const chev = () => el('span', { class: 'chev', 'aria-hidden': 'true', text: '›' });
  const link = x => el('a', { href: '#/einstellungen/' + x.id, 'aria-current': x === cur ? 'page' : null }, el('span', { class: 'ic' }, ico(x.ic)), el('span', { text: x.title }), chev());
  // Fokus im Menü überlebt das Neuzeichnen (Tastatur, Vorleser)
  const act = document.activeElement, had = act && act.closest && act.closest('.set-side') ? act.getAttribute('aria-controls') || act.getAttribute('href') : '';
  nav.replaceChildren(...[
    demoAdmin ? null : el('a', { class: 'set-wiz', href: '#/einrichtung', onclick: () => startWizard() }, el('span', { class: 'ic' }, ico('🧭')),
      el('span', { class: 'set-wiz-t' }, el('b', { text: 'Einrichtungsassistent' }), el('small', { text: 'Schritt für Schritt durch die Grundeinstellungen' })), chev()),
    ...SETTINGS_GROUPS.map(([title, , ic], i) => {
      const items = list.filter(x => x.area === title);
      const open = setGroup === title, here = !!cur && cur.area === title, id = 'set-nav-' + i;
      return items.length ? el('div', { class: 'vw-group' + (open ? ' open' : '') + (here ? ' here' : '') },
        el('button', { type: 'button', class: 'vw-ghead', 'aria-expanded': String(open), 'aria-controls': id,
          // Aufklappen öffnet gleich den obersten Bereich der Gruppe. Am Handy nur aufklappen: Die Liste ist dort eine eigene Seite und wäre sonst weg.
          onclick: () => { setGroup = open ? null : title; settingsNav(nav, list, cur); if (!open && !small.matches && !here) location.hash = '#/einstellungen/' + items[0].id; } },
          el('span', { class: 'ic' }, ico(ic)), el('b', { class: 'vw-gtitle', text: title }), el('span', { class: 'vw-gchev', 'aria-hidden': 'true', text: '›' })),
        el('div', { class: 'vw-gitems', id, hidden: !open }, items.map(link))) : null;
    })].filter(Boolean));
  if (had) requestAnimationFrame(() => [...nav.querySelectorAll('[href],[aria-controls]')].find(x => (x.getAttribute('aria-controls') || x.getAttribute('href')) === had)?.focus({ preventScroll: true }));
}
/** Einstellungen: Bereiche links in Gruppen, Inhalt rechts – wie in der Verwaltung einer Con. Am Handy erst die Liste, dann der Bereich. */
function renderSettings(main, id) {
  if (!adminToken) { location.hash = '#/'; return; }
  // Alte Adresse „kennzahlen“ → Reiter „Frühere Cons“ (intern „gesichert“); „statistik/<Kürzel>“ → Statistiken mit dieser Con
  if (id === 'kennzahlen' || id.startsWith('statistik/')) {
    const st = settingsSections().find(x => x.id === 'statistik'); st.open(id); history.replaceState(null, '', st.home); id = 'statistik';
  }
  const list = settingsSections().filter(x => !(x.real && demoAdmin) && !(x.cloud && window.CV_SELF)); // Demo: Updates, Leistung, Archiv und Zahlungsunterlagen nur für den echten Admin
  const cur = list.find(x => x.id === id) || (id === 'system' && list.find(x => x.area === 'System')) || list[0];
  const onList = !id && small.matches; // Handy: nur die Liste, noch kein Bereich gewählt
  if (cur.id !== lastSettingsId && !onList) setGroup = cur.area;
  if (cur.id !== lastSettingsId && cur.refresh) cur.refresh(); // beim Wechsel in einen Bereich neu laden (Protokoll), nicht bei jedem Neuzeichnen
  lastSettingsId = onList ? '' : cur.id;
  const nav = el('nav', { class: 'vw-nav set-side', 'aria-label': 'Einstellungen' }); settingsNav(nav, list, onList ? null : cur);
  document.title = 'Einstellungen · ' + ((status && status.instanceName) || 'Con-Verwaltung');
  main.replaceChildren(
    el('div', { class: 'set-head' }, el('h2', { text: 'Einstellungen der Con-Verwaltung' }),
      el('p', { class: 'help', text: 'Gilt für alle Cons. Was nur eine Con betrifft, steht in deren Verwaltung.' })),
    el('div', { class: 'vw-body set-wrap' + (id ? '' : ' list') },
      nav,
      el('div', { class: 'set-body' }, el('h3', { text: cur.title }), help(cur.sub), cur.render())));
}

function performanceCard() {
  const demo = !!status.demo;
  const box = el('div', { class: 'card vw-sec', style: 'display:grid;gap:12px' });
  const state = el('div', { class: 'sw-opts turbo-opts help', role: 'status', text: '…' });
  // Beide Stellungen in Alltagssprache nebeneinander; die genauen Abstände stehen eingeklappt darunter.
  function explanation(on, current, end) {
    const text = on
      ? 'Auch bei schlechtem Empfang sind Änderungen nach etwa 10 Sekunden da. Wartende Mails gehen alle 2 Minuten raus. Lohnt sich an vollen Con-Tagen, wenn viele gleichzeitig auf der Pinnwand unterwegs sind.'
      : 'Neue Tische und Mitspieler erscheinen meist sofort auf allen Handys. Nur bei schlechtem Empfang dauert es bis zu 1 Minute. Wartende Mails gehen alle 20 Minuten raus. Das reicht für die meisten Cons.';
    return el('span', { class: current ? 'cur' : null },
      el('b', { text: on ? 'Eingeschaltet:' : 'Ausgeschaltet:' }),
      current ? el('strong', { text: '✓ Aktuell' }) : null,
      el('span', { text }), end);
  }
  const periods = [[1, '1 Stunde'], [24, '1 Tag'], [48, '2 Tage'], [96, '4 Tage'], [168, '7 Tage'], [336, '14 Tage'], ['unlimited', 'Unbegrenzt']];
  const duration = el('select', { id: 'turbo-hours', disabled: true }, periods.map(([value, text]) => el('option', { value, text })));
  const choices = field('Dauer', duration, 'Nach der gewählten Zeit schaltet sich der Turbo automatisch aus. Bei „Unbegrenzt“ musst du ihn selbst ausschalten.');
  const action = el('button', { type: 'button', class: 'btn btn-primary', disabled: true, text: 'Einschalten' });
  const error = el('span', { role: 'alert' });
  const retry = el('button', { type: 'button', class: 'btn btn-ghost', text: 'Erneut versuchen', hidden: true });
  let active = false, timer;
  function show(remaining, unlimited = false) {
    active = unlimited || remaining > 0;
    const details = active ? el('b', { text: unlimited ? 'Aktiv · Unbegrenzt' : 'Aktiv bis' }) : null;
    choices.style.display = active ? 'none' : '';
    if (active && !unlimited) {
      const end = new Date(Date.now() + remaining);
      details.append(' ', el('time', { translate: 'no', datetime: end.toISOString(), text: end.toLocaleString(window.CV?.locale || 'de-DE', { dateStyle: 'short', timeStyle: 'short' }) }));
      timer = setTimeout(() => { if (box.isConnected) show(0); }, remaining);
    }
    state.replaceChildren(explanation(active, true, details), explanation(!active, false));
    duration.disabled = demo || active;
    action.disabled = demo && !active;
    action.textContent = active ? 'Jetzt ausschalten' : 'Einschalten';
    action.className = active ? 'btn btn-soft' : 'btn btn-primary';
  }
  async function update(body) {
    clearTimeout(timer);
    error.textContent = ''; retry.hidden = true; action.disabled = duration.disabled = true;
    try {
      const r = await api('admin/leistung', body);
      show(r.until - r.now, r.unlimited);
    } catch (e) { state.textContent = ''; error.textContent = e.message; retry.hidden = false; }
  }
  retry.onclick = () => update();
  action.onclick = () => update({ hours: active ? 0 : duration.value === 'unlimited' ? 'unlimited' : Number(duration.value) });
  box.append(state,
    help('Was dahintersteckt: Jedes Handy mit offener Pinnwand fragt immer wieder beim Server nach, ob es etwas Neues gibt. Mit dem Turbo fragt es öfter.'),
    el('div', { role: 'note', style: 'background:var(--warn-soft);border-radius:12px;padding:12px' },
      el('strong', { text: 'Höherer Verbrauch für alle Cons' }),
      help('Jede Nachfrage zählt. Im kostenlosen Cloudflare-Tarif sind 100.000 am Tag enthalten, für alle eure Cons zusammen. Mit dem Turbo ist das schneller aufgebraucht. Dann kann die App bis zum nächsten Tag ausfallen. Den Stand von heute siehst du unter Einstellungen › System › Verbrauch.'),
      help('Tipp: Nur für die Con-Tage einschalten. Bei großen Cons vorher den bezahlten Cloudflare-Tarif buchen; der Schalter selbst ändert keinen Tarif und kostet nichts.')),
    el('details', { class: 'more' }, el('summary', { text: 'Genaue Zahlen' }),
      el('ul', { class: 'help', style: 'margin:8px 0 0;padding-left:20px;display:grid;gap:4px' },
        ['Nachfrage bei gutem Empfang (zur Sicherheit): alle 5 Minuten, mit Turbo jede Minute.',
          'Nachfrage bei schlechtem Empfang: jede Minute, mit Turbo alle 10 Sekunden.',
          'Änderungen gehen höchstens einmal pro Sekunde an alle raus, mit Turbo bis zu viermal. Ab 151 verbundenen Geräten bleibt es auch mit Turbo bei einmal.',
          'Beispiel: 150 Handys mit schlechtem Empfang fragen in 10 Stunden etwa 90.000-mal nach, mit Turbo 540.000-mal.',
          'Der Server stellt die Pinnwand nach einer Änderung einmal zusammen und schickt sie dann allen. Hat sich nichts geändert, liest eine Nachfrage fast nichts aus der Datenbank.',
          'Wie viele Mails am Tag möglich sind, bleibt gleich.'].map(t => el('li', { text: t })))),
    demo ? help('In der Demo lässt sich der Datenbank-Turbo nicht einschalten.') : choices,
    el('div', { class: 'row' }, action, retry), error,
    help('Schon geöffnete Pinnwände stellen sich nach ein paar Minuten von selbst um.'));
  update();
  return box;
}

/* ---------- Nach der Einrichtung: Zwei-Faktor-Anmeldung gleich anbieten ---------- */
function offerTfa(main, instance) {
  const done = async () => { location.hash = '#/'; await load(); };
  main.replaceChildren(el('div', { class: 'card', style: 'display:grid;gap:12px' },
    el('h2', { style: 'margin:0', text: 'Admin-Zugang absichern' }),
    el('p', { class: 'help', style: 'margin:0', text: 'Empfohlen: Zusätzlich zum Passwort fragt die Anmeldung nach einem Code aus einer Authenticator-App auf deinem Handy. Wer nur dein Passwort kennt, kommt so nicht hinein. Dauert etwa 2 Minuten. Du kannst das auch später machen: auf der Startseite unter Einstellungen › Zugang & Konten › Dein Admin-Zugang.' }),
    tfaSetup({ post: (path, body) => api(path, body), toast, instance, onDone: done, onCancel: done, cancelText: 'Später' })));
}

/* ---------- Farbschema der Startseite (wie bei den Cons) ---------- */
let themeShown = '';
async function applyStartTheme(t) {
  t = t || 'gruen'; if (t === themeShown) return;
  try {
    const css = await (await fetch('/api/theme.css?t=' + encodeURIComponent(t), { cache: 'no-cache' })).text();
    let st = document.getElementById('con-theme');
    if (!st) { st = document.createElement('style'); st.id = 'con-theme'; document.head.append(st); }
    st.textContent = css; themeShown = t;
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue('--brand').trim() || meta.content;
  } catch { /* bleibt beim Standard */ }
}
function nameCard() {
  const box = el('div', { class: 'card', style: 'margin-top:14px;display:grid;gap:10px' });
  const inp = el('input', { type: 'text', maxlength: 60, value: status.instanceName || '', 'aria-label': 'Name der Seite', placeholder: 'z. B. Spieleverein Musterstadt · Cons',
    style: 'flex:1;min-width:200px;min-height:44px;border-radius:12px;border:1px solid var(--border-strong);background:var(--field);color:var(--text);padding:8px 12px;font-size:16px' });
  const save = el('button', { class: 'btn btn-soft', type: 'button', text: 'Speichern' });
  const sync = () => { save.disabled = !inp.value.trim() || inp.value.trim() === (status.instanceName || ''); };
  inp.addEventListener('input', sync);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !save.disabled) save.click(); });
  save.addEventListener('click', async () => {
    save.disabled = true;
    try {
      const r = await api('admin/name', { instanceName: inp.value });
      status.instanceName = r.instanceName; inp.value = r.instanceName; $('title').textContent = r.instanceName; document.title = r.instanceName; toast('Name gespeichert.');
    } catch (e) { toast(e.message); }
    sync();
  });
  sync();
  box.append(el('h2', { style: 'margin:0;font-size:18px', text: 'Name der Seite' }),
    el('p', { class: 'help', text: 'Steht auf der Startseite, im Browser-Tab und in der Zwei-Faktor-App. Die Namen der einzelnen Cons änderst du in deren Verwaltung unter Con › „Name & Aussehen“.' }),
    el('div', { class: 'row', style: 'justify-content:flex-start;gap:10px;flex-wrap:wrap' }, inp, save));
  return box;
}
/** Einrichtungsassistent: Land wählen; die Währung zieht mit, solange noch nichts gebucht ist. */
function landCard() {
  const box = el('div', { class: 'card', style: 'display:grid;gap:12px' }), code = status.land || 'DE';
  const draw = chosen => box.replaceChildren(el('h2', { style: 'margin:0;font-size:18px', text: 'Land des Veranstalters' }),
    el('p', { class: 'help', text: 'In welchem Land sitzt ihr als Verein, Firma oder Person? Danach richten sich Vorlagen, Hinweise, Rechnungen und Zahlungswege. Die Sprache der App ändert sich dadurch nicht.' }),
    el('label', { class: 'lbl', for: 'land', text: 'Land' }), landSelect(el, code, chosen, async e => {
      const v = e.target.value; if (!v) return;
      e.target.disabled = true;
      try {
        await api('admin/land', { land: v });
        const cur = landOf(v).currency;
        if (cur && cur !== status.currency && !status.currencyLocked) await api('admin/currency', { currency: cur });
        location.reload(); // Land und Währung stecken in allen Texten der Seite
      } catch (err) { toast(err.message, 6000); e.target.disabled = false; }
    }), ...(chosen ? [landFacts(el, code)] : []), draftNote(el), financeNote(el), // ohne Wahl nichts: replaceChildren schriebe sonst „null“ hin
    el('p', { class: 'help', text: 'Die Währung stellt sich passend um, solange noch keine Zahlung gebucht ist. Mehr dazu steht unter Einstellungen › Land & Recht.' }));
  const all = el('div', { style: 'display:grid;gap:16px' }, box);
  draw(false); api('admin/land').then(r => { draw(r.chosen); if (r.chosen) all.append(viewOnly(rechtsformCard({ el, api, toast }, r))); }).catch(() => {});
  return all;
}
function currencyCard() {
  const select = el('select', { id: 'currency' }, ['EUR', 'CHF', 'USD', 'GBP'].map(code => el('option', { value: code, text: code })));
  select.value = status.currency;
  if (status.currencyLocked) {
    select.disabled = true;
    return el('div', { class: 'card vw-sec' }, el('label', { for: 'currency', text: 'Währung der Instanz' }), select,
      el('p', { class: 'help', text: 'Die Währung ist gesperrt, weil bereits Zahlungen, Zahlungsunterlagen, Ausgaben oder Rechnungen angelegt wurden.' }));
  }
  const save = el('button', { type: 'button', class: 'btn btn-primary', text: 'Speichern', onclick: async () => {
    save.disabled = true;
    try { await api('admin/currency', { currency: select.value }); location.reload(); }
    catch (e) { select.value = window.CV.currency; toast(e.message); save.disabled = false; }
  } });
  return el('div', { class: 'card vw-sec' }, el('label', { for: 'currency', text: 'Währung der Instanz' }), select,
    el('p', { class: 'help', text: 'Gilt für alle Cons. Preise werden nicht umgerechnet. Ab der ersten Zahlung, Zahlungsunterlage, Ausgabe oder Rechnung ist die Währung dauerhaft gesperrt.' }), save);
}
function themeCard() {
  const box = el('div', { class: 'card theme-start', style: 'margin-top:14px;display:grid;gap:10px' });
  const save = async v => {
    try { const r = await api('admin/theme', { theme: v }); status.theme = r.theme; status.auto = r.auto; applyStartTheme(r.theme); if (v === null) picker.show(r.theme); toast('Farbschema gespeichert.'); } catch (e) { toast(e.message); }
  };
  const radio = (value, on, onchange) => el('input', { type: 'radio', name: 'start-theme', value, checked: on ? true : null, onchange });
  const picker = schemePicker({ el, T: x => x, name: 'start-theme', value: status.auto ? '' : status.theme, shown: status.theme, pick: save, late: true,
    first: el('label', { class: 'radio-card' }, radio('', status.auto, () => save(null)), el('span', { style: 'display:grid;gap:2px' }, el('b', { text: 'Wie die aktuelle Con' }),
      el('small', { class: 'muted', text: 'Die Startseite nimmt die Farben der laufenden Con. Läuft keine, nimmt sie die der nächsten.' }))),
    heading: el('h3', { style: 'margin:0;font-size:16px', text: 'Eigene Farben für die Startseite' }) });
  box.append(el('h2', { style: 'margin:0;font-size:18px', text: 'Farben der Startseite' }),
    el('p', { class: 'help', text: 'Diese Farben gelten für die Startseite mit der Liste aller Cons und für die Einstellungen.' }),
    el('p', { class: 'help', text: 'Jede Con behält ihre eigenen Farben. Die wählst du in der Verwaltung der Con unter Con › „Name & Aussehen“.' }),
    el('p', { class: 'help', text: 'Deine Auswahl wird sofort gespeichert und gilt für alle, die die Startseite öffnen. Die Cons ändert sie nicht.' }),
    ...(demoAdmin ? [help('Probier es ruhig aus: Die Startseite ändert sich für alle Besucher der Demo. Beim nächtlichen Zurücksetzen kommen die ursprünglichen Farben wieder.')] : []),
    picker);
  return box;
}

/* ---------- Sprache für alle (Voreinstellung der Instanz); jede Person kann mit der Flagge oben für sich selbst umschalten ---------- */
function langCard() {
  const cur = (status && status.lang) === 'en' ? 'en' : 'de';
  const own = /(?:^|;\s*)cv_lang=(de|en)\b/.exec(document.cookie || '');
  // Flagge wie der Umschalt-Knopf oben (SVG, Englisch geteilt USA/Großbritannien – Emoji-Flaggen fehlen z. B. unter Windows)
  const opt = (v, label) => el('label', { class: 'radio-card', lang: v, translate: 'no' },
    el('input', { type: 'radio', name: 'inst-lang', value: v, checked: cur === v, onchange: () => save(v) }),
    el('b', { style: 'display:inline-flex;align-items:center;gap:8px' }, window.CV?.flag ? window.CV.flag(v) : null, label));
  const save = async v => {
    try {
      const r = await api('admin/sprache', { lang: v }); status.lang = r.lang;
      if (!own) { location.reload(); return; } // ohne eigene Wahl gilt die neue Voreinstellung sofort auch hier
      toast('Gespeichert. Für dich selbst gilt weiter deine eigene Wahl (Flagge oben).', 7000);
    } catch (e) { toast(e.message, 6000); }
  };
  return el('div', { class: 'card', style: 'display:grid;gap:12px' },
    el('h2', { style: 'margin:0;font-size:18px', text: 'Sprache für alle (Voreinstellung)' }),
    el('p', { class: 'help', text: 'In dieser Sprache sehen alle (Teilnehmende, Orga und Admins) die Startseite, Pinnwand, Anmeldung und Verwaltung, solange sie nicht selbst umschalten. Umschalten geht für jede Person mit der Flagge oben rechts; das gilt nur auf ihrem Gerät.' }),
    el('div', { role: 'radiogroup', 'aria-label': 'Sprache für alle · Language for everyone', style: 'display:flex;gap:10px;flex-wrap:wrap' }, opt('de', 'Deutsch'), opt('en', 'English')),
    el('p', { class: 'help', text: 'Die App übersetzt nicht, was ihr selbst schreibt (Infotexte, Mitteilungen, Mailtexte, Datenschutzhinweise). Schreibt das in der Sprache, die ihr möchtet.' }));
}

/* ---------- Zeitformat für alle: 24 Stunden (Standard) oder 12 Stunden mit AM/PM ---------- */
/** Fußzeile der Startseite: Version, Lizenzhinweis (verlangt die Lizenz), GitHub und – falls vorhanden – Impressum. */
function renderFoot() {
  const ln = (href, text) => el('a', { href, target: '_blank', rel: 'noopener', text });
  $('foot').replaceChildren('Con-Verwaltung ' + status.version, ' · © 2026 Joachim Pfaffl · Lizenz: ', ln('https://github.com/floppi77/con-verwaltung/blob/main/LICENSE.md', 'PolyForm Noncommercial 1.0.0'), ' · ', ln('https://github.com/' + UPSTREAM, 'GitHub'),
      ...(status.impressum ? [' · ', el('a', { href: '/impressum', text: LAW.page })] : [])); // Impressum bzw. Kontaktseite der Instanz, Name je Land
}
/* ---------- Impressum (§ 5 DDG): ein Text für alle Cons; Link unten auf Startseite, Pinnwand und Anmeldung ---------- */
let impText = null, impDraft = null, impErr = '', impOff = false, impForm = null, impContact = '', impMail = false;
/* ---------- Zahlungsunterlagen: bleiben, wenn Anmeldedaten oder eine Con gelöscht werden ---------- */
let payGroups = null, payErr = '';
const euroOf = c => (c / 100).toLocaleString(window.CV.moneyLocale, { style: 'currency', currency: window.CV.currency });
function paymentsCard() {
  if (payGroups === null) {
    api('admin/zahlungen').then(r => { payGroups = r.groups || []; rerenderSettings(); }).catch(e => { payErr = e.message; payGroups = []; rerenderSettings(); });
    return el('div', { class: 'card' }, el('p', { class: 'help', text: 'Lädt …' }));
  }
  const csv = async g => {
    try {
      const r = await api('admin/zahlungen/csv', { conId: g.conId });
      const a = el('a', { href: URL.createObjectURL(new Blob([r.csv], { type: 'text/csv;charset=utf-8' })), download: r.filename });
      document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    } catch (e) { toast(e.message, 6000); }
  };
  const remove = async g => {
    const confirmWord = prompt('Zahlungsunterlagen dieser Con endgültig löschen? Das geht nur, wenn die Aufbewahrungsfrist vorbei ist oder ihr die Liste gesichert habt.\n\nZur Bestätigung LÖSCHEN eintippen:');
    if (confirmWord === null) return;
    try { await api('admin/zahlungen/loeschen', { conId: g.conId, confirm: confirmWord.trim() }); payGroups = null; toast('Zahlungsunterlagen gelöscht.'); rerenderSettings(); }
    catch (e) { toast(e.message, 6000); }
  };
  return el('div', { class: 'card', style: 'display:grid;gap:12px' },
    el('p', { class: 'help', text: 'Löscht jemand Anmeldedaten oder eine ganze Con, bleiben von bezahlten Anmeldungen Name, Betrag, Verwendungszweck und Zahlungsdatum hier stehen, so wie es die Datenschutz-Vorlage zusagt. Ladet die Liste für eure Kasse herunter und löscht sie, wenn die Aufbewahrungsfrist vorbei ist.' }),
    payErr ? el('div', { class: 'err', text: payErr }) : null,
    payGroups.length ? payGroups.map(g => el('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;align-items:center;border-top:1px solid var(--border);padding-top:10px' },
      el('div', { style: 'flex:1 1 220px' }, el('b', { translate: 'no', text: g.conName }), el('div', { class: 'help', text: (g.count === 1 ? '1 Zahlung' : g.count + ' Zahlungen') + ' · ' + euroOf(g.sum) })),
      el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: () => csv(g) }, 'CSV herunterladen'),
      el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => remove(g) }, 'Löschen')))
      : el('p', { class: 'help', text: 'Noch keine. Sie erscheinen, sobald Anmeldedaten mit Zahlungen gelöscht wurden.' }));
}
function impressumCard() {
  if (impText === null) {
    api('admin/impressum').then(r => { impText = r.text || ''; impDraft = impText; impOff = !!r.off; impForm = r.form || null; impContact = r.contact || ''; impMail = !!r.mail; rerenderSettings(); })
      .catch(e => { impErr = e.message; impText = ''; rerenderSettings(); });
    return el('div', { class: 'card' }, el('p', { class: 'help', text: 'Lädt …' }));
  }
  if (impDraft === null) impDraft = impText;
  const ta = el('textarea', { id: 'imp-text', rows: '16', maxlength: '4000', 'aria-label': 'Impressum', translate: 'no', style: 'width:100%;font:inherit;line-height:1.5' });
  ta.value = impDraft;
  const open = () => (ta.value.match(/\[[^\]\n]*\]/g) || []).length;
  const state = el('p', { class: 'help' });
  const dirty = () => ta.value.trim() !== impText.trim();
  const save = el('button', { class: 'btn btn-primary', type: 'button', onclick: async () => {
    save.disabled = true;
    try { const r = await api('admin/impressum', { text: ta.value }); impText = r.text; impDraft = r.text; status.impressum = !!r.text; renderFoot(); toast(r.text ? 'Impressum gespeichert. Der Link steht jetzt unten auf den Seiten.' : 'Impressum entfernt.'); rerenderSettings(); }
    catch (e) { toast(e.message, 6000); save.disabled = false; }
  } }, 'Speichern');
  const upd = () => {
    impDraft = ta.value;
    const n = open();
    state.textContent = !ta.value.trim() ? 'Noch kein Impressum. Ohne Text erscheint kein Link.'
      : n === 1 ? 'Noch eine Stelle in [eckigen Klammern] offen.' : n > 1 ? 'Noch ' + n + ' Stellen in [eckigen Klammern] offen.' : '✓ Keine offenen Stellen in [eckigen Klammern].';
    state.classList.toggle('imp-open', n > 0);
    save.disabled = !dirty();
  };
  ta.addEventListener('input', upd); upd();
  const insert = el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: async () => {
    try {
      const m = await import('./impressum-vorlage.js');
      if (!await askTemplate('Vorlage einfügen: ' + LAW.page, ta.value.trim() ? 'Dein bisheriger Text wird durch die Vorlage ersetzt. Er geht verloren, sobald du speicherst.' : '')) return;
      ta.value = templateMark() + vorlageFuer(templateFor(m.VORLAGEN_LAND, m.IMPRESSUM_VORLAGE, m.IMPRESSUM_VORLAGE_EN), status.land || 'DE', impForm); // nur die Zeilen, die zur Rechtsform passen
      upd(); ta.focus(); ta.selectionStart = ta.selectionEnd = 0; ta.scrollTop = 0;
      toast('Vorlage eingefügt. Bitte alles in [eckigen Klammern] ausfüllen oder die Zeile streichen, dann speichern.', 9000);
    } catch (e) { toast('Vorlage konnte nicht geladen werden: ' + e.message, 6000); }
  } }, LAW.page === 'Impressum' ? 'Impressum-Vorlage einfügen' : 'Vorlage einfügen');
  // rein private Veranstaltungen: Impressum abschalten (Text bleibt gespeichert, Links und Hinweise verschwinden)
  const offBox = el('label', { class: 'checks' }, el('input', { type: 'checkbox', checked: impOff ? true : null, onchange: async e => {
    try { const r = await api('admin/impressum', { text: impText, off: e.target.checked }); impOff = r.off; status.impressum = !r.off && !!r.text; renderFoot(); toast(r.off ? 'Impressum abgeschaltet.' : 'Impressum wieder eingeschaltet.'); rerenderSettings(); }
    catch (err) { toast(err.message, 6000); e.target.checked = impOff; }
  } }), 'Kein Impressum (nur private Veranstaltungen)');
  if (impOff) return el('div', { class: 'card', style: 'display:grid;gap:12px' },
    el('h2', { style: 'margin:0;font-size:18px', text: LAW.page }), offBox,
    el('p', { class: 'help', text: 'Abgeschaltet: Es gibt keinen Impressum-Link und keinen Hinweis in der Vorabprüfung; /impressum zeigt „kein Impressum“. Das passt nur, wenn alle Cons dieser Instanz privat sind (Freunde, Familie, keine öffentliche Einladung, kein Verein). Ein schon eingegebener Text bleibt gespeichert. Keine Rechtsberatung.' }));
  return el('div', { class: 'card', style: 'display:grid;gap:12px' },
    el('h2', { style: 'margin:0;font-size:18px', text: LAW.page }), offBox,
    el('p', { class: 'help', text: LAW.pageHelp }),
    el('p', { class: 'help', text: LAW.pageNeeds }),
    el('p', { class: 'help', text: 'Die Seite gilt für alle Cons dieser Instanz und steht unter /impressum. Der Link dorthin erscheint unten auf Startseite, Pinnwand und Anmeldeseite.' }),
    templateNote(),
    impErr ? el('div', { class: 'err', text: impErr }) : null,
    el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, insert, el('button', { class: 'btn btn-ghost btn-sm', type: 'button', id: 'imp-preview', onclick: () => impressumPreview(ta.value, ta.value.trim() !== impText.trim(), !!(impContact && impMail)) }, 'Vorschau')),
    ta, state,
    el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, save),
    contactBox());
}
/** Vorschau des Impressums im Fenster, so wie die Seite /impressum es zeigt (src/impressum.ts): Zeilenumbrüche bleiben,
 *  Links und E-Mail-Adressen sind anklickbar. Der Text kommt nur als Textknoten in die Seite. */
function impressumPreview(value, unsaved, form) {
  const text = value.replace(/\r\n?/g, '\n').trim(), parts = [];
  let at = 0;
  for (const m of text.matchAll(/\bhttps?:\/\/\S+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) {
    parts.push(text.slice(at, m.index), el('a', { href: /^https?:/.test(m[0]) ? m[0] : 'mailto:' + m[0], target: '_blank', rel: 'noopener', text: m[0] }));
    at = m.index + m[0].length;
  }
  parts.push(text.slice(at));
  const d = el('dialog', { class: 'imp-dlg', 'aria-labelledby': 'imp-dlg-h' },
    el('div', { style: 'display:grid;gap:14px;padding:18px 16px' },
      el('div', { style: 'display:flex;gap:10px;align-items:center;justify-content:space-between' }, el('h2', { id: 'imp-dlg-h', style: 'margin:0;font-size:22px', text: LAW.page }),
        el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => d.close() }, 'Schließen')),
      unsaved ? el('p', { class: 'warn', role: 'status', style: 'margin:0', text: 'Noch nicht gespeichert. Auf der Seite steht noch der bisherige Stand.' }) : null,
      text ? el('div', { class: 'card imp-text', translate: 'no', style: 'white-space:pre-line;line-height:1.55;overflow-wrap:anywhere;margin:0' }, ...parts)
        : el('p', { class: 'help', text: LAW.page === 'Impressum' ? 'Für diese Seiten ist noch kein Impressum hinterlegt.' : 'Für diese Seiten sind noch keine Kontaktangaben hinterlegt.' }),
      text && form ? el('p', { class: 'help', text: 'Darunter steht auf der Seite das Kontaktformular.' }) : null));
  const y = scrollY;
  d.addEventListener('click', e => { if (e.target === d) d.close(); }); // Klick neben das Fenster
  addEventListener('hashchange', () => d.close(), { once: true });
  d.addEventListener('close', () => { d.remove(); $('imp-preview')?.focus({ preventScroll: true }); if (/^#\/einstellungen\/impressum/.test(location.hash)) scrollTo(0, y); });
  document.body.append(d); d.showModal();
}
/** Kontaktformular unter dem Impressum: Empfangsadresse (Versand über den eingerichteten E-Mail-Versand). */
function contactBox() {
  const inp = el('input', { type: 'text', inputmode: 'email', autocomplete: 'email', maxlength: '200', placeholder: 'kontakt@example.org', 'aria-label': 'Empfangsadresse für das Kontaktformular', translate: 'no' });
  inp.value = impContact;
  const btn = el('button', { class: 'btn btn-soft', type: 'button', disabled: true, onclick: async () => {
    btn.disabled = true;
    try { const r = await api('admin/impressum', { contact: inp.value.trim() }); impContact = r.contact || ''; impMail = !!r.mail;
      toast(!impContact ? 'Empfangsadresse entfernt. Es gibt kein Kontaktformular mehr.' : impMail ? 'Gespeichert. Das Kontaktformular steht jetzt unter dem Impressum.' : 'Gespeichert. Das Formular erscheint, sobald der E-Mail-Versand eingerichtet ist.', 7000); rerenderSettings(); }
    catch (e) { btn.disabled = false; needField(inp, e.message); }
  } }, 'Speichern');
  inp.addEventListener('input', () => { btn.disabled = inp.value.trim() === impContact; });
  const live = impContact && impMail && impText.trim();
  return el('div', { style: 'display:grid;gap:8px;border-top:1px solid var(--border);padding-top:12px' },
    el('h3', { style: 'margin:0;font-size:16px', text: 'Kontaktformular' }),
    el('p', { class: 'help', text: 'Steht hier eine Empfangsadresse, erscheint unter dem Impressum ein Kontaktformular. Nachrichten gehen über den eingerichteten E-Mail-Versand an diese Adresse; „Antworten“ geht direkt an die Person, die geschrieben hat. Gespeichert wird nichts. Das Formular zählt als zweiter schneller Kontaktweg neben der E-Mail-Adresse im Impressum.' }),
    el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, el('div', { style: 'flex:1 1 260px' }, inp), btn),
    !impMail ? el('div', { role: 'note', style: 'background:var(--warn-soft);border-radius:12px;padding:10px 14px;font-size:14px;line-height:1.45', text: 'Der E-Mail-Versand ist noch nicht eingerichtet (Einstellungen › System › E-Mail-Versand). Bis dahin gibt es kein Kontaktformular. Dann gehören eine E-Mail-Adresse und ein zweiter schneller Kontaktweg, z. B. eine Telefonnummer, direkt ins Impressum.' })
      : live ? el('p', { class: 'help', text: '✓ Das Kontaktformular steht unter dem Impressum.' })
      : !impContact ? el('p', { class: 'help', text: 'Ohne Empfangsadresse gibt es kein Formular. Dann gehört ein zweiter schneller Kontaktweg (z. B. Telefonnummer) direkt ins Impressum.' }) : null);
}
function timeCard() {
  const cur = (status && status.timeFormat) === '12h' ? '12h' : '24h';
  const opt = (v, label, ex) => el('label', { class: 'radio-card' },
    el('input', { type: 'radio', name: 'inst-time', value: v, checked: cur === v, onchange: () => save(v) }), el('b', { text: label }), el('small', { class: 'muted', translate: 'no', text: ' ' + ex }));
  const save = async v => {
    try { const r = await api('admin/zeitformat', { timeFormat: v }); status.timeFormat = r.timeFormat; location.reload(); }
    catch (e) { toast(e.message, 6000); }
  };
  return el('div', { class: 'card', style: 'display:grid;gap:12px' },
    el('h2', { style: 'margin:0;font-size:18px', text: 'Zeitformat' }),
    el('p', { class: 'help', text: 'So stehen Uhrzeiten für alle auf allen Seiten und in den Mails, in beiden Sprachen.' }),
    el('div', { role: 'radiogroup', 'aria-label': 'Zeitformat', style: 'display:flex;gap:10px;flex-wrap:wrap' },
      opt('24h', '24 Stunden', '21:00'), opt('12h', '12 Stunden (AM/PM)', '9:00 PM')),
    el('p', { class: 'help', text: 'Eingabefelder für Uhrzeiten bleiben bei 24 Stunden. Texte, die ihr selbst schreibt, ändert die App nicht.' }));
}

/* ---------- E-Mail-Versand einrichten: Weg wählen, Schritt für Schritt, erst testen, dann speichern ---------- */
const MAIL_WAYS = [
  { kind: 'smtp', title: 'Eigenes Postfach (SMTP)', sub: 'Ein vorhandenes Postfach, auch das eures Vereins oder Webhosters. Die Mails kommen von dieser Adresse. Etwa 5 Minuten.' },
  { kind: 'brevo', title: 'Brevo', sub: 'Versanddienst mit Servern in der EU. Gratis bis 300 Mails am Tag, gute Zustellung. Konto anlegen und Absender bestätigen, etwa 10 Minuten.' },
  { kind: 'mailjet', title: 'Mailjet', sub: 'Versanddienst aus Frankreich. Gratis bis 200 Mails am Tag (6.000 im Monat). Konto anlegen und Absender bestätigen, etwa 10 Minuten.' },
  { kind: 'mailgun', title: 'Mailgun', sub: 'Versanddienst mit EU-Region. Gratis bis 100 Mails am Tag. Braucht eine eigene Domain mit DNS-Einträgen, eher für Erfahrene.' },
  { kind: 'appsscript', title: 'Google-Konto (Apps Script)', sub: 'Ein kleines Skript in eurem Google-Konto. Kostenlos, etwa 100 Mails am Tag. Die Mails kommen von dieser Gmail-Adresse. Etwa 10 Minuten.' },
];
/** Postfächer mit bekannten Servern (Angaben aus den Hilfeseiten der Anbieter). lock: Absender = Benutzername. */
const SMTP_PRESETS = {
  gmx: { name: 'GMX', host: 'mail.gmx.net', port: 587, security: 'starttls', lock: true, user: 'deine GMX-Adresse (z. B. orga@gmx.de)', pass: 'dein GMX-Passwort',
    steps: ['Bei GMX einloggen › E-Mail › Einstellungen › „POP3/IMAP Abruf“ › Haken bei „POP3 und IMAP Zugriff erlauben“ setzen und speichern. Ohne diesen Haken lehnt GMX die Anmeldung ab.'],
    links: [['GMX-Hilfe: POP3/IMAP freischalten', 'https://hilfe.gmx.net/pop-imap/index.html']] },
  webde: { name: 'WEB.DE', host: 'smtp.web.de', port: 587, security: 'starttls', lock: true, user: 'deine WEB.DE-Adresse', pass: 'dein WEB.DE-Passwort',
    steps: ['Bei WEB.DE einloggen › E-Mail › Einstellungen › „POP3/IMAP Abruf“ › Haken bei „POP3 und IMAP Zugriff erlauben“ setzen und speichern. Ohne diesen Haken lehnt WEB.DE die Anmeldung ab.'],
    links: [['WEB.DE-Hilfe: POP3/IMAP freischalten', 'https://hilfe.web.de/pop-imap/index.html']] },
  tonline: { name: 'T-Online (Telekom)', host: 'securesmtp.t-online.de', port: 465, security: 'tls', lock: true, user: 'deine T-Online-Adresse', pass: 'das „Passwort für E-Mail-Programme“',
    steps: ['Lege im Telekom-Kundencenter ein „Passwort für E-Mail-Programme“ an. Das ist ein eigenes Passwort, nicht das normale Login-Passwort.'],
    links: [['Telekom-Hilfe: E-Mail-Server', 'https://www.telekom.de/hilfe/festnetz-internet-tv/e-mail/e-mail-server-e-mail-protokolle-und-e-mail-einrichtung/wichtige-server-der-telekom']] },
  gmail: { name: 'Gmail', host: 'smtp.gmail.com', port: 465, security: 'tls', lock: true, perDay: 400, user: 'deine Gmail-Adresse', pass: 'ein App-Passwort (16 Zeichen)',
    steps: ['Im Google-Konto die „Bestätigung in zwei Schritten“ einschalten (ohne sie gibt es keine App-Passwörter).', 'Unter myaccount.google.com/apppasswords ein App-Passwort anlegen (Name z. B. „Con-Verwaltung“) und die 16 Zeichen kopieren. Das normale Gmail-Passwort funktioniert hier nicht.'],
    links: [['App-Passwort anlegen (nach der Anmeldung)', 'https://myaccount.google.com/apppasswords'], ['Google-Hilfe zu App-Passwörtern', 'https://support.google.com/accounts/answer/185833?hl=de']] },
  posteo: { name: 'Posteo', host: 'posteo.de', port: 465, security: 'tls', lock: true, user: 'deine Posteo-Adresse', pass: 'dein Posteo-Passwort',
    steps: [], links: [['Posteo-Hilfe: Mailprogramm einrichten', 'https://posteo.de/hilfe/wie-richte-ich-posteo-in-einem-mailprogramm-ein-pop3-imap-und-smtp']] },
  proton: { name: 'Proton Mail', host: 'smtp.protonmail.ch', port: 587, security: 'starttls', lock: true, user: 'deine Adresse mit eigener Domain (z. B. orga@eure-con.de)', pass: 'das SMTP-Token von Proton',
    steps: ['Du brauchst einen bezahlten Proton-Tarif und eine Adresse mit eigener Domain, z. B. orga@eure-con.de. Mit einer Adresse von Proton selbst (z. B. @proton.me) geht es nicht.',
      'Im Browser bei Proton Mail einloggen › Einstellungen › „Alle Einstellungen“ › „IMAP/SMTP“ › „SMTP-Token“ › „Token generieren“. Als Namen z. B. „Con-Verwaltung“ eintragen und die Adresse wählen, von der die Mails kommen sollen.',
      'Das Token gleich kopieren, Proton zeigt es nur einmal. Es gehört unten ins Feld „Passwort“. Dein normales Proton-Passwort funktioniert hier nicht.',
      'Proton ist nicht für Massenmails gedacht und begrenzt sie je nach Konto. Für viele Einladungen und Rundmails ist ein Versanddienst wie Brevo die bessere Wahl.'],
    links: [['Proton-Hilfe: SMTP-Token anlegen', 'https://proton.me/de/support/smtp-submission'], ['Proton-Hilfe: Versandgrenzen', 'https://proton.me/de/support/email-sending-limits']] },
  other: { name: 'Anderer Anbieter', host: '', port: 465, security: 'tls', lock: false, user: 'Benutzername (meist die E-Mail-Adresse)', pass: 'Passwort des Postfachs',
    steps: ['Die Daten stehen in der Hilfe deines Anbieters unter „SMTP“, „Postausgangsserver“ oder „E-Mail-Programm einrichten“, z. B. IONOS: smtp.ionos.de, STRATO: smtp.strato.de, mailbox.org: smtp.mailbox.org. Port 465 heißt „SSL/TLS“, Port 587 heißt „STARTTLS“.'],
    links: [] },
};
const SERVICE_GUIDES = {
  brevo: { name: 'Brevo', steps: [
    ['Konto anlegen', 'Unter ', ['brevo.com', 'https://www.brevo.com/de/'], ' kostenlos registrieren (Gratis-Tarif reicht). Brevo prüft neue Konten kurz, bevor sie versenden dürfen.'],
    ['Absender bestätigen', 'In Brevo oben rechts beim Konto › „Absender, Domains & dedizierte IPs“ › „Absender“ › „Absender hinzufügen“: Name und Adresse eintragen (z. B. orga@eure-con.de) und den Link in der Bestätigungsmail anklicken. Mit eigener Domain dort zusätzlich die Domain „authentifizieren“. Dann landen weniger Mails im Spam.'],
    ['API-Schlüssel erzeugen', 'In Brevo unter ', ['SMTP & API › API-Schlüssel', 'https://app.brevo.com/settings/keys/api'], ' (nach der Anmeldung) › „Einen neuen API-Schlüssel generieren“, Name z. B. „Con-Verwaltung“, den Schlüssel (beginnt mit xkeysib-) gleich kopieren. Er wird nur einmal angezeigt.'],
  ], help: ['Brevo-Hilfe', 'https://help.brevo.com/hc/de'] },
  mailjet: { name: 'Mailjet', steps: [
    ['Konto anlegen', 'Unter ', ['mailjet.com', 'https://www.mailjet.com/de/'], ' kostenlos registrieren (Gratis-Tarif). Die Adresse, mit der du dich registrierst, ist meist gleich als Absender bestätigt.'],
    ['Weitere Absender (falls nötig)', 'Unter ', ['Absenderadressen & Domains', 'https://app.mailjet.com/account/sender'], ' (nach der Anmeldung) eine andere Adresse hinzufügen und per Mail bestätigen.'],
    ['API-Schlüssel kopieren', 'Unter ', ['API-Schlüssel', 'https://app.mailjet.com/account/apikeys'], ' (nach der Anmeldung) stehen der „API-Schlüssel“ und der „geheime Schlüssel“ (Secret Key). Beide brauchst du unten.'],
  ], help: ['Mailjet-Hilfe', 'https://documentation.mailjet.com/hc/de'] },
  mailgun: { name: 'Mailgun', steps: [
    ['Konto anlegen', 'Unter ', ['mailgun.com', 'https://www.mailgun.com/'], ' registrieren (Gratis-Tarif). Mailgun kann je nach Konto eine Kreditkarte verlangen, bevor an beliebige Adressen versendet wird.'],
    ['Domain hinzufügen (Region EU)', 'Unter „Sending“ › „Domains“ › „Add new domain“ eine Unterdomain eurer Website eintragen (z. B. mg.eure-con.de) und als Region „EU“ wählen. Mailgun zeigt dann DNS-Einträge (SPF, DKIM, MX), die bei eurem Domain-Anbieter eingetragen werden müssen; danach „Verify“. ', ['Anleitung: Domains', 'https://documentation.mailgun.com/docs/mailgun/user-manual/domains']],
    ['API-Schlüssel', 'Unter ', ['API-Sicherheit (EU-Konto)', 'https://app.eu.mailgun.com/settings/api_security'], ' (nach der Anmeldung) einen API-Schlüssel erzeugen und kopieren. ', ['Anleitung: API-Schlüssel', 'https://documentation.mailgun.com/docs/mailgun/api-reference/authentication']],
  ], help: ['Mailgun-Dokumentation', 'https://documentation.mailgun.com/'] },
};
const KIND_NAME = { appsscript: 'Google-Konto (Apps Script)', smtp: 'Eigenes Postfach (SMTP)', brevo: 'Brevo', mailjet: 'Mailjet', mailgun: 'Mailgun' };
/** Worüber die Mails laufen, für Menschen: beim eigenen Postfach der Anbieter („GMX“, eigener Name, sonst der Server). */
const mailName = c => c.kind !== 'smtp' ? KIND_NAME[c.kind] || 'E-Mail' : (c.preset !== 'other' && SMTP_PRESETS[c.preset] ? SMTP_PRESETS[c.preset].name : c.label || c.host) || KIND_NAME.smtp; // i18n-ok: Kennungen

async function renderMailSetup(main) {
  if (!adminToken) { location.hash = '#/'; return; }
  const field = 'width:100%;min-height:44px;border-radius:12px;border:1px solid var(--border-strong);background:var(--field);color:var(--text);padding:8px 12px;font-size:16px';
  const inp = (ph, type, val) => el('input', { type: type || 'text', placeholder: ph, autocomplete: 'off', style: field, value: val ?? '' });
  const gen = () => { const a = new Uint8Array(24); crypto.getRandomValues(a); return btoa(String.fromCharCode(...a)).replace(/[+/=]/g, '').slice(0, 32); };
  const b = (t, cls, fn) => el('button', { class: 'btn btn-sm ' + cls, type: 'button', text: t, onclick: fn });
  const a = (text, href) => el('a', { href, target: '_blank', rel: 'noopener', text });
  const p = (...kids) => el('p', { class: 'help', style: 'margin:0' }, ...kids.map(k => Array.isArray(k) ? a(k[0], k[1]) : k));
  const lbl = (text, input, hint) => el('label', { style: 'display:grid;gap:4px' }, el('b', { style: 'font-size:14px', text }), input, hint ? el('span', { class: 'help', style: 'margin:0', text: hint }) : null);
  const step = (n, title, ...kids) => el('div', { class: 'card', style: 'display:grid;gap:8px' }, el('h3', { id: 'mail-step' + n, tabindex: '-1', style: 'margin:0;font-size:16px;outline:0', text: n + ' · ' + title }), ...kids);
  let cur = {};
  try { cur = await api('admin/mail'); } catch { /* unten Hinweis */ }
  const defaults = cur.perDayDefaults || { appsscript: 90, smtp: 100, brevo: 300, mailjet: 200, mailgun: 100 };
  // Formularstand: aus der gespeicherten Einstellung, sonst leer
  const f = { kind: cur.configured ? cur.kind : '', preset: cur.preset || 'gmx', host: cur.host || '', port: cur.port || 587, security: cur.security || 'starttls', user: cur.user || '', label: cur.label || '',
    from: cur.from || '', fromName: cur.fromName || '', apiKey: cur.apiKey || '', domain: cur.domain || '', region: cur.region || 'eu', url: cur.url || '', perDay: cur.perDay || null, secret: '' };
  // Ein kopierter, noch nicht gespeicherter Schlüssel bleibt erhalten (auch nach Neuladen) – sonst hätte das Skript einen anderen als die App
  const PENDING = 'cv.relaySecret', pending = sessionStorage.getItem(PENDING);
  const hasRelay = () => !!cur.configured && cur.kind === 'appsscript';
  let perDayTouched = !!cur.configured, lastTested = '', template = '', appsSecret = pending || gen(), appsSecretNew = !hasRelay() || !!pending;
  // Schon eingerichtet: Der Server merkt sich den kopierten Schlüssel und übernimmt ihn, sobald das Skript ihn verlangt – Speichern ist dafür nicht nötig
  const useNewSecret = async () => { appsSecretNew = true; sessionStorage.setItem(PENDING, appsSecret); if (hasRelay()) await api('admin/mail/schluessel', { secret: appsSecret }).catch(x => toast(x.message, 6000)); };
  /** Google-Skript: Antwortet es, und passt der Schlüssel? Verschickt nichts. */
  let relay = null; // null: noch nicht geprüft; sonst { checked, ok, attachments, error }
  const relayBox = el('div', { role: 'status' });
  const drawRelay = () => {
    const r = relay; if (!r || !hasRelay() || (r !== 'laeuft' && !r.checked)) { relayBox.replaceChildren(); return; } // i18n-ok: Zustand
    if (r === 'laeuft') { relayBox.replaceChildren(el('p', { class: 'help', style: 'margin:0', text: 'Verbindung zum Google-Skript wird geprüft …' })); return; } // i18n-ok: Zustand
    relayBox.replaceChildren(el('div', { class: r.ok ? 'note' : 'warn' }, el('b', { text: r.ok ? '✓ Die Verbindung zum Google-Skript steht.' : 'Das Google-Skript nimmt gerade keine Mails an.' }),
      el('div', { text: !r.ok ? r.error : r.attachments ? 'Mails gehen raus.' : 'Mails gehen raus, aber ohne Anhänge: Im Skript steckt noch eine ältere Fassung. Kopiere den Code unten und ersetze ihn im Skript.' })));
  };
  const checkRelay = async () => {
    if (!hasRelay() || relay === 'laeuft') return; // i18n-ok: Zustand
    relay = 'laeuft'; drawRelay(); // i18n-ok: Zustand
    const shortest = new Promise(done => setTimeout(done, 500));
    try { relay = await api('admin/mail/pruefen', {}); } catch (x) { relay = { checked: true, ok: false, error: x.message }; }
    await shortest;
    if (relay.ok && appsSecretNew) { appsSecretNew = false; sessionStorage.removeItem(PENDING); appsSecret = gen(); draw(); }
    drawRelay();
  };
  try { template = await (await fetch('/mail-relay.gs', { cache: 'no-store' })).text(); } catch { /* Hinweis im Schritt */ }
  const defaultPerDay = () => f.kind === 'smtp' ? (SMTP_PRESETS[f.preset]?.perDay || defaults.smtp) : defaults[f.kind] || 90;
  /** Was gespeichert bzw. getestet wird (leeres Passwort/Schlüssel = gespeicherten behalten). */
  const payload = () => {
    const per = String(f.perDay ?? '').trim() === '' ? defaultPerDay() : Number(f.perDay); // 0 nicht still ersetzen: das meldet der Server
    if (f.kind === 'appsscript') return { kind: 'appsscript', url: f.url.trim(), secret: appsSecretNew ? appsSecret : '', perDay: per };
    const base = { kind: f.kind, from: f.from.trim(), fromName: f.fromName.trim(), secret: f.secret, perDay: per };
    if (f.kind === 'smtp') return { ...base, preset: f.preset, host: f.host.trim(), port: Number(f.port), security: f.security, user: f.user.trim(), label: f.preset === 'other' ? f.label.trim() : '' };
    if (f.kind === 'mailjet') return { ...base, apiKey: f.apiKey.trim() };
    if (f.kind === 'mailgun') return { ...base, domain: f.domain.trim(), region: f.region };
    return base;
  };
  const tested = body => JSON.stringify({ ...body, label: '' }); // der Name des Anbieters ändert am Versand nichts
  const wrap = el('div', { style: 'display:grid;gap:14px' });
  main.replaceChildren(...[wizBackLink(el)].filter(Boolean), wrap);
  function draw() {
    const err = el('div', { class: 'err', role: 'alert' });
    const status = cur.configured
      ? el('div', { class: 'note' }, el('b', { text: '✓ Zurzeit eingerichtet: ' + mailName(cur) }),
        el('span', { text: (cur.from ? ' · Absender ' + cur.from : '') + ' · höchstens ' + cur.perDay + ' am Tag. Bis du unten speicherst, bleibt alles, wie es ist.' }))
      : el('p', { class: 'help', style: 'margin:0', text: 'Noch nicht eingerichtet. Ohne E-Mail-Versand gehen keine Anmeldebestätigungen, Zusagen, Rundmails, Einladungen oder „PIN vergessen“-Links raus.' });
    // 1) Weg wählen
    const ways = el('div', { style: 'display:grid;gap:8px' }, MAIL_WAYS.map(w => el('div', { class: 'card', style: 'display:grid;gap:10px;padding:12px;' + (f.kind === w.kind ? 'outline:2px solid var(--brand)' : '') }, el('label', { style: 'display:flex;gap:12px;align-items:flex-start;cursor:pointer' },
      el('input', { type: 'radio', name: 'mailway', checked: f.kind === w.kind, style: 'margin-top:4px;width:20px;height:20px;flex:none', onchange: () => {
        pickWay(w.kind); draw(); } }),
      el('span', { style: 'display:grid;gap:2px' }, el('b', { text: w.title }), el('span', { class: 'help', style: 'margin:0', text: w.sub }))),
      // Postfach: Anbieter gleich hier zeigen – in der Liste von Schritt 2 allein übersieht man sie
      w.kind === 'smtp' ? el('div', { class: 'mail-pv', role: 'group', 'aria-labelledby': 'mail-pv-t' }, el('b', { id: 'mail-pv-t', text: 'Welcher Anbieter?' }), Object.entries(SMTP_PRESETS).map(([k, q]) => el('button', { class: 'btn btn-sm ' + (f.kind === 'smtp' && f.preset === k ? 'btn-primary' : 'btn-ghost'), type: 'button', 'aria-pressed': String(f.kind === 'smtp' && f.preset === k), text: q.name,
        onclick: () => { if (f.kind !== 'smtp') pickWay('smtp'); pickPreset(k); draw(); const h = document.getElementById('mail-step2'); if (h) { h.focus({ preventScroll: true }); h.scrollIntoView({ block: 'center', behavior: window.CV.scrollBehavior() }); } } }))) : null)));
    const nodes = [
      el('div', null, el('a', { href: '#/', class: 'btn btn-ghost btn-sm', text: '‹ Zur Übersicht' })),
      el('h2', { style: 'margin:0', text: 'E-Mail-Versand' }), status, relayBox,
      step(1, 'Womit sollen die Mails verschickt werden?', ways,
        p('Nicht sicher? Mit einem vorhandenen Postfach (GMX, WEB.DE …) geht es am schnellsten. Für viele Mails (Rundmails, Einladungen) ist ein Versanddienst wie Brevo zuverlässiger.')),
    ];
    if (f.kind) nodes.push(...guide(err), limitStep(), testStep(err));
    wrap.replaceChildren(...nodes);
  }
  const pickWay = kind => { f.kind = kind; f.secret = ''; if (!perDayTouched || cur.kind !== kind) { f.perDay = defaultPerDay(); perDayTouched = false; } };
  const pickPreset = key => {
    f.preset = key; const q = SMTP_PRESETS[key];
    if (q.host || key === 'other') { f.host = q.host; f.port = q.port; f.security = q.security; }
    if (q.lock) f.from = f.user.trim();
    if (!perDayTouched) f.perDay = defaultPerDay();
  };
  /** Anleitung und Eingaben je nach Weg. */
  function guide(err) {
    const bind = (key, input) => { input.addEventListener('input', () => { f[key] = input.value; if (key === 'user' && SMTP_PRESETS[f.preset]?.lock) { f.from = input.value.trim(); const fr = document.getElementById('mail-from'); if (fr) fr.value = f.from; } }); return input; };
    const nameAndFrom = (lockFrom) => [
      lbl('Absendername', bind('fromName', inp('z. B. Orga Würfelcon', 'text', f.fromName)), 'So steht es im Posteingang der Empfänger.'),
      lbl('Absenderadresse', (() => { const i = bind('from', inp('orga@eure-con.de', 'email', f.from)); i.id = 'mail-from'; if (lockFrom) { i.readOnly = true; i.style.opacity = '.75'; } return i; })(),
        lockFrom ? 'Gleich deiner Adresse beim Anbieter. Eine andere Absenderadresse lehnt der Anbieter ab.' : f.kind === 'smtp' ? 'Muss zum Postfach passen, sonst lehnt der Server ab.' : 'Diese Adresse muss beim Anbieter bestätigt sein.'),
    ];
    // „gespeichert“ nur, solange Server/Benutzer bzw. Schlüssel/Domain wie gespeichert sind (sonst neu eingeben)
    const sameTarget = cur.configured && cur.kind === f.kind && cur.hasSecret && (f.kind === 'smtp' ? cur.host === f.host && Number(cur.port) === Number(f.port) && cur.user === f.user
      : f.kind === 'mailjet' ? cur.apiKey === f.apiKey : f.kind === 'mailgun' ? cur.domain === f.domain : true);
    const secretInput = (label, ph) => lbl(label, bind('secret', inp(sameTarget ? '•••••••• (gespeichert, leer lassen, um es zu behalten)' : ph, 'password', f.secret)),
      cur.configured && cur.kind === f.kind && cur.hasSecret && !sameTarget ? 'Server, Benutzer oder Schlüssel geändert. Bitte gib es neu ein.' : null);
    if (f.kind === 'appsscript') return appsScriptSteps(err);
    if (f.kind === 'smtp') {
      const pr = SMTP_PRESETS[f.preset] || SMTP_PRESETS.other;
      const sel = el('select', { style: field, onchange: e => { pickPreset(e.target.value); draw(); } }, Object.entries(SMTP_PRESETS).map(([k, q]) => el('option', { value: k, selected: f.preset === k ? true : null, text: q.name })));
      if (!f.host && pr.host) { f.host = pr.host; f.port = pr.port; f.security = pr.security; }
      const port = el('select', { style: field, onchange: e => { f.port = Number(e.target.value); f.security = f.port === 465 ? 'tls' : 'starttls'; } },
        [[465, '465 · SSL/TLS'], [587, '587 · STARTTLS']].map(([v, t]) => el('option', { value: v, selected: Number(f.port) === v ? true : null, text: t })));
      return [
        step(2, 'Postfach vorbereiten', lbl('Anbieter', sel), ...pr.steps.map(t => p(t)), pr.links.length ? p(...pr.links.flatMap((l, i) => [i ? ' · ' : '', l])) : null,
          pr.steps.length ? null : p('Hier ist nichts vorzubereiten. Weiter mit Schritt 3.')),
        step(3, 'Zugangsdaten eintragen',
          f.preset === 'other' ? lbl('Name des Anbieters', (() => { const i = bind('label', inp('z. B. IONOS', 'text', f.label)); i.maxLength = 40; return i; })(), 'Freiwillig, nur zur Übersicht: So siehst du später, über wen die Mails laufen.') : null,
          lbl('Postausgangsserver (SMTP)', bind('host', inp('z. B. smtp.example.de', 'text', f.host)), f.preset === 'other' ? null : 'Für ' + pr.name + ' schon eingetragen.'),
          lbl('Port und Verschlüsselung', port, 'Port 25 geht nicht (sperrt Cloudflare).'),
          lbl('Benutzername', bind('user', inp(pr.user, 'email', f.user))),
          secretInput('Passwort', pr.pass),
          ...nameAndFrom(pr.lock),
          p('Das Passwort wird verschlüsselt gespeichert und nie wieder angezeigt.')),
      ];
    }
    const g = SERVICE_GUIDES[f.kind];
    const fields = f.kind === 'brevo' ? [secretInput('API-Schlüssel', 'xkeysib-…')]
      : f.kind === 'mailjet' ? [lbl('API-Schlüssel (API Key)', bind('apiKey', inp('z. B. 8f3a…', 'text', f.apiKey))), secretInput('Geheimer Schlüssel (Secret Key)', 'z. B. 2c9e…')]
      : [lbl('Versand-Domain', bind('domain', inp('z. B. mg.eure-con.de', 'text', f.domain)), 'Genau wie in Mailgun unter „Domains“.'),
        lbl('Region', el('select', { style: field, onchange: e => { f.region = e.target.value; } }, [['eu', 'EU (empfohlen)'], ['us', 'USA']].map(([v, t]) => el('option', { value: v, selected: f.region === v ? true : null, text: t }))), 'So wie beim Anlegen der Domain gewählt.'),
        secretInput('API-Schlüssel', 'z. B. key-…')];
    return [
      step(2, 'Bei ' + g.name + ' einrichten', ...g.steps.map(([t, ...rest]) => el('div', { style: 'display:grid;gap:2px' }, el('b', { style: 'font-size:14px', text: t }), p(...rest))), p('Weitere Fragen: ', g.help)),
      step(3, 'Hier eintragen', ...fields, ...nameAndFrom(false), p('Schlüssel werden verschlüsselt gespeichert und nie wieder angezeigt.')),
    ];
  }
  /** Google Apps Script: wie bisher Code kopieren, bereitstellen, URL eintragen. */
  function appsScriptSteps(err) {
    const code = el('textarea', { readonly: true, wrap: 'off', spellcheck: 'false', 'aria-label': 'Code für Google Apps Script', style: 'white-space:pre;overflow:auto;width:100%;min-height:200px;font:12.5px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;border-radius:12px;border:1px solid var(--border-strong);background:var(--surface-2);color:var(--text);padding:10px' });
    const fill = () => { code.value = template.replace("'HIER-DEN-GEHEIMEN-SCHLUESSEL-EINTRAGEN'", "'" + appsSecret + "'"); };
    fill();
    code.addEventListener('copy', useNewSecret); // auch von Hand markiert und kopiert
    const url = inp('https://script.google.com/macros/s/…/exec', 'text', f.url); url.addEventListener('input', () => { f.url = url.value; });
    return [
      step(2, 'Code kopieren',
        hasRelay() ? el('div', { role: 'note', style: 'background:var(--gold-soft);border-radius:12px;padding:10px 14px;font-size:14px;line-height:1.45', text: 'Schon eingerichtet. Zum Aktualisieren: Code kopieren, im Skript ersetzen und dort als neue Version bereitstellen. Danach in Schritt 3 auf „Verbindung prüfen“ tippen. Speichern musst du nichts.' })
          : p('Dieser Code enthält deinen persönlichen Schlüssel. Er bleibt nur in diesem Fenster. Gib ihn nicht weiter.'),
        template ? code : p('Der Code ließ sich nicht laden. Bitte die Seite neu laden.'),
        el('div', { class: 'row', style: 'justify-content:flex-start' },
          b('Code kopieren', 'btn-primary', async () => { const text = code.value; if (await window.CV.copy(text)) { toast('Code kopiert.'); } else { code.select(); toast('Bitte markierten Code kopieren.'); } await useNewSecret(); }),
          b('Neuen Schlüssel erzeugen', 'btn-ghost', () => { appsSecret = gen(); useNewSecret(); fill(); toast('Neuer Schlüssel. Bitte kopiere den Code erneut.'); }))),
      step(3, 'In Google Apps Script einfügen und bereitstellen',
        p('Mit dem Google-Konto ', ['script.google.com/create', 'https://script.google.com/create'], ' öffnen. Das legt ein neues Projekt an. Oben links den Namen anklicken und z. B. „Con-Verwaltung Mail“ nennen.'),
        p('Im Editor alles markieren und löschen, den kopierten Code einfügen und speichern (Disketten-Symbol oder Strg+S).'),
        hasRelay() ? p('Gibt es das Skript schon: „Bereitstellen“ › „Bereitstellungen verwalten“ › Stift-Symbol › Version „Neue Version“. Dann bleibt die Web-App-URL gleich.') : null,
        hasRelay() ? el('div', { class: 'row', style: 'justify-content:flex-start' }, b('Verbindung prüfen', 'btn-soft', () => { checkRelay().then(() => relayBox.scrollIntoView({ block: 'center' })); })) : null,
        p('Oben rechts „Bereitstellen“ › „Neue Bereitstellung“. Beim Zahnrad neben „Typ auswählen“ „Web-App“ wählen. „Ausführen als: Ich“ und „Wer hat Zugriff: Jeder“ einstellen › „Bereitstellen“.'),
        p('Google fragt einmal nach Berechtigungen: „Zugriff autorisieren“, Konto wählen. Erscheint „Google hat diese App nicht überprüft“: „Erweitert“ › „Zu Con-Verwaltung Mail wechseln (unsicher)“ (das ist dein eigenes Skript) und „Zulassen“.'),
        p('Zum Schluss die Web-App-URL kopieren (sie endet auf /exec).')),
      step(4, 'Web-App-URL eintragen', lbl('Web-App-URL', url), p('Nach jeder Änderung am Skript braucht es eine neue Bereitstellung („Bereitstellungen verwalten“ › Version „Neu“).')),
    ];
  }
  function limitStep() {
    const n = f.kind === 'appsscript' ? 5 : 4, per = inp('', 'number', f.perDay || defaultPerDay());
    per.min = 1; per.max = 5000; per.addEventListener('input', () => { f.perDay = per.value; perDayTouched = true; });
    const preset = f.kind === 'smtp' ? (f.preset !== 'other' && SMTP_PRESETS[f.preset]?.name || f.label.trim() || 'dein Postfach') : KIND_NAME[f.kind];
    return step(n, 'Wie viele Mails am Tag?', lbl('Höchstens so viele Mails am Tag', per,
      'Vorschlag für ' + preset + ': ' + defaultPerDay() + (f.kind === 'smtp' ? ' (die Grenzen der Postfach-Anbieter sind meist nicht veröffentlicht, also lieber vorsichtig)' : f.kind === 'appsscript' ? ' (Google erlaubt mit einem normalen Konto etwa 100 Mails am Tag)' : ' (Gratis-Tarif laut Anbieter, Stand Dezember 2026; bitte beim Anbieter prüfen)') + '. Darüber warten Rundmails und Einladungen bis zum nächsten Tag; ein Teil bleibt immer für Bestätigungen und Zusagen frei.'),
      b('Vorschlag übernehmen', 'btn-ghost', () => { f.perDay = defaultPerDay(); perDayTouched = false; per.value = f.perDay; }));
  }
  function testStep(err) {
    const n = f.kind === 'appsscript' ? 6 : 5, to = inp('Deine E-Mail-Adresse für den Test', 'email');
    return step(n, 'Testen und speichern',
      p('Schicke erst eine Testmail. Wenn sie ankommt, speichere. Bis dahin bleibt der bisherige Versand, wie er ist.'),
      err,
      el('div', { class: 'row', style: 'justify-content:flex-start' }, to, b('Testmail senden', 'btn-soft', async e => {
        err.textContent = ''; e.target.disabled = true;
        try { const body = payload(); await api('admin/mail/test', { to: to.value.trim(), candidate: body }); lastTested = tested(body); toast('Testmail verschickt. Bitte prüfe Posteingang (und Spam-Ordner). Kommt sie an: Speichern.', 7000); }
        catch (x) { err.textContent = x.message; } finally { e.target.disabled = false; }
      })),
      el('div', { class: 'row', style: 'justify-content:flex-start' },
        b('Speichern', 'btn-primary', async () => {
          err.textContent = '';
          const body = payload();
          if (tested(body) !== lastTested && !confirm('Mit diesen Angaben wurde noch keine Testmail verschickt. Trotzdem speichern?\n\nKlappt der Versand nicht, gehen Anmeldebestätigungen und Zusagen nicht raus.')) return;
          try { const r = await api('admin/mail', body); toast(r.perDay === 1 ? 'Gespeichert. Versand über ' + mailName(body) + ', höchstens eine Mail am Tag.' : 'Gespeichert. Versand über ' + mailName(body) + ', höchstens ' + r.perDay + ' Mails am Tag.', 6000); cur = await api('admin/mail'); perDayTouched = true; appsSecretNew = false; sessionStorage.removeItem(PENDING); f.secret = ''; relay = null; drawRelay(); draw(); }
          catch (x) { err.textContent = x.message; }
        }),
        cur.configured ? b('E-Mail-Versand ausschalten', 'btn-ghost', async () => {
          if (!confirm('E-Mail-Versand ausschalten? Dann gehen keine Bestätigungen, Zusagen, Rundmails und Einladungen mehr raus.')) return;
          try { await api('admin/mail', { off: true }); cur = await api('admin/mail'); toast('E-Mail-Versand ausgeschaltet.'); draw(); } catch (x) { err.textContent = x.message; }
        }) : null));
  }
  if (!f.kind) f.perDay = null;
  draw();
  if (hasRelay()) { if (pending) await useNewSecret(); await checkRelay(); }
}

/* ---------- Neue Con (Admin) ---------- */
// Termin „JJJJ-MM-TT“ oder „JJJJ-MM-TT HH:MM“ für die Vorschau
const stampTxt = v => dayTxt(v.slice(0, 10)) + (EN ? ' ' : '') + v.slice(0, 4) + (v.length > 10 ? (EN ? ', ' : ', ') + v.slice(11) + (EN ? '' : ' Uhr') : '');
/** Werkzeuge für den Einrichtungsassistenten (assistent.js) */
const KIT = () => ({ el, api, toast, leave: () => leave.ask(), conFields, landCard, langCard, themeCard, tfaSetup, rangeTxt, stampTxt,
  token: () => adminToken, demo: () => demoAdmin, status: () => status || {}, cons: () => cons, rerender: route });
let wizard = null;
const WIZARD = () => wizard || (wizard = setupWizard(KIT()));

/* ---------- Seite einer Con ---------- */
function renderCon(main, slug) {
  const c = cons.find(x => x.slug === slug);
  if (!c) { main.replaceChildren(el('div', { class: 'card empty' }, el('div', { class: 'big', text: '🔍' }), el('p', { text: 'Diese Con gibt es nicht (oder sie ist noch ein Entwurf).' }), el('a', { class: 'btn btn-soft', href: '#/', text: 'Zur Übersicht' }))); return; }
  document.title = c.name + ' · Con-Verwaltung';
  main.replaceChildren(el('div', { class: 'card narrow' },
    el('h2', { style: 'margin-top:0', text: c.name }), c.subtitle ? el('p', { class: 'help', text: c.subtitle }) : null,
    el('p', { text: rangeTxt(c) + ' · Beginn ' + c.startTime + ' Uhr, Ende ' + c.endTime + ' Uhr' }),
    el('p', { class: 'note', text: 'Die Spieltisch-Pinnwand für diese Con kommt mit dem nächsten Ausbauschritt.' }),
    el('a', { class: 'btn btn-soft', href: '#/', text: 'Zur Übersicht' })));
}

/* ---------- Admin ---------- */
function syncAdminBtn() {
  const b = $('admin-btn');
  b.hidden = !status || !status.setupDone;
  b.textContent = adminToken ? 'Abmelden' : 'Admin';
  const sb = $('settings-btn'); if (!sb) return; // fehlt bei alter, zwischengespeicherter index.html
  sb.hidden = !adminToken || !status || !status.setupDone;
  // In den Einstellungen führt derselbe Knopf zurück: zu allen Cons, am Handy aus einem Bereich erst zur Liste der Einstellungen
  const m = location.hash.match(/^#\/einstellungen(\/.+)?$/), up = m && m[1] && small.matches;
  document.body.classList.toggle('in-set', !!m && !!adminToken);
  sb.dataset.icon ??= sb.innerHTML;
  sb.classList.toggle('up', !!up); // mit der Leiste oben (leiste.js) bleibt hier nur „‹ Alle Einstellungen“
  sb.setAttribute('href', m && !up ? '#/' : '#/einstellungen');
  if (m) sb.replaceChildren(el('span', { text: up ? '‹ Alle Einstellungen' : '‹ Alle Cons' })); else sb.innerHTML = sb.dataset.icon;
}
const small = matchMedia('(max-width:760px)');
small.addEventListener('change', () => syncAdminBtn());
function logout(expired) {
  if (adminToken && !expired) api('admin/logout', {}).catch(() => {});
  adminToken = ''; store.set(KEY_ADMIN, '');
  toast(expired ? 'Die Anmeldung ist abgelaufen. Bitte neu anmelden.' : 'Abgemeldet.');
  load();
}
$('admin-btn').addEventListener('click', () => {
  if (adminToken) return logout();
  $('login-err').textContent = ''; $('login-pw').value = ''; $('login-code').value = ''; $('login-code-f').hidden = true;
  $('login-user').value = store.get(KEY_USER); $('login-dlg').showModal(); ($('login-user').value ? $('login-pw') : $('login-user')).focus();
});
$('login-form').addEventListener('submit', async ev => {
  ev.preventDefault();
  if (!$('login-pw').value) { $('login-err').textContent = 'Bitte das Passwort eingeben.'; return $('login-pw').focus(); }
  const b = ev.submitter || $('login-form').querySelector('[type=submit]'); b.disabled = true;
  try {
    const r = await api('admin/login', { username: $('login-user').value.trim() || undefined, password: $('login-pw').value, code: $('login-code').value.trim() || undefined });
    if (r.need2fa) { $('login-code-f').hidden = false; $('login-err').textContent = ''; $('login-code').focus(); return; }
    adminToken = r.token; store.set(KEY_ADMIN, adminToken); store.set(KEY_USER, r.username || ''); $('login-dlg').close();
    toast(r.recovered ? 'Angemeldet mit dem Wiederherstellungscode. Die Zwei-Faktor-Anmeldung ist jetzt aus. Bitte richte sie auf der Startseite unter Einstellungen › Zugang & Konten › Dein Admin-Zugang neu ein.' : 'Angemeldet.'); await load();
  } catch (e) { $('login-err').textContent = e.message; }
  finally { b.disabled = false; }
});
$('login-forgot').addEventListener('click', () => $('login-dlg').close());
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));

/* ---------- Passwort vergessen: neu setzen mit dem Einrichtungscode ---------- */
function renderReset(main) {
  const err = el('div', { class: 'err', role: 'alert' });
  const code = el('input', { type: 'password', id: 'r-code', autocomplete: 'off', required: true });
  const pw = el('input', { type: 'password', id: 'r-pw', autocomplete: 'new-password', required: true });
  const pw2 = el('input', { type: 'password', id: 'r-pw2', autocomplete: 'new-password', required: true });
  const go = el('button', { class: 'btn btn-primary', type: 'submit', text: 'Neues Passwort speichern' });
  const form = el('form', { class: 'card', novalidate: true },
    el('h2', { style: 'margin:0', text: 'Admin-Passwort vergessen' }),
    el('p', { class: 'help', text: 'Mit dem Einrichtungscode legst du ein neues Passwort für den Haupt-Admin fest (weitere Admins bekommen vom Haupt-Admin einen neuen Einladungslink). Den Code hast du beim Veröffentlichen gewählt (Secret „SETUP_CODE“ im Cloudflare-Konto). Eine eingeschaltete Zwei-Faktor-Anmeldung wird dabei ausgeschaltet, und alle Geräte werden abgemeldet.' }),
    status.resetPossible ? null : el('div', { class: 'err', text: 'Auf dieser Instanz ist kein Einrichtungscode hinterlegt. Bitte im Cloudflare-Dashboard beim Worker unter Einstellungen › Variablen und Secrets ein Secret „SETUP_CODE“ (mind. 12 Zeichen) anlegen.' }),
    err,
    el('div', { class: 'f' }, el('label', { for: 'r-code', text: 'Einrichtungscode' }), code),
    el('div', { class: 'f' }, el('label', { for: 'r-pw', text: 'Neues Admin-Passwort' }), pw, el('p', { class: 'help', text: 'Mindestens 10 Zeichen.' })),
    el('div', { class: 'f' }, el('label', { for: 'r-pw2', text: 'Passwort wiederholen' }), pw2),
    el('div', { class: 'row' }, el('a', { class: 'btn btn-ghost', href: '#/', text: 'Abbrechen' }), go));
  form.addEventListener('submit', async ev => {
    ev.preventDefault(); err.textContent = '';
    if (pw.value.length < 10) { err.textContent = 'Das Passwort braucht mindestens 10 Zeichen.'; return pw.focus(); }
    if (pw.value !== pw2.value) { err.textContent = 'Die beiden Passwörter sind verschieden.'; return pw2.focus(); }
    go.disabled = true;
    try {
      const r = await api('admin/reset', { setupCode: code.value, password: pw.value });
      adminToken = r.token; store.set(KEY_ADMIN, adminToken); store.set(KEY_USER, r.username || ''); toast('Neues Passwort gespeichert. Dein Benutzername: ' + r.username, 6000); location.hash = '#/'; await load();
    } catch (e) { err.textContent = e.message; }
    finally { go.disabled = false; }
  });
  main.replaceChildren(form); code.focus();
}

/* ---------- Einladung als Admin annehmen: eigenes Passwort festlegen ---------- */
async function renderInvite(main, token, gone) {
  main.replaceChildren(el('p', { class: 'help', text: 'Lädt …' }));
  let info;
  try { info = await api('admin/invite/check', { token }); if (gone()) return; }
  catch (e) {
    if (gone()) return;
    main.replaceChildren(el('div', { class: 'card', style: 'display:grid;gap:12px' }, el('h2', { style: 'margin:0', text: 'Einladung' }),
      el('div', { class: 'err', text: e.message }), el('div', { class: 'row', style: 'justify-content:flex-start' }, el('a', { class: 'btn btn-soft', href: '#/', text: 'Zur Startseite' }))));
    return;
  }
  const err = el('div', { class: 'err', role: 'alert' });
  const user = el('input', { type: 'text', id: 'i-user', value: info.username, readonly: true, autocomplete: 'username' });
  const pw = el('input', { type: 'password', id: 'i-pw', autocomplete: 'new-password', required: true });
  const pw2 = el('input', { type: 'password', id: 'i-pw2', autocomplete: 'new-password', required: true });
  const go = el('button', { class: 'btn btn-primary', type: 'submit', text: 'Zugang anlegen' });
  const other = adminToken ? el('div', { class: 'err', text: 'Auf diesem Gerät ist schon jemand als Admin angemeldet' + (store.get(KEY_USER) ? ' („' + store.get(KEY_USER) + '“)' : '') + '. Dieser Link ist für „' + info.username + '“. Wer ihn annimmt, ist danach hier als „' + info.username + '“ angemeldet.' }) : null;
  const until = new Date(info.expiresMs).toLocaleString((window.CV?.locale || 'de-DE'), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const form = el('form', { class: 'card', novalidate: true },
    el('h2', { style: 'margin:0', text: 'Admin-Zugang einrichten' }),
    el('p', { class: 'help', text: 'Du wurdest als Admin für „' + (info.instanceName || 'Con-Verwaltung') + '“ eingeladen. Lege dein eigenes Passwort fest, danach bist du angemeldet. Der Link gilt einmal, bis ' + until + ' Uhr.' }),
    other, err,
    el('div', { class: 'f' }, el('label', { for: 'i-user', text: 'Dein Benutzername' }), user, el('p', { class: 'help', text: 'Damit meldest du dich künftig an (später änderbar).' })),
    el('div', { class: 'f' }, el('label', { for: 'i-pw', text: 'Passwort' }), pw, el('p', { class: 'help', text: 'Mindestens 10 Zeichen.' })),
    el('div', { class: 'f' }, el('label', { for: 'i-pw2', text: 'Passwort wiederholen' }), pw2),
    el('div', { class: 'row' }, el('a', { class: 'btn btn-ghost', href: '#/', text: 'Abbrechen' }), go));
  form.addEventListener('submit', async ev => {
    ev.preventDefault(); err.textContent = '';
    if (pw.value.length < 10) { err.textContent = 'Das Passwort braucht mindestens 10 Zeichen.'; return pw.focus(); }
    if (pw.value !== pw2.value) { err.textContent = 'Die beiden Passwörter sind verschieden.'; return pw2.focus(); }
    go.disabled = true;
    try {
      const r = await api('admin/invite/accept', { token, password: pw.value });
      adminToken = r.token; store.set(KEY_ADMIN, adminToken); store.set(KEY_USER, r.username || '');
      history.replaceState(null, '', location.pathname + '#/'); // Einladungslink aus der Adresszeile
      toast('Willkommen, ' + r.username + '!');
      offerTfa(main, info.instanceName);
    } catch (e) { err.textContent = e.message; }
    finally { go.disabled = false; }
  });
  main.replaceChildren(form); pw.focus();
}

/* ---------- Bug melden / Feature-Wunsch (Admin) ---------- */
const FEEDBACK_TO = 'jp@jpfa.eu';
/** Grobe Gerätebeschreibung als Vorschlag (bleibt änderbar). */
function deviceGuess() {
  const u = navigator.userAgent;
  const os = /iPhone/.test(u) ? 'iPhone' : /iPad|Macintosh.*Mobile/.test(u) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac OS X|Macintosh/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : '';
  const br = /Edg\//.test(u) ? 'Edge' : /Firefox\//.test(u) ? 'Firefox' : /CriOS|Chrome\//.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : '';
  return [os, br].filter(Boolean).join(', ') + ' · Bildschirm ' + screen.width + '×' + screen.height;
}
async function renderFeedback(main) {
  if (!adminToken) { location.hash = '#/'; return; }
  let mailReady = false;
  try { mailReady = !!(await api('admin/mail')).configured; } catch { /* egal */ }
  let kind = 'bug';
  const err = el('div', { class: 'err', role: 'alert' });
  const field = (label, input, help) => el('div', { class: 'f' }, el('label', { text: label }), input, help ? el('p', { class: 'help', text: help }) : null);
  const style = 'width:100%;border-radius:12px;border:1px solid var(--border-strong);background:var(--field);color:var(--text);padding:10px 12px;font-size:16px;font-family:inherit';
  const text = el('textarea', { rows: 8, maxlength: 5000, style: style + ';min-height:180px;line-height:1.45', 'aria-label': 'Beschreibung' });
  const sender = el('input', { type: 'text', maxlength: 120, value: store.get(KEY_SENDER) || (status && status.instanceName) || '', placeholder: 'z. B. Anna Schmidt, Spieleverein Musterstadt · Spiele-Con 2027', style: style + ';min-height:44px', 'aria-label': 'Absender und Con', autocomplete: 'off' });
  const email = el('input', { type: 'email', maxlength: 200, value: store.get(KEY_FBMAIL) || '', placeholder: 'z. B. anna@example.org', style: style + ';min-height:44px', 'aria-label': 'E-Mail für Antworten (freiwillig)', autocomplete: 'email' });
  const device = el('input', { type: 'text', maxlength: 300, value: deviceGuess(), style: style + ';min-height:44px', 'aria-label': 'Gerät und Browser' });
  const hint = el('p', { class: 'help', style: 'margin:0' });
  const radios = el('div', { class: 'row', style: 'justify-content:flex-start;gap:8px;flex-wrap:wrap' });
  const sync = () => {
    radios.replaceChildren(...[['bug', '🐞', 'Fehler melden'], ['feature', '💡', 'Wunsch / Idee']].map(([k, ic, t]) =>
      el('button', { type: 'button', class: 'btn btn-sm ' + (kind === k ? 'btn-primary' : 'btn-ghost'), 'aria-pressed': String(kind === k), onclick: () => { kind = k; sync(); } }, ico(ic), ' ', el('span', { text: t }))));
    hint.textContent = kind === 'bug'
      ? 'Bitte möglichst genau: Was hast du gemacht (Schritt für Schritt), was ist passiert, was hättest du erwartet? Wo genau (Seite, Bereich)? Gibt es eine Fehlermeldung? Dann gern wörtlich. Und unbedingt das Gerät mit Browser angeben (unten schon vorausgefüllt).'
      : 'Was soll die Con-Verwaltung können, und wofür braucht ihr das? Ein kurzes Beispiel aus eurer Con hilft sehr.';
    text.placeholder = kind === 'bug' ? 'z. B. Verwaltung › Zimmerplan: Nach dem Zuweisen von Zimmer AH 101 springt die Liste nach oben und …' : 'z. B. Beim Essensplan wäre es praktisch, wenn …';
  };
  sync();
  const subject = () => 'Con-Verwaltung: ' + (kind === 'feature' ? 'Feature' : 'Bug') + (sender.value.trim() ? ' – ' + sender.value.trim() : '');
  const fullText = () => text.value.trim() + '\n\n—\nAbsender / Con: ' + (sender.value.trim() || 'nicht angegeben') + '\nE-Mail für Antworten: ' + (email.value.trim() || 'nicht angegeben') + '\nGerät / Browser: ' + (device.value.trim() || 'nicht angegeben') + '\nCon-Verwaltung ' + (status ? status.version : '') + ' (' + location.origin + ')';
  const send = el('button', { class: 'btn btn-primary', type: 'button', text: mailReady ? 'Abschicken' : 'Im Mailprogramm öffnen', onclick: async () => {
    err.textContent = '';
    if (text.value.trim().length < 10) { err.textContent = 'Bitte etwas genauer beschreiben (mindestens 10 Zeichen).'; text.focus(); return; }
    if (sender.value.trim().length < 2) { err.textContent = 'Bitte angeben, von wem die Meldung kommt (Absender / Con).'; sender.focus(); return; }
    if (!email.checkValidity()) { err.textContent = 'Bitte eine gültige E-Mail-Adresse eingeben (oder leer lassen).'; email.focus(); return; }
    if (!mailReady) { location.href = 'mailto:' + FEEDBACK_TO + '?subject=' + encodeURIComponent(subject()) + '&body=' + encodeURIComponent(fullText()); return; }
    send.disabled = true;
    try {
      await api('admin/feedback', { kind, text: text.value, device: device.value, sender: sender.value, email: email.value.trim() });
      store.set(KEY_SENDER, sender.value.trim()); store.set(KEY_FBMAIL, email.value.trim()); // nächstes Mal wieder vorausgefüllt
      text.value = ''; toast(kind === 'bug' ? 'Danke! Die Fehlermeldung ist unterwegs.' : 'Danke! Dein Wunsch ist unterwegs.');
    } catch (e) {
      if (e.status === 409) { location.href = 'mailto:' + FEEDBACK_TO + '?subject=' + encodeURIComponent(subject()) + '&body=' + encodeURIComponent(fullText()); return; }
      err.textContent = e.message;
    } finally { send.disabled = false; }
  } });
  main.replaceChildren(el('div', { class: 'card', style: 'display:grid;gap:14px' },
    el('div', null, el('a', { href: '#/', class: 'btn btn-ghost btn-sm', text: '‹ Zur Übersicht' })),
    el('h2', { style: 'margin:0', text: 'Bug melden / Wunsch äußern' }),
    el('p', { class: 'help', style: 'margin:0', text: 'Geht direkt an den Entwickler der Con-Verwaltung (' + FEEDBACK_TO + ').' + (mailReady ? ' Verschickt wird über euren eingerichteten Mailversand.' : ' Ohne eingerichteten Mailversand öffnet sich dein Mailprogramm mit fertigem Text.') }),
    radios, hint, err,
    field('Absender / Con', sender, 'Damit klar ist, von wem die Meldung kommt: dein Name bzw. Verein und um welche Con es geht. Vorausgefüllt mit dem Namen dieser Seite.'),
    field('E-Mail für Antworten (freiwillig)', email, 'Damit wir dir direkt antworten können, z. B. bei Rückfragen. Ohne Angabe bekommst du keine Antwort.'),
    field('Beschreibung', text),
    field('Gerät und Browser', device, 'Vorausgefüllt aus deinem Browser. Bitte ergänzen, z. B. „iPhone 13, iOS 18, Safari“ oder „Pinnwand als App auf dem Home-Bildschirm“.'),
    el('div', { class: 'row', style: 'justify-content:flex-start' }, send)));
  try { const v = sessionStorage.getItem('cv.meldung'); if (v) { text.value = v + '\n\n'; sessionStorage.removeItem('cv.meldung'); } } catch { /* ohne Vorlage */ } // aus „Störungen“
  text.focus();
}

/* ---------- Laden und Navigation ---------- */
let routeNo = 0;
function route() {
  // Seiten, die erst Daten holen, fragen damit nach: Ist inzwischen eine andere Seite offen, zeichnen sie nichts mehr
  const no = ++routeNo, gone = () => no !== routeNo;
  const main = $('main'), h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  document.title = (status && status.instanceName) || 'Con-Verwaltung';
  syncAdminBtn();
  if (!status) return;
  if (!status.setupDone) return renderSetup(main);
  if (h === 'neu') return newConWizard(KIT())(main, gone);
  if (h === 'einrichtung') return WIZARD().renderWizard(main, gone);
  if (h === 'passwort-vergessen') return renderReset(main);
  if (h === 'e-mail-versand') return renderMailSetup(main);
  if (h === 'feedback') return renderFeedback(main);
  if (h === 'einstellungen' || h.startsWith('einstellungen/')) return renderSettings(main, h.slice(14));
  lastSettingsId = '';
  if (h.startsWith('admin-einladung/')) return renderInvite(main, h.slice(16), gone);
  if (h === 'admin' || h === 'login') { history.replaceState(null, '', '#/'); renderHome(main); if (!adminToken) $('admin-btn')?.click(); return; }
  if (h) return renderCon(main, h);
  renderHome(main);
}
async function load() {
  try {
    status = await api('status');
    const me = adminToken && status.setupDone ? await api('admin/me') : null;
    if (me && !me.admin) { adminToken = ''; store.set(KEY_ADMIN, ''); }
    demoAdmin = !!(me && me.demo);
    status.currencyLocked = !!me?.currencyLocked;
    const cr = status.setupDone ? await api('cons') : { cons: [] };
    cons = cr.cons; archiveMonths = cr.archiveDeleteMonths || 0; window.cvLeiste?.setCons(cons);
    $('title').textContent = status.instanceName || 'Con-Verwaltung';
    $('subtitle').textContent = status.setupDone ? 'Spieltische, Infos und Essen für eure Cons' : 'Ersteinrichtung';
    renderFoot();
    applyStartTheme(status.theme);
  } catch (e) {
    if (e instanceof TypeError || e instanceof ReferenceError) throw e; // Dateien passen nicht zusammen (kurz nach einem Update): stoerung.js lädt neu
    $('main').replaceChildren(el('div', { class: 'err', text: e.offline || e.status === 503 ? e.message : 'Keine Verbindung: ' + e.message }));
    return;
  }
  if (/^#\/einstellungen/.test(location.hash)) rerenderSettings(); else route(); // stand die Seite schon da, bleibt der Fokus
}
// Meldung der vorigen Seite nicht über der neuen stehen lassen; eine gerade erst gezeigte („Gespeichert“ mit Weiterleitung) bleibt
window.addEventListener('hashchange', () => { if (Date.now() - toastAt > 700) document.querySelectorAll('.toast').forEach(t => t.remove()); route(); });
window.addEventListener('cv-leiste-ende', e => { e.preventDefault(); logout(); }); // „Abmelden“ in der Leiste oben
// Klick daneben schließt offene „⋯“-Menüs der Con-Karten
document.addEventListener('click', e => { for (const m of document.querySelectorAll('.con-menu:not([hidden])')) if (!m.parentNode.contains(e.target)) { m.hidden = true; m.parentNode.querySelector('[aria-haspopup]')?.setAttribute('aria-expanded', 'false'); } });
load().then(() => window.CV_READY?.());
