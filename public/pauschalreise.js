// Pauschalreise: Pflichtinformationen vor der Anmeldung und in der Bestätigungsmail. Von Server und Browser gemeinsam genutzt, ohne DOM.
// Ob eine Con eine Pauschalreise ist, entscheidet der Veranstalter (Verwaltung › Rechtliches); die App zeigt dann die Formblätter:
//   DE  Anlage 11 zu Art. 250 § 2 Abs. 1 EGBGB        AT  Anhang I Teil A Pauschalreisegesetz
//   GB  Schedule 2 Package Travel Regulations 2018     CH  kein Formblatt, nur die Angaben nach Art. 4 und 6 PRG
// Der Wortlaut ist vorgeschrieben: hier nichts umformulieren, sondern an der Quelle nachlesen (docs/Rechtsraeume.md).
import { landCode } from './laender.js';

const RIGHTS_DE = c => [
  'Die Reisenden erhalten alle wesentlichen Informationen über die Pauschalreise vor Abschluss des Pauschalreisevertrags.',
  'Es haftet immer mindestens ein Unternehmer für die ordnungsgemäße Erbringung aller im Vertrag inbegriffenen Reiseleistungen.',
  'Die Reisenden erhalten eine Notruftelefonnummer oder Angaben zu einer Kontaktstelle, über die sie sich mit dem Reiseveranstalter oder dem Reisebüro in Verbindung setzen können.',
  'Die Reisenden können die Pauschalreise – innerhalb einer angemessenen Frist und unter Umständen unter zusätzlichen Kosten – auf eine andere Person übertragen.',
  'Der Preis der Pauschalreise darf nur erhöht werden, wenn bestimmte Kosten (zum Beispiel Treibstoffpreise) sich erhöhen und wenn dies im Vertrag ausdrücklich vorgesehen ist, und in jedem Fall bis spätestens 20 Tage vor Beginn der Pauschalreise. Wenn die Preiserhöhung 8 % des Pauschalreisepreises übersteigt, kann der Reisende vom Vertrag zurücktreten. Wenn sich ein Reiseveranstalter das Recht auf eine Preiserhöhung vorbehält, hat der Reisende das Recht auf eine Preissenkung, wenn die entsprechenden Kosten sich verringern.',
  'Die Reisenden können ohne Zahlung einer Rücktrittsgebühr vom Vertrag zurücktreten und erhalten eine volle Erstattung aller Zahlungen, wenn einer der wesentlichen Bestandteile der Pauschalreise mit Ausnahme des Preises erheblich geändert wird. Wenn der für die Pauschalreise verantwortliche Unternehmer die Pauschalreise vor Beginn der Pauschalreise absagt, haben die Reisenden Anspruch auf eine Kostenerstattung und unter Umständen auf eine Entschädigung.',
  'Die Reisenden können bei Eintritt außergewöhnlicher Umstände vor Beginn der Pauschalreise ohne Zahlung einer Rücktrittsgebühr vom Vertrag zurücktreten, beispielsweise wenn am Bestimmungsort schwerwiegende Sicherheitsprobleme bestehen, die die Pauschalreise voraussichtlich beeinträchtigen.',
  'Zudem können die Reisenden jederzeit vor Beginn der Pauschalreise gegen Zahlung einer angemessenen und vertretbaren Rücktrittsgebühr vom Vertrag zurücktreten.',
  'Können nach Beginn der Pauschalreise wesentliche Bestandteile der Pauschalreise nicht vereinbarungsgemäß durchgeführt werden, so sind dem Reisenden angemessene andere Vorkehrungen ohne Mehrkosten anzubieten. Der Reisende kann ohne Zahlung einer Rücktrittsgebühr vom Vertrag zurücktreten' + (c === 'DE' ? ' (in der Bundesrepublik Deutschland heißt dieses Recht „Kündigung“)' : '') + ', wenn Leistungen nicht gemäß dem Vertrag erbracht werden und dies erhebliche Auswirkungen auf die Erbringung der vertraglichen Pauschalreiseleistungen hat und der Reiseveranstalter es versäumt, Abhilfe zu schaffen.',
  'Der Reisende hat Anspruch auf eine Preisminderung und/oder Schadenersatz, wenn die Reiseleistungen nicht oder nicht ordnungsgemäß erbracht werden.',
  'Der Reiseveranstalter leistet dem Reisenden Beistand, wenn dieser sich in Schwierigkeiten befindet.',
  'Im Fall der Insolvenz des Reiseveranstalters oder – in einigen Mitgliedstaaten – des Reisevermittlers werden Zahlungen zurückerstattet. Tritt die Insolvenz des Reiseveranstalters oder, sofern einschlägig, des Reisevermittlers nach Beginn der Pauschalreise ein und ist die Beförderung Bestandteil der Pauschalreise, so wird die Rückbeförderung der Reisenden gewährleistet.',
];
const RIGHTS_EN = [
  'Travellers will receive all essential information about the package before concluding the package travel contract.',
  'There is always at least one trader who is liable for the proper performance of all the travel services included in the contract.',
  'Travellers are given an emergency telephone number or details of a contact point where they can get in touch with the organiser or the travel agent.',
  'Travellers may transfer the package to another person, on reasonable notice and possibly subject to additional costs.',
  'The price of the package may only be increased if specific costs rise (for instance, fuel prices) and if expressly provided for in the contract, and in any event not later than 20 days before the start of the package. If the price increase exceeds 8 % of the price of the package, the traveller may terminate the contract. If the organiser reserves the right to a price increase, the traveller has a right to a price reduction if there is a decrease in the relevant costs.',
  'Travellers may terminate the contract without paying any termination fee and get a full refund of any payments if any of the essential elements of the package, other than the price, are changed significantly. If before the start of the package the trader responsible for the package cancels the package, travellers are entitled to a refund and compensation where appropriate.',
  'Travellers may terminate the contract without paying any termination fee before the start of the package in the event of exceptional circumstances, for instance if there are serious security problems at the destination which are likely to affect the package.',
  'Additionally, travellers may at any time before the start of the package terminate the contract in return for an appropriate and justifiable termination fee.',
  'If, after the start of the package, significant elements of the package cannot be provided as agreed, suitable alternative arrangements will have to be offered to the traveller at no extra cost. Travellers may terminate the contract without paying any termination fee, where services are not performed in accordance with the contract and this substantially affects the performance of the package and the organiser fails to remedy the problem.',
  'Travellers are also entitled to a price reduction or compensation for damages or both where the travel services are not performed or are improperly performed.',
  'The organiser has to provide assistance if the traveller is in difficulty.',
];
const INSOLVENCY_EN = eu => eu
  ? 'If the organiser or, in some Member States, the retailer becomes insolvent, payments will be refunded. If the organiser or, where applicable, the retailer becomes insolvent after the start of the package and if transport is included in the package, repatriation of the travellers is secured.'
  : 'If the organiser or the retailer becomes insolvent, payments will be refunded. If the organiser or, where applicable, the retailer becomes insolvent after the start of the package and if transport is included in the package, repatriation of the travellers is secured.';
