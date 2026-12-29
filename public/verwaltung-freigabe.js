// Rechnungen › „Mehrere erstellen“ und Freigabe: Die Prüfliste zeigt vor dem Erstellen je Rechnung Empfänger, Betrag, Steuer und Auffälliges.
// Die Zahlen rechnet der Server mit demselben Weg wie die Rechnung selbst (orga/rechnungen/pruefen); beim Erstellen vergleicht er sie noch einmal.
import { ico } from './symbole.js';
import { rateText } from './steuer.js';
import { T, tf } from './verwaltung-i18n.js';

const FLAG = { fixed: T('Betrag von Hand festgelegt'), prices: T('Preise seit der Anmeldung geändert'), over: T('Zu viel bezahlt'), zero: T('Enthält 0 % Steuer'), discount: T('Mit Rabatt'),
  advance: T('Anzahlungsrechnung'), final: T('Schlussrechnung'), company: T('Firma oder Verein') };
const PAGE = 40; // so viele Anmeldungen prüft der Server je Anfrage

/** Prüfliste anlegen. only: nur, was nach der Automatik auf die Freigabe wartet. */
export const newBulk = (only, mail) => ({ only, mail, sel: new Set(), seen: new Set(), items: null, done: 0, error: '', job: null, results: null });
export const bulkList = (bulk, st) => bulk.only ? st.candidates.filter(c => c.waiting) : st.candidates;

/** Zahlen vom Server holen, angehakt ist danach alles Unauffällige. draw zeichnet neu, solange die Liste noch offen ist. */
export async function loadBulk(bulk, st, api, draw) {
  const list = bulkList(bulk, st).filter(c => c.billing), items = new Map();
  bulk.items = null; bulk.done = 0; bulk.error = ''; draw();
  try {
    for (let i = 0; i < list.length; i += PAGE) {
      const r = await api('orga/rechnungen/pruefen', { variant: st.cfg.variant, items: list.slice(i, i + PAGE).map(c => ({ registrationId: c.id, advance: c.waiting === 'advance' })) });
      for (const x of r.items) items.set(x.id, x);
      bulk.done = Math.min(list.length, i + PAGE); if (bulk.done < list.length) draw();
    }
    bulk.items = items; bulk.sel = new Set(list.filter(c => { const x = items.get(c.id); return x && !x.error && !x.look; }).map(c => c.id));
  } catch (e) { bulk.error = e.message; }
  draw();
}

