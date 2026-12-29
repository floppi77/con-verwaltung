// Einstellungen › Land & Recht: Land des Veranstalters. Bestimmt Vorlagen, Hinweise, Rechnungen, Zahlungswege und Fristen – nicht die Sprache.
// Die Regeln je Land stehen in laender.js, die offenen Rechtsfragen in rechtspunkte.js.
import { LAND, LAENDER, landCode } from './laender.js';
import { punkteFuer } from './rechtspunkte.js';
import { rechtsformCard } from './rechtsform-karte.js';
import { limitsLink } from './finanz-hinweis.js';
import { T, tf } from './verwaltung-i18n.js';

/** Auswahlliste der Länder; note: Text der ersten Zeile, solange noch nichts gewählt ist. */
export function landSelect(el, value, chosen, onchange, id = 'land') {
  return el('select', { id, onchange }, [...(chosen ? [] : [el('option', { value: '', text: T('Bitte wählen') })]),
    ...LAENDER.map(c => el('option', { value: c, selected: chosen && c === value ? true : null, text: T(LAND[c].name) }))]);
}
/** Was das Land in der App bestimmt – für die Auswahl in Einstellungen und Assistent. */
export function landFacts(el, code) {
  const r = LAND[landCode(code)], li = (a, b) => el('li', null, el('b', { text: T(a) + ': ' }), b);
  return el('ul', { class: 'land-facts' },
    li('Kontaktseite', T(r.page) + (r.pageLaw ? ' (' + r.pageLaw + ')' : '')), // i18n-ok: Fundstelle im Gesetz
    r.currency ? li('Übliche Währung', r.currency) : null,
    li('Überweisung', T({ iban: 'IBAN und BIC', uk: 'Sort Code und Kontonummer', us: 'Routing-Nummer und Kontonummer', all: 'alle Kontoarten' }[r.pay])),
    li('Weitere Zahlungswege', T({ CH: 'PayPal oder eigene wie TWINT oder bar vor Ort.', GB: 'PayPal oder eigene wie bar vor Ort.', US: 'PayPal oder eigene wie Venmo, Zelle oder Scheck.', XX: 'PayPal oder eigene wie bar vor Ort, in Euro auch Wero.' }[landCode(code)] || 'PayPal, Wero, Karte oder eigene wie SEPA-Lastschrift.') + ' ' + T('Welche ihr anbietet, wählst du in jeder Con unter Zahlung.')),
    li('Steuer auf Rechnungen', T(r.tax.name) + ' – ' + T(r.tax.rates)),
    li('Belege aufheben', T(r.keepText)));
}
/** Gilt für jedes Land, auch für Deutschland: Keine Vorlage ist anwaltlich geprüft. */
export const draftNote = el => el('p', { class: 'note', text: T('⚖️ Alle Vorlagen und Hinweise der App sind Entwürfe, auch die für Deutschland. Sie sind nachgeschlagen, aber nicht rechtlich geprüft.') });
/** Rechnungen und Auswertungen: Was die Finanzfunktionen leisten, steht schon hier, damit es jeder vor der ersten Nutzung lesen kann. */
export const financeNote = el => el('p', { class: 'note' }, T('Rechnungen und Auswertungen rechnet die App mit euren Angaben. Ob sie steuerlich stimmen, prüft ihr selbst.'), ' ', limitsLink(el));
export function landRechtSection(kit) {
  const { el, rootApi, toast, help, field, render } = kit;
  let data = null, err = '', draft = '', addr = '', formBox = null; // formBox: bleibt beim Neuzeichnen stehen, sonst ginge die Auswahl verloren
  async function load() {
    try { data = await rootApi('admin/land'); draft = data.chosen ? data.land : ''; addr = data.address || ''; err = ''; formBox = data.chosen ? rechtsformCard({ el, api: rootApi, toast }, data) : null; } catch (e) { err = e.message; }
    render();
  }
  /** Nach dem Wechsel: eigene Texte und fertige Rechnungen bleiben – das sollte jemand durchsehen. */
  const after = () => el('div', { class: 'note' }, el('b', { text: T('Das ändert sich nicht von selbst') }),
    el('ul', null, ['Kontaktseite und Datenschutztext: Die neue Vorlage fügst du dort selbst ein.', 'Währung: Sie steht unter Name & Farbschema.', 'Rechnungen: Steuer, Hinweistext und Nummernkreis stehen in jeder Con unter Rechnungen. Fertige Rechnungen bleiben, wie sie sind.', 'Einladungen, Mailtexte und Stornoregel eurer Cons.'].map(x => el('li', { text: T(x) }))));
  function card() {
    const save = el('button', { type: 'button', class: 'btn btn-primary', disabled: !draft || (data.chosen && draft === data.land) ? true : null, onclick: async () => {
      save.disabled = true;
      try { await rootApi('admin/land', { land: draft }); location.reload(); } catch (e) { toast(e.message, 6000); save.disabled = false; } // neu laden: Land steckt in allen Texten der Seite
    } }, T('Speichern'));
    return el('div', { class: 'card vw-sec' }, el('h2', { style: 'margin:0;font-size:18px', text: T('Land des Veranstalters') }),
      help(T('In welchem Land sitzt ihr als Verein, Firma oder Person? Danach richten sich Vorlagen, Hinweise, Rechnungen und Zahlungswege. Die Sprache der App ändert sich dadurch nicht.')),
      data.chosen ? null : el('p', { class: 'note', text: T('Noch nicht gewählt. Bis dahin gilt Deutschland.') }),
      field(T('Land'), landSelect(el, draft, !!draft || data.chosen, e => { draft = e.target.value; render(); })),
      draft ? landFacts(el, draft) : null,
      draftNote(el), financeNote(el),
      draft && draft !== data.land ? after() : null,
      el('div', { class: 'actions', style: 'justify-content:flex-start' }, save));
  }
  function addressCard() {
    const must = !!LAND[landCode(data.land)].mailAddress;
    const ta = el('textarea', { rows: '3', maxlength: '300', translate: 'no', placeholder: T('Name, Straße, Ort') }); ta.value = addr;
    const save = el('button', { type: 'button', class: 'btn btn-soft', disabled: addr.trim() === (data.address || '') ? true : null, onclick: async () => {
      save.disabled = true;
      try { const r = await rootApi('admin/land', { address: ta.value }); data.address = addr = r.address; toast(T('Gespeichert.')); render(); } catch (e) { toast(e.message, 6000); save.disabled = false; }
    } }, T('Speichern'));
    ta.addEventListener('input', () => { addr = ta.value; save.disabled = addr.trim() === (data.address || ''); });
    return el('div', { class: 'card vw-sec' }, el('h2', { style: 'margin:0;font-size:18px', text: T('Postanschrift in Einladungs-Mails') }),
      help(must ? T('In den USA muss in jeder Einladung eure Postanschrift stehen (CAN-SPAM Act). Ohne Anschrift verschickt die App keine Einladungen. Ein Postfach ist dort erlaubt.')
        : T('Freiwillig: Steht hier eine Anschrift, erscheint sie unten in jeder Einladungs-Mail.')),
      must && !(data.address || '') ? el('p', { class: 'note', text: T('Es fehlt noch eine Postanschrift.') }) : null,
      field(T('Postanschrift'), ta), el('div', { class: 'actions', style: 'justify-content:flex-start' }, save));
  }
  const points = () => el('div', { class: 'card vw-sec' }, el('h2', { style: 'margin:0;font-size:18px', text: T('⚖️ Bitte rechtlich beraten lassen') }),
    el('p', { class: 'note warn', text: T('Alle Vorlagen, Voreinstellungen und Vorschläge der App sind rechtlich ungeprüft, auch zu Themen, die hier nicht stehen. Ob sie für euch passen, müsst ihr selbst prüfen oder fachlich prüfen lassen.') }),
    help(T('Bei den folgenden Punkten ist eine Beratung besonders wichtig, am besten vor der ersten öffentlichen Con. Ansprechpartner sind zum Beispiel euer Verband, eine Steuerberatung oder eine Anwaltskanzlei.')),
    el('ul', { class: 'law-points' }, punkteFuer(landCode(data.land)).map(p => el('li', null, el('b', { text: T(p.title) }), el('span', { text: T(p.text) })))),
    el('p', { class: 'help' }, T('Die Liste ist nicht vollständig. Die App ersetzt keine Rechtsberatung.'), ' ',
      el('a', { href: 'https://github.com/floppi77/con-verwaltung/blob/main/docs/Rechtsraeume.md', target: '_blank', rel: 'noopener', text: T('Alle Regeln mit Quellen') })));
  return { id: 'land', ic: '⚖️', title: 'Land & Recht', sub: 'Welches Recht für Vorlagen, Rechnungen und Hinweise gilt', refresh: () => { data = null; },
    render: () => {
      if (!data && !err) load();
      if (err) return el('div', { class: 'card' }, el('div', { class: 'err', text: err }));
      if (!data) return el('div', { class: 'card' }, help(T('Lädt …')));
      return el('div', { class: 'vw-sec' }, kit.viewOnly(card()), formBox && kit.viewOnly(formBox), kit.viewOnly(addressCard()), points());
    } };
}
