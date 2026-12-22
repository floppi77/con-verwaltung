// Rechnungsnummern über den Jahreswechsel (mit und ohne {JJJJ}), einmaliges Storno, Steuersatz 0 %, Protokolleinträge.
import { beforeAll, expect, it, vi } from 'vitest';
import { C, DB, anmelden, call, con, gast } from './hilfen-anmeldung';
let T: { token: string }, lfd = 0;
const recipient = { name: 'Anna Test', address: 'Weg 1\n12345 Ort' };
const issuer = (numberPrefix: string) => call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3', numberPrefix }, T);
const cfg = (x = {}) => call(C + 'orga/rechnungen/einstellungen', { variant: 'de', taxMode: 'rate', taxRate: '7', dueDays: 14, auto: 'off', ...x }, T);
/** Neue Anmeldung mit Rechnung (Rechnung bei Bedarf in einem späteren Jahr); liefert Kennung und Nummer. */
async function rechnung(iso = '') {
  const mail = 'rn' + (++lfd) + '@example.org';
  expect((await anmelden(mail, [gast('Rn' + 'abcdefghijklmnop'[lfd])])).status).toBe(201);
  const id = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.find((r: any) => r.email === mail).id;
  const stelle = () => call(C + 'orga/rechnungen/erstellen', { registrationId: id, recipient }, T);
  const r = iso ? await imJahr(iso, stelle) : await stelle();
  expect(r.status, JSON.stringify(r.data)).toBe(201);
  return r.data as { id: string; number: string };
}
const imJahr = async <X>(iso: string, fn: () => Promise<X>) => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(iso) }); try { return await fn(); } finally { vi.useRealTimers(); } };
// Anmelden geht nur vor der Con: Anmeldungen daher vor dem Zeitsprung anlegen, nur die Rechnung entsteht im neuen Jahr
const jahr = new Date().getFullYear(), neu = (jahr + 1) + '-01-05T12:00:00Z';

beforeAll(async () => {
  T = { token: await con({ admission: 'auto' }) };
  expect((await call(C + 'orga/module', { modules: { rechnung: true } }, T)).status).toBe(200);
  expect((await cfg()).status).toBe(200);
  // Con und Sitzung reichen bis ins nächste Jahr – der Test läuft so an jedem Tag des Jahres
  await DB().batch([DB().prepare("UPDATE cons SET last_day = ? WHERE slug = 'qa-con'").bind((jahr + 1) + '-12-30'), DB().prepare('UPDATE sessions SET expires_ms = ?').bind(Date.now() + 800 * 864e5)]);
});

it('Vorsilbe mit {JJJJ} beginnt im neuen Jahr bei 1, ohne {JJJJ} zählt sie weiter', async () => {
  await issuer('RE-{JJJJ}-');
  expect((await rechnung()).number).toBe('RE-' + jahr + '-0001');
  expect((await rechnung()).number).toBe('RE-' + jahr + '-0002');
  expect((await rechnung(neu)).number).toBe('RE-' + (jahr + 1) + '-0001');
  await issuer('RE-');
  expect((await rechnung()).number).toBe('RE-0003');
  // früher: 409, weil der Zähler des neuen Jahres wieder bei RE-0001 begann
  expect((await rechnung(neu)).number).toBe('RE-0004');
  // fest eingetipptes Jahr ebenso
  await issuer('RE-' + jahr + '-');
  expect((await rechnung(neu)).number).toBe('RE-' + jahr + '-0005');
  const doppelt = await DB().prepare('SELECT number FROM invoices GROUP BY number HAVING COUNT(*) > 1').all();
  expect(doppelt.results).toEqual([]);
});

it('Gleichzeitiges Stornieren: eine Stornorechnung, die anderen Aufrufe bekommen 409, keine Lücke in den Nummern', async () => {
  await issuer('ST-');
  const a = await rechnung();
  const r = await Promise.all([1, 2, 3].map(() => call(C + 'orga/rechnungen/' + a.id + '/stornieren', {}, T)));
  expect(r.map(x => x.status).sort()).toEqual([201, 409, 409]);
  expect(r.find(x => x.status === 409)!.data.error).toBe('Diese Rechnung ist schon storniert.');
  const n = (await DB().prepare('SELECT COUNT(*) AS n FROM invoices WHERE cancels_id = ?').bind(a.id).first()) as any;
  expect(n.n).toBe(1);
  const nr = (s: string) => Number(s.slice(3)), storno = r.find(x => x.status === 201)!.data.number;
  expect(nr(storno)).toBe(nr(a.number) + 1);
  expect(nr((await rechnung()).number)).toBe(nr(storno) + 1);
});

it('Steuersatz: 0 % geht, leer nicht; andere Einstellungen der Con bleiben beim Speichern erhalten', async () => {
  const r = await cfg({ taxRate: '0' });
  expect(r.status).toBe(200); expect(r.data.cfg.taxRate).toBe(0);
  expect((await cfg({ taxRate: '' })).status).toBe(400);
  expect((await cfg({ taxRate: '7,5' })).data.cfg.taxRate).toBe(7.5);
  const s = JSON.parse(((await DB().prepare("SELECT settings FROM cons WHERE slug = 'qa-con'").first()) as any).settings);
  expect(s.modules).toBeTruthy(); expect(s.rechnung.taxRate).toBe(7.5);
});

it('Protokoll: Ausstellen und Stornieren stehen drin', async () => {
  const l = (await call('admin/protokoll?slug=qa-con&area=Rechnungen', undefined, T)).data.entries;
  expect(l.map((e: any) => e.action)).toEqual(expect.arrayContaining(['Rechnung erstellt', 'Rechnung storniert', 'Rechnungsaussteller geändert', 'Rechnungs-Einstellungen geändert']));
  expect(l.find((e: any) => e.action === 'Rechnung storniert').detail).toMatch(/^Rechnung ST-\d{4} storniert \(ST-\d{4}\)$/);
});
