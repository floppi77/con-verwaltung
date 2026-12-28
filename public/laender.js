// Regeln je „Land des Veranstalters“ (Einstellungen › Land & Recht). Von Server (src/land.ts) und Browser gemeinsam genutzt, ohne DOM.
// Das Land ist unabhängig von der Sprache: Ein deutscher Verein mit englischer Oberfläche behält deutsches Recht.
// Texte sind deutsche Schlüssel fürs Wörterbuch (src/i18n/en.json). Quellen: docs/Rechtsraeume.md. Keine Rechtsberatung.
// Ein neues Land = ein weiterer Eintrag hier, eine Impressum- und eine Datenschutz-Vorlage (tools/datenschutz-vorlage.mjs).

/** Fragen zur Pauschalreise: [Frage, Erklärung]. Welche davon wann kommen und was daraus folgt: reiseHilfe(). */
export const REISE_FRAGEN = {
  stay: ['Gehört eine Übernachtung zum Angebot?', 'Essen, Bettwäsche und die Räume der Unterkunft gehören zur Übernachtung und zählen nicht extra.'],
  transport: ['Organisiert ihr eine Beförderung, zum Beispiel mit Bus, Bahn oder Schiff?', 'Nein, wenn alle selbst anreisen. Eine kurze Abholung vom Bahnhof zählt nicht. Eine Con auf einem fahrenden Schiff zählt.'],
  extras: ['Gehören Ausflüge, Führungen, Eintrittskarten oder ein festes Programm mit Workshops, Turnieren oder Shows dazu?', 'Nein bei einer Begrüßung, freien Spielrunden und mitgebrachten Spielen.'],
  major: ['Machen diese Extras mindestens ein Viertel des Preises aus, oder werbt ihr mit ihnen als Hauptsache?', 'Entscheidend ist, ob jemand gerade wegen dieser Extras bucht.'],
  short: ['Dauert die Con weniger als 24 Stunden?', ''],
  occasional: ['Veranstaltet ihr so etwas nur gelegentlich?', ''],
  nonprofit: ['Veranstaltet ihr ohne Gewinnabsicht?', ''],
  closed: ['Steht die Con nur einem begrenzten Kreis offen?', 'Zum Beispiel nur Vereinsmitgliedern. Eine öffentliche Anmeldung spricht dagegen, auch wenn die Plätze begrenzt sind.'],
};
const REISE_LAND = {
  DE: { short: ['Dauert die Con weniger als 24 Stunden und kostet sie höchstens 500 €?', ''] },
  CH: { major: ['Machen diese Extras einen beträchtlichen Teil der ganzen Leistung aus?', ''] },
};
export const reiseFrage = (code, key) => (REISE_LAND[landCode(code)] || {})[key] || REISE_FRAGEN[key];
export const LAND = {
  DE: {
    name: 'Deutschland', currency: 'EUR', paper: 'A4', money: 'de-DE', pay: 'iban', office: 'Finanzamt',
    page: 'Impressum', pageMust: true, pageLaw: '§ 5 DDG',
    pageHelp: 'Wer eine Con mit öffentlicher Anmeldung und Teilnahmebeitrag anbietet, braucht in Deutschland meist ein Impressum (§ 5 Digitale-Dienste-Gesetz).',
    pageNeeds: 'Hinein gehören Name und Anschrift (kein Postfach), E-Mail und ein zweiter schneller Kontaktweg; bei einem eingetragenen Verein auch Vorstand, Registergericht und Registernummer.',
    replyDays: 0,
    withdraw: 'Ein Widerrufsrecht besteht nicht: Es geht um Unterkunft, Verpflegung und Freizeitgestaltung zu einem festen Termin (§ 312g Abs. 2 Nr. 9 BGB).',
    keepYears: 8, keepText: 'In Deutschland sind es für Rechnungen und Belege meist 8 Jahre, für Bücher und Aufzeichnungen 10 Jahre (§ 147 AO).',
    tax: { name: 'Umsatzsteuer', rate: 19, rates: '19 % allgemein, 7 % für kurzfristige Übernachtungen und für Speisen (nicht für Getränke)', small: 'Kleinunternehmer (§ 19 UStG)', smallNote: 'Steuerbefreiung für Kleinunternehmer gemäß § 19 UStG.', smallNoteEn: 'Small business exemption under section 19 German VAT Act.' },
    prefix: 'RE-{JJJJ}-', cash: 'Einnahmenüberschussrechnung', datev: true,
    travel: { law: '§§ 651a ff. BGB' },
  },
  AT: {
    name: 'Österreich', currency: 'EUR', paper: 'A4', money: 'de-DE', pay: 'iban', office: 'Finanzamt',
    page: 'Impressum', pageMust: true, pageLaw: '§ 5 ECG, § 25 MedienG',
    pageHelp: 'In Österreich brauchen Seiten mit Teilnahmebeitrag meist Anbieterangaben (§ 5 E-Commerce-Gesetz) und jede Webseite eine Offenlegung (§ 25 Mediengesetz). Beides darf zusammen auf einer Seite stehen.',
    pageNeeds: 'Hinein gehören Name und Anschrift, E-Mail und ein zweiter schneller Kontaktweg; bei Vereinen ZVR-Zahl, Vereinszweck und vertretungsbefugte Organe, bei Firmen Firmenbuchnummer, Gericht und UID-Nummer.',
    replyDays: 0,
    withdraw: 'Ein Rücktrittsrecht besteht nicht: Es geht um Beherbergung, Verpflegung und Freizeitgestaltung zu einem festen Termin (§ 18 Abs. 1 Z 10 FAGG).',
    keepYears: 7, keepText: 'In Österreich sind es 7 Jahre ab dem Ende des Kalenderjahres (§ 132 BAO).',
    tax: { name: 'Umsatzsteuer', rate: 20, rates: '20 % allgemein, 10 % für Beherbergung und Speisen', small: 'Kleinunternehmer (§ 6 Abs. 1 Z 27 UStG)', smallNote: 'Umsatzsteuerfrei aufgrund der Kleinunternehmerregelung (§ 6 Abs. 1 Z 27 UStG 1994).', smallNoteEn: 'VAT exempt under the small business scheme (section 6(1)(27) of the Austrian VAT Act 1994).' },
    prefix: 'RE-{JJJJ}-', cash: 'Einnahmen-Ausgaben-Rechnung', datev: false,
    travel: { law: 'Pauschalreisegesetz (PRG)' },
  },
  CH: {
    name: 'Schweiz', currency: 'CHF', paper: 'A4', money: 'de-CH', pay: 'iban', office: 'Steuerverwaltung',
    page: 'Impressum', pageMust: true, pageLaw: 'Art. 3 Abs. 1 lit. s UWG',
    pageHelp: 'Wer in der Schweiz online Leistungen anbietet, muss klar angeben, wer er ist und wie man ihn erreicht, samt E-Mail-Adresse (Art. 3 Abs. 1 lit. s UWG).',
    pageNeeds: 'Hinein gehören Name, Postadresse und E-Mail; bei Vereinen und Firmen auch die vertretungsberechtigte Person und, falls vorhanden, die UID (CHE-Nummer).',
    replyDays: 0,
    withdraw: '',
    keepYears: 10, keepText: 'In der Schweiz sind es 10 Jahre ab dem Ende des Geschäftsjahres (Art. 958f OR).',
    tax: { name: 'Mehrwertsteuer', rate: 8.1, rates: '8,1 % allgemein, 3,8 % für Beherbergung, 2,6 % reduziert', small: 'Nicht mehrwertsteuerpflichtig', smallNote: '', smallNoteEn: '' },
    prefix: 'RE-{JJJJ}-', cash: 'Einnahmen und Ausgaben', datev: false,
    travel: { law: 'Pauschalreisegesetz (SR 944.3)' },
  },
  GB: {
    name: 'Großbritannien', currency: 'GBP', paper: 'A4', money: 'en-GB', pay: 'uk', office: 'HMRC',
    page: 'Über uns & Kontakt', pageMust: true, pageLaw: 'Electronic Commerce Regulations 2002, reg. 6',
    pageHelp: 'Im Vereinigten Königreich verlangen die Electronic Commerce Regulations 2002 bei kommerziellen Online-Angeboten Name, Anschrift und E-Mail-Adresse. Ob eine Con-Seite darunterfällt, ist offen; die Angaben schaden nie.',
    pageNeeds: 'Hinein gehören Name, Postanschrift und E-Mail; bei einer Limited auch Registernummer, Sitz und Registrierungsort, bei Charities die Charity-Nummer, falls vorhanden die VAT-Nummer.',
    replyDays: 30,
    withdraw: 'Ein Widerrufsrecht besteht nicht: Es geht um Unterkunft, Verpflegung und Freizeitgestaltung zu einem festen Termin (Consumer Contracts Regulations 2013, reg. 28).',
    keepYears: 7, keepText: 'Im Vereinigten Königreich sind es je nach Steuerart 5 bis 6 Jahre; mit 7 Jahren seid ihr auf der sicheren Seite.',
    tax: { name: 'VAT', rate: 20, rates: '20 %', small: 'Nicht VAT-registriert', smallNote: '', smallNoteEn: '' },
    prefix: 'INV-{JJJJ}-', cash: 'Einnahmen und Ausgaben', datev: false, minAge: 13,
    travel: { law: 'Package Travel and Linked Travel Arrangements Regulations 2018' },
  },
  US: {
    name: 'USA', currency: 'USD', paper: 'Letter', money: 'en-US', pay: 'us', office: 'IRS',
    page: 'Über uns & Kontakt', pageMust: false, pageLaw: '',
    pageHelp: 'Eine allgemeine Impressumspflicht ist für die USA nicht bekannt. Eine Kontaktseite schafft Vertrauen und liefert die Postanschrift, die in Einladungs-Mails stehen muss (CAN-SPAM Act).',
    pageNeeds: 'Hinein gehören Name, Postanschrift und E-Mail; bei gemeinnützigen Organisationen auch der Status, z. B. 501(c)(3).',
    replyDays: 0,
    withdraw: '',
    keepYears: 7, keepText: 'In den USA sind es laut IRS meist 3 Jahre, in Sonderfällen 6 oder 7. Mit 7 Jahren seid ihr auf der sicheren Seite.',
    tax: { name: 'Sales Tax', addOn: true, rate: 0, rates: 'je nach Ort der Con verschieden', small: 'Keine Sales Tax', smallNote: '', smallNoteEn: '' },
    prefix: 'INV-{JJJJ}-', cash: 'Einnahmen und Ausgaben', datev: false, mailAddress: true, minAge: 13,
    travel: { law: 'Seller of Travel laws' },
  },
  XX: {
    name: 'Anderes Land', currency: '', paper: 'A4', money: '', pay: 'all', office: 'Finanzamt',
    page: 'Über uns & Kontakt', pageMust: false, pageLaw: '',
    pageHelp: 'Welche Angaben Pflicht sind, regelt das Recht eures Landes. Name, Anschrift und eine E-Mail-Adresse werden fast überall erwartet.',
    pageNeeds: 'Hinein gehören Name, Postanschrift und E-Mail. Weitere Pflichtangaben eures Landes bitte selbst nachschlagen.',
    replyDays: 0,
    withdraw: '',
    keepYears: 10, keepText: 'Wie lange ihr Belege aufheben müsst, regelt das Recht eures Landes. Mit 10 Jahren seid ihr meist auf der sicheren Seite.',
    tax: { name: 'Umsatzsteuer', rate: 0, rates: 'je nach Land verschieden', small: 'Keine Steuer', smallNote: '', smallNoteEn: '' },
    prefix: 'INV-{JJJJ}-', cash: 'Einnahmen und Ausgaben', datev: false,
    travel: { law: '' },
  },
};
export const LAENDER = Object.keys(LAND);
/** Gültiger Ländercode, sonst Deutschland (so standen alle Instanzen vor dieser Einstellung). */
export const landCode = v => (LAENDER.includes(v) ? v : 'DE');
export const landOf = v => LAND[landCode(v)];
/** Länder der EU-Regeln, in denen Meldungen zu Beiträgen nach dem Digital Services Act zu behandeln sind. */
export const DSA = new Set(['DE', 'AT']);

