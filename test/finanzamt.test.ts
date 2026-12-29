// Daten für die Steuer: Zahlen stimmen (Zahlungen, Rückzahlung, offene Beträge, Rechnungen mit Steuer, Storno), der Export klappt auch nach dem
// Löschen der Con, nur Admins dürfen – und in der Demo ist alles ausdrücklich als MUSTER gekennzeichnet.
import { env as rawEnv, exports } from 'cloudflare:workers';
import type { Env } from '../src/env';
import { expect, it } from 'vitest';
import { demoReset } from '../src/demo/demo';
import { retentionSweep } from '../src/finanzamt';

const env = rawEnv as unknown as Env, E = env as any;
const call = async (path: string, body?: unknown, o: { token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + (10 + Math.floor(Math.random() * 200)) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? ((await r.json()) as any) : null;
  return { status: r.status, data };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const latin = (b: Uint8Array) => new TextDecoder('latin1').decode(b);
const DB = () => E.DB;

it('Finanzamt-Export: Zahlen, Rückzahlung, Rechnungen mit Steuer und Storno, nur Admins, auch nach Löschen der Con', async () => {
  const T = { token: (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Finanz', slug: 'finanz', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' } })).data.token };
  const C = 'c/finanz/';
  await call('cons/status', { slug: 'finanz', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'FA', dayGuests: true, overnight: false, admission: 'auto', prices: { dayGuest: 1000 } }, T);
  await call(C + 'orga/module', { modules: { rechnung: true, ausgaben:true } }, T);
  await call(C + 'orga/rechnungen/aussteller', { name: 'Verein e. V.', address: 'Weg 1\n12345 Ort', iban: 'DE89 3704 0044 0532 0130 00', numberPrefix: 'RE-{JJJJ}-', taxNo: '12/345/678' }, T);
  await call(C + 'orga/rechnungen/einstellungen', { variant: 'de', taxMode: 'rate', taxRate: 7, dueDays: 14, auto: 'off' }, T);
  const sign = (mail: string, name: string) => call(C + 'anmeldung', { inviteOk: false, email: mail, persons: [{ firstName: name, lastName: 'Gast', stay: 'day', days: [day(30), day(31)] }] });
  for (const [m, n] of [['a@example.org', 'Anna'], ['b@example.org', 'Bernd'], ['c@example.org', 'Clara'], ['d@example.org', 'Dora']]) expect((await sign(m, n)).data.status).toBe('confirmed');
  const regs = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[];
  const id = (m: string) => regs.find(r => r.email === m).id;
  // A, B, C bezahlt (je 20,00 €), C storniert und 5,00 € zurück; D bleibt offen
  for (const m of ['a@example.org', 'b@example.org', 'c@example.org']) expect((await call(C + 'orga/anmeldung/reg/' + id(m), { paid: true }, T)).status).toBe(200);
  expect((await call(C + 'orga/anmeldung/reg/' + id('c@example.org'), { status: 'cancelled' }, T)).status).toBe(200);
  expect((await call(C + 'orga/anmeldung/reg/' + id('c@example.org'), { refunded: true, refundAmount: 500 }, T)).status).toBe(200);
  // Rechnungen: A und B, B wird storniert
  const rc = (m: string) => call(C + 'orga/rechnungen/erstellen', { registrationId: id(m), recipient: { name: m[0].toUpperCase() + ' Gast', company: m === 'a@example.org' ? 'Würfel GmbH' : '', address: 'Gasse 1\n12345 Ort' } }, T);
  const ia = (await rc('a@example.org')).data, ib = (await rc('b@example.org')).data;
  expect(ia.number).toBeTruthy();
  const cx = await call(C + 'orga/rechnungen/' + ib.id + '/stornieren', {}, T); expect(cx.status).toBe(201);

  // nur Admins
  expect((await call('admin/finanzamt')).status).toBe(401);
  expect((await call('admin/finanzamt', { conId: 'x' })).status).toBe(401);
  const groups = (await call('admin/finanzamt', undefined, T)).data.groups;
  expect(groups).toHaveLength(1);
  expect(groups[0]).toMatchObject({ conName: 'Finanz', payments: 3, invoices: 3, sum: 6000, exists: true, sample: false });

  const conId = groups[0].conId;
  expect((await sign('ehrenamt@example.org','Elli')).data.status).toBe('confirmed');
  const helper=(await call(C+'orga/anmeldung/liste',undefined,T)).data.registrations.find((r:any)=>r.email==='ehrenamt@example.org');
  expect((await call(C+'orga/anmeldung/reg/'+helper.id,{helper:true},T)).status).toBe(200);
  expect((await call(C+'orga/ausgaben',{date:day(0),paidDate:day(0),number:'H-1',category:'helpers',payee:'Test',amount:700},T)).status).toBe(201);
  const x = (await call('admin/finanzamt', { conId }, T)).data;
  expect(x.sum).toMatchObject({helpers:1,waived:2000,spent:700,cashBalance:4800,open:2000});
  expect(x.base).toBe('finanzamt-finanz');
  expect(x.sample).toBe(false);
  expect(x.sum).toMatchObject({ payCount: 3, paid: 6000, refundCount: 1, refunded: 500, balance: 5500, openCount: 1, open: 2000, invCount: 2, creditCount: 1, invGross: 2000, noInvoiceCount: 2, noInvoice: 3500 }); // B: Rechnung storniert (20,00 €), C: 15,00 € einbehalten
  // Rechnung A: 20,00 € brutto bei 7 % → netto 18,69 €, Steuer 1,31 € (Rundung auf Cent); B und das Storno heben sich auf
  expect(x.sum.byTax).toEqual([expect.objectContaining({ rate: 7, gross: 2000 })]);
  expect(x.sum.byTax[0].net + x.sum.byTax[0].tax).toBe(2000);
  // CSV: Excel-tauglich (BOM, Semikolon, Dezimalkomma), Zeilen und Summen
  expect(x.paymentsCsv.charCodeAt(0)).toBe(0xfeff);
  const prow = x.paymentsCsv.split('\r\n').filter(Boolean);
  expect(prow).toHaveLength(4);
  expect(prow[0]).toContain('Verwendungszweck (Anmeldenummer);Name;Bezahlt am;Betrag bezahlt (EUR)'); expect(prow[0]).toMatch(/;Teilzahlung$/);
  expect(prow.find((l: string) => l.includes('Clara'))).toMatch(/;20,00;.*;5,00;15,00;/);
  const irow = x.invoicesCsv.split('\r\n').filter(Boolean);
  expect(irow).toHaveLength(4); // Kopf, Rechnung A, Rechnung B, Storno B
  expect(irow.filter((l: string) => l.includes(';Stornorechnung;'))).toHaveLength(1);
  expect(irow.find((l: string) => l.includes(';Stornorechnung;'))).toContain('-20,00');
  // Übersicht: gültiges PDF; Rechnungs-PDFs einzeln über die Admin-Adresse
  const pdf = unb64(x.pdf); expect(latin(pdf).startsWith('%PDF-1.4')).toBe(true);
  expect(x.invoices).toHaveLength(3);
  const one = (await call('admin/finanzamt/rechnung', { id: x.invoices[0].id }, T)).data;
  expect(one.name).toMatch(/^Rechnung-RE-\d{4}-0001\.pdf$/); expect(latin(unb64(one.pdf)).startsWith('%PDF-')).toBe(true);
  expect((await call('admin/finanzamt/rechnung', { id: 'gibt-es-nicht' }, T)).status).toBe(404);
  expect((await call('admin/finanzamt/rechnung', { id: x.invoices[0].id })).status).toBe(401);

  // Con löschen: Zahlungsunterlagen und Rechnungen bleiben – der Export geht weiter
  await call('cons/status', { slug: 'finanz', status: 'archived' }, T);
  expect((await call('cons/delete', { slug: 'finanz', confirm: 'finanz' }, T)).status).toBe(200);
  const g2 = (await call('admin/finanzamt', undefined, T)).data.groups;
  expect(g2).toHaveLength(1);
  expect(g2[0]).toMatchObject({ conId, payments: 3, invoices: 3, exists: false, expenses:1, spent:700 });
  const y = (await call('admin/finanzamt', { conId }, T)).data;
  expect(y.sum.cashBalance).toBe(4800);
  expect(y.sum).toMatchObject({ payCount: 3, paid: 6000, refunded: 500, balance: 5500, invCount: 2, creditCount: 1, invGross: 2000 });
  expect(y.con.exists).toBe(false);
  expect(y.invoices).toHaveLength(3);
  expect((await call('admin/finanzamt/rechnung', { id: y.invoices[1].id }, T)).status).toBe(200);
  // Rechnung einer gelöschten Con: auflisten und stornieren geht weiter, je Rechnung genau einmal
  const gone = async () => (await call('admin/finanzamt/rechnungen', { conId }, T)).data.invoices as { id: string; number: string; kind: string; total: number; cancelled: boolean }[];
  const list = await gone(), open = list.find(i => i.kind === 'invoice' && !i.cancelled)!; expect(list).toHaveLength(3);
  expect((await call('admin/finanzamt/stornieren', { id: open.id })).status).toBe(401);
  const st = await call('admin/finanzamt/stornieren', { id: open.id }, T); expect(st.status, JSON.stringify(st.data)).toBe(201);
  expect((await call('admin/finanzamt/stornieren', { id: open.id }, T)).status).toBe(409);
  const after = await gone(); expect(after).toHaveLength(4); expect(after.reduce((a, i) => a + i.total, 0)).toBe(0);
  expect(after.find(i => i.number === st.data.number)).toMatchObject({ kind: 'cancellation', total: -open.total });
  expect((await call('admin/finanzamt/rechnung', { id: st.data.id }, T)).status).toBe(200);
  expect((await call('admin/finanzamt/stornieren', { id: 'gibt-es-nicht' }, T)).status).toBe(404);
  expect((await call('admin/finanzamt', { conId: 'unbekannt' }, T)).status).toBe(404);

  // Aufbewahrungsfrist: ohne Eintrag wird nie gelöscht; mit Eintrag erst, wenn das Jahr + Frist vorbei ist (zum Jahresende)
  const ov0 = (await call('admin/finanzamt', undefined, T)).data.retention;
  expect(ov0).toMatchObject({ years: 0, due: { invoices: 0, payments: 0 } });
  expect((await call('admin/finanzamt/aufbewahrung', { years: 0 })).status).toBe(401);
  expect((await call('admin/finanzamt/aufbewahrung', { years: 31 }, T)).status).toBe(400);
  expect((await call('admin/finanzamt/aufbewahrung', { years: 'abc' }, T)).status).toBe(400);
  expect((await call('admin/finanzamt/aufbewahrung', { years: 1.5 }, T)).status).toBe(400);
  expect(await retentionSweep(env)).toEqual({ invoices: 0, payments: 0 });
  // Alte Daten vortäuschen: eine Rechnung und eine Zahlungsunterlage aus 2015 (Rechnungsjahr 2015), eine aus dem Vorjahr
  const yr = Number(day(0).slice(0, 4));
  await DB().prepare("UPDATE invoices SET year = 2015 WHERE id = ?").bind(x.invoices[0].id).run();
  await DB().prepare("UPDATE invoices SET year = ? WHERE id = ?").bind(yr - 1, x.invoices[1].id).run();
  await DB().prepare("INSERT INTO payment_records (id, con_id, con_name, ref, name, amount, paid_ms, refund_ms, refund_amount, created_ms) VALUES ('alt1', 'alte-con', 'Alt', 'AL-0001', 'Alt Gast', 1000, ?, NULL, NULL, 1)").bind(Date.UTC(2015, 5, 1)).run();
  const chk = (await call('admin/finanzamt/aufbewahrung', { years: 10, check: true }, T)).data;
  expect(chk.due).toMatchObject({ invoices: 1, payments: 1, keepFrom: yr - 10 }); // nur geprüft, nicht gespeichert
  expect((await call('admin/finanzamt', undefined, T)).data.retention.years).toBe(0);
  expect(await retentionSweep(env)).toEqual({ invoices: 0, payments: 0 });
  expect((await call('admin/finanzamt/aufbewahrung', { years: 10 }, T)).data).toMatchObject({ ok: true, years: 10, due: { invoices: 1, payments: 1 } });
  expect((await call('admin/finanzamt', undefined, T)).data.retention).toMatchObject({ years: 10 });
  // 2015 + 10 Jahre: erst ab 2026 fällig (Ende 2025 ist die Frist vorbei) – heute (2026 oder später) also weg; das Vorjahr bleibt
  expect(await retentionSweep(env)).toEqual({ invoices: 1, payments: 1 });
  expect(await retentionSweep(env)).toEqual({ invoices: 0, payments: 0 });
  expect((await DB().prepare('SELECT COUNT(*) AS n FROM invoices').first()).n).toBe(3); // samt der Stornorechnung von oben
  // am Jahresende noch nicht: Frist 1 Jahr, Rechnung aus dem Vorjahr bleibt im laufenden Jahr, geht im nächsten
  await call('admin/finanzamt/aufbewahrung', { years: 1 }, T);
  expect(await retentionSweep(env)).toEqual({ invoices: 0, payments: 0 });
  expect(await retentionSweep(env, Date.UTC(yr + 1, 0, 2))).toEqual({ invoices: 1, payments: 0 });
  expect((await call('admin/finanzamt', {conId},T)).data.sum.spent).toBe(700);
  expect(await retentionSweep(env,Date.UTC(yr+1,11,31,22,59))).toMatchObject({invoices:0,payments:0});
  expect(await retentionSweep(env,Date.UTC(yr+1,11,31,23,0))).toMatchObject({expenses:1});
  await call('admin/finanzamt/aufbewahrung', { years: '' }, T);
  expect((await call('admin/finanzamt', undefined, T)).data.retention.years).toBe(0);
});

