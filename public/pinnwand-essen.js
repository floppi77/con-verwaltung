// ERZEUGT aus client/pinnwand/ mit tools/pinnwand-bauen.mjs – nicht von Hand ändern.
(() => {
  'use strict';
// Modul „Essen“: Essensabfragen auf der Pinnwand.
// Modul der Pinnwand mit fester Schnittstelle: sieht nur ctx (siehe CTX in 90-start.js), meldet sich bei PinnwandModul an.
// Quelle für public/pinnwand-<datei>.js (tools/pinnwand-bauen.mjs); geladen nur, wenn das Modul an ist und der Zugang bestätigt.
PinnwandModul.registrieren('essen', ctx => {
  const { el, btn, icon, toast, personPicker, claimMsg, nameKey, withNick, whenTxt, DAYS, SHORT, backend, render, noTr } = ctx;
  /* ---------- Essensabfragen ---------- */
  let mealOpen = '', mealMine = {}, draft = null; const mealShow = new Set(); // draft: offenes Formular, übersteht Live-Updates
  const MEAL = {ganztag: 'Ganzer Tag', fruehstueck: 'Frühstück', mittag: 'Mittagessen', abend: 'Abendessen'};
  const DIET = {normal: 'normal', veg: 'vegetarisch', vegan: 'vegan'};
  const mealCount = c => c.total + (c.total === 1 ? ' Person' : ' Personen') + (c.veg || c.vegan ? ' (' + [c.veg ? c.veg + ' veg.' : '', c.vegan ? c.vegan + ' vegan' : ''].filter(Boolean).join(', ') + ')' : '');
  function mealCard(p){
    const now = Date.now(), notYet = p.openFromMs > now, open = mealOpen === p.id;
    const c = el('article', 'card lunch'); c.dataset.meal = p.id;
    const top = el('div', 'card-top'); top.append(el('span', 'badge pinned', '🍽️ Essensabfrage'));
    const myCount = (mealMine[p.id] || {slots: []}).slots.length || (backend.mealAnswered(p.id) ? 1 : 0); if (myCount) { const b = el('span', 'badge me'); b.append(icon('check'), 'Du bist eingetragen'); top.append(b); }
    c.append(top, noTr(el('h3', 'game', '🍽️ ' + p.title))); // Titel und Hinweis schreibt die Orga
    if (p.note) c.append(noTr(el('p', 'lunch-q', p.note)));
    const list = el('div', 'meal-list');
    p.slots.forEach(s => {
      const r = el('div', 'meal-row' + (now >= s.deadlineMs ? ' done' : ''));
      r.append(el('b', null, DAYS[s.day] + ' · ' + MEAL[s.meal]), el('span', 'meal-n', s.counts ? mealCount(s.counts) : ''),
        el('small', null, now >= s.deadlineMs ? 'Schluss war ' + whenTxt(s.deadlineMs) : 'eintragen bis ' + whenTxt(s.deadlineMs)));
      list.append(r);
    });
    c.append(list);
    if (notYet) { const n = el('div', 'lunch-bis'); n.append(icon('lock'), 'Eintragen ab ' + whenTxt(p.openFromMs)); c.append(n); return c; }
    if (!open) { c.append(btn(myCount ? 'Meine Auswahl ändern' : 'Ich esse mit – eintragen', myCount ? 'btn-soft' : 'btn-primary', () => { mealOpen = p.id; render(); }, 'plus')); return c; }
    // Angefangenes Formular behalten, wenn die Pinnwand neu gezeichnet wird – solange sich an der Abfrage nichts ändert
    const cooks = ctx.INFOS.cooking || {};
    const key = JSON.stringify([p.id, p.slots.map(s => [s.id, s.day, s.meal, now >= s.deadlineMs]), p.diets, backend.myPeople().map(x => x.id), cooks.selfCater, cooks.modes, cooks.notes]);
    if (draft && draft.key === key) { c.append(draft.f); return c; }
    // Formular: als wer, welche Mahlzeiten, Ernährungsform, Hinweis
    const f = el('div', 'gm-add'), err = el('div', 'err');
    const mine = backend.myPeople(); let who = mine[0] ? mine[0].id : null, getName = null;
    if (mine.length > 1) { const sel = el('select'); sel.setAttribute('aria-label', 'Für wen?'); mine.forEach(x => sel.append(new Option(withNick(x.name, x.nickname), x.id))); sel.addEventListener('change', () => { who = sel.value; fill(); }); f.append(sel); }
    else if (!mine.length) getName = personPicker(f);
    const boxes = p.slots.map(s => { const l = el('label', 'gm-check'), i = el('input'); i.type = 'checkbox'; i.value = s.id; i.disabled = now >= s.deadlineMs; l.append(i, el('span', null, DAYS[s.day] + ' · ' + MEAL[s.meal] + (i.disabled ? ' (Schluss vorbei)' : ''))); f.append(l); return i; });
    // Selbstversorger: je Mahlzeit „Ich koche mit – was?“ bzw. „Ich bestelle mit – was?“
    const ck = ctx.INFOS.cooking && ctx.INFOS.cooking.selfCater ? ctx.INFOS.cooking : null;
    const modeOfSlot = s => !ck || !['fruehstueck', 'mittag', 'abend'].includes(s.meal) ? null : (((ck.modes || {})[s.date || s.day] || {})[s.meal] || 'kochen');
    const extras = p.slots.map((s, i) => {
      const mode = modeOfSlot(s); if (mode !== 'kochen' && mode !== 'bestellen') return null;
      const wrap = el('div', 'gm-add'), txt = el('input'); txt.type = 'text'; txt.maxLength = 120; txt.disabled = boxes[i].disabled;
      let on = null;
      if (mode === 'kochen') {
        const l = el('label', 'gm-check'); on = el('input'); on.type = 'checkbox'; on.disabled = boxes[i].disabled; l.append(on, el('span', null, '🧑‍🍳 Ich koche mit' + (boxes.length > 1 ? ' (' + DAYS[s.day] + ' · ' + MEAL[s.meal] + ')' : '')));
        txt.placeholder = 'Was kochst du? (optional, z. B. Chili, vegan)'; txt.setAttribute('aria-label', 'Was kochst du?');
        const sync = () => { txt.hidden = !on.checked; }; on.addEventListener('change', sync); wrap.append(l, txt); wrap._sync = sync; sync();
      } else {
        txt.placeholder = '📦 Ich bestelle mit – was? (z. B. Pizza Salami; leer = nichts)'; txt.setAttribute('aria-label', 'Was möchtest du bestellen?'); wrap.append(txt);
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
      const g = el('div', 'seg'); g.setAttribute('role', 'radiogroup'); g.style.gridTemplateColumns = 'repeat(' + (p.diets.length + 1) + ',1fr)';
      diet = ['normal', ...p.diets].map(d => { const l = el('label'), i = el('input'); i.type = 'radio'; i.name = 'diet-' + p.id; i.value = d; if (d === 'normal') i.checked = true; l.append(i, el('span', null, DIET[d])); g.append(l); return i; });
      f.append(el('span', 'lbl', 'Ernährung'), g);
    }
    const note = el('input'); note.type = 'text'; note.maxLength = 120; note.placeholder = 'Hinweis (optional), z. B. Nussallergie'; note.setAttribute('aria-label', 'Hinweis');
    f.append(note, err);
    async function fill(){
      // Wer neu „Ich esse mit“ wählt: alle noch offenen Mahlzeiten vorab angehakt (abwählen geht)
      boxes.forEach(b => { b.checked = !b.disabled; }); note.value = ''; if (diet) diet.forEach(d => { d.checked = d.value === 'normal'; });
      hadEntry = false; nope.hidden = true;
      if (!who) return;
      try {
        const m = await backend.myMeals(who), e = m.entries.find(x => x.poll_id === p.id);
        if (e) { hadEntry = true; boxes.forEach(b => { b.checked = m.slots.includes(b.value); }); nope.hidden = !single || !boxes[0].checked || boxes[0].disabled; }
        if (e) { note.value = e.note; if (diet) diet.forEach(d => { d.checked = d.value === e.diet; }); }
        else if (diet && m.registration && diet.some(d => d.value === m.registration.diet)) diet.forEach(d => { d.checked = d.value === m.registration.diet; }); // wie in der Anmeldung
        extras.forEach(x => { const c2 = (m.cook || []).find(c => c.day === (x.s.date || x.s.day) && c.meal === x.s.meal && c.kind === x.mode); if (x.on) { x.on.checked = !!c2; x.wrap._sync(); } x.txt.value = c2 ? c2.text : ''; });
        mealMine[p.id] = {slots: m.slots.filter(id => p.slots.some(s => s.id === id))};
      } catch (_) {}
    }
    const save = btn('Speichern', 'btn-primary', async () => {
      err.textContent = ''; save.disabled = true;
      try {
        if (!who) { const name = await getName(); who = backend.myPeople().find(x => nameKey(x.name) === nameKey(name)).id; }
        const slots = single ? (boxes[0].disabled ? [] : [boxes[0].value]) : boxes.filter(b => b.checked).map(b => b.value), d = diet ? diet.find(x => x.checked).value : 'normal';
        const cook = {}, order = {};
        extras.forEach(x => { if (x.txt.disabled) return; if (x.mode === 'kochen') cook[x.s.id] = x.on.checked ? x.txt.value.trim() : null; else order[x.s.id] = x.txt.value.trim() || null; });
        await backend.answerMeal(p.id, who, {slots, diet: d, note: note.value.trim(), cook, order});
        mealMine[p.id] = {slots}; mealOpen = ''; draft = null; backend.markMealAnswered(p.id, true); mealShow.delete(p.id);
        toast(slots.length ? 'Eingetragen – danke! Ändern kannst du es unter „Infos“ › „Mein Essen“.' : 'Gespeichert: Du isst nicht mit.', false, 5000); ctx.forceRefresh();
      } catch (e) { err.textContent = claimMsg(e); } finally { save.disabled = false; }
    }, 'check');
    // Bei nur einer Mahlzeit: wieder austragen per eigenem Knopf
    const nope = btn('Ich esse doch nicht mit', 'btn-ghost btn-sm', async () => {
      err.textContent = ''; nope.disabled = true;
      try {
        const d = diet ? diet.find(x => x.checked).value : 'normal';
        await backend.answerMeal(p.id, who, {slots: [], diet: d, note: note.value.trim()});
        mealMine[p.id] = {slots: []}; mealOpen = ''; draft = null; backend.markMealAnswered(p.id, true); mealShow.delete(p.id);
        toast('Ausgetragen: Du isst nicht mit.', false, 4000); ctx.forceRefresh();
      } catch (e) { err.textContent = claimMsg(e); } finally { nope.disabled = false; }
    });
    nope.hidden = true;
    if (single && !boxes[0].disabled) save.lastChild.textContent = 'Ich esse mit';
    const row = el('div', 'row2'); row.append(btn('Abbrechen', 'btn-ghost', () => { mealOpen = ''; draft = null; mealShow.delete(p.id); render(); }), save); f.append(row, nope);
    c.append(f); draft = {key, f}; fill();
    return c;
  }

  /** Essensabfragen für oben auf der Pinnwand: einmal zeigen, bis jemand von diesem Gerät abgeschickt hat. */
  function cards(){ return backend.mealPolls().filter(p => mealShow.has(p.id) || !backend.mealAnswered(p.id)).map(mealCard); }
  /** Abschnitt „Mein Essen“ ganz unten in den Infos: Essen laut Anmeldung und „Meine Auswahl ändern“ (oder null). */
  function mine(){
    const done = backend.mealPolls().filter(p => backend.mealAnswered(p.id) && !mealShow.has(p.id)), reg = backend.mealRegistrations();
    if (!done.length && !reg.length) return null;
    const sec = el('section', 'inf-sec'), row = el('div', 'meal-mine');
    sec.append(el('h3', null, 'Mein Essen'), row);
    reg.forEach(r => {
      const n = r.days.length, what = !r.meals ? 'ohne Essen'
        : r.stay === 'night' ? 'Übernachtung mit Essen (' + n + (n === 1 ? ' Nacht)' : ' Nächte)')
        : 'Tagesgast mit Essen (' + r.days.map(d => SHORT[d] || d.slice(8, 10) + '.' + d.slice(5, 7) + '.').join(', ') + ')';
      const diet = r.meals && r.diet === 'veg' ? ' · vegetarisch' : r.meals && r.diet === 'vegan' ? ' · vegan' : '';
      row.append(el('p', null, '🍽️ ' + (reg.length > 1 ? r.name + ' – ' : '') + 'Laut Anmeldung: ' + what + diet));
    });
    done.forEach(p => { const b = btn('Meine Auswahl ändern', 'btn-soft btn-sm', () => {
      document.getElementById('infosmodal')?.close(); mealShow.add(p.id); mealOpen = p.id; render();
      const c = document.querySelector('.card[data-meal="' + CSS.escape(p.id) + '"]'); if (c) c.scrollIntoView({block: 'center', behavior: 'smooth'}); });
      if (done.length > 1) b.append(' (', el('span', null, p.title), ')'); // Titel der Abfrage, wie die Orga ihn geschrieben hat
      row.append(b); });
    return sec;
  }

  return { cards, mine };
});
})();
