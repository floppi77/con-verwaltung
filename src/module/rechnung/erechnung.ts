/*
 * E-Rechnung (Norm EN 16931): baut aus dem gespeicherten Schnappschuss einer Rechnung die XML-Fassung in der Schreibweise „Cross Industry Invoice“.
 * Sie passt für beide deutschen Formate: als eigene Datei (XRechnung) und eingebettet ins PDF (ZUGFeRD).
 * Vorarbeit: Noch nirgends angeschlossen, die App verschickt weiterhin nur das PDF. Erst freigeben, wenn das amtliche Prüfprogramm die Dateien annimmt.
 *  - Beträge kommen unverändert aus dem Schnappschuss, hier wird nichts neu gerechnet. Geht eine Summe nicht auf, gibt es keine Datei.
 *  - Fehlt eine Pflichtangabe, steht sie in „missing“ und es gibt ebenfalls keine Datei.
 */
import type { InvLine, Snapshot } from './layout';

/** Anzeichen für einen Empfänger im Ausland: Länderkürzel der USt-IdNr. oder der Postleitzahl, sonst ein Ländername in der letzten Zeile. */
export function abroad(r: Snapshot['recipient']): boolean {
  const vat = /^\s*([A-Za-z]{2})[\s-]*[A-Za-z0-9]/.exec(r.vatId)?.[1].toUpperCase(); if (vat) return vat !== 'DE';
  const l = r.address.split(/\r?\n/).map(x => x.trim()).filter(Boolean), last = l[l.length - 1] || '', code = /^([A-Z]{1,3})[- ]\s?\d{3,}/.exec(last)?.[1];
  if (code) return code !== 'D' && code !== 'DE';
  return l.length > 2 && !/\d/.test(last) && l.slice(0, -1).some(x => /\d{4}/.test(x)) && COUNTRY[last.toLowerCase()] !== 'DE';
}
/** Rechtsform im Namen („Test GmbH“, „Spielekreis e. V.“): Auch ohne Eintrag bei „Firma“ geht die Rechnung dann an ein Unternehmen oder einen Verein. */
const LEGAL_FORM = /(^|[\s,(])(g?GmbH|gUG|UG|AG|KG|KGaA|OHG|e?GbR|PartG(mbB)?|eG|e\. ?G\.|e\. ?K\.|e\.? ?V\.?|mbH|Ltd\.?|LLC|Inc\.?|GesbR|\p{L}*([Vv]erein|[Vv]erband|[Ss]tiftung))(?=$|[\s,.)&])/u;
export const toBusiness = (r: Snapshot['recipient']): boolean => !!(r.company.trim() || r.vatId.trim()) || LEGAL_FORM.test(r.name);
/**
 * Deutschland: Rechnungen an Unternehmen im Inland müssen E-Rechnungen sein (§ 14 Abs. 2 UStG), nach § 27 Abs. 38 UStG für Umsätze ab 2027,
 * wenn der eigene Umsatz im Vorjahr über 800.000 € lag, sonst ab 2028. Die Fristen enden mit dem Tag der Rechnung: Leistungen aus 2026 dürfen bis 30.06.2027
 * als PDF berechnet werden (FAQ des BMF zur E-Rechnung), Leistungen aus 2027 bis 31.12.2027. Vor der Leistung zählt der Tag der Rechnung. Ausgenommen sind Kleinunternehmer (§ 34a UStDV) und Beträge bis 250 € (§ 33 UStDV).
 * Ob der Empfänger Unternehmer ist und wo er ansässig ist, weiß die App nicht: Firma, Rechtsform im Namen, USt-IdNr. und Anschrift sind nur Anzeichen, deshalb ein Hinweis und keine Sperre.
 * Es zählt das Land des Veranstalters, nicht die Ausführung: Auch eine englische Rechnung aus Deutschland ist betroffen.
 */
export function eInvoiceHint(s: Snapshot): string {
  if ((s.land ? s.land !== 'DE' : s.variant !== 'de') || s.kind !== 'invoice' || (s.taxMode !== 'rate' && !s.margin) || s.gross <= 25000 || !toBusiness(s.recipient)) return '';
  const from = [s.issueDate, s.periodTo || s.issueDate].sort()[0]; // Leistung oder, bei Rechnungen davor, der Tag der Rechnung
  if (from < '2027' && s.issueDate <= '2027-06-30') return '';
  if (abroad(s.recipient)) return 'Diese Rechnung geht an ein Unternehmen mit Anschrift oder USt-IdNr. aus dem Ausland. Ob dafür in Deutschland eine E-Rechnung nötig ist, hängt davon ab, wo es ansässig ist. Klär das bitte mit deiner Steuerberatung.';
  return from < '2027' || s.issueDate >= '2028' ? 'Diese Rechnung geht an ein Unternehmen. Dafür ist in Deutschland eine E-Rechnung vorgeschrieben, ein PDF genügt nicht. Bitte erstell sie mit einem anderen Programm und klär mit deiner Steuerberatung, was mit dieser Rechnung geschieht.'
    : 'Diese Rechnung geht an ein Unternehmen. Lag dein Umsatz im Vorjahr über 800.000 €, ist dafür in Deutschland schon 2027 eine E-Rechnung vorgeschrieben, ein PDF genügt dann nicht. Sonst brauchst du für ein PDF per Mail die Zustimmung des Empfängers.';
}