it('Demo: Muster-Rechnungen und Finanzamt-Daten, überall als MUSTER gekennzeichnet', async () => {
  E.DEMO_MODE = '1';
  try {
    await demoReset(env);
    const con = await DB().prepare("SELECT id, settings FROM cons WHERE slug = 'demo'").first();
    expect(JSON.parse(con.settings).modules).toEqual({ rechnung: true, ausgaben: true });
    const inv = (await DB().prepare('SELECT number, kind, sent_ms, data FROM invoices WHERE con_id = ? ORDER BY seq').bind(con.id).all()).results as any[];
    expect(inv).toHaveLength(7);
    const snaps = inv.map(i => JSON.parse(i.data));
    const advance = snaps.find(i => i.phase === 'advance'), final = snaps.find(i => i.phase === 'final');
    expect(advance.groups.map((g: {rate: number}) => g.rate)).toEqual([7, 19]);
    expect(final.advanceNumber).toBe(advance.number);
    expect(final.paid.amount).toBe(final.gross);
    expect(snaps.find(i => i.variant === 'en-GB')).toMatchObject({ taxRate: 20, gbp: { rate: 0.85 } });
    expect(snaps.find(i => i.variant === 'en-US')).toMatchObject({ taxRate: 8.875, jurisdiction: 'New York City (sample)' });
    expect(snaps.every(i => i.currency === 'EUR')).toBe(true);
    expect(inv.every(i => /^MUSTER-\d{4}-\d{4}$/.test(i.number) && JSON.parse(i.data).sample === true && JSON.parse(i.data).issuer.name.startsWith('MUSTER'))).toBe(true);
    expect(inv.filter(i => i.kind === 'cancellation')).toHaveLength(1);
    expect(inv.filter(i => i.sent_ms)).toHaveLength(2);
    // Demo-Besucher dürfen den Export holen, aber den Aussteller nicht ändern
    const d = await call('demo/login', {}); expect(d.status).toBe(200);
    const V = { token: d.data.token };
    const groups = (await call('admin/finanzamt', undefined, V)).data.groups;
    // laufende Demo-Con, dazu Unterlagen früherer Cons (für „Gewinn & Verlust“)
    expect(groups.map((g: { conName: string }) => g.conName).sort()).toEqual(['Demo-Con', 'Demo-Con (Vorjahr)', 'Demo-Con (vor zwei Jahren)', 'Demo-Spieletag']);
    expect(groups.every((g: { sample: boolean }) => g.sample)).toBe(true);
    const demoGroup = groups.find((g: { conName: string }) => g.conName === 'Demo-Con');
    expect(demoGroup.invoices).toBe(inv.length); expect(demoGroup.payments).toBeGreaterThan(5);
    const x = (await call('admin/finanzamt', { conId: con.id }, V)).data;
    expect(x.sample).toBe(true); expect(x.base).toMatch(/^MUSTER-finanzamt-/);
    const costs = (await call('c/demo/orga/ausgaben',undefined,V)).data;
    const team = (await DB().prepare('SELECT amount,amount_override,waived,paid_ms FROM registrations WHERE con_id=? AND helper=1').bind(con.id).all()).results;
    // dazu eine Anmeldung zu zweit, in der nur die Begleitperson hilft
    const half = (await DB().prepare('SELECT amount,waived FROM registrations WHERE con_id=? AND helper=0 AND waived>0').bind(con.id).all()).results;
    expect(half).toHaveLength(1);
    expect(half[0].amount).toBeGreaterThan(0);
    expect(team).toHaveLength(2);
    expect(team.every((r:any)=>r.amount===0 && r.waived>0 && r.amount_override===null && r.paid_ms===null)).toBe(true);
    expect(costs.expenses).toHaveLength(12);
    expect(costs.sum).toMatchObject({ helpers:3, waived:team[0].waived+team[1].waived+half[0].waived, spent:136788, outstanding:6500,
      byCategory:{venue:78000,food:27738,materials:3750,insurance:4500,helpers:16800,travel:6000}, cashBalance:x.sum.balance-136788 });
    expect(x.sum).toEqual(costs.sum);
    expect(x.expensesCsv).toContain('MUSTER-A-09');
    expect(x.expensesCsv).toContain('Storniert');
    // jede Ausgabe hat ihren Beleg (Einzelheiten: demo-belege.test.ts)
    expect(x.receipts).toHaveLength(12);
    expect(costs.expenses.find((e:any)=>e.number==='000123')).toMatchObject({ payee:'Markt Beispiel', date:'2025-03-15', amount:1998, tax:0, receipt:'jpg', gone:0 });
    const pdfReceipt = x.receipts.find((e:any)=>e.path.endsWith('.pdf'));
    const receipt = (await call('admin/finanzamt/beleg',{conId:con.id,id:pdfReceipt.id},V)).data;
    const bytes = Uint8Array.from(atob(receipt.base64),c=>c.charCodeAt(0));
    expect(atob(receipt.base64).startsWith('%PDF-')).toBe(true);
    expect(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')).toBe(pdfReceipt.hash);
    expect((await call('c/demo/orga/ausgaben',{amount:200,date:day(0),category:'travel',number:'A',payee:'Test',base64:receipt.base64},V)).status).toBe(403);
    expect(x.paymentsCsv).toContain('MUSTER – Demo-Con'); expect(x.invoicesCsv).toContain('MUSTER – Demodaten');
    expect(x.sum.creditCount).toBe(1); expect(x.sum.noInvoiceCount).toBeGreaterThan(0);
    expect((await call('admin/finanzamt/rechnung', { id: x.invoices[0].id }, V)).status).toBe(200);
    expect(x.eventsCsv).toContain('MUSTER-Restzahlung');
    const overview = (await call('c/demo/orga/rechnungen', undefined, V)).data;
    const candidate = overview.candidates.find((c: any) => c.billing?.name === 'Alex Vorschau');
    expect(candidate.partial).toBeGreaterThan(0);
    expect(candidate.partial).toBeLessThan(candidate.amount);
    expect((await call('c/demo/orga/rechnungen/vorschau', { registrationId: candidate.id, recipient: candidate.billing, advance: true }, V)).status).toBe(200);
    expect((await call('c/demo/orga/rechnungen/aussteller', { name: 'Fälschung e. V.', address: 'x\ny' }, V)).status).toBe(403);
    expect(await DB().prepare('SELECT count(*) FROM invoice_files').first('count(*)')).toBe(1);
    await DB().prepare('INSERT INTO finance_holds VALUES (?,?)').bind(con.id, Date.now()).run();
    await demoReset(env);
    expect(await DB().prepare("SELECT COUNT(*) FROM expenses WHERE con_name = 'Demo-Con'").first('COUNT(*)')).toBe(12);
    expect(await DB().prepare('SELECT COUNT(*) FROM expense_files').first('COUNT(*)')).toBe(12 + 6 + 4 + 4);
    expect((await call('admin/finanzamt/beleg',{conId:con.id,id:x.receipts[0].id},V)).status).toBe(404);
    for (const table of ['invoice_files','finance_holds'])
      expect(await DB().prepare('SELECT COUNT(*) AS n FROM ' + table).first('n')).toBe(0);
    expect(await DB().prepare('SELECT COUNT(*) AS n FROM payment_events WHERE con_id=?').bind(con.id).first('n')).toBe(0);
    const fresh = (await DB().prepare('SELECT con_id, number, data FROM invoices ORDER BY seq').all()).results;
    expect(fresh).toHaveLength(7);
    expect(fresh[0].con_id).not.toBe(con.id);
    expect(fresh[0].number).toBe(inv[0].number);
    expect(fresh.map((i: any) => JSON.parse(i.data).phase)).toEqual(snaps.map(i => i.phase));
  } finally { delete E.DEMO_MODE; }
});
