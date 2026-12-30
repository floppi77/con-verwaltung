// Admin: „Anmeldung bearbeiten“ – Nächte, Zimmerart, Essen, Namen und Personen einer Anmeldung ändern (z. B. nach Absprache).
// Beim Ändern zeigt der Dialog gleich, was sich ändert und was es kostet; gespeichert wird erst auf Knopfdruck. Danach liegt die
// Hinweis-Mail mit „vorher → jetzt“ fertig zum Prüfen bereit (ohne Mailversand: Text zum Kopieren).
import { T, tf } from './verwaltung-i18n.js';
import { ico } from './symbole.js';

/** k: { el, api, toast, field, euroTxt, fmtDate, plus1, fullName, reload, openMail, list } */
export function editBooking(k, r) {
  const { el, api, toast, field, euroTxt, fmtDate, plus1, fullName, list } = k, o = list.booking;
  let lfd = 0, timer = 0, seq = 0, busy = false, last = null;
  const persons = r.persons.map(p => ({ key: ++lfd, id: p.id, firstName: p.firstName, lastName: p.lastName, nickname: p.nickname || '', email: p.email || '', stay: p.stay, days: [...p.days], old: p,
    lodgingTypeId: p.lodgingTypeId || '', meals: !!p.meals, diet: p.diet || 'normal', helper: !!p.helper, open: false }));
  const st = { email: r.email, payWay: r.payWay || '' }, ways = list.payment === false ? [] : list.payChoice || [];
  const body = () => ({ updatedMs: r.updatedMs, email: st.email, ...(st.payWay !== (r.payWay || '') ? { payWay: st.payWay } : {}), persons: persons.map(p => ({ ...(p.id ? { id: p.id } : {}), firstName: p.firstName, lastName: p.lastName, nickname: p.nickname, email: p.email, stay: p.stay, days: p.days,
    ...(p.stay === 'night' ? { lodgingTypeId: p.lodgingTypeId || null } : {}), meals: p.meals, diet: p.diet, helper: !!p.helper })) });

  const result = el('div', { class: 'bk-result', role: 'status' }), list_ = el('div', { class: 'vw-sec' });
  const saveMail = el('button', { class: 'btn btn-primary', type: 'button', disabled: true, onclick: () => save(true) }, T('Speichern und Hinweis schreiben'));
  const saveOnly = el('button', { class: 'btn btn-soft', type: 'button', disabled: true, onclick: () => save(false) }, T('Nur speichern'));
  const enable = on => { saveMail.disabled = saveOnly.disabled = !on || busy; };

  function changed() { enable(false); clearTimeout(timer); timer = setTimeout(preview, 250); }
  async function preview() {
    const n = ++seq;
    try { const x = await api('orga/anmeldung/reg/' + r.id + '/buchung/vorschau', body()); if (n === seq) show(x); }
    catch (e) { if (n === seq) { last = null; enable(false); result.replaceChildren(el('div', { class: 'warn', text: e.message })); } }
  }
  function show(x) {
    last = x; enable(x.changes.length > 0);
    if (!x.changes.length) { result.replaceChildren(el('p', { class: 'help', text: T('Noch nichts geändert.') })); return; }
    result.replaceChildren(...[
      el('ul', { class: 'bk-changes' }, x.changes.map(c => el('li', { text: c }))),
      list.payment === false || (!x.before && !x.after) ? null : el('p', { class: 'bk-money' }, x.before === x.after ? tf('Betrag bleibt {*}', euroTxt(x.after)) : [el('s', { text: euroTxt(x.before) }), ' → ', el('b', { text: euroTxt(x.after) })]),
      x.warnings.length ? el('div', { class: 'warn' }, el('ul', null, x.warnings.map(w => el('li', { text: w })))) : null].filter(Boolean));
  }
  async function save(withMail) {
    clearTimeout(timer); busy = true; enable(false);
    try {
      const x = await api('orga/anmeldung/reg/' + r.id + '/buchung', { ...body(), priceSeen: last?.after });
      busy = false; saved = true; d.close();
      toast([withMail ? T('Gespeichert. Bitte prüf den Hinweis und schick ihn ab.') : T('Gespeichert. Es ging keine Mail raus.'), ...(x.warnings || [])].join(' '), x.warnings.length ? 9000 : 5000);
      await k.reload();
      if (withMail) k.openMail(r.id, x.email, x.mail);
    } catch (e) { busy = false; toast(e.message, 8000); if (e.data?.priceChanged) preview(); else if (last) enable(last.changes.length > 0); }
  }

  /** Nächte bzw. Tage als Häkchen – mit Belegung (nur bestätigte Anmeldungen zählen) */
  function dayPicks(p) {
    const night = p.stay === 'night', all = night ? list.nights : list.days, extra = p.days.filter(x => !all.includes(x));
    return el('div', { class: 'f' }, el('span', { class: 'lbl', text: night ? T('Welche Nächte?') : T('Welche Tage?') }),
      el('div', { class: 'bk-days', role: 'group', 'aria-label': (night ? T('Welche Nächte?') : T('Welche Tage?')) + ' ' + (fullName(p).trim() || T('Neue Person')) },
        [...all, ...extra].sort().map(x => { const i = all.indexOf(x), n = i < 0 ? null : (night ? list.summary.perNight : list.summary.perDay)[i], max = night ? list.nightPlaces : list.maxDayGuests || 0;
          return el('label', { class: 'bk-day' + (max && n >= max ? ' full' : '') }, el('input', { type: 'checkbox', checked: p.days.includes(x), onchange: e => { p.days = e.target.checked ? [...p.days, x].sort() : p.days.filter(z => z !== x); changed(); } }),
            el('span', null, el('b', { text: night ? fmtDate(x) + ' – ' + fmtDate(plus1(x)) : fmtDate(x) }), n === null ? null : el('small', { text: max ? tf('belegt: {*} von {*}', n, max) : tf('{*} dabei', n) }))); })));
  }
  function personBox(p, i) {
    const del = persons.length > 1 ? el('div', null, el('button', { class: 'btn btn-ghost btn-sm danger-link', type: 'button', onclick: () => {
      if (p.id && !confirm(tf('{*} aus dieser Anmeldung nehmen? Zimmer, Essen und Pinnwand-Zugang dieser Person entfallen beim Speichern.', fullName(p)))) return;
      persons.splice(i, 1); draw(); changed(); } }, T('Person entfernen'))) : null;
    const inp = (key, max, type) => el('input', { type: type || 'text', maxlength: max, value: p[key], autocomplete: 'off', oninput: e => { p[key] = e.target.value; changed(); } });
    const stays = [['night', T('Übernachtung')], ['day', o.overnight ? T('Tagesgast') : T('Teilnahme')]].filter(([v]) => v === p.stay || (p.old && v === p.old.stay) || (v === 'night' ? o.overnight : o.dayGuests));
    const rule = p.stay === 'night' ? o.nightMeals : o.dayMeals, types = list.lodgingTypes;
    return el('fieldset', { class: 'bk-person' }, el('legend', { text: fullName(p).trim() || T('Neue Person') }),
      stays.length > 1 ? field(T('Aufenthalt'), el('select', { onchange: e => { p.stay = e.target.value; p.days = p.days.filter(x => (p.stay === 'night' ? list.nights : list.days).includes(x)); draw(); changed(); } }, stays.map(([v, t]) => el('option', { value: v, selected: v === p.stay, text: t })))) : null,
      dayPicks(p),
      el('div', { class: 'cols' },
        p.stay === 'night' && list.roomChoice && types.length ? field(T('Zimmerart'), el('select', { onchange: e => { p.lodgingTypeId = e.target.value; changed(); } },
          p.lodgingTypeId && types.some(t => t.id === p.lodgingTypeId) ? null : el('option', { value: p.lodgingTypeId, selected: true, text: T('– bitte wählen –') }),
          types.map(t => el('option', { value: t.id, selected: t.id === p.lodgingTypeId, text: t.name })))) : null,
        rule !== 'none' || p.meals ? field(T('Essen'), el('select', { onchange: e => { p.meals = e.target.value !== ''; if (p.meals) p.diet = e.target.value; changed(); } },
          rule === 'required' ? null : el('option', { value: '', selected: !p.meals, text: T('ohne Essen') }),
          [['normal', T('mit Essen')], ['veg', T('mit Essen, vegetarisch')], ['vegan', T('mit Essen, vegan')]].filter(([v]) => v === 'normal' || v === p.diet || o[v]).map(([v, t]) => el('option', { value: v, selected: (p.meals || rule === 'required') && v === p.diet, text: t })))) : null),
      el('label', { class: 'switch' }, el('span', null, el('b', { text: list.payment === false ? T('Helfer') : T('Helfer, ohne Kosten') }), list.payment === false ? null : el('small', { text: T('Diese Person zahlt nichts.') })),
        el('input', { type: 'checkbox', role: 'switch', 'aria-label': T('Helfer') + ': ' + (fullName(p).trim() || T('Neue Person')), checked: p.helper, onchange: e => { p.helper = e.target.checked; changed(); } })),
      el('details', { class: 'bk-more', open: p.open || !p.id, ontoggle: e => { p.open = e.target.open; } }, el('summary', { text: del ? T('Name, E-Mail oder Person entfernen') : T('Name und E-Mail') }),
        el('div', { class: 'cols' }, field(T('Vorname'), inp('firstName', 40)), field(T('Nachname'), inp('lastName', 40)), field(T('Nickname'), inp('nickname', 8), null, T('optional'))),
          i ? el('div', { style: 'margin-top:12px' }, field(T('E-Mail-Adresse'), inp('email', 254, 'email'), k.accounts ? T('Dorthin geht der eigene Zugang zur Pinnwand. Ohne Adresse steht er in der Mail der anmeldenden Person.') : null, T('optional'))) : null, del));
  }
  function draw() { list_.replaceChildren(...persons.map(personBox)); }

  let saved = false;
  const start = JSON.stringify(body()), dirty = () => !saved && JSON.stringify(body()) !== start; // auch bei ungültigem Stand (dann gibt es keine Vorschau)
  const close = () => { if (!busy && (!dirty() || confirm(T('Änderungen verwerfen?')))) d.close(); };
  const d = el('dialog', { class: 'vw-pop vw-pop-wide', 'aria-label': T('Anmeldung bearbeiten') },
    el('div', { class: 'card vw-sec' },
      el('div', { class: 'pop-h' }, el('h3', { text: tf('Anmeldung {*} bearbeiten', r.ref) }), el('button', { class: 'btn btn-ghost btn-sm pop-x', type: 'button', 'aria-label': T('Schließen'), onclick: close }, ico('kreuz'))),
      el('p', { class: 'help', text: T('Für Änderungen nach Absprache. Frist und volle Plätze halten dich hier nicht auf, du siehst nur einen Hinweis. Es geht keine Mail von allein raus.') }),
      list_,
      el('div', { class: 'actions' }, el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => {
        if (persons.length >= 6) return toast(T('Höchstens 6 Personen pro Anmeldung.'));
        const f = persons[0]; persons.push({ key: ++lfd, firstName: '', lastName: '', nickname: '', email: '', stay: f.stay, days: [...f.days], lodgingTypeId: f.lodgingTypeId, meals: f.meals, diet: 'normal', helper: false, open: true });
        draw(); changed(); list_.lastElementChild.querySelector('details input').focus(); } }, ico('plus'), ' ', T('Person hinzufügen'))),
      ways.length && !r.helper ? field(T('Zahlungsart'), el('select', { onchange: e => { st.payWay = e.target.value; changed(); } },
        ways.some(w => w.key === st.payWay) ? null : el('option', { value: st.payWay, selected: true, text: st.payWay ? T(r.payWayName) : T('– nicht gewählt –') }),
        ways.map(w => el('option', { value: w.key, selected: w.key === st.payWay, text: (w.own ? w.name : T(w.name)) + (w.discount ? ' (' + tf('{*} Rabatt', w.discount.kind === 'percent' ? String(w.discount.amount / 100).replace('.', window.CV?.lang === 'en' ? '.' : ',') + ' %' : euroTxt(w.discount.amount)) + ')' : '') }))), T('Bestimmt den Rabatt.')) : null, // i18n-ok: Name vom Server
      field(T('E-Mail der Anmeldung'), el('input', { type: 'email', maxlength: 254, value: st.email, autocomplete: 'off', oninput: e => { st.email = e.target.value; changed(); } })),
      el('div', { class: 'bk-foot' }, result, el('div', { class: 'actions' }, saveMail, saveOnly, el('button', { class: 'btn btn-ghost', type: 'button', onclick: close }, T('Abbrechen'))))));
  d.addEventListener('cancel', e => { e.preventDefault(); close(); });
  d.addEventListener('close', () => d.remove());
  document.body.append(d); draw(); show({ changes: [], warnings: [] }); d.showModal();
  return d;
}

/** Ohne Mailversand: fertigen Hinweis zeigen und kopieren. */
export async function copyNotice(k, id, mail, popup) {
  const { el, api, toast } = k;
  let x;
  try { x = await api('orga/anmeldung/reg/' + id + '/mail', { preview: true, ...mail }); } catch (e) { toast(e.message, 6000); return; }
  popup(T('Hinweis zum Kopieren'), el('p', { class: 'help', text: tf('Der E-Mail-Versand ist nicht eingerichtet: Text kopieren und selbst an {*} schicken.', x.to) }),
    el('p', { class: 'help', style: 'margin:0' }, el('b', { text: T('Betreff: ') }), x.subject), el('pre', { class: 'mail-preview', text: x.text }),
    el('div', { class: 'actions' }, el('button', { class: 'btn btn-primary', type: 'button', onclick: async () => {
      if (await window.CV.copy(x.subject + '\n\n' + x.text)) { toast(T('Text kopiert.')); } else { toast(T('Kopieren ging nicht. Bitte markiere den Text.'), 5000); } } }, T('Text kopieren'))));
}
