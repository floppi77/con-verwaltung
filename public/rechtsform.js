// Rechtsform und Steuerstatus des Veranstalters (Einstellungen › Land & Recht, Einrichtungsassistent). Von Server und Browser genutzt, ohne DOM.
// Nur Vorschläge, keine Rechts- oder Steuerberatung. Texte sind deutsche Schlüssel fürs Wörterbuch; Quellen: docs/Rechtsraeume.md.
import { landCode, landOf } from './laender.js';

/**
 * Formen je Land. art: privat | person | gruppe | verein | firma (für gemeinsame Regeln). gut: „gemeinnützig“ wird gefragt.
 * zeilen: Zeilen der Impressum-Vorlage (Schlüssel: ZEILEN): false = weglassen, [de, en] = ersetzen. Fehlende bleiben wie in der Vorlage.
 */
const PERSON = ['[Vor- und Nachname, dazu der Firmenname, falls vorhanden]', '[First and last name, plus the business name, if any]'];
const VEREIN = ['[Name des Vereins]', '[Name of the association]'];
const FIRMA = ['[Name der Firma mit Rechtsform]', '[Name of the company with its legal form]'];
const ALLE = ['[Vor- und Nachnamen aller Beteiligten, dazu der gemeinsame Name, falls vorhanden]', '[First and last names of everyone involved, plus the joint name, if any]'];
const PRIVAT = { id: 'privat', art: 'privat', name: 'Privatveranstaltung (nur Freunde und Familie)' };
export const FORMEN = {
  DE: [PRIVAT,
    { id: 'person', art: 'person', name: 'Einzelperson oder Einzelunternehmen', zeilen: { name: PERSON, vertreten: false, register: false } },
    { id: 'ek', art: 'person', name: 'Eingetragener Kaufmann (e. K.)', zeilen: { name: ['[Firma mit Zusatz e. K.]\n[Vor- und Nachname]', '[Company name with the suffix e. K.]\n[First and last name]'], vertreten: false, register: ['Registergericht: [Amtsgericht], Registernummer: [HRA …]', 'Register court: [local court], register number: [HRA …]'] } },
    { id: 'gbr', art: 'gruppe', name: 'Mehrere Personen zusammen (GbR)', punkt: 'gbr', zeilen: { name: ALLE, vertreten: false, register: ['Gesellschaftsregister: [Amtsgericht], Registernummer: [GsR …] [nur bei einer eingetragenen GbR (eGbR), sonst Zeile streichen]', 'Partnership register: [local court], register number: [GsR …] [registered partnerships (eGbR) only, otherwise delete the line]'] } },
    { id: 'verein', art: 'verein', name: 'Verein, nicht eingetragen', punkt: 'verein', zeilen: { name: VEREIN, vertreten: ['Vertreten durch: [Namen des Vorstands]', 'Represented by: [names of the board members]'], register: false } },
    { id: 'ev', art: 'verein', name: 'Eingetragener Verein (e. V.)', gut: true, zeilen: { name: ['[Name des Vereins] e. V.', '[Name of the association] e. V.'], vertreten: ['Vertreten durch: [Namen des vertretungsberechtigten Vorstands]', 'Represented by: [names of the authorised board members]'], register: ['Registergericht: [Amtsgericht], Registernummer: [VR …]', 'Register court: [local court], register number: [VR …]'] } },
    { id: 'kg', art: 'firma', name: 'OHG oder KG', zeilen: { name: FIRMA, vertreten: ['Vertreten durch: [Namen der vertretungsberechtigten Gesellschafter]', 'Represented by: [names of the authorised partners]'], register: ['Registergericht: [Amtsgericht], Registernummer: [HRA …]', 'Register court: [local court], register number: [HRA …]'] } },
    { id: 'gmbh', art: 'firma', name: 'GmbH oder UG', gut: true, zeilen: { name: FIRMA, vertreten: ['Vertreten durch: [Namen aller Geschäftsführer]', 'Represented by: [names of all managing directors]'], register: ['Registergericht: [Amtsgericht], Registernummer: [HRB …]', 'Register court: [local court], register number: [HRB …]'] } }],
  AT: [PRIVAT,
    { id: 'person', art: 'person', name: 'Einzelperson oder Einzelunternehmen', zeilen: { name: PERSON, vertreten: false, zvr: false, firmenbuch: false } },
    { id: 'eu', art: 'person', name: 'Eingetragenes Einzelunternehmen (e. U.)', zeilen: { name: ['[Firma mit Zusatz e. U.]\n[Vor- und Nachname]', '[Company name with the suffix e. U.]\n[First and last name]'], vertreten: false, zvr: false, firmenbuch: ['Firmenbuchnummer: [FN …], Firmenbuchgericht: [Gericht]', 'Company register number: [FN …], register court: [court]'] } },
    { id: 'gesbr', art: 'gruppe', name: 'Mehrere Personen zusammen (GesbR)', punkt: 'gesbr', zeilen: { name: ALLE, vertreten: false, zvr: false, firmenbuch: false } },
    { id: 'verein', art: 'verein', name: 'Verein', gut: true, zeilen: { name: VEREIN, vertreten: ['Vertreten durch: [Namen der vertretungsbefugten Personen laut Statuten]', 'Represented by: [names of the authorised representatives according to the statutes]'], zvr: ['ZVR-Zahl: [Nummer im Zentralen Vereinsregister]', 'ZVR number: [number in the central register of associations]'], firmenbuch: false } },
    { id: 'kg', art: 'firma', name: 'OG oder KG', zeilen: { name: FIRMA, vertreten: ['Vertreten durch: [Namen der vertretungsbefugten Gesellschafter]', 'Represented by: [names of the authorised partners]'], zvr: false, firmenbuch: ['Firmenbuchnummer: [FN …], Firmenbuchgericht: [Gericht]', 'Company register number: [FN …], register court: [court]'] } },
    { id: 'gmbh', art: 'firma', name: 'GmbH oder FlexCo', gut: true, zeilen: { name: FIRMA, vertreten: ['Vertreten durch: [Namen aller Geschäftsführer]', 'Represented by: [names of all managing directors]'], zvr: false, firmenbuch: ['Firmenbuchnummer: [FN …], Firmenbuchgericht: [Gericht]', 'Company register number: [FN …], register court: [court]'] } }],
  CH: [PRIVAT,
    { id: 'person', art: 'person', name: 'Einzelperson oder Einzelfirma', zeilen: { name: PERSON, vertreten: false } },
    { id: 'einfach', art: 'gruppe', name: 'Mehrere Personen zusammen (einfache Gesellschaft)', punkt: 'gruppe', zeilen: { name: ALLE, vertreten: false } },
    { id: 'verein', art: 'verein', name: 'Verein', gut: true, zeilen: { name: VEREIN, vertreten: ['Vertreten durch: [Namen der vertretungsberechtigten Vorstandsmitglieder]', 'Represented by: [names of the authorised board members]'] } },
    { id: 'gmbh', art: 'firma', name: 'GmbH, AG oder andere Gesellschaft', zeilen: { name: FIRMA, vertreten: ['Vertreten durch: [Namen der vertretungsberechtigten Personen]', 'Represented by: [names of the authorised representatives]'] } }],
  GB: [PRIVAT,
    { id: 'person', art: 'person', name: 'Einzelperson (Sole Trader)', zeilen: { name: PERSON, company: false, charity: false } },
    { id: 'gruppe', art: 'gruppe', name: 'Mehrere Personen zusammen (Partnership)', punkt: 'gruppe', zeilen: { name: ALLE, company: false, charity: false } },
    { id: 'verein', art: 'verein', name: 'Club ohne eigene Rechtsform (Unincorporated Association)', gut: true, punkt: 'club', zeilen: { name: VEREIN, company: false } },
    { id: 'gmbh', art: 'firma', name: 'Limited Company oder CIC', gut: true, zeilen: { name: FIRMA, company: ['Company number: [number], registered in [England and Wales / Scotland / Northern Ireland], registered office: [address]', 'Company number: [number], registered in [England and Wales / Scotland / Northern Ireland], registered office: [address]'] } },
    { id: 'cio', art: 'verein', name: 'Charity als eigene Rechtsform (CIO)', punkt: 'charity', zeilen: { name: ['[Name der Charity]', '[Name of the charity]'], company: false, charity: ['Charity number: [number]', 'Charity number: [number]'] } }],
  US: [PRIVAT,
    { id: 'person', art: 'person', name: 'Einzelperson (Sole Proprietorship)', punkt: 'person', zeilen: { name: PERSON, status: false } },
    { id: 'gruppe', art: 'gruppe', name: 'Mehrere Personen zusammen (Partnership)', punkt: 'gruppe', zeilen: { name: ALLE, status: false } },
    { id: 'llc', art: 'firma', name: 'LLC', zeilen: { name: FIRMA, status: ['[Limited liability company registered in the state of …]', '[Limited liability company registered in the state of …]'] } },
    { id: 'corp', art: 'firma', name: 'Corporation', zeilen: { name: FIRMA, status: ['[Corporation registered in the state of …]', '[Corporation registered in the state of …]'] } },
    { id: 'nonprofit', art: 'verein', name: 'Nonprofit, z. B. nach 501(c)(3)', punkt: 'us501', zeilen: { name: ['[Name der Organisation]', '[Name of the organization]'], status: ['[Nonprofit organization in the state of …, e.g. tax-exempt under section 501(c)(3)]', '[Nonprofit organization in the state of …, e.g. tax-exempt under section 501(c)(3)]'] } }],
  XX: [PRIVAT,
    { id: 'person', art: 'person', name: 'Einzelperson oder Einzelunternehmen', zeilen: { name: PERSON } },
    { id: 'gruppe', art: 'gruppe', name: 'Mehrere Personen zusammen', punkt: 'gruppe', zeilen: { name: ALLE } },
    { id: 'verein', art: 'verein', name: 'Verein', zeilen: { name: VEREIN } },
    { id: 'firma', art: 'firma', name: 'Firma', zeilen: { name: FIRMA } }],
};

