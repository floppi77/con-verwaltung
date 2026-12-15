// Admin: „Daten fürs Finanzamt“ – nach einer Con Zahlungen und Rechnungen als ZIP (Übersicht-PDF, Zahlungen.csv, Rechnungen.csv, alle Rechnungs-PDFs).
import { T, tf } from './verwaltung-i18n.js';
import { fromBase64, zipBlob } from './zip.js';

export function finanzamtSection(k) {
  const { el, rootApi, toast } = k;
  let groups = null, err = '', working = '';
  const euro = c => (c / 100).toLocaleString(document.documentElement.lang === 'en' ? 'en-GB' : 'de-DE', { style: 'currency', currency: 'EUR' });
  const load = () => rootApi('admin/finanzamt').then(r => { groups = r.groups || []; k.render(); }).catch(e => { err = e.message; groups = []; k.render(); });
  const save = (blob, name) => {
    const a = el('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  };
  async function download(g, b) {
    b.disabled = true; working = g.conId;
    try {
      const r = await rootApi('admin/finanzamt', { conId: g.conId }), files = [['Uebersicht.pdf', fromBase64(r.pdf)], ['Zahlungen.csv', r.paymentsCsv], ['Rechnungen.csv', r.invoicesCsv]];
      let i = 0;
      for (const inv of r.invoices) {
        b.textContent = tf('Rechnung {*} von {*} …', ++i, r.invoices.length);
        const x = await rootApi('admin/finanzamt/rechnung', { id: inv.id });
        files.push(['Rechnungen/' + x.name, fromBase64(x.pdf)]);
      }
      if (r.sample) files.unshift(['LIESMICH-MUSTER.txt', T('MUSTER – Das sind Demodaten aus der Demo-Con (alles erfunden). Sie zeigen nur, wie die Zusammenstellung fürs Finanzamt aussieht, und sind nicht dafür bestimmt.') + '\r\n']);
      save(zipBlob(files.map(([n, c]) => [r.base + '/' + n, c])), r.base + '.zip');
      toast(T('Die ZIP-Datei wurde heruntergeladen.'));
    } catch (e) { toast(e.message, 6000); } finally { working = ''; b.textContent = T('ZIP herunterladen'); b.disabled = false; }
  }
  function render() {
    if (groups === null) { load(); return el('div', { class: 'card' }, el('p', { class: 'help', text: T('Lädt …') })); }
    return el('div', { class: 'card', style: 'display:grid;gap:12px' },
      el('p', { class: 'help', text: T('Nach einer Con: Eine ZIP-Datei mit einer Übersicht (PDF), der Liste aller Zahlungen und Rückzahlungen (CSV, für Excel), der Liste aller Rechnungen mit Netto, Steuer und Brutto (CSV) und allen Rechnungen als PDF. Sie gilt auch für Cons, die schon gelöscht sind, solange die Zahlungsunterlagen und Rechnungen aufbewahrt werden. Das ist eine Zusammenstellung der gespeicherten Angaben („bezahlt“ hat die Orga abgehakt), keine Buchführung und kein Kontoauszug. Bitte gib sie an die Kasse bzw. an die Steuerberatung weiter.') }),
      err ? el('div', { class: 'err', role: 'alert', text: err }) : null,
      groups.length ? groups.map(g => el('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;align-items:center;border-top:1px solid var(--border);padding-top:10px' },
        el('div', { style: 'flex:1 1 240px' }, el('b', { translate: 'no', text: g.conName }),
          g.sample ? el('div', { class: 'help', style: 'font-weight:600', text: T('MUSTER – Demodaten, alles erfunden') }) : null,
          el('div', { class: 'help', text: [g.payments === 1 ? T('1 Zahlung') : tf('{*} Zahlungen', g.payments), euro(g.sum), g.invoices ? (g.invoices === 1 ? T('1 Rechnung') : tf('{*} Rechnungen', g.invoices)) : '', g.exists ? '' : T('Con gelöscht')].filter(Boolean).join(' · ') })),
        el('button', { class: 'btn btn-soft btn-sm', type: 'button', disabled: !!working, onclick: e => download(g, e.currentTarget) }, T('ZIP herunterladen'))))
        : el('p', { class: 'help', text: T('Noch nichts da – es erscheint, sobald eine Anmeldung bezahlt oder eine Rechnung erstellt ist.') }));
  }
  return { id: 'finanzamt', ic: '🏛️', title: T('Daten fürs Finanzamt'), sub: T('Zahlungen und Rechnungen einer Con als ZIP'), render };
}
