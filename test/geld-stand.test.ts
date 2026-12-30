// Gebucht und berechnet wird nur, was die Orga gesehen hat: „Bezahlt“ nach einer geänderten Buchung, Einzelrechnung nach der Vorschau, Seiten von vor dem Update,
// Dateien für die Buchhaltung bei widersprüchlicher Steuer. Dazu das Aufheben einer falsch eingetragenen Rückzahlung.
import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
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
  await ok(tun(id, { paid: true, paidAmount: 11900, moneySeen: (await reg(T, id)).moneySeen })); expect(await reg(T, id)).toMatchObject({ paidAmount: 11900, open: 11900 });
  // Inzwischen storniert, auf die Warteliste gesetzt oder anderer Betrag
  for (const b of [{ status: 'cancelled', notify: false }, { status: 'waitlist' }, { amountOverride: 5000 }]) { const x = await neu('b' + JSON.stringify(b).length + '@example.org'), alt = (await reg(T, x)).moneySeen; await ok(tun(x, b)); expect((await tun(x, { paid: true, moneySeen: alt })).status).toBe(409); expect((await reg(T, x)).paidMs).toBeNull(); }
  // Zwei Admins setzen verschiedene Beträge: Der zweite sieht erst den neuen
  const y = await neu('b9@example.org'), alt2 = (await reg(T, y)).moneySeen; await ok(tun(y, { amountOverride: 5000, moneySeen: alt2 })); expect((await tun(y, { amountOverride: 6000, moneySeen: alt2 })).status).toBe(409); expect((await reg(T, y)).amount).toBe(5000);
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
  const r = await ok(mach({ ask: true, check: c4 }), 201); expect(JSON.parse((await DB().prepare('SELECT data FROM invoices WHERE id = ?').bind(r.id).first()).data).gross).toBe(23800); expect(await n()).toBe(start + 1);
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
