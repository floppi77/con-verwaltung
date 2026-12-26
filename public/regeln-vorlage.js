// Vorlage „Regeln für die Pinnwand“ (Verwaltung › Rechtliches). Aufbau nach Art. 14 DSA: was nicht erlaubt ist, wer prüft, was folgt, wie man widerspricht.
// Unverbindlicher Vorschlag, keine Rechtsberatung – der Hinweis dazu kommt beim Einfügen (vorlagen-hinweis.js).
export const RULES_DE = `**Miteinander**
Geht freundlich und respektvoll miteinander um. Beleidigungen, Belästigung, Hass und Diskriminierung haben hier keinen Platz.

**Nicht erlaubt**
– Inhalte, die verboten sind oder Kinder und Jugendliche gefährden
– private Daten, Fotos oder Texte anderer ohne deren Erlaubnis
– Betrug, gefälschte Ware und Angebote, die verboten sind
– Werbung und Spam

**Flohmarkt**
Der Flohmarkt ist für private Verkäufe unter Teilnehmenden gedacht. Verträge schließt ihr direkt miteinander, wir sind nicht beteiligt. Wer gewerblich verkauft, spricht das vorher mit uns ab und gibt es im Angebot an.

**Was wir prüfen**
Wir lesen nicht ständig mit, und es gibt keine automatische Prüfung. Gemeldete Beiträge schaut sich ein Mensch aus der Orga an.

**Was passieren kann**
Wir können Beiträge entfernen und bei schweren oder wiederholten Verstößen den Zugang zur Pinnwand sperren. Wir begründen das der betroffenen Person.

**Melden und widersprechen**
Über „Melden“ am Beitrag oder über „Regeln & Melden“ unten auf der Seite. Bist du mit einer Entscheidung nicht einverstanden, schreib an die Kontaktstelle. Der Rechtsweg steht dir immer offen.`;
export const RULES_EN = `**Being together**
Please be kind and respectful. Insults, harassment, hate and discrimination have no place here.

**Not allowed**
– content that is illegal or puts children and young people at risk
– other people’s private data, photos or texts without their permission
– fraud, counterfeit goods and offers that are illegal
– advertising and spam

**Flea market**
The flea market is meant for private sales between participants. You make contracts directly with each other; we are not a party to them. If you sell as a business, please ask us first and say so in your offer.

**What we check**
We do not read along all the time, and there is no automated checking. A person from the organising team looks at every report.

**What can happen**
We can remove posts and, for serious or repeated breaches, block access to the board. We give the person concerned our reasons.

**Reporting and objecting**
Use “Report” on the post, or “Rules & reporting” at the bottom of the page. If you do not agree with a decision, write to the contact point. You can always go to court.`;

// Zusätze je Land, eingefügt vor „Was passieren kann“: Großbritannien (Online Safety Act 2023, s. 10(5) und 21: Terror-, Missbrauchs- und übrige verbotene Inhalte einzeln nennen, Beschwerdeweg)
// und intime Bilder binnen 48 Stunden (GB: s. 10(3A) und 20A, USA: TAKE IT DOWN Act sec. 3).
const INTIM_DE = `**Intime Bilder**
Wer ohne eigene Zustimmung auf einem intimen Bild zu sehen ist, kann es melden, auch über eine Person, die im eigenen Auftrag handelt. Wir entfernen das Bild und bekannte Kopien so schnell wie möglich, spätestens 48 Stunden nach der Meldung.

`, INTIM_EN = `**Intimate images**
Anyone shown in an intimate image without their consent can report it, and so can a person acting for them. We remove the image and any known copies as soon as possible, and no later than 48 hours after the report.

`, GB_DE = `**Verbotene Inhalte**
Wir entfernen verbotene Inhalte, sobald wir davon wissen:
– Inhalte mit Bezug zu Terrorismus
– Inhalte, die Kinder sexuell ausbeuten oder missbrauchen
– andere verbotene Inhalte, zum Beispiel Drohungen, Hass, Belästigung, Betrug oder Angebote von Drogen und Waffen

`, GB_EN = `**Illegal content**
We take down illegal content as soon as we know about it:
– terrorism content
– content that sexually exploits or abuses children
– other illegal content, such as threats, hate, harassment, fraud, or offers of drugs or weapons

`, KLAGE_DE = `**Beschwerden**
Beschwer dich gern bei der Kontaktstelle, wenn verbotene Inhalte stehen bleiben, wenn wir deinen Beitrag zu Unrecht entfernt haben oder wenn wir uns nicht an unsere Pflichten halten. Ein Mensch aus der Orga antwortet dir.

`, KLAGE_EN = `**Complaints**
Write to the contact point if illegal content is still up, if we removed your post by mistake, or if you think we are not meeting our duties. A person from the organising team will answer you.

`;
/** Vorlage in der Sprache der Oberfläche, mit den Zusätzen des Landes. */
export function rulesTemplate(lang, land) {
  const en = lang === 'en', base = en ? RULES_EN : RULES_DE, cut = base.indexOf(en ? '**What can happen**' : '**Was passieren kann**');
  const more = land === 'GB' ? (en ? GB_EN + INTIM_EN + KLAGE_EN : GB_DE + INTIM_DE + KLAGE_DE) : land === 'US' ? (en ? INTIM_EN : INTIM_DE) : '';
  return base.slice(0, cut) + more + base.slice(cut);
}
