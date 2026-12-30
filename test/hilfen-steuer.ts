// Con mit Rechnungen und Anmeldungen zu 119,00 € für die Tests rund um Steuer und Zahlungen.
import { expect } from 'vitest';
import { C, call, con, day, gast } from './hilfen-anmeldung';

const anmelden = (mail: string, persons: object[]) => call(C + 'anmeldung', { email: mail, inviteOk: false, persons });
const jahr = (y: number) => 'admin/euer?von=' + y + '-01-01&bis=' + y + '-12-31';
/** Y: dieses Jahr, alt: das Jahr davor. */
export const Y = Number(day(0).slice(0, 4)), alt = Y - 1;
export async function start() {
  const T = { token: await con({ admission: 'orga', prices: { dayGuest: 11900 } }) };
  await call(C + 'orga/module', { modules: { rechnung: true } }, T);
  await call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3', numberPrefix: 'RE-' }, T);
  const cfg = (b: object) => call(C + 'orga/rechnungen/einstellungen', { variant: 'de', dueDays: 14, auto: 'off', ...b }, T);
  expect((await cfg({ taxMode: 'rate', taxRate: '19' })).status).toBe(200);
  const neu = async (mail: string, persons: object[] = [gast('Anna')]) => { const r = await anmelden(mail, persons); expect(r.status, JSON.stringify(r.data)).toBe(201); const id = ((await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[]).find(x => x.email === mail).id; await call(C + 'orga/anmeldung/reg/' + id, { status: 'confirmed', notify: false }, T); return id as string; };
  const tun = (id: string, b: object) => call(C + 'orga/anmeldung/reg/' + id, b, T), euer = async (y: number) => (await call(jahr(y), undefined, T)).data;
  return { T, cfg, neu, tun, euer };
}
export const satz = (e: any) => e.income.map((x: any) => [x.rate, x.net, x.tax, x.gross]);
/** Einzelrechnung wie auf der Seite: erst fragen, und wenn es nichts Auffälliges gibt (ask leer), mit dem Prüfwert der Antwort erstellen. 201 heißt also: keine Warnung. */
export async function erstellen(b: Record<string, unknown>, T: object) {
  const r = await call(C + 'orga/rechnungen/erstellen', b, T);
  return b.ask && r.status === 200 && r.data.ask?.length === 0 ? call(C + 'orga/rechnungen/erstellen', { ...b, check: r.data.check }, T) : r;
}
