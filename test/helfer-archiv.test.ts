import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string; reg?: string; invite?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.210' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.reg) headers['x-reg'] = o.reg;
  if (o.invite) headers['x-invite'] = o.invite;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
let admin = '';
const T = () => ({ token: admin });

it('Helfer ohne Kosten: Haken in der Anmeldung, Helfer-Einladung, Allergien für die Küche', async () => {
  admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Helfer', slug: 'helfer', firstDay: day(20), lastDay: day(22), startTime: '14:00', endTime: '13:00' } })).data.token;
  const C = 'c/helfer/';
  await call('cons/status', { slug: 'helfer', status: 'active' }, T());
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'HF', dayGuests: true, overnight: false, prices: { dayGuest: 1500 } }, T());

  // normale Anmeldung mit Allergie: kostet, Orga setzt „Helfer, ohne Kosten“ → 0 €, wieder aus → berechnet
  const a = await call(C + 'anmeldung', { inviteOk: false, email: 'anna@example.org', persons: [{ firstName: 'Anna', lastName: 'Albers', stay: 'day', days: [day(21)], allergies: 'Erdnüsse' }] });
  expect(a.data.error).toBeUndefined();
  let regs = (await call(C + 'orga/anmeldung/liste', undefined, T())).data;
  const ra = regs.registrations[0];
  expect(ra).toMatchObject({ helper: false, amount: 1500 });
  expect(regs.summary.allergies).toBe(1);
  expect((await call(C + 'orga/anmeldung/reg/' + ra.id, { helper: true }, T())).status).toBe(200);
  regs = (await call(C + 'orga/anmeldung/liste', undefined, T())).data;
  expect(regs.registrations[0]).toMatchObject({ helper: true, amount: 0 });
  expect(regs.summary.money.openCount).toBe(0);
  expect((await call(C + 'anmeldung/meine', undefined, { reg: a.data.token })).data).toMatchObject({ helper: true, amount: 0 });
  await call(C + 'orga/anmeldung/reg/' + ra.id, { helper: false }, T());
  expect((await call(C + 'orga/anmeldung/liste', undefined, T())).data.registrations[0]).toMatchObject({ helper: false, amount: 1500 });

  // Helfer-Einladung (persönlicher Link): Vorbelegung sagt „Helfer“, Anmeldung darüber ist gleich kostenlos
  const l = await call(C + 'orga/einladungen/manuell', { mode: 'link', helper: true, entries: [{ email: 'hugo@example.org', firstName: 'Hugo', lastName: 'Hilft' }] }, T());
  const tok = String(l.data.url).split('#i=')[1];
  expect((await call(C + 'einladung', undefined, { invite: tok })).data).toMatchObject({ email: 'hugo@example.org', helper: true });
  const h = await call(C + 'anmeldung', { inviteOk: false, email: 'hugo@example.org', persons: [{ firstName: 'Hugo', lastName: 'Hilft', stay: 'day', days: [day(20)] }] }, { invite: tok });
  expect(h.data.error).toBeUndefined();
  const rh = (await call(C + 'orga/anmeldung/liste', undefined, T())).data.registrations.find((r: any) => r.email === 'hugo@example.org');
  expect(rh).toMatchObject({ helper: true, amount: 0, amountCalc: 1500 });
  // ohne Helfer-Haken: normaler Link bleibt kostenpflichtig; fremder Schlüssel ändert nichts
  const n = await call(C + 'anmeldung', { inviteOk: false, email: 'nora@example.org', persons: [{ firstName: 'Nora', lastName: 'Normal', stay: 'day', days: [day(20)] }] }, { invite: 'x'.repeat(30) });
  expect((await call(C + 'orga/anmeldung/liste', undefined, T())).data.registrations.find((r: any) => r.email === 'nora@example.org')).toMatchObject({ helper: false, amount: 1500 });
  expect(n.status).toBe(201);

  // Küche: Allergien gut sichtbar
  const k = (await call(C + 'orga/kueche', undefined, T())).data;
  expect(k.allergies).toEqual([expect.objectContaining({ name: 'Anna Albers', text: 'Erdnüsse' })]);
  expect((await call(C + 'orga/kueche')).status).toBe(401);
});

