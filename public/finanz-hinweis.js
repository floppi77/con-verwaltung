// Hinweis zu den Finanzfunktionen: was die App rechnet und was der Veranstalter selbst prüft. Bestätigt wird einmal je Instanz, mit Name, Zeitpunkt
// und Version (Server: src/finanz-hinweis.ts). Ändert sich der Inhalt, dort NOTICE erhöhen: Dann fragt die App noch einmal.
// Dazu das Lesefenster mit Umfang, Grenzen und bekannten Fehlern. Der Text liegt in der App (tools/finanzseite.mjs baut ihn aus docs/), also auch ohne GitHub.
import { T, tf } from './verwaltung-i18n.js';

const PATH = '/api/admin/finanzhinweis'; // i18n-ok: Adresse
const when = ms => new Date(ms).toLocaleString(window.CV?.locale || 'de-DE', { dateStyle: 'medium', timeStyle: 'short' });

/** Fenster mit Titel, Inhalt und Knöpfen. foot(d) liefert die Knöpfe. */
function openWindow(el, id, title, foot, ...kids) {
  const d = el('dialog', { class: 'vw-pop vw-pop-wide fin-dlg', id, 'aria-labelledby': id + '-h' }), back = document.activeElement;
  d.append(el('div', { class: 'card vw-sec' }, el('h2', { id: id + '-h', class: 'fin-h', text: title }), ...kids, el('div', { class: 'actions pop-foot' }, foot(d))));
  let down = false;
  d.addEventListener('pointerdown', e => { down = e.target === d; });
  d.addEventListener('click', e => { if (down && e.target === d) d.close(); down = false; });
  d.addEventListener('close', () => { d.remove(); if (back?.isConnected) back.focus({ preventScroll: true }); });
  document.body.append(d); d.showModal(); return d;
}
const part = (el, x) => typeof x === 'string' ? x : x[0] === 'b' ? el('b', { text: x[1] }) : el('a', { href: x[2], target: '_blank', rel: 'noopener', text: x[1] });
/** Baustein der Seite → Elemente. Tabellen werden zu Einträgen untereinander, das passt auch aufs Handy. */
function block(el, [kind, v]) {
  const line = x => x.map(y => part(el, y));
  if (kind === 'ul' || kind === 'ol') return el(kind, null, v.map(x => el('li', null, line(x))));
  if (kind === 'table') return el('ul', { class: 'fin-rows' }, v.slice(1).map(r => el('li', null, el('b', null, line(r[0])), el('p', null, line(r[1])), el('p', { class: 'help' }, line(v[0][2]), ': ', line(r[2])))));
  return el({ h2: 'h3', h3: 'h4' }[kind] || 'p', null, line(v));
}
/** Umfang, Grenzen und bekannte Fehler im Fenster lesen. */
export function openLimits(el) {
  const box = el('div', { class: 'fin-text' }, el('p', { class: 'help', text: T('Lädt …') }));
  openWindow(el, 'fin-limits', T('Finanzfunktionen'), d => el('button', { class: 'btn btn-primary', type: 'button', onclick: () => d.close() }, T('Schließen')), box);
  fetch('/finanzfunktionen.' + (window.CV?.lang === 'en' ? 'en' : 'de') + '.json').then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .then(list => box.replaceChildren(...list.filter(b => b[0] !== 'h1').map(b => block(el, b))))
    .catch(() => box.replaceChildren(el('p', { class: 'err', role: 'alert', text: T('Die Seite ließ sich nicht laden. Prüfe die Verbindung und öffne sie noch einmal.') })));
}
export const limitsLink = el => el('button', { type: 'button', class: 'fin-link', onclick: () => openLimits(el) }, T('Was die App nicht kann und bekannte Fehler'));

/** Der Text des Hinweises, vor dem Bestätigen und beim späteren Nachlesen derselbe. */
const words = el => [
  el('p', { style: 'margin:0', text: T('Die App schreibt Rechnungen und stellt Auswertungen zusammen. Sie rechnet mit den Angaben, die du einträgst. Ob eine Leistung steuerpflichtig ist, welcher Satz gilt und ob du Kleinunternehmer bist, entscheidest du. Die App kann das nicht prüfen.') }),
  el('ul', { class: 'law-points' },
    el('li', null, el('b', { text: T('Vorher prüfen') }), el('span', { text: T('Sieh dir Rechnungen und Auswertungen an, bevor du sie verschickst oder weitergibst.') })),
    el('li', null, el('b', { text: T('Im Zweifel fragen') }), el('span', { text: T('Bist du bei der Steuer unsicher, klär sie vor der ersten Rechnung mit deiner Steuerberatung.') })),
    el('li', null, el('b', { text: T('Keine Kasse, keine Buchhaltung') }), el('span', null, T('Für Bargeld und für deine Steuererklärung brauchst du weitere Aufzeichnungen.'), ' ', limitsLink(el))))];
const PLEDGE = () => T('Ich prüfe Steuersätze, Rechnungen und Auswertungen, bevor ich sie verwende.');