export type EFormat = 'en16931' | 'xrechnung';
/** Pflichtangaben, die im Schnappschuss fehlen oder sich nicht eindeutig lesen lassen. */
export type Missing = 'sellerAddress' | 'sellerTax' | 'sellerPhone' | 'sellerEmail' | 'buyerAddress' | 'buyerEmail' | 'taxReason' | 'taxTable' | 'sums';
export interface EInvoice { xml: string | null; missing: Missing[] }
export interface Place { street: string[]; zip: string; city: string; country: string }

const COUNTRY: Record<string, string> = { deutschland: 'DE', germany: 'DE', 'österreich': 'AT', oesterreich: 'AT', austria: 'AT', schweiz: 'CH', suisse: 'CH', svizzera: 'CH', switzerland: 'CH' };
const DIGITS: Record<string, number> = { DE: 5, AT: 4, CH: 4 };
/** Freie Anschrift („Weg 1 ⏎ 12345 Ort ⏎ Österreich“) in Straße, Postleitzahl, Ort und Land zerlegen. null = nicht eindeutig. */
export function placeOf(address: string, home: string): Place | null {
  const l = address.split(/\r?\n/).map(x => x.trim()).filter(Boolean), named = COUNTRY[(l[l.length - 1] || '').toLowerCase()];
  if (named) l.pop();
  const m = /^(?:(DE?|AT?|CH)[- ]\s?)?(\d{4,5})\s+(\D.*)$/.exec(l[l.length - 1] || ''), prefix = m?.[1] ? { D: 'DE', A: 'AT' }[m[1]] || m[1] : '';
  if (!m || l.length < 2 || l.length > 4 || (named && prefix && named !== prefix)) return null;
  // Ohne Land gilt das des Veranstalters. Passt die Länge der Postleitzahl nicht dazu, ist es ein anderes Land: lieber nachfragen als raten
  const country = named || prefix || home;
  return m[2].length === DIGITS[country] ? { street: l.slice(0, -1), zip: m[2], city: m[3], country } : null;
}

// Zeichen, die XML 1.0 verbietet, fallen weg
const esc = (s: string) => s.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
type Node = string | null | false | undefined;
const el = (name: string, content: string | Node[], attr = '') => {
  const body = typeof content === 'string' ? esc(content) : content.filter(Boolean).join('');
  return body ? `<${name}${attr}>${body}</${name}>` : '';
};
const money = (cents: number) => (cents < 0 ? '-' : '') + Math.floor(Math.abs(cents) / 100) + '.' + String(Math.abs(cents) % 100).padStart(2, '0');
const date = (name: string, iso: string, ns = 'udt') => iso && el(name, [el(ns + ':DateTimeString', iso.replaceAll('-', ''), ' format="102"')]);
const span = (name: string, from: string, to: string) => from && el(name, [date('ram:StartDateTime', from), date('ram:EndDateTime', to || from)]);

/** Steuerkategorie der Norm: S = mit Steuersatz, E = ohne Steuer mit Begründung (Kleinunternehmer, steuerfrei, Marge). */
const category = (rate: number | null | undefined) => rate ? 'S' as const : 'E' as const;

function party(role: string, p: Place, o: { id?: string; name: string; contact: string; phone?: string; email?: string; vatId?: string; taxNo?: string }) {
  return el('ram:' + role, [el('ram:ID', o.id || ''), el('ram:Name', o.name),
    !!o.contact && el('ram:DefinedTradeContact', [el('ram:PersonName', o.contact),
      el('ram:TelephoneUniversalCommunication', [el('ram:CompleteNumber', o.phone || '')]), el('ram:EmailURIUniversalCommunication', [el('ram:URIID', o.email || '')])]),
    el('ram:PostalTradeAddress', [el('ram:PostcodeCode', p.zip), ...['LineOne', 'LineTwo', 'LineThree'].map((n, i) => el('ram:' + n, p.street[i] || '')), el('ram:CityName', p.city), el('ram:CountryID', p.country)]),
    el('ram:URIUniversalCommunication', [el('ram:URIID', o.email || '', ' schemeID="EM"')]),
    el('ram:SpecifiedTaxRegistration', [el('ram:ID', (o.vatId || '').replace(/\s/g, ''), ' schemeID="VA"')]),
    el('ram:SpecifiedTaxRegistration', [el('ram:ID', o.taxNo || '', ' schemeID="FC"')])]);
}