/** Steuerstatus je Land: klein = weist keine Steuer aus, regel = weist Steuer aus, frei = aus anderem Grund steuerfrei. USA: Sales Tax steht je Con, deshalb keine Frage. */
export const STEUER = {
  DE: { klein: 'Kleinunternehmer (§ 19 UStG)', regel: 'Umsatzsteuerpflichtig', frei: 'Steuerfrei aus anderem Grund', hilfe: 'Kleinunternehmer kann sein, wer im Vorjahr höchstens 25.000 € und im laufenden Jahr höchstens 100.000 € umgesetzt hat (§ 19 UStG).' },
  AT: { klein: 'Kleinunternehmer (§ 6 Abs. 1 Z 27 UStG)', regel: 'Umsatzsteuerpflichtig', frei: 'Steuerfrei aus anderem Grund', hilfe: 'Die Grenze für Kleinunternehmer liegt bei 55.000 € Umsatz im Jahr (§ 6 Abs. 1 Z 27 UStG).' },
  CH: { klein: 'Nicht mehrwertsteuerpflichtig', regel: 'Mehrwertsteuerpflichtig', hilfe: 'Die Steuerpflicht beginnt meist bei 100’000 Franken Umsatz im Jahr, für gemeinnützige Institutionen und ehrenamtlich geführte Kulturvereine bei 250’000 Franken (ESTV).' },
  GB: { klein: 'Nicht VAT-registriert', regel: 'VAT-registriert', hilfe: 'Ab 90.000 £ steuerpflichtigem Umsatz in zwölf Monaten müsst ihr euch für die VAT registrieren (GOV.UK).' },
  US: null,
  XX: { klein: 'Weist keine Umsatzsteuer aus', regel: 'Weist Umsatzsteuer aus', hilfe: 'Ab wann ihr Steuer ausweisen müsst, regelt euer Land.' },
};
const OFFEN = 'Noch nicht geklärt';

