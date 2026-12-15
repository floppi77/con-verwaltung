// Gemeinsame Helfer für Konto-Tests: eine Con „qa-con“, Konten über Anmeldung und Zugangs-Link.
import { exports } from 'cloudflare:workers';
import { expect } from 'vitest';
import { base32Decode, codeAt, stepOf } from '../src/totp';
import { C, DB, day } from './hilfen-anmeldung';
export { C, DB, day };

export type O = { token?: string; reg?: string; person?: string; account?: string; ip?: string };
export const call = async (path: string, body?: unknown, o: O = {}) => {
  const h: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': o.ip || '198.51.100.7' };
  if (o.token) h.authorization = 'Bearer ' + o.token;
  if (o.reg) h['x-reg'] = o.reg;
  if (o.person) h['x-person'] = o.person;
  if (o.account) h['x-account'] = o.account;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json().catch(() => null)) as any };
};
export const person = (first: string) => ({ firstName: first, lastName: 'Test', stay: 'day', days: [day(30)] });
export const code = (secret: string, off = 0) => codeAt(base32Decode(secret.replace(/\s/g, '')), stepOf(Date.now()) + off);
export const kostenlos = { admission: 'auto', prices: { dayGuest: 0 } };

/** Anmeldung (kostenlos, sofort angemeldet) → Orga holt den Zugangs-Link → Passwort festlegen. */
export async function konten(admin: string, namen: string[]) {
  const r = await call(C + 'anmeldung', { email: 'fam@example.org', inviteOk: false, persons: namen.map(person) });
  expect(r.data.status).toBe('confirmed');
  const id = (await call(C + 'orga/anmeldung/liste', undefined, { token: admin })).data.registrations[0].id;
  const z = await call(C + 'orga/anmeldung/reg/' + id + '/zugang', {}, { token: admin });
  const out = [];
  for (const p of z.data.people) {
    const set = await call(C + 'konto/einrichten', { token: p.link.split('#konto=')[1], password: 'passwort-' + p.username });
    out.push({ username: p.username as string, password: 'passwort-' + p.username, account: set.data.account.token as string, person: set.data.person.token as string, personId: set.data.person.person.id as string });
  }
  return out;
}

/** Selbstversorger-Con: eine Person meldet sich mit Kochzusage an. Gibt die Teilnehmer-Sitzung zurück. */
export async function kochAnmeldung(admin: string, name = 'Dora', mail = 'dora@example.org') {
  if (!(await call(C + 'anmeldung')).data.mealQuestions?.length) {
    await call(C + 'orga/meals', { essen: {}, selfCater: true }, { token: admin });
    await call(C + 'orga/mealpolls', { signup: true, title: 'Mittagessen', slots: [{ day: day(30), meal: 'mittag' }] }, { token: admin });
  }
  const slot = (await call(C + 'anmeldung')).data.mealQuestions[0].slots[0].id;
  const r = await call(C + 'anmeldung', { email: mail, inviteOk: false, persons: [{ ...person(name), mealAnswers: { [slot]: true }, cookOffers: { [slot]: 'Kartoffelsalat' } }] });
  expect(r.status).toBe(201);
  return r.data.token as string;
}
