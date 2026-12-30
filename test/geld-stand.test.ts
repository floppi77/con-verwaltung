// Gebucht und berechnet wird nur, was die Orga gesehen hat: „Bezahlt“ nach einer geänderten Buchung, Einzelrechnung nach der Vorschau, Seiten von vor dem Update,
// Dateien für die Buchhaltung bei widersprüchlicher Steuer. Dazu das Aufheben einer falsch eingetragenen Rückzahlung.
import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { paymentParts } from '../src/geldfluss';
import { C, DB, call, day, gast } from './hilfen-anmeldung';
import { Y, alt, satz, start } from './hilfen-steuer';

let einmal: ReturnType<typeof start>; const boot = () => einmal ??= start();
const reg = async (T: object, id: string) => ((await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[]).find(x => x.id === id);
const ok = async (p: Promise<{ status: number; data: any }>, status = 200) => { const r = await p; expect(r.status, JSON.stringify(r.data)).toBe(status); return r.data; };
const seite = { origin: 'https://example.com' }; // nur ein Browser schickt das mit
/** Buchung auf zwei Tage verlängern: 119 → 238 €. */
const mehr = async (T: object, id: string, days = [day(30), day(31)]) => { const r = await reg(T, id); await ok(call(C + 'orga/anmeldung/reg/' + id + '/buchung', { updatedMs: r.updatedMs, email: r.email, persons: r.persons.map((p: any) => ({ id: p.id, firstName: p.firstName, lastName: p.lastName, stay: 'day', days })) }, T)); };

it('„Bezahlt“ bucht nur den Betrag, der im Fenster stand', async () => {
  const { T, neu, tun } = await boot(), id = await neu('b1@example.org'), s = (await reg(T, id)).moneySeen;
  await mehr(T, id); const r = await tun(id, { paid: true, moneySeen: s }); expect([r.status, r.data.stale]).toEqual([409, true]); expect((await reg(T, id)).paidMs).toBeNull();
  // Mit dem neuen Stand und dem Betrag, der wirklich da ist: Rest bleibt offen
  expect((await ok(tun(id, { paid: true, paidAmount: 11900, moneySeen: (await reg(T, id)).moneySeen }))).paidAmount).toBe(11900); expect(await reg(T, id)).toMatchObject({ paidAmount: 11900, open: 11900 });
  // Inzwischen storniert, auf die Warteliste gesetzt oder anderer Betrag
  for (const b of [{ status: 'cancelled', notify: false }, { status: 'waitlist' }, { amountOverride: 5000 }]) { const x = await neu('b' + JSON.stringify(b).length + '@example.org'), alt = (await reg(T, x)).moneySeen; await ok(tun(x, b)); expect((await tun(x, { paid: true, moneySeen: alt })).status).toBe(409); expect((await reg(T, x)).paidMs).toBeNull(); }
  // Zwei Admins setzen verschiedene Beträge: Der zweite sieht erst den neuen
  const y = await neu('b9@example.org'), alt2 = (await reg(T, y)).moneySeen; await ok(tun(y, { amountOverride: 5000, moneySeen: alt2 })); expect((await tun(y, { amountOverride: 6000, moneySeen: alt2 })).status).toBe(409); expect((await reg(T, y)).amount).toBe(5000);
  expect((await ok(tun(y, { paid: true, moneySeen: (await reg(T, y)).moneySeen }))).paidAmount).toBe(5000);
}, 60_000);

it('Kürzen nach einer Änderung im zweiten Fenster braucht die aktuellen Raten, auch bei gleicher Gesamtsumme', async () => {
  const { T, neu, tun } = await boot(), id = await neu('ratenwechsel@example.org');
  await ok(tun(id, { paid: true, paidAmount: 11900, paidOn: (alt - 2) + '-12-01' }));
  await ok(tun(id, { paid: true, paidAmount: 15900, paidOn: (alt - 1) + '-12-01' }));
  const offen = await reg(T, id), zweit = { token: (await ok(call('admin/login', { password: 'geheim-genug-123' }))).token };
  await ok(call(C + 'orga/anmeldung/reg/' + id, { paid: true, paidAmount: 11900 }, zweit));
  await ok(call(C + 'orga/anmeldung/reg/' + id, { paid: true, paidAmount: 15900, paidOn: alt + '-01-02' }, zweit));
  const neuGelesen = await reg(T, id);
  expect(neuGelesen.moneySeen).toBe(offen.moneySeen); expect(neuGelesen.paymentParts).not.toEqual(offen.paymentParts);
  const kuerzen = (r: typeof offen) => tun(id, { paid: true, paidAmount: 12900, moneySeen: r.moneySeen, partsSeen: r.paymentParts });
  expect(await kuerzen(offen)).toMatchObject({ status: 409, data: { stale: true } });
  expect((await reg(T, id)).paymentParts).toEqual(neuGelesen.paymentParts);
  await ok(kuerzen(neuGelesen));
  expect((await reg(T, id)).paymentParts).toEqual([offen.paymentParts[0], { ms: Date.parse(alt + '-01-02T11:00Z'), amount: 1000 }]);
}, 60_000);

it('Seiten von vor dem Update müssen neu laden', async () => {
  const { T, neu, tun } = await boot(), id = await neu('s1@example.org'), P = { ...T, headers: seite };
  for (const b of [{ paid: true }, { paid: true, paidAmount: 100 }]) { const r = await call(C + 'orga/anmeldung/reg/' + id, b, P); expect([r.status, r.data.reload]).toEqual([409, true]); }
  await ok(call(C + 'orga/anmeldung/reg/' + id, { orgaNote: 'geht' }, P)); expect((await reg(T, id)).paidMs).toBeNull();
  await ok(call(C + 'orga/anmeldung/reg/' + id, { paid: true, moneySeen: (await reg(T, id)).moneySeen }, P)); expect((await tun(id, { paid: false })).status).toBe(200);
  const an = (mail: string, more = {}) => call(C + 'anmeldung', { email: mail, inviteOk: false, persons: [gast('Lea')], ...more }, { headers: seite });
  expect((await an('s2@example.org')).data.reload).toBe(true); expect(await DB().prepare("SELECT 1 FROM registrations WHERE email = 's2@example.org'").first()).toBeNull(); await ok(an('s2@example.org', { priceSeen: 11900 }), 201);
}, 60_000);

it('Einzelrechnung: Es entsteht nur, was in der Vorschau oder Rückfrage stand', async () => {
  const { T, cfg, neu, tun } = await boot(), id = await neu('r1@example.org'), p = { registrationId: id, variant: 'de', recipient: { name: 'Lea Rosen', address: 'Weg 2\n12345 Ort' } };
  const n = async () => (await DB().prepare('SELECT COUNT(*) AS n FROM invoices').first()).n, mach = (b: object, o = {}) => call(C + 'orga/rechnungen/erstellen', { ...p, ...b }, { ...T, ...o });
  const vorschau = async (b = {}) => { const r = await (exports as any).default.fetch('https://example.com/api/' + C + 'orga/rechnungen/vorschau', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + T.token }, body: JSON.stringify({ ...p, ...b }) }); expect(r.headers.get('content-type')).toBe('application/pdf'); await r.arrayBuffer(); return r.headers.get('x-cv-check') as string; };
  const start = await n(), c1 = await vorschau(); expect(c1).toBeTruthy();
  await mehr(T, id); // die Buchung wird teurer, während das Formular offen ist
  for (const b of [{ ask: true, check: c1 }, { check: c1 }]) { const r = await mach(b); expect([r.status, r.data.changed]).toEqual([409, true]); } expect(await n()).toBe(start);
  // Ohne Vorschau: erst Betrag, Steuer und Empfänger zeigen
  const q = await ok(mach({ ask: true })); expect(q).toMatchObject({ ok: false, ask: [], sum: { gross: 23800, tax: 3800, to: 'Lea Rosen' } }); expect(await n()).toBe(start);
  // Zahlung, Rechnungsadresse, Steuersatz: jede Änderung danach verlangt einen neuen Blick
  await ok(tun(id, { paid: true, paidAmount: 23800 })); expect((await mach({ check: q.check })).status).toBe(409);
  const c2 = await vorschau(); await ok(tun(id, { billing: { name: 'Mira', address: 'Neue Gasse 1\n12345 Ort' } })); expect((await mach({ ask: true, check: c2 })).status).toBe(409);
  const c3 = await vorschau(); expect((await cfg({ taxMode: 'rate', taxRate: '7' })).status).toBe(409); await ok(cfg({ taxMode: 'rate', taxRate: '7', taxFor: 'new' })); expect((await mach({ check: c3 })).status).toBe(409); await ok(cfg({ taxMode: 'rate', taxRate: '19', taxFor: 'all' }));
  expect((await mach({}, { headers: seite })).data.reload).toBe(true); expect(await n()).toBe(start); // Seite von vor dem Update
  const c4 = await vorschau(); expect((await mach({ ask: true, check: c4, recipient: { ...p.recipient, name: 'Andere' } })).status).toBe(409); // andere Eingaben als in der Vorschau
  await ok(cfg({ taxMode: 'rate', taxRate: '19', dueDays: 90 }));
  expect(await mach({ check: c4 })).toMatchObject({ status: 409, data: { changed: true } }); // Vorschau mit 14 Tagen
  const taxPoint = day(-2), check = await vorschau({ taxPoint });
  for (const datum of [day(-1), '']) expect(await mach({ check, taxPoint: datum })).toMatchObject({ status: 409, data: { changed: true } });
  expect(await n()).toBe(start);
  const r = await ok(mach({ ask: true, check, taxPoint }), 201), snap = JSON.parse((await DB().prepare('SELECT data FROM invoices WHERE id = ?').bind(r.id).first()).data);
  expect(snap).toMatchObject({ gross: 23800, taxPoint }); expect(Date.parse(snap.dueDate) - Date.parse(snap.issueDate)).toBe(90 * 864e5); expect(await n()).toBe(start + 1);
  await ok(cfg({ taxMode: 'rate', taxRate: '19', dueDays: 14 }));
}, 60_000);