it('Vergangene Cons: eine Woche sichtbar, dann archiviert und nur noch für den Admin', async () => {
  const mk = (slug: string, first: number, last: number) => call('cons', { name: slug, slug, firstDay: day(first), lastDay: day(last), startTime: '10:00', endTime: '12:00', status: 'active' }, T());
  expect((await mk('alt-lang', -14, -10)).status).toBe(201);
  expect((await mk('alt-kurz', -4, -2)).status).toBe(201);
  // öffentliche Liste: die vor 10 Tagen beendete ist archiviert und unsichtbar, die vor 2 Tagen beendete noch da
  const pub = (await call('cons')).data.cons.map((c: any) => c.slug);
  expect(pub).toContain('alt-kurz');
  expect(pub).not.toContain('alt-lang');
  const adm = (await call('cons', undefined, T())).data.cons;
  expect(adm.find((c: any) => c.slug === 'alt-lang').status).toBe('archived');
  const kurz = adm.find((c: any) => c.slug === 'alt-kurz');
  expect(kurz.status).toBe('active');
  expect(kurz.archiveAtMs).toBeGreaterThan(Date.now());
  // Pinnwand der archivierten Con: nur der Admin
  const b = await call('c/alt-lang/board');
  expect(b.status).toBe(410);
  expect(b.data).toMatchObject({ archived: true });
  expect(b.data.error).toMatch(/vorbei/);
  expect((await call('c/alt-lang/board', undefined, T())).status).toBe(200);
  expect((await call('c/alt-lang/anmeldung')).status).toBe(410);
  // Admin macht sie bewusst wieder aktiv: bleibt sichtbar (kein erneutes Archivieren)
  await call('cons/status', { slug: 'alt-lang', status: 'active' }, T());
  expect((await call('cons')).data.cons.map((c: any) => c.slug)).toContain('alt-lang');
  expect((await call('c/alt-lang/board')).status).toBe(200);
  // wieder archivieren und erneut aktivieren geht ebenso
  await call('cons/status', { slug: 'alt-lang', status: 'archived' }, T());
  expect((await call('c/alt-lang/board')).status).toBe(410);
});

it('Unbekannte Con-Adresse: nur ein Hinweis mit Rückweg, keine Pinnwand', async () => {
  for (const p of ['/c/gibt-es-nicht', '/c/gibt-es-nicht/anmeldung', '/c/gibt-es-nicht/verwaltung']) {
    const r = await (exports as any).default.fetch('https://example.com' + p);
    expect(r.status).toBe(404);
    const html = await r.text();
    expect(html).toMatch(/Diese Con gibt es nicht/);
    expect(html).toMatch(/href="\/"/);
    expect(html).not.toMatch(/Tisch eröffnen/);
  }
});

