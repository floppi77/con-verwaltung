/*
 * Zeitgesteuert: Teilnehmer-Konten, die X Jahre nicht benutzt wurden (Einstellungen › Teilnehmer-Konten), löschen.
 * „Benutzt“ = zuletzt aktiv (accounts.last_active_ms: Anmelden, Pinnwand mit dem Konto, neue Anmeldung zu einer Con).
 * Ablauf: 30 Tage vorher eine E-Mail (sofern Mailversand eingerichtet), danach löschen – jede Nutzung dazwischen setzt alles zurück.
 * Nie gelöscht: Konten mit einer Anmeldung zu einer Con, die noch nicht vorbei ist.
 */
import type { Env } from '../../env';
import { mailBudget, mailCfg, mailLeft, mailPerDay, sendMail } from '../../mail';
import { defaultLang, keep } from '../../i18n/i18n';
import { logSystem } from '../protokoll/protokoll';
import { deleteAccount, publicOrigin } from './accounts';
import { WARN_DAYS, accountPurgeYears } from './frist';
import { isDemo } from '../../demo/demo-basis';

const BATCH = 25;
const YEAR_MS = 365.25 * 864e5;
const dateOf = (ms: number, L: string) => { const d = new Date(ms); return L === 'en' ? d.toISOString().slice(0, 10) : d.getUTCDate() + '.' + (d.getUTCMonth() + 1) + '.' + d.getUTCFullYear(); };

export async function processAccountPurge(env: Env, now = Date.now()): Promise<{ warned: number; deleted: number }> {
  const res = { warned: 0, deleted: 0 };
  const years = await accountPurgeYears(env);
  if (!years || isDemo(env)) return res;
  const limit = now - years * YEAR_MS, warnAt = limit + WARN_DAYS * 864e5, today = new Date(now).toISOString().slice(0, 10);
  const notBusy = `NOT EXISTS (SELECT 1 FROM registrants r JOIN cons c ON c.id = r.con_id WHERE r.account_id = a.id AND c.last_day >= ?)`;
  const mail = await mailCfg(env);
  // 1) Löschen: vorgewarnt vor mindestens 30 Tagen – oder ohne Mailversand gleich nach Ablauf der Frist
  const { results: gone } = await env.DB.prepare(`SELECT a.id FROM accounts a WHERE a.last_active_ms < ?1 AND ${notBusy.replace('?', '?2')}
      AND ((a.purge_warned_ms > 0 AND a.purge_warned_ms <= ?3) OR ?4 = 0) LIMIT ?5`)
    .bind(limit, today, now - WARN_DAYS * 864e5, mail ? 1 : 0, BATCH).all<{ id: string }>();
  for (const g of gone) { await deleteAccount(env, g.id); res.deleted++; }
  // 2) Vorwarnen: Frist läuft in den nächsten 30 Tagen ab
  if (mail) {
    const { results } = await env.DB.prepare(`SELECT a.id, a.username, a.first_name, a.email, a.last_active_ms FROM accounts a
        WHERE a.last_active_ms < ?1 AND a.purge_warned_ms = 0 AND a.email != '' AND ${notBusy.replace('?', '?2')} ORDER BY a.last_active_ms LIMIT ?3`)
      .bind(warnAt, today, BATCH).all<{ id: string; username: string; first_name: string; email: string; last_active_ms: number }>();
    const L = await defaultLang(env), base = await publicOrigin(env);
    const con = base ? await env.DB.prepare("SELECT slug FROM cons WHERE status != 'archived' ORDER BY first_day DESC LIMIT 1").first<{ slug: string }>() : null;
    for (const a of results) {
      // Vorwarnungen nur aus der oberen Hälfte des Tageskontingents – Zugangs-Mails, Bestätigungen und Rundmails gehen vor
      if ((await mailLeft(env)) <= (await mailPerDay(env)) / 2 || (await mailBudget(env)) <= 0) break;
      // gelöscht frühestens 30 Tage nach dieser Mail (auch wenn die Frist schon früher erreicht wäre)
      const when = Math.max(a.last_active_ms + years * YEAR_MS, now + WARN_DAYS * 864e5);
      try {
        await sendMail(env, { kind: 'sonstige' }, a.email, 'Dein Pinnwand-Konto wird bald gelöscht', 'Hallo ' + keep(a.first_name) + ',\n\n' +
          'dein Pinnwand-Konto (Benutzername ' + keep(a.username) + ') wurde lange nicht benutzt. Ab dem ' + keep(dateOf(when, L)) + ' löschen wir es automatisch.\n\n' +
          'Möchtest du es behalten? Dann melde dich vorher einmal an oder öffne die Pinnwand auf einem Gerät, das noch angemeldet ist.\n' +
          (con ? 'Pinnwand: ' + keep(base + '/c/' + con.slug) + '\n' : '') +
          '\nBrauchst du es nicht mehr, musst du nichts tun. Deine Anmeldungen und Einträge auf den Pinnwänden bleiben davon unberührt.', L);
        await env.DB.prepare('UPDATE accounts SET purge_warned_ms = ? WHERE id = ?').bind(now, a.id).run();
        res.warned++;
      } catch (e) { console.error('Konto-Vorwarnung', e); break; }
    }
  }
  if (res.deleted || res.warned) await logSystem(env, 'Konten', 'Automatisch löschen', [res.warned ? res.warned + (res.warned === 1 ? ' Konto' : ' Konten') + ' vorgewarnt' : '',
    res.deleted ? res.deleted + (res.deleted === 1 ? ' Konto' : ' Konten') + ' nach ' + years + (years === 1 ? ' Jahr' : ' Jahren') + ' ohne Nutzung gelöscht' : ''].filter(Boolean).join(', '));
  return res;
}