/**
 * Fragenhilfe zur Pauschalreise. a: Antworten true/false/undefined je Frage (REISE_FRAGEN).
 * Eine Pauschalreise verbindet mindestens zwei verschiedene Arten von Reiseleistungen (§ 651a BGB, § 2 PRG, Art. 1 des Schweizer Gesetzes, reg. 2 PTR 2018).
 * Übernachtung und Beförderung zählen je für sich, ein Extra nur, wenn es Gewicht hat. Essen und Räume der Unterkunft zählen nicht extra (Richtlinie (EU) 2015/2302, Erwägungsgrund 17).
 * ask: Fragen in der Reihenfolge, in der sie erscheinen; result: 'ja' (spricht dafür), 'nein' (spricht dagegen), 'offen' (Antworten fehlen); why: Grund. Entscheiden muss der Veranstalter.
 */
export function reiseHilfe(code, a = {}) {
  const c = landCode(code), ask = [], q = k => { ask.push(k); return a[k]; }, end = (result, why = '') => ({ ask, result, why });
  if (c === 'US' || c === 'XX') return end('offen');
  const stay = q('stay'), transport = q('transport');
  if (stay === undefined || transport === undefined) return end('offen');
  if (!stay && !transport) return end('nein', 'none');
  if (!stay || !transport) { // nur eine Reiseleistung: Dann kommt es auf die Extras an
    const extras = q('extras'); if (extras === undefined) return end('offen');
    if (!extras) return end('nein', stay ? 'stay' : 'transport');
    const major = q('major'); if (major === undefined) return end('offen');
    if (!major) return end('nein', 'minor');
  }
  if (!stay) { const short = q('short'); if (short === undefined) return end('offen'); if (short) return end('nein', 'short'); }
  const yes = stay && transport ? 'both' : 'major';
  if (c === 'CH') { const o = q('occasional'); return o === undefined ? end('offen') : o ? end('nein', 'occasional') : end('ja', yes); } // Art. 2: Veranstalter ist nur, wer nicht bloß gelegentlich organisiert
  const three = ['occasional', 'nonprofit', 'closed'].map(q); // Ausnahme nur mit allen drei Punkten
  return three.includes(false) ? end('ja', yes) : three.includes(undefined) ? end('offen') : end('nein', 'exempt');
}
export const reiseHinweis = (code, a) => reiseHilfe(code, a).result;

