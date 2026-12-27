// Frist für Sicherungen im Datenschutzhinweis: folgt dem Schalter „Zusätzlich je eine Sicherung pro Monat“ (src/sicherung.ts)
// @ts-ignore – reines JavaScript-Modul
import { UMSTELLUNG } from '../public/datenschutz-umstellung.js';
import { modulesOf } from './modulkatalog';
import { diffState } from './module/protokoll/historie';
import { logSystem } from './module/protokoll/protokoll';
import type { Env } from './env';

const KEY = 'Löschung Sicherungen', FOLLOWS = /\{(Löschung Sicherungen|Backup-Deletion)\}/;
const FIXES = (UMSTELLUNG as [string, RegExp, string][]).filter(([k]) => k === KEY);
/** Fester Wortlaut unserer Vorlagen bis 0.92.1 („nach 7 Tagen“) → Platzhalter. Eigene Formulierungen bleiben, wie sie sind. */
export const backupTermText = (t: string) => FIXES.reduce((s, [, re, to]) => s.replace(re, to), t);

interface Row { id: string; slug: string; name: string; status: string; settings: string; data: string; updated_ms: number; signed: number }
type Reg = Record<string, unknown> & { privacyText?: string; privacyStand?: string; privacyOff?: boolean };
const rows = async (env: Env) => (await env.DB.prepare(`SELECT c.id, c.slug, c.name, c.status, c.settings, s.data, s.updated_ms,
    (c.last_day >= date('now') AND EXISTS (SELECT 1 FROM registrations g WHERE g.con_id = c.id AND g.status IN ('pending', 'confirmed', 'waitlist'))) AS signed
  FROM reg_settings s JOIN cons c ON c.id = s.con_id WHERE COALESCE(json_extract(s.data, '$.privacyText'), '') <> '' ORDER BY c.first_day DESC`).all<Row>()).results;
/** Sieht den Text noch jemand? Archivierte Cons und Cons mit eigenem Hinweis an anderer Stelle nicht nennen. */
const shown = (r: Row, d: Reg) => r.status !== 'archived' && !d.privacyOff;

/** Schalter umgelegt: Texte mit Platzhalter zeigen von selbst die neue Frist, ältere bekommen ihn. Liefert die Cons, deren Hinweis jetzt anders lautet. */
export async function adjustTexts(env: Env, on: boolean, switched: boolean) {
  const out: { slug: string; name: string; signed: boolean }[] = [], month = new Date().toISOString().slice(0, 7);
  for (const r of await rows(env)) {
    const old = JSON.parse(r.data) as Reg, text = on ? backupTermText(old.privacyText!) : old.privacyText!, fixed = text !== old.privacyText;
    if (!FOLLOWS.test(text) || (!switched && !fixed)) continue;
    const neu: Reg = { ...old, privacyText: text, privacyStand: month };
    if (fixed || old.privacyStand !== month) { // {Stand} im Text nennt den Monat der letzten Änderung
      const w = await env.DB.prepare('UPDATE reg_settings SET data = ?, updated_ms = ? WHERE con_id = ? AND updated_ms = ?').bind(JSON.stringify(neu), Math.max(Date.now(), r.updated_ms + 1), r.id, r.updated_ms).run();
      if (!w.meta.changes) continue; // gerade von jemandem gespeichert: steht danach in der Liste „selbst ansehen“
      if (fixed && modulesOf(r).protokoll) await logSystem(env, 'Anmeldung', 'Datenschutzhinweis: Frist für Sicherungen angepasst', '', r,
        diffState('reg', { 'reg.privacyText': old.privacyText, 'reg.privacyStand': old.privacyStand || '' }, { 'reg.privacyText': text, 'reg.privacyStand': month }));
    }
    if (shown(r, old)) out.push({ slug: r.slug, name: r.name, signed: !!r.signed });
  }
  return out;
}
/** Hinweise, die dem Schalter nicht folgen: known = unser alter Wortlaut (passt die App auf Knopfdruck an), sonst eigene Worte. */
export async function otherTexts(env: Env) {
  return (await rows(env)).map(r => ({ r, d: JSON.parse(r.data) as Reg })).filter(({ r, d }) => shown(r, d) && !FOLLOWS.test(d.privacyText!))
    .map(({ r, d }) => ({ slug: r.slug, name: r.name, known: backupTermText(d.privacyText!) !== d.privacyText })).slice(0, 30);
}
