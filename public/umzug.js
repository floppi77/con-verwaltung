// Fenster „Con auf andere Tage legen“: Was an den bisherigen Con-Tagen hängt, zieht mit, fällt weg oder bleibt.
// Der Server nennt die Einträge (src/umzug.ts), gespeichert wird erst mit der Antwort. Löschen ist nie vorausgewählt.
import { T, tf, pluralT } from './verwaltung-i18n.js';

const dayTxt = d => new Date(d + 'T12:00:00Z').toLocaleDateString(window.CV?.locale || 'de-DE', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' });

/** ask: { days, stamp, groups }; Ergebnis: Antwort für den Server oder null (abgebrochen). */
export const askMove = ({ el, popup, help }, ask) => new Promise(done => {
  const by = Math.abs(ask.days) === 1 ? (ask.days > 0 ? T('1 Tag später') : T('1 Tag früher')) : tf(ask.days > 0 ? '{*} Tage später' : '{*} Tage früher', Math.abs(ask.days));
  const G = {
    tables: { title: T('Spieltische'), n: x => pluralT(x, 'Tisch', 'Tische'), all: T('Alle Tische löschen') },
    programme: { title: T('Programm'), n: x => pluralT(x, 'Programmpunkt', 'Programmpunkte'), all: T('Alle Programmpunkte löschen') },
    food: { title: T('Essen'), n: x => pluralT(x, 'Tag', 'Tage'), all: '' },
    regs: { title: T('Anmeldungen'), n: x => pluralT(x, 'Anmeldung', 'Anmeldungen'), all: '' } };
  const how = {}; let answer = null, save, err;
  for (const g of ask.groups) how[g.key] = g.how.includes('shift') ? 'shift' : g.how.includes('keep') ? 'keep' : '';
  const label = (g, h) => {
    const w = G[g.key];
    if (h === 'shift') return [T('Mitverschieben'), by + (!g.left ? '' : ' · ' + (g.key === 'regs'
      ? tf(g.left === 1 ? '{*} passt trotzdem nicht ganz in den neuen Zeitraum. Du bekommst danach eine Liste.' : '{*} passen trotzdem nicht ganz in den neuen Zeitraum. Du bekommst danach eine Liste.', w.n(g.left))
      : tf(g.left === 1 ? '{*} passt trotzdem nicht in den neuen Zeitraum und wird gelöscht.' : '{*} passen trotzdem nicht in den neuen Zeitraum und werden gelöscht.', w.n(g.left))))];
    if (h === 'outside') return [g.key === 'food' ? T('Essen außerhalb des neuen Zeitraums löschen') : tf('Nur {*} außerhalb des neuen Zeitraums löschen', w.n(g.out)), g.key === 'food' ? T('Plan, Abfragen und Kocheinträge dieser Tage') : g.n > g.out ? tf('{*} bleiben unverändert.', w.n(g.n - g.out)) : ''];
    if (h === 'all') return [w.all, g.key === 'tables' ? tf('{*} mit allen Eintragungen', w.n(g.n)) : w.n(g.n)];
    return [T('So lassen'), g.out && g.key === 'regs' ? T('Du passt die Tage danach von Hand an.') : T('Alles bleibt an den bisherigen Tagen.')];
  };
  // Löschen steht deutlich am Knopf, damit niemand es übersieht
  const deletes = () => ask.groups.some(g => how[g.key] === 'all' || how[g.key] === 'outside' || (how[g.key] === 'shift' && g.left && g.key !== 'regs'));
  const sync = () => { save.className = 'btn ' + (deletes() ? 'btn-danger' : 'btn-primary'); save.textContent = deletes() ? T('Löschen und speichern') : T('Speichern'); err.textContent = ''; };
  const card = g => {
    const w = G[g.key], names = g.names.map(x => g.key === 'food' ? dayTxt(x) : x), more = (g.out || g.n) - names.length;
    return el('fieldset', { class: 'picks', 'data-move': g.key }, el('legend', null, w.title + ' (' + w.n(g.n) + ')'),
      el('p', { class: 'help', style: 'margin:0' }, g.out ? tf(g.out === 1 ? '{*} läge außerhalb des neuen Zeitraums.' : '{*} lägen außerhalb des neuen Zeitraums.', w.n(g.out)) + ' ' : '',
        el('span', { translate: 'no', text: names.join(', ') }), more > 0 ? ' ' + tf('und {*} weitere', more) : ''),
      g.how.map(h => { const [t, sub] = label(g, h); return el('label', { class: 'pick' }, el('input', { type: 'radio', name: 'mv-' + g.key, value: h, checked: how[g.key] === h ? true : null, onchange: () => { how[g.key] = h; sync(); } }),
        el('span', null, el('b', { text: t }), sub ? el('small', { text: sub }) : null)); }));
  };
  err = el('div', { class: 'err', role: 'alert' });
  const has = k => ask.groups.some(g => g.key === k);
  const d = popup({ title: T('Der Zeitraum ändert sich'), foot: w => {
    save = el('button', { class: 'btn btn-primary', type: 'button', onclick: () => {
      const open = ask.groups.find(g => !how[g.key]);
      if (open) { err.textContent = tf('Bitte wähle, was mit „{*}“ geschehen soll.', G[open.key].title); [...w.querySelectorAll('fieldset')].find(f => f.dataset.move === open.key)?.querySelector('input').focus(); return; }
      answer = { stamp: ask.stamp, how }; w.close();
    } }, T('Speichern'));
    return [el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => w.close() }, T('Abbrechen')), save];
  } },
  help(T('An den bisherigen Con-Tagen gibt es schon Einträge. Was soll damit geschehen?')),
  ask.groups.map(card),
  has('tables') ? help(T('Ändert sich bei den Tischen etwas, bekommen alle mit Benachrichtigungen eine Push-Nachricht.')) : null,
  has('regs') ? help(T('Beim Mitverschieben bleiben Zahl der Nächte und Preise gleich. Die Angemeldeten bekommen keine Mail. Sag ihnen selbst Bescheid, zum Beispiel per Rundmail.')) : null,
  help(T('Gelöschtes lässt sich hier nicht zurückholen.')), err);
  d.addEventListener('close', () => done(answer)); sync();
});
