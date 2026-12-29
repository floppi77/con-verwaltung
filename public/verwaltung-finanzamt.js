// Admin: „Daten für die Steuer“ – nach einer Con Zahlungen und Rechnungen als ZIP (Übersicht-PDF, Zahlungen.csv, Rechnungen.csv, alle Rechnungs-PDFs).
import { noticeTop } from './finanz-hinweis.js';
import { T, tf, pluralT } from './verwaltung-i18n.js';
import { landOf } from './laender.js';

/** „1 Rechnung, 3 Zahlungsunterlagen“ */
const dueTxt = d => pluralT(d.invoices, 'Rechnung', 'Rechnungen') + ', ' + pluralT(d.payments, 'Zahlungsunterlage', 'Zahlungsunterlagen') + ', ' + pluralT(d.expenses || 0, 'Ausgabe', 'Ausgaben');
const hasDue = d => d.invoices || d.payments || d.expenses;
import { sha256Hex } from './pruefsumme.js';
import { fromBase64, zipBlob } from './zip.js';

export function finanzamtSection(k) {
  const { el, rootApi, toast } = k;
  let groups = null, err = '', working = '', ret = { years: 0, due: { invoices: 0, payments: 0, keepFrom: 0 } }, retDraft = null;
  const euro = c => (c / 100).toLocaleString(window.CV?.moneyLocale || 'de-DE', { style: 'currency', currency: window.CV.currency });
  const load = () => rootApi('admin/finanzamt').then(r => { groups = r.groups || []; ret = r.retention || ret; retDraft = null; k.render(); }).catch(e => { err = e.message; groups = []; k.render(); });
  const save = (blob, name) => {
    const a = el('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  };
  async function download(g, b) {
    if (working) return;
    b.disabled = true; working = g.conId;
    try {
      const r = await rootApi('admin/finanzamt', { conId: g.conId }), files = [[r.names.summary, fromBase64(r.pdf)], [r.names.payments, r.paymentsCsv], [r.names.invoices, r.invoicesCsv]];
      const de = r.variant === 'de', archive = [];
      if (r.marginCsv) files.push([r.marginFile, r.marginCsv]);
      if (r.expensesCsv) files.push([de?'Ausgaben.csv':'Expenses.csv',r.expensesCsv]);
      files.push([de ? 'Positionen.csv' : 'Items.csv', r.positionsCsv], [de ? 'Zahlungsverlauf.csv' : 'Payment-history.csv', r.eventsCsv]);
      let i = 0;
      for (const receipt of r.receipts || []) {
        b.textContent = tf('Beleg {*} von {*} …', ++i, r.receipts.length);
        const x = await rootApi('admin/finanzamt/beleg', {conId:g.conId,id:receipt.id});
        const file = fromBase64(x.base64);
        if (await sha256Hex(file) !== receipt.hash) throw new Error(T('Prüfsumme des Belegs stimmt nicht.'));
        files.push([receipt.path,file]);
        archive.push({ path:receipt.path, sha256:receipt.hash, archivedUTC:new Date(receipt.createdMs).toISOString(), kind:'receipt' });
      }
      i = 0;
      for (const inv of r.invoices) {
        b.textContent = tf('Rechnung {*} von {*} …', ++i, r.invoices.length);
        const x = await rootApi('admin/finanzamt/rechnung', { id: inv.id });
        const pdf = fromBase64(x.pdf), path = r.names.dir + '/' + i + '-' + x.name;
        if (await sha256Hex(pdf) !== x.sha256) throw new Error(T('Die Prüfsumme der archivierten Rechnung stimmt nicht.'));
        files.push([path, pdf]);
        archive.push({ path, sha256: x.sha256, archivedUTC: new Date(x.archivedMs).toISOString(), reconstructed: x.reconstructed });

      }
      if (r.sample) files.unshift([r.readmeName, r.readme]);
      files.push([de ? 'Felder.txt' : 'Fields.txt', de
        ? 'Zahlungsverlauf: „Anfangsstand“ ist der erste bekannte Stand, „Änderung“ jeder spätere. Änderungen beziehen sich auf den vorigen Stand derselben Anmeldung. „Erfasst“ steht in Weltzeit (UTC), „Bezahlt am“ und „Erstattet am“ sind Tage am Ort der Con. Referenz verbindet Zahlungen und Anmeldungen. Die Rechnungsnummer verbindet Belege und Positionen. Alte Belege haben ggf. leere Steuerfelder je Position. archive.json nennt Archivzeit und SHA-256 je PDF. reconstructed=true kennzeichnet nachträglich erzeugte Kopien.' // i18n-ok: zweisprachiger ZIP-Inhalt
        : 'Payment history: opening = initial balance, change = updated balance. Changes refer to the previous balance for the same registration. “Recorded” uses UTC, “Paid on” and “Refunded on” are dates at the location of the con. Reference links payments and registrations. Invoice number links invoices and items. Older items may lack tax details. archive.json records archive time and SHA-256 per PDF. reconstructed=true indicates a recreated copy.']); // i18n-ok: zweisprachiger ZIP-Inhalt
      files.push(['archive.json', JSON.stringify(archive, null, 2)]);
      const sums = [];
      for (const [path, data] of files) sums.push(await sha256Hex(data) + '  ' + path);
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
    const inp = el('input', { id: 'fa-ret', type: 'number', min: '1', max: '30', step: '1', inputmode: 'numeric', value: retDraft ?? (ret.years || ''), placeholder: tf('z. B. {*}', landOf(window.CV_LAND).keepYears), style: 'width:110px', oninput: e => { retDraft = e.target.value; short(); } });
    const L = landOf(window.CV_LAND), warn = el('div', { class: 'warn', id: 'fa-kurz', role: 'status' }), short = () => { const v = Number(String(inp.value).trim() || 0); warn.hidden = !(v > 0 && v < L.keepYears); warn.textContent = tf('Das ist kürzer als die übliche Frist von {*} Jahren.', L.keepYears) + ' ' + T(L.keepText); }; short();
    const due = ret.years ? (hasDue(ret.due) ? tf('Abgelaufen, wird beim nächsten Lauf gelöscht: {*}.', dueTxt(ret.due)) : T('Nichts ist abgelaufen.')) : '';
    const save = el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: async e => {
      const v = Number(String(inp.value).trim() || 0), b = e.currentTarget;
      retDraft = String(inp.value);
      if (v && v !== ret.years) { // wie viel wäre bei dieser Frist sofort fällig? Vor dem endgültigen Löschen nachfragen
        try {
          const c = await rootApi('admin/finanzamt/aufbewahrung', { years: v, check: true });
          if (hasDue(c.due) && !confirm(tf('Schon jetzt abgelaufen und beim nächsten Lauf gelöscht: {*}. Weitermachen?', dueTxt(c.due)))) return;
        } catch (er) { toast(er.message, 6000); return; }
      }
      saveRetention(b);
    } }, T('Speichern'));
    return el('div', { style: 'display:grid;gap:6px;border-top:1px solid var(--border);padding-top:12px' },
      el('label', { for: 'fa-ret', style: 'font-weight:600', text: T('Aufbewahrungsfrist (Jahre)') }),
      el('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' }, inp, save), warn,
      el('p', { class: 'help', style: 'margin:0', text: T('Leer lassen = nie automatisch löschen.') + ' ' + T(landOf(window.CV_LAND).keepText) + ' ' + T('Bitte mit eurer Steuerberatung klären.') }),
        el('details', { class: 'mini' }, el('summary', { text: T('Was wird wann gelöscht?') }),
          el('p', { class: 'help', text: T('Nach Ablauf löscht die App Rechnungen und Zahlungsunterlagen automatisch und endgültig, immer zum Jahresende, gezählt ab dem Jahr der Rechnung bzw. Zahlung. Lade die Daten vorher herunter.') }),
          el('p', { class: 'help', text: T('Die Frist gilt auch für bezahlte und stornierte Ausgaben mit Belegen, frühestens ab Jahresende der letzten Erfassung. Offene Ausgaben bleiben erhalten. Bei laufenden Verfahren die Löschsperre nutzen.') })),
        due ? el('p', { class: 'help', style: 'margin:0;font-weight:600', text: due }) : null);
  }
  /** Rechnungen einer gelöschten Con: ansehen und stornieren (bei bestehenden Cons geht das in deren Verwaltung). */
  function goneInvoices(g) {
    const day = iso => iso ? new Date(iso + 'T12:00:00').toLocaleDateString(window.CV?.locale || 'de-DE', { day: 'numeric', month: 'numeric', year: 'numeric' }) : '';
    const box = el('div', { style: 'display:grid;gap:8px' }, el('p', { class: 'help', text: T('Lädt …') })), showPdf = async (b, inv) => {
      b.disabled = true;
      try { const x = await rootApi('admin/finanzamt/rechnung', { id: inv.id }); save(new Blob([fromBase64(x.pdf)], { type: 'application/pdf' }), x.name); }
      catch (e) { toast(e.message, 6000); } finally { b.disabled = false; }
    };
    const fill = async () => {
      try {
        const list = (await rootApi('admin/finanzamt/rechnungen', { conId: g.conId })).invoices;
        box.replaceChildren(el('p', { class: 'help', text: T('Die Con ist gelöscht. Ihre Rechnungen kannst du hier noch ansehen und stornieren, aber keine neuen ausstellen.') }),
          ...list.map(inv => el('div', { class: 'fa-inv', style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' },
            el('div', { style: 'flex:1 1 200px' }, el('b', { translate: 'no', text: inv.number }), el('div', { class: 'help', text: [day(inv.date), inv.recipient, euro(inv.total), inv.kind === 'cancellation' ? T('Stornorechnung') : inv.cancelled ? T('storniert') : ''].filter(Boolean).join(' · ') })),
            el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: e => showPdf(e.currentTarget, inv) }, 'PDF'), // i18n-ok: Dateiart
            inv.kind === 'invoice' && !inv.cancelled ? el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: async e => {
              const b = e.currentTarget;
              if (!confirm(tf('Rechnung {*} stornieren? Es entsteht eine Stornorechnung, die Rechnung bleibt erhalten.', inv.number))) return;
              b.disabled = true;
              try { const x = await rootApi('admin/finanzamt/stornieren', { id: inv.id }); toast(tf('Storniert. Stornorechnung {*} ist angelegt.', x.number), 6000); await fill(); }
              catch (err) { toast(err.message, 6000); b.disabled = false; }
            } }, T('Rechnung stornieren')) : null)));
      } catch (e) { box.replaceChildren(el('div', { class: 'err', role: 'alert', text: e.message })); }
    };
    return el('details', { class: 'more', style: 'flex-basis:100%', ontoggle: e => { if (e.target.open && !e.target.dataset.da) { e.target.dataset.da = '1'; fill(); } } }, el('summary', { text: T('Rechnungen ansehen oder stornieren') }), box);
  }
  function render() {
    if (groups === null) { load(); return el('div', { class: 'card' }, el('p', { class: 'help', text: T('Lädt …') })); }
    return el('div', { class: 'vw-sec' }, noticeTop(k), el('div', { class: 'card', style: 'display:grid;gap:12px' },
      el('p', { class: 'help', text: T('Finanzübersicht als PDF, Tabellen als CSV und vorhandene Belege als ZIP. Auch für private Cons und aufbewahrte Unterlagen gelöschter Cons. Keine Buchführung, Steuererklärung oder Steuerberatung. ZIP vertraulich behandeln.') }),
      err ? el('div', { class: 'err', role: 'alert', text: err }) : null,
      groups.length ? groups.map(g => el('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;align-items:center;border-top:1px solid var(--border);padding-top:10px' },
        el('div', { style: 'flex:1 1 240px' }, el('b', { translate: 'no', text: g.conName }),
          g.sample ? el('div', { class: 'help', style: 'font-weight:600', text: T('MUSTER: Demodaten, alles erfunden') }) : null,
          el('div', { class: 'help', text: [g.payments === 1 ? T('1 bezahlte Anmeldung') : tf('{*} bezahlte Anmeldungen', g.payments), g.invoices ? (g.invoices - g.credits === 1 ? T('1 Rechnung') : tf('{*} Rechnungen', g.invoices - g.credits)) : '', g.credits ? (g.credits === 1 ? T('1 Stornorechnung') : tf('{*} Stornorechnungen', g.credits)) : '', g.exists ? '' : T('Con gelöscht')].filter(Boolean).join(' · ') }),
          g.payments ? el('div', { class: 'help', text: g.back ? tf('Eingegangen {*} · zurückgezahlt {*} · bleibt {*}', euro(g.sum), euro(g.back), euro(g.sum - g.back)) : tf('Eingegangen {*}', euro(g.sum)) }) : null,
          g.expenses ? el('div', { class: 'help', text: (g.expenses - g.expensesOff === 1 ? T('1 Ausgabe') : tf('{*} Ausgaben', g.expenses - g.expensesOff)) + (g.expensesOff ? ' · ' + tf('{*} storniert', g.expensesOff) : '') + ' · ' + tf('bezahlt {*}', euro(g.spent)) }) : null),
        el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: async () => {
          if (!confirm(g.held ? T('Löschsperre aufheben? Abgelaufene Unterlagen können dann automatisch gelöscht werden.') : T('Alle Finanzunterlagen dieser Con vor dem Löschen schützen?'))) return;
          try { await rootApi('admin/finanzamt/sperre', { conId: g.conId, held: !g.held }); await load(); }
          catch (e) { toast(e.message, 6000); }
        } }, g.held ? T('Löschsperre aufheben') : T('Löschen sperren')),
        el('button', { class: 'btn btn-soft btn-sm', type: 'button', disabled: !!working, onclick: e => download(g, e.currentTarget) }, T('ZIP herunterladen')),
        g.invoices && !g.exists ? goneInvoices(g) : null,
        g.expenses && !g.held && !g.sample ? el('details',{style:'flex-basis:100%'},el('summary',{text:T('Ausgabenarchiv verwalten')}),
          el('p',{class:'help',text:T('Erst nach Ablauf aller Pflichten löschen. Ausgaben und Belegkopien verschwinden auch aus der Kostenübersicht. Zahlungen und Rechnungen bleiben erhalten.')}),
          el('button',{class:'btn btn-ghost btn-sm',type:'button',onclick:async()=>{
            if(working || !confirm(tf('Alle Ausgaben und Belege von „{*}“ endgültig löschen?',g.conName)))return;
            if(prompt(tf('Zum Bestätigen den Namen eingeben: {*}',g.conName))!==g.conName)return;
            try {await rootApi('admin/finanzamt/ausgaben-loeschen',{conId:g.conId,count:g.expenses,lastChange:g.lastChange,confirm:true});await load();}
            catch(e){toast(e.message,6000);}
          }},T('Ausgaben und Belege löschen'))):null))
        : el('p', { class: 'help', text: T('Noch keine Finanzunterlagen vorhanden.') }),
      retentionBox()));
  }
  return { id: 'finanzamt', ic: '🏛️', title: T('Daten für die Steuer'), sub: T('Zahlungen, Ausgaben und Rechnungen als ZIP'), render };
}