const LAW = {
  DE: { de: 'Richtlinie (EU) 2015/2302 in der in das nationale Recht umgesetzten Form', en: 'Directive (EU) 2015/2302 as transposed into the national law', url: 'http://www.umsetzung-richtlinie-eu2015-2302.de' },
  AT: { de: 'Richtlinie (EU) 2015/2302 in der in das nationale Recht umgesetzten Form', en: 'Directive (EU) 2015/2302 as transposed into the national law', url: 'https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=20009859' },
  GB: { en: 'The Package Travel and Linked Travel Arrangements Regulations 2018', url: 'https://www.legislation.gov.uk/uksi/2018/634/contents' },
  CH: { de: 'Bundesgesetz über Pauschalreisen (SR 944.3)', en: 'Swiss Federal Act on Package Travel (SR 944.3)', url: 'https://www.fedlex.admin.ch/eli/cc/1993/3152_3152_3152/de' },
};
/** Mit amtlichem Formblatt; in den anderen Ländern stehen nur die Angaben. */
export const FORMBLATT = ['DE', 'AT', 'GB'];
export const TRAVEL_FIELDS = ['organiser', 'insurerName', 'insurerAddress', 'insurerPhone', 'insurerEmail', 'certificate', 'contact', 'minPeople', 'minUntil', 'mobility', 'entry'];
/** In Deutschland braucht keine Absicherung, wer vor dem Ende der Reise nichts kassiert und niemanden befördert (§ 651r Abs. 1 BGB). */
export const ohneAbsicherung = (code, t) => landCode(code) === 'DE' && t.noAdvance === true;

/** Fehlende Angaben, ohne die „Ja, Pauschalreise“ nicht gespeichert werden kann: [Feld, Bezeichnung]. */
export function reiseLuecken(code, t) {
  const need = [['organiser', 'Reiseveranstalter'], ['contact', 'Notrufnummer oder Kontaktstelle']];
  if (['DE', 'AT', 'CH', 'GB'].includes(landCode(code)) && !ohneAbsicherung(code, t)) need.push(['insurerName', 'Name des Absicherers'], ['insurerAddress', 'Anschrift des Absicherers'], ['insurerPhone', 'Telefon des Absicherers'], ['insurerEmail', 'E-Mail des Absicherers']);
  return need.filter(([k]) => !String(t[k] || '').trim());
}
/**
 * Angaben für Anmeldeseite und Mail – null, wenn die Con keine Pauschalreise ist.
 * t: Angaben des Veranstalters; day(datum) schreibt ein Datum in der Sprache des Lesers.
 */
