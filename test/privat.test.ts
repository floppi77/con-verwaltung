import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

/* Private Veranstaltungen: Datenschutzhinweis (je Con) und Impressum (Instanz) abschaltbar. */
const call = async (path: string, body?: unknown, token?: string) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + Math.floor(Math.random() * 200) };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => null) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
it('Private Veranstaltung: Datenschutzhinweis und Impressum abschaltbar', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Privat', slug: 'privat', firstDay: day(20), lastDay: day(22), startTime: '14:00', endTime: '13:00' } })).data.token;
  const C = 'c/privat/';
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'PR', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 0 }, privacyText: 'Datenschutz: kontakt@example.org' }, admin);
  const checks = async () => (await call(C + 'orga/pruefung', undefined, admin)).data.checks.map((c: any) => c.text) as string[];
  let form = (await call(C + 'anmeldung')).data;
  expect(form.privacyOff).toBe(false);
  expect(form.privacyText).toMatch(/kontakt@example\.org/);
  expect((await checks()).some(t => /^Es gibt kein Impressum/.test(t))).toBe(true);

  // Datenschutzhinweis aus: Formular ohne Text, Vorabprüfung meldet nichts dazu (auch nicht, wenn der Text leer ist)
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'PR', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 0 }, privacyText: '', privacyOff: true }, admin);
  form = (await call(C + 'anmeldung')).data;
  expect(form.privacyOff).toBe(true);
  expect(form.privacyText).toBe('');
  expect((await checks()).some(t => /Datenschutztext/.test(t))).toBe(false);
  // ohne Bestätigung anmelden geht (der Server verlangt sie ohnehin nicht)
  const a = await call(C + 'anmeldung', { inviteOk: false, email: 'p@example.org', persons: [{ firstName: 'P', lastName: 'Q', stay: 'day', days: [day(20)] }] });
  expect(a.status).toBe(201);

  // Impressum aus: Text bleibt gespeichert, aber kein Link und kein Hinweis
  await call('admin/impressum', { text: 'Verein\nStraße 1' }, admin);
  expect((await call('status')).data.impressum).toBe(true);
  const off = await call('admin/impressum', { text: 'Verein\nStraße 1', off: true }, admin);
  const disabled = { text: 'Verein\nStraße 1', off: true, contact: '', mail: false };
  expect(off.data).toEqual(disabled);
  expect((await call('status')).data.impressum).toBe(false);
  expect((await call('admin/impressum', undefined, admin)).data).toEqual({ ...disabled, form: null });
  expect((await checks()).some(t => /Impressum/.test(t))).toBe(false);
  const page = await (await (exports as any).default.fetch('https://example.com/c/privat')).text();
  expect(page).not.toContain('data-impressum');
  // ohne „off“ im Speichern bleibt die Einstellung
  await call('admin/impressum', { text: 'Verein\nStraße 2' }, admin);
  expect((await call('admin/impressum', undefined, admin)).data.off).toBe(true);
  await call('admin/impressum', { text: 'Verein\nStraße 2', off: false }, admin);
  expect((await call('status')).data.impressum).toBe(true);
});
