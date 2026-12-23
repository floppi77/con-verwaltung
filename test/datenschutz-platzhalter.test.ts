import { env as rawEnv } from 'cloudflare:workers';
import type { Env } from '../src/env';
import { beforeEach, expect, it } from 'vitest';
import type { ConRow } from '../src/con';
import { defaultRegSettings, type RegSettings } from '../src/module/anmeldung/registration';
import { conVals, emptyUsed, fillText } from '../src/textvars';
// @ts-expect-error – gebaute Browser-Datei ohne Typen
import { DATENSCHUTZ_VORLAGE, DATENSCHUTZ_VORLAGE_EN } from '../public/datenschutz-vorlage.js';

/* Datenschutz-Platzhalter aus den Einstellungen: alles an bzw. alles aus – der Text bleibt in beiden Fällen sauber. */
const env = rawEnv as unknown as Env;
const con = (settings: Record<string, unknown>) => ({ id: 'x', slug: 'x', name: 'Con', subtitle: '', first_day: '2027-11-25', last_day: '2027-11-28',
  start_time: '15:00', end_time: '14:00', time_zone: 'Europe/Berlin', status: 'active', settings: JSON.stringify({ autoPurge: { sensitive: 3, messages: 14, regs: 90, board: 90 }, place: 'Burg Musterstein', ...settings }), rev: 1 }) as ConRow;
const reg = (o: Partial<RegSettings>) => ({ ...defaultRegSettings(con({})), ...o }) as RegSettings;
const set = (k: string, v: string) => env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, v).run();
beforeEach(async () => { await env.DB.prepare("DELETE FROM settings WHERE key IN ('mail', 'archive_delete_months', 'audit_days')").run(); });

const ON = con({ selfCater: true, nameMode: 'nick' });
const S_ON = reg({ overnight: true, askGender: true, askSmoker: true, genderDiverse: true, access: 'phase', remindDays: [7, 2],
  tariffs: [{ id: 't1', label: 'Vereinsmitglied', kind: 'percent', amount: 10, per: 'unit', hint: '' }, { id: 't2', label: 'Kind', kind: 'fixed', amount: 5, per: 'unit', hint: '' }],
  privacyStand: '2026-12' });
const OFF = con({ modules: { selbstversorger: false } });
const S_OFF = reg({ overnight: false, tariffs: [], access: 'all', privacyStand: '' });

const clean = (t: string) => {
  expect(t).not.toMatch(/\{[^{}\n]{1,40}\}/);       // kein Platzhalter übrig
  expect(t.match(/.{0,40}( {2}| ,| \.|\( ?\)).{0,40}/)?.[0] ?? '').toBe(''); // keine doppelten Leerzeichen, kein „ ,“
  expect(t).not.toMatch(/^• *$/m);                  // keine leeren Aufzählungspunkte
  expect(t).not.toMatch(/\n{3,}/);
};

it('alles an: Angaben aus den Einstellungen stehen im Text', async () => {
  await set('mail', JSON.stringify({ kind: 'brevo', perDay: 300, enc: 'x', from: 'a@example.org' }));
  await set('archive_delete_months', '3'); await set('audit_days', '180');
  const v = await conVals(env, ON, S_ON, 'https://example.com');
  const out = fillText(DATENSCHUTZ_VORLAGE, v);
  clean(out);
  expect(out).toContain('• bei Übernachtung: Geschlecht (weiblich, männlich, divers) und – freiwillig – ob du rauchst');
  expect(out).toContain('• den Tarif, den du wählst (Vereinsmitglied, Kind) – nur für den Preis');
  expect(out).toContain('(z. B. Mittag am letzten Tag), ob du mitkochst und was bzw. was du mitbestellst und – freiwillig – Allergien');
  expect(out).toContain('• ein Nickname – er ist dein Name auf der Pinnwand');
  expect(out).toContain('Einladungen zu künftigen Cons (je Con höchstens 2 Erinnerungen, solange');
  expect(out).toContain('Mails verschicken wir über Brevo (Sendinblue SAS, Frankreich). Er erhält');
  expect(out).toContain('Zimmerwunsch und der gewählte Tarif – löschen wir');
  expect(out).toContain('Die ganze Con wird 3 Monate nach dem Archivieren automatisch gelöscht; nur Zahlungsunterlagen bleiben erhalten.');
  expect(out).toContain('Die Einträge werden nach 6 Monaten automatisch gelöscht.');
  expect(out).toContain('Bestellwünsche mit Namen sieht nur die Orga.');
  expect(out.trimEnd().endsWith('Stand: Dezember 2026')).toBe(true);
  const en = fillText(DATENSCHUTZ_VORLAGE_EN, await conVals(env, ON, S_ON, 'https://example.com', 'en'));
  clean(en);
  expect(en).toContain('we send emails via Brevo (Sendinblue SAS, France). It receives');
  expect(en).toContain('• for overnight stays: gender (female, male, diverse) and – optionally – whether you smoke');
  expect(en).toContain('room wish and the chosen rate – is deleted');
  expect(en.trimEnd().endsWith('Last updated: December 2026')).toBe(true);
  expect(en).not.toMatch(/[äöüß]/); // nichts Deutsches durchgerutscht (Tarifnamen hier ohne Umlaute)
});