/** Text, Haken und Knopf. send(v) speichert und liefert den neuen Stand; done(notice) danach. */
function body(el, { v, canEdit, go: goText, send, done }) {
  const err = el('p', { class: 'err', role: 'alert', hidden: true, style: 'margin:0' });
  const box = el('input', { type: 'checkbox', id: 'fin-notice-ok', disabled: canEdit ? null : true, onchange: () => { go.disabled = !box.checked; } });
  const go = el('button', { class: 'btn btn-primary', type: 'button', id: 'fin-notice-go', disabled: true, onclick: async () => {
    go.disabled = true; err.hidden = true;
    try { const r = await send(v); await done(r?.notice || null); } catch (e) { err.textContent = e.message; err.hidden = false; go.disabled = !box.checked; }
  } }, goText);
  return { go, parts: [...words(el),
    el('label', { class: 'check', style: 'display:flex;gap:10px;align-items:flex-start' }, box, el('span', { text: PLEDGE() })),
    err],
  help: el('p', { class: 'help', style: 'margin:0', text: canEdit ? T('Gespeichert werden dein Name, der Zeitpunkt und die Version der App. Die Frage kommt nur wieder, wenn sich der Hinweis ändert.') : T('Das bestätigt nur ein Admin.') }) };
}
const TITLE = () => T('Bevor du die Finanzfunktionen nutzt');
/** Karte statt der Rechnungsseite, bis ein Admin bestätigt hat. */
export function noticeCard(el, o) {
  const b = body(el, { ...o, go: T('Weiter zu den Rechnungen') });
  return el('div', { class: 'card vw-sec', id: 'fin-notice' }, el('h3', { style: 'margin:0', text: TITLE() }), ...b.parts, el('div', { class: 'actions', style: 'justify-content:flex-start' }, b.go), b.help);
}
/** Fenster vor dem Einschalten des Moduls „Rechnungen“. Liefert den neuen Stand oder null (abgebrochen). */
export const askNotice = (el, { v, rootApi }) => new Promise(resolve => {
  let result = null, d = null;
  const b = body(el, { v, canEdit: true, go: T('Bestätigen und einschalten'), send: x => rootApi(PATH, { ok: true, v: x }), done: n => { result = n; d.close(); } });
  d = openWindow(el, 'fin-notice', TITLE(), x => [b.go, el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => x.close() }, T('Abbrechen'))], ...b.parts, b.help);
  d.addEventListener('close', () => resolve(result));
});
/** Wer wann bestätigt hat. Ohne Bestätigung (Demo) leer. */
const seenText = seen => seen ? tf('Hinweis zu den Finanzfunktionen bestätigt von {*} am {*}, Version {*}.', seen.by, when(seen.ms), seen.app) : '';
/** Den Hinweis später noch einmal lesen, mit dem Satz, der bestätigt wurde. */
const openNotice = (el, seen) => openWindow(el, 'fin-read', T('Hinweis zu den Finanzfunktionen'), d => el('button', { class: 'btn btn-primary', type: 'button', onclick: () => d.close() }, T('Schließen')), ...words(el),
  seen ? el('div', { class: 'fin-seen' }, el('p', null, el('b', { text: T('Bestätigt wurde:') }), ' ', PLEDGE()), el('p', { class: 'help', text: seenText(seen) })) : null);
/** Zeile unter den Finanzseiten: wer bestätigt hat, dazu der Hinweis und die Grenzen zum Nachlesen. */
export const noticeLine = (el, seen) => el('div', { class: 'help fin-line' }, seen ? el('span', { text: seenText(seen) }) : null, el('button', { type: 'button', class: 'fin-link', onclick: () => openNotice(el, seen) }, T('Hinweis ansehen')), limitsLink(el));

let state; // Stand für „Gewinn & Verlust“ und „Daten für die Steuer“: undefined = noch nicht geladen, null = Demo (fragt nicht)
/** Oben auf den Auswertungen: Hinweis zum Bestätigen, danach eine Zeile. Die Auswertung darunter bleibt immer nutzbar. */
export function noticeTop({ el, rootApi }) {
  const box = el('div', { id: 'fin-top' });
  const draw = () => {
    if (!state || state.seen) return box.replaceChildren(noticeLine(el, state?.seen));
    const b = body(el, { v: state.v, canEdit: true, go: T('Bestätigen'), send: v => rootApi(PATH, { ok: true, v }), done: n => { state = n; draw(); } });
    box.replaceChildren(el('div', { class: 'card vw-sec', id: 'fin-notice' }, el('h3', { style: 'margin:0', text: TITLE() }), ...b.parts, el('div', { class: 'actions', style: 'justify-content:flex-start' }, b.go), b.help));
  };
  if (state === undefined) rootApi(PATH).then(r => { state = r.notice; draw(); }).catch(() => { box.replaceChildren(el('p', { class: 'help', style: 'margin:0' }, limitsLink(el))); });
  else draw();
  return box;
}
