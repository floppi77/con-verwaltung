// Admin: „Daten fürs Finanzamt“ – nach einer Con Zahlungen und Rechnungen als ZIP (Übersicht-PDF, Zahlungen.csv, Rechnungen.csv, alle Rechnungs-PDFs).
import { T, tf, pluralT } from './verwaltung-i18n.js';

/** „1 Rechnung, 3 Zahlungsunterlagen“ */
const dueTxt = d => pluralT(d.invoices, 'Rechnung', 'Rechnungen') + ', ' + pluralT(d.payments, 'Zahlungsunterlage', 'Zahlungsunterlagen');
import { fromBase64, zipBlob } from './zip.js';

export function finanzamtSection(k) {
  const { el, rootApi, toast } = k;
  let groups = null, err = '', working = '', ret = { years: 0, due: { invoices: 0, payments: 0, keepFrom: 0 } }, retDraft = null;
  const euro = c => (c / 100).toLocaleString(document.documentElement.lang === 'en' ? 'en-GB' : 'de-DE', { style: 'currency', currency: window.CV.currency });
  const load = () => rootApi('admin/finanzamt').then(r => { groups = r.groups || []; ret = r.retention || ret; retDraft = null; k.render(); }).catch(e => { err = e.message; groups = []; k.render(); });
  const save = (blob, name) => {
    const a = el('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  };
  async function download(g, b) {
    b.disabled = true; working = g.conId;
    try {
      const r = await rootApi('admin/finanzamt', { conId: g.conId }), files = [[r.names.summary, fromBase64(r.pdf)], [r.names.payments, r.paymentsCsv], [r.names.invoices, r.invoicesCsv]];
      const de = r.variant === 'de', archive = [];
      files.push([de ? 'Positionen.csv' : 'Items.csv', r.positionsCsv], [de ? 'Zahlungsverlauf.csv' : 'Payment-history.csv', r.eventsCsv]);
      const digest = async data => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data)), b => b.toString(16).padStart(2, '0')).join('');
      let i = 0;
      for (const inv of r.invoices) {
        b.textContent = tf('Rechnung {*} von {*} …', ++i, r.invoices.length);
        const x = await rootApi('admin/finanzamt/rechnung', { id: inv.id });
        const pdf = fromBase64(x.pdf), path = r.names.dir + '/' + i + '-' + x.name;
        if (await digest(pdf) !== x.sha256) throw new Error(T('Die Prüfsumme der archivierten Rechnung stimmt nicht.'));
        files.push([path, pdf]);
        archive.push({ path, sha256: x.sha256, archivedUTC: new Date(x.archivedMs).toISOString(), reconstructed: x.reconstructed });

      }
      if (r.sample) files.unshift([r.readmeName, r.readme]);
      files.push([de ? 'Felder.txt' : 'Fields.txt', de
        ? 'Zahlungsverlauf: opening = Anfangsbestand, change = geänderter Stand. Änderungen beziehen sich auf den vorigen Stand derselben Anmeldung. Zeitstempel in UTC. Referenz verbindet Zahlungen und Anmeldungen. Die Rechnungsnummer verbindet Belege und Positionen. Alte Belege haben ggf. leere Steuerfelder je Position. archive.json nennt Archivzeit und SHA-256 je PDF. reconstructed=true kennzeichnet nachträglich erzeugte Kopien.' // i18n-ok: zweisprachiger ZIP-Inhalt
        : 'Payment history: opening = initial balance, change = updated balance. Changes refer to the previous balance for the same registration. Timestamps use UTC. Reference links payments and registrations. Invoice number links invoices and items. Older items may lack tax details. archive.json records archive time and SHA-256 per PDF. reconstructed=true indicates a recreated copy.']); // i18n-ok: zweisprachiger ZIP-Inhalt
      files.push(['archive.json', JSON.stringify(archive, null, 2)]);
      const sums = [];
      for (const [path, data] of files) sums.push(await digest(data) + '  ' + path);
      files.push(['SHA256SUMS.txt', sums.join('\n') + '\n']); // i18n-ok: Standarddateiname
      save(zipBlob(files.map(([n, c]) => [r.base + '/' + n, c])), r.base + '.zip');
      toast(T('Die ZIP-Datei wurde heruntergeladen.'));
    } catch (e) { toast(e.message, 6000); } finally { working = ''; b.textContent = T('ZIP herunterladen'); b.disabled = false; }
  }
  async function saveRetention(b) {
    const v = String(retDraft ?? (ret.years || '')).trim();
    b.disabled = true;
    try {
      const r = await rootApi('admin/finanzamt/aufbewahrung', { years: v });
      ret = { years: r.years, due: r.due }; retDraft = null;
      toast(r.years ? T('Frist gespeichert.') : T('Keine automatische Löschung.')); k.render();
    } catch (e) { toast(e.message, 6000); b.disabled = false; }
  }
  function retentionBox() {
    const inp = el('input', { id: 'fa-ret', type: 'number', min: '1', max: '30', step: '1', inputmode: 'numeric', value: retDraft ?? (ret.years || ''), style: 'width:90px', oninput: e => { retDraft = e.target.value; } });
    const due = ret.years ? (ret.due.invoices || ret.due.payments ? tf('Abgelaufen, wird beim nächsten Lauf gelöscht: {*}.', dueTxt(ret.due)) : T('Nichts ist abgelaufen.')) : '';
    const save = el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: async e => {
      const v = Number(String(inp.value).trim() || 0), b = e.currentTarget;
      retDraft = String(inp.value);
      if (v && v !== ret.years) { // wie viel wäre bei dieser Frist sofort fällig? Vor dem endgültigen Löschen nachfragen
        try {
          const c = await rootApi('admin/finanzamt/aufbewahrung', { years: v, check: true });
          if ((c.due.invoices || c.due.payments) && !confirm(tf('Schon jetzt abgelaufen und beim nächsten Lauf gelöscht: {*}. Weitermachen?', dueTxt(c.due)))) return;
        } catch (er) { toast(er.message, 6000); return; }
      }
      saveRetention(b);
    } }, T('Speichern'));
    return el('div', { style: 'display:grid;gap:6px;border-top:1px solid var(--border);padding-top:12px' },
      el('label', { for: 'fa-ret', style: 'font-weight:600', text: T('Aufbewahrungsfrist (Jahre)') }),
      el('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' }, inp, save),
      el('p', { class: 'help', style: 'margin:0', text: tf('Leer lassen = nie automatisch löschen. Trägst du eine Frist ein, löscht die App Rechnungen und Zahlungsunterlagen automatisch, sobald die Frist abgelaufen ist (zum Ende des Kalenderjahres, {*} nach dem Jahr der Rechnung bzw. Zahlung). In Deutschland sind es meist 8 bis 10 Jahre – bitte kläre die richtige Frist mit eurer Steuerberatung. Gelöscht ist endgültig: Lade die Daten vorher herunter.', pluralT(ret.years || 'N', 'Jahr', 'Jahre')) }),
      due ? el('p', { class: 'help', style: 'margin:0;font-weight:600', text: due }) : null);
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
        el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: async () => {
          if (!confirm(g.held ? T('Löschsperre aufheben? Abgelaufene Unterlagen können dann automatisch gelöscht werden.') : T('Alle Finanzunterlagen dieser Con vor dem Löschen schützen?'))) return;
          try { await rootApi('admin/finanzamt/sperre', { conId: g.conId, held: !g.held }); await load(); }
          catch (e) { toast(e.message, 6000); }
        } }, g.held ? T('Löschsperre aufheben') : T('Löschen sperren')),
        el('button', { class: 'btn btn-soft btn-sm', type: 'button', disabled: !!working, onclick: e => download(g, e.currentTarget) }, T('ZIP herunterladen'))))
        : el('p', { class: 'help', text: T('Noch nichts da – es erscheint, sobald eine Anmeldung bezahlt oder eine Rechnung erstellt ist.') }),
      retentionBox());
  }
  return { id: 'finanzamt', ic: '🏛️', title: T('Daten fürs Finanzamt'), sub: T('Zahlungen und Rechnungen einer Con als ZIP'), render };
}
