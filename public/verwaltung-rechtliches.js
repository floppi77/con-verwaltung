// Verwaltung › Rechtliches (nur Admins): Widerruf, Pauschalreise, Regeln für die Pinnwand.
// Die ersten beiden Karten gehören zu den Einstellungen der Anmeldung (Entwurf + „Speichern“ wie in den anderen Bereichen).
import { LAND, landCode, reiseFrage, reiseHilfe } from './laender.js';
import { reiseLuecken } from './pauschalreise.js';
import { T, tf } from './verwaltung-i18n.js';

const EMPTY = { status: '', answers: {}, noAdvance: false, organiser: '', insurerName: '', insurerAddress: '', insurerPhone: '', insurerEmail: '', certificate: '', contact: '', minPeople: null, minUntil: '', mobility: '', entry: '' };
/** Kennzeichen für alles, was die App nicht entscheiden kann. */
export const lawTag = el => el('span', { class: 'law-tag', text: T('⚖️ Rechtsberatung empfohlen') });

export function rechtlichesSection(kit) {
  const { el, help, field, text, seg, sw, changed, draft, payOn, boardCard, foldCard, foldWarn } = kit;
  const code = () => landCode(window.CV_LAND), law = () => LAND[code()];
  const card = (title, ...kids) => el('div', { class: 'card vw-sec' }, el('div', { class: 'card-h' }, el('h3', { text: title })), ...kids);

  function withdrawCard() {
    const d = draft(), auto = law().withdraw;
    const now = d.withdraw === 'own' ? null : d.withdraw === 'off' ? T('Teilnehmende sehen keinen Hinweis.') : auto ? tf('Teilnehmende sehen: „{*}“', T(auto))
      : T('Für dieses Land gibt es keinen vorbereiteten Hinweis, es erscheint nichts.');
    return card(T('Widerrufsrecht'),
      el('div', { class: 'f' }, el('span', { class: 'lbl', text: T('Hinweis zum Widerrufsrecht') }),
        seg('withdraw', [['auto', T('Automatisch')], ['own', T('Eigener Text')], ['off', T('Kein Hinweis')]], () => d.withdraw || 'auto', v => { d.withdraw = v; }),
        now ? help(now) : null),
      d.withdraw === 'own' ? field(T('Eigener Hinweis'), text(() => d.withdrawText || '', v => { d.withdrawText = v; }, { multi: true, lines: 4, max: 1000, rule: 'withdrawText' }), T('Steht unter dem Gesamtpreis und in der Zusage.')) : null);
  }

  /** Fragenhilfe: Die App ordnet nur ein, entscheiden muss der Veranstalter. */
  function travelCard() {
    const d = draft(); d.travel = { ...EMPTY, ...(d.travel || {}) }; d.travel.answers = d.travel.answers || {};
    const t = d.travel, a = t.answers, r = law().travel, abroad = ['US', 'XX'].includes(code());
    const ask = key => { const [q, more] = reiseFrage(code(), key); return el('div', { class: 'f' }, el('span', { class: 'lbl', text: T(q) }), more ? help(T(more)) : null,
      seg('travel-' + key, [[true, T('Ja')], [false, T('Nein')]], () => a[key], v => { a[key] = v; })); };
    const { ask: keys, result, why } = reiseHilfe(code(), a), then = ' ' + T('Dann braucht ihr eine Absicherung und das Formblatt.'), WHY = {
      none: T('Spricht gegen eine Pauschalreise: Ohne Übernachtung und Beförderung fehlt die zweite Reiseleistung.'),
      stay: T('Spricht gegen eine Pauschalreise: Die Übernachtung ist die einzige Reiseleistung. Vorsicht, wenn ihr ein Spielprogramm als Hauptsache bewerbt, dann kann es anders aussehen.'),
      transport: T('Spricht gegen eine Pauschalreise: Die Beförderung ist die einzige Reiseleistung.'),
      minor: T('Spricht gegen eine Pauschalreise: Die Extras sind nur Nebensache.'),
      short: T('Spricht gegen eine Pauschalreise: Kurze Tagesreisen ohne Übernachtung sind ausgenommen.'),
      occasional: T('Spricht gegen die Pflichten: Wer nur gelegentlich Reisen organisiert, gilt in der Schweiz nicht als Reiseveranstalter.'),
      exempt: T('Spricht gegen die Pflichten: Die Ausnahme passt, denn alle drei Punkte kommen zusammen: gelegentlich, ohne Gewinnabsicht und nur für einen begrenzten Kreis.'),
      both: T('Spricht für eine Pauschalreise: Übernachtung und Beförderung sind zwei verschiedene Reiseleistungen.') + then,
      major: T('Spricht für eine Pauschalreise: Zur Übernachtung oder Beförderung kommt ein Extra mit Gewicht dazu.') + then };
    const HINT = result === 'offen' ? (keys.some(k => a[k] !== undefined) ? ['', T('Beantworte noch die übrigen Fragen, dann bekommst du eine Einschätzung.')] : ['', ''])
      : [result === 'ja' ? 'warn' : 'ok', WHY[why] + ' ' + T('Das ist nur eine Einschätzung. Entscheiden müsst ihr.')];
    const examples = () => el('details', { class: 'more' }, el('summary', { text: T('Beispiele') }), el('ul', null, [
      T('Wochenende in einer gemieteten Jugendherberge mit Vollverpflegung, alle reisen selbst an und bringen ihre Spiele mit, kein festes Programm außer der Begrüßung: spricht gegen eine Pauschalreise.'),
      T('Brettspielwochenende auf einem Kreuzfahrtschiff: spricht für eine Pauschalreise, denn Kabine und Fahrt zählen beide.'),
      T('Hotelwochenende, bei dem ihr mit Workshops und einem Turnier werbt und diese im Preis stecken: kann eine Pauschalreise sein.')].map(x => el('li', { text: x }))));
    const inp = (key, o = {}) => text(() => t[key] ?? '', v => { t[key] = o.num ? (v.trim() === '' ? null : Number.isFinite(Number(v)) ? Number(v) : v) : v; }, { max: 200, rule: 'travel.' + key, ...o });
    const gaps = t.status === 'ja' ? reiseLuecken(code(), t) : [];
    // Kopf: zeigt auch zugeklappt, was entschieden ist und was noch fehlt
    const tags = el('span', { class: 'fold-tags' }), paint = () => tags.replaceChildren(...[
      t.status === '' ? foldWarn(T('Noch offen')) : el('span', { class: 'fold-tag', text: T(t.status === 'ja' ? 'Pauschalreise' : 'Keine Pauschalreise') }),
      t.status === 'ja' && reiseLuecken(code(), t).length ? foldWarn(T('Angaben fehlen')) : null, lawTag(el)].filter(Boolean));
    paint();
    const fold = foldCard('travel', el('h3', { text: T('Pauschalreise') }), '', { keep: true, tag: tags },
      help(abroad ? T(r.law) : tf('Eine Pauschalreise verbindet mindestens zwei verschiedene Reiseleistungen, zum Beispiel Übernachtung und Beförderung. Dann gelten strenge Pflichten: eine Absicherung gegen Zahlungsunfähigkeit und ein amtliches Formblatt vor der Anmeldung. Geregelt ist das hier: {*}', r.law)), // i18n-ok: Fundstelle im Gesetz
      abroad ? null : el('div', { class: 'vw-sec' },
        examples(), keys.map(ask),
        HINT[1] ? el('p', { class: 'note ' + HINT[0], role: 'status', text: HINT[1] }) : null),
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
    fold.addEventListener('input', paint);
    return fold;
  }
  return { id: 'rechtliches', ic: '⚖️', title: T('Rechtliches'), sub: T('Widerruf, Pauschalreise, Regeln für die Pinnwand'),
    render: () => el('div', { class: 'vw-sec' },
      help(T('Vorschläge für das Land des Veranstalters (Einstellungen › Land & Recht). Alles hier ist rechtlich ungeprüft, auch ohne die Kennzeichnung mit der Waage. Die App ersetzt keine Rechtsberatung.')),
      payOn() ? withdrawCard() : null, payOn() ? travelCard() : null, boardCard ? boardCard() : null) };
}