it('alles aus: Stellen fallen weg, der Text bleibt sauber', async () => {
  await set('mail', JSON.stringify({ kind: 'appsscript', perDay: 90, url: 'https://script.google.com/x', secret: 's' }));
  const v = await conVals(env, OFF, S_OFF, 'https://example.com');
  const out = fillText(DATENSCHUTZ_VORLAGE, v);
  clean(out);
  expect(out).not.toMatch(/Geschlecht \(|Tarif, den du|mitkochst|höchstens .* Erinnerung|Archivieren|Stand:/);
  expect(out).toContain('(z. B. Mittag am letzten Tag) und – freiwillig – Allergien');
  expect(out).toContain('• dein Vor- und Nachname (damit dich die Pinnwand wiedererkennt)');
  expect(out).toContain('Einladungen zu künftigen Cons, Push-Benachrichtigungen');
  expect(out).toContain('Zimmerwunsch – löschen wir');
  expect(out).toContain('über das Google-Konto der Orga (Google Ireland Ltd. bzw. Google LLC, USA; Data Privacy Framework). Er erhält');
  expect(out).toContain('Die Einträge werden nach 12 Monaten automatisch gelöscht.');
  // leer und optional: keine Warnung „bleibt leer“
  expect(emptyUsed(DATENSCHUTZ_VORLAGE, v).map(x => x.key)).not.toContain('Angaben Tarif');
  clean(fillText(DATENSCHUTZ_VORLAGE_EN, await conVals(env, OFF, S_OFF, 'https://example.com', 'en')));
});

it('nur Geschlecht ohne Rauchen, Mailgun in den USA, ohne Mailversand eine Warnung', async () => {
  let v = await conVals(env, OFF, reg({ overnight: true, askGender: true, askSmoker: false, genderDiverse: false }), 'https://example.com');
  expect(v['Angaben Zimmer']).toBe('bei Übernachtung: Geschlecht (weiblich, männlich) – nur für die Zimmerverteilung');
  expect(v['Mail-Anbieter']).toBe('');
  expect(emptyUsed(DATENSCHUTZ_VORLAGE, v).map(x => x.key)).toEqual(['Mail-Anbieter']); // ohne Mailversand: selbst eintragen
  await set('mail', JSON.stringify({ kind: 'mailgun', perDay: 100, enc: 'x', region: 'us', domain: 'mg.example.org' }));
  v = await conVals(env, OFF, S_OFF, 'https://example.com');
  expect(v['Mail-Anbieter']).toBe('Mailgun Technologies Inc. (USA; Data Privacy Framework)');
});

it('Zeilen ohne Platzhalter bleiben, auch leere', () => {
  expect(fillText('a\n\nb {Stand}\n• {Angaben Tarif}\n\n\nc', {})).toBe('a\n\nb \n\nc');
  expect(fillText('• x\n\n• y', {})).toBe('• x\n\n• y');
});

it('ältere Texte (Vorlage 0.64) lassen sich vollständig umstellen', async () => {
  // @ts-expect-error – Browser-Dateien ohne Typen
  const { UMSTELLUNG } = await import('../public/datenschutz-umstellung.js');
  // @ts-expect-error – alter Stand der Vorlage
  const alt = await import('./datenschutz-vorlage-0.64.js');
  const um = (t: string) => (UMSTELLUNG as [string, RegExp, string][]).reduce((v, [, re, r]) => v.replace(re, r), t);
  expect(um(alt.DATENSCHUTZ_VORLAGE)).toBe(DATENSCHUTZ_VORLAGE);
  expect(um(alt.DATENSCHUTZ_VORLAGE_EN)).toBe(DATENSCHUTZ_VORLAGE_EN);
});

it('Text ergänzen: neue Angaben kommen genau einmal hinzu, von Hand Ausgefülltes bleibt', async () => {
  // @ts-expect-error – Browser-Dateien ohne Typen
  const { UMSTELLUNG } = await import('../public/datenschutz-umstellung.js');
  const rules = UMSTELLUNG as [string, RegExp, string][], um = (t: string) => rules.reduce((v, [, re, r]) => v.replace(re, r), t);
  for (const t of [DATENSCHUTZ_VORLAGE, DATENSCHUTZ_VORLAGE_EN]) { expect(um(t)).toBe(t); expect(rules.filter(([k, re]) => !k && re.test(t))).toEqual([]); } // aktuelle Vorlage: nichts zu tun
  // @ts-expect-error – alter Stand der Vorlage
  const alt = (await import('./datenschutz-vorlage-0.64.js')).DATENSCHUTZ_VORLAGE.replace('[z. B. bis zu 10 Jahre nach § 147 AO – nur falls für euch zutreffend]', '(8 Jahre nach § 147 AO)') as string;
  const neu = um(alt); expect(um(neu)).toBe(neu);
  for (const x of ['• Papierkorb:', '• Sicherungen:', '• Stürzt die Seite ab', 'Zahlungseingänge gleicht die Orga', '(8 Jahre nach § 147 AO)', 'Anmelde-Links', 'Dass du sie angefordert hast']) expect(neu.split(x).length - 1, x).toBe(1);
});
