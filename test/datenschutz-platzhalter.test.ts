import { env as rawEnv } from 'cloudflare:workers';
import type { Env } from '../src/env';
import { beforeEach, expect, it } from 'vitest';
import type { ConRow } from '../src/con';
import { defaultRegSettings, type RegSettings } from '../src/module/anmeldung/registration';
import { conVals, emptyUsed, fillText } from '../src/textvars';
// @ts-expect-error – gebaute Browser-Datei ohne Typen
import { DATENSCHUTZ_VORLAGE, DATENSCHUTZ_VORLAGE_EN } from '../public/datenschutz-vorlage.js';

/* Datenschutz-Platzhalter aus den Einstellungen: alles an bzw. alles aus – der Text bleibt in beiden Fällen sauber. */
const env = { ...(rawEnv as unknown as Env), DB_JURISDICTION: 'eu' } as Env;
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
  expect(out).toContain('• bei Übernachtung: Geschlecht (weiblich, männlich, divers) und, freiwillig, ob du rauchst');
  expect(out).toContain('• den Tarif, den du wählst (Vereinsmitglied, Kind), nur für den Preis');
  expect(out).toContain('(z. B. Mittag am letzten Tag), ob du mitkochst und was bzw. was du mitbestellst und – freiwillig – Allergien');
  expect(out).toContain('• ein Nickname (dein Name auf der Pinnwand');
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
  expect(en).toContain('• for overnight stays: gender (female, male, diverse) and, optionally, whether you smoke');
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
  expect(v['Angaben Zimmer']).toBe('bei Übernachtung: Geschlecht (weiblich, männlich), nur für die Zimmerverteilung');
  expect(v['Mail-Anbieter']).toBe('');
  expect(emptyUsed(DATENSCHUTZ_VORLAGE, v).map(x => x.key)).toEqual(['Mail-Anbieter']); // ohne Mailversand: selbst eintragen
  await set('mail', JSON.stringify({ kind: 'mailgun', perDay: 100, enc: 'x', region: 'us', domain: 'mg.example.org' }));
  v = await conVals(env, OFF, S_OFF, 'https://example.com');
  expect(v['Mail-Anbieter']).toBe('Mailgun Technologies Inc. (USA; Data Privacy Framework)');
});

it('Standort der Datenbank: „fest in der EU“ nur, wenn beim Veröffentlichen nachgesehen; sonst die momentane Region ohne Zusage, unbekannt = Hinweis', async () => {
  const at = async (j: string | undefined, region?: string, L: 'de' | 'en' = 'de') => { // DB meldet die gewünschte Region
    const db = new Proxy(env.DB, { get: (t, k) => k !== 'prepare' ? Reflect.get(t, k) : (q: string) => { const st = t.prepare(q); return !q.includes("'archive_delete_months', 'audit_days'") ? st : { all: async () => { const r = await st.all(); return { ...r, meta: { ...r.meta, served_by_region: region } }; } }; } });
    return (await conVals({ ...env, DB: db, DB_JURISDICTION: j } as unknown as Env, OFF, S_OFF, 'https://example.com', L))['Standort Datenbank'];
  };
  expect(await at('eu', 'EEUR')).toBe('fest in der EU gespeichert'); expect(await at('eu')).toBe('fest in der EU gespeichert');
  expect(await at('none', 'WEUR')).toBe('zurzeit in dieser Region gespeichert: Westeuropa. Der Ort ist nicht fest zugesichert');
  expect(await at('none', 'ENAM', 'en')).toBe('currently stored in this region: Eastern North America. The location is not guaranteed');
  for (const j of [undefined, '', 'EU', 'fedramp', 'eu ']) expect(await at(j, 'WEUR'), String(j)).toBe('zurzeit in dieser Region gespeichert: Westeuropa'); // nie eine Zusage raten
  expect(await at(undefined)).toBe(''); expect(await at('none', 'XYZ')).toBe('');
  const v = await conVals({ ...env, DB_JURISDICTION: undefined } as Env, OFF, S_OFF, 'https://example.com'); if (!v['Standort Datenbank']) expect(emptyUsed(DATENSCHUTZ_VORLAGE, v).map(x => x.key)).toContain('Standort Datenbank');
  const txt = fillText(DATENSCHUTZ_VORLAGE, { ...await conVals(env, OFF, S_OFF, 'https://example.com') }); expect(txt).toContain('Die Datenbank ist fest in der EU gespeichert. Anfragen laufen'); expect(txt).not.toContain('Cloudflare-Dashboard ›');
});

