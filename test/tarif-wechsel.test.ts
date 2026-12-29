// Tarifwechsel durch die Orga: Betrag und Tarif passen auch bei gleichzeitigen Änderungen zusammen; Hinweise auf Rechnung und Überzahlung.
import { beforeAll, expect, it } from 'vitest';
import { C, call, con, DB, gast } from './hilfen-anmeldung';
let T: { token: string }, tariff = '';
beforeAll(async () => {
  T = { token: await con({ admission: 'auto', tariffs: [{ label: 'Halb', kind: 'percent', amount: 50, per: 'night', hint: '' }] }) };
  tariff = (await call(C + 'anmeldung')).data.tariffs[0].id;
});

it('zwei gleichzeitige Tarifwechsel: gespeicherter Betrag passt zu den gespeicherten Tarifen', async () => {
  await call(C + 'anmeldung', { email: 'gleichzeitig@example.org', inviteOk: false, persons: [gast('Anna'), gast('Ben')] });
  const get = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.find((x: any) => x.email === 'gleichzeitig@example.org');
  const [a, b] = (await get()).persons.map((p: any) => p.id), set = (id: string, t: string) => call(C + 'orga/anmeldung/person/' + id + '/angaben', { tariffId: t }, T);
  const bad: string[] = [];
  for (let i = 0; i < 25; i++) {
    await set(a, ''); await set(b, '');
    const rs = await Promise.all([set(a, tariff), call(C + 'orga/anmeldung/person/' + b + '/helfer', { helper: i % 2 === 0 }, T), set(b, tariff)]);
    const r = await get(), want = r.persons.reduce((n: number, p: any) => n + (p.helper ? 0 : p.tariffId ? 1250 : 2500), 0);
    if (r.amount !== want) bad.push(`Runde ${i}: gespeichert ${r.amount}, richtig ${want} (${rs.map(x => x.status)})`);
  }
  expect(bad).toEqual([]);
});

it('Tarifwechsel bei vorhandener Rechnung: Hinweis auf die alte Rechnung wie beim Helfer-Schalter', async () => {
  const a = await call(C + 'anmeldung', { email: 'rechnung@example.org', inviteOk: false, persons: [gast('Anna'), gast('Ben')] });
  expect(a.data.status, JSON.stringify(a.data)).toBe('confirmed');
  await call(C + 'orga/module', { modules: { rechnung: true } }, T);
  expect((await call(C + 'orga/rechnungen/aussteller', { name: 'Verein e. V.', address: 'Weg 1\n12345 Ort', numberPrefix: 'RE-{JJJJ}-', taxNo: '12/345/678' }, T)).status).toBe(200);
  expect((await call(C + 'orga/rechnungen/einstellungen', { variant: 'de', dueDays: 14, auto: 'off', taxMode: 'none', basis: 'small' }, T)).status).toBe(200);
  const r = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.find((x: any) => x.email === 'rechnung@example.org');
  const x = await call(C + 'orga/rechnungen/erstellen', { registrationId: r.id, variant: 'de', recipient: { name: 'Anna Test', address: 'Gasse 1\n12345 Ort' } }, T);
  expect(x.status, JSON.stringify(x.data)).toBeLessThan(300);
  const nr = (await DB().prepare('SELECT number FROM invoices').first()).number;
  const h = await call(C + 'orga/anmeldung/person/' + r.persons[1].id + '/helfer', { helper: true }, T);
  expect(JSON.stringify(h.data.warnings), 'Kontrolle: Helfer-Schalter nennt die Rechnung').toContain(nr);
  await call(C + 'orga/anmeldung/person/' + r.persons[1].id + '/helfer', { helper: false }, T);
  const t = await call(C + 'orga/anmeldung/person/' + r.persons[1].id + '/angaben', { tariffId: tariff }, T);
  expect(t.data, 'Kontrolle: Betrag hat sich geändert').toMatchObject({ ok: true, changed: true });
  expect(JSON.stringify(t.data), 'Hinweis auf Rechnung ' + nr).toContain(nr);
  // Schon bezahlt und jetzt günstiger: auch die Überzahlung nennen
  await call(C + 'orga/anmeldung/person/' + r.persons[1].id + '/angaben', { tariffId: '' }, T);
  await DB().prepare('UPDATE registrations SET paid_ms = ?, paid_amount = 5000 WHERE id = ?').bind(Date.now(), r.id).run();
  const z = await call(C + 'orga/anmeldung/person/' + r.persons[1].id + '/angaben', { tariffId: tariff }, T);
  expect(JSON.stringify(z.data.warnings)).toMatch(/50,00.*12,50/);
});
