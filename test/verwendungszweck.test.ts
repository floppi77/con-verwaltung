import { expect, it, vi } from 'vitest';
import { C, anmelden, call, con, gast } from './hilfen-anmeldung';

/* „Name im Verwendungszweck“: überall, wo die Überweisung erklärt wird, steht der Name der anmeldenden Person dabei */
it('Verwendungszweck: nur die Nummer oder mit Namen – in Mails, „Meine Anmeldung“ und Vorschau', async () => {
  const settings = { admission: 'orga', paymentText: 'Bitte an DE00 mit „{Verwendungszweck}“.' }, T = { token: await con(settings) };
  const save = (o: object) => call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'Q', privacyText: 'D', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 2500 }, ...settings, ...o }, T);
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);
  const mails: any[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    if ((typeof input === 'string' ? input : (input as Request).url).startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    const a = await anmelden('anna@example.org', [{ ...gast('Anna'), lastName: 'Fliege' }, gast('Ben')]), b = await anmelden('cora@example.org', [gast('Cora')]);
    const regs = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations, id = (m: string) => regs.find((r: any) => r.email === m).id;
    const zusage = (ids: string[]) => call(C + 'orga/anmeldung/entscheiden', { decision: 'zusage', ids, subject: 'Zusage', body: 'Hallo {Vorname}, Nummer {Nummer}, Zweck {Verwendungszweck}\n{Zahlung}' }, T);
    // aus (Standard): nur die Nummer
    await zusage([id('cora@example.org')]);
    expect(mails.find(m => m.subject === 'Zusage').body).toMatch(/Nummer Q-0002, Zweck Q-0002\nFälliger Betrag: 25,00\s€\n\nBitte an DE00 mit „Q-0002“\./);
    expect((await call(C + 'anmeldung/meine', undefined, { reg: b.data.token })).data).toMatchObject({ ref: 'Q-0002', payRef: 'Q-0002' });

    // an: Vor- und Nachname der ersten Person; {Nummer} bleibt die Nummer
    expect((await save({ refName: true })).data.settings.refName).toBe(true);
    mails.length = 0;
    await zusage([id('anna@example.org')]);
    const m = mails.find(x => x.to === 'anna@example.org');
    expect(m.body).toMatch(/Nummer Q-0001, Zweck Q-0001 Anna Fliege\nFälliger Betrag: 50,00\s€\n\nBitte an DE00 mit „Q-0001 Anna Fliege“\./);
    const mine = (await call(C + 'anmeldung/meine', undefined, { reg: a.data.token })).data;
    expect(mine).toMatchObject({ ref: 'Q-0001', payRef: 'Q-0001 Anna Fliege' });
    expect(mine.paymentText).toBe('Bitte an DE00 mit „Q-0001 Anna Fliege“.');
    // Nachrücken einzeln: eigene Mail der App
    await call(C + 'orga/anmeldung/reg/' + id('cora@example.org'), { status: 'waitlist' }, T);
    mails.length = 0;
    await call(C + 'orga/anmeldung/reg/' + id('cora@example.org'), { status: 'confirmed' }, T);
    expect(mails.find(x => /^Du bist dabei/.test(x.subject)).body).toMatch(/\(Q-0002\)\.\n\nBetrag: 25,00\s€\n\nBitte an DE00 mit „Q-0002 Cora Test“\./);

    // Vorschau der Texte: ganze Zusage-Mail mit Beispielperson, auch mit noch nicht gespeichertem Kürzel
    const v = (await call(C + 'orga/anmeldung/texte-vorschau', { infoText: '', privacyText: '', paymentText: 'An DE00: {Verwendungszweck}', refPrefix: 'neu', refName: true,
      mailSubject: 'Zusage: {Con}', mailBody: 'Hallo {Vorname},\n\ndu bist dabei!\n\n{Zahlung}' }, T)).data;
    expect(v.ref).toBe('NEU-0042 Anna Beispiel');
    expect(v.mail.subject).toBe('Zusage: Q');
    expect(v.mail.text).toMatch(/^Hallo Anna,\n\ndu bist dabei!\n\nFälliger Betrag: 42,00\s€\n\nAn DE00: NEU-0042 Anna Beispiel\n/);
    expect(v.mail.text).toContain('Deine Anmeldung ansehen, ändern oder stornieren:');

    // Zahlungstext ohne {Verwendungszweck}: dann setzt die App ihn dazu – genau einmal
    await save({ refName: true, paymentText: 'Konto: DE00' });
    await anmelden('dora@example.org', [gast('Dora')]); mails.length = 0;
    await zusage([(await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.find((r: any) => r.email === 'dora@example.org').id]);
    expect(mails.find(x => x.to === 'dora@example.org' && x.subject === 'Zusage').body).toMatch(/\nBitte überweise 25,00\s€\.\nVerwendungszweck: Q-0003 Dora Test\n\nKonto: DE00\n/);
    await call(C + 'orga/anmeldung/reg/' + id('cora@example.org'), { status: 'waitlist' }, T); mails.length = 0;
    await call(C + 'orga/anmeldung/reg/' + id('cora@example.org'), { status: 'confirmed' }, T);
    expect(mails.find(x => /^Du bist dabei/.test(x.subject)).body).toMatch(/Betrag: 25,00\s€\nVerwendungszweck: Q-0002 Cora Test\n\nKonto: DE00/);
  } finally { globalThis.fetch = orig; }
});

