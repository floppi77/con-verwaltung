import { expect, it } from 'vitest';
import { bis } from './hilfen-warten';
import { C, DB, anmelden, call, con, day, gast } from './hilfen-anmeldung';

/* Mail nach einer eigenen Änderung: eigener Betreff, Liste der Änderungen, Persönliches nie mit Inhalt, ohne Änderung keine Mail */
it('nennt, was neu ist – auf Deutsch und Englisch', async () => {
  const T = { token: await con({ admission: 'auto', askAllergies: true }) };
  await call(C + 'orga/module', { modules: { rechnung: true } }, T); await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);
  const mails: { to: string; subject: string; body: string }[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (i: RequestInfo, o?: RequestInit) => {
    const u = typeof i === 'string' ? i : (i as Request).url; if (!u.startsWith('https://script.google.com/')) return orig(i as any, o);
    const m = JSON.parse(String(o?.body)); if (m.to) mails.push({ to: m.to, subject: m.subject, body: String(m.body ?? m.text ?? '') }); return new Response(JSON.stringify(m.to ? { ok: true } : { ok: false, error: 'to' }));
  }) as typeof fetch;
  try {
    const { token, ref } = (await anmelden('a@example.org', [gast('Anna')])).data, own = { reg: token }, changed = () => mails.filter(m => /geändert|changed/.test(m.subject));
    await bis(() => mails.length === 1); expect(changed()).toHaveLength(0);
    const id = (await call(C + 'anmeldung/meine', undefined, own)).data.persons[0].id;
    const save = async (person: object, extra: object = {}, lang = 'de') => { await DB().prepare("DELETE FROM lockouts WHERE key LIKE 'reg-changed:%'").run();
      const r = await call(C + 'anmeldung/meine', { email: 'a@example.org', inviteOk: false, persons: [{ ...gast('Anna'), id, ...person }], ...extra }, { ...own, headers: { cookie: 'cv_lang=' + lang } }); expect(r.status, JSON.stringify(r.data)).toBe(200); };
    await save({}); await save({ allergies: 'Haselnuss', days: [day(31)] }); await bis(() => changed().length === 1);
    expect(changed()[0].subject).toBe('Anmeldung ' + ref + ' geändert – Q');
    expect(changed()[0].body).toContain('Das ist neu:\n• Anna Test – Aufenthalt: Teilnahme am'); expect(changed()[0].body).toContain('• Anna Test – geändert: Allergien\n'); expect(changed()[0].body).not.toContain('Haselnuss');
    // nur die Rechnungsadresse bzw. die Einwilligung: auch das ist eine Änderung
    const same = { allergies: 'Haselnuss', days: [day(31)] }, billing = { name: 'Anna Test', company: '', address: 'Weg 1\n12345 Ort', vatId: '', reference: '' };
    await save(same, { billing }); await bis(() => changed().length === 2); expect(changed()[1].body).toContain('Das ist neu:\n• Rechnungsadresse\n'); expect(changed()[1].body).not.toContain('Weg 1');
    await save(same, { billing }); await save(same, { billing, inviteOk: true }); await bis(() => changed().length === 3); expect(changed()[2].body).toContain('• Einladungen zu künftigen Cons: ja');
    await save({ days: [day(31)] }, { billing, inviteOk: true }, 'en'); await bis(() => changed().length === 4);
    expect(changed()[3].subject).toBe('Registration ' + ref + ' changed – Q'); expect(changed()[3].body).toContain('What has changed:\n• Anna Test – changed: Allergies\n');
  } finally { globalThis.fetch = orig; }
});