export const formOf = (land, id) => FORMEN[landCode(land)].find(f => f.id === id) || null;
/** Auswahl für den Steuerstatus: [[Wert, Text], …], leer = wird nicht gefragt. */
export const steuerWahl = (land, id) => { const s = STEUER[landCode(land)], f = formOf(land, id); return !s || !f || f.art === 'privat' ? [] : [...['klein', 'regel', 'frei'].filter(k => s[k]).map(k => [k, s[k]]), ['offen', OFFEN]]; };
/** Angaben prüfen und auf Erlaubtes zurechtstutzen; null = keine gültige Form. */
export function sauber(land, x) {
  const f = formOf(land, x?.form); if (!f) return null;
  const erlaubt = steuerWahl(land, f.id).map(([k]) => k);
  return { land: landCode(land), form: f.id, steuer: erlaubt.includes(x.steuer) ? x.steuer : erlaubt.length ? 'offen' : '', gut: !!f.gut && x.gut === true };
}
/** Rechnungseinstellungen einer Con passend zum Steuerstatus; null = kein Vorschlag (steuerfrei oder offen: das kann die App nicht entscheiden). */
export function rechnungVorgabe(land, steuer) {
  const t = landOf(land).tax;
  if (steuer === 'klein') return { taxMode: 'none', basis: 'small' };
  return steuer === 'regel' && t.rate ? { taxMode: 'rate', taxRate: t.rate } : null;
}