it('Nach dem Aufheben und Kürzen stimmen Raten, GuV und EÜR in beiden Jahren mit der fehlerfreien Buchung überein', async () => {
  const { T, neu, tun, euer } = await boot(), dez = (alt - 1) + '-12-29', maerz = alt + '-03-05';
  const teile = (rest: number) => [{ ms: Date.parse(dez + 'T11:00Z'), amount: 39500 }, { ms: Date.parse(maerz + 'T11:00Z'), amount: rest }];
  const jahr = async (y: number) => {
    const e = await euer(y), g = (await ok(call('admin/guv?von=' + y + '-01-01&bis=' + y + '-12-31&nach=zahlung', undefined, T))).cons[0];
    return [g?.paid || 0, g?.refunded || 0, e.incomeSum, e.vatIn];
  };
  for (const [i, fall] of ['Kontrolle', 'früh', 'älteste zuerst', 'neueste zuerst', 'erneute Zusage'].entries()) {
    const id = await neu('raten' + i + '@example.org'), buche = (b: object) => ok(tun(id, b));
    const vor = await jahr(alt - 1), nach = await jahr(alt);
    const pruefe = async (rest: number, steuer: number) => {
      expect((await reg(T, id)).paymentParts, fall).toEqual(teile(rest));
      expect((await jahr(alt - 1)).map((v, j) => v - vor[j]), fall).toEqual([39500, 0, 39500, 6307]);
      expect((await jahr(alt)).map((v, j) => v - nach[j]), fall).toEqual([rest, 0, rest, steuer]);
    };
    await buche({ paid: true, paidAmount: 39500, paidOn: dez });
    const frueh = fall === 'früh' || fall === 'erneute Zusage';
    if (fall === 'früh') await buche({ overRefund: 4000, refundedOn: alt + '-02-01' });
    if (fall === 'erneute Zusage') {
      await buche({ status: 'cancelled', notify: false });
      await buche({ refunded: true, refundAmount: 4000, refundedOn: alt + '-02-01' });
    }
    // Bei erneuter Zusage kommt die nächste Zahlung im selben Aufruf. Beide Einträge brauchen ihre eigenen Angaben.
    await buche({ ...(fall === 'erneute Zusage' ? { status: 'confirmed', notify: false } : {}), paid: true, paidAmount: frueh ? 39000 : 43000, paidOn: maerz });
    if (fall === 'älteste zuerst' || fall === 'neueste zuerst') {
      await buche({ overRefund: 4000, refundedOn: alt + '-05-07' });
      await new Promise(r => setTimeout(r, 5));
      await buche({ overRefund: 4000, refundedOn: alt + '-05-07' });
    }
    const rueck = (await reg(T, id)).returned;
    expect(rueck, fall).toHaveLength(fall === 'Kontrolle' ? 0 : frueh ? 1 : 2);
    const ereignisse = (await DB().prepare('SELECT details FROM payment_events WHERE registration_id = ? ORDER BY seq').bind(id).all()).results.map((x: any) => JSON.parse(x.details || '{}'));
    expect(ereignisse.filter((d: any) => d.back).map((d: any) => [d.at, d.back]), fall).toEqual(rueck.map((x: any) => [x.at, x.ms]));
    for (const x of fall === 'neueste zuerst' ? rueck.reverse() : rueck) await buche({ undoRefund: x.at });
    await pruefe(3500, 559);
    await buche({ paid: true, paidAmount: 40000 });
    await pruefe(500, 80);
  }
}, 120_000);

