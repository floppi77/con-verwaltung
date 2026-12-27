/*
 * Zeitgesteuert: Eine Woche vor der Con bekommt einen frischen Anmelde-Link, wer länger nicht auf der Pinnwand war. Links gelten nur
 * 14 Tage, die Zugangs-Mail kommt aber oft Monate vorher – und Safari meldet Geräte ab, die eine Seite länger nicht besuchen.
 * Je Person und Con genau eine Mail (access_mails.fresh_ms), abschaltbar unter Einstellungen › Teilnehmer-Konten.
 */
import type { Env } from '../../env';
import { ApiError, json } from '../../http';
import { type ConRow, boardGone, range } from '../../con';
import { modulesOf, paidOkSql } from '../../modulkatalog';
import { mailBudget, mailDown, mailCfg, mailLeft, mailPerDay, sendMail } from '../../mail';
import { defaultLang, keep } from '../../i18n/i18n';
import { conDate } from '../../textvars';
import { datePlus, zonedParts } from '../../tz';
import { isDemo } from '../../demo/demo-basis';
import { type AccountRow, linkRows, publicOrigin } from './accounts';

export const FRESH_DAYS = 7; // so viele Tage vor der Con
const AWAY_MS = 7 * 864e5; // so lange nicht aktiv gewesen
const SETTLE_MS = 5 * 864e5; // so lange nach der Zugangs-Mail kommt keine zweite
const RETRY_MS = 4 * 3600e3, TRIES = 3; // abgelehnte Adresse: höchstens drei Versuche
const BATCH = 3; // Mails je Lauf (alle 20 Minuten)
const HOURS = [8, 20] as const; // nicht mitten in der Nacht (Uhrzeit am Con-Ort)

export async function freshLinkOn(env: Env): Promise<boolean> {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'account_fresh_link'").first<{ value: string }>();
  return r ? JSON.parse(r.value) !== false : true;
}
export async function adminFreshLink(env: Env, on: unknown) {
  if (typeof on !== 'boolean') throw new ApiError(400, 'Bitte an oder aus wählen.');
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('account_fresh_link', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(on)).run();
  return json({ ok: true, freshLink: on });
}

