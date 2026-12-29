/**
 * Regeln, die schon beim Eingeben geprüft werden (Verwaltung, „Neue Con“): Die Meldung steht gleich unter dem Feld und verschwindet
 * von selbst, sobald es passt. Beim Speichern prüft der Server dasselbe (regSettingsInput, conInput, saveSettings) –
 * test/pruefregeln.test.ts vergleicht beide.
 * Ergebnis: [{ key, text, args, missing }] – key: Feld (data-rule), text: deutscher Satz (Anzeige über T()/tf()),
 * missing: nur noch nicht ausgefüllt (wird erst nach einem Speicherversuch angemahnt).
 */
import { accountIn, ibanOk, isQrIban, routingOk } from './konto.js';
import { taxRateIn } from './steuer.js';
import { discountProblems, wayProblems } from './zahlwege.js';
const p = (key, text, ...args) => ({ key, text, args }), missing = (key, text, ...args) => ({ key, text, args, missing: true });
/** Während das Jahr getippt wird, steht im Feld z. B. „0002-11-25“ – noch keine Angabe, die sich prüfen lässt. */
const typed = s => !!s && s >= '2000';
const whole = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;

/** Anmeldung: Zeitraum, Plätze, Tarife. con.begin: Beginn der Con („2027-11-25 14:00“). */
export function regProblems(s, con = {}) {
  const out = [], o = typed(s.opensAt) ? s.opensAt : '', c = typed(s.closesAt) ? s.closesAt : '', e = typed(s.editUntil) ? s.editUntil : '';
  if (o && c && c <= o) out.push(p('closesAt', 'Der Anmeldeschluss muss nach dem Beginn der Anmeldung liegen.'));
  if (typed(s.freeCancelUntil) && s.payment !== false) {
    const edit = e || c;
    if (edit && s.freeCancelUntil > edit) out.push(p('freeCancelUntil', e ? '„Kostenlos stornieren bis“ darf nicht nach „Ändern und Stornieren bis“ liegen.'
      : '„Kostenlos stornieren bis“ darf nicht nach „Ändern und Stornieren bis“ liegen (leer = Anmeldeschluss).'));
    if (!edit && con.begin && s.freeCancelUntil > con.begin) out.push(p('freeCancelUntil', '„Kostenlos stornieren bis“ darf nicht nach dem Beginn der Con liegen.'));
  }
  if (s.access === 'phase') {
    if (!s.publicFrom) out.push(missing('publicFrom', 'Bitte angeben, ab wann die Anmeldung für alle offen ist.'));
    else if (typed(s.publicFrom)) {
      if (o && s.publicFrom <= o) out.push(p('publicFrom', '„Für alle offen ab“ muss nach „Offen ab“ liegen, sonst gibt es keine Zeit nur für Eingeladene.'));
      else if (c && s.publicFrom >= c) out.push(p('publicFrom', '„Für alle offen ab“ muss vor dem Anmeldeschluss liegen.'));
    }
  }
  if (s.maxDayGuests != null && s.maxDayGuests !== '' && !whole(s.maxDayGuests, 0, 5000)) out.push(p('maxDayGuests', s.overnight === false ? 'Plätze pro Tag: bitte eine Zahl von 0 bis 5000 oder leer lassen.' : 'Tagesgäste pro Tag: bitte eine Zahl von 0 bis 5000 oder leer lassen.'));
  if (s.nightPlaces != null && s.nightPlaces !== '' && !whole(s.nightPlaces, 1, 5000)) out.push(p('nightPlaces', 'Übernachtungsplätze: bitte eine Zahl von 1 bis 5000 oder leer lassen.'));
  if (s.maxWaitlist != null && s.maxWaitlist !== '' && !whole(s.maxWaitlist, 0, 5000)) out.push(p('maxWaitlist', 'Warteliste: bitte eine Zahl von 0 (keine Warteliste) bis 5000 oder leer lassen (unbegrenzt).'));
  if (s.dayGuests === false && s.overnight === false) out.push(p('stay', 'Bitte Tagesgäste, Übernachtung oder beides anbieten.'));
  const iban = String(s.payIban || '').replace(/[\s-]/g, '').toUpperCase(), inText = iban && accountIn(s.paymentText);
  if (iban && !ibanOk(iban)) out.push((iban.length < 22 ? missing : p)('payIban', 'Die IBAN stimmt nicht. Bitte prüf sie noch einmal.'));
  else if (iban && isQrIban(iban)) out.push(p('payIban', 'Das ist eine QR-IBAN. Bitte die normale IBAN des Kontos eintragen, sonst lehnt die Bank die Zahlung ab.'));
  else if (inText && inText.iban !== iban) out.push(p('payIban', 'In der Zahlungsinfo steht eine andere IBAN als im Feld „IBAN“. Bitte angleichen, sonst geht Geld aufs falsche Konto.'));
  // Großbritannien: Sort Code und Kontonummer, USA: Routing- und Kontonummer
  const dg = v => String(v || '').replace(/[\s-]/g, ''), sort = dg(s.paySort), rout = dg(s.payRouting), acc = String(s.payAccount || '').trim();
  if (sort && !/^\d{6}$/.test(sort)) out.push((/^\d{0,5}$/.test(sort) ? missing : p)('paySort', 'Der Sort Code hat 6 Ziffern (z. B. 12-34-56).'));
  if (rout && !routingOk(rout)) out.push((/^\d{0,8}$/.test(rout) ? missing : p)('payRouting', 'Die Routingnummer (ABA) hat 9 Ziffern, die Prüfsumme stimmt nicht. Bitte prüf sie noch einmal.'));
  if (acc && !/^[0-9][0-9 -]{2,18}[0-9]$/.test(acc)) out.push((/^\d{1,3}$/.test(acc) ? missing : p)('payAccount', 'Die Kontonummer besteht aus 4 bis 20 Ziffern.'));
  else if (acc && !sort && !rout) out.push(missing(s.payKind === 'us' ? 'payRouting' : 'paySort', s.payKind === 'us' ? 'Zur Kontonummer gehört die Routingnummer.' : 'Zur Kontonummer gehört der Sort Code.'));
  else if (!acc && (sort || rout)) out.push(missing('payAccount', 'Bitte auch die Kontonummer eintragen.'));
  if ((iban || acc) && !String(s.payHolder || '').trim()) out.push(missing('payHolder', 'Bitte auch den Kontoinhaber eintragen.'));
  if (s.payBic && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/i.test(String(s.payBic).replace(/\s/g, ''))) out.push((String(s.payBic).trim().length < 8 ? missing : p)('payBic', 'Der BIC hat 8 oder 11 Zeichen.'));
  if (taxRateIn(s.salesTax) === null) out.push(p('salesTax', 'Sales Tax: bitte einen Satz von 0 bis 25 % angeben (höchstens vier Nachkommastellen).'));
  if (s.payment !== false) for (const [key, text, open] of [...wayProblems(s, s.currency), ...discountProblems(s, s.currency)]) out.push((open ? missing : p)(key, text));
  const names = new Set();
  (s.tariffs || []).forEach((t, i) => {
    const label = String(t.label || '').replace(/\s+/g, ' ').trim(), low = label.toLowerCase();
    if (!label) out.push(missing('tariff:' + i + ':label', 'Bitte einen Namen für Tarif {*} eingeben.', i + 1));
    else if (names.has(low)) out.push(p('tariff:' + i + ':label', 'Den Tarif „{*}“ gibt es zweimal.', label));
    names.add(low);
    const amount = Number(t.amount) || 0;
    if (label && t.kind === 'percent' && !whole(amount, 1, 100)) out.push((amount ? p : missing)('tariff:' + i + ':amount', 'Tarif „{*}“: bitte 1 bis 100 % angeben.', label));
    if (label && t.kind !== 'percent' && !amount) out.push(missing('tariff:' + i + ':amount', 'Tarif „{*}“: bitte einen Betrag angeben.', label));
  });
  return out;
}

