import type { Env } from './env';

/** Es zählt die letzte Angabe zu „Zu künftigen Cons einladen?“: Ein Ja gilt nicht mehr, wenn dieselbe Adresse danach bei einer anderen Con Nein gesagt hat. */
export const notRevoked = (mail: string, ms: string) => `NOT EXISTS (SELECT 1 FROM registrations nein WHERE nein.email = ${mail} AND nein.invite_ok = 0 AND nein.created_ms > ${ms})`;
/** Vor dem Löschen von Anmeldungen: Ein Nein darin nimmt ältere Ja zurück – sonst wäre die Person danach wieder einladbar. */
export const keepNoStmts = (env: Env, conId: string) => [
  env.DB.prepare(`UPDATE registrations SET invite_ok = 0 WHERE con_id != ?1 AND invite_ok = 1 AND EXISTS (SELECT 1 FROM registrations n WHERE n.con_id = ?1 AND n.email = registrations.email AND n.invite_ok = 0 AND n.created_ms > registrations.created_ms)`).bind(conId),
  env.DB.prepare(`DELETE FROM invite_contacts WHERE EXISTS (SELECT 1 FROM registrations n WHERE n.con_id = ?1 AND n.email = invite_contacts.email AND n.invite_ok = 0 AND n.created_ms > invite_contacts.consent_ms)`).bind(conId),
];
