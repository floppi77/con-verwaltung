// Protokoll auf Englisch: Aktion, Bereich, Einzelheiten und Orga-Link übersetzt; Namen und Texte in „…“ bleiben. Gespeichert bleibt Deutsch.
import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
// @ts-expect-error Quelltext als Zeichenkette (Vite)
import quelle from '../src/module/protokoll/protokoll.ts?raw';
import { auditText } from '../src/module/protokoll/englisch';
import { CON_LABELS } from '../src/orga';
import { REG_LABELS } from '../src/module/anmeldung/registration';
import { C, anmelden, con } from './hilfen-anmeldung';

const hole = async (q: string, token: string, lang: string) => {
  const r = await (exports as any).default.fetch('https://example.com/api/admin/protokoll?slug=qa-con' + q, { headers: { authorization: 'Bearer ' + token, cookie: 'cv_lang=' + lang } });
  return (await r.json()) as any;
};
const post = async (path: string, body: unknown, token: string) => (await (exports as any).default.fetch('https://example.com/api/' + path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify(body) })).json();

it('Sätze', () => {
  const e = (s: string) => auditText(s, 'en');
  expect(auditText('Zusage für 3 Anmeldung(en)', 'de')).toBe('Zusage für 3 Anmeldung(en)');
  expect(e('Zusage für 3 Anmeldung(en)'), 'ältere Einträge').toBe('Confirmation for 3 registrations');
  expect(e('Zusage für 1 Anmeldung')).toBe('Confirmation for 1 registration');
  expect(e('Warteliste für 2 Anmeldungen')).toBe('Waiting list for 2 registrations');
  expect(e('Aufbewahrungsfrist abgelaufen, automatisch gelöscht: 1 Rechnung, 2 Zahlungsunterlagen')).toBe('Retention period expired, deleted automatically: 1 invoice, 2 payment records');
  expect(e('1 Con automatisch archiviert (eine Woche nach dem Ende)')).toBe('1 con archived automatically (one week after the end)');
  expect(e('Anmeldung Q-0001 (Anna Müller) geändert')).toBe('Registration Q-0001 (Anna Müller) changed');
  expect(e('Mail an Anmeldung 0007 (Ben Klein)')).toBe('Email to registration 0007 (Ben Klein)');
  expect(e('Anna Müller: Zimmer zugewiesen')).toBe('Anna Müller: room assigned');
  expect(e('Betreff: „Bitte bis Freitag: Geld überweisen“')).toBe('Subject: “Bitte bis Freitag: Geld überweisen”');
  expect(e('Bezahlt: ja (25,00 €)')).toBe('Paid: yes (25,00 €)');
  expect(e('Status: Warteliste')).toBe('Status: Waiting list');
  expect(e('Feld „Schwierigkeit“: aus → an')).toBe('Field “Difficulty”: off → on');
  expect(e('Orga-Link „Helfer Küche“')).toBe('Organiser link “Helfer Küche”');
  expect(e('Con „Log 27“: veröffentlicht')).toBe('Con “Log 27”: published');
  expect(e('Con „Log 27“ gelöscht')).toBe('Con “Log 27” deleted');
  expect(e('Anmeldedaten automatisch löschen: 30 Tage nach der Con')).toBe('Delete automatically – Registration data: 30 days after the con');
  expect(e('Erinnerung vor „für alle offen“: 5 verschickt, 1 fehlgeschlagen')).toBe('Reminder before “für alle offen”: 5 sent, 1 failed');
  expect(e('Rechnung RE-2026-0001 storniert (RE-2026-0002)')).toBe('Invoice RE-2026-0001 cancelled (RE-2026-0002)');
});

it('jede feste Aktion, jeder Bereich und jede Bezeichnung hat eine Übersetzung', () => {
  const regeln = quelle.slice(quelle.indexOf('const CON_RULES'), quelle.indexOf('/* ---------- Schreiben'));
  const fest = [...regeln.matchAll(/(?:action|area): '([^']+)'/g)].map(m => m[1]);
  expect(fest.length).toBeGreaterThan(60);
  const gleich = new Set(['Admin', 'Admins', 'Con', 'Cons']);
  expect(fest.filter(s => !gleich.has(s) && auditText(s, 'en') === s)).toEqual([]);
  const namen = [...Object.values(REG_LABELS), ...Object.values(CON_LABELS)].map(s => s.replace('|€', ''));
  expect(namen.filter(s => /[äöüß]|ung|Tag|Preis/.test(s) && auditText(s + ': aus → an', 'en').startsWith(s))).toEqual([]);
});

it('über die Schnittstelle, Filter weiter nach dem gespeicherten Wert', async () => {
  const T = await con({ admission: 'orga' });
  await anmelden('anna@example.org');
  const key = ((await post(C + 'orga/keys', { label: 'Helfer Küche' }, T)) as any).key, orga = ((await post(C + 'orga/login', { key }, '')) as any).token;
  await post(C + 'orga/messages', { title: 'Grillen fällt aus', text: 'Leider.', body: 'Leider.' }, orga);
  const en = await hole('', T, 'en'), de = await hole('', T, 'de');
  const x = en.entries.find((e: any) => e.action === 'Announcement published');
  expect(x).toMatchObject({ actor: 'Organiser link “Helfer Küche”', area: 'Board', detail: '“Grillen fällt aus”' });
  expect(de.entries.find((e: any) => e.id === x.id)).toMatchObject({ actor: 'Orga-Link „Helfer Küche“', action: 'Mitteilung veröffentlicht', area: 'Pinnwand' });
  expect(en.areas).toEqual(de.areas); expect(en.names.Pinnwand).toBe('Board');
  expect((await hole('&area=Pinnwand', T, 'en')).entries.length).toBe(1);
  expect(JSON.stringify(en.entries.map((e: any) => [e.action, e.area, e.detail]))).not.toMatch(/Anmeldung|gespeichert|Übernachtung|geändert/);
});
