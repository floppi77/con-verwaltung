/**
 * Text der Mail, mit der eine Rechnung verschickt wird – je Ausführung in der Sprache der Rechnung (Wortlaut der Rechnungsvorlage,
 * keine Oberfläche; wird deshalb nicht wie die Oberflächentexte übersetzt).
 */
import { dateText, hasAccount, type Snapshot } from './layout';

export function invoiceMail(s: Snapshot, o: { host: string; code: string }): { subject: string; body: string } {
  const eur = (c: number, v: Snapshot['variant']) => new Intl.NumberFormat(v === 'de' ? (s.currency === 'CHF' || s.land === 'CH' ? 'de-CH' : 'de-DE') : v, { style: 'currency', currency: s.currency ?? 'EUR' }).format(c / 100);
  const v = s.variant, de = v === 'de', credit = s.kind === 'cancellation';
  const who = (s.recipient.name || s.recipient.company).trim();
  const paid = !!s.paid && s.paid.amount >= s.gross;
  const acct = !hasAccount(s.issuer) ? '' : [s.issuer.bank, s.issuer.sortCode && 'Sort code ' + s.issuer.sortCode, s.issuer.routing && 'Routing ' + s.issuer.routing, s.issuer.accountNo && (de ? 'Kontonummer ' : 'Account ') + s.issuer.accountNo, s.issuer.iban && 'IBAN ' + s.issuer.iban, s.issuer.bic && 'BIC ' + s.issuer.bic].filter(Boolean).join(' · ');
  const title = s.phase === 'advance' ? (de ? 'Anzahlungsrechnung' : 'Advance invoice')
    : s.phase === 'final' ? (de ? 'Schlussrechnung' : 'Final invoice') : de ? 'Rechnung' : 'Invoice';
  const only = !!s.ways?.only, extra = s.ways ? (only ? ' ' : '\n') + (de ? (only ? 'Zahlungsweg: ' : 'Auch möglich: ') + s.ways.names + '. Wie das geht, steht in deiner Zusage und unter „Meine Anmeldung“.' : (only ? 'Payment option: ' : 'Also possible: ') + s.ways.names + '. How to pay is explained in your confirmation and under “My registration”.') : '';
  const balance = eur(s.gross - (s.paid?.amount ?? 0),v);
  const lines: string[] = [];
  if (de) {
    lines.push('Guten Tag ' + who + ',', '', credit ? 'anbei die Stornorechnung ' + s.number + ' zu „' + s.conName + '“ als PDF (Gutschrift ' + eur(-s.gross, v) + ').'
      : 'anbei die ' + title + ' ' + s.number + ' zu „' + s.conName + '“ über ' + eur(s.gross, v) + ' als PDF.');
    if (!credit) lines.push(paid ? 'Der Betrag ist bereits bei uns eingegangen. Vielen Dank!' : (only ? 'Bitte zahle ' : 'Bitte überweise ') + balance + ' bis zum ' + dateText(s.dueDate || s.issueDate, v) + ' unter Angabe von „' + s.ref + '“.' + (acct && !only ? '\n' + acct : '') + extra);
    lines.push('', o.code ? 'Sicherheitshinweis: Prüfe Kontoverbindung und Betrag auf ' + o.host + '/rechnung-pruefen (Adresse selbst eintippen) mit der Rechnungsnummer und dem Kontrollcode ' + o.code + '.' : '',
      'Hat sich die Kontoverbindung gegenüber früher geändert, frage bitte immer telefonisch beim Aussteller nach.', '', 'Viele Grüße', s.issuer.name);
  } else {
    lines.push('Hello ' + who + ',', '', credit ? 'please find attached credit note ' + s.number + ' for “' + s.conName + '” (credit ' + eur(-s.gross, v) + ') as a PDF.'
      : 'please find attached ' + title.toLowerCase() + ' ' + s.number + ' for “' + s.conName + '” for ' + eur(s.gross, v) + ' as a PDF.');
    if (!credit) lines.push(paid ? 'The amount has already been received. Thank you!' : 'Please pay ' + balance + ' by ' + dateText(s.dueDate || s.issueDate, v) + ', quoting “' + s.ref + '”.' + (acct && !only ? '\n' + acct : '') + extra);
    lines.push('', o.code ? 'Security note: Please check the bank details and amount at ' + o.host + '/rechnung-pruefen (type the address yourself) using the invoice number and the check code ' + o.code + '.' : '',
      'If the bank details differ from before, please always confirm them with the issuer by phone.', '', 'Kind regards', s.issuer.name);
  }
  return { subject: (credit ? (de ? 'Stornorechnung ' : 'Credit note ') : title + ' ') + s.number + ' – ' + s.conName, body: lines.join('\n') };
}
