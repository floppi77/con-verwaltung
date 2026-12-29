// ERZEUGT aus client/pinnwand/ mit tools/pinnwand-bauen.mjs – nicht von Hand ändern.
(() => {
  'use strict';
// Modul „Essen“: Rückfragen zum Essen auf der Pinnwand (bei der Orga unter „Mitteilungen“).
// Modul der Pinnwand mit fester Schnittstelle: sieht nur ctx (siehe CTX in 90-start.js), meldet sich bei PinnwandModul an.
// Quelle für public/pinnwand-<datei>.js (tools/pinnwand-bauen.mjs); geladen nur, wenn das Modul an ist und der Zugang bestätigt.
PinnwandModul.registrieren('essen', ctx => {
  const { icon, toast, personPicker, claimErr, nameKey, withNick, whenTxt, DAYS, SHORT, backend, render, noTr, T, tf } = ctx;
  // Umgestellt (Weg 1): Text der App geht durch T()/tf(), Namen und Texte der Orga werden nie übersetzt. Was hier entsteht, trägt translate="no".
  const el = (tag, cls, txt) => noTr(ctx.el(tag, cls, txt)), btn = (label, cls, onClick, ic) => noTr(ctx.btn(label, cls, onClick, ic));
  /* ---------- Rückfragen zum Essen ---------- */
  let mealOpen = '', draft = null; // draft: offenes Formular, übersteht Live-Updates
  let refusing = ''; // „Ich esse nicht mit“ ohne Anmeldung auf dem Gerät: Formular nur mit Name und PIN
  // Art der Rückfrage: 'mit' (Wer isst mit?), 'statt' (anderes Essen), 'extra' (zusätzlich), '' (alte Abfrage ohne Art)
  const kindOf = p => p.kind || '';
  const KIND_LINE = {mit: T('Deine Antwort zählt für die Küche.'), statt: T('Statt des normalen Essens. Bei „Nein“ bleibt es beim normalen Essen.'), extra: T('Zusätzlich zum normalen Essen.')};
  const REG_NOTE = {mit: T('Laut Anmeldung isst du mit. Deine Antwort hier geht vor.'), statt: T('Laut Anmeldung isst du mit. Sagst du hier zu, zählst du hier und nicht beim normalen Essen.'),
    extra: T('Dein normales Essen steht in deiner Anmeldung und bleibt. Hier geht es nur um das Zusätzliche.'), '': T('Dein normales Essen steht schon in deiner Anmeldung. Hier geht es nur um diese Rückfrage.')};
  const NO_SAVED = {mit: T('Gespeichert: Die Küche rechnet ohne dich.'), statt: T('Gespeichert: Es bleibt beim normalen Essen.'), extra: T('Gespeichert: Du bist nicht dabei.'), '': T('Gespeichert: Du isst nicht mit.')};
  const noSavedFor = (kind, names) => kind === 'mit' ? tf('Gespeichert: Die Küche rechnet ohne {*}.', names) : kind === 'statt' ? tf('Gespeichert: Für {*} bleibt es beim normalen Essen.', names)
    : kind === 'extra' ? tf('Gespeichert: Nicht dabei: {*}.', names) : tf('Gespeichert: {*} essen nicht mit.', names);
  const YES = {mit: T('Ich esse mit'), statt: T('Ich esse mit'), extra: T('Ich bin dabei'), '': T('Ich esse mit')};
  const UNDO = {mit: T('Ich esse doch nicht mit'), statt: T('Doch beim normalen Essen bleiben'), extra: T('Ich bin doch nicht dabei'), '': T('Ich esse doch nicht mit')};
  const MEAL = {ganztag: T('Ganzer Tag'), fruehstueck: T('Frühstück'), mittag: T('Mittagessen'), abend: T('Abendessen')};
  const DIET = {normal: T('normal'), veg: T('vegetarisch'), vegan: T('vegan')};
  const mealCount = c => tf(c.total === 1 ? '{*} Person' : '{*} Personen', c.total) + (c.veg || c.vegan ? ' (' + [c.veg ? tf('{*} veg.', c.veg) : '', c.vegan ? tf('{*} vegan', c.vegan) : ''].filter(Boolean).join(', ') + ')' : '');
  function mealCard(p){
    const now = Date.now(), notYet = p.openFromMs > now, open = mealOpen === p.id;
    const c = el('article', 'card lunch' + (open ? ' open' : '')); c.dataset.meal = p.id;
    const live = p.slots.filter(s => now < s.deadlineMs);
    // Schmale Zeile: was und bis wann links, Knopf rechts. Vorbei ist vorbei: abgelaufene Mahlzeiten stehen nicht mehr da.
    const ic = el('span', 'lunch-ic'); ic.append(icon('meal'));
    const txt = el('div', 'lunch-t'); c.append(ic, txt);
    txt.append(noTr(el('h3', 'game', p.title))); // Titel und Hinweis schreibt die Orga
    if (p.note) txt.append(noTr(el('p', 'lunch-q', p.note)));
    const kind = kindOf(p), no_ = kind === 'mit' ? T('Ich esse nicht mit') : T('Nein, danke');
    if (KIND_LINE[kind]) txt.append(el('p', 'help lunch-kind', KIND_LINE[kind]));
    if (!open) {
      const list = el('ul', 'meal-list');
      live.forEach(s => { const r = el('li'); r.append(el('b', null, SHORT[s.day] + ' · ' + MEAL[s.meal]), ' ', el('small', null, tf('bis {*}', whenTxt(s.deadlineMs)) + (s.counts && s.counts.total ? ' · ' + mealCount(s.counts) : ''))); list.append(r); });
      txt.append(list);
      const act = el('div', 'lunch-act'), no = btn('', 'btn-ghost', () => decline(p, no)); no.append(el('span', 'long', no_), el('span', 'short', T('Nein')));
      no.setAttribute('aria-label', tf(kind === 'mit' ? 'Ich esse nicht mit, „{*}“ ausblenden' : 'Nein, danke, „{*}“ ausblenden', p.title));
      if (notYet) { const n = el('div', 'lunch-bis'); n.append(icon('lock'), tf('Eintragen ab {*}', whenTxt(p.openFromMs))); act.append(n, no); }
      else act.append(btn(T('Eintragen'), 'btn-primary', () => { refusing = ''; mealOpen = p.id; render(); }, 'plus'), no);
      c.append(act); return c;
    }
    if (refusing === p.id && backend.myPeople().length !== 1) return refuseForm(p, c);
    // Angefangenes Formular behalten, wenn die Pinnwand neu gezeichnet wird – solange sich an der Abfrage nichts ändert
    const cooks = ctx.INFOS.cooking || {};
    const key = JSON.stringify([p.id, kind, p.slots.map(s => [s.id, s.day, s.meal, now >= s.deadlineMs]), p.diets, backend.myPeople().map(x => x.id), cooks.selfCater, cooks.modes, cooks.notes]);
    if (draft && draft.key === key) { c.append(draft.f); return c; }
    // Formular: als wer, welche Mahlzeiten, Ernährungsform, Hinweis
    const f = el('div', 'gm-add'), err = el('div', 'err');
    const mine = backend.myPeople(); let who = mine[0] ? mine[0].id : null, getName = null;
    if (mine.length > 1) { const sel = el('select'); sel.setAttribute('aria-label', T('Für wen?')); mine.forEach(x => sel.append(new Option(withNick(x.name, x.nickname), x.id))); sel.addEventListener('change', () => { who = sel.value; fill(); }); f.append(sel); }
    else if (!mine.length) getName = personPicker(f);
    const regNote = el('p', 'help', REG_NOTE[kind]); regNote.hidden = true; f.append(regNote);
    const boxes = p.slots.map(s => { const l = el('label', 'gm-check'), i = el('input'); i.type = 'checkbox'; i.value = s.id; i.disabled = now >= s.deadlineMs; l.append(i, el('span', null, DAYS[s.day] + ' · ' + MEAL[s.meal] + (i.disabled ? ' ' + T('(Schluss vorbei)') : ''))); f.append(l); return i; });
    if (kind === 'mit' && boxes.length > 1) f.append(el('small', 'help', T('Ohne Haken rechnet die Küche dort ohne dich.')));
    // Selbstversorger: je Mahlzeit „Ich koche mit – was?“ bzw. „Ich bestelle mit – was?“
    const ck = ctx.INFOS.cooking && ctx.INFOS.cooking.selfCater ? ctx.INFOS.cooking : null;
    const modeOfSlot = s => !ck || !['fruehstueck', 'mittag', 'abend'].includes(s.meal) ? null : (((ck.modes || {})[s.date || s.day] || {})[s.meal] || 'kochen');
    const extras = p.slots.map((s, i) => {
      const mode = modeOfSlot(s); if (mode !== 'kochen' && mode !== 'bestellen') return null;
      const wrap = el('div', 'gm-add'), txt = el('input'); txt.type = 'text'; txt.maxLength = 120; txt.disabled = boxes[i].disabled;
      let on = null;
      if (mode === 'kochen') {
        const l = el('label', 'gm-check'); on = el('input'); on.type = 'checkbox'; on.disabled = boxes[i].disabled; l.append(on, el('span', null, T('🧑‍🍳 Ich koche mit') + (boxes.length > 1 ? ' (' + DAYS[s.day] + ' · ' + MEAL[s.meal] + ')' : '')));
        txt.placeholder = T('Was kochst du? (optional, z. B. Chili, vegan)'); txt.setAttribute('aria-label', T('Was kochst du?'));
        const sync = () => { txt.hidden = !on.checked; }; on.addEventListener('change', sync); wrap.append(l, txt); wrap._sync = sync; sync();
      } else {
        txt.placeholder = T('📦 Ich bestelle mit: Was? (z. B. Pizza Salami; leer = nichts)'); txt.setAttribute('aria-label', T('Was möchtest du bestellen?')); wrap.append(txt);
        const n = ((ck.notes || {})[s.date || s.day] || {})[s.meal]; if (n) wrap.append(el('small', 'help', n));
      }
      f.append(wrap);
      return { s, mode, on, txt, wrap };
    }).filter(Boolean);
    // Nur eine Mahlzeit (z. B. Mittag am letzten Tag): kein extra Häkchen – „Ich esse mit“ heißt genau diese
    const single = boxes.length === 1;
    if (single) boxes[0].closest('label').hidden = true;
    let hadEntry = false;
    let diet = null;
    if (p.diets.length) {
      const g = el('div', 'seg'); g.setAttribute('role', 'radiogroup'); g.style.gridTemplateColumns = 'repeat(' + (p.diets.length + 1) + ',1fr)'; // i18n-ok
      diet = ['normal', ...p.diets].map(d => { const l = el('label'), i = el('input'); i.type = 'radio'; i.name = 'diet-' + p.id; i.value = d; if (d === 'normal') i.checked = true; l.append(i, el('span', null, DIET[d])); g.append(l); return i; }); // i18n-ok: Datenwert
      f.append(el('span', 'lbl', T('Ernährung')), g);
    }
    const note = el('input'); note.type = 'text'; note.maxLength = 120; note.placeholder = T('Hinweis (optional), z. B. Nussallergie'); note.setAttribute('aria-label', T('Hinweis'));
    f.append(note, el('small', 'help', T('Schwere Allergie? Bitte unbedingt zusätzlich direkt mit der Orga absprechen.')), err);
    // Vorbei ist vorbei: abgelaufene Mahlzeiten stehen nur noch da, wenn man dort eingetragen ist
    const hidePast = () => boxes.forEach((b, i) => { if (!single && b.disabled) { b.closest('label').hidden = !b.checked; const x = extras.find(e => e.s === p.slots[i]); if (x) x.wrap.hidden = !b.checked; } });
    async function fill(){
      // Wer neu „Ich esse mit“ wählt: alle noch offenen Mahlzeiten vorab angehakt (abwählen geht)
      boxes.forEach(b => { b.checked = !b.disabled; }); note.value = ''; if (diet) diet.forEach(d => { d.checked = d.value === 'normal'; }); // i18n-ok: Datenwert
      hadEntry = false; nope.hidden = true; regNote.hidden = true; hidePast();
      if (!who) return;
      try {
        const m = await backend.myMeals(who), e = m.entries.find(x => x.poll_id === p.id); regNote.hidden = !(m.registration && m.registration.meals);
        // Laut Anmeldung an dem Tag nicht da: nicht vorab anhaken (sonst zählt die Küche jemanden mit, der gar nicht kommt)
        if (m.present && !e) { boxes.forEach((b, i) => { if (!m.present.includes(p.slots[i].date || p.slots[i].day)) b.checked = false; }); hidePast(); }
        if (e) { hadEntry = true; boxes.forEach(b => { b.checked = m.slots.includes(b.value); }); nope.hidden = !single || !boxes[0].checked || boxes[0].disabled; }
        // Wer zuletzt „Nein“ gesagt hat, hat keine Ernährungsform gespeichert: dann gilt wieder die aus der Anmeldung
        if (e && m.slots.some(id => p.slots.some(s => s.id === id))) { note.value = e.note; if (diet) diet.forEach(d => { d.checked = d.value === e.diet; }); }
        else if (diet && m.registration && diet.some(d => d.value === m.registration.diet)) diet.forEach(d => { d.checked = d.value === m.registration.diet; }); // wie in der Anmeldung
        extras.forEach(x => { const c2 = (m.cook || []).find(c => c.day === (x.s.date || x.s.day) && c.meal === x.s.meal && c.kind === x.mode); if (x.on) { x.on.checked = !!c2; x.wrap._sync(); } x.txt.value = c2 ? c2.text : ''; });
        hidePast();
      } catch (_) {}
    }
    const save = btn(T('Speichern'), 'btn-primary', async () => {
      err.textContent = ''; save.disabled = true;
      try {
        if (!who) { const name = await getName(); who = backend.myPeople().find(x => nameKey(x.name) === nameKey(name)).id; }
        const slots = single ? (boxes[0].disabled ? [] : [boxes[0].value]) : boxes.filter(b => b.checked).map(b => b.value), d = diet ? diet.find(x => x.checked).value : 'normal'; // i18n-ok: Datenwert
        const cook = {}, order = {};
        extras.forEach(x => { if (x.txt.disabled) return; if (x.mode === 'kochen') cook[x.s.id] = x.on.checked ? x.txt.value.trim() : null; else order[x.s.id] = x.txt.value.trim() || null; });
        await backend.answerMeal(p.id, who, {slots, diet: d, note: note.value.trim(), cook, order});
        mealOpen = ''; draft = null; backend.markMealAnswered(p.id, who, slots); saved(p, slots.length > 0); ctx.forceRefresh();
      } catch (e) { claimErr(err, e, save); } finally { save.disabled = false; }
    }, 'check');
    // Bei nur einer Mahlzeit: wieder austragen per eigenem Knopf
    const nope = btn(UNDO[kind], 'btn-ghost btn-sm', async () => {
      err.textContent = ''; nope.disabled = true;
      try {
        const d = diet ? diet.find(x => x.checked).value : 'normal'; // i18n-ok: Datenwert
        await backend.answerMeal(p.id, who, {slots: [], diet: d, note: note.value.trim()});
        mealOpen = ''; draft = null; backend.markMealAnswered(p.id, who, []);
        toast(NO_SAVED[kind], false, 4000); ctx.forceRefresh();
      } catch (e) { claimErr(err, e, nope); } finally { nope.disabled = false; }
    });
    nope.hidden = true;
    if (single && !boxes[0].disabled) save.lastChild.textContent = YES[kind];
    const row = el('div', 'row2'); row.append(btn(T('Abbrechen'), 'btn-ghost', () => { mealOpen = ''; draft = null; render(); }), save); f.append(row, nope);
    c.append(f); draft = {key, f}; fill();
    return c;
  }

  /** Nein bei „Wer isst mit?“ ohne Anmeldung (erst mit Name und PIN zählt es) oder mit mehreren Personen auf dem Gerät: Dann fragt das Formular, für wen es gilt. */
  function refuseForm(p, c){
    const open = backend.mealAnswers(p.id).filter(x => !x.answered), key = JSON.stringify([p.id, 'refuse', open.map(x => x.id)]);
    if (draft && draft.key === key) { c.append(draft.f); return c; }
    const f = el('div', 'gm-add'), err = el('div', 'err');
    f.append(el('p', 'help', open.length ? T('Wer isst nicht mit?') : T('Trag deinen Namen ein. Sonst rechnet die Küche weiter mit dir.')));
    const picks = open.map(x => { const l = el('label', 'gm-check'), i = el('input'); i.type = 'checkbox'; i.value = x.id; l.append(i, noTr(el('span', null, x.name))); f.append(l); return i; });
    const getName = open.length ? null : personPicker(f); f.append(err);
    const close = () => { mealOpen = refusing = ''; draft = null; };
    const save = btn(T('Ich esse nicht mit'), 'btn-primary', async () => {
      err.textContent = ''; save.disabled = true;
      try {
        const name = getName ? await getName() : '', ids = getName ? [backend.myPeople().find(x => nameKey(x.name) === nameKey(name)).id] : picks.filter(i => i.checked).map(i => i.value);
        if (!ids.length) { err.textContent = T('Bitte wähle mindestens eine Person.'); return; }
        for (const id of ids) { await backend.answerMeal(p.id, id, {slots: []}); backend.markMealAnswered(p.id, id, []); }
        close(); toast(getName ? NO_SAVED.mit : noSavedFor('mit', open.filter(x => ids.includes(x.id)).map(x => x.name).join(', ')), false, 5000); ctx.forceRefresh();
      } catch (e) { claimErr(err, e, save); } finally { save.disabled = false; }
    }, 'check');
    const row = el('div', 'row2'); row.append(btn(T('Abbrechen'), 'btn-ghost', () => { close(); render(); }), save); f.append(row);
    c.append(f); draft = {key, f};
    return c;
  }

  /** Nach dem Speichern: Die Karte verschwindet, also sagen, wo die Antwort jetzt steht – und für wen auf diesem Gerät noch eine fehlt. */
  function saved(p, eats){
    const open = backend.mealAnswers(p.id).filter(x => !x.answered).map(x => x.name);
    toast((eats ? T('Eingetragen, danke!') : NO_SAVED[kindOf(p)]) + ' ' + (open.length ? tf('Für {*} fehlt noch eine Antwort: „Infos“ › „Mein Essen“.', open.join(', ')) : T('Ändern kannst du es unter „Infos“ › „Mein Essen“.')), false, open.length ? 8000 : 5000);
  }
  /** Nein-Knopf der Karte: zählt als Antwort für alle auf diesem Gerät, die noch nicht geantwortet haben. Ohne Anmeldung (oder bevor die Abfrage öffnet) merkt es sich nur das Gerät. */
  async function decline(p, b){
    const kind = kindOf(p), notYet = p.openFromMs > Date.now();
    // „Wer isst mit?“ ohne Anmeldung: nur ausblenden hieße, die Küche rechnet weiter mit der Person
    if (kind === 'mit' && !notYet && !backend.myPeople().length) { refusing = mealOpen = p.id; render(); return; }
    // Mehrere Personen auf dem Gerät: Ein Nein nimmt sie aus der Zählung, also erst fragen, für wen es gilt
    if (kind === 'mit' && !notYet && backend.mealAnswers(p.id).filter(x => !x.answered).length > 1) { refusing = mealOpen = p.id; render(); return; }
    const who = notYet ? [] : backend.mealAnswers(p.id).filter(x => !x.answered);
    b.disabled = true;
    try {
      for (const x of who) { await backend.answerMeal(p.id, x.id, {slots: []}); backend.markMealAnswered(p.id, x.id, []); }
      if (!who.length) backend.hideMeal(p.id);
      if (who.length) toast((who.length === 1 ? NO_SAVED[kind] : noSavedFor(kind, who.map(x => x.name).join(', '))) + ' ' + T('Ändern kannst du es unter „Infos“ › „Mein Essen“.'), false, 5000);
      else toast(kind === 'mit' ? T('Ausgeblendet. Deine Antwort zählt noch nicht. Du findest die Rückfrage unter „Infos“ › „Mein Essen“.') : T('Ausgeblendet. Du findest die Rückfrage unter „Infos“ › „Mein Essen“.'), false, 5000);
      ctx.forceRefresh();
    } catch (e) { toast(e.message, true); } finally { b.disabled = false; }
  }
  /** Rückfragen für oben auf der Pinnwand: nur solange sie unbeantwortet sind (oder gerade geändert werden). Danach stehen sie unter „Mein Essen“ in den Infos. */
  function cards(){ const now = Date.now(); return backend.mealPolls().filter(p => mealOpen === p.id || (!backend.mealAnswered(p.id) && !backend.mealHidden(p.id) && p.slots.some(s => now < s.deadlineMs))).map(mealCard); }
  /** Abschnitt „Mein Essen“ ganz unten in den Infos: Essen laut Anmeldung und die beantworteten Rückfragen zum Ändern (oder null). */
  function mine(){
    const done = backend.mealPolls().filter(p => backend.mealAnswered(p.id) || (backend.mealHidden(p.id) && p.slots.some(s => Date.now() < s.deadlineMs))), reg = backend.mealRegistrations();
    if (!done.length && !reg.length) return null;
    const sec = el('section', 'inf-sec'), row = el('div', 'meal-mine');
    sec.append(el('h3', null, T('Mein Essen')), row);
    reg.forEach(r => {
      const n = r.days.length, what = !r.meals ? T('ohne Essen')
        : r.stay === 'night' ? tf(n === 1 ? 'Übernachtung mit Essen ({*} Nacht)' : 'Übernachtung mit Essen ({*} Nächte)', n)
        : tf('Tagesgast mit Essen ({*})', r.days.map(d => SHORT[d] || d.slice(8, 10) + '.' + d.slice(5, 7) + '.').join(', '));
      const diet = r.meals && r.diet === 'veg' ? ' ' + T('· vegetarisch') : r.meals && r.diet === 'vegan' ? ' ' + T('· vegan') : ''; // i18n-ok: Datenwert
      row.append(el('p', null, '🍽️ ' + (reg.length > 1 ? r.name + ' – ' : '') + tf('Laut Anmeldung: {*}', what + diet)));
    });
    done.forEach(p => {
      // Eine Zeile je Rückfrage: Titel (schreibt die Orga), eigene Antwort und bis wann, rechts ein kleiner Knopf
      const now = Date.now(), li = el('div', 'mm-row'), t = el('div', 'mm-t'), who = backend.mealAnswers(p.id), end = Math.max(...p.slots.map(s => s.deadlineMs)), live = now < end, any = who.some(x => x.answered), notYet = now < (p.openFromMs || 0);
      const kind = kindOf(p), refused = kind === 'statt' || kind === 'extra';
      const eats = x => !x.answered ? T('noch keine Antwort') : x.slots.length ? p.slots.filter(s => x.slots.includes(s.id)).map(s => SHORT[s.day] + ' ' + MEAL[s.meal]).join(', ') : refused ? T('Nein, danke') : T('isst nicht mit');
      t.append(noTr(el('b', null, p.title)));
      if (!any) t.append(el('span', 'miss', T('noch keine Antwort')));
      else if (who.length === 1) t.append(el('span', null, who[0].slots.length ? tf(kind === 'extra' ? 'Du bist dabei: {*}' : 'Du isst mit: {*}', eats(who[0])) : refused ? T('Nein, danke') : T('Du isst nicht mit')));
      else who.forEach(x => t.append(el('span', x.answered ? null : 'miss', x.name + ': ' + eats(x))));
      t.append(el('small', null, notYet ? tf('Eintragen ab {*}', whenTxt(p.openFromMs)) : tf(!live ? 'Ändern ging bis {*}' : any ? 'Ändern geht bis {*}' : 'Eintragen geht bis {*}', whenTxt(end))));
      li.append(t);
      if (live && !notYet) {
        const b = btn(any ? T('Ändern') : T('Eintragen'), 'btn-soft btn-sm', () => {
          document.getElementById('infosmodal')?.close(); refusing = ''; mealOpen = p.id; render();
          const c = document.querySelector('.card[data-meal="' + CSS.escape(p.id) + '"]'); if (c) c.scrollIntoView({block: 'center', behavior: window.CV.scrollBehavior()}); });
        b.setAttribute('aria-label', tf(any ? '„{*}“ ändern' : '„{*}“: eintragen', p.title)); li.append(b);
      }
      row.append(li);
    });
    return sec;
  }

  return { cards, mine };
});
})();
