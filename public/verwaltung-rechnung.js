// Rechnungen (Verwaltung einer Con › Anmeldung › Rechnungen; Modul „Rechnungen“, standardmäßig aus):
// Aussteller (Verein/Firma, gilt für die ganze Instanz), Einstellungen dieser Con (Ausführung de/en-GB/en-US, Steuer, Fristen, Texte) mit Beispielrechnung,
// neue Rechnung zu einer zugesagten Anmeldung (einzeln oder mehrere nach einer Prüfliste, siehe verwaltung-freigabe.js), Liste mit Ansehen/Drucken/Herunterladen und Stornieren. Server: src/module/rechnung/.
import { ico } from './symbole.js';
import { T, tf } from './verwaltung-i18n.js';
import { landOf } from './laender.js';
import { hasZeroRate, rateText } from './steuer.js';
import { marginBox, marginDraft, marginLand, marginOut, showProblems, splitBox, splitDraft, splitOut } from './verwaltung-steuer.js';
import { margeCard } from './verwaltung-marge.js';
import { flag } from './pflichtfelder.js';
import { limitsLink, noticeCard, noticeLine } from './finanz-hinweis.js';
import { askTaxChange, yearDiff } from './steuer-wechsel.js';
import { bulkBody, loadBulk, newBulk } from './verwaltung-freigabe.js';
export function rechnungSection(k) {
  const { el, api, toast, help, field, foldCard } = k;
  const code = () => (st && st.land) || '', L = () => landOf(code()), en = () => window.CV?.lang === 'en';
  let st = null, err = '', busy = false, pick = '', making = false, rec = { name: '', company: '', address: '', vatId: '', reference: '' }, variant = '';
  // Ungespeicherte Eingaben überstehen das Neuzeichnen der Seite: Aussteller, Einstellungen, Zusatzangaben und Positionen der neuen Rechnung
  let issuerDraft = null, cfgDraft = null, extra = {}, items = [], zeroItem = false; // zeroItem: eine eigene Position hatte 0 %, das Feld für den Grund wird gebraucht
  let seen = null, recBase = ''; // seen: zuletzt gezeigte Vorschau { sig, check }; recBase: Rechnungsadresse der Anmeldung, aus der das Formular gefüllt ist
  const fresh = () => { extra = {}; items = []; seen = null; };
  // Stand, mit dem die Eingaben verglichen werden: leere Felder und Zahlen als Text zählen nicht als Änderung
  const flat = d => JSON.stringify(d, (_, v) => v === '' || v === null ? undefined : typeof v === 'number' ? String(v) : v);
  let issuerBase = '', cfgBase = '';
  const marks = { issuer: null, cfg: null }; // Fehler am Feld, auch nach dem Neuzeichnen
  let sendNow = false, bulk = null; // Kästchen „gleich mailen“ und „Mehrere erstellen“
  const moreTxt = new Set();
  const moreOpen = new Set(); // Rechnungen mit aufgeklapptem „Mehr“
  const money = (c, v, currency = window.CV.currency) => new Intl.NumberFormat(v === 'en-US' ? 'en-US' : v === 'en-GB' ? 'en-GB' : currency === 'CHF' ? 'de-CH' : (window.CV?.locale || 'de-DE'), { style: 'currency', currency }).format(c / 100);
  const when = ms => new Date(ms).toLocaleDateString(window.CV?.locale || 'de-DE', { day: 'numeric', month: 'numeric', year: 'numeric' });
  const VARIANTS = [['de', T('Deutsch (Rechnung, A4)')], ['en-GB', T('Englisch: Großbritannien (Invoice, A4, VAT)')], ['en-US', T('Englisch: USA (Invoice, Letter)')]];
  async function load() {
    try {
      st = await api('orga/rechnungen'); err = ''; if (!variant) variant = st.cfg.variant; if (st.canEdit && st.cfg.taxMode === 'margin') st.margin = await api('orga/rechnungen/marge');
      // Unveränderte Eingaben folgen dem neuen Stand, angefangene bleiben stehen
      if (!issuerForm.dirty()) issuerDraft = null;
      if (!cfgForm.dirty()) cfgDraft = null;
    } catch (e) { err = e.message; }
    busy = false;
    k.render();
    k.syncForms();
  }
  const input = (value, onin, o = {}) => el(o.multi ? 'textarea' : 'input', { type: o.multi ? null : 'text', maxlength: o.max, placeholder: o.ph, rows: o.multi ? (o.rows || 3) : null, value: value ?? '', oninput: e => onin(e.target.value) });
  const select = (opts, value, onchange) => el('select', { onchange: e => onchange(e.target.value) }, ...opts.map(([v, l]) => el('option', { value: v, selected: v === value ? true : null }, l)));

  /* ----- PDF: ansehen/drucken (neues Fenster, vor dem Warten geöffnet, damit Handys es nicht blockieren) und herunterladen ----- */
  async function pdf(x, download, preview, route = 'vorschau') {
    const w = download ? null : window.open('', '_blank');
    try {
      const headers = { authorization: 'Bearer ' + k.token() }; // i18n-ok: HTTP-Autorisierung
      const res = preview
        ? await fetch(k.apiBase + 'orga/rechnungen/' + route, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(preview) })
        : await fetch(k.apiBase + 'orga/rechnungen/' + x.id + '/pdf', { headers });
      if (!res.ok) { let d = {}; try { d = await res.json(); } catch { /* leer */ } throw Object.assign(new Error(d.error ? T(d.error) : T('Die Rechnung konnte nicht geladen werden.')), { data: d }); }
      if (preview && route === 'vorschau') seen = { sig: JSON.stringify(preview), check: res.headers.get('x-cv-check') };
      const blob = await res.blob(), url = URL.createObjectURL(blob);
      if (download || !w) { const a = el('a', { href: url, download: preview ? 'preview.pdf' : (x.variant === 'de' ? 'Rechnung-' : 'Invoice-') /* i18n-ok: Dateiname */ + x.number + '.pdf' }); document.body.append(a); a.click(); a.remove(); }
      else w.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      return true;
    } catch (e) { if (w) w.close(); toast(e.message, 6000); letters(e); return false; }
  }
  const prefill = c => { recBase = JSON.stringify(c.billing || null); rec = c.billing ? { name: c.billing.name, company: c.billing.company, address: c.billing.address, vatId: c.billing.vatId, reference: c.billing.reference } : { name: c.name, company: '', address: '', vatId: '', reference: '' }; };
  async function run(fn) {
    if (busy) return;
    busy = true;
    try {
      await fn();
      await load();
    } catch (e) {
      // Bei Eingabefehlern Positionen und Datumsfelder zur Korrektur behalten.
      toast(e.message, e.data?.changed ? 9000 : 6000); letters(e);
      if (e.data?.changed) { // neuer Betrag, neue Zahlung oder neue Anschrift: den jetzigen Stand zeigen, die Vorschau gilt nicht mehr
        seen = null; await load(); const c = st?.candidates.find(x => x.id === pick);
        if (c && JSON.stringify(c.billing || null) !== recBase) { prefill(c); k.render(); }
      }
    } finally { busy = false; }
  }
  /** Schriftzeichen, die das PDF nicht kennt: genau dieses Feld markieren. */
  function letters(e) {
    if (!e.data?.letters) return; const text = T('Bitte lateinische Buchstaben verwenden.');
    if (e.data.of === 'issuer') return fail('issuer', [['iss.' + e.data.letters, text]]);
    const at = document.querySelector('[data-rec="' + e.data.letters + '"]'); if (at) { flag(at, text); at.focus(); } // i18n-ok: Selektor
  }

  /* ----- Bausteine der Formulare ----- */
  /** Abschnitt einer Karte: Kopfzeile mit Symbol, darunter die Felder. */
  const sec = (icon, title, ...kids) => el('section', { class: 'rf-sec' }, el('h4', null, ico(icon), el('span', { text: title })), ...kids);
  /** Felder nebeneinander: zwei, ab drei Feldern drei je Zeile. */
  const cols = (...kids) => el('div', { class: 'rf-cols' + (kids.filter(Boolean).length > 2 ? ' rf-c3' : '') }, ...kids);
  const wide = f => { f.classList.add('rf-w2'); return f; };
  const more = (key, ...texts) => el('details', { class: 'mini', open: moreTxt.has(key) ? true : null, ontoggle: e => { moreTxt[e.target.open ? 'add' : 'delete'](key); } }, el('summary', { text: T('Mehr dazu') }), ...texts.map(t => el('p', { class: 'help', text: t })));
  /** Feld mit ausführlicher Erklärung hinter „Mehr“. */
  const long = (key, label, inp, text, opt) => { const f = field(label, inp, null, opt); f.append(more(key, text)); return f; };
  /** Fehler am Feld zeigen und die Karte dafür aufklappen. */
  function mark(node, problems) { node.open = true; showProblems(node, problems); }
  /** Karte: jede Eingabe aktualisiert die Leiste „Nicht gespeichert“ und nimmt die alten Fehlermarken weg. */
  function watch(node, which) {
    const on = () => { marks[which] = null; k.syncForms(); };
    node.addEventListener('input', on); node.addEventListener('change', on);
    if (marks[which]) setTimeout(() => { if (marks[which]) mark(node, marks[which]); });
    return node;
  }
  const fail = (which, problems) => { marks[which] = problems; const node = document.getElementById(which === 'cfg' ? 'inv-cfg' : 'inv-issuer'); if (node) mark(node, problems); };

  /* ----- Aussteller (ganze Instanz, nur Admin) ----- */
  const issuerOf = () => { if (!issuerDraft) { issuerDraft = { ...st.issuer }; issuerBase = flat(issuerDraft); } return issuerDraft; };
  async function storeIssuer() {
    const i = issuerOf(), problems = [];
    if (!String(i.name || '').trim()) problems.push(['iss.name', T('Bitte den Namen des Ausstellers eingeben.')]);
    if (!String(i.address || '').trim()) problems.push(['iss.address', T('Bitte die Anschrift des Ausstellers eintragen.')]);
    if (/[{}]/.test(String(i.numberPrefix || '').replace(/\{(JJJJ|YYYY)\}/g, ''))) problems.push(['iss.numberPrefix', T('In geschweiften Klammern geht nur {JJJJ} für das Jahr, zum Beispiel RE-{JJJJ}-.')]);
    if (problems.length) { fail('issuer', problems); throw new Error(problems[0][1]); }
    const r = await api('orga/rechnungen/aussteller', i); st.issuer = r.issuer; st.ready = r.ready; issuerDraft = null; marks.issuer = null;
  }
  const issuerForm = {
    label: T('Rechnungsaussteller'), dirty: () => !!issuerDraft && flat(issuerDraft) !== issuerBase,
    async save() { await storeIssuer(); await load(); }, discard() { issuerDraft = null; marks.issuer = null; },
  };
  function issuerCard() {
    const i = issuerOf();
    // Kontofelder nach dem Land; ohne gewähltes Land wie bisher alle
    const shows = x => !code() || [x, 'all'].includes(L().pay);
    const inp = (key, o = {}) => { const n = input(i[key], v => { i[key] = v; }, o); n.dataset.split = 'iss.' + key; return n; };
    const row = (label, key, o = {}, hint) => field(label, inp(key, o), hint, o.opt ? T('optional') : undefined);
    const save = el('button', { class: 'btn btn-primary', type: 'button', disabled: busy || !st.canEdit ? true : null, onclick: () => {
      run(async () => { await storeIssuer(); toast(T('Gespeichert.')); });
    } }, T('Aussteller speichern'));
    const taxNoHint = !code() || code() === 'DE' ? T('Das Finanzamt vergibt sie. Bei Vereinen und Unternehmen in Deutschland gehört entweder sie oder die USt-IdNr. auf die Rechnung.') : '';
    const taxNoLabel = code() === 'US' ? T('Tax ID (EIN)') : T('Steuernummer');
    // Ohne diese Nummer entsteht keine Rechnung (needIssuerNo auf dem Server)
    const either = !code() || code() === 'DE' ? T('Trag mindestens eine der beiden Nummern ein. Ohne sie lässt sich keine Rechnung erstellen.') : ['CH', 'GB'].includes(code()) && st.cfg.taxMode !== 'none' ? T('Mit Steuer auf der Rechnung ist diese Nummer Pflicht. Ohne sie lässt sich keine Rechnung erstellen.') : '';
    const lacks = either && !i.vatId?.trim() && !(['CH', 'GB'].includes(code()) ? '' : i.taxNo?.trim());
    const body = [
      help(T('Wer die Rechnung ausstellt: Verein oder Firma. Gilt für alle Cons dieser Instanz und steht im Briefkopf und in der Fußzeile jeder Rechnung.')),
      sec('haus', T('Name und Anschrift'),
        row(T('Name'), 'name', { max: 120, ph: T('z. B. Brettspielverein Beispiel e. V.') }),
        row(T('Anschrift'), 'address', { multi: true, rows: 3, max: 300, ph: T('Straße Nr.\nPLZ Ort\nLand') }),
        cols(row(T('E-Mail'), 'email', { max: 120, opt: true }), row(T('Telefon'), 'phone', { max: 40, opt: true }), row(T('Webseite'), 'website', { max: 120, opt: true }))),
      sec('amt', T('Steuernummern'), either ? el('p', { class: lacks ? 'warn' : 'help', id: 'iss-nr', style: 'margin:8px 0 10px', text: either }) : null, cols(
        taxNoHint ? long('taxno', taxNoLabel, inp('taxNo', { max: 40 }), taxNoHint) : row(taxNoLabel, 'taxNo', { max: 40, opt: true }),
        code() === 'US' && !i.vatId ? null : row({ AT: T('UID-Nummer'), CH: T('MWST-Nummer (UID)'), GB: T('VAT-Nummer') }[code()] || T('USt-IdNr. / VAT-Nr.'), 'vatId', { max: 30, opt: !either }, { AT: T('Bei Rechnungen über 400 € mit Umsatzsteuer Pflicht.'), CH: T('Nur wer sie hat, darf Mehrwertsteuer auf der Rechnung ausweisen.'), GB: T('Nur wer sie hat, darf VAT auf der Rechnung ausweisen.') }[code()]))),
      sec('geld', T('Konto'),
        cols(wide(row(T('IBAN'), 'iban', { max: 40, opt: true }, code() === 'CH' ? null : T('Die Prüfziffer wird beim Speichern kontrolliert.'))), row(T('BIC'), 'bic', { max: 15, opt: true }), wide(row(T('Bank'), 'bank', { max: 80, opt: true })),
          shows('uk') || i.sortCode ? row(code() ? T('Sort Code') : T('Sort Code (Großbritannien)'), 'sortCode', { max: 10, opt: true, ph: '12-34-56' }) : null, shows('us') || i.routing ? row(code() ? T('Routingnummer (ABA)') : T('Routingnummer (USA, ABA)'), 'routing', { max: 12, opt: true }) : null, shows('uk') || shows('us') || i.accountNo ? row(code() ? T('Kontonummer') : T('Kontonummer (Großbritannien, USA)'), 'accountNo', { max: 24, opt: true }) : null),
        code() === 'CH' ? more('iban', T('Mit Schweizer IBAN und vollständiger Anschrift bekommt jede Rechnung in Franken automatisch einen Zahlteil mit QR-Code.')) : null),
      sec('text', T('Fußzeile und Nummern'),
        row(T('Zeile in der Fußzeile'), 'footer', { max: 160, opt: true }, T('z. B. Vorstand, Registergericht, Vereinsregisternummer, Geschäftsführer. Bei Vereinen und Firmen oft Pflicht.')),
        long('prefix', T('Vorsilbe der Rechnungsnummer'), inp('numberPrefix', { max: 20 }), T('Mit {JJJJ} für das Jahr; danach folgt eine laufende vierstellige Nummer, z. B. RE-2027-0001. Die Nummern sind fortlaufend und ändern sich nie.'))),
      el('div', { class: 'actions' }, save), st.canEdit ? null : help(T('Nur ein Admin ändert diese Angaben.')),
      st.fingerprint ? sec('schild', T('Digitale Signatur'),
        more('sig', T('Ist der Signaturschlüssel verfügbar, signiert die App die Rechnung digital. Ändert jemand unterwegs etwas daran (etwa die Kontoverbindung), zeigt das PDF-Programm die Signatur als ungültig. Das Zertifikat ist selbst ausgestellt, das Programm nennt den Aussteller deshalb „unbekannt“. Veröffentliche den Fingerabdruck unten z. B. auf eurer Webseite, dann können Empfänger ihn beim Prüfen vergleichen.')),
        el('p', { class: 'mono', text: st.fingerprint, translate: 'no' })) : null];
    return watch(foldCard('inv-issuer', el('h3', { text: T('Rechnungsaussteller') }), st.ready ? st.issuer.name : T('noch nicht eingetragen'), { id: 'inv-issuer', cls: 'rf', open: !st.ready }, ...body), 'issuer');
  }

  /* ----- Einstellungen dieser Con ----- */
  const cfgOfDraft = () => { if (!cfgDraft) { cfgDraft = { ...st.cfg, approve: st.cfg.approve !== false && st.autoState !== 'legacy', checked: false, parts: splitDraft(st.cfg.split), mg: marginDraft(st.cfg, code(), st.prices?.types) }; cfgBase = flat(cfgDraft); setupBase = setupOf(cfgDraft); } return cfgDraft; };
  // Bestätigung der Beispielrechnung: gilt für genau die Angaben, mit denen sie angesehen wurde
  const setupOf = c => { const { auto: _, approve: __, autoOk: ___, checked: ____, ...rest } = c; return flat(rest); };
  let setupBase = '', sampleOf = null;
  const mustCheck = () => { const c = cfgOfDraft(); return c.auto !== 'off' && !c.approve && !(st.autoState === 'send' && setupOf(c) === setupBase); };
  /** Eingaben → Anfrage an den Server, dazu die Fehler am Feld. */
  function cfgBody() {
    const c = cfgOfDraft(), taxed = c.taxMode === 'rate' && !st.salesTax, margin = c.taxMode === 'margin' && !st.salesTax;
    const m = margin ? marginOut(c.mg, st.cfg, (st.prices?.day.length || 0) > 0) : null, s = taxed ? splitOut(c.parts) : m, due = Number(c.dueDays ?? 14), problems = [];
    if (taxed && !(/^\s*\d{1,2}([.,]\d{1,4})?\s*$/.test(String(c.taxRate ?? '')) && Number(String(c.taxRate).replace(',', '.')) <= 30)) problems.push(['cfg.taxRate', T('Bitte einen Steuersatz zwischen 0 und 30 % eintragen.')]);
    problems.push(...(s?.problems || []));
    if (!Number.isInteger(due) || due < 0 || due > 365) problems.push(['cfg.dueDays', T('Die Zahlungsfrist liegt zwischen 0 und 365 Tagen.')]);
    if (mustCheck() && !c.checked) problems.push(['cfg.checked', T('Bitte sieh dir zuerst die Beispielrechnung an und bestätige, dass sie stimmt.')]);
    const { parts: _, split: __, mg: ___, margin: ____, ...rest } = c;
    return { problems, body: { ...rest, ...(taxed ? { split: s.out } : {}), taxRate: String(c.taxRate ?? '').trim(), ...(m ? m.body : {}) } };
  }
  async function storeCfg() {
    const { body, problems } = cfgBody();
    if (problems.length) { fail('cfg', problems); throw new Error(problems[0][1]); }
    const save = more => api('orga/rechnungen/einstellungen', { ...body, ...more }), r = await save().catch(async e => {
      if (!e.data?.taxFor) throw e;
      const taxFor = await askTaxChange(el, v => money(v), e.data.taxFor);
      if (!taxFor) throw new Error(T('Nichts gespeichert. Deine Eingaben stehen noch da.'));
      return save({ taxFor });
    }); st.cfg = r.cfg; k.taxSaved?.(r.cfg); cfgDraft = null; marks.cfg = null; variant = r.cfg.variant; st.margin = null;
  }
  const cfgForm = {
    label: T('Rechnungseinstellungen'), dirty: () => !!cfgDraft && flat(cfgDraft) !== cfgBase,
    async save() { await storeCfg(); await load(); }, discard() { cfgDraft = null; marks.cfg = null; },
  };
  k.addForm(issuerForm); k.addForm(cfgForm);
  let syncAuto = () => {};
  async function sample() {
    const body = cfgBody().body, problems = cfgBody().problems.filter(p => p[0] !== 'cfg.checked'), setup = setupOf(cfgOfDraft());
    if (problems.length) return fail('cfg', problems);
    if (await pdf(null, false, { cfg: body, ...(issuerForm.dirty() ? { issuer: issuerDraft } : {}) }, 'beispiel')) { sampleOf = setup; syncAuto(); }
  }
  const AUTO = {
    off: T('Du erstellst jede Rechnung selbst.'),
    confirm: T('Mit der Zusage entsteht die Rechnung und geht als PDF an die Mailadresse der Anmeldung, noch unbezahlt mit Zahlungsfrist.'),
    paid: T('Sobald „Bezahlt“ gesetzt ist, entsteht die Rechnung und nennt den Betrag als eingegangen, bei Teilzahlung als Anzahlungsrechnung.'),
  };
  const PREPARE = {
    confirm: T('Mit der Zusage kommt die Rechnung auf deine Liste, noch unbezahlt mit Zahlungsfrist. Erst mit deiner Freigabe entsteht sie und geht raus.'),
    paid: T('Sobald „Bezahlt“ gesetzt ist, kommt die Rechnung auf deine Liste, bei Teilzahlung als Anzahlungsrechnung. Erst mit deiner Freigabe entsteht sie und geht raus.'),
  };
  const noMail = () => el('div', { class: 'warn', role: 'note' }, T('Der E-Mail-Versand ist noch nicht eingerichtet.') + ' ', el('a', { href: '/#/einstellungen/mail', text: T('E-Mail-Versand einrichten') }));
  function cfgCard() {
    const c = cfgOfDraft(), taxed = c.taxMode === 'rate' && !st.salesTax, margin = c.taxMode === 'margin' && !st.salesTax;
    const prices = st.prices || { night: [], day: [], types: [] }, mbox = margin ? marginBox(c.mg, { el, field, help, money: v => money(v), prices, types: prices.types || [], code: code() }) : null;
    const box = taxed ? splitBox(c.parts, { el, field, help, money: v => money(v), prices: st.prices || { night: [], day: [] }, offers: st.offers, code: code(), rates: () => ({ main: c.taxRate, night: c.nightRate, day: c.dayRate }) }) : null;
    const taxRate = input(c.taxRate, v => { c.taxRate = v; box?.draw(); }), taxNote = input(c.taxNote, v => { c.taxNote = v; }, { multi: true, rows: 2, max: 400 });
    taxRate.dataset.split = 'cfg.taxRate';
    // Grund für 0 %: nur sichtbar, wenn eine Leistung mit 0 % vorkommt (oder schon etwas eingetragen ist)
    const zeroField = field(T('Grund für 0 %'), input(c.zeroNote, v => { c.zeroNote = v; }, { max: 200, ph: T('z. B. Kurtaxe: durchlaufender Posten') }), T('Steht auf jeder Rechnung mit einer Leistung zu 0 %. Den richtigen Grund nennt dir die Steuerberatung.'));
    const syncZero = () => { zeroField.hidden = !(taxed || margin) || code() === 'US' || !(c.zeroNote || zeroItem || hasZeroRate(cfgBody().body)); };
    const taxSel = select([['none', !code() || code() === 'DE' || code() === 'AT' ? T('Ohne Umsatzsteuer (Kleinunternehmer, gemeinnützig, steuerfrei)') : T('Ohne Steuer')], ['rate', code() === 'CH' ? T('Mit Mehrwertsteuer') : T('Mit Umsatzsteuer / VAT / Sales Tax')], ...(marginLand(code()) || c.taxMode === 'margin' ? [['margin', T('Nur die Marge (Reiseleistungen)')]] : [])], c.taxMode, v => { c.taxMode = v; k.render(); });
    const due = input(c.dueDays, v => { c.dueDays = v; }); due.dataset.split = 'cfg.dueDays'; due.inputMode = 'numeric';
    const autoText = el('p', { class: 'help' }), autoNeed = el('div', { class: 'vw-sec' }), autoHow = el('div', { class: 'vw-sec' });
    const how = (value, title, text) => el('label', { class: 'radio-card' }, el('input', { type: 'radio', name: 'inv-approve', value: String(value), checked: c.approve === value ? true : null, onchange: () => { c.approve = value; c.checked = false; drawAuto(); } }),
      el('span', { class: 'rf-how' }, el('b', { text: title }), el('small', { text })));
    const okBox = el('input', { type: 'checkbox', id: 'inv-checked', checked: c.checked ? true : null, oninput: e => { c.checked = e.target.checked; } }), okHint = el('p', { class: 'help' }), okRow = el('label', { class: 'checks rf-mail' }, okBox, el('span', null, T('Ich habe die Beispielrechnung geprüft: Aussteller, Steuersatz und Pflichtangaben stimmen.')));
    okBox.dataset.split = 'cfg.checked';
    const okPart = el('div', { class: 'vw-sec rf-ok' }, okRow, okHint, el('div', { class: 'actions' }, el('button', { class: 'btn btn-soft', type: 'button', id: 'inv-sample-auto', onclick: () => sample() }, T('Beispielrechnung ansehen'))));
    // Bestätigen geht erst nach dem Ansehen; ändert sich danach etwas, ist die Bestätigung hinfällig
    syncAuto = () => {
      const must = mustCheck(), seen = sampleOf !== null && sampleOf === setupOf(c);
      if (!seen) c.checked = okBox.checked = false; // sonst nicht anfassen: Dies läuft auch mitten im Klick auf das Kästchen selbst
      okRow.hidden = !must; okBox.disabled = !seen;
      okHint.textContent = !must ? T('Du hast die Beispielrechnung bestätigt. Änderst du Rechnungseinstellungen, Aussteller oder Preise, warten neue Rechnungen wieder auf deine Freigabe.')
        : seen ? T('Änderst du später Rechnungseinstellungen, Aussteller oder Preise, warten neue Rechnungen wieder auf deine Freigabe.') : T('Sieh dir zuerst die Beispielrechnung an. Danach kannst du hier bestätigen.');
    };
    const drawAuto = () => {
      autoText.textContent = c.auto === 'off' ? AUTO.off : (c.approve ? PREPARE : AUTO)[c.auto];
      autoHow.replaceChildren(...(c.auto === 'off' ? [] : [el('div', { class: 'rf-hows', role: 'radiogroup', 'aria-label': T('Vor dem Verschicken') },
        how(true, T('Vorbereiten, ich gebe frei (empfohlen)'), T('Du siehst Empfänger, Betrag und Steuer, bevor eine Rechnung entsteht.')),
        how(false, T('Ohne Freigabe erstellen und mailen'), T('Rechnungen gehen sofort raus. Auffällige warten trotzdem auf dich, zum Beispiel bei einem von Hand festgelegten Betrag.'))), ...(c.approve ? [] : [okPart])]));
      autoNeed.replaceChildren(...(c.auto === 'off' ? [] : [help(T('Das geht nur mit Rechnungsadresse (im Anmeldeformular angegeben oder von dir nachgetragen). Verschickt wird nur mit eingerichtetem Mailversand, sonst bleibt die Rechnung zum Nachsenden in der Liste.')), st.mailReady ? null : noMail()].filter(Boolean)));
      syncAuto();
    };
    drawAuto();
    const save = el('button', { class: 'btn btn-primary', type: 'button', disabled: busy || !st.canEdit ? true : null, onclick: () => {
      const p = cfgBody().problems; if (p.length) return fail('cfg', p);
      run(async () => { await storeCfg(); toast(T('Gespeichert.')); });
    } }, T('Einstellungen speichern'));
    const vatSec = st.salesTax ? [help(tf('Sales Tax ({*}) steht unter „Verpflegung & Preise“ und kommt schon bei der Anmeldung dazu. Die Rechnung übernimmt sie.', rateText(st.salesTax, en()))), field(T('USA · Steuergebiet'), input(c.jurisdiction, v => { c.jurisdiction = v; }, { max: 90 }))] :
      c.taxMode === 'rate' ? [
        cols(field(T('Steuersatz in %'), taxRate),
          prices.night.length || c.nightRate ? field(T('Übernachtungsgäste in %'), input(c.nightRate, v => { c.nightRate = v; box?.draw(); }, { ph: T('allgemeiner Satz') })) : null,
          prices.day.length || c.dayRate ? field(T('Tagesgäste in %'), input(c.dayRate, v => { c.dayRate = v; box?.draw(); }, { ph: T('allgemeiner Satz') })) : null),
        more('rate', T('Die Preise der Con gelten als Bruttopreise; die Rechnung weist die enthaltene Steuer aus.'), T('Leer übernimmt den allgemeinen Satz. Weicht der Betrag einer Anmeldung von den Preisen ab, etwa weil du ihn selbst festgelegt hast, verteilt ihn die Rechnung im selben Verhältnis auf die Steuersätze.'),
          ...(marginLand(code()) && prices.night.length ? [T('Kaufst du Unterkunft oder Essen ein und verkaufst sie im eigenen Namen weiter? Dann gilt womöglich „Nur die Marge“, siehe Auswahl oben. Bitte vorher steuerlich klären.')] : [])), box.node,
        !code() || code() === 'US' ? field(T('USA · Steuergebiet'), input(c.jurisdiction, v => { c.jurisdiction = v; }, { max: 90 })) : null,
        code() && code() !== 'GB' ? null : el('details', { open: c.variant === 'en-GB' && window.CV.currency !== 'GBP' ? true : null },
          el('summary', null, T('UK · VAT in GBP')),
          cols(field(T('GBP je Währungseinheit') + ' (' + window.CV.currency + ')', input(c.gbpRate, v => { c.gbpRate = v; })),
            field(T('Kursdatum'), el('input', { type: 'date', value: c.rateDate || '', oninput: e => { c.rateDate = e.target.value; } })),
            field(T('Kursquelle'), input(c.rateSource, v => { c.rateSource = v; }, { max: 100 }))),
          help(T('Den Kurs vor der Ausstellung für den jeweiligen Steuerzeitpunkt prüfen.')))]
        : margin ? [mbox.node] : [field(T('Steuerbefreiung'), select([['other', T('Sonstiger Grund')], ['small', T(L().tax.small)], ['charity', T('Gemeinnütziger Träger')]], c.basis || 'other', v => { c.basis = v; })),
          field(T('Hinweis zur Steuer auf der Rechnung'), taxNote, L().tax.smallNote ? T('Bei Kleinunternehmern wird der Hinweis automatisch gesetzt. Bei Gemeinnützigkeit die konkrete Rechtsgrundlage eintragen.') : code() === 'CH' ? T('Wer nicht im Register der Steuerpflichtigen steht, darf auf der Rechnung nicht auf die Mehrwertsteuer hinweisen. Bitte leer lassen.') : T('Nur ausfüllen, wenn ein Hinweis nötig ist.'))];
    const note = el('div', { class: 'note', id: 'inv-note' }, T('Hinweis: Das ist keine Steuerberatung. Bitte prüfe die Angaben (Steuerart, Hinweistexte, Pflichtangaben) selbst oder mit deiner Steuerberatung.'), ' ', limitsLink(el),
      more('erechnung', !code() || code() === 'DE' ? T('Rechnungen zwischen Unternehmen im Inland müssen in Deutschland je nach Umsatz ab 2027 bzw. 2028 als E-Rechnung (strukturierte Daten, nicht nur PDF) gestellt werden; Rechnungen an Privatpersonen, Kleinbeträge bis 250 € und Kleinunternehmer sind nach unserem Stand ausgenommen. Dieses Modul erzeugt PDF-Rechnungen, keine E-Rechnungen.') : T('Dieses Modul erzeugt PDF-Rechnungen, keine elektronischen Rechnungen in strukturierter Form.')));
    const node = watch(foldCard('inv-cfg', el('h3', { text: T('Einstellungen für diese Con') }), [(VARIANTS.find(v => v[0] === st.cfg.variant) || ['', ''])[1], st.cfg.taxMode === 'rate' ? (code() === 'US' ? 'Sales Tax ' /* i18n-ok: Eigenname */ + rateText(st.cfg.taxRate, en()) : T('Mit Umsatzsteuer')) : st.cfg.taxMode === 'margin' ? T('Nur die Marge wird versteuert') : code() && !['DE', 'AT'].includes(code()) ? T('Ohne Steuer') : T('Ohne Umsatzsteuer')].join(' · '), { id: 'inv-cfg', cls: 'rf', open: false },
      sec('palette', T('Aussehen und Sprache'),
        long('variant', T('Ausführung'), select(VARIANTS, c.variant, v => { c.variant = v; }), T('Die Ausführung bestimmt Sprache, Datums- und Zahlenschreibweise, das Papierformat (USA: Letter) und die Begriffe (VAT/Tax). Die Ausführung kannst du je Rechnung ändern. Die Währung gilt für die gesamte Instanz.'))),
      sec('amt', T('Steuer'),
        st.salesTax ? null : field(code() ? T(L().tax.name) : T('Umsatzsteuer'), taxSel, code() && c.taxMode === 'rate' ? tf('Übliche Sätze: {*}. Welcher gilt, bitte steuerlich klären.', T(L().tax.rates)) : undefined),
        ...vatSec, zeroField,
        st.taxKept ? el('div', { class: 'note', id: 'inv-kept' }, el('p', { style: 'margin:0 0 8px', text: st.taxKept === 1 ? T('Zahlungen einer Anmeldung behalten in der Auswertung ihre frühere Steuer: Das hast du beim Ändern so gewählt, ihre Rechnung wurde storniert, oder Preise oder Buchung haben sich geändert.') : tf('Zahlungen von {*} Anmeldungen behalten in der Auswertung ihre frühere Steuer: Das hast du beim Ändern so gewählt, ihre Rechnung wurde storniert, oder Preise oder Buchung haben sich geändert.', st.taxKept) }),
          el('button', { class: 'btn btn-soft btn-sm', type: 'button', id: 'inv-recalc', disabled: st.canEdit ? null : true, onclick: () => {
            if (cfgForm.dirty()) return toast(T('Bitte speichere zuerst deine Änderungen an den Einstellungen.'));
            run(async () => { const { years } = await api('orga/rechnungen/einstellungen', { recalc: true, ask: true });
              if (!confirm([T('Alle Zahlungen ohne Rechnung rechnen dann mit der heutigen Steuer, auch in vergangenen Jahren.'), yearDiff(years, money), T('Hast du sie schon gemeldet, klär das vorher mit deiner Steuerberatung.')].filter(Boolean).join('\n\n'))) return;
              await api('orga/rechnungen/einstellungen', { recalc: true }); toast(T('Neu gerechnet.')); });
          } }, T('Auch mit der heutigen Steuer rechnen'))) : null),
      sec('text', T('Zahlungsfrist und Texte'),
        cols(field(T('Zahlungsfrist in Tagen'), due)),
        field(T('Text vor den Positionen'), input(c.intro, v => { c.intro = v; }, { multi: true, rows: 2, max: 600, ph: st.defaults.intro[c.variant] }), null, T('leer = Standardtext')),
        field(T('Text am Ende'), input(c.outro, v => { c.outro = v; }, { multi: true, rows: 2, max: 600 }), null, T('optional'))),
      sec('blitz', T('Automatik'),
        field(T('Rechnungen automatisch anlegen'), select([['off', T('Nicht automatisch: Ich erstelle sie von Hand')], ['confirm', T('Bei Zusage des Platzes')], ['paid', T('Bei Zahlungseingang')]], c.auto, v => { c.auto = v; drawAuto(); })),
        autoText, autoHow, autoNeed),
      el('div', { class: 'actions' }, save, st.canEdit ? el('button', { class: 'btn btn-soft', type: 'button', id: 'inv-sample', onclick: sample }, T('Beispielrechnung ansehen')) : null),
      note), 'cfg');
    const sync = () => { syncZero(); syncAuto(); };
    sync(); node.addEventListener('input', sync); node.addEventListener('change', sync); node.addEventListener('click', () => queueMicrotask(sync));
    return node;
  }

  /* ----- Warum keine Anmeldung zur Auswahl? ----- */
  function whyNone() {
    const w = st.why || {}, line = (text, href, link) => el('p', { style: 'margin:0' }, text + (href ? ' ' : ''), href ? el('a', { href, text: link }) : null), lines = [];
    if (w.payOff) lines.push(line(T('„Preise & Zahlung“ ist für diese Con ausgeschaltet. Ohne Beträge gibt es keine Rechnung.'), '#module', T('Zu den Modulen')));
    else {
      if (w.zero) lines.push(line(tf(w.zero === 1 ? '1 Anmeldung hat den Betrag {*}. Meist war beim Anmelden noch kein Preis eingetragen.' : '{*} Anmeldungen haben den Betrag {*}. Meist war beim Anmelden noch kein Preis eingetragen.', ...(w.zero === 1 ? [money(0, 'de')] : [w.zero, money(0, 'de')])), '#anmeldungen', T('Zu den Anmeldungen')));
      if (w.invoiced) lines.push(line(tf(w.invoiced === 1 ? '1 zugesagte Anmeldung hat schon eine Rechnung.' : '{*} zugesagte Anmeldungen haben schon eine Rechnung.', w.invoiced)));
      if (w.open) lines.push(line(tf(w.open === 1 ? '1 Anmeldung hat noch keine Zusage.' : '{*} Anmeldungen haben noch keine Zusage.', w.open), '#anmeldungen', T('Zu den Anmeldungen')));
    }
    if (!lines.length) lines.push(line(T('Es gibt noch keine zugesagte Anmeldung mit Betrag.'), '#anmeldungen', T('Zu den Anmeldungen')));
    return el('div', { class: 'warn rf-why', role: 'status' }, line(T('Zurzeit gibt es keine Anmeldung, für die eine Rechnung fehlt.')), ...lines);
  }
  /** Kästchen „Gleich per Mail mit PDF schicken“. */
  const mailCheck = (checked, onchange) => [el('label', { class: 'checks rf-mail' }, el('input', { type: 'checkbox', id: 'inv-mail', checked: checked && st.mailReady ? true : null, disabled: st.mailReady ? null : true, onchange: e => onchange(e.target.checked) }), el('span', null, T('Gleich per Mail mit PDF schicken'))), st.mailReady ? null : noMail()];
  const AFTER = () => help(T('Teilnehmende finden die Rechnung sofort unter „Meine Anmeldung“. Eine Mail bekommen sie nur, wenn du sie verschickst oder das Kästchen gesetzt ist. Der Abruf endet, sobald die Con archiviert ist, eine Woche nach ihrem Ende.'));

  /* ----- Mehrere Rechnungen: nacheinander über dieselben Wege wie einzeln ----- */
  async function runBulk(list, mail) {
    if (busy) return;
    busy = true;
    const job = bulk.job = { done: 0, total: list.length, stop: false, node: null }, results = [];
    k.render();
    for (const c of list) {
      if (job.stop) break;
      const item = { ref: c.ref, name: c.name || c.email };
      try {
        const r = await api('orga/rechnungen/erstellen', { registrationId: c.id, variant: st.cfg.variant, recipient: c.billing, advance: c.waiting === 'advance', check: c.check });
        Object.assign(item, { ok: true, number: r.number, warnings: r.warnings || [] });
        if (mail) { try { await api('orga/rechnungen/' + r.id + '/senden', {}); item.sent = true; } catch (e) { item.mailError = e.message; } }
      } catch (e) { item.reason = e.message; }
      results.push(item); job.done++;
      if (job.node) job.node.textContent = tf('{*} von {*}', job.done, job.total);
    }
    bulk.job = null; bulk.results = { list: results, left: job.total - job.done };
    await load();
  }
  function bulkCard() {
    const close = () => { bulk = null; k.render(); };
    const head = el('div', { class: 'card-h' }, el('h3', { text: bulk.only ? T('Rechnungen prüfen und freigeben') : T('Mehrere Rechnungen erstellen') }), bulk.job ? null : el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: close }, bulk.results ? T('Schließen') : T('Abbrechen')));
    const card = (...kids) => el('div', { class: 'card vw-sec', id: 'inv-bulk' }, head, ...kids);
    if (bulk.job) {
      const job = bulk.job;
      job.node = el('b', { text: tf('{*} von {*}', job.done, job.total) });
      return card(el('p', { role: 'status', class: 'rf-progress' }, T('Rechnungen werden erstellt:') + ' ', job.node),
        el('div', { class: 'actions' }, el('button', { class: 'btn btn-soft', type: 'button', id: 'inv-bulk-stop', disabled: job.stop ? true : null, onclick: e => { job.stop = true; e.target.disabled = true; } }, T('Nach dieser Rechnung abbrechen'))));
    }
    if (bulk.results) {
      const { list, left } = bulk.results, ok = list.filter(x => x.ok).length;
      return card(el('p', { role: 'status', text: tf('{*} erstellt, {*} nicht erstellt.', ok, list.length - ok) }),
        left ? el('div', { class: 'warn', text: tf('Abgebrochen. {*} nicht bearbeitet.', left) }) : null,
        el('ul', { class: 'rf-results' }, list.map(x => el('li', { class: x.ok && !x.mailError ? '' : 'bad' },
          el('b', { text: x.ref + ' · ' + x.name, translate: 'no' }),
          el('span', { text: !x.ok ? tf('Nicht erstellt: {*}', x.reason) : x.mailError ? tf('Rechnung {*} erstellt, Mail nicht verschickt: {*}', x.number, x.mailError) : x.sent ? tf('Rechnung {*} erstellt und verschickt.', x.number) : tf('Rechnung {*} erstellt.', x.number) }),
          x.ok && x.warnings.length ? el('span', { class: 'help', text: x.warnings.map(T).join(' ') }) : null))));
    }
    return card(...bulkBody({ el, help, money, st, bulk, busy, whyNone, mailCheck, after: AFTER, create: runBulk, again: () => openBulk(bulk.only),
      view: c => pdf(null, false, { registrationId: c.id, variant: st.cfg.variant, recipient: c.billing, advance: c.waiting === 'advance' }) }));
  }
  function openBulk(only) {
    const mine = bulk = newBulk(only, only && st.mailReady); making = false;
    return loadBulk(mine, st, api, () => { if (bulk === mine) k.render(); });
  }
  /** Was die Automatik offen hat: wartende Rechnungen, veraltete Bestätigung, alte Einstellung ohne Prüfung. */
  function waitCard() {
    const n = st.candidates.filter(c => c.waiting).length, s = st.autoState, old = s === 'stale' || s === 'legacy';
    if (making || bulk || !(n || old)) return null;
    const toCfg = () => { const node = document.getElementById('inv-cfg'); node.open = true; (node.querySelector('.rf-hows') || node).scrollIntoView({ block: 'center', behavior: 'smooth' }); };
    return el('div', { class: 'card vw-sec rf-wait', id: 'inv-wait', role: 'status' },
      n ? el('h3', { text: n === 1 ? T('Eine Rechnung wartet auf deine Freigabe') : tf('{*} Rechnungen warten auf deine Freigabe', n) }) : null,
      s === 'stale' ? el('div', { class: 'warn', text: T('Rechnungseinstellungen, Aussteller oder Preise haben sich geändert, seit du die Beispielrechnung bestätigt hast. Bis du sie neu bestätigst, geht keine Rechnung ohne Freigabe raus.') })
        : s === 'legacy' ? el('div', { class: 'warn', text: T('Bei dieser Con gehen Rechnungen raus, ohne dass sie jemand prüft. Wir empfehlen die Freigabe. Möchtest du dabei bleiben, bestätige in den Einstellungen einmal die Beispielrechnung.') })
          : help(n === 1 ? T('Erst mit deiner Freigabe entsteht sie und geht raus.') : T('Erst mit deiner Freigabe entstehen sie und gehen raus.')),
      el('div', { class: 'actions' }, n ? el('button', { class: 'btn btn-primary', type: 'button', id: 'inv-review', onclick: () => openBulk(true) }, T('Prüfen und freigeben')) : null,
        old ? el('button', { class: 'btn btn-soft', type: 'button', onclick: toCfg }, T('Zu den Einstellungen')) : null));
  }

  /* ----- Neue Rechnung ----- */
  function newCard() {
    const cands = st.candidates;
    const vw = el('div', { class: 'warn', role: 'status', hidden: true });
    const showWarn = () => { const w = (st.warnings && st.warnings[variant]) || []; vw.hidden = !w.length; vw.textContent = w.map(T).join(' '); };
    queueMicrotask(showWarn);
    const head = el('div', { class: 'card-h' }, el('h3', { text: T('Neue Rechnung') }), el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => { making = false; pick = ''; fresh(); k.render(); } }, T('Abbrechen')));
    if (!cands.length) return el('div', { class: 'card vw-sec' }, head, whyNone());
    if (!cands.some(c => c.id === pick)) { pick = ''; }
    const sel = el('select', { onchange: e => { pick = e.target.value; fresh(); const c = cands.find(x => x.id === pick); if (c) prefill(c); k.render(); } },
      el('option', { value: '' }, T('– Anmeldung wählen –')), ...cands.map(c => el('option', { value: c.id, selected: c.id === pick ? true : null }, c.ref + ' · ' + (c.name || c.email) + ' · ' + money(c.amount, 'de') + (c.billing ? ' · ' + T('mit Rechnungsadresse') + (c.billing.name && c.billing.name !== c.name ? ' (' + c.billing.name + ')' : '') : ''))));
    const rows = el('div', { class: 'vw-sec' });
    const chosen = cands.find(c => c.id === pick);
    const prior = st.invoices.find(i => i.registrationId === pick && i.phase === 'advance' && i.kind === 'invoice' && !i.cancelledBy);
    const dateField = (label, key) => field(label, el('input', { type: 'date', value: extra[key] || '', oninput: e => { extra[key] = e.target.value; } }));
    const add = () => { const item = { desc: '', qty: 1, unit: '', rate: st.cfg.taxMode === 'margin' ? '' : st.cfg.taxRate }; items.push(item); show(item); };
    const show = item => {
      const row = el('fieldset', null,
        field(T('Beschreibung'), input(item.desc, v => { item.desc = v; }, { max: 150 })),
        field(T('Menge'), input(item.qty, v => { item.qty = v; })),
        field(T('Einzelpreis brutto') + ' (' + window.CV.currency + ')', input(item.unit, v => { item.unit = v; })),
        st.cfg.taxMode !== 'none' ? field(st.cfg.taxMode === 'margin' ? T('Steuersatz in % (leer = Reiseleistung)') : T('Steuersatz in %'), input(item.rate, v => { item.rate = v; })) : null,
        el('button', { type: 'button', class: 'btn btn-soft', onclick: () => { items.splice(items.indexOf(item), 1); row.remove(); } }, T('Position entfernen')));
      rows.append(row);
    };
    items.forEach(show);
    const payload = () => ({
      registrationId: pick, variant, recipient: rec, ...extra,
      items: items.map(i => ({ ...i, unit: /^\d+([.,]\d{1,2})?$/.test(i.unit.trim()) ? Math.round(Number(i.unit.replace(',', '.')) * 100) : null })),
    });
    const who = (key, o) => { const n = input(rec[key], v => { rec[key] = v; }, o); n.dataset.rec = key; return n; };
    const form = !pick ? null : el('div', { class: 'vw-sec' },
      prior ? help(T('Schlussrechnung') + ' · ' + prior.number + ' · −' + money(prior.total, variant)) :
        chosen.partial > 0 && chosen.partial < chosen.amount ? field(T('Rechnungsart'), select([['regular', T('Rechnung')], ['advance', T('Anzahlungsrechnung') + ' · ' + money(chosen.partial, variant)]], extra.advance ? 'advance' : 'regular', v => { extra.advance = v === 'advance'; })) : null,
      field(T('Name des Empfängers'), who('name', { max: 120 })),
      window.CV_LAND === 'DE' ? help(T('Geht die Rechnung an ein Unternehmen oder einen Verein? Dann trag den Namen bei „Firma / Verein“ ein. Nur so erkennt die App, ob eine E-Rechnung nötig sein kann.')) : null,
      field(T('Firma / Verein'), who('company', { max: 120 }), null, T('optional')),
      field(T('Anschrift des Empfängers'), who('address', { multi: true, rows: 3, max: 300, ph: T('Straße Nr.\nPLZ Ort\nLand') })),
      field(T('USt-IdNr. des Empfängers'), who('vatId', { max: 30 }), null, T('optional')),
      field(T('Referenz des Empfängers (z. B. Bestellnummer)'), who('reference', { max: 60 }), null, T('optional')),
      field(T('Ausführung'), select(VARIANTS, variant, v => { variant = v; showWarn(); })), vw,
      el('details', { open: items.length || extra.periodFrom || extra.periodTo || extra.taxPoint ? true : null }, el('summary', null, T('Leistungszeitraum und Positionen anpassen')),
        help(T('Leere Datumsfelder übernehmen die Buchungsdaten. Eigene Positionen ersetzen die automatische Berechnung und müssen den Gesamtpreis ergeben.')),
        dateField(T('Leistung von'), 'periodFrom'), dateField(T('Leistung bis'), 'periodTo'), dateField(T('Steuerzeitpunkt'), 'taxPoint'),
        rows, el('button', { class: 'btn btn-soft', type: 'button', onclick: add }, T('Position hinzufügen'))),
      help(T('Die PDF-Vorschau verwendet die gespeicherten Einstellungen und deine Eingaben. Sie vergibt keine Rechnungsnummer.')),
      ...mailCheck(sendNow, v => { sendNow = v; }),
      el('div', { class: 'actions' },
        el('button', { class: 'btn btn-soft', type: 'button', disabled: busy, onclick: () => pdf(null, false, payload()) }, T('Rechnungsvorschau (PDF)')),
        el('button', { class: 'btn btn-primary', type: 'button', disabled: busy, onclick: () => run(async () => {
        const p = payload(), known = seen?.sig === JSON.stringify(p) ? seen.check : undefined; // nur die Vorschau mit genau diesen Eingaben zählt
        let r = await api('orga/rechnungen/erstellen', { ...p, ask: true, check: known });
        if (r.ask) { // nur für diese Rechnung wichtig oder noch nicht in der Vorschau angesehen: vorher fragen
          zeroItem = zeroItem || items.some(i => /^0+([.,]0+)?$/.test(String(i.rate).trim()));
          const sum = known ? [] : [r.sum.tax ? tf('Rechnung an {*} über {*}, darin {*} Steuer.', r.sum.to, money(r.sum.gross, variant), money(r.sum.tax, variant)) : tf('Rechnung an {*} über {*}.', r.sum.to, money(r.sum.gross, variant))];
          if (!confirm([...sum, ...r.ask.map(T), r.ask.length ? T('Trotzdem erstellen? Danach lässt sich die Rechnung nur noch stornieren.') : T('So erstellen? Danach lässt sich die Rechnung nur noch stornieren.')].join('\n\n'))) throw new Error(T('Es wurde keine Rechnung erstellt.'));
          r = await api('orga/rechnungen/erstellen', { ...p, check: r.check });
        }
        let text = tf('Rechnung {*} erstellt.', r.number), long = (r.warnings || []).length > 0;
        if (sendNow && st.mailReady) {
          try { const s = await api('orga/rechnungen/' + r.id + '/senden', {}); text = tf('Rechnung {*} erstellt und an {*} verschickt.', r.number, s.to); }
          catch (e) { text = tf('Rechnung {*} erstellt, Mail nicht verschickt: {*}', r.number, e.message); long = true; }
        }
        toast(text + ((r.warnings || []).length ? ' ' + r.warnings.map(T).join(' ') : ''), long ? 9000 : undefined); pick = ''; making = false; fresh(); await pdf({ id: r.id, variant, number: r.number }, false);
      }) }, T('Rechnung erstellen'))), AFTER());
    return el('div', { class: 'card vw-sec' }, head,
      help(T('Sieh dir vorher die Vorschau an: Eine erstellte Rechnung lässt sich nicht mehr ändern, nur stornieren und neu ausstellen. Hat die Person im Anmeldeformular eine Rechnungsadresse angegeben, ist sie schon ausgefüllt; sonst trägst du sie hier ein.')),
      field(T('Anmeldung mit zugesagtem Platz'), sel), form);
  }

  /* ----- Liste: am PC eine Zeile je Rechnung, am Handy eine Karte ----- */
  function invoiceRow(x) {
    const btn = (label, fn, cls = 'btn-ghost') => el('button', { class: 'btn btn-sm ' + cls, type: 'button', disabled: busy ? true : null, onclick: fn }, label);
    const tag = (text, cls) => el('span', { class: 'badge' + (cls ? ' ' + cls : ''), text });
    // „Mehr“ klappt nur diese Zeile auf (ohne Neuzeichnen) – sonst gingen Eingaben im offenen Formular „Neue Rechnung“ verloren
    const id = 'inv-more-' + x.id, box = el('div', { class: 'inv-more', id });
    const toggle = el('button', { class: 'btn btn-ghost btn-sm', type: 'button', id: id + '-b', 'aria-controls': id, 'aria-label': tf('Mehr zu Rechnung {*}', x.number),
      onclick: () => { moreOpen.has(x.id) ? moreOpen.delete(x.id) : moreOpen.add(x.id); sync(); } }, T('Mehr'));
    const sync = () => { box.hidden = !moreOpen.has(x.id); toggle.setAttribute('aria-expanded', String(!box.hidden)); };
    const send = () => btn(x.sentMs ? T('Nochmal mailen') : T('Per Mail senden'), () => {
      if (!confirm(tf('Rechnung {*} jetzt per Mail mit PDF verschicken?', x.number))) return;
      run(async () => { await api('orga/rechnungen/' + x.id + '/senden', {}); toast(tf('Rechnung {*} verschickt.', x.number)); });
    });
    const direct = st.mailReady && !x.sentMs && !x.cancelledBy; // noch nicht verschickt: ohne „Mehr“ erreichbar
    const row = el('li', { class: 'inv' + (x.cancelledBy ? ' off' : '') },
      el('div', { class: 'inv-no' }, el('b', { text: x.number, translate: 'no' }), el('small', { text: when(x.issuedMs) })),
      el('div', { class: 'inv-who' }, el('span', { text: x.recipient, translate: 'no' }), el('span', { class: 'inv-tags' },
        x.kind === 'cancellation' ? tag(T('Storno'), 'draft') : x.cancelledBy ? tag(T('storniert'), 'cancelled') : null,
        x.phase === 'advance' ? tag(T('Anzahlungsrechnung')) : x.phase === 'final' ? tag(T('Schlussrechnung')) : null,
        x.variant === 'en-GB' ? tag(T('Großbritannien')) : x.variant === 'en-US' ? tag(T('USA')) : null,
        x.sentMs ? el('span', { class: 'badge active', title: x.sentTo || '', text: T('verschickt') }) : null)),
      el('b', { class: 'inv-sum', text: money(x.total, x.variant, x.currency) }),
      el('div', { class: 'inv-acts' }, btn(T('Ansehen'), () => pdf(x, false), 'btn-soft'), direct ? send() : null,
        toggle),
      x.regCancelled || x.regAmount !== undefined ? el('p', { class: 'inv-diff' }, ico('achtung'), el('span', { text: x.regCancelled ? T('Die Anmeldung ist storniert.') : tf('Die Anmeldung kostet jetzt {*}.', money(x.regAmount, x.variant, x.currency)) })) : null,
      box);
    box.append(...[btn(T('Herunterladen'), () => pdf(x, true)),
        direct || !st.mailReady ? null : send(),
        x.kind === 'invoice' && !x.cancelledBy ? btn(T('Stornieren'), () => {
          if (!confirm(tf('Rechnung {*} stornieren? Es entsteht eine Stornorechnung, die Rechnung bleibt erhalten. Danach kannst du eine neue Rechnung ausstellen.', x.number))) return;
          run(async () => { const r = await api('orga/rechnungen/' + x.id + '/stornieren', {}); toast(tf('Stornorechnung {*} erstellt.', r.number)); });
        }, 'btn-ghost danger-link') : null].filter(Boolean)); sync();
    return row;
  }
  function listCard() {
    const rows = st.invoices, off = rows.filter(x => x.regCancelled || x.regAmount !== undefined).length;
    return el('div', { class: 'card vw-sec' }, el('div', { class: 'card-h' }, el('h3', { text: T('Ausgestellte Rechnungen') }),
      making || bulk ? null : el('div', { class: 'actions' }, el('button', { class: 'btn btn-primary', type: 'button', id: 'inv-new', onclick: () => { making = true; k.render(); } }, ico('plus'), ' ', T('Neue Rechnung')),
        el('button', { class: 'btn btn-soft', type: 'button', id: 'inv-many', onclick: () => openBulk(false) }, T('Mehrere erstellen')))),
      off ? el('div', { class: 'warn', role: 'status', id: 'inv-off' }, el('b', { text: off === 1 ? T('Eine Rechnung passt nicht mehr zur Anmeldung.') : tf('{*} Rechnungen passen nicht mehr zur Anmeldung.', off) }), ' ', T('Storniere sie unter „Mehr“. Kostet die Anmeldung noch etwas, stell danach eine neue aus.')) : null,
      st.draft ? el('div', { class: 'warn', role: 'note', id: 'inv-draft', text: T('Diese Con ist noch ein Entwurf. Rechnungen und Zahlungen zählen trotzdem: Sie verbrauchen Rechnungsnummern und stehen in Gewinn & Verlust. Zum Ausprobieren nimm die Beispielrechnung.') }) : null,
      rows.length && !st.mailReady ? el('div', { id: 'inv-nomail' }, noMail()) : null,
      rows.length ? el('ul', { class: 'invs' }, rows.map(invoiceRow)) : help(T('Noch keine Rechnung ausgestellt.')));
  }

  return { id: 'rechnung', ic: '🧾', title: T('Rechnungen'), sub: T('PDF-Rechnungen für Teilnehmende, Vereine und Firmen'),
    render() {
      if (!st && !err) { load(); return el('div', { class: 'card vw-sec' }, el('p', { class: 'muted', text: T('Lädt …') })); }
      if (err && !st) return el('div', { class: 'card vw-sec' }, el('p', { class: 'err', text: err }), el('div', { class: 'actions' }, el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { err = ''; load(); } }, T('Noch einmal versuchen'))));
      if (st.notice && !st.notice.seen) return el('div', { class: 'vw-sec' }, noticeCard(el, { v: st.notice.v, canEdit: st.canEdit, send: v => api('orga/rechnungen/hinweis', { ok: true, v }), done: () => load() }));
      if (!st.ready) return el('div', { class: 'vw-sec' }, el('div', { class: 'warn', role: 'note', text: !code() || code() === 'DE' ? T('Trage zuerst den Aussteller ein: Name, Anschrift und Steuernummer oder USt-IdNr. Dann lassen sich Rechnungen erstellen.') : T('Trage zuerst den Aussteller ein (Name und Anschrift), dann lassen sich Rechnungen erstellen.') }), noticeLine(el, st.notice?.seen), issuerCard(), cfgCard());
      const warn = (st.warnings && st.warnings[st.cfg.variant]) || [];
      return el('div', { class: 'vw-sec' },
        warn.length && !making && !bulk ? el('div', { class: 'warn', role: 'status' }, warn.map(w => el('p', { style: 'margin:0', text: T(w) }))) : null,
        noticeLine(el, st.notice?.seen),
        making ? newCard() : null, bulk ? bulkCard() : null, waitCard(), listCard(), st.margin ? margeCard({ el, help, foldCard, money: v => money(v), data: st.margin }) : null, cfgCard(), issuerCard());
    },
  };
}
