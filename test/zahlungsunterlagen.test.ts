import { expect, it } from 'vitest';
import { C, DB, anmelden, call, con, gast } from './hilfen-anmeldung';

/* Datenschutz-Vorlage: „Zahlungsunterlagen (Name, Betrag, Verwendungszweck, Zahlungsdatum) bewahren wir auf“. */
it('Zahlungen überstehen „Anmeldedaten löschen“ und das Löschen der Con – nur Admins sehen und löschen sie', async () => {
  const admin = await con();
  await anmelden('a@example.org');
  await anmelden('b@example.org', [gast('Ben')]); // unbezahlt: nichts aufzubewahren
  const regs = (await call(C + 'orga/anmeldung/liste', undefined, { token: admin })).data.registrations;
  await call(C + 'orga/anmeldung/reg/' + regs.find((r: any) => r.email === 'a@example.org').id, { paid: true }, { token: admin });
  expect((await call(C + 'orga/datenschutz', undefined, { token: admin })).data.regs.payments).toBe(1);
  expect((await call(C + 'orga/datenschutz/anmeldungen', { confirm: 'LÖSCHEN' }, { token: admin })).status).toBe(200);
  const rows = (await DB().prepare('SELECT ref, name, amount, paid_ms FROM payment_records').all()).results;
  expect(rows).toEqual([expect.objectContaining({ ref: 'Q-0001', name: 'Anna Test', amount: 2500 })]);
  expect((await call('admin/zahlungen')).status).toBe(401);
  const g = (await call('admin/zahlungen', undefined, { token: admin })).data.groups;
  expect(g).toEqual([expect.objectContaining({ conName: 'Q', count: 1, sum: 2500 })]);
  const csv = (await call('admin/zahlungen/csv', { conId: g[0].conId }, { token: admin })).data;
  expect(csv.filename).toBe('zahlungen-q.csv');
  expect(csv.csv).toContain('Q;Q-0001;Anna Test;25,00;');
  // ganze Con gelöscht: die Unterlagen bleiben
  await DB().prepare('DELETE FROM payment_records').run();
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'Q', privacyText: 'D', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 2500 } }, { token: admin });
  expect((await anmelden('c@example.org', [gast('Cora')])).status).toBe(201);
  await DB().prepare("UPDATE registrations SET status = 'confirmed', paid_ms = 1700000000000, paid_amount = 2500 WHERE email = 'c@example.org'").run();
  const { deleteConStmts } = await import('../src/con');
  const { env } = await import('cloudflare:workers');
  await DB().batch(deleteConStmts(env as any, g[0].conId));
  expect((await call('admin/zahlungen', undefined, { token: admin })).data.groups).toEqual([expect.objectContaining({ count: 1, sum: 2500 })]);
  expect((await call('admin/zahlungen/loeschen', { conId: g[0].conId, confirm: 'ja' }, { token: admin })).status).toBe(400);
  expect((await call('admin/zahlungen/loeschen', { conId: g[0].conId, confirm: 'LÖSCHEN' }, { token: admin })).data.deleted).toBe(1);
  expect((await call('admin/zahlungen', undefined, { token: admin })).data.groups).toEqual([]);
});
