// Schutz beim Geld: angezeigter Preis, doppelte und veraltete Buchungen, Anzahlungsrechnung nach einer Berichtigung, doppelte Belege.
import { expect, it } from 'vitest';
import { C, DB, call, day, gast } from './hilfen-anmeldung';
import { Y, alt, satz, start } from './hilfen-steuer';

let einmal: ReturnType<typeof start>; const boot = () => einmal ??= start();
const preis = async (T: object, dayGuest: number, more = {}) => expect((await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'Q', privacyText: 'D', dayGuests: true, overnight: false, meals: { offered: false }, admission: 'orga', prices: { dayGuest }, ...more }, T)).status).toBe(200);
const reg = async (T: object, id: string) => ((await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[]).find(x => x.id === id);
const ok = async (p: Promise<{ status: number; data: any }>, status = 200) => { const r = await p; expect(r.status, JSON.stringify(r.data)).toBe(status); return r.data; };

it('Anmelden: Nur der angezeigte Preis wird gespeichert', async () => {
  const { T } = await boot(), an = (mail: string, more: object) => call(C + 'anmeldung', { email: mail, inviteOk: false, persons: [gast('Lea')], ...more }), n = async () => (await DB().prepare('SELECT COUNT(*) AS n FROM registrations').first()).n;
  await preis(T, 0); const vorher = await n(); await preis(T, 15000);
  const r = await an('p1@example.org', { priceSeen: 0 }); expect([r.status, r.data.priceChanged, r.data.amount]).toEqual([409, true, 15000]); expect(await n()).toBe(vorher);
  expect((await an('p1@example.org', { priceSeen: 14999 })).status).toBe(409); expect((await an('p1@example.org', { priceSeen: 'x' })).status).toBe(409); expect(await n()).toBe(vorher);
  await ok(an('p1@example.org', { priceSeen: 15000 }), 201); await ok(an('p2@example.org', {}), 201); // Skript ohne Angabe; eine Seite im Browser: geld-stand.test.ts
  // Billiger geworden: auch das erst zeigen. Ohne „Preise & Zahlung“ kostet es nichts, egal was in der Preisliste steht.
  await preis(T, 11900); expect((await an('p3@example.org', { priceSeen: 15000 })).data.amount).toBe(11900);
  await ok(call(C + 'orga/module', { modules: { rechnung: true, zahlung: false } }, T)); await ok(an('p4@example.org', { priceSeen: 0 }), 201); await ok(call(C + 'orga/module', { modules: { rechnung: true, zahlung: true } }, T));
}, 60_000);

it('Ändern: gleiche Buchung behält den Betrag, neue Buchung braucht den neuen Preis, ein festgelegter Betrag bleibt', async () => {
  const { T } = await boot(); await preis(T, 11900);
  const { token } = await ok(call(C + 'anmeldung', { email: 'ae@example.org', inviteOk: false, persons: [gast('Ada')], priceSeen: 11900 }), 201), o = { reg: token };
  const mine = async () => ok(call(C + 'anmeldung/meine', undefined, o)), save = async (days: string[], priceSeen: number) => { const m = await mine(); return call(C + 'anmeldung/meine', { email: 'ae@example.org', inviteOk: false, persons: [{ ...m.persons[0], days }], priceSeen }, o); };
  await preis(T, 20000);
  await ok(save([day(30)], 11900)); expect((await mine()).amount).toBe(11900);
  const r = await save([day(30), day(31)], 23800); expect([r.status, r.data.amount]).toEqual([409, 40000]); expect((await mine()).persons[0].days).toEqual([day(30)]);
  await ok(save([day(30), day(31)], 40000)); expect((await mine()).amount).toBe(40000);
  const id = (await DB().prepare("SELECT id FROM registrations WHERE email = 'ae@example.org'").first()).id; await ok(call(C + 'orga/anmeldung/reg/' + id, { amountOverride: 5000 }, T));
  expect((await save([day(30)], 20000)).data.amount).toBe(5000); await ok(save([day(30)], 5000)); expect((await mine()).amount).toBe(5000);
}, 60_000);

it('Orga ändert eine Buchung: Es gilt der Betrag aus der Vorschau', async () => {
  const { T, neu } = await boot(); await preis(T, 11900); const id = await neu('bu@example.org');
  const x = await reg(T, id), b = { updatedMs: x.updatedMs, email: x.email, persons: x.persons.map((p: any) => ({ id: p.id, firstName: p.firstName, lastName: p.lastName, stay: 'day', days: [day(30), day(31)] })) }, at = C + 'orga/anmeldung/reg/' + id + '/buchung';
  const v = await ok(call(at + '/vorschau', b, T)); expect(v.after).toBe(23800); await preis(T, 20000);
  const r = await call(at, { ...b, priceSeen: v.after }, T); expect([r.status, r.data.priceChanged, r.data.amount]).toEqual([409, true, 40000]); expect((await reg(T, id)).amount).toBe(11900);
  const w = await ok(call(at + '/vorschau', b, T)); expect(w.after).toBe(40000); await ok(call(at, { ...b, priceSeen: w.after }, T)); expect((await reg(T, id)).amount).toBe(40000);
}, 60_000);

it('Zahlungen: Doppelklick und veraltetes Fenster buchen nichts', async () => {
  const { T, neu, tun } = await boot(); await preis(T, 11900); const id = await neu('zz@example.org'), paid = async () => { const r = await reg(T, id); return [r.paidAmount, r.over, r.open]; };
  const s0 = (await reg(T, id)).moneySeen; await ok(tun(id, { paid: true, paidAmount: 21900, paidOn: day(-3), moneySeen: s0 })); expect(await paid()).toEqual([21900, 10000, 0]);
  // Zweimal dieselbe Rückzahlung
  const s1 = (await reg(T, id)).moneySeen, zurueck = { overRefund: 5000, refundedOn: day(0), moneySeen: s1 };
  await ok(tun(id, zurueck)); const r = await tun(id, zurueck); expect([r.status, r.data.stale]).toEqual([409, true]); expect(await paid()).toEqual([16900, 5000, 0]);
  expect((await DB().prepare('SELECT COUNT(*) AS n, SUM(refund_amount) AS s FROM payment_records WHERE registration_id = ?').bind(id).first())).toEqual({ n: 1, s: 5000 });
  // Zwei Rückzahlungen, die wirklich zwei sind, gehen weiter
  await ok(tun(id, { overRefund: 5000, refundedOn: day(0), moneySeen: (await reg(T, id)).moneySeen })); expect(await paid()).toEqual([11900, 0, 0]);
  // Altes Fenster: kennt nur den Stand von vorhin
  for (const b of [{ paid: true, paidAmount: 12000 }, { paid: false }, { paid: true, settle: true }]) expect((await tun(id, { ...b, moneySeen: s1 })).status).toBe(409);
  expect(await paid()).toEqual([11900, 0, 0]);
  // Eine Bemerkung dazwischen ändert nichts: kein falscher Alarm. Ein neuer Betrag schon; wer ihn selbst einträgt, bekommt den neuen Stand gleich zurück
  const s1b = (await reg(T, id)).moneySeen; await ok(tun(id, { orgaNote: 'x' })); const s2 = (await ok(tun(id, { amountOverride: 15000, moneySeen: s1b }))).moneySeen; expect(s2).toBe((await reg(T, id)).moneySeen);
  expect((await tun(id, { paid: true, settle: true, openSeen: 3100, moneySeen: s1b })).status).toBe(409); expect((await reg(T, id)).open).toBe(3100);
  // „Nachzahlung erhalten“ gilt für den angezeigten Rest
  expect((await tun(id, { paid: true, settle: true, openSeen: 2000, moneySeen: s2 })).status).toBe(409); await ok(tun(id, { paid: true, settle: true, openSeen: 3100, moneySeen: s2 })); expect(await paid()).toEqual([15000, 0, 0]);
  // Rückzahlung nach dem Stornieren: ebenso
  await ok(tun(id, { status: 'cancelled', notify: false })); const s3 = (await reg(T, id)).moneySeen; await ok(tun(id, { refunded: true, refundAmount: 1000, moneySeen: s3 })); expect((await tun(id, { refunded: true, refundAmount: 2000, moneySeen: s3 })).status).toBe(409);
}, 60_000);

it('Anzahlungsrechnung: Nach einer berichtigten Zahlung keine Schlussrechnung, bis sie storniert ist', async () => {
  const { T, neu, tun, euer } = await boot(); await preis(T, 11900); expect((await euer(Y)).income).toBeTruthy();
  const re = (id: string, more = {}) => call(C + 'orga/rechnungen/erstellen', { registrationId: id, recipient: { name: 'Anna', address: 'Weg 2' }, ...more }, T);
  const fall = async (mail: string) => { const id = await neu(mail); await ok(tun(id, { paid: true, paidAmount: 5000, paidOn: alt + '-11-29' })); return { id, anz: await ok(re(id, { advance: true }), 201) }; };
  // Unverändert, Rest kommt dazu (auch mit früherem Tag eingetragen): Schlussrechnung geht, kein Hinweis
  const a = await fall('an1@example.org'); expect((await ok(tun(a.id, { paid: true, paidAmount: 11900, paidOn: alt + '-11-20' }))).warnings).toEqual([]); await ok(re(a.id), 201);
  // Tag berichtigt: Hinweis sofort, Schlussrechnung erst nach dem Storno der Anzahlungsrechnung
  const b = await fall('an2@example.org'), w = (await ok(tun(b.id, { paid: true, paidAmount: 5000, paidOn: alt + '-12-02' }))).warnings; expect(w).toEqual([expect.stringContaining(b.anz.number)]);
  await ok(tun(b.id, { paid: true, paidAmount: 11900, paidOn: day(0) })); const nein = await re(b.id); expect(nein.status).toBe(409); expect(nein.data.error).toContain(b.anz.number);
  await ok(call(C + 'orga/rechnungen/' + b.anz.id + '/stornieren', {}, T), 201); await ok(re(b.id), 201);
  // Betrag gekürzt und später aufgefüllt: Die Summe passt wieder, die Tage nicht
  const c = await fall('an3@example.org'); expect((await ok(tun(c.id, { paid: true, paidAmount: 3000 }))).warnings).toHaveLength(1); await ok(tun(c.id, { paid: true, paidAmount: 11900, paidOn: day(0) })); expect((await re(c.id)).status).toBe(409);
  // Beleg von vor 0.98.10 nennt bei Raten nur einen Tag: kein Alarm, sonst müsste jede alte Anzahlung storniert werden
  const d = await neu('an4@example.org'); await ok(tun(d, { paid: true, paidAmount: 3000, paidOn: alt + '-11-01' })); await ok(tun(d, { paid: true, paidAmount: 5000, paidOn: alt + '-11-29' })); const anz = await ok(re(d, { advance: true }), 201);
  const row = await DB().prepare('SELECT data FROM invoices WHERE id = ?').bind(anz.id).first(), snap = JSON.parse(row.data); expect(snap.paid.parts).toHaveLength(2);
  await ok(tun(d, { paid: true, paidAmount: 11900, paidOn: day(0) })); const vor = satz(await euer(alt)), { parts, ...ohne } = snap.paid; expect(parts).toBeTruthy();
  const sperren = (await DB().prepare("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'invoices'").all()).results as { name: string; sql: string }[]; // nur im Test: alten Beleg nachbauen
  const setze = async (x: object) => { for (const t of sperren) await DB().prepare('DROP TRIGGER ' + t.name).run(); await DB().prepare('UPDATE invoices SET data = ? WHERE id = ?').bind(JSON.stringify(x), anz.id).run(); for (const t of sperren) await DB().prepare(t.sql).run(); };
  await setze({ ...snap, paid: ohne }); expect((await re(d)).status).toBe(409); await setze({ ...snap, app: '0.98.9', paid: ohne }); await ok(re(d), 201); expect(satz(await euer(alt))).toEqual(vor);
}, 60_000);

it('Belege: unsichtbare Zeichen machen aus demselben Bon keinen zweiten', async () => {
  const { T } = await boot(); await ok(call(C + 'orga/module', { modules: { rechnung: true, ausgaben: true } }, T));
  const aus = (payee: string, number: string) => call(C + 'orga/ausgaben', { category: 'other', date: day(-1), payee, number, amount: 1000, paidDate: day(-1) }, T);
  await ok(aus('Muster Markt', 'B-77'), 201);
  for (const z of ['\u200B', '\u200C', '\u200D', '\uFE0F', '\u3164', '\u034F', '\u{E0041}', '\u2800', '\u00AD']) { expect((await aus('Muster' + z + ' Markt', 'B-77')).status, z.codePointAt(0)!.toString(16)).toBe(409); expect((await aus('Muster Markt', 'B-' + z + '77')).status).toBe(409); }
  await ok(aus('Muster Markt', 'B-78'), 201); await ok(aus('Müster Markt', 'B-77'), 201); // sichtbar anders bleibt anders
}, 60_000);
