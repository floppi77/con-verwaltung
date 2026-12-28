// Margenbesteuerung: viele verschiedene Anmeldungen (Tarife, Rabatt, Helfer, eigene Leistungen, Raten, feste Beträge) – Gewinnrechnung, Rechnung, Abrechnung und eine unabhängige Rechnung ergeben dieselbe Steuer.
import { expect, it } from 'vitest';
import { C, DB, call, con, day, gast } from './hilfen-anmeldung';

const teil = (a: number, b: number, c: number) => Number((2n * BigInt(a) * BigInt(b) + BigInt(c)) / (2n * BigInt(c)));
const st = (brutto: number, satz: number) => brutto - teil(brutto, 100, 100 + satz);
it('vor und nach der Rechnung gleich, Summe der Abrechnung stimmt', async () => {
  const token = await con({ admission: 'auto', overnight: true, nightPlaces: 90, meals: { offered: true, overnight: 'optional', dayGuests: 'none' }, prices: { dayGuest: 1999, night: 4333, nightMeals: 5877 }, payPaypal: true, paypalTo: 'V', wayDiscounts: { transfer: { kind: 'percent', amount: 300 } }, tariffs: [{ label: 'Halb', kind: 'percent', amount: 50, per: 'night', hint: '' }] }), T = { token };
  await call(C + 'orga/module', { modules: { rechnung: true } }, T); await call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3', numberPrefix: 'RE-' }, T);
  expect((await call(C + 'orga/rechnungen/einstellungen', { variant: 'de', taxMode: 'margin', taxRate: '19', dayRate: '19', nightRate: '', dueDays: 14, auto: 'off', split: {}, margin: { rate: '19', stay: 2977, meals: 911, own: { program: { kind: 'fixed', amount: 333, rate: 7 } } } }, T)).status).toBe(200);
  const f = (await call(C + 'anmeldung')).data, nights = f.nights.slice(0, 2).map((n: any) => n.day ?? n), halb = f.tariffs[0].id, euer = async () => (await call('admin/euer?von=' + day(-1) + '&bis=' + day(1), undefined, T)).data;
  let seed = 3, sollSteuer = 0, sollMarge = 0; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  for (let i = 0; i < 24; i++) {
    const persons = Array.from({ length: 1 + rnd(3) }, (_, k) => rnd(4) ? { ...gast('P' + i + k), stay: 'night', days: nights.slice(0, 1 + rnd(2)), gender: 'w', meals: rnd(2) > 0, ...(rnd(3) ? {} : { tariffId: halb }) } : gast('P' + i + k));
    const r = await call(C + 'anmeldung', { email: `p${i}@example.org`, inviteOk: false, payWay: rnd(2) ? 'transfer' : 'paypal', persons }); expect(r.status, JSON.stringify(r.data)).toBe(201);
    const reg = await DB().prepare('SELECT id, amount FROM registrations ORDER BY ref_no DESC LIMIT 1').first(), fest = i % 5 === 4 ? 1 + rnd(reg.amount * 2) : null, betrag = fest ?? reg.amount;
    if (fest) await call(C + 'orga/anmeldung/reg/' + reg.id, { amountOverride: fest }, T);
    const vorher = (await euer()).vatIn, rate = i % 3 === 0 ? 1 + rnd(betrag) : betrag;
    await call(C + 'orga/anmeldung/reg/' + reg.id, { paid: true, paidAmount: rate }, T); const e1 = await euer(); expect(e1.open).toBe(0);
    if (rate < betrag) { expect((await call(C + 'orga/rechnungen/erstellen', { registrationId: reg.id, advance: true, recipient: { name: 'A', address: 'Weg 2\n12345 Ort' } }, T)).status).toBeLessThan(300); expect((await euer()).vatIn, 'Anzahlung ' + i).toBe(e1.vatIn); await call(C + 'orga/anmeldung/reg/' + reg.id, { paid: true, paidAmount: betrag }, T); }
    const e2 = await euer(), inv = await call(C + 'orga/rechnungen/erstellen', { registrationId: reg.id, recipient: { name: 'A', address: 'Weg 2\n12345 Ort' } }, T); expect(inv.status, JSON.stringify(inv.data)).toBeLessThan(300);
    expect((await euer()).vatIn, 'Rechnung ' + i).toBe(e2.vatIn);
    // unabhängig: Gruppen aller Rechnungen dieser Anmeldung, Marge über die eigene Person-für-Person-Rechnung
    const all = (await DB().prepare('SELECT data FROM invoices WHERE COALESCE(registration_id, advance_for) = ?').bind(reg.id).all()).results.map((x: any) => JSON.parse(x.data)), sum = (rate: number | null, k: string) => all.reduce((a: number, s: any) => a + s.groups.filter((g: any) => g.rate === rate).reduce((b: number, g: any) => b + g[k], 0), 0);
    const reise = sum(null, 'gross'), gedeckt = all.reduce((a: number, s: any) => a + (s.margin?.cover || 0), 0), kosten = persons.filter((p: any) => p.stay === 'night').reduce((a: number, p: any) => a + p.days.length * (2977 + (p.meals ? 911 : 0)), 0);
    expect(reise + sum(7, 'gross') + sum(19, 'gross')).toBe(betrag); expect(gedeckt).toBeLessThanOrEqual(Math.min(reise, kosten)); expect(sum(null, 'tax')).toBe(0);
    if (!fest && persons.filter((p: any) => p.stay === 'night').length === 1 && persons.length === 1) expect(gedeckt, 'eine Person ' + i).toBe(Math.min(reise, kosten));
    const soll = st(reise - gedeckt, 19) + st(sum(7, 'gross'), 7) + st(sum(19, 'gross'), 19); expect((await euer()).vatIn - vorher, 'Steuer ' + i + ' ' + JSON.stringify({ persons, fest, rate })).toBe(soll); sollSteuer += soll; sollMarge += reise - gedeckt;
  }
  expect(sollMarge).toBeGreaterThan(50000); expect((await DB().prepare("SELECT COUNT(*) AS n FROM invoices WHERE advance_for IS NOT NULL").first()).n).toBeGreaterThan(5);
  const rep = (await call(C + 'orga/rechnungen/marge', undefined, T)).data.report; expect(rep.plan.margin).toBe(sollMarge); expect(rep.open).toBe(0); expect(rep.otherInvoices).toBe(0); expect((await euer()).vatIn).toBe(sollSteuer);
}, 90_000);
