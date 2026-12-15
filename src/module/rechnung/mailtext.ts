/**
 * Text der Mail, mit der eine Rechnung verschickt wird – je Ausführung in der Sprache der Rechnung (Wortlaut der Rechnungsvorlage,
 * keine Oberfläche; wird deshalb nicht wie die Oberflächentexte übersetzt).
 */
import { dateText, type Snapshot } from './layout';

const eur = (c: number, v: Snapshot['variant']) => new Intl.NumberFormat(v === 'de' ? 'de-DE' : v, { style: 'currency', currency: 'EUR' }).format(c / 100);

export function invoiceMail(s: Snapshot, o: { host: string; code: string }): { subject: string; body: string } {
  const v = s.variant, de = v === 'de', credit = s.kind === 'cancellation';
  const who = (s.recipient.name || s.recipient.company).trim();
  const paid = !!s.paid && s.paid.amount >= s.gross;
  const acct = [s.issuer.bank, s.issuer.sortCode && 'Sort code ' + s.issuer.sortCode, s.issuer.routing && 'Routing ' + s.issuer.routing, s.issuer.accountNo && (de ? 'Kontonummer ' : 'Account ') + s.issuer.accountNo, s.issuer.iban && 'IBAN ' + s.issuer.iban, s.issuer.bic && 'BIC ' + s.issuer.bic].filter(Boolean).join(' · ');
  const lines: string[] = [];
  if (de) {
    lines.push('Guten Tag ' + who + ',', '', credit ? 'anbei die Stornorechnung ' + s.number + ' zu „' + s.conName + '“ als PDF (Gutschrift ' + eur(-s.gross, v) + ').'
      : 'anbei die Rechnung ' + s.number + ' zu „' + s.conName + '“ über ' + eur(s.gross, v) + ' als PDF.');
    if (!credit) lines.push(paid ? 'Der Betrag ist bereits bei uns eingegangen – vielen Dank!' : 'Bitte überweise den Betrag bis zum ' + dateText(s.dueDate || s.issueDate, v) + ' unter Angabe von „' + s.ref + '“.' + (acct ? '\n' + acct : ''));
    lines.push('', 'Sicherheitshinweis: Die Rechnung ist digital signiert. Prüfe Kontoverbindung und Betrag zusätzlich auf ' + o.host + '/rechnung-pruefen (Adresse selbst eintippen) mit der Rechnungsnummer und dem Kontrollcode ' + o.code + '.',
      'Hat sich die Kontoverbindung gegenüber früher geändert, frage bitte immer telefonisch beim Aussteller nach.', '', 'Viele Grüße', s.issuer.name);
  } else {
    lines.push('Hello ' + who + ',', '', credit ? 'please find attached credit note ' + s.number + ' for “' + s.conName + '” (credit ' + eur(-s.gross, v) + ') as a PDF.'
      : 'please find attached invoice ' + s.number + ' for “' + s.conName + '” for ' + eur(s.gross, v) + ' as a PDF.');
    if (!credit) lines.push(paid ? 'The amount has already been received – thank you!' : 'Please pay by ' + dateText(s.dueDate || s.issueDate, v) + ', quoting “' + s.ref + '”.' + (acct ? '\n' + acct : ''));
    lines.push('', 'Security note: The invoice is digitally signed. Please also check the bank details and amount at ' + o.host + '/rechnung-pruefen (type the address yourself) using the invoice number and the check code ' + o.code + '.',
      'If the bank details differ from before, please always confirm them with the issuer by phone.', '', 'Kind regards', s.issuer.name);
  }
  return { subject: (de ? (credit ? 'Stornorechnung ' : 'Rechnung ') : (credit ? 'Credit note ' : 'Invoice ')) + s.number + ' – ' + s.conName, body: lines.join('\n') };
}