type Due = AccountRow & { rid: string };
export async function processFreshLinks(env: Env, now = Date.now()): Promise<{ sent: number; failed: number }> {
  const res = { sent: 0, failed: 0 };
  if (isDemo(env)) return res;
  const utc = new Date(now).toISOString().slice(0, 10);
  // Grob nach Datum (± 1 Tag), genau danach in der Zeitzone der Con
  const { results } = await env.DB.prepare("SELECT * FROM cons WHERE status = 'active' AND first_day >= ? AND first_day <= ? ORDER BY first_day").bind(datePlus(utc, -1), datePlus(utc, FRESH_DAYS + 1)).all<ConRow>();
  const cons = results.filter(c => {
    const z = zonedParts(now, c.time_zone), m = modulesOf(c);
    return z.date < c.first_day && z.date >= datePlus(c.first_day, -FRESH_DAYS) && z.h >= HOURS[0] && z.h < HOURS[1] && m.konten && m.pinnwand && !boardGone(c);
  });
  if (!cons.length || !(await freshLinkOn(env)) || !(await mailCfg(env))) return res;
  const base = await publicOrigin(env);
  // Nur aus der oberen Hälfte des Tageskontingents – Zugangs-Mails, Bestätigungen und Rundmails gehen vor
  let left = Math.min(BATCH, (await mailLeft(env)) - Math.floor((await mailPerDay(env)) / 2));
  if (!base || left <= 0) return res;
  const L = await defaultLang(env);
  for (const con of cons) {
    if (left <= 0) break;
    // Ohne Passwort nur, wenn der bisherige Link nicht bis zum Ende der Con gilt; mit Passwort als Erinnerung (ohne Link)
    const { results: due } = await env.DB.prepare(`SELECT a.*, r.id AS rid FROM registrants r JOIN registrations g ON g.id = r.registration_id
        JOIN access_mails m ON m.registrant_id = r.id JOIN accounts a ON a.id = r.account_id
        WHERE g.con_id = ?1 AND g.status = 'confirmed' AND ${paidOkSql('g.')} AND g.token_hash NOT LIKE 'geloescht:%' AND a.email != ''
          AND m.sent_ms IS NOT NULL AND m.sent_ms < ?2 AND m.fresh_tries < ${TRIES} AND (m.fresh_ms = 0 OR (m.fresh_ms < 0 AND m.fresh_ms > ?3))
          AND a.last_active_ms < ?4 AND (a.pw_hash != '' OR a.setup_expires < ?5 OR m.fresh_ms < 0)
        ORDER BY a.email, g.created_ms, r.sort LIMIT 40`).bind(con.id, now - SETTLE_MS, -(now - RETRY_MS), now - AWAY_MS, range(con).endMs).all<Due>();
    // Eine Mail je Adresse (Familie). Am Ende der Liste könnte eine Adresse abgeschnitten sein – sie kommt dann beim nächsten Lauf dran
    const byMail = new Map<string, Due[]>();
    for (const d of due) byMail.set(d.email.toLowerCase(), [...(byMail.get(d.email.toLowerCase()) || []), d]);
    if (due.length === 40 && byMail.size > 1) byMail.delete(due[39].email.toLowerCase());
    for (const [, all] of byMail) {
      if (left-- <= 0) break;
      const ids = JSON.stringify(all.map(d => d.rid));
      // Erst beanspruchen, dann verschicken: Läuft etwas parallel oder bricht ab, kommt die Mail nicht doppelt
      const mine = await env.DB.prepare(`UPDATE access_mails SET fresh_ms = ?2, fresh_tries = fresh_tries + 1
        WHERE registrant_id IN (SELECT value FROM json_each(?1)) AND (fresh_ms = 0 OR (fresh_ms < 0 AND fresh_ms > ?3)) RETURNING registrant_id`).bind(ids, -now, -(now - RETRY_MS)).all();
      if (!mine.results.length) continue;
      const unclaim = () => env.DB.prepare('UPDATE access_mails SET fresh_ms = 0, fresh_tries = fresh_tries - 1 WHERE fresh_ms = ?2 AND registrant_id IN (SELECT value FROM json_each(?1))').bind(ids, -now).run();
      if ((await mailBudget(env)) <= 0) { // Kontingent gerade aufgebraucht: kein Fehlversuch
        await unclaim();
        return res;
      }
      const people = [...new Map(all.map(d => [d.id, d])).values()];
      try {
        const rows = await linkRows(env, con, people, base, 'Du hast ein Passwort: auf der Pinnwand einloggen. Vergessen? Dort „Anmelde-Link per Mail schicken“ wählen.');
        await sendMail(env, { kind: 'zugang', con: con.id }, all[0].email, 'Bald geht es los: Dein Zugang zur Pinnwand ' + keep(con.name), 'Hallo ' + keep(people[0].first_name) + ',\n\n' +
          'in wenigen Tagen beginnt ' + keep(con.name) + ' (' + keep(conDate(con, L)) + '). Auf der Pinnwand findest du die Spieltische und alle Infos.\n\n' + rows + '\n\n' +
          'Pinnwand: ' + keep(base + '/c/' + con.slug) + '\n\n—\nDiese Mail kommt nur einmal, weil du länger nicht auf der Pinnwand warst. Gib den Link nicht weiter: Wer ihn hat, ist als du angemeldet.', L);
        await env.DB.prepare('UPDATE access_mails SET fresh_ms = ?2 WHERE registrant_id IN (SELECT value FROM json_each(?1))').bind(ids, now).run();
        res.sent++;
      } catch (e) {
        console.error('frischer Link', e);
        // Der neue Link kam nie an: Der bisherige gilt wieder
        await env.DB.batch(people.map(a => env.DB.prepare('UPDATE accounts SET setup_hash = ?, setup_expires = ? WHERE id = ?').bind(a.setup_hash, a.setup_expires, a.id)));
        if (mailDown(e)) { await unclaim(); return res; } // Versand gestört: später weiter, zählt nicht
        res.failed++;
      }
    }
  }
  return res;
}
