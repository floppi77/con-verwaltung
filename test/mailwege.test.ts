import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { buildMessage, type Conn, encodeWord, MailError, smtpSend } from '../src/mailsend';
import { mailLeft, mailPerDay, sendMail } from '../src/mail';

const call = async (path: string, body?: unknown, o: { token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.150' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const DB = (env as any).DB as D1Database;
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
let T: { token: string };
/** fetch abfangen: Anfragen an die Versanddienste mitschreiben und mit `answer` beantworten. */
async function withFetch(answer: (url: string, init: RequestInit) => Response, fn: (calls: { url: string; init: RequestInit }[]) => Promise<void>) {
  const calls: { url: string; init: RequestInit }[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (/brevo|mailjet|mailgun|script\.google/.test(url)) { calls.push({ url, init: init || {} }); return answer(url, init || {}); }
    return orig(input as any, init);
  }) as typeof fetch;
  try { await fn(calls); } finally { globalThis.fetch = orig; }
}

it('Alte Einstellung (Apps Script ohne „kind“) gilt weiter – mit 90 Mails am Tag', async () => {
  T = { token: (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Mailwege', slug: 'mailwege', firstDay: day(10), lastDay: day(11), startTime: '10:00', endTime: '12:00' } })).data.token };
  await DB.prepare("INSERT INTO settings (key, value) VALUES ('mail', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(JSON.stringify({ url: 'https://script.google.com/macros/s/ALT_123/exec', secret: 'alt-geheim-alt-geheim' })).run();
  expect(await mailPerDay(env as any)).toBe(90);
  expect((await call('admin/mail', undefined, T)).data).toMatchObject({ configured: true, kind: 'appsscript', perDay: 90 });
  await withFetch(() => new Response('{"ok":true}'), async calls => {
    expect((await call('admin/mail/test', { to: 'ich@example.org' }, T)).data.ok).toBe(true);
    expect(JSON.parse(String(calls[0].init.body))).toMatchObject({ secret: 'alt-geheim-alt-geheim', to: 'ich@example.org' });
  });
});

it('Google-Skript mit neu kopiertem Code: Der vorgemerkte Schlüssel gilt, sobald das Skript ihn verlangt; der alte wird nie angezeigt', async () => {
  let imSkript = 'alt-geheim-alt-geheim'; const raus: any[] = [];
  const skript = (_: string, i: RequestInit) => { const d = JSON.parse(String(i.body)); if (d.secret !== imSkript) return new Response('{"ok":false,"error":"secret"}'); if (d.caps) return new Response('{"ok":true,"att":true}'); raus.push(d); return new Response('{"ok":true}'); };
  const cfg = async () => JSON.parse((await DB.prepare("SELECT value FROM settings WHERE key = 'mail'").first<{ value: string }>())!.value), senden = () => sendMail(env as any, { kind: 'sonstige' }, 'wer@example.org', 'Hallo', 'Text');
  for (const p of ['admin/mail/schluessel', 'admin/mail/pruefen']) expect((await call(p, { secret: 'x'.repeat(32) })).status).toBe(401);
  expect((await call('admin/mail/schluessel', { secret: 'kurz' }, T)).status).toBe(400);
  await withFetch(skript, async () => {
    expect((await call('admin/mail/pruefen', {}, T)).data).toEqual({ checked: true, ok: true, attachments: true }); expect(raus).toHaveLength(0);
    // dreimal kopiert, bereitgestellt wird der mittlere; bis dahin gilt der alte
    for (const k of ['Neu1', 'Neu2', 'Neu3']) expect((await call('admin/mail/schluessel', { secret: k.repeat(8) }, T)).data).toEqual({ ok: true, noted: true });
    await senden(); expect(raus.pop().secret).toBe('alt-geheim-alt-geheim'); expect((await cfg()).next).toHaveLength(3);
    imSkript = 'Neu2'.repeat(8); await senden(); expect(raus.pop()).toMatchObject({ to: 'wer@example.org', secret: imSkript, name: 'T' });
    expect(await cfg()).toMatchObject({ secret: imSkript, perDay: 90 }); expect((await cfg()).next).toBeUndefined();
    // fremder Schlüssel: klarer Grund für Admins, Störung steht da und geht nach dem Prüfen wieder weg
    imSkript = 'ganz-anderer-schluessel'; await expect(senden()).rejects.toMatchObject({ status: 502, down: true, message: 'Der E-Mail-Versand hat nicht geklappt.' });
    expect((await call('admin/mail/pruefen', {}, T)).data).toMatchObject({ checked: true, ok: false, error: expect.stringMatching(/Schlüssel im Google-Skript passt nicht/) });
    const offen = () => DB.prepare("SELECT COUNT(*) AS n FROM incidents WHERE place = 'E-Mail-Versand' AND done_ms IS NULL").first('n');
    expect(await offen()).toBe(1); imSkript = 'Neu2'.repeat(8); expect((await call('admin/mail/pruefen', {}, T)).data.ok).toBe(true); expect(await offen()).toBe(0);
  });
  const g = JSON.stringify((await call('admin/mail', undefined, T)).data); expect(g).not.toMatch(/Neu\d|geheim/);
  // Nur diese eine Mail ging nicht, das Skript selbst antwortet: nicht als Störung des Versands werten
  for (const [antwort, down] of [['{"ok":false,"error":"to"}', false], ['<html>Fehler</html>', false], ['{"ok":false,"error":"quota"}', true]] as const)
    await withFetch((_, i) => new Response(JSON.parse(String(i.body)).caps ? '{"ok":true,"att":true}' : antwort), async () => { await expect(senden()).rejects.toMatchObject({ down }); });
  await withFetch(() => new Response('<html>Anmelden</html>'), async () => { await expect(senden()).rejects.toMatchObject({ down: true }); });
});

it('Brevo: erst mit den Eingaben testen, dann speichern; Schlüssel verschlüsselt, nie zurück; Tagesgrenze einstellbar', async () => {
  const cand = { kind: 'brevo', from: 'orga@eure-con.de', fromName: 'Orga Würfelcon', secret: 'xkeysib-geheim-0123456789', perDay: 300 };
  // falscher Schlüssel: verständlicher Hinweis, nichts gespeichert
  await withFetch(() => new Response('{"message":"Key not found","code":"unauthorized"}', { status: 401 }), async () => {
    const r = await call('admin/mail/test', { to: 'ich@example.org', candidate: cand }, T);
    expect(r.status).toBe(502);
    expect(r.data.error).toMatch(/Brevo: Der API-Schlüssel stimmt nicht/);
  });
  expect((await call('admin/mail', undefined, T)).data.kind).toBe('appsscript');
  await withFetch(() => new Response('{"messageId":"x"}', { status: 201 }), async calls => {
    expect((await call('admin/mail/test', { to: 'ich@example.org', candidate: cand }, T)).data.ok).toBe(true);
    expect(calls[0].url).toBe('https://api.brevo.com/v3/smtp/email');
    expect((calls[0].init.headers as Record<string, string>)['api-key']).toBe('xkeysib-geheim-0123456789');
    expect(JSON.parse(String(calls[0].init.body))).toMatchObject({ sender: { name: 'Orga Würfelcon', email: 'orga@eure-con.de' }, to: [{ email: 'ich@example.org' }], subject: 'Test: E-Mail-Versand der Con-Verwaltung' });
  });
  expect((await call('admin/mail', cand, T)).data).toMatchObject({ ok: true, kind: 'brevo', perDay: 300 });
  const raw = (await DB.prepare("SELECT value FROM settings WHERE key = 'mail'").first<{ value: string }>())!.value;
  expect(raw).not.toContain('xkeysib'); // verschlüsselt
  const g = (await call('admin/mail', undefined, T)).data;
  expect(g).toMatchObject({ kind: 'brevo', from: 'orga@eure-con.de', hasSecret: true, perDay: 300 });
  expect(JSON.stringify(g)).not.toContain('xkeysib');
  expect(await mailLeft(env as any)).toBe(300);
  // nur die Grenze ändern: Schlüssel bleibt
  expect((await call('admin/mail', { ...cand, secret: '', perDay: 250 }, T)).data.perDay).toBe(250);
  await withFetch(() => new Response('{}', { status: 201 }), async calls => {
    expect((await call('admin/mail/test', { to: 'ich@example.org' }, T)).data.ok).toBe(true);
    expect((calls[0].init.headers as Record<string, string>)['api-key']).toBe('xkeysib-geheim-0123456789');
  });
  expect((await call('admin/mail', { ...cand, perDay: 0 }, T)).data.error).toMatch(/Tagesgrenze/);
  // ohne Admin nichts
  expect((await call('admin/mail/test', { to: 'ich@example.org', candidate: cand })).status).toBe(401);
});

it('Mailjet und Mailgun: richtige Adresse, Anmeldung und Inhalt; Fehler verständlich', async () => {
  await withFetch(() => new Response('{"Messages":[{"Status":"success"}]}'), async calls => {
    const r = await call('admin/mail/test', { to: 'ich@example.org', candidate: { kind: 'mailjet', apiKey: 'pub0123456789abcdef', secret: 'priv-geheim', from: 'orga@eure-con.de', fromName: 'Orga' } }, T);
    expect(r.data.ok).toBe(true);
    expect(calls[0].url).toBe('https://api.mailjet.com/v3.1/send');
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe('Basic ' + btoa('pub0123456789abcdef:priv-geheim'));
    expect(JSON.parse(String(calls[0].init.body)).Messages[0]).toMatchObject({ From: { Email: 'orga@eure-con.de' }, To: [{ Email: 'ich@example.org' }] });
  });
  await withFetch(() => new Response('{"Messages":[{"Status":"error","Errors":[{"ErrorMessage":"The sender is not validated"}]}]}', { status: 400 }), async () => {
    const r = await call('admin/mail/test', { to: 'ich@example.org', candidate: { kind: 'mailjet', apiKey: 'pub0123456789abcdef', secret: 'priv-geheim', from: 'orga@eure-con.de' } }, T);
    expect(r.data.error).toMatch(/Absenderadresse ist dort noch nicht bestätigt/);
  });
  await withFetch(() => new Response('{"id":"x"}'), async calls => {
    const r = await call('admin/mail/test', { to: 'ich@example.org', candidate: { kind: 'mailgun', domain: 'mg.eure-con.de', secret: 'key-geheim', from: 'orga@mg.eure-con.de', fromName: 'Orga' } }, T);
    expect(r.data.ok).toBe(true);
    expect(calls[0].url).toBe('https://api.eu.mailgun.net/v3/mg.eure-con.de/messages'); // EU ist Standard
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe('Basic ' + btoa('api:key-geheim'));
    const form = new URLSearchParams(String(calls[0].init.body));
    expect(form.get('to')).toBe('ich@example.org');
    expect(form.get('from')).toBe('"Orga" <orga@mg.eure-con.de>');
  });
  await withFetch(() => new Response('not found', { status: 404 }), async () => {
    const r = await call('admin/mail/test', { to: 'ich@example.org', candidate: { kind: 'mailgun', region: 'us', domain: 'mg.eure-con.de', secret: 'key-geheim', from: 'orga@mg.eure-con.de' } }, T);
    expect(r.data.error).toMatch(/Region \(USA\)/);
  });
  // Eingaben prüfen
  expect((await call('admin/mail', { kind: 'smtp', host: 'mail.gmx.net', port: 25, user: 'a@gmx.de', secret: 'x', from: 'a@gmx.de' }, T)).data.error).toMatch(/Port 25/);
  expect((await call('admin/mail', { kind: 'smtp', host: 'kein host', port: 465, user: 'a@gmx.de', secret: 'x', from: 'a@gmx.de' }, T)).data.error).toMatch(/Postausgangsserver/);
});

/** Ein Mailserver zum Ausprobieren: antwortet auf jeden Befehl wie ein echter (mit STARTTLS und AUTH). */
function fakeServer(o: { authCode?: number; starttls?: boolean } = {}) {
  const written: string[] = [], queue: string[] = ['220 mail.test ESMTP bereit\r\n'];
  let waiting: ((v: Uint8Array | null) => void) | null = null, data = false, tls = false;
  const push = (s: string) => { if (waiting) { const w = waiting; waiting = null; w(new TextEncoder().encode(s)); } else queue.push(s); };
  const conn: Conn = {
    read: () => queue.length ? Promise.resolve(new TextEncoder().encode(queue.shift()!)) : new Promise(r => { waiting = r; }),
    async write(d) {
      const t = new TextDecoder().decode(d);
      if (data) { written.push(t); if (t.endsWith('\r\n.\r\n')) { data = false; push('250 2.0.0 angenommen\r\n'); } return; }
      const line = t.replace(/\r\n$/, ''); written.push(line);
      if (/^EHLO/.test(line)) push('250-mail.test\r\n' + (o.starttls !== false && !tls ? '250-STARTTLS\r\n' : '') + '250-AUTH PLAIN LOGIN\r\n250 8BITMIME\r\n');
      else if (line === 'STARTTLS') push('220 los\r\n');
      else if (/^AUTH PLAIN/.test(line)) push((o.authCode || 235) + ' auth\r\n');
      else if (/^MAIL FROM/.test(line) || /^RCPT TO/.test(line)) push('250 ok\r\n');
      else if (line === 'DATA') { data = true; push('354 los\r\n'); }
      else if (line === 'QUIT') push('221 tschüss\r\n');
    },
    startTls() { tls = true; return conn; },
    async close() { /* zu */ },
  };
  return { open: () => conn, written };
}
const smtp = { host: 'mail.test', port: 587, security: 'starttls' as const, user: 'anna@gmx.de', pass: 'geheim', from: 'anna@gmx.de', fromName: 'Würfel-Orga', to: 'bea@example.org', subject: 'Zusage: Würfelcon ✓', body: 'Hallo Bea,\n.\ndu bist dabei!', helo: 'con.example' };

it('SMTP: STARTTLS, Anmeldung, Nachricht mit Umlauten; Fehler mit Hinweis', async () => {
  const s = fakeServer();
  await smtpSend(s.open, smtp);
  expect(s.written.filter(l => !l.includes('\r\n'))).toEqual(['EHLO con.example', 'STARTTLS', 'EHLO con.example', 'AUTH PLAIN ' + btoa('\0anna@gmx.de\0geheim'), 'MAIL FROM:<anna@gmx.de>', 'RCPT TO:<bea@example.org>', 'DATA', 'QUIT']);
  const msg = s.written.find(l => l.includes('Subject:'))!;
  expect(msg).toContain('Subject: =?UTF-8?B?');
  expect(msg).toContain('Content-Transfer-Encoding: base64');
  expect(msg).toMatch(/Date: .+\r\nMessage-ID: <[\w-]+@gmx\.de>/);
  expect(msg.endsWith('\r\n.\r\n')).toBe(true);
  const b64 = msg.split('\r\n\r\n')[1].replace(/\r\n\.\r\n$/, '').replace(/\r\n/g, '');
  expect(new TextDecoder().decode(Uint8Array.from(atob(b64), c => c.charCodeAt(0)))).toBe('Hallo Bea,\r\n.\r\ndu bist dabei!');
  // falsches Passwort
  const bad = fakeServer({ authCode: 535 });
  await expect(smtpSend(bad.open, smtp)).rejects.toThrow(/Benutzername oder Passwort stimmen nicht.*POP3\/IMAP/);
  // Server ohne STARTTLS
  await expect(smtpSend(fakeServer({ starttls: false }).open, smtp)).rejects.toBeInstanceOf(MailError);
  // kein Server: Zeitüberschreitung mit Hinweis
  const dead: Conn = { read: () => new Promise(() => {}), write: async () => {}, startTls: () => dead, close: async () => {} };
  await expect(smtpSend(() => dead, smtp, 50)).rejects.toThrow(/Server, Port und Verschlüsselung/);
});

it('Proton Mail: Anmeldung mit SMTP-Token über STARTTLS; nur Adressen mit eigener Domain, Token nie zurück', async () => {
  const s = fakeServer();
  await smtpSend(s.open, { ...smtp, host: 'smtp.protonmail.ch', user: 'orga@eure-con.de', from: 'orga@eure-con.de', pass: 'TOKEN123' });
  expect(s.written).toContain('AUTH PLAIN ' + btoa('\0orga@eure-con.de\0TOKEN123')); expect(s.written).toContain('MAIL FROM:<orga@eure-con.de>');
  const base = { kind: 'smtp', preset: 'proton', host: 'smtp.protonmail.ch', port: 587, security: 'starttls', perDay: 100, secret: 'TOKEN123' };
  for (const a of ['anna@proton.me', 'anna@protonmail.com', 'Anna@PM.me', 'anna@protonmail.ch']) {
    const r = await call('admin/mail', { ...base, user: a, from: a }, T); expect(r.status).toBe(400); expect(r.data.error).toMatch(/eigener Domain/);
  }
  expect((await call('admin/mail', { ...base, user: 'anna@notproton.me', from: 'anna@notproton.me' }, T)).status).toBe(200); // nur ganze Domains, keine ähnlichen
  const ok = await call('admin/mail', { ...base, user: 'orga@eure-con.de', from: 'orga@eure-con.de' }, T);
  expect(ok.data.ok).toBe(true); const back = await call('admin/mail', undefined, T); expect(back.data).toMatchObject({ preset: 'proton', host: 'smtp.protonmail.ch', port: 587, security: 'starttls', hasSecret: true }); expect(JSON.stringify(back.data)).not.toContain('TOKEN123');
});

it('Nachrichtenkopf: Umlaute als encoded-word, keine eingeschleusten Zeilen', () => {
  expect(encodeWord('Hallo')).toBe('Hallo');
  expect(encodeWord('Grüße')).toBe('=?UTF-8?B?' + btoa(String.fromCharCode(...new TextEncoder().encode('Grüße'))) + '?=');
  const long = encodeWord('Ä'.repeat(60));
  expect(long.split('\r\n ').every(w => w.length <= 75)).toBe(true);
  const m = buildMessage({ from: 'a@b.de', fromName: 'Orga', to: 'c@d.de', subject: 'Hallo', body: 'x' });
  expect(m).toMatch(/^From: "Orga" <a@b\.de>\r\nTo: <c@d\.de>\r\nSubject: Hallo\r\n/);
});

it('Gespeichertes Passwort geht nie an einen anderen Server; Speichern schaltet kein zweites Tageskontingent frei', async () => {
  const base = { kind: 'smtp', host: 'mail.gmx.net', port: 587, security: 'starttls', user: 'orga@gmx.de', from: 'orga@gmx.de', preset: 'gmx', perDay: 100 };
  expect((await call('admin/mail', { ...base, secret: 'echtes-passwort' }, T)).data.ok).toBe(true);
  // anderer Server, leeres Passwort: abgelehnt, bevor eine Verbindung aufgebaut wird
  const r = await call('admin/mail/test', { to: 'ich@example.org', candidate: { ...base, host: 'boese.example.org', secret: '' } }, T);
  expect(r.status).toBe(400);
  expect(r.data.error).toMatch(/Passwort eingeben/);
  expect((await call('admin/mail', { ...base, user: 'anders@gmx.de', secret: '' }, T)).status).toBe(400);
  // gleicher Server: Passwort bleibt (nur Tagesgrenze geändert)
  expect((await call('admin/mail', { ...base, secret: '', perDay: 80 }, T)).data.perDay).toBe(80);
  // Tagesgrenze erreicht: gleiche oder kleinere Grenze speichern hebt die Sperre nicht auf, eine höhere schon
  const key = 'mail-day:' + new Date().toISOString().slice(0, 10), until = Date.now() + 3600e3;
  await DB.prepare('INSERT INTO lockouts (key, fails, locked_until, last_ms) VALUES (?, 0, ?, 0) ON CONFLICT(key) DO UPDATE SET fails = 0, locked_until = ?').bind(key, until, until).run();
  await call('admin/mail', { ...base, secret: '', perDay: 80, fromName: 'Neu' }, T);
  expect(await mailLeft(env as any)).toBe(0);
  await call('admin/mail', { ...base, secret: '', perDay: 150 }, T);
  expect(await mailLeft(env as any)).toBe(150);
});
it('Eigenes Postfach: Name des Anbieters nur bei „Anderer Anbieter“, gekürzt und ohne Zeilenumbrüche; das Passwort bleibt dabei gespeichert', async () => {
  const base = { kind: 'smtp', preset: 'other', host: 'smtp.example.org', port: 465, security: 'tls', user: 'orga@example.org', from: 'orga@example.org', perDay: 100 };
  expect((await call('admin/mail', { ...base, label: ' Mein\nHoster ', secret: 'GEHEIM-1' }, T)).status).toBe(200); const get = async () => (await call('admin/mail', undefined, T)).data;
  expect(await get()).toMatchObject({ preset: 'other', label: 'Mein Hoster', hasSecret: true });
  expect((await call('admin/mail', { ...base, label: 'x'.repeat(90) }, T)).status).toBe(200); expect((await get()).label).toBe('x'.repeat(40)); // ohne neues Passwort
  await call('admin/mail', { ...base }, T); expect((await get()).label).toBe('');
  await call('admin/mail', { ...base, preset: 'gmx', label: 'Falsch' }, T); expect((await get()).label).toBe('');
});
