// Prüfseite für Rechnungen: Nummer + Kontrollcode → Konto und Betrag der echten Rechnung (Server: src/module/rechnung/echtheit.ts).
const T = s => (window.CV && window.CV.T ? window.CV.T(s) : s);
const $ = id => document.getElementById(id);
const q = new URLSearchParams(location.search);
const el = (tag, attrs, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (k === 'text') e.textContent = v; else if (v != null) e.setAttribute(k, v); } e.append(...kids.flat(Infinity).filter(x => x != null)); return e; };
if (q.get('nr') || q.get('code')) { // über Link oder QR-Code gekommen: Adresse zeigen (ein Angreifer könnte eine andere Seite verlinken)
  $('nr').value = q.get('nr') || ''; $('code').value = q.get('code') || '';
  const v = $('via'); v.hidden = false;
  v.replaceChildren(T('Du bist über einen Link oder QR-Code hierher gekommen. Prüfe die Adresse in der Adressleiste: Sie muss die bekannte Seite des Rechnungsausstellers sein. Im Zweifel tippe die Adresse selbst ein.'), ' ', el('b', { text: location.host, translate: 'no' }));
}
const eur = (c, v, currency = 'EUR') => new Intl.NumberFormat(v === 'de' ? (currency === 'CHF' ? 'de-CH' : 'de-DE') : v || 'en', { style: 'currency', currency }).format(c / 100);
$('f').addEventListener('submit', async e => {
  e.preventDefault();
  const out = $('out'); out.replaceChildren(el('p', { class: 'help', text: T('Prüfe …') }));
  const shortest = new Promise(done => setTimeout(done, 400)); // „Prüfe …“ bleibt kurz stehen, sonst sieht man beim zweiten Tippen nichts
  try {
    const res = await fetch('/api/rechnung-pruefen?nr=' + encodeURIComponent($('nr').value.trim()) + '&code=' + encodeURIComponent($('code').value.trim()));
    const d = await window.CV.json(res);
    await shortest;
    if (!res.ok) throw new Error(d.error ? T(d.error) : T('Das hat nicht geklappt. Bitte noch einmal versuchen.'));
    const row = (k, v, big) => [el('dt', { text: T(k) }), el('dd', { text: v, translate: 'no', style: 'margin:0;' + (big ? 'font-weight:700;font-size:1.1em' : '') })];
    const date = d.issueDate ? new Date(d.issueDate + 'T12:00:00Z').toLocaleDateString(window.CV?.locale || undefined, { timeZone: 'UTC' }) : '';
    out.replaceChildren(el('div', { class: 'card vw-sec', role: 'status' },
      el('h2', { class: 'section-title', text: d.cancelled ? T('Diese Rechnung ist echt, wurde aber storniert.') : T('Diese Rechnung ist echt.') }),
      el('dl', { class: 'kv', style: 'display:grid;grid-template-columns:max-content 1fr;gap:6px 16px;margin:0' }, ...row('Rechnungsnummer', d.number), ...row('Aussteller', d.issuer), ...row('Veranstaltung', d.conName), ...row('Datum', date),
        ...row('Betrag', eur(d.kind === 'cancellation' ? -d.gross : d.gross, d.variant, d.currency), true), ...(d.iban ? row('IBAN', d.iban, true) : []), ...(d.sortCode ? row('Sort Code', d.sortCode, true) : []), ...(d.routing ? row('Routingnummer', d.routing, true) : []), ...(d.accountNo ? row('Kontonummer', d.accountNo, true) : []), ...(d.bic ? row('BIC', d.bic) : []), ...(d.bank ? row('Bank', d.bank) : [])),
      el('p', { class: 'help', text: T('Vergleiche Kontoverbindung und Betrag mit deiner Rechnung. Weichen sie ab, überweise nicht und frage beim Aussteller telefonisch nach.') })));
  } catch (err) { out.replaceChildren(el('div', { class: 'warn', role: 'alert', text: err.message })); }
});
