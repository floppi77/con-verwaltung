import type { Env } from './env';
import { json, readBody } from './http';
import { type ConRow, range, requireOrga, settingsOf } from './con';
import { mailCfg, EMAIL } from './mail';
import { modulesOf } from './modulkatalog';
import { type RegSettings, loadRegSettings, regSettingsInput } from './module/anmeldung/registration';
import { cookSettings } from './module/selbstversorger/cooking';
import { autoOf, STEPS } from './purge';
import { conVals, emptyUsed } from './textvars';
import { zonedMs } from './tz';
import { hasAccount } from './girocode';
import { impressumOf, impressumOff } from './impressum';
import { land, landChosen, postalAddress, rules } from './land';
import { contactFormOn } from './kontakt';
import { payWayText } from './module/anmeldung/recht';
import { payWays, transferOn } from './zahlwege';
import { boardRules } from './module/pinnwand/meldungen';

/**
 * Vorabprüfung: Was vor dem Veröffentlichen oder dem Öffnen der Anmeldung noch fehlt oder nicht zusammenpasst.
 * kritisch = Teilnehmende merken es sofort (keine Mails, leere Stellen im Text, niemand kommt auf die Pinnwand) – muss man bewusst bestätigen.
 * empfehlung = besser vorher ansehen. Texte deutsch; die Oberfläche übersetzt sie (Einträge in src/i18n/en.json, siehe test/pruefung.test.ts).
 * link: Abschnitt der Verwaltung (#texte …) oder eine Adresse der Startseite; label: wie der Abschnitt heißt.
 */
export interface Check { level: 'kritisch' | 'empfehlung'; text: string; link: string; label: string }

const BRACKET = /\[[^\]\n]{2,}\]/g; // wie in der Verwaltung: „[Kontaktadresse]“ aus der Vorlage

