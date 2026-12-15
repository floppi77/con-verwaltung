// Rechnungen (Verwaltung einer Con › Anmeldung › Rechnungen; Modul „Rechnungen“, standardmäßig aus):
// Aussteller (Verein/Firma, gilt für die ganze Instanz), Einstellungen dieser Con (Ausführung de/en-GB/en-US, Steuer, Fristen, Texte),
// neue Rechnung zu einer zugesagten Anmeldung, Liste mit Ansehen/Drucken/Herunterladen und Stornieren. Server: src/module/rechnung/.
import { T, tf } from './verwaltung-i18n.js';
export function rechnungSection(k) {
  const { el, api, toast, help, field } = k;
  let st = null, err = '', busy = false, pick = '', rec = { name: '', company: '', address: '', vatId: '', reference: '' }, variant = '';
  const slug = (location.pathname.match(/^\/c\/([^/]+)/) || [])[1] || '';
  const KEY_OPEN = 'cv.' + slug + '.rechnungOpen';
  const get = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const set = (key, v) => { try { v == null ? localStorage.removeItem(key) : localStorage.setItem(key, v); } catch { /* privat */ } };
  const money = (c, v, currency = window.CV.currency) => new Intl.NumberFormat(v === 'en-US' ? 'en-US' : v === 'en-GB' ? 'en-GB' : (window.CV?.locale || 'de-DE'), { style: 'currency', currency }).format(c / 100);
  const when = ms => new Date(ms).toLocaleDateString(window.CV?.locale || 'de-DE', { day: 'numeric', month: 'numeric', year: 'numeric' });
  const VARIANTS = [['de', T('Deutsch (Rechnung, A4)')], ['en-GB', T('Englisch – Großbritannien (Invoice, A4, VAT)')], ['en-US', T('Englisch – USA (Invoice, Letter)')]];
  async function load() {
    try { st = await api('orga/rechnungen'); err = ''; if (!variant) variant = st.cfg.variant; } catch (e) { err = e.message; }
    busy = false;
    k.render();
  }
  const input = (value, onin, o = {}) => el(o.multi ? 'textarea' : 'input', { type: o.multi ? null : 'text', maxlength: o.max, placeholder: o.ph, rows: o.multi ? (o.rows || 3) : null, value: value ?? '', oninput: e => onin(e.target.value) });
  const select = (opts, value, onchange) => el('select', { onchange: e => onchange(e.target.value) }, ...opts.map(([v, l]) => el('option', { value: v, selected: v === value ? true : null }, l)));

  /* ----- PDF: ansehen/drucken (neues Fenster, vor dem Warten geöffnet, damit Handys es nicht blockieren) und herunterladen ----- */
  async function pdf(x, download, preview) {
    const w = download ? null : window.open('', '_blank');
    try {
      const headers = { authorization: 'Bearer ' + k.token() }; // i18n-ok: HTTP-Autorisierung
      const res = preview
        ? await fetch(k.apiBase + 'orga/rechnungen/vorschau', { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(preview) })
        : await fetch(k.apiBase + 'orga/rechnungen/' + x.id + '/pdf', { headers });
      if (!res.ok) { let m = ''; try { m = (await res.json()).error; } catch { /* leer */ } throw new Error(m ? T(m) : T('Die Rechnung konnte nicht geladen werden.')); }
      const blob = await res.blob(), url = URL.createObjectURL(blob);
      if (download || !w) { const a = el('a', { href: url, download: preview ? 'preview.pdf' : (x.variant === 'de' ? 'Rechnung-' : 'Invoice-') /* i18n-ok: Dateiname */ + x.number + '.pdf' }); document.body.append(a); a.click(); a.remove(); }
      else w.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) { if (w) w.close(); toast(e.message); }
  }
  async function run(fn) {
    if (busy) return;
    busy = true;
    try {
      await fn();
      await load();
    } catch (e) {
      // Bei Eingabefehlern Positionen und Datumsfelder zur Korrektur behalten.
      toast(e.message);
    } finally { busy = false; }
  }

  /* ----- Aussteller (ganze Instanz, nur Admin) ----- */
  function issuerCard() {
    const i = { ...st.issuer };
    const row = (label, key, o = {}, hint) => field(label, input(i[key], v => { i[key] = v; }, o), hint, o.opt ? T('freiwillig') : undefined);
    const save = el('button', { class: 'btn btn-primary', type: 'button', disabled: busy || !st.canEdit ? true : null, onclick: () => run(async () => {
      const r = await api('orga/rechnungen/aussteller', i); toast(T('Gespeichert.')); st.issuer = r.issuer;
    }) }, T('Aussteller speichern'));
    const body = el('div', null,
      help(T('Wer die Rechnung ausstellt – Verein oder Firma. Gilt für alle Cons dieser Instanz und steht im Briefkopf und in der Fußzeile jeder Rechnung.')),
      row(T('Name'), 'name', { max: 120, ph: T('z. B. Brettspielverein Beispiel e. V.') }),
      row(T('Anschrift'), 'address', { multi: true, rows: 3, max: 300, ph: T('Straße Nr.\nPLZ Ort\nLand') }),
      row(T('E-Mail'), 'email', { max: 120, opt: true }), row(T('Telefon'), 'phone', { max: 40, opt: true }), row(T('Webseite'), 'website', { max: 120, opt: true }),
      row(T('Steuernummer'), 'taxNo', { max: 40, opt: true }, T('Das Finanzamt vergibt sie. Bei Vereinen und Unternehmen in Deutschland gehört entweder sie oder die USt-IdNr. auf die Rechnung.')),
      row(T('USt-IdNr. / VAT-Nr.'), 'vatId', { max: 30, opt: true }),
      row(T('Bank'), 'bank', { max: 80, opt: true }),
      row(T('Sort Code (Großbritannien)'), 'sortCode', { max: 10, opt: true, ph: '12-34-56' }), row(T('Routingnummer (USA, ABA)'), 'routing', { max: 12, opt: true }), row(T('Kontonummer (Großbritannien, USA)'), 'accountNo', { max: 24, opt: true }),
      row(T('IBAN'), 'iban', { max: 40, opt: true }, T('Die Prüfziffer wird beim Speichern kontrolliert.')), row(T('BIC'), 'bic', { max: 15, opt: true }),
      row(T('Zeile in der Fußzeile'), 'footer', { max: 160, opt: true }, T('z. B. Vorstand, Registergericht, Vereinsregisternummer, Geschäftsführer – bei Vereinen und Firmen oft Pflicht.')),
      row(T('Vorsilbe der Rechnungsnummer'), 'numberPrefix', { max: 20 }, T('Mit {JJJJ} für das Jahr; danach folgt eine laufende vierstellige Nummer, z. B. RE-2027-0001. Die Nummern sind fortlaufend und ändern sich nie.')),
      el('div', { class: 'actions' }, save), st.canEdit ? null : help(T('Nur ein Admin ändert diese Angaben.')),
      st.fingerprint ? el('div', null, el('h4', { text: T('Digitale Signatur') }),
        help(T('Wenn der Signaturschlüssel verfügbar ist, wird die Rechnung digital signiert. Ändert jemand unterwegs etwas daran – etwa die Kontoverbindung –, zeigt das PDF-Programm die Signatur als ungültig. Das Zertifikat ist selbst ausgestellt, das Programm nennt den Aussteller deshalb „unbekannt“. Veröffentliche den Fingerabdruck unten z. B. auf eurer Webseite, dann können Empfänger ihn beim Prüfen vergleichen.')),
        el('p', { class: 'mono', text: st.fingerprint, translate: 'no' })) : null);
    return el('details', { class: 'vw-fold', open: (!st.ready || get(KEY_OPEN) === '1') ? true : null, ontoggle: e => set(KEY_OPEN, e.target.open ? '1' : null) },
      el('summary', null, T('Rechnungsaussteller'), st.ready ? el('span', { class: 'opt', text: ' – ' + st.issuer.name }) : el('span', { class: 'err', text: ' – ' + T('noch nicht eingetragen') })), body);
  }

  /* ----- Einstellungen dieser Con ----- */
  function cfgCard() {
    const c = { ...st.cfg };
    const taxRate = input(c.taxRate, v => { c.taxRate = v; }), taxNote = input(c.taxNote, v => { c.taxNote = v; }, { multi: true, rows: 2, max: 400 });
    const taxSel = select([['none', T('Ohne Umsatzsteuer (Kleinunternehmer, gemeinnützig, steuerfrei)')], ['rate', T('Mit Umsatzsteuer / VAT / Sales Tax')]], c.taxMode, v => { c.taxMode = v; st.cfg = { ...c }; k.render(); });
    const save = el('button', { class: 'btn btn-primary', type: 'button', disabled: busy || !st.canEdit ? true : null, onclick: () => run(async () => {
      const r = await api('orga/rechnungen/einstellungen', { ...c, taxRate: Number(String(c.taxRate).replace(',', '.')) }); toast(T('Gespeichert.')); st.cfg = r.cfg; variant = r.cfg.variant;
    }) }, T('Einstellungen speichern'));
    const warn = (st.warnings && st.warnings[c.variant] || []).filter(() => c.taxMode === st.cfg.taxMode && c.variant === st.cfg.variant);
    return el('div', { class: 'card vw-sec' }, el('h3', { text: T('Einstellungen für diese Con') }),
      warn.length ? el('div', { class: 'warn', role: 'status' }, warn.map(w => el('p', { style: 'margin:0', text: T(w) }))) : null,
      field(T('Ausführung'), select(VARIANTS, c.variant, v => { c.variant = v; })), help(T('Die Ausführung bestimmt Sprache, Datums- und Zahlenschreibweise, das Papierformat (USA: Letter) und die Begriffe (VAT/Tax). Die Ausführung kannst du je Rechnung ändern. Die Währung gilt für die gesamte Instanz.')),
      field(T('Umsatzsteuer'), taxSel),
      c.taxMode === 'rate' ? el('div', null,
        field(T('Steuersatz in %'), taxRate, T('Die Preise der Con gelten als Bruttopreise; die Rechnung weist die enthaltene Steuer aus.')),
        field(T('Tagesgäste in %'), input(c.dayRate, v => { c.dayRate = v; })),
        field(T('Übernachtungsgäste in %'), input(c.nightRate, v => { c.nightRate = v; })),
        help(T('Leer übernimmt den allgemeinen Satz. Bei Pauschalpreisen gilt der allgemeine Satz.')),
        field(T('USA · Steuergebiet'), input(c.jurisdiction, v => { c.jurisdiction = v; }, { max: 90 })),
        el('details', { open: c.variant === 'en-GB' && window.CV.currency !== 'GBP' ? true : null },
          el('summary', null, T('UK · VAT in GBP')),
          field(T('GBP je Währungseinheit') + ' (' + window.CV.currency + ')', input(c.gbpRate, v => { c.gbpRate = v; })),
          field(T('Kursdatum'), el('input', { type: 'date', value: c.rateDate || '', oninput: e => { c.rateDate = e.target.value; } })),
          field(T('Kursquelle'), input(c.rateSource, v => { c.rateSource = v; }, { max: 100 })),
          help(T('Den Kurs vor der Ausstellung für den jeweiligen Steuerzeitpunkt prüfen.'))))
        : el('div', null, field(T('Steuerbefreiung'), select([['other', T('Sonstiger Grund')], ['small', T('Kleinunternehmer (§ 19 UStG)')], ['charity', T('Gemeinnütziger Träger')]], c.basis || 'other', v => { c.basis = v; })),
          field(T('Hinweis zur Steuer auf der Rechnung'), taxNote, T('Bei § 19 wird der Hinweis automatisch gesetzt. Bei Gemeinnützigkeit die konkrete Rechtsgrundlage eintragen.'))),
      field(T('Zahlungsfrist in Tagen'), input(c.dueDays, v => { c.dueDays = v; })),
      field(T('Rechnung automatisch erstellen und mailen'), select([['off', T('Nicht automatisch – ich erstelle sie von Hand')], ['confirm', T('Bei Zusage des Platzes')], ['paid', T('Bei Zahlungseingang')]], c.auto, v => { c.auto = v; })),
      help(T('Automatisch gibt es die Rechnung nur, wenn die Anmeldung eine Rechnungsadresse enthält (Feld im Anmeldeformular oder von dir nachgetragen) und der E-Mail-Versand eingerichtet ist. Sie geht mit PDF an die E-Mail-Adresse der Anmeldung. Was nicht klappt, bleibt in der Liste und lässt sich von Hand erstellen und senden.')),
      field(T('Text vor den Positionen'), input(c.intro, v => { c.intro = v; }, { multi: true, rows: 2, max: 600, ph: st.defaults.intro[c.variant] }), null, T('leer = Standardtext')),
      field(T('Text am Ende'), input(c.outro, v => { c.outro = v; }, { multi: true, rows: 2, max: 600 }), null, T('freiwillig')),
      el('div', { class: 'actions' }, save),
      help(T('Hinweis: Das ist keine Steuerberatung. Bitte prüfe die Angaben (Steuerart, Hinweistexte, Pflichtangaben) selbst oder mit deiner Steuerberatung. Rechnungen zwischen Unternehmen im Inland müssen in Deutschland je nach Umsatz ab 2027 bzw. 2028 als E-Rechnung (strukturierte Daten, nicht nur PDF) gestellt werden; Rechnungen an Privatpersonen, Kleinbeträge bis 250 € und Kleinunternehmer sind nach unserem Stand ausgenommen. Dieses Modul erzeugt PDF-Rechnungen, keine E-Rechnungen.')));
  }

  /* ----- Neue Rechnung ----- */
  function newCard() {
    const cands = st.candidates;
    const vw = el('div', { class: 'warn', role: 'status', hidden: true });
    const showWarn = () => { const w = (st.warnings && st.warnings[variant]) || []; vw.hidden = !w.length; vw.textContent = w.map(T).join(' '); };
    queueMicrotask(showWarn);
    if (!cands.length) return el('div', { class: 'card vw-sec' }, el('h3', { text: T('Neue Rechnung') }), help(T('Zurzeit gibt es keine Anmeldung mit zugesagtem Platz und Betrag, für die noch eine Rechnung fehlt.')));
    if (!cands.some(c => c.id === pick)) { pick = ''; }
    const prefill = c => { rec = c.billing ? { name: c.billing.name, company: c.billing.company, address: c.billing.address, vatId: c.billing.vatId, reference: c.billing.reference } : { name: c.name, company: '', address: '', vatId: '', reference: '' }; };
    const sel = el('select', { onchange: e => { pick = e.target.value; const c = cands.find(x => x.id === pick); if (c) prefill(c); k.render(); } },
      el('option', { value: '' }, T('– Anmeldung wählen –')), ...cands.map(c => el('option', { value: c.id, selected: c.id === pick ? true : null }, c.ref + ' · ' + (c.name || c.email) + ' · ' + money(c.amount, 'de') + (c.billing ? ' · ' + T('mit Rechnungsadresse') + (c.billing.name && c.billing.name !== c.name ? ' (' + c.billing.name + ')' : '') : ''))));
    const extra = {}, items = [], rows = el('div');
    const chosen = cands.find(c => c.id === pick);
    const prior = st.invoices.find(i => i.registrationId === pick && i.phase === 'advance' && i.kind === 'invoice' && !i.cancelledBy);
    const dateField = (label, key) => field(label, el('input', { type: 'date', oninput: e => { extra[key] = e.target.value; } }));
    const add = () => {
      const item = { desc: '', qty: 1, unit: '', rate: st.cfg.taxRate };
      items.push(item);
      const row = el('fieldset', null,
        field(T('Beschreibung'), input('', v => { item.desc = v; }, { max: 150 })),
        field(T('Menge'), input(1, v => { item.qty = v; })),
        field(T('Einzelpreis brutto') + ' (' + window.CV.currency + ')', input('', v => { item.unit = v; })),
        st.cfg.taxMode === 'rate' ? field(T('Steuersatz in %'), input(item.rate, v => { item.rate = v; })) : null,
        el('button', { type: 'button', class: 'btn btn-soft', onclick: () => { items.splice(items.indexOf(item), 1); row.remove(); } }, T('Position entfernen')));
      rows.append(row);
    };
    const payload = () => ({
      registrationId: pick, variant, recipient: rec, ...extra,
      items: items.map(i => ({ ...i, unit: /^\d+([.,]\d{1,2})?$/.test(i.unit.trim()) ? Math.round(Number(i.unit.replace(',', '.')) * 100) : null })),
    });
    const form = !pick ? null : el('div', null,
      prior ? help(T('Schlussrechnung') + ' · ' + prior.number + ' · −' + money(prior.total, variant)) :
        chosen.partial > 0 && chosen.partial < chosen.amount ? field(T('Rechnungsart'), select([['regular', T('Rechnung')], ['advance', T('Anzahlungsrechnung') + ' · ' + money(chosen.partial, variant)]], 'regular', v => { extra.advance = v === 'advance'; })) : null,
      field(T('Name des Empfängers'), input(rec.name, v => { rec.name = v; }, { max: 120 })),
      field(T('Firma / Verein'), input(rec.company, v => { rec.company = v; }, { max: 120 }), null, T('freiwillig')),
      field(T('Anschrift des Empfängers'), input(rec.address, v => { rec.address = v; }, { multi: true, rows: 3, max: 300, ph: T('Straße Nr.\nPLZ Ort\nLand') })),
      field(T('USt-IdNr. des Empfängers'), input(rec.vatId, v => { rec.vatId = v; }, { max: 30 }), null, T('freiwillig')),
      field(T('Referenz des Empfängers (z. B. Bestellnummer)'), input(rec.reference, v => { rec.reference = v; }, { max: 60 }), null, T('freiwillig')),
      field(T('Ausführung'), select(VARIANTS, variant, v => { variant = v; showWarn(); })), vw,
      el('details', null, el('summary', null, T('Leistungszeitraum und Positionen anpassen')),
        help(T('Leere Datumsfelder übernehmen die Buchungsdaten. Eigene Positionen ersetzen die automatische Berechnung und müssen den Gesamtpreis ergeben.')),
        dateField(T('Leistung von'), 'periodFrom'), dateField(T('Leistung bis'), 'periodTo'), dateField(T('Steuerzeitpunkt'), 'taxPoint'),
        rows, el('button', { class: 'btn btn-soft', type: 'button', onclick: add }, T('Position hinzufügen'))),
      help(T('Die PDF-Vorschau verwendet die gespeicherten Einstellungen und deine Eingaben. Sie vergibt keine Rechnungsnummer.')),
      el('div', { class: 'actions' },
        el('button', { class: 'btn btn-soft', type: 'button', disabled: busy, onclick: () => pdf(null, false, payload()) }, T('Rechnungsvorschau (PDF)')),
        el('button', { class: 'btn btn-primary', type: 'button', disabled: busy, onclick: () => run(async () => {
        const r = await api('orga/rechnungen/erstellen', payload());
        toast(tf('Rechnung {*} erstellt.', r.number) + ((r.warnings || []).length ? ' ' + r.warnings.map(T).join(' ') : ''), (r.warnings || []).length ? 9000 : undefined); pick = ''; await pdf({ id: r.id, variant, number: r.number }, false);
      }) }, T('Rechnung erstellen'))));
    return el('div', { class: 'card vw-sec' }, el('h3', { text: T('Neue Rechnung') }),
      help(T('Nach dem Erstellen lässt sich eine Rechnung nicht mehr ändern – nur stornieren und neu ausstellen. Hat die Person im Anmeldeformular eine Rechnungsadresse angegeben, ist sie schon ausgefüllt; sonst trägst du sie hier ein.')),
      field(T('Anmeldung mit zugesagtem Platz'), sel), form);
  }

  /* ----- Liste ----- */
  function listCard() {
    const rows = st.invoices;
    if (!rows.length) return el('div', { class: 'card vw-sec' }, el('h3', { text: T('Ausgestellte Rechnungen') }), help(T('Noch keine Rechnung ausgestellt.')));
    const btn = (label, fn, cls = 'btn-ghost btn-sm') => el('button', { class: 'btn ' + cls, type: 'button', disabled: busy ? true : null, onclick: fn }, label);
    return el('div', { class: 'card vw-sec' }, el('h3', { text: T('Ausgestellte Rechnungen') }),
      el('div', { class: 'table-wrap' }, el('table', { class: 'tbl' },
        el('thead', null, el('tr', null, ...[T('Nummer'), T('Datum'), T('Empfänger'), T('Betrag'), '', ''].map(h => el('th', { text: h })))),
        el('tbody', null, ...rows.map(x => el('tr', null,
          el('td', null, x.number, x.variant === 'en-GB' ? ' · ' + T('Großbritannien') : x.variant === 'en-US' ? ' · ' + T('USA') : '', x.phase === 'advance' ? ' · ' + T('Anzahlungsrechnung') : x.phase === 'final' ? ' · ' + T('Schlussrechnung') : '', x.kind === 'cancellation' ? el('span', { class: 'opt', text: ' ' + T('Storno') }) : x.cancelledBy ? el('span', { class: 'opt', text: ' ' + T('storniert') }) : null,
            x.sentMs ? el('span', { class: 'opt', title: x.sentTo || '', text: ' · ' + T('verschickt') }) : null),
          el('td', { text: when(x.issuedMs) }), el('td', { text: x.recipient, translate: 'no' }), el('td', { text: money(x.total, x.variant, x.currency) }),
          el('td', null, btn(T('Ansehen / Drucken'), () => pdf(x, false)), ' ', btn(T('Herunterladen'), () => pdf(x, true)), ' ',
            btn(x.sentMs ? T('Nochmal mailen') : T('Per Mail senden'), () => {
              if (!st.mailReady) { toast(T('Der E-Mail-Versand ist noch nicht eingerichtet (Verwaltung › Admin › E-Mail-Versand).')); return; }
              if (!confirm(tf('Rechnung {*} jetzt per Mail mit PDF verschicken?', x.number))) return;
              run(async () => { const r = await api('orga/rechnungen/' + x.id + '/senden', {}); toast(tf('Rechnung {*} verschickt.', x.number)); void r; });
            })),
          el('td', null, x.kind === 'invoice' && !x.cancelledBy ? btn(T('Stornieren'), () => {
            if (!confirm(tf('Rechnung {*} stornieren? Es entsteht eine Stornorechnung, die Rechnung bleibt erhalten. Danach kannst du eine neue Rechnung ausstellen.', x.number))) return;
            run(async () => { const r = await api('orga/rechnungen/' + x.id + '/stornieren', {}); toast(tf('Stornorechnung {*} erstellt.', r.number)); });
          }, 'btn-ghost btn-sm danger-link') : null)))))));
  }

  return { id: 'rechnung', ic: '🧾', title: T('Rechnungen'), sub: T('PDF-Rechnungen für Teilnehmende, Vereine und Firmen'), keys: T('Rechnung Invoice Beleg Quittung Steuer Umsatzsteuer MwSt VAT PDF Storno'),
    render() {
      if (!st && !err) { load(); return el('div', { class: 'card vw-sec' }, el('p', { class: 'muted', text: T('Lädt …') })); }
      if (err && !st) return el('div', { class: 'card vw-sec' }, el('p', { class: 'err', text: err }), el('div', { class: 'actions' }, el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { err = ''; load(); } }, T('Noch einmal versuchen'))));
      return el('div', null, el('div', { class: 'card vw-sec' }, issuerCard()),
        st.ready ? el('div', null, cfgCard(), newCard(), listCard()) : el('div', { class: 'card vw-sec' }, help(T('Trage zuerst den Aussteller ein (Name und Anschrift), dann lassen sich Rechnungen erstellen.'))));
    },
  };
}
