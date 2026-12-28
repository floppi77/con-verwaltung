/* Rechtsform und Steuerstatus: Vorschläge gelten nur, wenn sie angehakt sind, und überschreiben nie eine Con, die schon eigene Einstellungen hat. */
import { expect, it } from 'vitest';
import { C, DB, call, con, day } from './hilfen-anmeldung';
// @ts-ignore – Browser-Datei ohne Typen
import { FORMEN, formOf, steuerWahl, vorlageFuer, vorschlaege } from '../public/rechtsform.js';

const cfg = async (slug: string) => JSON.parse((await DB().prepare('SELECT settings FROM cons WHERE slug = ?').bind(slug).first('settings')) || '{}').rechnung;
const neu = (slug: string, A: object) => call('cons', { name: slug, slug, firstDay: day(60), lastDay: day(62), startTime: '14:00', endTime: '12:00' }, A);

it('Speichern, Übernehmen, neue Cons; fremde Einstellungen bleiben', async () => {
  const admin = await con(), A = { token: admin }, P = 'admin/land/rechtsform';
  expect((await call('admin/land', undefined, A)).data).toMatchObject({ form: null, stand: { impressumOff: false, cons: ['Q'] } });
  expect((await call(P, { form: 'ev', steuer: 'klein' })).status).toBe(401);
  expect((await call(P, { form: 'gibtsnicht' }, A)).status).toBe(400);

  // nur speichern, nichts angehakt: nichts ändert sich
  let r = await call(P, { form: 'ev', steuer: 'klein', gut: true, take: [] }, A);
  expect(r.data.form).toEqual({ land: 'DE', form: 'ev', steuer: 'klein', gut: true, neu: { rechnung: false, datenschutz: false } });
  expect(await cfg('qa-con')).toBeUndefined();
  expect((await neu('ohne', A)).status).toBeLessThan(300);
  expect(await cfg('ohne')).toBeUndefined();

  // angehakt: gilt für Cons ohne eigene Einstellungen und für neue
  r = await call(P, { form: 'ev', steuer: 'regel', gut: true, take: ['rechnung', 'datenschutz'] }, A);
  expect(r.data).toMatchObject({ form: { neu: { rechnung: true, datenschutz: false } }, stand: { cons: [] } });
  expect(await cfg('qa-con')).toMatchObject({ taxMode: 'rate', taxRate: 19 });
  await neu('mit', A); expect(await cfg('mit')).toMatchObject({ taxMode: 'rate', taxRate: 19 });

  // schon eingestellt: bleibt
  r = await call(P, { form: 'ev', steuer: 'klein', take: ['rechnung'] }, A);
  expect(await cfg('qa-con')).toMatchObject({ taxMode: 'rate' });
  await neu('klein', A); expect(await cfg('klein')).toMatchObject({ taxMode: 'none', basis: 'small' });

  // Privatveranstaltung: Impressum aus, neue Cons ohne Datenschutzhinweis, bestehende unverändert
  r = await call(P, { form: 'privat', take: ['impressum', 'datenschutz', 'rechnung'] }, A);
  expect(r.data).toMatchObject({ form: { form: 'privat', steuer: '', neu: { rechnung: false, datenschutz: true } }, stand: { impressumOff: true } });
  await neu('privat', A);
  expect((await call('c/privat/orga/anmeldung', undefined, A)).data.settings.privacyOff).toBe(true);
  expect((await call(C + 'orga/anmeldung', undefined, A)).data.settings.privacyOff).toBeFalsy();
  r = await call(P, { form: 'gmbh', steuer: 'offen', take: ['impressum'] }, A);
  expect(r.data.stand.impressumOff).toBe(false);

  // anderes Land: alte Angabe gilt nicht mehr
  await call('admin/land', { land: 'AT' }, A);
  expect((await call('admin/land', undefined, A)).data.form).toBeNull();
});

it('Regeln je Land: jede Form liefert Vorschläge, Vorlage ohne unpassende Zeilen', () => {
  for (const [land, formen] of Object.entries(FORMEN) as [string, any[]][]) {
    expect(formen[0].id).toBe('privat'); expect(new Set(formen.map(f => f.id)).size).toBe(formen.length);
    for (const f of formen) {
      const taxes = steuerWahl(land, f.id); expect(taxes.length > 0).toBe(f.art !== 'privat' && land !== 'US');
      for (const [steuer] of taxes.length ? taxes : [['']]) { const v = vorschlaege({ land, form: f.id, steuer, gut: false }, { impressumOff: false, cons: [] }); expect(v.length).toBeGreaterThan(1); expect(v.every((x: any) => x.titel && x.text)).toBe(true); }
      expect(formOf(land, f.id)).toBe(f);
    }
  }
  expect(vorlageFuer('Text ohne Rechtsform', 'DE', null)).toBe('Text ohne Rechtsform');
});
