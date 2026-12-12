// Kennzahlen einer Con (Plan 12a): Anzeige der gesicherten Zahlen – in „Daten nach der Con“ und unter Startseite › Einstellungen › Kennzahlen.
// Nur Zahlen, keine Personen. „<3“ = eine oder zwei (könnte auf einzelne Personen schließen lassen).

const num = v => v === '<3' ? '< 3' : String(v);
const loc = () => window.CV?.locale || 'de-DE';
const dayTxt = d => new Date(d + 'T12:00:00Z').toLocaleDateString(loc(), { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' });
const msTxt = ms => new Date(ms).toLocaleDateString(loc(), { day: 'numeric', month: 'numeric', year: 'numeric' });
const hours = h => (Math.round(h * 10) / 10).toLocaleString(loc());

/** Zusammenfassung der gesicherten Zahlen (beide Teile, soweit vorhanden). */
export function statsView(el, s) {
  const line = (...kids) => el('p', { style: 'margin:4px 0' }, ...kids);
  const fact = (label, v) => el('span', { class: 'kz-fact' }, el('span', { text: label }), ' ', el('b', { text: v }));
  const out = [];
  const R = s.regs, B = s.board;
  if (R) {
    out.push(el('h4', { class: 'kz-h', text: 'Anmeldung' }),
      line(fact('Teilnehmende:', String(R.persons)), fact('Übernachtung:', String(R.overnight)), fact('Tagesgäste:', String(R.dayGuests)),
        fact('Anmeldungen:', String(R.registrations)), R.roomUse !== null ? fact('Zimmer belegt:', R.roomUse + ' %') : null),
      line(el('span', { text: 'Je Tag:' }), ' ', Object.entries(R.perDay).map(([d, n]) => dayTxt(d) + ' ' + num(n)).join(' · ')),
      R.perWeek.length > 1 ? line(el('span', { text: 'Anmeldungen je Woche vor Beginn (neueste zuerst):' }), ' ', R.perWeek.map(num).join(' · ')) : null);
  }
  if (B) {
    const peak = Object.entries(B.heat).sort((a, b) => b[1] - a[1]).slice(0, 3);
    out.push(el('h4', { class: 'kz-h', text: 'Pinnwand' }),
      line(fact('Tische:', String(B.tables)), fact('mit Mitspielenden:', String(B.withPlayers)), fact('voll:', String(B.full)),
        fact('Plätze:', String(B.seats)), fact('verschiedene Spielende:', String(B.people))),
      peak.length ? line(el('span', { text: 'Stoßzeiten:' }), ' ', peak.map(([k, n]) => dayTxt(k.slice(0, 10)) + ' ' + k.slice(11) + ':00 (' + n + ')').join(' · ')) : null,
      Object.keys(B.rooms).length ? line(el('span', { text: 'Räume (Stunden):' }), ' ', Object.entries(B.rooms).map(([r, h]) => r + ' ' + hours(h)).join(' · ')) : null,
      line(fact('Warteliste eingetragen:', num(B.waitlist.joined)), fact('nachgerückt:', num(B.waitlist.promoted)), fact('längste Warteliste:', String(B.waitlist.longest))),
      B.games.length ? el('table', { class: 'kz-games' },
        el('thead', null, el('tr', null, el('th', { text: 'Spiel' }), el('th', { text: 'Partien' }), el('th', { text: 'Spielende' }), el('th', { text: 'Will ich spielen' }))),
        el('tbody', null, ...B.games.slice(0, 10).map(g => el('tr', null, el('td', { text: g.game }), el('td', { text: String(g.tables) }), el('td', { text: num(g.players) }), el('td', { text: num(g.want) }))))) : null);
  }
  out.push(el('p', { class: 'help' }, ...[s.regsMs ? 'Anmeldung gesichert am ' + msTxt(s.regsMs) + '.' : '', s.boardMs ? 'Pinnwand gesichert am ' + msTxt(s.boardMs) + '.' : '']
    .filter(Boolean).map(x => el('span', { text: x + ' ' })), el('span', { text: '„< 3“ steht für eine oder zwei – damit niemand erkennbar wird.' })));
  return el('div', { class: 'kz' }, ...out);
}

/** Startseite › Einstellungen › Kennzahlen: alle gesicherten Kennzahlen (auch gelöschter Cons), einzeln löschen. */
export function statsSection(k) {
  const { el, rootApi, toast, help } = k;
  let list = null, err = '', open = '';
  const load = () => rootApi('/api/admin/kennzahlen').then(r => { list = r.stats; err = ''; }).catch(e => { err = e.message; }).finally(() => k.render());
  function render() {
    if (!list) { if (!err) load(); return err ? el('div', { class: 'warn', role: 'alert', text: err }) : el('p', { class: 'help', text: 'Lädt …' }); }
    return el('div', { class: 'vw-sec' },
      help('Beim Löschen der Anmelde- oder Pinnwand-Daten einer Con (und vor dem Löschen der ganzen Con) sichert die App zuerst Kennzahlen – nur Zahlen, keine Namen. Sie bleiben hier, bis du sie löschst.'),
      !list.length ? el('p', { class: 'help', text: 'Noch keine Kennzahlen gesichert.' }) : null,
      ...list.map(s => el('div', { class: 'card vw-sec' },
        el('h3', { style: 'margin:0' }, s.conName, ' ', el('small', { class: 'help', text: dayTxt(s.firstDay) + ' – ' + dayTxt(s.lastDay) + ' ' + s.lastDay.slice(0, 4) + (s.deleted ? ' · Con gelöscht' : '') })),
        open === s.conId ? statsView(el, s) : null,
        el('div', { class: 'actions' },
          el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: () => { open = open === s.conId ? '' : s.conId; k.render(); } }, open === s.conId ? 'Zuklappen' : 'Ansehen'),
          el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: async () => {
            if (!confirm('Kennzahlen von „' + s.conName + '“ löschen? Das lässt sich nicht rückgängig machen.')) return;
            try { list = (await rootApi('/api/admin/kennzahlen/loeschen', { conId: s.conId })).stats; toast('Kennzahlen gelöscht.'); k.render(); } catch (e) { toast(e.message, 6000); }
          } }, 'Löschen')))));
  }
  return { id: 'kennzahlen', ic: '📊', title: 'Kennzahlen', sub: 'Gesicherte Zahlen vergangener Cons', render };
}
