// Offene Rechtsfragen je Land: Punkte, die die App nicht entscheiden kann und die vor dem Start fachlich geklärt werden sollten.
// Gezeigt unter Einstellungen › Land & Recht. Texte sind deutsche Schlüssel fürs Wörterbuch (src/i18n/en.json); Quellen: docs/Rechtsraeume.md.
const ALL = ['DE', 'AT', 'CH', 'GB', 'US', 'XX'], EU = ['DE', 'AT'];
export const RECHTSPUNKTE = [
  { land: ALL, title: 'Texte und Vorlagen', text: 'Datenschutz, Kontaktseite, Stornoregel und Mails: Passen sie zu eurer Veranstaltung und sind sie vollständig?' },
  { land: ['DE', 'AT', 'CH', 'GB', 'XX'], title: 'Pauschalreise', text: 'Übernachtung und Beförderung aus einer Hand sind rechtlich meist eine Pauschalreise, Übernachtung mit einem beworbenen Programm kann eine sein. Dann braucht ihr eine Insolvenzabsicherung und müsst vor der Buchung ein Formblatt zeigen. Die Fragen dazu stehen in der Verwaltung jeder Con unter „Rechtliches“.' },
  { land: ['US'], title: 'Seller of Travel', text: 'Einige Bundesstaaten verlangen eine Registrierung, wenn ihr Übernachtungen oder Reiseleistungen verkauft. Bitte für den Ort der Con und eure Teilnehmenden klären.' },
  { land: ['DE', 'AT', 'GB'], title: 'Kein Widerrufsrecht', text: 'Die App sagt bei kostenpflichtigen Cons, dass kein Widerrufsrecht besteht, weil Termin und Leistung feststehen. Ob das für euer Angebot stimmt, bitte prüfen lassen.' },
  { land: ['DE', 'AT', 'CH', 'GB', 'XX'], title: 'Steuern auf der Rechnung', text: 'Steuersatz, Steuerbefreiung und Hinweistext hängen von eurer Rechtsform und der Leistung ab. Unterkunft, Verpflegung und Programm können verschiedene Steuersätze haben.' },
  { land: ['DE'], title: 'Bargeld und Kasse', text: 'Die App ist keine Kasse und hat keine technische Sicherheitseinrichtung (TSE). Kassiert ihr vor Ort in bar, führt darüber eigene Aufzeichnungen außerhalb der App oder nutzt eine Kasse mit TSE.' },
  { land: ['AT'], title: 'Belege und Registrierkasse', text: 'Bei Bareinnahmen kann in Österreich eine Registrierkasse Pflicht sein, auch Kartenzahlung vor Ort zählt dazu. Die App ersetzt keine.' },
  { land: ['GB'], title: 'VAT bei Unterkunft (TOMS)', text: 'Kauft ihr Unterkunft ein und verkauft sie weiter, gilt für die VAT möglicherweise das Tour Operators’ Margin Scheme. Die App kann das nicht berechnen.' },
  { land: ['US'], title: 'Sales Tax', text: 'Ob Eintritt, Verpflegung und Übernachtung besteuert werden und wie hoch, bestimmen Bundesstaat und Ort der Con.' },
  { land: ['US'], title: 'Gesamtpreis (FTC)', text: 'Für Live-Veranstaltungen und Kurzzeit-Unterkünfte muss der volle Preis vorn stehen (16 CFR Part 464). Rechnet Pflichtzuschläge in eure Preise ein. Sales Tax zeigt die App vor dem Anmelden getrennt mit Betrag. Ob eine Con darunterfällt, ist offen.' },
  { land: ['US'], title: 'Intime Bilder (TAKE IT DOWN Act)', text: 'Erfasste Plattformen müssen gemeldete intime Bilder binnen 48 Stunden entfernen. Die App bringt den Meldegrund und die Frist mit. Ob eure Pinnwand erfasst ist, ist offen.' },
  { land: ALL, title: 'Konto beim Zahlungsdienst', text: 'PayPal und Wero verlangen für Zahlungen an Veranstalter meist ein Geschäftskonto. Welches ihr als Verein oder Privatperson braucht, klärt bitte mit dem Anbieter.' },
  { land: ['US'], title: 'Spendenbescheinigung', text: 'Gemeinnützige Organisationen müssen ab 75 US-Dollar Zahlung schriftlich angeben, welcher Teil Spende ist und welchen Wert die Gegenleistung hat.' },
  { land: EU, title: 'Beiträge auf der Pinnwand', text: 'Die App bringt einen Meldeweg, Begründungen und eine Vorlage für Regeln mit. Ob und wie weit der Digital Services Act für eure Pinnwand gilt, ist offen.' },
  { land: ['GB'], title: 'Online Safety Act', text: 'Teilnehmende können sich auf der Pinnwand schreiben. Damit kann der Online Safety Act gelten, samt schriftlicher Risikobewertung. Eine Vorlage dafür steht in der Verwaltung der Con unter „Rechtliches“.' },
  { land: ['GB'], title: 'ICO-Gebühr', text: 'Wer Daten elektronisch verarbeitet, muss sich meist beim ICO anmelden und eine Gebühr zahlen. Für kleine Vereine gibt es Ausnahmen.' },
  { land: ['US'], title: 'Datenschutzgesetze der Bundesstaaten', text: 'Viele Bundesstaaten haben eigene Datenschutzgesetze. Ob sie für euch gelten, hängt meist von Größe und Zahl der Betroffenen ab. In Connecticut kann schon das Verarbeiten sensibler Daten genügen. Ob Allergien dazuzählen, ist offen.' },
  { land: ['CH'], title: 'Gäste aus der EU', text: 'Sprecht ihr gezielt Personen aus der EU an, kann zusätzlich zum Schweizer Datenschutzgesetz die DSGVO gelten.' },
  { land: ['GB', 'US'], title: 'Kinder unter 13', text: 'Kinder unter 13 dürfen in einen Online-Dienst nicht selbst einwilligen (UK GDPR Art. 8, in den USA COPPA). Meldet sie über ihre Eltern an und lasst das Feld für die eigene E-Mail-Adresse leer, dann bekommen sie keinen Zugang zur Pinnwand.' },
  { land: ALL, title: 'Minderjährige', text: 'Wer unter 18 ist, braucht für Anmeldung und Aufenthalt die Zustimmung der Eltern. Wie ihr sie einholt und wer die Aufsicht hat, müsst ihr selbst regeln.' },
];
export const punkteFuer = code => RECHTSPUNKTE.filter(p => p.land.includes(code));