it('Archivierte Cons automatisch löschen: nur auf Admin-Wunsch, ab dem Archivieren gezählt, „Wieder aktiv“ hält an', async () => {
  const { env } = await import('cloudflare:workers');
  const { autoDeleteArchived } = await import('../src/con');
  const DB = (env as any).DB as D1Database;
  const mk = async (slug: string) => { await call('cons', { name: slug, slug, firstDay: day(-200), lastDay: day(-198), startTime: '10:00', endTime: '12:00', status: 'active' }, T()); await call('cons/status', { slug, status: 'archived' }, T()); };
  await mk('archiv-alt'); await mk('archiv-neu'); await mk('archiv-zurueck');
  const month = 31 * 864e5;
  await DB.prepare("UPDATE cons SET archived_ms = ? WHERE slug IN ('archiv-alt', 'archiv-zurueck')").bind(Date.now() - 4 * month).run();
  await DB.prepare("UPDATE cons SET archived_ms = ? WHERE slug = 'archiv-neu'").bind(Date.now() - 2 * month).run();
  // aus (Standard): nichts passiert, kein Löschtermin
  expect(await autoDeleteArchived(env as any)).toEqual([]);
  let list = (await call('cons', undefined, T())).data;
  expect(list.archiveDeleteMonths).toBe(0);
  expect(list.cons.find((c: any) => c.slug === 'archiv-alt').deleteAtMs).toBeNull();
  // nur Admins dürfen einschalten
  expect((await call('admin/archiv-loeschen', { months: 3 })).status).toBe(401);
  expect((await call('admin/archiv-loeschen', { months: 3 }, T())).data.months).toBe(3);
  list = (await call('cons', undefined, T())).data;
  expect(list.archiveDeleteMonths).toBe(3);
  expect(list.cons.find((c: any) => c.slug === 'archiv-neu').deleteAtMs).toBeGreaterThan(Date.now());
  // „Wieder aktiv“: kein Löschtermin mehr
  await call('cons/status', { slug: 'archiv-zurueck', status: 'active' }, T());
  expect(await autoDeleteArchived(env as any)).toEqual(['archiv-alt']);
  const slugs = (await call('cons', undefined, T())).data.cons.map((c: any) => c.slug);
  expect(slugs).not.toContain('archiv-alt');
  expect(slugs).toContain('archiv-neu');
  expect(slugs).toContain('archiv-zurueck');
  // ausschalten
  expect((await call('admin/archiv-loeschen', { months: 0 }, T())).data.months).toBe(0);
  expect(await autoDeleteArchived(env as any, Date.now() + 12 * month)).toEqual([]);
});

it('Admin: Orga-Links wieder anzeigen; Allergie-Angaben löschen (Anmeldung und Küche) – nicht über einen Orga-Link', async () => {
  await call('cons', { name: 'Kueche', slug: 'kueche-x', firstDay: day(20), lastDay: day(21), startTime: '10:00', endTime: '12:00', status: 'active' }, T());
  const C = 'c/kueche-x/';
  const key = (await call(C + 'orga/keys', { label: 'Theke' }, T())).data.key;
  const k = (await call(C + 'orga/keys', undefined, T())).data.keys[0];
  expect(k).toMatchObject({ label: 'Theke', viewable: true });
  expect((await call(C + 'orga/keys/show', { id: k.id }, T())).data.key).toBe(key);
  const O = { token: (await call(C + 'orga/login', { key })).data.token };
  expect([401, 403]).toContain((await call(C + 'orga/keys/show', { id: k.id }, O)).status);
  // Spaß-Allergie
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'KX', dayGuests: true, overnight: false, meals: { offered: true, dayGuests: 'required' }, prices: { dayGuest: 1000 } }, T());
  await call(C + 'anmeldung', { email: 'floppi@example.org', inviteOk: false, persons: [{ firstName: 'Jo', lastName: 'Spaß', stay: 'day', days: [day(20)], allergies: 'Arbeit' }] });
  const reg = (await call(C + 'orga/anmeldung/liste', undefined, T())).data.registrations[0];
  await call(C + 'orga/anmeldung/reg/' + reg.id, { status: 'confirmed', notify: false }, T());
  const a = (await call(C + 'orga/kueche', undefined, T())).data.allergies;
  expect(a).toEqual([expect.objectContaining({ text: 'Arbeit', ref: { kind: 'reg', id: reg.persons[0].id } })]);
  expect((await call(C + 'orga/kueche/allergie-loeschen', a[0].ref, O)).status).toBe(403); // Orga-Link: nein
  expect((await call(C + 'orga/kueche/allergie-loeschen', a[0].ref, T())).data.ok).toBe(true);
  expect((await call(C + 'orga/kueche', undefined, T())).data.allergies).toEqual([]);
  expect((await call(C + 'orga/anmeldung/liste', undefined, T())).data.registrations[0].persons[0].allergies).toBe('');
});