/** Anschrift „Straße Nr. / PLZ Ort“ in Teile zerlegt (für den Schweizer QR-Code); null, wenn Postleitzahl und Ort nicht erkennbar sind. */
export function adresseTeile(text, land = 'CH') {
  const lines = String(text || '').split(/\n|,/).map(x => x.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = /^(?:(CH|LI|DE|AT|FR|IT)[- ])?(\d{4,5})\s+(\D.*)$/.exec(lines[i]);
    if (!m) continue;
    const s = i > 0 ? /^(.*?\D)\s+(\d+\s?[a-zA-Z]?(?:[-/]\d+\s?[a-zA-Z]?)?)$/.exec(lines[i - 1]) : null;
    const last = lines.slice(i + 1).join(' ').toLowerCase(), named = { schweiz: 'CH', switzerland: 'CH', suisse: 'CH', liechtenstein: 'LI', deutschland: 'DE', germany: 'DE', 'österreich': 'AT', austria: 'AT' }[last];
    return { street: (s ? s[1] : i > 0 ? lines[i - 1] : '').slice(0, 70), no: (s ? s[2] : '').slice(0, 16), zip: m[2], town: m[3].trim().slice(0, 35), country: m[1] || named || (m[2].length === 5 ? (land === 'CH' ? 'DE' : land) : land) };
  }
  return null;
}
