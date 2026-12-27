import { env, exports } from 'cloudflare:workers';
// Gemeinsamer Aufbau: eine Con „qa-con“ mit offener Anmeldung (Tagesgäste 25 €). Je Testdatei nur einmal con() aufrufen.
export const call = async (path: string, body?: unknown, o: { token?: string; reg?: string; ip?: string; invite?: string; person?: string; headers?: Record<string, string> } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': o.ip || '203.0.113.' + Math.floor(1 + Math.random() * 250) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  Object.assign(headers, o.headers);
  if (o.reg) headers['x-reg'] = o.reg;
  if (o.invite) headers['x-invite'] = o.invite;
  if (o.person) headers['x-person'] = o.person;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json().catch(() => null)) as any };
};
export const DB = () => (env as any).DB;
export const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
export const C = 'c/qa-con/';
export async function con(settings: Record<string, unknown> = {}) {
  const s = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Q', slug: 'qa-con', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' } }));
  const admin = s.data?.token;
  if (!admin) throw new Error('setup: ' + JSON.stringify(s));
  await call('cons/status', { slug: 'qa-con', status: 'active' }, { token: admin });
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'Q', privacyText: 'D', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 2500 }, ...settings }, { token: admin });
  return admin;
}
export const gast = (name: string) => ({ firstName: name, lastName: 'Test', stay: 'day', days: [day(30)] });
export const anmelden = (mail: string, persons = [gast('Anna')]) => call(C + 'anmeldung', { email: mail, inviteOk: false, persons });
