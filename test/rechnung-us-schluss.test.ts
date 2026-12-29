// USA: Die Steuer wird bei der Anmeldung je Person aufgeschlagen und gerundet. Anzahlungs- und Schlussrechnung ergeben zusammen genau diese Steuer.
import { expect, it } from 'vitest';
import { DB, call, con, day, gast } from './hilfen-anmeldung';

const rund = (a: bigint, b: bigint) => Number((2n * a + b) / (2n * b));

it('Anzahlung und Schlussrechnung: zusammen dieselbe Steuer wie bei der Anmeldung, auf den Cent', async () => {
  const T = { token: await con() }, slug = 'usa', C = 'c/' + slug + '/';
  expect((await call('admin/land', { land: 'US' }, T)).status).toBe(200); expect((await call('admin/currency', { currency: 'USD' }, T)).status).toBe(200);
  await call('cons', { name: 'US Con', slug, firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' }, T); await call('cons/status', { slug, status: 'active' }, T);
  expect((await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'U', privacyText: 'D', dayGuests: true, overnight: false, admission: 'auto', prices: { dayGuest: 1995 }, salesTax: '8.875' }, T)).status).toBe(200);
  await call(C + 'orga/module', { modules: { rechnung: true } }, T); await call(C + 'orga/rechnungen/aussteller', { name: 'Club Inc.', address: '1 Main St\nAustin, TX', numberPrefix: 'US-' }, T);
  const cfg = (await call(C + 'orga/rechnungen', undefined, T)).data.cfg; expect((await call(C + 'orga/rechnungen/einstellungen', { ...cfg, variant: 'en-US' }, T)).status).toBe(200);
  for (const n of [2, 3, 4, 5, 6]) {
    const x = await call(C + 'anmeldung', { email: n + '@example.org', inviteOk: false, persons: Array.from({ length: n }, (_, i) => gast('P' + 'abcdef'[i])) }); expect(x.status, JSON.stringify(x.data)).toBe(201);
    const r = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.find((y: any) => y.email === n + '@example.org'), tax = n * rund(1995n * 8875n, 100000n);
    expect(r.amount).toBe(n * 1995 + tax); expect((await call(C + 'orga/anmeldung/reg/' + r.id, { paid: true, paidAmount: 777 }, T)).status).toBe(200);
    const make = async (advance: boolean) => { const m = await call(C + 'orga/rechnungen/erstellen', { registrationId: r.id, recipient: { name: 'Ann', address: 'Street 1' }, advance }, T); expect(m.status, JSON.stringify(m.data)).toBe(201);
      return JSON.parse((await DB().prepare('SELECT data FROM invoices WHERE id = ?').bind(m.data.id).first()).data); };
    const a = await make(true), f = await make(false); expect([a.gross + f.gross, a.tax + f.tax, a.net + f.net]).toEqual([r.amount, tax, n * 1995]);
    for (const s of [a, f]) { expect(s.net + s.tax).toBe(s.gross); expect(s.lines.reduce((x: number, l: any) => x + l.tax, 0)).toBe(s.tax); expect(s.lines.reduce((x: number, l: any) => x + l.total, 0)).toBe(s.gross); }
  }
});
