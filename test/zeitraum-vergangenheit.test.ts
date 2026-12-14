import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { autoPurge } from '../src/purge';
import { C, DB, anmelden, call, con, day } from './hilfen-anmeldung';

/* Automatisches Löschen stellt nur ein Admin ein. Ein Orga-Link darf es nicht durch Verschieben des Zeitraums auslösen. */
it('Orga-Link verschiebt die Con in die Vergangenheit', async () => {
  const admin = await con();
  await anmelden('a@example.org');
  expect((await call(C + 'orga/datenschutz/automatik', { step: 'regs', days: 1, confirm: 'LÖSCHEN' }, { token: admin })).status).toBe(200);
  const key = (await call(C + 'orga/keys', { label: 'Helfer' }, { token: admin })).data.key;
  const orga = (await call(C + 'orga/login', { key })).data.token;
  const r = await call(C + 'orga/settings', { name: 'Q', subtitle: '', firstDay: day(-10), lastDay: day(-8), startTime: '14:00', endTime: '13:00' }, { token: orga });
  const geloescht = await autoPurge(env as any); // läuft live alle 20 Minuten
  const rest = await DB().prepare("SELECT COUNT(*) AS n FROM registrations WHERE status != 'purged'").first();
  expect(r.status, 'Orga-Link abgelehnt').toBe(403);
  expect(rest.n, 'Anmeldungen nach dem Verschieben').toBe(1);

  // Admin: erst Rückfrage, dann gespeichert – gelöscht wird trotzdem erst nach der eingestellten Frist ab jetzt
  const past = { name: 'Q', subtitle: '', firstDay: day(-10), lastDay: day(-8), startTime: '14:00', endTime: '13:00' };
  const ask = await call(C + 'orga/settings', past, { token: admin });
  expect(ask.status).toBe(409);
  expect(ask.data.confirmPast).toBe(true);
  expect((await call(C + 'orga/settings', { ...past, confirmPast: true }, { token: admin })).status).toBe(200);
  expect(await autoPurge(env as any), 'nicht sofort').toEqual([]);
  expect(await autoPurge(env as any, Date.now() + 2 * 864e5), 'nach der Frist (1 Tag)').toEqual(['Q: Anmeldedaten']);
});

it('„Ende in einer Stunde“ zählt wie vorbei, wenn automatisches Löschen an ist', async () => {
  const { endTooSoon } = await import('../src/con');
  const now = 1_000_000_000_000, h = 3600e3, d = 24 * h;
  expect(endTooSoon(now + 90 * d, now + h, true, now)).toBe(true);
  expect(endTooSoon(now + 90 * d, now + h, false, now)).toBe(false); // ohne Automatik droht nur das Archiv
  expect(endTooSoon(now + 90 * d, now + 30 * d, true, now)).toBe(false); // Con früher, aber noch weit weg
  expect(endTooSoon(now + h, now + 2 * h, true, now)).toBe(false); // nach hinten geht immer
});

it('die Orga darf das Ende einer laufenden oder kommenden Con weiter verschieben', async () => {
  const { movesIntoPast } = await import('../src/con');
  const now = 1_000_000_000_000, h = 3600e3;
  expect(movesIntoPast(now + 48 * h, now + 24 * h, now)).toBe(false); // Zukunft bleibt Zukunft
  expect(movesIntoPast(now - 48 * h, now - 24 * h, now)).toBe(false); // vorbei, Ende nach hinten
  expect(movesIntoPast(now - 48 * h, now - 48 * h - 60e3, now)).toBe(false); // „24:00“ als 23:59
  expect(movesIntoPast(now + 48 * h, now - h, now)).toBe(true);
});