it('Altbestand ohne at: Die zeitlich nächste Kürzung gehört zur aufgehobenen Rückzahlung', () => {
  const a = Date.UTC(2024, 11, 29), b = Date.UTC(2025, 2, 5), jetzt = Date.UTC(2025, 5, 1);
  const eintrag = (paid: number, ms: number, details: object) => ({ registration_id: 'a', paid, paid_ms: a, recorded_ms: jetzt + ms, details: JSON.stringify(details) });
  // Zwei Rückzahlungen mit gleichem Betrag und Zahlungstag. Dazwischen liegt eine Rate aus einem anderen Jahr.
  const verlauf = [eintrag(39500, 0, { received: a }), eintrag(35500, 1500, { back: jetzt }), eintrag(39000, 2000, { received: b }),
    eintrag(43000, 3000, { received: a }), eintrag(39000, 5500, { back: jetzt })];
  const aufheben = (ms: number) => paymentParts(40000, a, [...verlauf,
    eintrag(43000, 7000, { received: a, undo: { amount: 4000, refunded: jetzt, recorded: jetzt + ms } }), eintrag(40000, 8000, {})]);
  expect(aufheben(1000)).toEqual([{ ms: a, amount: 39500 }, { ms: b, amount: 500 }]);
  expect(aufheben(5000)).toEqual([{ ms: a, amount: 35500 }, { ms: b, amount: 3500 }, { ms: a, amount: 1000 }]);
});

