import { expect, it } from 'vitest';
import { buildMessage, deliver, MailError, RELAY_OLD_MSG } from '../src/mailsend';

const pdf = new Uint8Array(Array.from({ length: 300 }, (_, i) => (i * 7) % 256));
const att = [{ name: 'Rechnung RE-2027-0001.pdf', type: 'application/pdf', data: pdf }];
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const base = { to: 'b@example.org', subject: 'Rechnung', body: 'Hallo\nSchöne Grüße', attachments: att };

it('SMTP-Nachricht: ohne Anhang unverändert, mit Anhang multipart/mixed mit 76-Zeichen-Zeilen', () => {
  const plain = buildMessage({ from: 'a@example.org', fromName: 'A', to: 'b@example.org', subject: 'S', body: 'x', now: new Date(0), id: 'id1' });
  expect(plain).toContain('Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64');
  expect(plain).not.toContain('multipart');
  const m = buildMessage({ from: 'a@example.org', fromName: 'A', to: 'b@example.org', subject: 'S', body: 'Hallo', attachments: att, now: new Date(0), id: 'id1', boundary: 'GRENZE' });
  expect(m).toContain('Content-Type: multipart/mixed; boundary="GRENZE"');
  expect(m).toContain('Content-Disposition: attachment; filename="Rechnung_RE-2027-0001.pdf"');
  expect(m.trimEnd().endsWith('--GRENZE--')).toBe(true);
  const lines = m.split('\r\n');
  expect(Math.max(...lines.map(l => l.length))).toBeLessThanOrEqual(76 + 2);
  const i = lines.findIndex(l => l.startsWith('Content-Disposition: attachment'));
  const data = lines.slice(i + 2, lines.indexOf('--GRENZE--')).join('');
  expect(data).toBe(b64(pdf)); // Rückweg: genau die Bytes
  expect(m.startsWith('From: "A" <a@example.org>')).toBe(true);
});

it('Brevo, Mailjet, Mailgun: Anhang im jeweiligen Format; ohne Anhang nichts Zusätzliches', async () => {
  const seen: { url: string; body: any; ct: string | null }[] = [];
  const fetcher = (async (u: string, o: any) => {
    seen.push({ url: u, body: o.body, ct: new Headers(o.headers || {}).get('content-type') });
    return new Response(u.includes('mailjet') ? '{"Messages":[{"Status":"success"}]}' : '{"ok":true}', { status: 201 });
  }) as unknown as typeof fetch;
  await deliver({ kind: 'brevo', perDay: 1, from: 'a@example.org' } as any, 'k', base, { fetcher });
  const br = JSON.parse(seen[0].body);
  expect(br.attachment).toEqual([{ name: 'Rechnung_RE-2027-0001.pdf', content: b64(pdf) }]);
  await deliver({ kind: 'mailjet', perDay: 1, from: 'a@example.org', apiKey: 'p' } as any, 'k', base, { fetcher });
  expect(JSON.parse(seen[1].body).Messages[0].Attachments).toEqual([{ ContentType: 'application/pdf', Filename: 'Rechnung_RE-2027-0001.pdf', Base64Content: b64(pdf) }]);
  await deliver({ kind: 'mailgun', perDay: 1, from: 'a@example.org', domain: 'mg.example.org', region: 'eu' } as any, 'k', base, { fetcher });
  expect(seen[2].body).toBeInstanceOf(FormData);
  const f = seen[2].body as FormData, file = f.get('attachment') as File;
  expect(file.name).toBe('Rechnung_RE-2027-0001.pdf');
  expect(new Uint8Array(await file.arrayBuffer())).toEqual(pdf);
  expect(seen[2].ct).toBeNull(); // Kopfzeile setzt fetch (mit Grenze) selbst
  // ohne Anhang: wie bisher
  await deliver({ kind: 'brevo', perDay: 1, from: 'a@example.org' } as any, 'k', { ...base, attachments: undefined }, { fetcher });
  expect(JSON.parse(seen[3].body).attachment).toBeUndefined();
  await deliver({ kind: 'mailgun', perDay: 1, from: 'a@example.org', domain: 'mg.example.org' } as any, 'k', { ...base, attachments: undefined }, { fetcher });
  expect(seen[4].body).toBeInstanceOf(URLSearchParams);
});

it('Google-Skript: Fähigkeiten zuerst erfragen; altes Skript → klare Meldung, nichts wird verschickt', async () => {
  const calls: any[] = [];
  const oldRelay = (async (_u: string, o: any) => { const d = JSON.parse(o.body); calls.push(d); return new Response(JSON.stringify(d.to ? { ok: true } : { ok: false, error: 'to' })); }) as unknown as typeof fetch;
  const cfg = { kind: 'appsscript', perDay: 1, url: 'https://x', secret: 's' } as any;
  await expect(deliver(cfg, '', base, { fetcher: oldRelay })).rejects.toThrow(RELAY_OLD_MSG);
  expect(calls).toHaveLength(1);
  expect(calls[0].to).toBeUndefined(); // nur die Anfrage, keine Mail
  const newRelay = (async (_u: string, o: any) => { const d = JSON.parse(o.body); calls.push(d); return new Response(JSON.stringify(d.caps ? { ok: true, att: true } : { ok: true })); }) as unknown as typeof fetch;
  await deliver(cfg, '', base, { fetcher: newRelay });
  const mail = calls[calls.length - 1];
  expect(mail.attachments).toEqual([{ name: 'Rechnung_RE-2027-0001.pdf', type: 'application/pdf', b64: b64(pdf) }]);
  // ohne Anhang keine Rückfrage
  const n = calls.length;
  await deliver(cfg, '', { ...base, attachments: undefined }, { fetcher: newRelay });
  expect(calls.length).toBe(n + 1);
  await expect(deliver(cfg, '', base, { fetcher: (async () => new Response('{"ok":false,"error":"secret"}')) as unknown as typeof fetch })).rejects.toBeInstanceOf(MailError);
});