const CHARITY = ['Charity', 'Eine Charity ist nicht von selbst von der VAT befreit. Klärt, was für Eintritt, Unterkunft und Essen gilt.'];
const PUNKTE = {
  gbr: ['Haftung', 'In einer GbR haften alle Beteiligten persönlich für die Schulden der Gemeinschaft (§ 721 BGB).'],
  verein: ['Haftung', 'Ist der Verein nicht eingetragen, haftet persönlich, wer in seinem Namen Verträge schließt, zum Beispiel für die Unterkunft (§ 54 Abs. 2 BGB).'],
  gesbr: ['Haftung', 'In einer GesbR haften alle Beteiligten gegenüber Dritten gemeinsam, wenn nichts anderes vereinbart ist (§ 1199 ABGB).'],
  club: ['Haftung', 'In einem Club ohne eigene Rechtsform haften die einzelnen Mitglieder persönlich für Schulden und Verträge (GOV.UK).'],
  person: ['Haftung', 'Ohne eigene Gesellschaft könnt ihr persönlich für Schulden aus der Con haften (SBA).'],
  gruppe: ['Haftung', 'Klärt vorab, wer für Verträge und Schulden der Con haftet. Ohne eigene Rechtsform sind das oft alle Beteiligten persönlich.'],
  charity: CHARITY,
  us501: ['Steuerbefreiung', 'Die Befreiung von der Einkommensteuer befreit nicht von selbst von der Sales Tax. Die regelt jeder Bundesstaat.'],
};
const GUT = {
  DE: ['Gemeinnützigkeit', 'Sie befreit nicht von selbst von der Umsatzsteuer. Ob eure Con steuerfrei ist, mit 7 % oder mit 19 % besteuert wird, hängt davon ab, ob sie zum Zweckbetrieb gehört (§ 4 Nr. 22 und § 12 Abs. 2 Nr. 8 UStG).'],
  CH: ['Gemeinnützigkeit', 'Für gemeinnützige Institutionen gilt bei der Mehrwertsteuer die höhere Grenze von 250’000 Franken.'],
  GB: CHARITY,
  '': ['Gemeinnützigkeit', 'Sie befreit nicht von selbst von der Umsatzsteuer. Klärt, wie eure Con einzuordnen ist.'],
};

/**
 * Vorschläge zu den Angaben. stand: { impressumOff, cons: [Namen der Cons ohne eigene Rechnungseinstellungen] }.
 * Ergebnis: [{ id, titel, text, link?, wahl? }]; wahl = kann per Haken übernommen werden (impressum | rechnung | datenschutz).
 */