it('Nach dem Aufheben kann die Orga den Tag einer einzelnen Überweisung berichtigen', async () => {
  const { T, neu, tun } = await boot(), id = await neu('datum@example.org');
  await ok(tun(id, { paid: true, paidAmount: 15900, paidOn: alt + '-12-01' }));
  await ok(tun(id, { overRefund: 4000 })); await ok(tun(id, { undoRefund: (await reg(T, id)).returned[0].at }));
  await ok(tun(id, { paid: true, paidAmount: 15900, paidOn: alt + '-12-02' }));
  const ms = Date.parse(alt + '-12-02T11:00Z');
  expect(await reg(T, id)).toMatchObject({ paidMs: ms, paymentParts: [{ ms, amount: 15900 }] });
  // Zwei echte Überweisungen am selben Tag bleiben zwei.
  await ok(tun(id, { paid: true, paidAmount: 15901, paidOn: alt + '-12-02' }));
  expect((await tun(id, { paid: true, paidAmount: 15901, paidOn: alt + '-12-03' })).status).toBe(409);
}, 60_000);

it('Steuerrückfrage nach erneuter Zusage rechnet die alte Rate vor der neuen und stimmt centgenau mit der EÜR überein', async () => {
  const { T, cfg, neu, tun, euer } = await boot(), id = await neu('steuerfrage@example.org');
  await ok(tun(id, { paid: true, paidAmount: 4000, paidOn: alt + '-12-01' }));
  await ok(tun(id, { status: 'cancelled', notify: false })); await ok(tun(id, { refunded: true }));
  await ok(tun(id, { status: 'confirmed', notify: false })); const at = (await reg(T, id)).returned[0].at;
  await ok(cfg({ taxMode: 'rate', taxRate: '7', taxFor: 'new' }));
  await ok(tun(id, { paid: true, paidAmount: 3509, paidOn: day(0) }));
  const vorher = await euer(alt), frage = await tun(id, { undoRefund: at });
  expect([frage.status, frage.data.confirm]).toEqual([409, 'taxOk']);
  // 40 € enthalten bisher 6,39 €, danach 2,62 € Steuer. Hinter 35,09 € wären es nur 2,61 €.
  expect(frage.data.error.replace(/\u00a0/g, ' ')).toContain(alt + '-12: −3,77 €');
  expect(satz(await euer(alt))).toEqual(satz(vorher));
  await ok(tun(id, { undoRefund: at, taxOk: true }));
  expect((await euer(alt)).vatIn - vorher.vatIn).toBe(-377);
  await ok(cfg({ taxMode: 'rate', taxRate: '19', taxFor: 'all' }));
}, 60_000);