const URL_OK = /^https:\/\/[^\s"'<>]+$/i;
const day = d => Date.parse(d + 'T12:00:00Z') / 864e5;
/** Con: Zeitraum, Ort, Name, Bilder, „Tische eröffnen ab“, eigene Felder. Fehlende Angaben (undefined) prüft niemand. */
export function conProblems(d) {
  const out = [];
  if (d.name !== undefined && !String(d.name).trim()) out.push(missing('name', 'Bitte einen Namen für die Con eingeben.'));
  if (d.slug !== undefined) {
    const v = String(d.slug).trim();
    if (!v) out.push(missing('slug', 'Bitte ein Kürzel für die Adresse eingeben.'));
    else if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v) || v.length < 3 || v.length > 40) out.push(p('slug', 'Das Kürzel braucht 3–40 Zeichen: Kleinbuchstaben, Ziffern und einzelne Bindestriche, z. B. „spiele-2027“.'));
  }
  if (d.firstDay !== undefined && !d.firstDay) out.push(missing('firstDay', 'Bitte den ersten Con-Tag wählen.'));
  if (d.lastDay !== undefined && !d.lastDay) out.push(missing('lastDay', 'Bitte den letzten Con-Tag wählen.'));
  if (d.startTime !== undefined && !d.startTime) out.push(missing('startTime', 'Bitte eine Uhrzeit für den Beginn wählen.'));
  if (d.endTime !== undefined && !d.endTime) out.push(missing('endTime', 'Bitte eine Uhrzeit für das Ende wählen.'));
  if (typed(d.firstDay) && typed(d.lastDay)) {
    const n = Math.round(day(d.lastDay) - day(d.firstDay));
    if (n < 0) out.push(p('lastDay', 'Der letzte Con-Tag liegt vor dem ersten.'));
    else if (n > 13) out.push(p('lastDay', 'Eine Con darf höchstens 14 Tage dauern.'));
    else if (n === 0 && d.startTime && d.endTime && d.endTime <= d.startTime) out.push(p('endTime', 'Das Ende muss nach dem Beginn liegen.'));
  }
  if (typed(d.tablesFrom) && typed(d.lastDay) && d.endTime && d.tablesFrom >= d.lastDay + ' ' + d.endTime) out.push(p('tablesFrom', '„Tische eröffnen ab“ muss vor dem Con-Ende liegen.'));
  const lines = String(d.place ?? '').split('\n').filter(l => l.trim());
  if (lines.length > 6) out.push(p('place', 'Der Ort darf höchstens 6 Zeilen haben.'));
  for (const [key, text] of [['logoUrl', 'Logo: bitte eine vollständige Adresse mit https:// eingeben (oder leer lassen).'], ['faviconUrl', 'Favicon: bitte eine vollständige Adresse mit https:// eingeben (oder leer lassen).']]) {
    const u = String(d[key] ?? '').trim();
    // „https://“ wird gerade noch getippt: erst nach dem Speicherversuch anmahnen
    if (u && !URL_OK.test(u)) out.push(('https://'.startsWith(u.toLowerCase()) ? missing : p)(key, text));
  }
  ['extra', 'extra2', 'extra3'].forEach((x, i) => { const f = d.tableFields && d.tableFields[x]; if (f && f.on && !String(f.label || '').trim()) out.push(missing(x, 'Bitte das eigene Feld {*} beschriften (z. B. „Tisch-Nr.“) oder ausschalten.', i + 1)); });
  return out;
}

