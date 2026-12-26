// Verwaltung › Rechtliches (nur Admins): Bezahlung und Widerruf, Pauschalreise, Regeln für die Pinnwand.
// Die ersten beiden Karten gehören zu den Einstellungen der Anmeldung (Entwurf + „Speichern“ wie in den anderen Bereichen).
import { LAND, landCode, reiseHinweis } from './laender.js';
import { reiseLuecken } from './pauschalreise.js';
import { T, tf } from './verwaltung-i18n.js';

const EMPTY = { status: '', answers: {}, noAdvance: false, organiser: '', insurerName: '', insurerAddress: '', insurerPhone: '', insurerEmail: '', certificate: '', contact: '', minPeople: null, minUntil: '', mobility: '', entry: '' };
/** Kennzeichen für alles, was die App nicht entscheiden kann. */
export const lawTag = el => el('span', { class: 'law-tag', text: T('⚖️ Rechtsberatung empfohlen') });

export function rechtlichesSection(kit) {
  const { el, help, field, text, seg, sw, changed, draft, payOn, boardCard } = kit;
  const code = () => landCode(window.CV_LAND), law = () => LAND[code()];
  const card = (title, tag, ...kids) => el('div', { class: 'card vw-sec' }, el('div', { class: 'card-h' }, el('h3', { text: title }), tag ? lawTag(el) : null), ...kids);

  function payCard() {
    const d = draft(), auto = law().withdraw;
    const now = d.withdraw === 'own' ? null : d.withdraw === 'off' ? T('Teilnehmende sehen keinen Hinweis.') : auto ? tf('Teilnehmende sehen: „{*}“', T(auto))
      : T('Für dieses Land gibt es keinen vorbereiteten Hinweis – es erscheint nichts.');
    return card(T('Bezahlung und Widerruf'), false,
      help(T('Kostet eine Anmeldung etwas, heißt der Knopf automatisch „Zahlungspflichtig anmelden“. Direkt davor stehen Termin, Leistungen und Gesamtpreis.')),
      field(T('Zahlungsart'), text(() => d.payWay || '', v => { d.payWay = v; }, { max: 120, ph: T('Überweisung'), rule: 'payWay' }),
        T('Steht gleich am Anfang der Anmeldung, zum Beispiel „Überweisung oder bar vor Ort“.'), ['US', 'XX'].includes(code()) ? T('leer = keine Angabe') : T('leer = Überweisung')),
      el('div', { class: 'f' }, el('span', { class: 'lbl', text: T('Hinweis zum Widerrufsrecht') }),
        seg('withdraw', [['auto', T('Automatisch')], ['own', T('Eigener Text')], ['off', T('Kein Hinweis')]], () => d.withdraw || 'auto', v => { d.withdraw = v; }),
        now ? help(now) : null),
      d.withdraw === 'own' ? field(T('Eigener Hinweis'), text(() => d.withdrawText || '', v => { d.withdrawText = v; }, { multi: true, lines: 4, max: 1000, rule: 'withdrawText' }), T('Steht unter dem Gesamtpreis und in der Zusage.')) : null);
  }

  /** Fragenhilfe: Die App ordnet nur ein, entscheiden muss der Veranstalter. */
  function travelCard() {
    const d = draft(); d.travel = { ...EMPTY, ...(d.travel || {}) }; d.travel.answers = d.travel.answers || {};
    const t = d.travel, a = t.answers, r = law().travel, abroad = ['US', 'XX'].includes(code());
    const ask = (key, q) => el('div', { class: 'f' }, el('span', { class: 'lbl', text: q }),
      seg('travel-' + key, [[true, T('Ja')], [false, T('Nein')]], () => a[key], v => { a[key] = v; }));
    const hint = reiseHinweis(code(), a), HINT = {
      ja: ['warn', T('Das spricht für eine Pauschalreise. Dann braucht ihr eine Absicherung und das Formblatt.')],
      nein: ['ok', T('Das spricht gegen eine Pauschalreise.')],
      offen: ['', a.services === undefined ? '' : T('Nach diesen Antworten lässt sich das nicht einordnen.')] }[hint];
    const inp = (key, o = {}) => text(() => t[key] ?? '', v => { t[key] = o.num ? (v.trim() === '' ? null : Number.isFinite(Number(v)) ? Number(v) : v) : v; }, { max: 200, rule: 'travel.' + key, ...o });
    const gaps = t.status === 'ja' ? reiseLuecken(code(), t) : [];
    return card(T('Pauschalreise'), true,
      help(abroad ? T(r.law) : tf('Wer zu einem Gesamtpreis Übernachtung oder Beförderung zusammen mit einem Programm anbietet, kann Reiseveranstalter sein. Dann gelten strenge Pflichten: eine Absicherung gegen Zahlungsunfähigkeit und ein amtliches Formblatt vor der Anmeldung. Geregelt ist das hier: {*}', r.law)), // i18n-ok: Fundstelle im Gesetz
      abroad ? null : el('div', { class: 'vw-sec' },
        ask('services', T('Gehört zum Preis eine Übernachtung oder Beförderung und dazu das Con-Programm?')),
        a.services === true ? [ask('short', T(r.short)), a.short === false ? [r.occasional && ask('occasional', T(r.occasional)), code() === 'CH' ? null : [ask('nonprofit', T(r.nonprofit)), ask('closed', T(r.closed))]] : null] : null,
        HINT[1] ? el('p', { class: 'note ' + HINT[0], role: 'status', text: HINT[1] + ' ' + T('Das ist nur eine Einschätzung – entscheiden müsst ihr.') }) : null),
      el('div', { class: 'f' }, el('span', { class: 'lbl', text: T('Eure Entscheidung') }),
        seg('travel-status', [['', T('Noch offen')], ['nein', T('Keine Pauschalreise')], ['ja', T('Pauschalreise')]], () => t.status, v => { t.status = v; if (v === 'ja' && !t.organiser) t.organiser = ''; })), // i18n-ok: Werte, nicht Texte
      t.status !== 'ja' ? null : el('div', { class: 'vw-sec sub' },
        help(T('Diese Angaben sehen Teilnehmende vor der Anmeldung und in der Zusage, zusammen mit dem vorgeschriebenen Informationsblatt.')),
        gaps.length ? el('p', { class: 'note warn', text: tf('Es fehlt noch: {*}.', gaps.map(g => T(g[1])).join(', ')) }) : null,
        field(T('Reiseveranstalter'), inp('organiser', { max: 120, ph: T('Name des Vereins oder der Firma') })),
        field(T('Notrufnummer oder Kontaktstelle'), inp('contact', { ph: T('z. B. Telefonnummer der Orga während der Con') })),
        code() === 'DE' ? sw(T('Keine Zahlung vor dem Ende der Con'), T('Nur wenn ihr vorher wirklich nichts kassiert und niemanden befördert: Dann ist in Deutschland keine Absicherung nötig (§ 651r Abs. 1 BGB).'), () => t.noAdvance === true, v => { t.noAdvance = v; }) : null,
        code() === 'DE' && t.noAdvance ? null : el('div', { class: 'vw-sec' }, el('h4', { class: 'sub-h', text: T('Absicherung gegen Zahlungsunfähigkeit') }),
          el('div', { class: 'cols' }, field(T('Name des Absicherers'), inp('insurerName', { max: 120, ph: T('Versicherung, Garantiefonds oder Bank') })), field(T('Telefon des Absicherers'), inp('insurerPhone', { max: 60 }))),
          el('div', { class: 'cols' }, field(T('Anschrift des Absicherers'), inp('insurerAddress')), field(T('E-Mail des Absicherers'), inp('insurerEmail', { max: 120, type: 'email', mode: 'email' }))),
          field(T('Sicherungsschein'), inp('certificate', { max: 300, ph: T('Nummer oder Link') }), code() === 'DE' ? T('Den Sicherungsschein müsst ihr zusätzlich jeder Person geben, bevor ihr Geld annehmt.') : null, T('optional'))),
        el('div', { class: 'cols' }, field(T('Mindestteilnehmerzahl'), inp('minPeople', { type: 'number', mode: 'numeric', num: true }), null, T('optional')),
          field(T('Absage spätestens am'), inp('minUntil', { type: 'date' }), null, T('optional'))),
        field(T('Eignung bei eingeschränkter Mobilität'), inp('mobility', { multi: true, lines: 2, max: 400 }), null, T('optional')),
        field(T('Pass, Visum und Gesundheitsvorschriften'), inp('entry', { multi: true, lines: 2, max: 600 }), T('Nötig, wenn Teilnehmende aus einem anderen Land anreisen.'), T('optional'))));
  }
  return { id: 'rechtliches', ic: '⚖️', title: T('Rechtliches'), sub: T('Bezahlung, Widerruf, Pauschalreise, Regeln für die Pinnwand'),
    render: () => el('div', { class: 'vw-sec' },
      help(T('Hinweise und Pflichtangaben für das Land des Veranstalters (Einstellungen › Land & Recht). Die App ersetzt keine Rechtsberatung.')),
      payOn() ? payCard() : null, payOn() ? travelCard() : null, boardCard ? boardCard() : null) };
}