it('Aufheben fragt auch bei einem Cent Steuer zwischen zwei Monaten und unveränderter Jahressumme nach', async () => {
  const { T, neu, tun, euer } = await boot(), id = await neu('monatswechsel@example.org');
  const steuer = async () => {
    const werte: number[] = [];
    for (const m of [1, 2, 3]) {
      const bis = new Date(Date.UTC(alt, m, 0)).toISOString().slice(0, 10);
      werte.push((await ok(call('admin/euer?von=' + alt + '-0' + m + '-01&bis=' + bis, undefined, T))).vatIn);
    }
    return [...werte, (await euer(alt)).vatIn];
  };
  const basis = await steuer(), differenz = async () => (await steuer()).map((x, i) => x - basis[i]);
  await ok(tun(id, { amountOverride: 2 }));
  await ok(tun(id, { paid: true, paidAmount: 4, paidOn: alt + '-01-15' }));
  await ok(tun(id, { overRefund: 2, refundedOn: day(0) }));
  await ok(tun(id, { paid: true, paidAmount: 4, paidOn: alt + '-02-15' }));
  await ok(tun(id, { paid: true, paidAmount: 8, paidOn: alt + '-03-15' }));
  // Vorher 2, 4, 8 Cent mit kumuliert 0, 1, 1 Cent Steuer. Der abgetrennte Teil trägt im Januar einen weiteren Cent.
  expect(await differenz()).toEqual([1, 1, 0, 2]);
  const at = (await reg(T, id)).returned[0].at, frage = await tun(id, { undoRefund: at });
  expect([frage.status, frage.data.confirm]).toEqual([409, 'taxOk']);
  const text = frage.data.error.replace(/\u00a0/g, ' ');
  expect(text).toContain(alt + '-02: −0,01 €'); expect(text).toContain(alt + '-03: +0,01 €');
  expect(await differenz()).toEqual([1, 1, 0, 2]);
  await ok(tun(id, { undoRefund: at, taxOk: true }));
  // Danach 4, 6, 10 Cent mit kumuliert 1, 1, 2 Cent Steuer.
  expect(await differenz()).toEqual([1, 0, 1, 2]);
}, 60_000);

