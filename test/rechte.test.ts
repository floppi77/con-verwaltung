import { expect, it } from 'vitest';
import { C, anmelden, call, con } from './hilfen-anmeldung';

/* Wer darf was? Gast, Orga-Link und zweiter Admin rufen die Schnittstellen wirklich auf (mit leeren Angaben).
   Neue Schnittstelle nur für Admins bzw. den Haupt-Admin? Dann hier eintragen. */
let hauptToken = ''; // die Test-Instanz gilt für beide Prüfungen
const ID = '00000000-0000-4000-8000-000000000000', REG = 'orga/anmeldung/reg/' + ID, RE = 'orga/rechnungen/' + ID;
const NUR_ADMIN = ['GET orga/anmeldung/kontoabgleich', 'GET orga/datenschutz', 'GET orga/kennzahlen', 'GET orga/keys', 'GET orga/ausgaben', 'POST orga/ausgaben', 'POST orga/ausgaben/bezahlen', 'POST orga/ausgaben/stornieren',
  'POST orga/anmeldung/entscheiden', 'POST orga/anmeldung/warteliste', 'POST orga/datenschutz/anmeldungen', 'POST orga/datenschutz/automatik', 'POST orga/datenschutz/nachrichten', 'POST orga/datenschutz/pinnwand',
  'POST orga/datenschutz/sensibel', 'POST orga/einladungen', 'POST orga/kennzahlen', 'POST orga/keys', 'POST orga/keys/delete', 'POST orga/keys/show', 'POST orga/kueche/allergie', 'POST orga/kueche/allergie-loeschen', 'POST orga/kueche/zaehlung', 'GET orga/kueche/links', 'POST orga/kueche/links', 'POST orga/kueche/links/show', 'POST orga/kueche/links/delete', 'POST orga/module',
  'POST orga/rechnungen/aussteller', 'POST orga/rezeptsammlung/loeschen', 'POST orga/rezeptsammlung/zuruecksetzen', 'POST orga/textbausteine/loeschen', 'POST orga/vorlage',
  // Vorplanung: Einrichten, Preise, Rechnungen, Einladungen – die Orga hilft nur vor Ort
  'GET orga/einladungen', 'POST orga/einladungen/senden', 'POST orga/einladungen/manuell', 'POST orga/einladungen/vorschau', 'GET orga/rechnungen', 'POST orga/rechnungen/einstellungen', 'POST orga/rechnungen/vorschau', 'POST orga/rechnungen/erstellen',
  'GET ' + RE + '/pdf', 'POST ' + RE + '/stornieren', 'POST ' + RE + '/senden', 'POST orga/anmeldung/einstellungen', 'POST orga/anmeldung/texte-vorschau', 'POST orga/anmeldung/plaetze-vorschau', 'POST orga/anmeldung/zimmerarten',
  'POST orga/anmeldung/zimmerarten/' + ID, 'POST orga/anmeldung/zimmerarten/' + ID + '/delete', 'POST orga/anmeldung/zimmer/' + ID, 'POST orga/anmeldung/person/' + ID + '/helfer',
  'POST ' + REG + '/auskunft/senden', 'POST ' + REG + '/buchung', 'POST ' + REG + '/buchung/vorschau', 'POST ' + REG + '/eingang'];
const AUCH_ORGA = ['GET orga/anmeldung', 'GET orga/anmeldung/liste', 'GET orga/anmeldung/csv', 'GET orga/people', 'GET orga/kueche', 'GET orga/rundmail', 'POST orga/messages', 'POST orga/programm',
  'POST orga/rooms', 'POST orga/mealpolls', 'POST orga/people/create', 'POST orga/qr', 'POST ' + REG, 'POST ' + REG + '/delete'];
const NUR_HAUPTADMIN = ['GET admin/sicherung/datei', 'POST admin/admins/add', 'POST admin/admins/delete', 'POST admin/admins/relink', 'POST admin/sicherung/hochladen', 'POST admin/sicherung/monatlich', 'POST admin/sicherung/loeschen', 'POST admin/sicherung/zurueck', 'POST admin/verbrauch'];
const AUCH_ADMIN = ['GET admin/admins', 'GET admin/sicherung', 'GET admin/konten', 'GET admin/guv', 'GET admin/euer', 'GET admin/finanzamt', 'GET admin/mail', 'GET admin/stoerungen', 'GET admin/leistung', 'GET admin/verbrauch', 'GET admin/impressum', 'POST cons', 'POST cons/status', 'POST cons/delete'];

