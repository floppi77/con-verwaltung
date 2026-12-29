// „Nur für neue Zahlungen“ ändert an der Auswertung nichts, egal wie die Steuer vorher aufgebaut war: zwei Sätze, Aufteilung nach Leistung, Marge, keine Steuer.
import { expect, it } from 'vitest';
import { C, DB, call, con, day, gast } from './hilfen-anmeldung';

it('Jede Art von Steuer bleibt beim Wechsel auf den Cent stehen, „alle“ rechnet wie frisch eingestellt, Löschen und Aufräumen passen dazu', async () => {
  const token = await con({ overnight: true, nightPlaces: 20, admission: 'orga', meals: { offered: true, overnight: 'optional', dayGuests: 'optional' }, prices: { dayGuest: 2333, dayGuestMeals: 3001, night: 4111, nightMeals: 5507 } }), T = { token };
  await call(C + 'orga/module', { modules: { rechnung: true } }, T); await call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3', numberPrefix: 'RE-' }, T);
  const cfg = (b: object) => call(C + 'orga/rechnungen/einstellungen', { variant: 'de', dueDays: 14, auto: 'off', ...b }, T), tun = async (id: string, b: object) => { const r = await call(C + 'orga/anmeldung/reg/' + id, b, T); expect(r.status, JSON.stringify(r.data)).toBe(200); };
  const nights = (await call(C + 'anmeldung')).data.nights, tag = nights[0].day ?? nights[0], ids: string[] = [];
  const split = { night: { meals: { kind: 'fixed', amount: 1500, rate: 7, drinks: 3000, drinksRate: 19 } } }, STEUERN: object[] = [
    { taxMode: 'rate', taxRate: '19', nightRate: '7', split: null }, { taxMode: 'rate', taxRate: '19', nightRate: '7', split }, { taxMode: 'margin', taxRate: '19', split: null, margin: { rate: 19, stay: 2800, meals: 900 } }, { taxMode: 'none', basis: 'small' }];
  expect((await cfg(STEUERN[0])).status).toBe(200);
  for (const [i, persons] of [[{ ...gast('Anna'), stay: 'night', days: [tag], gender: 'w', meals: true }, gast('Ben')], [gast('Cleo')], [{ ...gast('Dana'), stay: 'night', days: [tag], gender: 'w', meals: true }]].entries()) {
    const r = await call(C + 'anmeldung', { email: 'g' + i + '@example.org', inviteOk: false, persons }); expect(r.status, JSON.stringify(r.data)).toBe(201);
    const reg = ((await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[]).find(x => x.email === 'g' + i + '@example.org'), id = reg.id; ids.push(id); await tun(id, { status: 'confirmed', notify: false });
    await tun(id, { paid: true, paidAmount: 1234, paidOn: day(-40) }); await tun(id, { paid: true, paidAmount: reg.amount }); // zwei Raten
  }
  const euer = async () => { const e = (await call('admin/euer?von=' + day(-60) + '&bis=' + day(1), undefined, T)).data; return { income: e.income, vatIn: e.vatIn, surplus: e.surplus, open: e.open }; };
  const frisch: string[] = []; // so sieht die Auswertung aus, wenn eine Steuer von Anfang an gilt
  for (const s of STEUERN) { const r = await cfg({ ...s, taxFor: 'all' }); expect(r.status, JSON.stringify(r.data)).toBe(200); frisch.push(JSON.stringify(await euer())); }
  expect(new Set(frisch).size).toBe(4); expect(JSON.parse(frisch[0]).surplus).toBe(5507 + 2333 * 2 + 5507);
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) if (a !== b) {
    expect((await cfg({ ...STEUERN[a], taxFor: 'all' })).status).toBe(200); expect(JSON.stringify(await euer()), 'alle → ' + a).toBe(frisch[a]);
    const frage = await cfg(STEUERN[b]); expect([frage.status, frage.data.taxFor?.sum > 0], a + '→' + b).toEqual([409, true]); expect(JSON.stringify(await euer())).toBe(frisch[a]);
    expect((await cfg({ ...STEUERN[b], taxFor: 'new' })).status).toBe(200); expect(JSON.stringify(await euer()), 'nur neue ' + a + '→' + b).toBe(frisch[a]);
  }
  // Anmeldung in den Papierkorb und zurück, danach endgültig weg: Die festgehaltene Steuer bleibt mit den Zahlungsunterlagen erhalten
  const vorher = JSON.stringify(await euer()), no = (await DB().prepare('SELECT ref_no AS n FROM registrations WHERE id = ?').bind(ids[0]).first()).n, weg = async () => { const r = await call(C + 'orga/anmeldung/reg/' + ids[0] + '/delete', { confirm: String(no) }, T); expect(r.status, JSON.stringify(r.data)).toBe(200); expect(JSON.stringify(await euer())).toBe(vorher); };
  await weg(); expect((await call(C + 'orga/anmeldung/papierkorb/' + ids[0] + '/zurueck', {}, T)).status).toBe(200); expect(JSON.stringify(await euer())).toBe(vorher);
  await weg(); await DB().prepare('DELETE FROM trash').run(); expect(JSON.stringify(await euer())).toBe(vorher);
}, 90_000);