it('Doppelte Rückzahlung aufheben: Eingänge, Rückzahlungen und Steuer beider Jahre wie ohne den Fehler, der Verlauf hält es fest', async () => {
  const { T, neu, tun, euer } = await boot(), guv = async () => { const x = []; for (const y of [alt, Y]) { const r = (await call('admin/guv?von=' + y + '-01-01&bis=' + y + '-12-31&nach=zahlung', undefined, T)).data.cons[0]; x.push([r?.paid || 0, r?.refunded || 0]); } return x; };
  const stand = async () => ({ euer: [satz(await euer(alt)), satz(await euer(Y))], guv: await guv() }), id = await neu('u1@example.org');
  // Zwei Raten in zwei Jahren, dann 60 € zurück: Sie nimmt beide Raten in Anspruch
  await ok(tun(id, { paid: true, paidAmount: 20000, paidOn: alt + '-11-05' })); await ok(tun(id, { paid: true, paidAmount: 24000, paidOn: Y + '-02-03' })); await ok(tun(id, { overRefund: 6000, refundedOn: day(0) }));
  const richtig = await stand(), vorher = await reg(T, id); expect(vorher.returned).toHaveLength(1); expect(vorher.returned[0]).toMatchObject({ amount: 6000 });
  await new Promise(r => setTimeout(r, 5)); await ok(tun(id, { overRefund: 6000, refundedOn: day(0) })); expect(await stand()).not.toEqual(richtig);
  const doppelt = (await reg(T, id)).returned; expect(doppelt).toHaveLength(2);
  const s = (await reg(T, id)).moneySeen, weg = { undoRefund: doppelt[1].at, moneySeen: s };
  expect((await tun(id, { ...weg, paid: true })).status).toBe(400); await ok(tun(id, weg)); expect(await stand()).toEqual(richtig);
  const nachher = await reg(T, id); expect([nachher.paidAmount, nachher.over, nachher.paidMs, nachher.returned]).toEqual([vorher.paidAmount, vorher.over, vorher.paidMs, vorher.returned]);
  expect((await tun(id, weg)).status).toBe(409); expect((await tun(id, { undoRefund: doppelt[1].at })).status).toBe(409); expect(await stand()).toEqual(richtig); // zweimal aufheben geht nicht
  // Auch die erste, die über beide Raten ging: jede wieder an ihrem Tag
  await ok(tun(id, { undoRefund: doppelt[0].at })); const ganz = await stand(), g = await reg(T, id); expect([g.paidAmount, g.returned]).toEqual([24000, []]);
  const neuReg = await neu('u2@example.org'), ohne = await stand(); expect(ohne).toEqual(ganz); // Gegenprobe: dieselben Zahlungen ohne jede Rückzahlung ergeben genau dasselbe noch einmal
  await ok(tun(neuReg, { paid: true, paidAmount: 20000, paidOn: alt + '-11-05' })); await ok(tun(neuReg, { paid: true, paidAmount: 24000, paidOn: Y + '-02-03' }));
  const zwei = await stand(); expect(zwei.guv.map((x, i) => x[0] - ganz.guv[i][0])).toEqual([20000, 4000]);
  const parts = (await DB().prepare('SELECT details, paid FROM payment_events WHERE registration_id = ? ORDER BY seq').bind(id).all()).results as any[];
  expect(parts.filter(x => JSON.parse(x.details || '{}').undo).map(x => JSON.parse(x.details).undo.amount).reduce((a, b) => a + b, 0)).toBe(12000); // Betrag und Tag der aufgehobenen Rückzahlung stehen im Verlauf
  expect(parts.filter(x => JSON.parse(x.details || '{}').back)).toHaveLength(2);
  await DB().prepare("DELETE FROM registrations WHERE email IN ('u1@example.org', 'u2@example.org')").run();
}, 90_000);