export function reiseInfo(code, t, lang, day = d => d) {
  if (!t || t.status !== 'ja') return null;
  const c = landCode(code), de = lang !== 'en', free = ohneAbsicherung(c, t), who = t.organiser, by = t.insurerName;
  const reach = [t.insurerAddress, t.insurerPhone, t.insurerEmail].map(x => String(x || '').trim()).filter(Boolean).join(', ').replace(/\n/g, ', ');
  const L = (a, b) => (de ? a : b), facts = [
    [L('Reiseveranstalter', 'Organiser'), who], [L('Notruf oder Kontaktstelle', 'Emergency number or contact point'), t.contact],
    free || !by ? null : [L('Insolvenzabsicherung', 'Insolvency protection'), [by, reach].filter(Boolean).join(', ')], t.certificate && !free ? [L('Sicherungsschein', 'Certificate'), t.certificate] : null,
    t.minPeople ? [L('Mindestteilnehmerzahl', 'Minimum number of participants'), L(t.minPeople + ' Personen' + (t.minUntil ? '. Wird sie nicht erreicht, sagen wir spätestens am ' + day(t.minUntil) + ' ab.' : ''), t.minPeople + ' people' + (t.minUntil ? '. If it is not reached, we will cancel by ' + day(t.minUntil) + ' at the latest.' : ''))] : null,
    t.mobility ? [L('Eignung bei eingeschränkter Mobilität', 'Suitability for people with reduced mobility'), t.mobility] : null,
    t.entry ? [L('Pass, Visum und Gesundheitsvorschriften', 'Passport, visa and health requirements'), t.entry] : null].filter(Boolean);
  const law = LAW[c] ? { label: (de && LAW[c].de) || LAW[c].en, url: LAW[c].url } : null;
  if (c === 'GB') return { title: 'Package travel information', facts, law, moreTitle: 'More information on key rights under the Package Travel and Linked Travel Arrangements Regulations 2018',
    intro: ['The combination of travel services offered to you is a package within the meaning of the Package Travel and Linked Travel Arrangements Regulations 2018.',
      'Therefore, you will benefit from all rights applying to packages. ' + who + ' will be fully responsible for the proper performance of the package as a whole.',
      'Additionally, as required by law, ' + who + ' has protection in place to refund your payments and, where transport is included in the package, to ensure your repatriation in the event that it becomes insolvent.'],
    rights: [...RIGHTS_EN, INSOLVENCY_EN(false) + ' ' + who + ' has taken out insolvency protection with ' + by + '. Travellers may contact this entity (' + reach + ') if services are denied because of ' + who + '’s insolvency.'] };
  if (c === 'DE' || c === 'AT') {
    if (de) {
      const rights = RIGHTS_DE(c);
      if (!free) rights[rights.length - 1] += ' ' + who + ' hat eine Insolvenzabsicherung mit ' + by + ' abgeschlossen. Die Reisenden können diese Einrichtung (' + reach + ') kontaktieren, wenn ihnen Leistungen aufgrund der Insolvenz von ' + who + ' verweigert werden.';
      return { title: 'Informationen zur Pauschalreise', facts, law, moreTitle: 'Weiterführende Informationen zu Ihren wichtigsten Rechten nach der Richtlinie (EU) 2015/2302',
        intro: ['Bei der Ihnen angebotenen Kombination von Reiseleistungen handelt es sich um eine Pauschalreise im Sinne der Richtlinie (EU) 2015/2302.',
          'Daher können Sie alle EU-Rechte in Anspruch nehmen, die für Pauschalreisen gelten. Das Unternehmen ' + who + ' trägt die volle Verantwortung für die ordnungsgemäße Durchführung der gesamten Pauschalreise.',
          free ? '' : 'Zudem verfügt das Unternehmen ' + who + ' über die gesetzlich vorgeschriebene Absicherung für die Rückzahlung Ihrer Zahlungen und, falls der Transport in der Pauschalreise inbegriffen ist, zur Sicherstellung Ihrer Rückbeförderung im Fall seiner Insolvenz.'].filter(Boolean), rights };
    }
    return { title: 'Package travel information', facts, law, moreTitle: 'More information on key rights under Directive (EU) 2015/2302',
      intro: ['The combination of travel services offered to you is a package within the meaning of Directive (EU) 2015/2302.',
        'Therefore, you will benefit from all EU rights applying to packages. ' + who + ' will be fully responsible for the proper performance of the package as a whole.',
        free ? '' : 'Additionally, as required by law, ' + who + ' has protection in place to refund your payments and, where transport is included in the package, to ensure your repatriation in the event that it becomes insolvent.'].filter(Boolean),
      rights: [...RIGHTS_EN, INSOLVENCY_EN(true) + (free ? '' : ' ' + who + ' has taken out insolvency protection with ' + by + '. Travellers may contact this entity (' + reach + ') if services are denied because of ' + who + '’s insolvency.')] };
  }
  return { title: L('Informationen zur Pauschalreise', 'Package travel information'), facts, law, moreTitle: '', rights: [],
    intro: [L('Diese Con ist eine Pauschalreise. Verantwortlich für alle Leistungen ist ' + who + '.', 'This con is a package holiday. ' + who + ' is responsible for all services.')] };
}
/** Dieselben Angaben als Text für die Bestätigungsmail (dauerhafter Datenträger). */
export function reiseText(i) {
  if (!i) return '';
  return [i.title, ...i.intro, i.facts.map(([k, v]) => k + ': ' + v).join('\n'), i.rights.length ? i.moreTitle + ':\n' + i.rights.map(r => '– ' + r).join('\n') : '', i.law ? i.law.label + ': ' + i.law.url : ''].filter(Boolean).join('\n\n');
}