/* ---------- Anzeige ---------- */
/** Meldung unter dem Feld zeigen oder wegnehmen (text leer). Steht das Feld in keiner Gruppe (.f oder .dv-f), wird es nur rot markiert. */
function mark(field, text) {
  const input = field.matches('input,textarea,select') ? field : field.querySelector('input,textarea,select') || field;
  const own = field.classList.contains('err-box'), box = own ? field : field.closest('.f,.dv-f'); // err-box: Gruppe aus mehreren Eingaben, Meldung am Ende darin
  let row = field; while (!own && box && row.parentElement !== box) row = row.parentElement;
  let m = box && [...box.children].find(x => x.classList.contains('f-err') && x.ruleOf === field);
  if (!text) { if (field.classList.contains('has-err')) { field.classList.remove('has-err'); if (!own) input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); } if (m) m.remove(); return; }
  field.classList.add('has-err'); if (!own) input.setAttribute('aria-invalid', 'true');
  if (!box) return;
  if (!m) {
    m = document.createElement('p'); m.className = 'f-err'; m.setAttribute('translate', 'no'); m.setAttribute('role', 'status'); m.ruleOf = field;
    m.id = 'err-' + Math.random().toString(36).slice(2, 8); input.setAttribute('aria-describedby', m.id); if (own) box.append(m); else row.after(m);
  }
  if (m.textContent !== text) m.textContent = text;
}
/** Pflichtfeld in einem Formular leer: Meldung ans Feld, Feld in den Blick. Verschwindet beim Tippen. */
export function needField(input, text) {
  mark(input, text); input.focus({ preventScroll: true }); input.scrollIntoView({ block: 'center' });
  input.addEventListener('input', () => mark(input, ''), { once: true });
}
/** Meldung vom Server, die ein bestimmtes Feld meint (unbekannter Platzhalter, fehlender Betreff): zusätzlich ans Feld schreiben und es zeigen. */
export function fieldError(msg, root = document) {
  const k = /(?:latzhalter|laceholder)[^{]*\{([^{}]+)\}/.exec(msg), seen = f => f.getClientRects().length > 0, all = [...root.querySelectorAll('textarea,input[type=text]')].filter(seen); // i18n-ok: Selektor
  const f = k ? all.find(x => x.value.includes('{' + k[1] + '}')) : /^(Bitte|Please)\b.*(Betreff|subject)/.test(msg) ? all.find(x => /^(Betreff|Subject)$/.test(x.getAttribute('aria-label') || '') && !x.value.trim()) : null;
  if (f) needField(f, msg);
  return !!f;
}
/** Alle Felder mit data-rule in root an die offenen Meldungen anpassen; say macht aus einer Meldung den Satz in der Sprache der Seite. */
export function markProblems(root, list, say) {
  root.querySelectorAll('[data-rule]').forEach(f => { const x = list.find(q => q.key === f.dataset.rule); mark(f, x ? say(x) : ''); });
}
/** Zahlenfelder mit Grenzen (min/max) überall auf der Seite: außerhalb der Grenzen gleich melden, zu klein erst nach dem Verlassen (beim Tippen von „12“ steht kurz „1“). */
export function liveNumbers(root, say) {
  const check = (i, done) => {
    if (!i.matches || !i.matches('input[type=number]') || i.dataset.rule) return;
    const v = i.validity, off = v.badInput || v.rangeOverflow || v.stepMismatch || (v.rangeUnderflow && (done || i.classList.contains('has-err')));
    mark(i, !off ? '' : say(i.min !== '' && i.max !== '' ? p('', 'Bitte eine Zahl von {*} bis {*} eingeben.', i.min, i.max) : p('', 'Bitte eine Zahl eingeben.')));
  };
  root.addEventListener('input', e => check(e.target, false));
  root.addEventListener('change', e => check(e.target, true));
}