/** o: { el, help, money, st, bulk, busy, whyNone, mailCheck, after, view(c), create(list, mail), again() } → Inhalt der Karte */
export function bulkBody({ el, help, money, st, bulk, busy, whyNone, mailCheck, after, view, create, again }) {
  const en = window.CV?.lang === 'en', cands = bulkList(bulk, st), able = cands.filter(c => c.billing);
  if (!cands.length) return [bulk.only ? help(T('Gerade wartet keine Rechnung auf deine Freigabe.')) : whyNone()];
  if (bulk.error) return [el('div', { class: 'warn', role: 'alert', text: bulk.error }), el('div', { class: 'actions' }, el('button', { class: 'btn btn-soft', type: 'button', onclick: again }, T('Noch einmal versuchen')))];
  if (!bulk.items) return [el('p', { role: 'status', class: 'rf-progress' }, able.length > PAGE ? tf('Rechnungen werden geprüft: {*} von {*}', bulk.done, able.length) : T('Rechnungen werden geprüft …'))];
  const item = c => bulk.items.get(c.id), ok = c => !!c.billing && !!item(c) && !item(c).error, chosen = () => cands.filter(c => ok(c) && bulk.sel.has(c.id)), total = l => money(l.reduce((a, c) => a + item(c).gross, 0), st.cfg.variant);
  const general = (st.warnings && st.warnings[st.cfg.variant]) || []; // gilt für alle Rechnungen
  const taxLine = x => !x.groups.length || (x.taxMode === 'none' && !x.margin) ? [T('Ohne Umsatzsteuer')]
    : x.groups.map(g => g.rate === null ? tf(x.margin ? '{*} Reiseleistung, nur die Marge wird versteuert' : '{*} ohne Umsatzsteuer', money(g.gross, st.cfg.variant)) : tf('{*} zu {*}, darin {*} Steuer', money(g.gross, st.cfg.variant), rateText(g.rate, en), money(g.tax, st.cfg.variant)));
  const sum = el('p', { class: 'rf-sum', role: 'status' }), boxes = [];
  const go = el('button', { class: 'btn btn-primary', type: 'button', id: 'inv-bulk-go', onclick: () => {
    const list = chosen(), mail = bulk.mail && st.mailReady, open = list.filter(c => item(c).look && !bulk.seen.has(c.id)).length;
    const ask = (list.length === 1 ? tf('1 Rechnung über {*} erstellen?', total(list)) : tf('{*} Rechnungen über zusammen {*} erstellen?', list.length, total(list))) + ' ' + T('Erstellte Rechnungen lassen sich nicht ändern, nur stornieren.') + (mail ? ' ' + T('Jede geht gleich per Mail raus.') : '')
      + (open ? '\n\n' + (open === 1 ? T('Eine auffällige Rechnung davon hast du noch nicht angesehen.') : tf('{*} auffällige Rechnungen davon hast du noch nicht angesehen.', open)) : '');
    if (confirm(ask)) create(list.map(c => ({ ...c, check: item(c).check })), mail);
  } }, bulk.only ? T('Freigeben und erstellen') : T('Rechnungen erstellen'));
  const draw = () => { const list = chosen(); sum.textContent = tf('{*} ausgewählt, zusammen {*}', list.length, total(list)); go.disabled = busy || !list.length; };
  const all = on => { bulk.sel = new Set(on ? cands.filter(ok).map(c => c.id) : []); boxes.forEach(b => { b.checked = on; }); draw(); };
  const why = c => c.billing ? T(item(c)?.error || 'Die Rechnung lässt sich nicht erstellen.') : T('Ohne Rechnungsadresse. Trage sie unter Teilnehmende › Anmeldungen ein oder erstelle die Rechnung einzeln.');
  const row = c => {
    const x = item(c), id = 'rf-b-' + c.id, seen = el('span', { class: 'badge active', hidden: !bulk.seen.has(c.id), text: T('angesehen') });
    const box = el('input', { type: 'checkbox', id, checked: bulk.sel.has(c.id) ? true : null, onchange: e => { bulk.sel[e.target.checked ? 'add' : 'delete'](c.id); draw(); } });
    boxes.push(box);
    const own = x.warnings;
    return el('li', null, box,
      el('div', { class: 'rf-main' }, el('label', { class: 'rf-who', for: id }, el('b', { text: c.ref + ' · ' + (c.name || c.email), translate: 'no' }), el('small', null, T('Rechnung an') + ' ', el('span', { text: x.recipient, translate: 'no' }))),
        el('ul', { class: 'rf-tax' }, taxLine(x).map(t => el('li', { text: t }))),
        el('div', { class: 'rf-tags' }, ...x.flags.map(f => el('span', { class: 'badge' + (['fixed', 'prices', 'over'].includes(f) ? ' look' : ''), text: FLAG[f] || f })), seen)),
      el('div', { class: 'rf-side' }, el('b', { class: 'rf-amount', text: money(x.gross, st.cfg.variant) }),
        el('button', { class: 'btn btn-soft btn-sm rf-view', type: 'button', 'aria-label': tf('Vorschau für {*} ansehen', c.ref), onclick: async () => { if (await view(c)) { bulk.seen.add(c.id); seen.hidden = false; } } }, T('Ansehen'))),
      own.length ? el('p', { class: 'rf-hint' }, ico('achtung'), el('span', { text: own.map(w => T(w)).join(' ') })) : null);
  };
  const rank = c => { const x = item(c); return !ok(c) ? 3 : x.look ? 0 : x.flags.length ? 1 : 2; }, sorted = r => cands.filter(c => r.includes(rank(c))).sort((a, b) => rank(a) - rank(b));
  const group = (title, list, text) => !list.length ? null : el('section', { class: 'rf-group' }, title ? el('h4', { text: title + ' (' + list.length + ')' }) : null, text ? help(text) : null, el('ul', { class: 'rf-bulk' }, list.map(row)));
  const look = sorted([0]), rest = sorted([1, 2]), none = sorted([3]), reasons = [...new Set(none.map(why))];
  const missing = !none.length ? null : el('details', { class: 'mini', id: 'inv-bulk-none' }, el('summary', { text: tf('Zurzeit nicht möglich ({*})', none.length) }),
    reasons.map(t => [help(t), el('ul', { class: 'rf-none' }, none.filter(c => why(c) === t).map(c => el('li', { text: c.ref + ' · ' + (c.name || c.email), translate: 'no' })))]).flat());
  const node = [help(T('Prüfe Empfänger, Betrag und Steuersatz, bevor du eine Rechnung erstellst. Danach lässt sie sich nur noch stornieren.')),
    general.length ? el('div', { class: 'warn', text: general.map(w => T(w)).join(' ') }) : null,
    el('div', { class: 'actions' }, el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => all(true) }, T('Alle')), el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => all(false) }, T('Keine'))),
    group(T('Bitte genau ansehen'), look, T('Hier ist etwas anders als üblich. Diese Rechnungen sind deshalb nicht angehakt.')),
    group(look.length ? T('Unauffällig') : '', rest), missing, sum,
    help(T('Jede Rechnung geht an die Rechnungsadresse der Anmeldung, in der Ausführung aus den Einstellungen.')),
    ...mailCheck(bulk.mail, v => { bulk.mail = v; }), after(), el('div', { class: 'actions' }, go)];
  draw();
  return node;
}
