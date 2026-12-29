// Kleinunternehmer: keine Umsatzsteuer, keine Aufteilung – auch wenn von früher noch eine gespeichert ist. Beim Wechsel zur Umsatzsteuer ist sie wieder da.
import { expect, it } from 'vitest';
import { C, DB, call, con, day, gast } from './hilfen-anmeldung';
it('Rechnung und Gewinnrechnung ohne Steuer, Aufteilung ruht nur', async () => {
  const token = await con({ overnight: true, nightPlaces: 20, meals: { offered: true, overnight: 'optional', dayGuests: 'optional' }, prices: { dayGuest: 2000, dayGuestMeals: 3000, night: 4000, nightMeals: 5500 } }), T = { token };
  await call(C + 'orga/module', { modules: { rechnung: true } }, T); await call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3', numberPrefix: 'RE-' }, T);
  const split = { night: { meals: { kind: 'fixed', amount: 1500, rate: 7, drinks: 3000, drinksRate: 19 } } }, base = { variant: 'de', dueDays: 14, auto: 'off' }, put = async (b: object) => { const r = await call(C + 'orga/rechnungen/einstellungen', { ...base, taxFor: 'all', ...b }, T); expect(r.status, JSON.stringify(r.data)).toBe(200); return r.data.cfg; };
  await put({ taxMode: 'rate', taxRate: '19', nightRate: '7', split });
  const n = (await call(C + 'anmeldung')).data.nights[0], r = await call(C + 'anmeldung', { email: 'a@example.org', inviteOk: false, persons: [{ ...gast('Anna'), stay: 'night', days: [n.day ?? n], gender: 'w', meals: true }] }); expect(r.status, JSON.stringify(r.data)).toBe(201);
  const id = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations[0].id; await call(C + 'orga/anmeldung/reg/' + id, { status: 'confirmed' }, T); await call(C + 'orga/anmeldung/reg/' + id, { paid: true }, T);
  const euer = async () => (await call('admin/euer?von=' + day(-1) + '&bis=' + day(1), undefined, T)).data, inv = async () => { const x = await call(C + 'orga/rechnungen/erstellen', { registrationId: id, recipient: { name: 'Anna', address: 'Weg 2\n12345 Ort' } }, T); expect(x.status, JSON.stringify(x.data)).toBeLessThan(300); return JSON.parse((await DB().prepare('SELECT data FROM invoices ORDER BY seq DESC').first()).data); };
  expect((await euer()).vatIn).toBeGreaterThan(0);
  for (const basis of ['small', 'other']) {
    const cfg = await put({ taxMode: 'none', basis, taxNote: basis === 'small' ? '' : 'Steuerfrei nach § 4 Nr. 22 UStG', ...(basis === 'small' ? { split: { night: { meals: { kind: 'fixed', amount: 'kaputt' } } } } : {}) }); expect(cfg.split).toEqual(split); // Eingaben der ruhenden Aufteilung stören nicht
    expect([(await euer()).vatIn, (await euer()).surplus, (await euer()).open]).toEqual([0, 5500, 0]);
    const s = await inv(); expect(s.lines.map((l: any) => [l.desc, l.total, l.rate])).toEqual([['Übernachtung mit Verpflegung pro Nacht', 5500, null]]); expect([s.taxMode, s.tax, s.net, s.gross]).toEqual(['none', 0, 5500, 5500]);
    expect(s.taxNote).toBe(basis === 'small' ? 'Steuerbefreiung für Kleinunternehmer gemäß § 19 UStG.' : 'Steuerfrei nach § 4 Nr. 22 UStG'); expect((await euer()).vatIn).toBe(0);
    const no = (await call(C + 'orga/rechnungen', undefined, T)).data.invoices[0].id; expect((await call(C + 'orga/rechnungen/' + no + '/stornieren', {}, T)).status).toBeLessThan(300);
  }
  expect((await put({ taxMode: 'rate', taxRate: '19', nightRate: '7' })).split).toEqual(split); const s = await inv(); // Zimmer 40,00 + Speisen 10,50 zu 7 %, Getränke 4,50 zu 19 %
  expect(s.groups).toEqual([{ rate: 7, gross: 5050, net: 4720, tax: 330 }, { rate: 19, gross: 450, net: 378, tax: 72 }]); expect((await euer()).vatIn).toBe(402);
}, 60_000);