export async function pruefeCon(env: Env, con: ConRow, regOverride?: RegSettings, origin = ''): Promise<Check[]> {
  const out: Check[] = [], mods = modulesOf(con), st = settingsOf(con) as unknown as Record<string, unknown>;
  const at = (sec: string, label: string) => ({ link: '/c/' + con.slug + '/verwaltung#' + sec, label });
  const crit = (text: string, sec: string, label: string) => out.push({ level: 'kritisch', text, ...at(sec, label) });
  const tip = (text: string, sec: string, label: string) => out.push({ level: 'empfehlung', text, ...at(sec, label) });

  if (!con.first_day || !con.last_day) { crit('Für die Con ist kein Zeitraum eingetragen.', 'con', 'Zeitraum'); return out; }
  const r = range(con), days = new Set(r.days.map(d => d.date));

  let s: RegSettings | null = null;
  if (mods.anmeldung) {
    s = regOverride ?? await loadRegSettings(env, con);
    // Anmeldung noch zu: alles zur Anmeldung nur als Empfehlung – beim Öffnen prüft die Verwaltung noch einmal
    const must = s.enabled ? crit : tip;
    if (!(await mailCfg(env))) out.push({ level: s.enabled ? 'kritisch' : 'empfehlung', text: 'Der E-Mail-Versand ist nicht eingerichtet: Ohne ihn gehen keine Anmeldebestätigungen, Zusagen oder Rundmails raus.', link: '/#/e-mail-versand', label: 'E-Mail-Versand' });

    // Texte der Anmeldung
    const privacy = s.privacyOff ? '' : s.privacyText || '';
    if (s.privacyOff) { /* private Veranstaltung: ohne Datenschutzhinweis (Anmeldung einrichten › Texte) */ }
    else if (!privacy.trim()) must('Es gibt keinen Datenschutztext. Teilnehmende müssen ihn bei der Anmeldung bestätigen.', 'texte', 'Texte');
    else {
      const open = (privacy.match(BRACKET) || []).length;
      if (open) must(open === 1 ? 'Im Datenschutztext ist noch eine Stelle in [eckigen Klammern] aus der Vorlage offen.' : 'Im Datenschutztext sind noch ' + open + ' Stellen in [eckigen Klammern] aus der Vorlage offen.', 'texte', 'Texte');
      else if (!new RegExp(EMAIL.source.slice(1, -1)).test(privacy)) must('Im Datenschutztext steht keine E-Mail-Adresse, an die man sich wenden kann.', 'texte', 'Texte');
    }
    const vals = await conVals(env, con, s, origin);
    for (const [label, text] of [['Infotext', s.infoText], ['Datenschutz', privacy], ...(mods.zahlung ? [['Zahlungsinfo', s.paymentText] as const] : [])] as const)
      for (const v of emptyUsed(text || '', vals)) must((label + ': {' + v.key + '} bleibt leer. ' + (v.hint || '')).trim(), label === 'Zahlungsinfo' ? 'zahlung' : 'texte', label === 'Zahlungsinfo' ? 'Zahlung' : 'Texte');
    const types = (await env.DB.prepare('SELECT t.name, t.price_night, t.price_night_meals, (SELECT COUNT(*) FROM lodgings l WHERE l.type_id = t.id) AS rooms FROM lodging_types t WHERE t.con_id = ? ORDER BY t.sort, t.name')
      .bind(con.id).all<{ name: string; price_night: number; price_night_meals: number; rooms: number }>()).results;
    // ohne „Preise & Zahlung“ ist die Con kostenlos – gespeicherte Preise (z. B. im Entwurf) zählen nicht
    const p = s.prices, paid = mods.zahlung && ((s.dayGuests && (p.dayGuest > 0 || p.dayGuestMeals > 0)) || (s.overnight && (p.night > 0 || p.nightMeals > 0 || types.some(t => t.price_night > 0 || t.price_night_meals > 0))));
    if (paid && !(s.paymentText || '').trim() && !hasAccount(s) && !payWays(s, 0).length) must('Es gibt Preise, aber noch keinen Zahlungsweg (zum Beispiel ein Konto oder PayPal).', 'zahlung', 'Zahlung');

    // Rechtliches (Verwaltung › Rechtliches)
    if (paid && s.overnight && !s.travel?.status && rules().travel) tip('Noch nicht entschieden, ob die Con eine Pauschalreise ist. Übernachtung und Programm zu einem Gesamtpreis können dazu führen.', 'rechtliches', 'Rechtliches');
    if (paid && !transferOn(s) && payWays(s, 0).every(w => w.kind !== 'other')) tip('Bezahlen geht nur mit PayPal oder Wero. Nicht alle haben das: Bietet am besten auch Überweisung an. Kosten dürft ihr für einen Zahlungsweg nur verlangen, wenn es auch einen üblichen kostenlosen gibt.', 'zahlung', 'Zahlung');
    if (paid && !payWayText(s, 'de')) must('Es steht nirgends, wie man bezahlen kann.', 'zahlung', 'Zahlung');
    if (mods.pinnwand && !boardRules(con).text) tip('Es gibt noch keine Regeln für die Pinnwand. Eine Vorlage liegt bereit.', 'rechtliches', 'Rechtliches');

    // Fristen
    const ms = (v: string) => v ? zonedMs(v.slice(0, 10), v.slice(11, 16), r.tz) : 0;
    if (!s.closesAt) tip('Es ist kein Anmeldeschluss eingetragen.', 'anmeldung', 'Anmeldung');
    else if (ms(s.closesAt) > r.startMs) tip('Die Anmeldung endet erst nach Beginn der Con – passt das (z. B. für Tagesgäste)?', 'anmeldung', 'Anmeldung');
    if (s.closesAt && s.editUntil && ms(s.editUntil) > ms(s.closesAt)) tip('„Ändern bis“ liegt nach dem Anmeldeschluss.', 'anmeldung', 'Anmeldung');

    // Zimmer (Tarife ohne Betrag lässt schon das Speichern nicht zu)
    if (mods.zimmer && s.overnight) {
      if (!types.length) (s.roomChoice ? must : tip)('Übernachtung ist an, aber es gibt keine Zimmerart.', 'zimmer', 'Übernachtung & Zimmer');
      for (const t of types) if (!t.rooms) tip('Die Zimmerart „' + t.name + '“ hat keine Zimmer.', 'zimmer', 'Übernachtung & Zimmer');
    }
  }

  // Pinnwand nur für Angemeldete, aber niemand kann hinein: Anmeldung zu, noch keine Anmeldungen und keine von der Orga angelegten
  // Personen (beide kommen auch bei geschlossener Pinnwand hinein). Vor der Con nur eine Empfehlung – meist kommt die Anmeldung noch.
  if (mods.konten && st.boardClosed === true && !(s && s.enabled)) {
    const someone = await env.DB.prepare("SELECT 1 AS x FROM registrations WHERE con_id = ?1 AND status IN ('confirmed', 'waitlist', 'pending') UNION ALL SELECT 1 FROM people WHERE con_id = ?1 LIMIT 1")
      .bind(con.id).first();
    if (!someone) tip('Die Pinnwand ist nur für Angemeldete, aber noch kann niemand hinein: Die Anmeldung ist zu und es gibt noch keine Teilnehmenden. Anmeldung öffnen – oder unter Pinnwand › Personen & PINs „Für alle offen“ wählen.', 'anmeldung', 'Anmeldung');
  }

  // Essen
  if (mods.essen) {
    const essen = (st.essen || {}) as Record<string, unknown>, plan = (st.mealPlan ?? null) as Record<string, string[]> | null;
    const outside = [...new Set([...Object.keys(essen), ...Object.keys(plan || {})])].filter(d => !days.has(d)).sort();
    if (outside.length) tip('Im Essensplan stehen Tage außerhalb der Con (' + outside.join(', ') + ').', 'essensplan', 'Essensplan');
    if (mods.selbstversorger && cookSettings(con).selfCater && plan && r.days.every(d => !(plan[d.date] || []).length))
      tip('Kochen & Einkaufen ist an, aber der Essensplan hat keine Mahlzeiten.', 'essensplan', 'Essensplan');
  }

  // Land des Veranstalters: bestimmt Vorlagen, Rechnungen und Hinweise. Ohne eigene Wahl gilt Deutschland.
  const L = rules(), page = { link: '/#/einstellungen/impressum', label: L.page };
  if (!landChosen()) out.push({ level: 'empfehlung', text: 'Das Land des Veranstalters ist noch nicht gewählt. Bis dahin gelten Vorlagen und Hinweise für Deutschland.', link: '/#/einstellungen/land', label: 'Land & Recht' });
  if (L.mailAddress && mods.einladungen && !(await postalAddress(env)))
    out.push({ level: 'empfehlung', text: 'Es fehlt eure Postanschrift. In den USA muss sie in jeder Einladung stehen, sonst verschickt die App keine.', link: '/#/einstellungen/land', label: 'Land & Recht' });

  // Impressum bzw. Kontaktseite der Instanz: für alle Cons gemeinsam, gepflegt unter ⚙️ Einstellungen
  const imp = (mods.anmeldung || mods.pinnwand) && !(await impressumOff(env)) ? (await impressumOf(env)).trim() : 'egal';
  if (!imp)
    out.push({ level: 'empfehlung', text: L.page === 'Impressum' ? 'Es gibt kein Impressum. Für eine öffentliche Con mit Teilnahmebeitrag ist es meist Pflicht. Bei rein privaten Veranstaltungen lässt es sich dort abschalten.'
      : 'Es gibt keine Seite mit euren Kontaktangaben. Wer sich anmeldet, sollte sehen, wer die Con veranstaltet.', ...page });
  else if (/\[[^\]\n]*\]/.test(imp)) out.push({ level: 'empfehlung', text: L.page === 'Impressum' ? 'Im Impressum sind noch Stellen in [eckigen Klammern] aus der Vorlage offen.' : 'In euren Kontaktangaben sind noch Stellen in [eckigen Klammern] aus der Vorlage offen.', ...page });
  else if (imp !== 'egal' && !/[\w.+-]+@[\w-]+(\.[\w-]+)+/.test(imp)) out.push({ level: 'empfehlung', text: L.page === 'Impressum' ? 'Im Impressum fehlt eine E-Mail-Adresse (Pflichtangabe).' : 'In euren Kontaktangaben fehlt eine E-Mail-Adresse.', ...page });
  // neben der E-Mail ein zweiter schneller Kontaktweg: Telefonnummer im Text oder das Kontaktformular unter dem Impressum
  else if (['DE', 'AT'].includes(land()) && imp !== 'egal' && !/(\+|\b0)\d[\d \/()-]{4,}\d/.test(imp) && !(await contactFormOn(env)))
    out.push({ level: 'empfehlung', text: 'Im Impressum fehlt neben der E-Mail ein zweiter schneller Kontaktweg – z. B. eine Telefonnummer oder das Kontaktformular (Empfangsadresse unter Einstellungen › Impressum; braucht den E-Mail-Versand).', ...page });

  // Löschen nach der Con (Datenschutz): ohne Automatik muss es jemand von Hand erledigen
  if (mods.anmeldung || mods.pinnwand) {
    const off = STEPS.length - Object.keys(autoOf(con)).length;
    if (off) tip(off === STEPS.length ? 'Automatisches Löschen nach der Con ist aus: Die Daten löscht ihr selbst.' : 'Automatisches Löschen nach der Con ist für ' + off + ' von ' + STEPS.length + ' Schritten aus: Die löscht ihr selbst.', 'datenschutz', 'Daten nach der Con');
  }
  return out;
}

/** Orga: Prüfliste. POST mit {reg}: mit noch nicht gespeicherten Anmeldungs-Einstellungen (beim Öffnen der Anmeldung). */
export async function checkCon(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  let reg: RegSettings | undefined, invalid = '';
  if (req.method === 'POST') {
    const b = await readBody(req);
    // ungültige Eingaben meldet das Speichern; geprüft wird dann der gespeicherte Stand
    if (b.reg && typeof b.reg === 'object') try { reg = regSettingsInput(b.reg as Record<string, unknown>, con, await loadRegSettings(env, con, true)); } catch (e) { invalid = (e as Error).message; }
  }
  return json({ checks: await pruefeCon(env, con, reg, new URL(req.url).origin), ...(invalid ? { invalid } : {}) });
}
