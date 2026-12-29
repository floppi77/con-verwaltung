// Anzahlungsrechnung: Ihr Anteil steht nach Betrag und Steuersatz fest. Was danach eingeht, zählt mit dem Rest der Anmeldung, vor und nach der Schlussrechnung und nach jedem Storno gleich.
import { expect, it } from 'vitest';
import { C, call, con, day, gast } from './hilfen-anmeldung';
import { Y, alt } from './hilfen-steuer';

it('Anteil der Anzahlung bleibt fest: neue Übernachtung, rückdatierter Rest, eigene Positionen, Rückzahlung', async () => {
  const T = { token: await con({ overnight: true, nightPlaces: 40, admission: 'orga', prices: { dayGuest: 23800, night: 10700 } }) };
  await call(C + 'orga/module', { modules: { rechnung: true } }, T); await call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3', numberPrefix: 'RE-' }, T);
  expect((await call(C + 'orga/rechnungen/einstellungen', { variant: 'de', dueDays: 14, auto: 'off', taxMode: 'rate', taxRate: '19', nightRate: '7' }, T)).status).toBe(200);
  const nights = (await call(C + 'anmeldung')).data.nights, tag = nights[0].day ?? nights[0], nacht = { ...gast('Zoe'), stay: 'night', days: [tag], gender: 'w' };
  const liste = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[];
  const tun = async (id: string, b: object) => { const r = await call(C + 'orga/anmeldung/reg/' + id, b, T); expect(r.status, JSON.stringify(r.data)).toBe(200); };
  const neu = async (mail: string) => { const r = await call(C + 'anmeldung', { email: mail, inviteOk: false, persons: [gast('Anna')] }); expect(r.status, JSON.stringify(r.data)).toBe(201); const id = (await liste()).find(x => x.email === mail).id as string; await tun(id, { status: 'confirmed', notify: false }); return { id, reg: r.data.token as string }; };
  const dazu = async (x: { id: string; reg: string }, mail: string) => { const p = (await liste()).find(r => r.id === x.id).persons[0]; const r = await call(C + 'anmeldung/meine', { email: mail, inviteOk: false, persons: [{ ...gast('Anna'), id: p.id }, nacht] }, { reg: x.reg }); expect(r.status, JSON.stringify(r.data)).toBe(200); };
  const rechnung = async (id: string, extra = {}) => { const r = await call(C + 'orga/rechnungen/erstellen', { registrationId: id, recipient: { name: 'Anna', address: 'Weg 2' }, ask: true, ...extra }, T); expect(r.status, JSON.stringify(r.data)).toBe(201); return r.data.id as string; }; // 201 heißt auch: keine Rückfrage, es verschiebt sich nichts
  const storno = async (id: string) => expect((await call(C + 'orga/rechnungen/' + id + '/stornieren', {}, T)).status).toBe(201);
  let grund: Record<string, Record<string, number[]>> = {};
  const roh = async () => Object.fromEntries(await Promise.all([alt, Y].map(async y => [y, Object.fromEntries((await call('admin/euer?von=' + y + '-01-01&bis=' + y + '-12-31', undefined, T)).data.income.map((x: any) => [x.rate, [x.gross, x.tax]]))])));
  /** Was seit `grund` dazugekommen ist: [Satz, brutto, Steuer] im alten und in diesem Jahr. */
  const stand = async () => { const jetzt = await roh(); return [alt, Y].map(y => Object.entries(jetzt[y] as Record<string, number[]>).map(([r, v]) => [Number(r), v[0] - (grund[y]?.[r]?.[0] || 0), v[1] - (grund[y]?.[r]?.[1] || 0)]).filter(x => x[1] || x[2]).sort((a, b) => b[0] - a[0])); };
  const VORHER = [[[19, 11900, 1900]], []], GANZ = [[[19, 11900, 1900]], [[19, 11900, 1900], [7, 10700, 700]]];

  for (const [i, paidOn] of [undefined, day(-1)].entries()) if (!paidOn || paidOn.startsWith(String(Y))) { // auch ein Rest, dessen Tag vor der Anzahlungsrechnung liegt
    grund = await roh(); const mail = 'a' + i + '@example.org', x = await neu(mail);
    await tun(x.id, { paid: true, paidAmount: 11900, paidOn: alt + '-12-29' }); const anz = await rechnung(x.id, { advance: true }); expect(await stand()).toEqual(VORHER);
    await dazu(x, mail); expect(await stand()).toEqual(VORHER);
    await tun(x.id, { paid: true, paidAmount: 34500, ...(paidOn ? { paidOn } : {}) }); expect(await stand(), 'ohne Schlussrechnung ' + i).toEqual(GANZ);
    const schluss = await rechnung(x.id); expect(await stand(), 'mit Schlussrechnung ' + i).toEqual(GANZ);
    await storno(schluss); expect(await stand(), 'Schlussrechnung storniert ' + i).toEqual(GANZ);
    await storno(anz); expect(await stand(), 'Anzahlung storniert ' + i).toEqual(GANZ);
  }
  // Rest in zwei Raten: zusammen genau der Rest der Schlussrechnung
  grund = await roh(); const z = await neu('z@example.org'); await tun(z.id, { paid: true, paidAmount: 11900, paidOn: alt + '-12-29' }); await rechnung(z.id, { advance: true }); await dazu(z, 'z@example.org');
  await tun(z.id, { paid: true, paidAmount: 20000 }); const halb = await stand(); expect(halb[0]).toEqual(VORHER[0]); expect(halb[1].reduce((a, v) => a + v[1], 0)).toBe(8100); await tun(z.id, { paid: true, paidAmount: 34500 }); expect(await stand()).toEqual(GANZ);
  // Storniert, 50,00 € zurück und wieder zugesagt: Der abgeschlossene Teil trägt die Steuer, mit der er einging. Das alte Jahr bleibt unberührt
  await tun(z.id, { status: 'cancelled', notify: false }); await tun(z.id, { refunded: true, refundAmount: 5000 }); const zurueck = await stand(); expect(zurueck[0]).toEqual(VORHER[0]);
  await tun(z.id, { status: 'confirmed', notify: false }); expect(await stand()).toEqual(zurueck);

  // Eigene Positionen: 107 € zu 7 % angezahlt, dann 131 € zu 19 %
  grund = await roh(); const e = await neu('e@example.org'); await tun(e.id, { paid: true, paidAmount: 10700, paidOn: alt + '-12-29' });
  const anz = await rechnung(e.id, { advance: true, ask: false, items: [{ desc: 'Zimmer', qty: 1, unit: 23800, rate: 7 }] }); expect(await stand()).toEqual([[[7, 10700, 700]], []]);
  await tun(e.id, { paid: true, paidAmount: 23800 }); expect(await stand()).toEqual([[[7, 10700, 700]], [[19, 13100, 2092]]]);
  const items = [{ desc: 'Zimmer', qty: 1, unit: 10700, rate: 7 }, { desc: 'Programm', qty: 1, unit: 13100, rate: 19 }], schluss = await rechnung(e.id, { items });
  expect(await stand()).toEqual([[[7, 10700, 700]], [[19, 13100, 2092]]]); await storno(schluss); await storno(anz); expect(await stand()).toEqual([[[7, 10700, 700]], [[19, 13100, 2092]]]);
}, 90_000);
