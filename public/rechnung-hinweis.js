// Vor der ersten Rechnung: Was die App rechnet und was der Veranstalter selbst prüft. Bestätigung mit Name, Zeitpunkt und Version (Server: rechnungNotice).
// Ändert sich der Inhalt, NOTICE in src/module/rechnung/rechnung.ts erhöhen: Dann fragt die App noch einmal.
import { T, tf } from './verwaltung-i18n.js';

const DOCS = 'https://github.com/floppi77/con-verwaltung/blob/main/docs/', PAGE = { de: 'Finanzfunktionen.md', en: 'Finance-Features.md' }; // i18n-ok: Dateinamen
export const limitsLink = el => el('a', { href: DOCS + (PAGE[window.CV?.lang] || PAGE.de), target: '_blank', rel: 'noopener', text: T('Was die App nicht kann und bekannte Fehler') });
/** Karte statt der Rechnungsseite, bis ein Admin bestätigt hat. onOk(v) speichert und lädt neu. */
export function noticeCard(el, { v, canEdit, onOk }) {
  const box = el('input', { type: 'checkbox', id: 'inv-notice-ok', disabled: canEdit ? null : true, onchange: () => { go.disabled = !box.checked; } });
  const go = el('button', { class: 'btn btn-primary', type: 'button', id: 'inv-notice-go', disabled: true, onclick: () => { go.disabled = true; onOk(v).catch(() => { go.disabled = false; }); } }, T('Weiter zu den Rechnungen'));
  return el('div', { class: 'card vw-sec', id: 'inv-notice' }, el('h3', { style: 'margin:0', text: T('Bevor du Rechnungen erstellst') }),
    el('p', { style: 'margin:0', text: T('Die App schreibt Rechnungen und rechnet mit den Angaben, die du einträgst. Ob eine Leistung steuerpflichtig ist, welcher Satz gilt und ob du Kleinunternehmer bist, entscheidest du. Die App kann das nicht prüfen.') }),
    el('ul', { class: 'law-points' },
      el('li', null, el('b', { text: T('Vorher prüfen') }), el('span', { text: T('Sieh dir Rechnungen und Auswertungen an, bevor du sie verschickst oder weitergibst.') })),
      el('li', null, el('b', { text: T('Im Zweifel fragen') }), el('span', { text: T('Bist du bei der Steuer unsicher, klär sie vor der ersten Rechnung mit deiner Steuerberatung.') })),
      el('li', null, el('b', { text: T('Keine Kasse, keine Buchhaltung') }), el('span', null, T('Für Bargeld und für deine Steuererklärung brauchst du weitere Aufzeichnungen.'), ' ', limitsLink(el)))),
    el('label', { class: 'check', style: 'display:flex;gap:10px;align-items:flex-start' }, box, el('span', { text: T('Ich habe das gelesen und prüfe Steuersätze, Rechnungen und Auswertungen, bevor ich sie verwende.') })),
    el('div', { class: 'actions', style: 'justify-content:flex-start' }, go),
    el('p', { class: 'help', style: 'margin:0', text: canEdit ? T('Gespeichert werden dein Name, der Zeitpunkt und die Version der App. Die Frage kommt nur wieder, wenn sich der Hinweis ändert.') : T('Das bestätigt nur ein Admin.') }));
}
/** Zeile unter den Einstellungen: wer wann bestätigt hat. */
export const noticeSeen = (seen, when) => seen ? tf('Hinweis zu Rechnungen und Steuern bestätigt von {*} am {*}, Version {*}.', seen.by, when(seen.ms), seen.app) : '';