/** buyerEmail: Adresse, an die die Rechnung geht (XRechnung verlangt sie als elektronische Anschrift). */
export function eInvoice(s: Snapshot, format: EFormat, buyerEmail = ''): EInvoice {
  const x = format === 'xrechnung', missing: Missing[] = [], home = s.land || 'DE', cur = s.currency ?? 'EUR';
  const from = placeOf(s.issuer.address, home), to = placeOf(s.recipient.address, home);
  if (!from) missing.push('sellerAddress');
  if (!to) missing.push('buyerAddress');
  if (!s.issuer.vatId && !s.issuer.taxNo) missing.push('sellerTax');
  if (x && s.issuer.phone.replace(/\D/g, '').length < 3) missing.push('sellerPhone');
  if (x && !s.issuer.email) missing.push('sellerEmail');
  if (x && !buyerEmail) missing.push('buyerEmail');

  // Steueraufstellung: je Satz eine Zeile. Alles ohne Steuer gehört laut Norm in genau eine Zeile, mit allen Gründen
  const groups = s.groups ?? [], free = groups.filter(g => category(g.rate) === 'E'), taxed = groups.filter(g => category(g.rate) === 'S');
  const zero = s.lines.some(l => l.rate === 0), none = s.lines.some(l => l.rate == null);
  const reasons = [...new Set([none ? s.taxNote : '', zero ? s.zeroNote || (none ? '' : s.taxNote) : ''].map(r => (r || '').trim()).filter(Boolean))];
  const table = [...taxed.map(g => ({ cat: 'S', rate: g.rate as number, net: g.net, tax: g.tax, why: '' })),
    ...(free.length ? [{ cat: 'E', rate: 0, net: free.reduce((a, g) => a + g.net, 0), tax: free.reduce((a, g) => a + g.tax, 0), why: reasons.join(' ') }] : [])];
  if (!groups.length) missing.push('taxTable'); // Rechnungen aus der Zeit vor der Steueraufstellung
  if (free.length && ((none && !s.taxNote.trim()) || (zero && !(s.zeroNote || (none ? '' : s.taxNote)).trim()))) missing.push('taxReason');

  // Summenregeln der Norm (BR-CO-10, -14, -15, BR-S-08, BR-E-08, -09): müssen auf den Cent aufgehen
  const netOf = (l: InvLine) => l.net ?? NaN, sum = (list: number[]) => list.reduce((a, n) => a + n, 0);
  const fits = table.every(t => sum(s.lines.filter(l => category(l.rate) === t.cat && (t.cat === 'E' || l.rate === t.rate)).map(netOf)) === t.net && (t.cat === 'S' || t.tax === 0))
    && sum(s.lines.map(netOf)) === s.net && sum(table.map(t => t.net)) === s.net && sum(table.map(t => t.tax)) === s.tax && s.net + s.tax === s.gross
    && taxed.every(g => Math.abs(g.net * (g.rate as number) / 100 - g.tax) <= 1.01);
  if (groups.length && !fits) missing.push('sums');
  if (missing.length || !from || !to) return { xml: null, missing };

  const paid = s.paid?.amount ?? 0, due = s.gross - paid, iban = s.issuer.iban.replace(/\s/g, '');
  const transfer = !!iban && !s.ways?.only, credit = s.kind === 'cancellation';
  const note = [credit && s.cancels ? `Stornorechnung zur Rechnung ${s.cancels.number}` : s.phase === 'advance' ? 'Anzahlungsrechnung' : s.phase === 'final' && s.advanceNumber ? `Schlussrechnung, Anzahlung laut Rechnung ${s.advanceNumber} ist abgezogen` : '', `Teilnahme an „${s.conName}“, Anmeldung ${s.ref}`];

  const line = (l: InvLine, i: number) => {
    // Nettopreis bezogen auf die ganze Menge (BT-146 mit BT-149): So stimmt Menge × Preis immer genau, auch wenn sich der Betrag nicht glatt teilen lässt.
    // Preise dürfen nicht negativ sein, bei Rabatt und Storno ist deshalb die Menge negativ
    const net = l.net as number, q = String(l.qty), days = [...(l.serviceDays ?? [])].sort();
    return el('ram:IncludedSupplyChainTradeLineItem', [el('ram:AssociatedDocumentLineDocument', [el('ram:LineID', String(i + 1))]), el('ram:SpecifiedTradeProduct', [el('ram:Name', l.desc)]),
      el('ram:SpecifiedLineTradeAgreement', [el('ram:NetPriceProductTradePrice', [el('ram:ChargeAmount', money(Math.abs(net))), el('ram:BasisQuantity', q, ' unitCode="C62"')])]),
      el('ram:SpecifiedLineTradeDelivery', [el('ram:BilledQuantity', (net < 0 ? '-' : '') + q, ' unitCode="C62"')]),
      el('ram:SpecifiedLineTradeSettlement', [el('ram:ApplicableTradeTax', [el('ram:TypeCode', 'VAT'), el('ram:CategoryCode', category(l.rate)), el('ram:RateApplicablePercent', String(l.rate || 0))]),
        span('ram:BillingSpecifiedPeriod', days[0] || '', days[days.length - 1] || ''), el('ram:SpecifiedTradeSettlementLineMonetarySummation', [el('ram:LineTotalAmount', money(net))])])]);
  };
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' + el('rsm:CrossIndustryInvoice', [
    el('rsm:ExchangedDocumentContext', [
      x && el('ram:BusinessProcessSpecifiedDocumentContextParameter', [el('ram:ID', 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0')]),
      el('ram:GuidelineSpecifiedDocumentContextParameter', [el('ram:ID', 'urn:cen.eu:en16931:2017' + (x ? '#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0' : ''))])]),
    el('rsm:ExchangedDocument', [el('ram:ID', s.number), el('ram:TypeCode', credit ? '384' : '380'), date('ram:IssueDateTime', s.issueDate), ...note.map(n => n && el('ram:IncludedNote', [el('ram:Content', n)]))]),
    el('rsm:SupplyChainTradeTransaction', [...s.lines.map(line),
      el('ram:ApplicableHeaderTradeAgreement', [el('ram:BuyerReference', s.recipient.reference || s.ref),
        // Ohne USt-IdNr. verlangt die Norm eine andere Kennung des Verkäufers (BR-CO-26): hier die Steuernummer
        party('SellerTradeParty', from, { id: s.issuer.vatId ? '' : s.issuer.taxNo, name: s.issuer.name, contact: s.issuer.name, phone: s.issuer.phone, email: s.issuer.email, vatId: s.issuer.vatId, taxNo: s.issuer.taxNo }),
        party('BuyerTradeParty', to, { name: s.recipient.company || s.recipient.name, contact: s.recipient.company ? s.recipient.name : '', email: buyerEmail, vatId: s.recipient.vatId })]),
      '<ram:ApplicableHeaderTradeDelivery/>',
      el('ram:ApplicableHeaderTradeSettlement', [el('ram:PaymentReference', s.ref), el('ram:InvoiceCurrencyCode', cur),
        el('ram:SpecifiedTradeSettlementPaymentMeans', [el('ram:TypeCode', transfer ? '58' : '1'), !transfer && !!s.ways && el('ram:Information', s.ways.names),
          transfer && el('ram:PayeePartyCreditorFinancialAccount', [el('ram:IBANID', iban), el('ram:AccountName', s.issuer.name)]),
          transfer && el('ram:PayeeSpecifiedCreditorFinancialInstitution', [el('ram:BICID', s.issuer.bic.replace(/\s/g, ''))])]),
        ...table.map(t => el('ram:ApplicableTradeTax', [el('ram:CalculatedAmount', money(t.tax)), el('ram:TypeCode', 'VAT'), el('ram:ExemptionReason', t.why), el('ram:BasisAmount', money(t.net)), el('ram:CategoryCode', t.cat), el('ram:RateApplicablePercent', String(t.rate))])),
        span('ram:BillingSpecifiedPeriod', s.periodFrom, s.periodTo),
        el('ram:SpecifiedTradePaymentTerms', [!s.dueDate && el('ram:Description', credit ? 'Storno, keine Zahlung nötig' : 'Sofort fällig'), date('ram:DueDateDateTime', s.dueDate)]),
        el('ram:SpecifiedTradeSettlementHeaderMonetarySummation', [el('ram:LineTotalAmount', money(s.net)), el('ram:TaxBasisTotalAmount', money(s.net)), el('ram:TaxTotalAmount', money(s.tax), ` currencyID="${cur}"`),
          el('ram:GrandTotalAmount', money(s.gross)), paid ? el('ram:TotalPrepaidAmount', money(paid)) : '', el('ram:DuePayableAmount', money(due))]),
        credit && !!s.cancels && el('ram:InvoiceReferencedDocument', [el('ram:IssuerAssignedID', s.cancels.number), date('ram:FormattedIssueDateTime', s.cancels.date, 'qdt')])])])],
  ' xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100" xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100"') + '\n';
  return { xml, missing };
}
