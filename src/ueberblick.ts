import { incidentTodo } from './stoerungen';
import { openReports } from './module/anmeldung/selbstauskunft';
import { failedAccess } from './module/konten/accounts';
import type { Env } from './env';
import { json } from './http';
import { type ConRow, range, requireOrga } from './con';
import { modulesOf, paidOkSql } from './modulkatalog';
import { loadRegSettings } from './module/anmeldung/registration';
import { type Check, pruefeCon } from './pruefung';
import { autoOf, doneMs, STEPS } from './purge';
import { openCount } from './module/pinnwand/meldungen';
import { cfgOf, waitingInvoices } from './module/rechnung/rechnung';
import { noticeOk } from './finanz-hinweis';
// @ts-ignore – reines JavaScript-Modul, gemeinsam mit der Oberfläche
import { arrivalState } from '../public/anwesenheit.js';

/**
 * Orga-Cockpit: Zahlen für die Kacheln oben in der Verwaltung und „Zu erledigen“.
 * Nur, was die eingeschalteten Module liefern; Löschschritte (Admin-Sache) nur für Admins.
 * Die Kacheltexte setzt die Verwaltung zusammen (übersetzt dort); „Zu erledigen“ sind Prüfpunkte wie in der Vorabprüfung.
 */
export async function overview(req: Request, env: Env, con: ConRow) {
  const who = await requireOrga(req, env, con);
  const mods = modulesOf(con), r = range(con), now = Date.now();
  const today = new Date(now).toLocaleDateString('sv-SE', { timeZone: r.tz });
  const during = r.days.some(d => d.date === today), over = now >= r.endMs;
  const one = async <T>(sql: string, ...v: unknown[]) => (await env.DB.prepare(sql).bind(con.id, ...v).first<T>()) as T;
  const out: Record<string, unknown> = { during, over, today };

  if (mods.anmeldung) {
    // Zu entscheiden sind Anmeldungen; Plätze und Warteliste zählen Personen (wie in der Anmeldeliste)
    const st = (await env.DB.prepare(`SELECT g.status, COUNT(DISTINCT g.id) AS regs, COUNT(p.id) AS people FROM registrations g LEFT JOIN registrants p ON p.registration_id = g.id
        WHERE g.con_id = ? AND g.status IN ('pending', 'confirmed', 'waitlist') GROUP BY g.status`).bind(con.id).all<{ status: string; regs: number; people: number }>()).results;
    const of = (s: string) => st.find(x => x.status === s);
    out.regs = { pending: of('pending')?.regs || 0, places: of('confirmed')?.people || 0, waiting: of('waitlist')?.people || 0 };
    // wie der Filter „Noch nicht bezahlt“ in den Anmeldungen
    if (mods.zahlung) { // „Preise & Zahlung“ aus: keine Kachel „Noch nicht bezahlt“
      // offen = noch nicht bezahlt oder nach der Zahlung teurer geworden (Rest)
      const open = 'COALESCE(amount_override, amount) - CASE WHEN paid_ms IS NULL THEN 0 ELSE COALESCE(paid_amount, COALESCE(amount_override, amount)) END';
      const pay = await one<{ n: number; sum: number | null }>(`SELECT COUNT(*) AS n, SUM(${open}) AS sum FROM registrations
        WHERE con_id = ? AND status = 'confirmed' AND ${open} > 0`);
      out.pay = { open: pay?.n || 0, sum: pay?.sum || 0 };
    }
    if (during) {
      const people = (await env.DB.prepare(`SELECT r.stay, r.days, r.checked_in_ms FROM registrants r JOIN registrations g ON g.id = r.registration_id
        WHERE r.con_id = ? AND g.status = 'confirmed'`).bind(con.id).all<{ stay: string; days: string; checked_in_ms: number | null }>()).results;
      // „fehlt“ nur, wer heute erwartet wird – nicht, wer erst später kommt oder dessen Zeitraum vorbei ist
      out.arrival = { total: people.length, here: people.filter(p => p.checked_in_ms).length,
        missing: people.filter(p => !p.checked_in_ms && arrivalState({ stay: p.stay, days: JSON.parse(p.days || '[]') }, today) === 'due').length };
    }
  }

  if (mods.zimmer) {
    const s = await loadRegSettings(env, con);
    if (s.overnight) {
      const [types, rooms, occ, noRoom] = await Promise.all([
        env.DB.prepare('SELECT id, beds, max_beds FROM lodging_types WHERE con_id = ?').bind(con.id).all<{ id: string; beds: number; max_beds: number | null }>(),
        env.DB.prepare('SELECT id, type_id, beds FROM lodgings WHERE con_id = ?').bind(con.id).all<{ id: string; type_id: string; beds: number | null }>(),
        env.DB.prepare(`SELECT r.lodging_id AS id, COUNT(*) AS n FROM registrants r JOIN registrations g ON g.id = r.registration_id
          WHERE r.con_id = ? AND r.lodging_id IS NOT NULL AND g.status != 'cancelled' GROUP BY r.lodging_id`).bind(con.id).all<{ id: string; n: number }>(),
        // Anmeldungen (nicht Personen) – wie der Filter „Ohne Zimmer“
        one<{ n: number }>(`SELECT COUNT(DISTINCT g.id) AS n FROM registrants r JOIN registrations g ON g.id = r.registration_id
          WHERE r.con_id = ? AND g.status = 'confirmed' AND r.stay = 'night' AND r.lodging_id IS NULL`),
      ]);
      // Belegung je Zimmer wie im Zimmerplan: höchstens die Belegung der Zimmerart
      const used = new Map(occ.results.map(o => [o.id, o.n])), byType = new Map(types.results.map(t => [t.id, t]));
      let beds = 0, free = 0;
      for (const room of rooms.results) {
        const t = byType.get(room.type_id); if (!t) continue;
        const b = Math.min(t.beds, room.beds ?? t.max_beds ?? t.beds);
        beds += b; free += Math.max(0, b - (used.get(room.id) || 0));
      }
      out.rooms = { noRoom: noRoom?.n || 0, beds, free, ...(s.nightPlaces != null ? { places: s.nightPlaces } : {}) };
    }
  }

  if (mods.essen && mods.pinnwand) out.polls = { active: (await one<{ n: number }>('SELECT COUNT(*) AS n FROM meal_polls WHERE con_id = ? AND active = 1 AND signup = 0'))?.n || 0 };

  if (mods.pinnwand && during) {
    const t = await one<{ tables: number; seats: number | null; players: number | null }>(`SELECT COUNT(*) AS tables, SUM(max_players) AS seats,
      SUM((SELECT COUNT(*) FROM seats s WHERE s.table_id = t.id AND s.kind = 'player')) AS players
      FROM game_tables t WHERE t.con_id = ? AND t.day = ? AND t.status != 'deleted'`, today);
    out.tables = { today: t?.tables || 0, seats: t?.seats || 0, players: t?.players || 0 };
  }

  // Zu erledigen: vor der Con die Prüfregeln (11), dazu Offenes aus dem Betrieb
  // Admin-Sache: E-Mail-Versand (Startseite) und die Admin-Bereiche der Verwaltung – Orga ohne Admin sieht diese Punkte nicht
  const adminOnly = (link: string) => link.startsWith('/#/') || /#(datenschutz|orgalinks|protokoll|con|aussehen|module|anmeldung|rechtliches|texte|zimmer|essen|einladungen|rechnung)$/.test(link);
  const todo: Check[] = over ? [] : (await pruefeCon(env, con, undefined, new URL(req.url).origin)).filter(c => who.admin || !adminOnly(c.link));
  const at = (sec: string, label: string) => ({ link: '/c/' + con.slug + '/verwaltung#' + sec, label });
  if (who.admin && mods.anmeldung && !over && !(await loadRegSettings(env, con)).enabled)
    todo.unshift({ level: 'empfehlung', text: 'Die Anmeldung ist noch nicht geöffnet.', ...at('anmeldung', 'Anmeldung') });
  if (mods.konten && !over) {
    const n = (await one<{ n: number }>(`SELECT COUNT(*) AS n FROM registrations WHERE con_id = ? AND status = 'confirmed'
      AND ${paidOkSql('registrations.')} AND (access_sent_ms IS NULL OR access_sent_ms = 1) AND NOT EXISTS (SELECT 1 FROM access_mails m JOIN registrants r ON r.id = m.registrant_id WHERE m.registration_id = registrations.id AND m.sent_ms IS NULL)`))?.n || 0;
    if (n) todo.push({ level: 'empfehlung', text: n === 1 ? 'Eine Zugangsmail zur Pinnwand ist noch nicht verschickt.' : n + ' Zugangsmails zur Pinnwand sind noch nicht verschickt.', ...at('anmeldungen', 'Anmeldungen') });
    const bad = (await failedAccess(env, con.id)).size;
    if (bad) todo.push({ level: 'kritisch', text: bad === 1 ? 'Eine Zugangsmail zur Pinnwand ließ sich nicht verschicken.' : bad + ' Zugangsmails zur Pinnwand ließen sich nicht verschicken.', ...at('anmeldungen', 'Anmeldungen') });
  }
  if (mods.rundmail) {
    const n = (await one<{ n: number }>("SELECT COUNT(*) AS n FROM mailing_recipients WHERE con_id = ? AND status = 'failed'"))?.n || 0;
    if (n) todo.push({ level: 'kritisch', text: n === 1 ? 'Eine Rundmail konnte nicht zugestellt werden.' : n + ' Rundmails konnten nicht zugestellt werden.', ...at('rundmail', 'Rundmail') });
  }
  if (who.admin && mods.rechnung && mods.zahlung && cfgOf(con).auto !== 'off') {
    if (!(await noticeOk(env))) todo.push({ level: 'empfehlung', text: 'Es entstehen keine automatischen Rechnungen, bis du den Hinweis zu den Finanzfunktionen bestätigst.', ...at('rechnung', 'Rechnungen') });
    const n = (await waitingInvoices(env, con)).size;
    if (n) todo.push({ level: 'empfehlung', text: n === 1 ? 'Eine Rechnung wartet auf deine Freigabe.' : n + ' Rechnungen warten auf deine Freigabe.', ...at('rechnung', 'Rechnungen') });
  }
  const rep = await openCount(env, con, who.admin);
  if (rep.posts) todo.push({ level: 'kritisch', text: rep.intim ? 'Meldung zu intimen Bildern ohne Zustimmung: bitte sofort ansehen, spätestens nach 48 Stunden müssen sie weg.' : rep.posts === 1 ? 'Ein gemeldeter Beitrag wartet auf eine Entscheidung.' : rep.posts + ' gemeldete Beiträge warten auf eine Entscheidung.', ...at('meldungen', 'Meldungen') });
  if (rep.privacy) todo.push({ level: 'kritisch', text: rep.late ? 'Datenschutz-Beschwerde: Die Frist für die Eingangsbestätigung endet bald oder ist schon vorbei.' : rep.privacy === 1 ? 'Eine Datenschutz-Beschwerde wartet auf eine Antwort.' : rep.privacy + ' Datenschutz-Beschwerden warten auf eine Antwort.', ...at('meldungen', 'Meldungen') });
  if (who.admin) {
    const { open: n, wait } = await openReports(env);
    if (n) todo.push({ level: 'kritisch', text: n === 1 ? 'Jemand hat eine Datenauskunft angefordert.' : n + ' Personen haben eine Datenauskunft angefordert.', link: '/#/einstellungen/auskunft', label: 'Datenauskunft' });
    if (wait) todo.push({ level: 'kritisch', text: wait === 1 ? 'Eine Datenauskunft wartet, weil der Mailversand gerade nicht geht. Danach verschickt die App sie von selbst.' : wait + ' Datenauskünfte warten, weil der Mailversand gerade nicht geht. Danach verschickt die App sie von selbst.', link: '/#/e-mail-versand', label: 'E-Mail-Versand' });
  }
  if (who.admin) for (const x of await incidentTodo(env)) todo.push({ ...x, link: '/#/einstellungen/stoerungen', label: 'Störungen' });
  if (who.admin && over) {
    const auto = autoOf(con);
    let open = 0;
    for (const k of STEPS) if (!auto[k] && (await doneMs(env, con, k)) < r.endMs) open++;
    if (open) todo.push({ level: 'empfehlung', text: open === 1 ? 'Daten nach der Con: Ein Löschschritt ist noch offen.' : 'Daten nach der Con: ' + open + ' Löschschritte sind noch offen.', ...at('datenschutz', 'Daten nach der Con') });
  }
  out.todo = todo;
  return json(out);
}