it('Aufheben: nur Admins, passt zur Rechnung, fragt bei geänderter Steuer, auch nach erneuter Zusage', async () => {
  const { T, cfg, neu, tun, euer } = await boot(), id = await neu('v1@example.org');
  await ok(tun(id, { paid: true, paidAmount: 21900, paidOn: alt + '-12-01' })); await ok(tun(id, { overRefund: 10000, refundedOn: day(0) })); const at = (await reg(T, id)).returned[0].at;
  // Orga-Link ohne Adminrechte
  const { key } = await ok(call(C + 'orga/keys', { label: 'Helfer' }, T), 201), O = { token: (await ok(call(C + 'orga/login', { key }))).token }; const o = await call(C + 'orga/anmeldung/reg/' + id, { undoRefund: at }, O); expect([o.status, o.data.error]).toEqual([403, expect.stringContaining('nur Admins')]);
  // Rechnung nennt 119 €: Danach passt sie nicht mehr
  const inv = await ok(call(C + 'orga/rechnungen/erstellen', { registrationId: id, recipient: { name: 'Vera', address: 'Weg 2\n12345 Ort' } }, T), 201);
  await ok(call(C + 'orga/rechnungen/' + inv.id + '/stornieren', {}, T), 201);
  // Steuer der Con inzwischen 7 %, bisheriges Geld blieb bei 19 %: Das aufgehobene Geld behält sie auch
  await ok(cfg({ taxMode: 'rate', taxRate: '7', taxFor: 'new' })); const e0 = satz(await euer(alt));
  await ok(tun(id, { undoRefund: at })); expect(satz(await euer(alt))).toEqual(e0); expect((await reg(T, id)).paidAmount).toBe(21900);
  // Nach Storno, Rückzahlung und neuer Zusage ohne eigenen Vermerk gilt die neue Einstellung: erst fragen, dann ändern
  await ok(cfg({ taxMode: 'rate', taxRate: '19', taxFor: 'all' }));
  const b = await neu('v2@example.org'); await ok(tun(b, { paid: true, paidOn: alt + '-12-02' })); await ok(tun(b, { status: 'cancelled', notify: false })); await ok(tun(b, { refunded: true, refundedOn: day(-1) })); await ok(tun(b, { status: 'confirmed', notify: false }));
  await ok(cfg({ taxMode: 'rate', taxRate: '7', taxFor: 'new' })); const r = (await reg(T, b)).returned[0]; expect(r.amount).toBe(11900);
  const e1 = await euer(alt), f = await tun(b, { undoRefund: r.at }); expect([f.status, f.data.confirm]).toEqual([409, 'taxOk']); expect(f.data.error).toContain(String(alt)); expect(satz(await euer(alt))).toEqual(satz(e1)); expect((await reg(T, b)).paidMs).toBeNull();
  await ok(tun(b, { undoRefund: r.at, taxOk: true })); expect((await reg(T, b))).toMatchObject({ paidAmount: 11900, open: 0, returned: [] });
  // Solange eine andere Rückzahlung vermerkt ist, erst die klären
  const c = await neu('v3@example.org'); await ok(tun(c, { paid: true, paidAmount: 21900 })); await ok(tun(c, { overRefund: 5000 })); await ok(tun(c, { status: 'cancelled', notify: false })); await ok(tun(c, { refunded: true })); const z = (await reg(T, c)).returned[0].at;
  expect((await tun(c, { undoRefund: z })).status).toBe(409); await ok(tun(c, { refunded: false })); await ok(tun(c, { undoRefund: z })); expect((await reg(T, c)).paidAmount).toBe(21900);
}, 90_000);

it('Dateien für die Buchhaltung: Passt der Steuerstatus nicht zu den Cons, erst nach einer Bestätigung', async () => {
  const { T, cfg, neu, tun } = await boot(), id = await neu('x1@example.org'); await cfg({ taxMode: 'rate', taxRate: '19', taxFor: 'all' }); await ok(tun(id, { paid: true }));
  await ok(call('admin/land', { land: 'DE' }, T)); const q = 'admin/euer/buchungsliste?von=' + Y + '-01-01&bis=' + Y + '-12-31', status = (steuer: string) => ok(call('admin/land/rechtsform', { form: 'ev', steuer }, T));
  await status('regel'); await ok(call(q, undefined, T));
  await status('klein'); const r = await call(q, undefined, T); expect([r.status, r.data.clash.kind]).toEqual([409, 'tax']); expect(r.data.error).toContain('„Q“'); expect((await ok(call(q + '&trotzdem=1', undefined, T))).csv).toContain('19');
  await ok(call('admin/euer/datev', { consultant: '1001', client: '1', length: 4, bank: '1200', income: { '19': '8400', '7': '8300' }, costs: {} }, T));
  const d = 'admin/euer/datev?von=' + Y + '-01-01&bis=' + Y + '-12-31'; expect((await call(d, undefined, T)).status).toBe(409);
}, 60_000);
void env;
