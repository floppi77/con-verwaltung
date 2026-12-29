/*
 * Gegenrechnung: zufällige Abläufe über die echte Schnittstelle, daneben ein eigenes, bewusst einfaches Kassenbuch (nur eine Liste aus Tag und Betrag).
 * Am Ende müssen Gewinn & Verlust, Einnahmenüberschussrechnung, Buchungsliste, DATEV-Datei und Finanzamt-Übersicht für jedes Jahr denselben Stand haben.
 */
import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { C, DB, anmelden, call, con, day, gast } from './hilfen-anmeldung';

let seed = 87; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
const netto = (gross: number, rate: number) => { const n = BigInt(gross) * 200n, d = 100n + BigInt(rate); return Number((n / d + 1n) / 2n); };
const centsOf = (t: string) => { expect(t).toMatch(/^-?\d+,\d\d$/); return Number(t.replace(',', '')); };

it('Kassenbuch und alle Auswertungen stimmen auf den Cent überein', async () => {
  const admin = await con({ admission: 'orga', overnight: true, prices: { dayGuest: 2333 } }), T = { token: admin };
  await call(C + 'orga/module', { modules: { rechnung: true, ausgaben: true, zahlung: true } }, T);
  const typ = (await call(C + 'orga/anmeldung/zimmerarten', { name: 'Doppelzimmer', short: 'DZ', beds: 2, count: 60, priceNight: 3171, priceNightMeals: 3171 }, T)).data.lodgingTypes[0].id;
  expect((await call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', numberPrefix: 'RE-{JJJJ}-', taxNo: '12/345/678' }, T)).status).toBe(200);
  expect((await call(C + 'orga/rechnungen/einstellungen', { variant: 'de', taxMode: 'rate', taxRate: 19, nightRate: 7, dayRate: 19, dueDays: 14, auto: 'off' }, T)).status).toBe(200);
  const nacht = (name: string) => ({ firstName: name, lastName: 'Test', stay: 'night', days: [day(30), day(31)], lodgingTypeId: typ, gender: 'w' }) as any;
  const buch: { day: string; cents: number; tax: number }[] = [], N = 26, brutto7 = 2 * 3171, brutto19 = 2333;
  for (let i = 0; i < N; i++) { const x = await anmelden('p' + i + '@example.org', [gast('Tag' + i), nacht('Nacht' + i)]); expect(x.status, JSON.stringify(x.data)).toBe(201); }
  const liste = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[];
  const alle = (await liste()).sort((a, b) => a.refNo - b.refNo); expect(alle.map(r => r.amount)).toEqual(Array(N).fill(brutto7 + brutto19));
  await call(C + 'orga/anmeldung/entscheiden', { decision: 'zusage', ids: alle.map(r => r.id), subject: 'Z', body: 'Hallo' }, T);
  // Eigene Steuerrechnung für den Stand „so viel ist bezahlt“: erst der 19-%-Teil gerundet, der Rest ist 7 %
  const ganz = brutto7 + brutto19, steuer = (paid: number) => { const a = Number((BigInt(brutto19) * BigInt(paid) * 2n / BigInt(ganz) + 1n) / 2n), b = paid - a; return (a - netto(a, 19)) + (b - netto(b, 7)); };
  const tun = async (id: string, b: Record<string, unknown>, status = 200) => { const r = await call(C + 'orga/anmeldung/reg/' + id, b, T); expect(r.status, JSON.stringify([b, r.data])).toBe(status); return r.data; };

  for (const [i, r] of alle.entries()) {
    if (i % 9 === 8) continue; // zahlt nie
    if (i % 5 === 0) expect((await call(C + 'orga/rechnungen/erstellen', { registrationId: r.id, recipient: { name: 'Firma', address: 'Weg 2\n12345 Ort' } }, T)).status, 'Rechnung ' + i).toBeLessThan(300);
    const teile: { am: string; cents: number }[] = []; // Raten in der Reihenfolge der Buchung
    let paid = 0; const raten = 1 + rnd(3), ziel = i % 7 === 3 ? ganz - 1500 : i % 7 === 5 ? ganz + 250 : ganz;
    for (let k = 1; k <= raten; k++) {
      const next = k === raten ? ziel : paid + 1 + rnd(Math.floor((ziel - paid) / 2)), am = day(-rnd(900)), diff = next - paid;
      await tun(r.id, { paid: true, paidAmount: next, paidOn: am });
      buch.push({ day: am, cents: diff, tax: steuer(next) - steuer(paid) }); teile.push({ am, cents: diff }); paid = next;
    }
    if (i % 4 === 1) { // stornieren, ganz oder teilweise zurück
      await tun(r.id, { status: 'cancelled', notify: false }); const back = i % 8 === 1 ? paid : Math.floor(paid / 3);
      let da = 0; const ab = [...teile].sort((x, y) => x.am.localeCompare(y.am)).find(t => (da += t.cents) >= back)!.am, am = [ab, day(-rnd(400))].sort()[1]; // erst, wenn so viel eingegangen war
      await tun(r.id, { refunded: true, refundAmount: back, refundedOn: new Date(Date.parse(ab) - 864e5).toISOString().slice(0, 10) }, 400);
      await tun(r.id, { refunded: true, refundAmount: paid + 1 }, 400);
      await tun(r.id, { refunded: true, refundAmount: back, refundedOn: am }); buch.push({ day: am, cents: -back, tax: steuer(paid - back) - steuer(paid) });
    }
    if (i % 6 === 2) { // vertippt: alles zurücknehmen und neu erfassen
      const vorher = buch.length; await tun(r.id, { paid: false }); while (buch.length && buch.length > vorher - raten - (i % 4 === 1 ? 1 : 0)) buch.pop();
      if (i % 4 === 1) { await tun(r.id, { refunded: false }); }
      const am = day(-rnd(900)); await tun(r.id, { paid: true, paidAmount: ganz, paidOn: am }); buch.push({ day: am, cents: ganz, tax: steuer(ganz) });
    }
    if (i % 7 === 5 && i % 4 !== 1 && i % 6 !== 2) { // 2,50 € zu viel: zurücküberwiesen, der Platz bleibt
      let rest = 250; const letzte = [...teile].reverse().filter(t => { const n = rest > 0; rest -= t.cents; return n; }).map(t => t.am).sort().at(-1)!, am = [letzte, day(-rnd(300))].sort()[1]; await tun(r.id, { overRefund: 251 }, 400);
      await tun(r.id, { overRefund: 250, refundedOn: new Date(Date.parse(letzte) - 864e5).toISOString().slice(0, 10) }, 400); await tun(r.id, { overRefund: 250, refundedOn: am }); buch.push({ day: am, cents: -250, tax: steuer(ganz) - steuer(ganz + 250) });
    }
  }
  const kat = ['venue', 'food', 'helpers', 'travel', 'materials', 'insurance', 'other', 'vat'];
  for (let i = 0; i < 16; i++) {
    const amount = 100 + rnd(90000), category = kat[i % 8], tax = category !== 'vat' && i % 3 === 0 ? amount - netto(amount, 19) : 0, am = day(-rnd(900)), offen = i % 7 === 6;
    const x = await call(C + 'orga/ausgaben', { category, amount, tax, payee: 'Empfänger ' + i, number: 'B-' + i, date: am, paidDate: offen ? '' : am }, T); expect(x.status, JSON.stringify(x.data)).toBe(201);
    if (i % 8 === 4 && !offen) { await call(C + 'orga/ausgaben/stornieren', { id: x.data.id, reason: 'doppelt' }, T); continue; }
    if (!offen) buch.push({ day: am, cents: -amount, tax: -tax });
  }
  expect((await call(C + 'orga/ausgaben', { category: 'food', amount: 100, tax: 100, payee: 'X', number: 'Y', date: day(-1), paidDate: '' }, T)).status).toBe(400);

  const konten = { consultant: '29098', client: '1', length: 4, bank: '1200', income: { '19': '8400', '7': '8300' }, costs: Object.fromEntries(kat.map((k, i) => [k, String(4200 + i)])) };
  expect((await call('admin/euer/datev', { ...konten, bank: '120' }, T)).status).toBe(400); // zu kurz
  // Bankkonto zugleich Erlös- oder Kostenkonto: abgelehnt, auch wenn es so noch von früher gespeichert ist
  for (const x of [{ income: { ...konten.income, '19': konten.bank } }, { costs: { ...konten.costs, [Object.keys(konten.costs)[0]]: konten.bank } }]) { const f = await call('admin/euer/datev', { ...konten, ...x }, T); expect([f.status, String(f.data.error).slice(0, 13)]).toEqual([400, 'Das Bankkonto']); }
  expect((await call('admin/euer/datev', konten, T)).status).toBe(200);
  const roh = async (p: string) => { const r = await (exports as any).default.fetch('https://example.com/api/' + p, { headers: { authorization: 'Bearer ' + admin } }); return { status: r.status, text: new TextDecoder('windows-1252').decode(await r.arrayBuffer()) }; };
  { // so gespeichert, wie es vor 0.98.9 noch ging: Der Export bricht ab
    const gut = (await DB().prepare("SELECT value FROM settings WHERE key = 'datev'").first()).value; await DB().prepare("UPDATE settings SET value = json_set(value, '$.bank', '8400') WHERE key = 'datev'").run();
    const f = await roh('admin/euer/datev?von=2026-01-01&bis=2026-12-31'); expect(f.status).toBe(409); expect(f.text).toContain('Bankkonto ist auch'); await DB().prepare("UPDATE settings SET value = ? WHERE key = 'datev'").bind(gut).run();
  }
  const summe = (a: { cents: number }[]) => a.reduce((x, y) => x + y.cents, 0), J = Number(day(0).slice(0, 4));
  let geprueft = 0;
  const pruefe = async (von: string, bis: string, datev = true) => {
    const q = '?von=' + von + '&bis=' + bis, mein = buch.filter(b => b.day >= von && b.day <= bis);
    const g = (await call('admin/guv' + q, undefined, T)).data, rein = g.cons.reduce((a: number, c: any) => a + c.paid - c.refunded - c.spent, 0);
    expect(rein, 'GuV ' + q).toBe(summe(mein));
    expect(g.cons.reduce((a: number, c: any) => a + c.spent, 0)).toBe(-summe(mein.filter(b => b.cents < 0)) + summe([]) - g.cons.reduce((a: number, c: any) => a + c.refunded, 0));
    const e = (await call('admin/euer' + q, undefined, T)).data;
    expect(e.surplus, 'EÜR ' + q).toBe(summe(mein)); expect(e.open).toBe(0); expect(e.untaxed).toEqual([]);
    expect(e.incomeNet + e.vatIn - e.costNet - e.vatPaid - e.vatOffice).toBe(e.surplus);
    expect(e.vatIn - e.vatPaid, 'Umsatzsteuer ' + q).toBe(mein.reduce((a, b) => a + b.tax, 0));
    if (!mein.length) return; geprueft += mein.length;
    const zeilen = (await call('admin/euer/buchungsliste' + q, undefined, T)).data.csv.split('\r\n').slice(1, -1).map((l: string) => l.split(';'));
    expect(zeilen.reduce((a: number, z: string[]) => a + centsOf(z[11]), 0), 'Buchungsliste').toBe(summe(mein)); for (const z of zeilen) expect(centsOf(z[9]) + centsOf(z[10])).toBe(centsOf(z[11]));
    if (!datev) return;
    const d = await roh('admin/euer/datev' + q); expect(d.status, d.text.slice(0, 200)).toBe(200);
    const b = d.text.split('\r\n').slice(2, -1).map(l => l.split(';')); expect(b.reduce((a, x) => a + (x[1] === '"S"' ? 1 : -1) * centsOf(x[0]), 0), 'DATEV').toBe(summe(mein));
  };
  for (let y = J - 3; y <= J; y++) { await pruefe(y + '-01-01', y + '-12-31'); await pruefe(y + '-07-01', (y + 1) + '-06-30'); }
  for (let k = 0; k < 12; k++) { const d = day(-rnd(900)); await pruefe(d, d); }
  await pruefe('2000-01-01', '2099-12-31', false); expect(geprueft).toBeGreaterThan(120);
  expect((await roh('admin/euer/datev?von=2025-01-01&bis=2026-01-01')).status).toBe(400);

  // Finanzamt-Übersicht je Con: Summe aller Zahlungen
  const conId = (await DB().prepare("SELECT id FROM cons WHERE slug = 'qa-con'").first()).id, f = (await call('admin/finanzamt', { conId }, T)).data.sum; expect(f.cashBalance).toBe(summe(buch));

  // Danach löschen (Papierkorb leeren): Unterlagen und Rechnungen bleiben, das Ergebnis auch. Die Steuersätze bleiben gemerkt (payment_tax)
  const vorher = (await call('admin/euer?von=2000-01-01&bis=2099-12-31', undefined, T)).data;
  for (const r of alle.slice(0, 8)) { expect((await call(C + 'orga/anmeldung/reg/' + r.id + '/delete', { confirm: String(r.refNo) }, T)).status).toBe(200); }
  const nachher = (await call('admin/euer?von=2000-01-01&bis=2099-12-31', undefined, T)).data;
  expect(nachher).toMatchObject({ surplus: vorher.surplus, incomeNet: vorher.incomeNet, vatIn: vorher.vatIn, vatPaid: vorher.vatPaid, costNet: vorher.costNet, open: 0 });
  const j = (await call('admin/euer/buchungsliste?von=2000-01-01&bis=2099-12-31', undefined, T)).data.csv.split('\r\n').map((l: string) => l.split(';')), nr5 = j.filter((z: string[]) => z[4] === 'Q-0006');
  expect(nr5.length).toBeGreaterThan(0); expect(nr5.some((z: string[]) => z[8] === 'ungeklärt')).toBe(false); expect(nr5[0][7]).toMatch(/^RE-/);
  const d = await roh('admin/euer/datev?von=' + J + '-01-01&bis=' + J + '-12-31'); expect([200, 409]).toContain(d.status);
}, 120000);