it('Proton Mail: Firma und Sitz stehen im Text, nur beim echten Proton-Server', async () => {
  await set('mail', JSON.stringify({ kind: 'smtp', preset: 'proton', host: 'smtp.protonmail.ch', port: 587, perDay: 100, enc: 'x' }));
  expect((await conVals(env, OFF, S_OFF, 'https://example.com'))['Mail-Anbieter']).toBe('Proton AG (Schweiz; Angemessenheitsbeschluss der EU-Kommission)');
  await set('mail', JSON.stringify({ kind: 'smtp', preset: 'proton', host: 'mail.example.org', port: 587, perDay: 100, enc: 'x' }));
  expect((await conVals(env, OFF, S_OFF, 'https://example.com'))['Mail-Anbieter']).toBe('');
});

it('Standort der Datenbank in älteren Texten: Klammer und von Hand ausgefüllt werden zum Platzhalter, anderes bleibt', async () => {
  // @ts-expect-error – Browser-Dateien ohne Typen
  const { UMSTELLUNG } = await import('../public/datenschutz-umstellung.js');
  const um = (t: string) => (UMSTELLUNG as [string, RegExp, string][]).filter(([k]) => k === 'Standort Datenbank').reduce((v, [, re, x]) => v.replace(re, x), t);
  const net = '. Anfragen laufen über das weltweite Netz von Cloudflare.', netEn = ". Requests pass through Cloudflare's worldwide network.";
  for (const old of ['[in der EU gespeichert – bitte für eure Instanz prüfen: Cloudflare-Dashboard › D1 › Datenbank › Standort/Rechtsraum]', 'in der EU gespeichert']) expect(um('Die Datenbank ist ' + old + net)).toBe('Die Datenbank ist {Standort Datenbank}' + net);
  for (const old of ['[stored in the EU – please check for your instance: Cloudflare dashboard › D1 › database › location/jurisdiction]', '[stored in … – please check for your instance: Cloudflare dashboard › D1 › database › location/jurisdiction]', 'stored in the EU']) expect(um('The database is ' + old + netEn)).toBe('The database is {Standort Datenbank}' + netEn);
  for (const keep of ['Die Datenbank ist auf unserem Server gespeichert' + net, 'Die Datenbank ist in der EU gespeichert.', 'Die Datenbank ist {Standort Datenbank}' + net]) expect(um(keep)).toBe(keep);
});

it('Veröffentlichen: Rechtsraum aus der Ausgabe von Cloudflares Werkzeug lesen, im Zweifel unbekannt', async () => {
  // @ts-expect-error – Werkzeug ohne Typen
  const { jurisdictionOf, configArgs } = await import('../tools/veroeffentlichen.mjs');
  expect(jurisdictionOf('Hinweis\n{ "name": "con-verwaltung", "jurisdiction": "eu", "read_replication": { "mode": "disabled" } }\n')).toBe('eu');
  expect(jurisdictionOf('{ "name": "con-verwaltung" }')).toBe('none'); expect(jurisdictionOf('{ "name": "x", "jurisdiction": null }')).toBe('none');
  for (const bad of ['', 'Fehler', '{', '{}', '{ "error": "nicht angemeldet" }', '{ "name": "x", "jurisdiction": "eu --var A:b" }', '{ "name": "x", "jurisdiction": 5 }', 'null']) expect(jurisdictionOf(bad), bad).toBe('');
  expect(configArgs(['-c', 'eigen.jsonc', '--dry-run'])).toEqual(['-c', 'eigen.jsonc']); expect(configArgs(['--dry-run', '--config=x.jsonc'])).toEqual(['--config=x.jsonc']); expect(configArgs(['-c'])).toEqual([]);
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
  for (const x of ['• Papierkorb:', '• Sicherungen:', '• Stürzt die Seite ab', '(8 Jahre nach § 147 AO)', 'Anmelde-Links', 'Dass du sie angefordert hast']) expect(neu.split(x).length - 1, x).toBe(1);
});

it('Abgleich mit dem Kontoauszug: der Satz wird zum Entfernen vorgeschlagen, der Rest der Zeile bleibt', async () => {
  // @ts-expect-error – Browser-Dateien ohne Typen
  const { UMSTELLUNG } = await import('../public/datenschutz-umstellung.js');
  const rules = (UMSTELLUNG as [string, RegExp, string][]).filter(([k]) => k === '-'), um = (t: string) => rules.reduce((v, [, re, r]) => v.replace(re, r), t);
  const de = ' Zahlungseingänge gleicht die Orga auf ihrem eigenen Gerät mit dem Kontoauszug ab; der Auszug selbst wird nicht in der App gespeichert, nur Betrag, Tag und ein Prüfwert der Zeile.';
  const en = ' The organisers match incoming payments with their bank statement on their own device; the statement itself is not stored in the app, only the amount, the day and a check value of the line.';
  for (const s of [de, en]) expect(um('• Zeile (8 Jahre).' + s + '\n• weiter')).toBe('• Zeile (8 Jahre).\n• weiter');
  for (const t of [DATENSCHUTZ_VORLAGE, DATENSCHUTZ_VORLAGE_EN]) expect(rules.filter(([, re]) => re.test(t))).toEqual([]);
});
