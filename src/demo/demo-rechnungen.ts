/**
 * Demo: Muster-Rechnungen für die Demo-Con (nach dem Anlegen der Demo-Daten). Einige bezahlte Anmeldungen bekommen eine Rechnungsadresse und
 * eine Rechnung (zwei davon „per Mail verschickt“, eine storniert), die anderen bleiben ohne – so zeigt „Daten für die Steuer“ gleich etwas
 * Sinnvolles. Alles ist ausdrücklich als MUSTER gekennzeichnet (Aussteller, Nummernkreis, Wasserzeichen auf dem PDF).
 */
import type { Env } from '../env';
import type { ConRow } from '../con';
import { currency } from '../currency';
import { zonedParts } from '../tz';
import { loadRegSettings } from '../module/anmeldung/registration';
import type { Snapshot } from '../module/rechnung/layout';
import { refText } from '../module/anmeldung/signup';
import { cancelInvoice, cfgOf, invoiceDraft, issueDraft, loadIssuer, type InvoiceCfg } from '../module/rechnung/rechnung';

const RECIPIENTS = [
  { name: 'Mara Muster', company: 'Würfelfreunde Musterstadt e. V.', address: 'Vereinsstraße 3\n12345 Musterstadt', vatId: '', reference: 'Bestellung 2027-14' },
  { name: 'Jonas Beispiel', company: 'Brettspiel-Treff Beispielheim', address: 'Am Markt 7\n54321 Beispielheim', vatId: '', reference: '' },
  { name: 'Lea Sample', company: 'Sample Games Club', address: '12 Example Street\nLondon, UK', vatId: '', reference: '' },
  { name: 'Tom Test', company: 'Sample Games', address: '9 Example Avenue\nNew York, NY, USA', vatId: '', reference: 'Order 4711' },
  { name: 'Eva Entwurf', company: '', address: 'Entwurfsallee 5\n12345 Musterstadt', vatId: '', reference: '' },
  { name: 'Alex Vorschau', company: 'Musterclub', address: 'Spielweg 7\n12345 Musterstadt', vatId: '', reference: '' },
  { name: 'Nora Nachlass', company: '', address: 'Rabattgasse 2\n12345 Musterstadt', vatId: '', reference: '' },
];

interface Example {
  id: string; email: string; ref_no: number; amount: number; paid_ms: number; paid_amount: number | null;
}

export async function demoInvoices(env: Env, con: ConRow) {
  const { results } = await env.DB.prepare(`SELECT id, email, ref_no, amount, paid_ms, paid_amount FROM registrations
    WHERE con_id = ? AND status = 'confirmed' AND helper = 0 AND paid_ms IS NOT NULL AND amount > 0
    ORDER BY ref_no LIMIT ?`).bind(con.id, RECIPIENTS.length).all<Example>();
  const issuer = await loadIssuer(env), cfg = cfgOf(con), settings = await loadRegSettings(env, con);
  const now = Date.now();
  await env.DB.batch(results.map((g, i) => env.DB.prepare('UPDATE registrations SET billing = ? WHERE id = ?')
    .bind(JSON.stringify(RECIPIENTS[i]), g.id)));

  // Nur die Schnappschüsse variieren. Die Einstellungen der Demo bleiben beim deutschen Standard.
  const english = { ...cfg, taxMode: 'rate' as const, nightRate: undefined, dayRate: undefined, split: undefined, intro: 'SAMPLE – fictional registration. Please do not pay.', outro: '' };
  const draft = (i: number, config: InvoiceCfg, options: { items?: unknown; advance?: boolean; prior?: Snapshot; parts?: { ms: number; amount: number }[] } = {}, seller = issuer) => {
    const g = results[i];
    const { prior, parts, ...input } = options;
    return invoiceDraft(con, { registrationId: g.id, recipient: RECIPIENTS[i], ...input }, {
      reg: { ...g, refund_ms: null }, amount: g.amount, ref: refText(settings, g.ref_no), persons: [], exact: false, ...(parts ? { parts } : {}),
    }, config, seller, prior ?? null, true);
  };
  const regular = await issueDraft(env, con, draft(0, { ...cfg, basis: 'small' }));
  const g = results[1], room = Math.floor(g.amount * 0.7);
  const items = [
    { desc: 'Übernachtung', qty: 1, unit: room, rate: 7 },
    { desc: 'Verpflegung', qty: 1, unit: g.amount - room, rate: 19 },
  ];
  const mixed: InvoiceCfg = { ...cfg, taxMode: 'rate' };
  const first = draft(1, mixed, { advance: true, items });
  const advance = await issueDraft(env, con, first);
  await env.DB.batch([
    env.DB.prepare('UPDATE registrations SET paid_amount = amount, booking_details = ? WHERE id = ?')
      .bind(JSON.stringify({ method: 'Musterbank', reference: 'MUSTER-Restzahlung' }), g.id),
    env.DB.prepare('UPDATE registrations SET booking_details = NULL WHERE id = ?').bind(g.id),
    env.DB.prepare('UPDATE invoices SET sent_ms = ?, sent_to = ? WHERE id = ?').bind(now, results[0].email, regular.id),
    env.DB.prepare('UPDATE invoices SET sent_ms = ?, sent_to = ? WHERE id = ?').bind(now, g.email, advance.id),
  ]);
  // Anzahlung und Rest behalten jeder seinen Tag, wie bei einer echten Anmeldung
  const parts = [{ ms: g.paid_ms, amount: first.snap.gross }, { ms: now, amount: g.amount - first.snap.gross }];
  g.paid_amount = g.amount;
  const final = draft(1, mixed, { items, parts, prior: { ...first.snap, number: advance.number } });
  await issueDraft(env, con, final);

  const seller = { ...issuer, footer: 'SAMPLE – fictional data, please do not pay', bank: '', iban: '', bic: '' };
  await issueDraft(env, con, draft(2, { ...english, variant: 'en-GB', taxRate: 20,
    gbpRate: currency() === 'USD' ? 0.78 : 0.85, rateSource: 'Fictional example rate',
    rateDate: zonedParts(results[2].paid_ms, con.time_zone).date,
  }, {}, { ...seller, vatId: 'GB000000000 (sample)' }));
  await issueDraft(env, con, draft(3, { ...english, variant: 'en-US', taxRate: 8.875,
    jurisdiction: 'New York City (sample)' }, {}, seller));
  const cancelled = await issueDraft(env, con, draft(4, cfg));
  await cancelInvoice(env, con, cancelled.id);
  // Die fünfte (storniert), sechste und siebte Anmeldung warten auf die Freigabe. Bei der siebten ist der Betrag von Hand festgelegt, sie fällt in der Prüfliste auf.
  const fixed = results[6];
  if (fixed && fixed.amount > 1000) await env.DB.prepare('UPDATE registrations SET amount_override = ?, paid_amount = ? WHERE id = ?').bind(fixed.amount - 1000, fixed.amount - 1000, fixed.id).run();
}
