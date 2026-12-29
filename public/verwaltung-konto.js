// Anmeldungen › „Kontoauszug abgleichen“: Auszug auf diesem Gerät lesen (kontoauszug.js), Vorschläge prüfen, ausgewählte Zahlungen eintragen.
// Der Auszug verlässt das Gerät nicht. Zum Server geht je bestätigter Zahlung: Anmeldung, Betrag, Tag und eine Prüfsumme gegen doppeltes Eintragen.
import { keysOf, matchPayments, readStatement } from './kontoauszug.js';
import { readTable } from './verwaltung-tabelle.js';
import { T, tf, pluralT } from './verwaltung-i18n.js';
import { ico } from './symbole.js';

const openOf = r => r.helper ? 0 : r.paidMs ? r.open : r.amount, paidOf = r => r.paidMs ? r.paidAmount ?? r.amount : 0;

/** k: { el, api, toast, help, euroTxt, fmtDate, fullName, rerender, reload, list(), prefix(), demo(), accounts() } */
export function bankView(k) {
  const { el, api, toast, help, euroTxt, fmtDate, fullName } = k;
  const st = { open: false, file: '', entries: null, keys: null, booked: [], rows: null, skipped: null, left: [], error: '', sel: new Set(), busy: false, at: 0, done: null };
  const reset = () => Object.assign(st, { file: '', entries: null, keys: null, booked: [], rows: null, skipped: null, left: [], error: '', sel: new Set(), busy: false, at: 0 });
  const long = d => new Date(d + 'T12:00:00Z').toLocaleDateString(window.CV?.locale || 'de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });

  async function load(file) {
    reset(); st.done = null; st.file = file.name;
    try {
      const [table, server] = await Promise.all([readTable(file), api('orga/anmeldung/kontoabgleich')]);
      const r = readStatement(table, server.currency);
      if (r.error) throw new Error(T('In dieser Datei fehlen die Spalten für Tag, Betrag oder Verwendungszweck. Bitte im Online-Banking die Umsätze als CSV exportieren.'));
      await k.reload(); // Stand der Anmeldungen von jetzt
      Object.assign(st, { entries: r.entries, keys: await keysOf(r.entries), booked: server.booked, skipped: r.skipped, left: r.left }); match();
      st.sel = new Set(st.rows.filter(x => x.kind === 'exact').map(x => x.key));
    } catch (e) { reset(); st.error = e.message; }
    k.rerender();
  }
  /** Zeilen mit dem aktuellen Stand der Anmeldungen vergleichen – nach dem Laden und nach jedem Eintragen neu. */
  function match() {
    const regs = k.list().registrations.map(x => ({ id: x.id, refNo: x.refNo, status: x.status, helper: x.helper, open: openOf(x), paid: paidOf(x), paidMs: x.paidMs, persons: x.persons }));
    st.rows = matchPayments(st.entries, st.keys, regs, { prefix: k.prefix(), booked: st.booked });
  }
  /** Ausgewählte nacheinander eintragen: Jede steht für sich, ein Fehler bei einer hält die anderen nicht auf. */
  async function book() {
    const list = chosen(), sum = list.reduce((a, x) => a + x.cents, 0);
    if (!list.length || !confirm(list.length === 1 ? tf('Eine Zahlung über {*} eintragen?', euroTxt(sum)) : tf('{*} Zahlungen über zusammen {*} eintragen?', list.length, euroTxt(sum)))) return;
    st.busy = true; st.at = 0; k.rerender();
    const paid = new Map(), ok = [], bad = [];
    for (const x of list) {
      try {
        const r = await api('orga/anmeldung/reg/' + x.reg.id + '/eingang', { key: x.key, cents: x.cents, day: x.day, paidBefore: paid.get(x.reg.id) ?? x.reg.paid });
        paid.set(x.reg.id, r.paidAmount); ok.push(x);
      } catch (e) { bad.push({ ...x, msg: e.message }); }
      st.at++; const bar = document.getElementById('bank-bar'); if (bar) bar.value = st.at;
    }
    st.done = { ok, bad, sum: ok.reduce((a, x) => a + x.cents, 0) };
    st.busy = false; st.sel = new Set(); st.booked.push(...ok.map(x => x.key));
    await k.reload(); match();
    for (const b of bad) { const x = st.rows.find(y => y.key === b.key); if (x && x.kind !== 'done') Object.assign(x, { kind: 'manual', why: 'error', msg: b.msg }); }
    k.rerender();
  }
  const chosen = () => st.rows.filter(x => st.sel.has(x.key));

  const regOf = x => k.list().registrations.find(r => r.id === x.reg.id) || null;
  const who = r => r ? r.ref + ' · ' + r.persons.map(fullName).slice(0, 2).join(', ') + (r.persons.length > 2 ? ' +' + (r.persons.length - 2) : '') : '';
  function reason(x) {
    const o = x.reg ? x.reg.open : 0;
    switch (x.why) {
      case 'less': return tf('Offen sind {*}. Danach fehlen noch {*}.', euroTxt(o), euroTxt(o - x.cents));
      case 'more': return tf('Offen sind nur {*}. Das sind {*} zu viel.', euroTxt(o), euroTxt(x.cents - o));
      case 'partial': return tf('Hier wurde schon etwas gezahlt ({*}), offen sind {*}. Bitte prüfen, ob diese Zahlung nicht schon eingetragen ist.', euroTxt(x.reg.paid), euroTxt(o));
      case 'other': return tf('Nummer und Betrag stimmen, der Name auf dem Auszug ({*}) ist aber ein anderer. Hat jemand für diese Anmeldung mitgezahlt?', x.name);
      case 'twice': return T('Zu dieser Anmeldung gibt es mehrere Zahlungen im Auszug. Bitte ansehen.');
      case 'name': return T('Die Nummer fehlt im Verwendungszweck. Name und Betrag passen.');
      case 'several': return T('Passt zu mehreren Anmeldungen. Bitte dort von Hand eintragen.');
      case 'helper': return T('Als Helfer eingetragen, zahlt also nichts.');
      case 'status': return T('Diese Anmeldung hat keinen zugesagten Platz.');
      case 'amount': return tf('Der Name passt, der Betrag nicht (offen sind {*}).', euroTxt(o));
      case 'booked': return T('Aus einem früheren Abgleich schon eingetragen.');
      case 'paid': return T('Diese Anmeldung ist schon bezahlt.');
      case 'error': return x.msg;
      default: return '';
    }
  }
  function row(x, pick) {
    const r = x.reg ? regOf(x) : null, id = 'bk-' + x.key.slice(0, 12), title = r ? who(r) : x.others.length ? x.others.map(o => who(k.list().registrations.find(y => y.id === o.id))).join(' / ') : x.name || T('Kein Name'), why = [reason(x), pick && x.doubt ? tf('Im Auszug steht dazu „{*}“. Prüfe zuerst, ob das Geld wirklich auf dem Konto ist.', x.doubt) : ''].filter(Boolean).join(' ');
    const text = el('span', { class: 'bank-t' }, el('b', { text: title }), el('small', { text: long(x.day) + (r && x.name ? ' · ' + x.name : '') + (x.purpose ? ' · ' + x.purpose : '') }), why ? el('small', { class: x.why === 'error' ? 'bank-err' : 'bank-why', text: why }) : null);
    return el(pick ? 'label' : 'div', { class: 'bank-row' + (pick ? '' : ' plain'), for: pick ? id : null },
      pick ? el('input', { type: 'checkbox', id, checked: st.sel.has(x.key) ? true : null, disabled: st.busy ? true : null, onchange: e => { e.target.checked ? st.sel.add(x.key) : st.sel.delete(x.key); foot(); } }) : null,
      text, el('b', { class: 'bank-sum', text: euroTxt(x.cents) }));
  }
  const group = (title, note, rows, pick) => rows.length ? el('div', { class: 'card vw-sec' }, el('h3', null, title + ' ', el('span', { class: 'n', text: String(rows.length) })), note ? help(note) : null, el('div', { class: 'bank-list' }, rows.map(x => row(x, pick)))) : null;
  const folded = (title, note, rows) => rows.length ? el('details', { class: 'card' }, el('summary', null, title + ' (' + rows.length + ')'), note ? help(note) : null, el('div', { class: 'bank-list' }, rows.map(x => row(x, false)))) : null;

  function foot() {
    const box = document.getElementById('bank-foot'); if (box) box.replaceWith(footer());
  }
  function footer() {
    const list = chosen(), sum = list.reduce((a, x) => a + x.cents, 0);
    return el('div', { class: 'bank-foot', id: 'bank-foot', role: 'status' },
      !list.length ? el('span', { text: T('Noch nichts ausgewählt') }) : st.busy ? el('progress', { id: 'bank-bar', max: list.length, value: st.at, 'aria-label': T('Zahlungen werden eingetragen') }) : el('span', null, el('b', { text: euroTxt(sum) }), ' ' + tf('in {*}', pluralT(list.length, 'Zahlung', 'Zahlungen'))),
      el('button', { class: 'btn btn-primary', type: 'button', disabled: !list.length || st.busy ? true : null, onclick: book }, st.busy ? T('Wird eingetragen …') : T('Ausgewählte eintragen')));
  }
  const LEFT = { pending: T('Noch nicht gebucht'), undone: T('Storniert oder abgelehnt'), foreign: T('Andere Währung'), unclear: T('Betrag oder Tag nicht eindeutig') };
  function skippedTxt() {
    const s = st.skipped, out = [s.outgoing ? pluralT(s.outgoing, 'Abbuchung', 'Abbuchungen') : '', s.pending ? tf('{*} noch nicht gebucht', s.pending) : '', s.undone ? tf('{*} storniert oder abgelehnt', s.undone) : '', s.foreign ? tf('{*} in anderer Währung', s.foreign) : ''].filter(Boolean);
    return out.length ? tf('Nicht berücksichtigt: {*}.', out.join(', ')) : '';
  }
  /** Demo: ein erfundener Auszug zu den Anmeldungen von heute, damit man den Abgleich ausprobieren kann. */
  function sample() {
    const p = k.prefix(), d = i => { const x = new Date(Date.now() - i * 864e5); return String(x.getDate()).padStart(2, '0') + '.' + String(x.getMonth() + 1).padStart(2, '0') + '.' + x.getFullYear(); }, eur = c => (c / 100).toFixed(2).replace('.', ',');
    const due = k.list().registrations.filter(r => r.status === 'confirmed' && openOf(r) > 0), rows = [['Buchungstag', 'Name Zahlungsbeteiligter', 'Verwendungszweck', 'Betrag', 'Waehrung']]; // i18n-ok: Spalten wie bei einer Bank
    due.slice(0, 5).forEach((r, i) => rows.push([d(i + 1), fullName(r.persons[0]), i === 2 ? 'Con-Beitrag' : (p ? p + '-' : '') + String(r.refNo).padStart(4, '0') + ' ' + fullName(r.persons[0]), eur(i === 1 ? openOf(r) - 1000 : openOf(r)), 'EUR'])); // i18n-ok: Beispieldaten
    rows.push([d(1), 'Jugendherberge Musterstadt', 'Anzahlung Saal', '-350,00', 'EUR'], [d(2), 'Max Unbekannt', 'Danke für neulich', '12,00', 'EUR']); // i18n-ok: Beispieldaten
    const a = el('a', { href: URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.join(';')).join('\r\n')], { type: 'text/csv' })), download: 'Beispiel-Kontoauszug.csv' }); document.body.append(a); a.click(); a.remove();
  }

  function view() {
    const by = kinds => st.rows.filter(x => kinds.includes(x.kind));
    const pickFile = el('label', { class: 'btn ' + (st.rows ? 'btn-ghost' : 'btn-primary') + ' file-btn' + (st.busy ? ' off' : '') }, st.rows ? T('Anderen Auszug wählen') : T('Kontoauszug auswählen (CSV, Excel)'),
      el('input', { type: 'file', id: 'bank-file', accept: '.csv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', class: 'sr-only', disabled: st.busy ? true : null, onchange: e => { const f = e.target.files[0]; e.target.value = ''; if (f) load(f); } }));
    return el('div', { class: 'vw-sec bank' },
      el('div', null, el('button', { class: 'btn btn-ghost btn-sm', type: 'button', id: 'bank-back', disabled: st.busy ? true : null, onclick: () => { st.open = false; reset(); st.done = null; k.rerender(); } }, T('‹ Zur Liste'))),
      el('div', { class: 'card vw-sec' }, el('h2', { text: T('Kontoauszug abgleichen') }),
        help(T('Exportiere im Online-Banking die Umsätze als CSV. Die App sucht darin die Nummern der Anmeldungen, du prüfst die Vorschläge und trägst sie mit einem Klick ein.')),
        el('p', { class: 'bank-safe' }, ico('schloss'), el('span', { text: T('Der Auszug bleibt auf diesem Gerät. Gespeichert werden nur die Zahlungen, die du einträgst.') })),
        k.prefix() ? null : el('div', { class: 'warn', text: T('Diese Con hat kein Kürzel für den Verwendungszweck. Die App kann Zahlungen deshalb nur über Namen und Betrag vorschlagen (Anmeldung einrichten › Zahlung).') }),
        el('div', { class: 'actions', style: 'justify-content:flex-start' }, pickFile, k.demo() ? el('button', { class: 'btn btn-soft', type: 'button', onclick: sample }, T('Beispiel-Auszug herunterladen')) : null),
        st.error ? el('div', { class: 'warn', role: 'alert', text: st.error }) : null),
      st.done ? el('div', { class: 'card vw-sec', role: 'status' }, el('h3', { text: st.done.ok.length === 1 ? T('Eine Zahlung eingetragen') : tf('{*} Zahlungen eingetragen', st.done.ok.length) }),
        help(tf('Zusammen {*}.', euroTxt(st.done.sum)) + (st.done.ok.length && k.accounts() ? ' ' + T('Wer den Zugang zur Pinnwand noch nicht hatte, bekommt ihn jetzt per Mail.') : '')),
        st.done.bad.length ? el('div', { class: 'warn', text: st.done.bad.length === 1 ? T('Eine Zahlung ließ sich nicht eintragen:') : tf('{*} Zahlungen ließen sich nicht eintragen:', st.done.bad.length) },
          el('ul', null, st.done.bad.map(x => el('li', { text: who(regOf(x)) + ' · ' + euroTxt(x.cents) + ' – ' + x.msg })))) : null) : null,
      st.rows ? [
        el('p', { class: 'help', role: 'status' }, el('b', { translate: 'no', text: st.file }), ' – ' + pluralT(st.rows.length, 'Zahlungseingang', 'Zahlungseingänge') + '. ' + skippedTxt()),
        st.skipped.unclear ? el('div', { class: 'warn', text: st.skipped.unclear === 1 ? T('Eine Zeile war nicht eindeutig zu lesen (Betrag oder Tag). Bitte dort selbst nachsehen.') : tf('{*} Zeilen waren nicht eindeutig zu lesen (Betrag oder Tag). Bitte dort selbst nachsehen.', st.skipped.unclear) }) : null,
        st.left.length ? el('details', { class: 'card', id: 'bank-left' }, el('summary', null, T('Nicht berücksichtigte Zeilen ansehen') + ' (' + st.left.length + ')'), help(T('So stehen sie im Auszug. Abbuchungen fehlen hier.')),
          el('div', { class: 'bank-list' }, st.left.map(x => el('div', { class: 'bank-row plain' }, el('span', { class: 'bank-t' }, el('small', { class: 'bank-why', text: LEFT[x.why] }), el('small', { translate: 'no', text: x.text })))))) : null,
        group(T('Passt genau'), T('Nummer und Betrag stimmen. Schon ausgewählt.'), by(['exact']), true),
        group(T('Bitte ansehen'), T('Wahrscheinlich richtig, aber nicht eindeutig. Wähle aus, was stimmt.'), by(['check', 'name']), true),
        by(['exact', 'check', 'name']).length ? footer() : el('p', { class: 'help', text: T('Keine offene Zahlung gefunden, die sich hier eintragen lässt.') }),
        group(T('Von Hand klären'), '', by(['manual']), false),
        folded(T('Schon erledigt'), '', by(['done'])),
        folded(T('Nicht zugeordnet'), T('Eingänge ohne passende Anmeldung. Sie werden nirgends gespeichert.'), by(['none']))] : null);
  }
  return { isOpen: () => st.open, open() { st.open = true; k.rerender(); }, view, busy: () => st.busy };
}
