// Karte „Rechtsform und Steuern“: dieselben Fragen und Vorschläge in „Land & Recht“ und im Einrichtungsassistenten.
// Erst wählen, dann die Vorschläge ansehen. Geändert wird nur, was angehakt ist und mit „Speichern“ bestätigt wird. Regeln: rechtsform.js.
import { STEUER, FORMEN, formOf, steuerWahl, vorschlaege } from './rechtsform.js';
import { landCode, landOf } from './laender.js';
import { T, tf } from './verwaltung-i18n.js';
import { ico } from './symbole.js';

/** Was einen Schutz abschaltet (Impressum, Datenschutzhinweis), ist nie vorangehakt. */
const start = form => new Set(form === 'privat' ? ['impressum', 'datenschutz'] : []);

/**
 * kit: { el, api: (weg, daten) → Promise, toast }; data: Antwort von GET admin/land ({ land, form, stand }); onSaved(antwort).
 * Zeichnet sich selbst neu, damit die Auswahl beim Neuzeichnen der Seite nicht verloren geht: Element aufheben und wiederverwenden.
 */
export function rechtsformCard({ el, api, toast }, data, onSaved) {
  const land = landCode(data.land), box = el('div', { class: 'card vw-sec rf-card', id: 'rechtsform' }), help = t => el('p', { class: 'help', text: t });
  let saved = data.form, stand = data.stand, x = { form: saved?.form || '', steuer: saved?.steuer || '', gut: !!saved?.gut }, off = start(saved?.form), busy = false;
  const same = () => !!saved && saved.form === x.form && saved.steuer === x.steuer && saved.gut === x.gut;
  /** Schon übernommen und nichts mehr offen? */
  const done = v => same() && ((v.id === 'rechnung' && saved.neu.rechnung && !v.cons.length) || (v.id === 'datenschutz' && saved.neu.datenschutz));
  const label = v => (v.args ? tf(v.titel, ...v.args.map(T)) : T(v.titel));
  const select = (id, title, value, options, onchange) => el('div', { class: 'vw-field' }, el('label', { class: 'lbl', for: id, text: title }),
    el('select', { id, onchange: e => { onchange(e.target.value); draw(); box.querySelector('#' + id)?.focus(); } }, options.map(([v, t]) => el('option', { value: v, selected: v === value ? true : null, text: T(t) }))));

  function row(v) {
    const text = el('div', { class: 'rf-text' }, el('b', { text: label(v) }), el('span', { text: T(v.text) }),
      v.satz ? el('span', { text: tf('Satz: {*} %', String(v.satz).replace('.', window.CV?.lang === 'en' ? '.' : ',')) }) : null,
      v.cons ? el('span', { class: 'rf-cons' }, v.cons.length ? tf('Gilt für neue Cons und für diese, weil dort noch nichts eingestellt ist: {*}', v.cons.join(', ')) : T('Gilt für neue Cons. Eure bestehenden Cons haben schon eigene Einstellungen und bleiben, wie sie sind.')) : null,
      v.link ? el('a', { href: v.link, text: tf('{*} öffnen', T(landOf(land).page)) }) : null);
    if (!v.wahl) return el('li', null, el('span', { class: 'rf-mark', 'aria-hidden': 'true' }, ico('💡')), text);
    if (done(v)) return el('li', null, el('span', { class: 'rf-mark ok', role: 'img', 'aria-label': T('Übernommen') }, '✓'), text);
    return el('li', null, el('label', { class: 'rf-pick' }, el('input', { type: 'checkbox', 'data-vorschlag': v.id, checked: off.has(v.id) ? null : true, onchange: e => { off[e.target.checked ? 'delete' : 'add'](v.id); draw(); [...box.querySelectorAll('[data-vorschlag]' /* i18n-ok: Selektor */)].find(n => n.dataset.vorschlag === v.id)?.focus(); } }), text));
  }
  async function save(list) {
    busy = true; draw();
    try {
      const r = await api('admin/land/rechtsform', { ...x, take: list.filter(v => v.wahl && !off.has(v.id)).map(v => v.id) });
      saved = r.form; stand = r.stand; x = { form: saved.form, steuer: saved.steuer, gut: saved.gut }; off = start(x.form); toast(T('Gespeichert.')); onSaved?.(r);
    } catch (e) { toast(e.message, 6000); }
    busy = false; draw();
  }
  function draw() {
    const f = formOf(land, x.form), taxes = steuerWahl(land, x.form), list = f ? vorschlaege({ land, ...x }, stand) : [], open = list.filter(v => v.wahl && !done(v)), picked = open.filter(v => !off.has(v.id));
    if (taxes.length && !taxes.some(([v]) => v === x.steuer)) x.steuer = 'offen' /* i18n-ok: Wert */; if (!taxes.length) x.steuer = ''; if (!f?.gut) x.gut = false;
    box.replaceChildren(...[
      el('h2', { style: 'margin:0;font-size:18px', text: T('Rechtsform und Steuern') }),
      help(T('Wer veranstaltet die Con? Die App macht danach Vorschläge für Kontaktseite, Rechnungen und Datenschutz. Geändert wird nur, was ihr hier anhakt und speichert.')),
      select('rf-form', T('Rechtsform'), x.form, [...(f ? [] : [['', 'Bitte wählen' /* i18n-ok: übersetzt select() */]]), ...FORMEN[land].map(o => [o.id, o.name])], v => { x.form = v; off = start(v); }),
      taxes.length ? select('rf-steuer', T(landOf(land).tax.name), x.steuer, taxes, v => { x.steuer = v; off.delete('rechnung'); }) : null,
      taxes.length && STEUER[land].hilfe ? help(T(STEUER[land].hilfe)) : null,
      f?.gut ? el('label', { class: 'checks' }, el('input', { type: 'checkbox', id: 'rf-gut', checked: x.gut ? true : null, onchange: e => { x.gut = e.target.checked; draw(); box.querySelector('#rf-gut')?.focus(); } }), T(land === 'GB' ? 'Als Charity registriert' : 'Als gemeinnützig anerkannt')) : null,
      f ? el('div', { class: 'rf-list' }, el('h3', { text: T('Das schlagen wir vor') }), el('ul', null, list.map(row))) : null,
      el('p', { class: 'note', text: T('⚖️ Das sind Vorschläge, keine Rechts- oder Steuerberatung. Ob sie für euch passen, müsst ihr selbst prüfen oder fachlich prüfen lassen.') }),
      f ? el('div', { class: 'actions', style: 'justify-content:flex-start' }, el('button', { type: 'button', class: 'btn btn-primary', id: 'rf-save', disabled: busy || (same() && !picked.length) ? true : null, onclick: () => save(list) },
        picked.length ? T('Speichern und Angehaktes übernehmen') : T('Speichern'))) : null,
    ].filter(Boolean));
  }
  draw(); return box;
}