it('Rechte: Gast, Orga-Link, Admin und Haupt-Admin kommen genau an ihre Schnittstellen', async () => {
  const haupt = hauptToken = await con();
  expect((await call(C + 'orga/module', { modules: { rechnung: true, ausgaben: true } }, { token: haupt })).status).toBe(200);
  const key = (await call(C + 'orga/keys', { label: 'Theke' }, { token: haupt })).data.key, orga = (await call(C + 'orga/login', { key })).data.token;
  const inv = (await call('admin/admins/add', { username: 'kim' }, { token: haupt })).data, tok = inv.token || String(inv.link || inv.url).match(/[A-Za-z0-9_-]{30,}/)![0];
  const admin = (await call('admin/invite/accept', { token: tok, password: 'noch-ein-passwort-1' })).data.token;
  expect(orga && admin).toBeTruthy();
  const zu = async (r: string, token?: string) => { const [m, p] = r.split(' '); return [401, 403].includes((await call((/^(admin|cons)/.test(p) ? '' : C) + p, m === 'GET' ? undefined : {}, token ? { token } : {})).status); };
  const offen = async (list: string[], token?: string) => { const o: string[] = []; for (const r of list) if (!(await zu(r, token))) o.push(r); return o; };
  expect(await offen([...NUR_ADMIN, ...AUCH_ORGA, ...NUR_HAUPTADMIN, ...AUCH_ADMIN])).toEqual([]); // ohne Anmeldung: alles zu
  expect(await offen([...NUR_ADMIN, ...NUR_HAUPTADMIN, ...AUCH_ADMIN], orga)).toEqual([]);
  expect(await offen(AUCH_ORGA, orga)).toEqual(AUCH_ORGA);
  expect(await offen(NUR_HAUPTADMIN, admin)).toEqual([]);
  expect(await offen([...NUR_ADMIN.filter(r => r !== 'POST orga/keys/delete'), ...AUCH_ADMIN], admin)).toEqual([...NUR_ADMIN.filter(r => r !== 'POST orga/keys/delete'), ...AUCH_ADMIN]);
  expect(await offen(NUR_HAUPTADMIN, haupt)).toEqual(NUR_HAUPTADMIN);
}, 60000);

it('Orga-Link: Betrag, Helfer, Eckdaten der Con und Wiederherstellen der Preise bleiben bei den Admins', async () => {
  const admin = { token: hauptToken }, key = (await call(C + 'orga/keys', { label: 'Theke' }, admin)).data.key, orga = { token: (await call(C + 'orga/login', { key })).data.token };
  expect((await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'Q', privacyText: 'D', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 3000 } }, admin)).status).toBe(200);
  const an = await anmelden('a@example.org'); expect([an.status, an.data.error]).toEqual([201, undefined]);
  const reg = (await call(C + 'orga/anmeldung/liste', undefined, orga)).data.registrations[0], pers = 'orga/anmeldung/person/' + reg.persons[0].id;
  for (const x of [{ amountOverride: 0 }, { helper: true }]) expect((await call(C + 'orga/anmeldung/reg/' + reg.id, x, orga)).status).toBe(403);
  expect((await call(C + pers + '/angaben', { tariffId: 'x' }, orga)).status).toBe(403); expect((await call(C + pers + '/helfer', { helper: true }, orga)).status).toBe(403);
  expect((await call(C + pers + '/angaben', { smoker: 'nein' }, orga)).status).toBe(200); expect((await call(C + 'orga/anmeldung/reg/' + reg.id, { orgaNote: 'zahlt bar' }, orga)).status).toBe(200);
  const h = (await call(C + 'orga/historie', undefined, orga)).data.entries; expect(h.length).toBeGreaterThan(0); expect(h[0].canRestore).toBe(false);
  expect((await call(C + 'orga/historie/wiederherstellen', { id: h[0].id }, orga)).status).toBe(403);
  const c = (await call(C + 'board', undefined, orga)).data.con, voll = { ...c, stamp: c.formStamp };
  for (const x of [{ name: 'Andere Con' }, { subtitle: 'x' }, { startTime: '09:00' }, { place: 'Woanders' }, { theme: '#123456' }]) expect([x, (await call(C + 'orga/settings', { ...voll, ...x }, orga)).status]).toEqual([x, 403]);
  expect((await call(C + 'orga/settings', { ...voll, signupOnlyDuring: false }, orga)).status).toBe(200); // Regeln an den Tischen: weiter erlaubt
}, 60000);