export function vorschlaege(x, stand = {}) {
  const s = sauber(x.land, x); if (!s) return [];
  const f = formOf(s.land, s.form), L = landOf(s.land), privat = f.art === 'privat', out = [], seite = '/#/einstellungen/impressum';
  if (privat) {
    out.push({ id: 'grenze', titel: 'Wann das passt', text: 'Nur wenn ihr euch persönlich kennt, nicht öffentlich einladet und nichts verdienen wollt. Kann sich jeder anmelden, wählt eine andere Form.' });
    if (!stand.impressumOff) out.push({ id: 'impressum', wahl: 'aus', titel: '{*} abschalten', args: [L.page], text: 'Seiten für rein persönliche oder familiäre Zwecke brauchen meist keins. Ein gespeicherter Text bleibt erhalten.', link: seite });
    out.push({ id: 'datenschutz', wahl: 'aus', titel: 'Neue Cons ohne Datenschutzhinweis', text: s.land === 'DE' || s.land === 'AT' ? 'Die DSGVO gilt nicht für rein persönliche und familiäre Tätigkeiten (Art. 2 Abs. 2). Im Zweifel lasst ihr den Hinweis an. Bestehende Cons ändern sich nicht.' : 'Datenschutzgesetze gelten für rein persönliche Zwecke meist nicht. Im Zweifel lasst ihr den Hinweis an. Bestehende Cons ändern sich nicht.' });
    out.push({ id: 'rechnung', titel: 'Rechnungen', text: 'Braucht ihr hier in der Regel nicht. Wer sich die Kosten nur teilt, kann das Modul „Rechnungen“ ausgeschaltet lassen.' });
    return out;
  }
  if (stand.impressumOff) out.push({ id: 'impressum', wahl: 'an', titel: '{*} einschalten', args: [L.page], text: 'Die Seite ist gerade abgeschaltet. Das passt nur für private Treffen.', link: seite });
  out.push({ id: 'vorlage', titel: L.page, text: 'Die Vorlage zeigt nur noch die Zeilen, die zu eurer Rechtsform passen.', link: seite });
  const r = rechnungVorgabe(s.land, s.steuer);
  if (r) out.push({ id: 'rechnung', wahl: s.steuer, titel: s.steuer === 'klein' ? 'Rechnungen ohne Steuer' : 'Rechnungen mit Steuer', satz: r.taxRate || 0, cons: stand.cons || [],
    text: s.steuer === 'klein' ? (L.tax.smallNote ? 'Auf der Rechnung steht ein Vorschlag für den Hinweis zur Befreiung. Bitte prüfen.' : 'Auf der Rechnung steht keine Steuer.') : 'Als Vorgabe gilt der allgemeine Satz. Übernachtung und Speisen haben oft einen anderen. Das stellt ihr in jeder Con unter Rechnungen ein.' });
  else if (s.steuer === 'frei') out.push({ id: 'rechnung', titel: 'Rechnungen', text: 'Der Grund der Befreiung gehört auf die Rechnung. Tragt ihn in jeder Con unter Rechnungen ein.' });
  else if (s.steuer === 'offen') out.push({ id: 'rechnung', titel: 'Rechnungen', text: 'Klärt den Steuerstatus, bevor ihr die erste Rechnung schreibt. Bis dahin ändert die App hier nichts.' });
  out.push({ id: 'aussteller', titel: 'Name auf Rechnungen', text: f.art === 'person' || f.art === 'gruppe' ? 'Tragt beim Rechnungsaussteller eure vollen Namen ein, nicht nur den Namen der Con.' : 'Tragt beim Rechnungsaussteller den vollständigen Namen mit Rechtsform ein.' });
  if (s.gut) { const [titel, text] = GUT[s.land] || GUT['']; out.push({ id: 'gut', titel, text }); }
  if (f.punkt) { const [titel, text] = PUNKTE[f.punkt]; out.push({ id: 'punkt', titel, text }); }
  return out;
}

/** Zeilen der Impressum-Vorlagen (deutsch und englisch), die von der Rechtsform abhängen. */
const ZEILEN = { // i18n-ok: Anfang der Vorlagenzeilen
  name: /^\[(Name des Vereins|Name of the|Vor- und Nachname)/, vertreten: /^(Vertreten durch|Represented by):/, register: /^(Registergericht|Register court):/, zvr: /^(ZVR-Zahl|ZVR number):/,
  firmenbuch: /^(Firmenbuchnummer|Company register number):/, company: /^Company number:/, charity: /^Charity number:/, status: /^\[Legal status/, // i18n-ok: wie oben
};
/** Impressum-Vorlage auf die Rechtsform zuschneiden. Ohne Rechtsform, bei „privat“ oder fremdem Land bleibt sie, wie sie ist. */
export function vorlageFuer(text, land, x) {
  const s = x && x.land === landCode(land) ? sauber(land, x) : null, f = s && formOf(s.land, s.form); if (!f || !f.zeilen) return text;
  const english = !/^Diese Seiten laufen/m.test(text), regeln = { ...f.zeilen }, L = landCode(land); // i18n-ok: Satz der Vorlage
  if (L === 'GB' && f.gut) regeln.charity = s.gut ? ['Charity number: [number]', 'Charity number: [number]'] : false; // i18n-ok: Vorlagenzeile
  const ss = t => (L === 'CH' ? t.replaceAll('ß', 'ss') : t);
  return text.split('\n').flatMap(zeile => {
    const key = Object.keys(regeln).find(k => ZEILEN[k].test(zeile)); if (!key) return [zeile];
    return regeln[key] ? [ss(regeln[key][english ? 1 : 0])] : [];
  }).join('\n').replace(/\n{3,}/g, '\n\n');
}