/* Kontodaten im Feld bei „Überweisung“ genügen; stehen sie außerdem noch in der Zahlungsinfo, erscheint trotzdem alles nur einmal */
it('Kontodaten nur im Feld, nur im Text oder in beidem: überall genau einmal', async () => {
  const T = { token: (await call('admin/login', { username: 'admin', password: 'geheim-genug-123' })).data.token as string }, IBAN = 'DE89 3704 0044 0532 0130 00', name = 'Spieleverein Musterstadt e. V.';
  const feld = { payHolder: name, payIban: IBAN, payBic: 'COBADEFFXXX' }, leer = { payHolder: '', payIban: '', payBic: '' };
  const imText = 'Bitte überweise den Betrag auf folgendes Konto.\n\nName: ' + name + '\nIBAN: ' + IBAN + '\nBIC: COBADEFFXXX\nVerwendungszweck: {Verwendungszweck}';
  const mails: any[] = [], orig = globalThis.fetch, oft = (t: string, x: string) => t.split(x).length - 1;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    if ((typeof input === 'string' ? input : (input as Request).url).startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    let i = 0;
    for (const [was, set] of Object.entries({ feld: { ...feld, paymentText: '' }, beides: { ...feld, paymentText: imText }, text: { ...leer, paymentText: imText }, hinweis: { ...feld, paymentText: 'Bitte innerhalb von 14 Tagen.' } })) {
      const r = await call(C + 'orga/anmeldung/einstellungen', { enabled: true, admission: 'orga', refPrefix: 'Q', refName: true, privacyText: 'D', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 2500 }, ...set }, T); expect([was, r.status, r.data.error]).toEqual([was, 200, undefined]);
      const mail = 'konto' + i++ + '@example.org', a = await anmelden(mail, [gast('Kai')]), reg = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.find((x: any) => x.email === mail); mails.length = 0;
      await call(C + 'orga/anmeldung/entscheiden', { decision: 'zusage', ids: [reg.id], subject: 'Zusage', body: 'Hallo {Vorname}\n{Zahlung}' }, T);
      const m = (await call(C + 'anmeldung/meine', undefined, { reg: a.data.token })).data, zweck = m.payRef; expect(zweck).toMatch(/^Q-\d{4} Kai Test$/);
      const zusage = mails.find(x => x.to === mail && x.subject === 'Zusage').body as string; for (const x of [IBAN, name, 'COBADEFFXXX', zweck]) expect(oft(zusage, x), was + ' Zusage: ' + x).toBe(1);
      // „Meine Anmeldung“: Text der Orga plus Box mit den Zeilen zum Kopieren
      const seite = m.paymentText + '\n' + (m.pay ? m.pay.rows.map((x: string[]) => x[1]).join('\n') + '\n' + m.pay.ref : ''); for (const x of [IBAN, name, 'COBADEFFXXX', zweck]) expect(oft(seite, x), was + ' Seite: ' + x).toBe(1);
      if (was === 'beides') expect(m.paymentText).toBe('Bitte überweise den Betrag auf folgendes Konto.'); if (was === 'hinweis') expect(m.paymentText).toBe('Bitte innerhalb von 14 Tagen.'); if (was === 'feld') expect(m.paymentText).toBe('');
      // Link neu anfordern: auch diese Mail nennt alles genau einmal
      mails.length = 0; await call(C + 'anmeldung/link', { email: mail }); const link = await vi.waitFor(() => { const x = mails.find(y => y.to === mail); if (!x) throw new Error('noch keine Mail'); return x.body as string; }, 3000); for (const x of [IBAN, name, 'COBADEFFXXX', zweck]) expect(oft(link, x), was + ' Link: ' + x).toBe(1);
      const v = (await call(C + 'orga/anmeldung/texte-vorschau', { infoText: '', privacyText: '', mailSubject: 'Z', mailBody: '{Zahlung}', refPrefix: 'Q', refName: true, ...set }, T)).data; expect(oft(v.mail.text, IBAN), was + ' Vorschau').toBe(1); if (v.pay) expect(oft(v.ownPaymentText, IBAN)).toBe(0);
    }
  } finally { globalThis.fetch = orig; }
});
