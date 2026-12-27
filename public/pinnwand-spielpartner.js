// ERZEUGT aus client/pinnwand/ mit tools/pinnwand-bauen.mjs – nicht von Hand ändern.
(() => {
  'use strict';
// Modul „Spielpartner finden“: „Ich suche eine Runde“, passende Tische, Liste der Suchenden mit „Einladen“ und „Nachricht“.
// Modul der Pinnwand mit fester Schnittstelle: sieht nur ctx (siehe CTX in 90-start.js), meldet sich bei PinnwandModul an.
// Quelle für public/pinnwand-<datei>.js (tools/pinnwand-bauen.mjs); geladen nur, wenn das Modul an ist und der Zugang bestätigt.
PinnwandModul.registrieren('spielpartner', ctx => {
  const { $, toast, SHORT, backend, focusTable, render, free, endOf, confirmDialog, keepFocus, noTr, T, tf } = ctx;
  // Umgestellt (Weg 1): Text der App geht durch T()/tf(), Namen und Eingaben werden nie übersetzt. Was hier entsteht, trägt translate="no".
  const el = (tag, cls, txt) => noTr(ctx.el(tag, cls, txt)), btn = (label, cls, onClick, ic) => noTr(ctx.btn(label, cls, onClick, ic));
  const KINDS = ['Strategie', 'Familie', 'Party', 'Koop', 'Kartenspiel', 'Rätsel', 'Rollenspiel', 'Würfelspiel']; // i18n-ok: Werte, die der Server speichert; angezeigt wird T(wert)
  const DURS = [[0, 'egal'], [60, 'bis 1 Std.'], [120, 'bis 2 Std.'], [180, 'bis 3 Std.'], [300, 'länger']].map(([v, l]) => [v, T(l)]); // i18n-ok: Beschriftungen werden hier übersetzt
  const KEY_HINT = 'cv.' + location.pathname.split('/')[2] + '.seekHintOff';
  const hm = ms => new Date(ms).toLocaleTimeString('de-DE', { timeZone: ctx.conZone, hour: '2-digit', minute: '2-digit' });
  const dayOf = ms => new Date(ms).toLocaleDateString('sv-SE', { timeZone: ctx.conZone });
  const span = s => T(SHORT[dayOf(s.fromMs)] + ' ' + hm(s.fromMs) + '–' + hm(s.untilMs)); // nur Zeitangaben der App (12-Stunden-Anzeige)
  let who = '', editId = null; // editId: null = Übersicht, 'new' = neue Suche, sonst die Suche, die gerade geändert wird
  const MAX = 6;
  let formNode = null, formKey = ''; // angefangenes Formular, übersteht Live-Updates

  const me = () => backend.myPeople();
  const mine = () => { const ids = new Set(me().map(p => p.id)); return backend.seekers().filter(s => ids.has(s.personId)).sort((a, b) => a.fromMs - b.fromMs); };
  const tablesNow = () => ctx.tables.filter(t => !t.dauer && !t.mittag && t.status === 'offen' && endOf(t) > Date.now());
  /** Passende Tische für einen Eintrag: Beginn in der Zeit, genug freie Plätze, noch nicht dabei – nach Übereinstimmung sortiert. */
  function suggestions(s){
    const score = t => (s.level && t.level === s.level ? 3 : 0) + (s.explain && t.erklaert ? 3 : 0)
      + (s.durMin ? Math.max(0, 2 - Math.abs((Number(t.dauerMin) || 120) - s.durMin) / 60) : 0);
    return tablesNow().filter(t => t.startMs >= s.fromMs - 15 * 60000 && t.startMs < s.untilMs && free(t) >= 1 + (s.extra || 0)
      && !t.teilnehmer.some(p => p.personId === s.personId) && !t.warteliste.some(p => p.personId === s.personId))
      .map(t => [score(t), t]).sort((a, b) => b[0] - a[0] || a[1].startMs - b[1].startMs).map(x => x[1]);
  }
  /** Suchende, die zu einem Tisch passen (für „Einladen“). */
  const fitting = t => backend.seekers().filter(s => s.fromMs <= t.startMs && t.startMs < s.untilMs && free(t) >= 1 + (s.extra || 0)
    && !t.teilnehmer.some(p => p.personId === s.personId) && !t.warteliste.some(p => p.personId === s.personId));

  function syncChip(){ const c = $('f-seek'); if (c) c.hidden = !!ctx.conOver; }
  function open(){ editId = mine().length ? null : 'new'; formNode = null; render$(); $('seekmodal').showModal(); $('seek-body').scrollTop = 0; }
  $('f-seek').addEventListener('click', open);

  function formEl(cur){
    const people = me();
    if (!people.length) return el('p', 'help', T('Bitte zuerst unten mit Name und PIN anmelden – dann kannst du eine Runde suchen.'));
    if (cur) who = cur.personId; else if (!who || !people.some(p => p.id === who)) who = people[0].id;
    const key = JSON.stringify([cur ? cur.id : 'new', people.map(p => p.id), ctx.dayKeys, mine().length > 0]);
    if (formNode && formKey === key) return formNode;
    const f = el('div', 'sk-form');
    const lab = (t, x) => { const l = el('label'); l.append(el('span', null, t), x); return l; }; // t kommt schon übersetzt
    let pSel = null;
    if (people.length > 1 && !cur) {
      pSel = el('select'); people.forEach(p => { const o = new Option(p.name, p.id); o.selected = p.id === who; pSel.append(o); });
      pSel.addEventListener('change', () => { who = pSel.value; });
    }
    const today = dayOf(Date.now()), d0 = cur ? dayOf(cur.fromMs) : (ctx.dayKeys.includes(today) ? today : ctx.dayKeys[0]);
    const day = el('select'); ctx.dayKeys.forEach(k => { const o = new Option(SHORT[k], k); o.selected = k === d0; day.append(o); });
    const from = el('input'); from.type = 'time'; // Weitere Zeit: direkt nach der letzten eigenen am selben Tag (überschneiden dürfen sie sich nicht)
    const last = cur ? null : mine().filter(s => dayOf(s.fromMs) === d0 && dayOf(s.untilMs) === d0).pop(), s0 = last ? hm(last.untilMs) : ctx.startSuggestion(d0); from.value = cur ? hm(cur.fromMs) : s0 === '24:00' ? '23:30' : s0;
    const until = el('input'); until.type = 'time'; until.value = cur ? hm(cur.untilMs) : String((Number(from.value.slice(0, 2)) + 4) % 24).padStart(2, '0') + from.value.slice(2);
    const dur = el('select'); DURS.forEach(([v, l]) => { const o = new Option(l, v); o.selected = (cur ? cur.durMin : 0) === v; dur.append(o); });
    const lvl = el('select'); [['', 'egal'], ['leicht', 'leicht'], ['mittel', 'mittel'], ['schwer', 'schwer']].forEach(([v, l]) => { const o = new Option(T(l), v); o.selected = (cur ? cur.level : '') === v; lvl.append(o); }); // i18n-ok: Werte, angezeigt wird T(l)
    const extra = el('select'); [0, 1, 2, 3, 4, 5].forEach(n => { const o = new Option(n === 0 ? T('nur ich') : '+' + n, n); o.selected = (cur ? cur.extra : 0) === n; extra.append(o); });
    const kinds = el('div', 'sk-kinds');
    KINDS.forEach(k => { const l = el('label'), i = el('input'); i.type = 'checkbox'; i.value = k; i.checked = !!cur && cur.kinds.includes(k); l.append(i, el('span', null, T(k))); kinds.append(l); });
    const kt = el('input'); kt.type = 'text'; kt.maxLength = 60; kt.value = cur ? cur.kindText || '' : ''; kt.placeholder = T('Eigene Spielart oder Wunsch (optional), z. B. Worker Placement, kurz und knackig'); kt.setAttribute('aria-label', T('Eigene Spielart oder Wunsch'));
    const expl = el('label', 'switch'); const ei = el('input'); ei.type = 'checkbox'; ei.checked = !!cur && cur.explain;
    const es = el('span'); es.append(el('b', null, T('Regelerklärung gewünscht')), el('small', null, T('Tische, an denen jemand erklärt, stehen oben.'))); expl.append(es, ei);
    const save = btn(cur ? T('Speichern') : T('Ich suche eine Runde'), 'btn-primary', async () => {
      save.disabled = true;
      try {
        await backend.saveSeek(who, { id: cur ? cur.id : undefined, day: day.value, from: from.value, until: until.value, durMin: Number(dur.value), level: lvl.value, extra: Number(extra.value),
          explain: ei.checked, kinds: [...kinds.querySelectorAll('input:checked')].map(i => i.value), kindText: kt.value.trim() });
        editId = null; formNode = null; toast(cur ? T('Gespeichert.') : T('Du stehst jetzt in der Liste „Suchen eine Runde“.')); render$(); render();
      } catch (e) { toast(T(e.message), true); } finally { save.disabled = false; }
    });
    const r1 = el('div', 'sk-row'); if (pSel) r1.append(lab(T('Wer?'), pSel)); r1.append(lab(T('Tag'), day), lab(T('von'), from), lab(T('bis'), until));
    const r2 = el('div', 'sk-row'); r2.append(lab(T('Dauer'), dur), lab(T('Schwierigkeit'), lvl), lab(T('Es kommen mit'), extra));
    f.append(r1, r2, el('div', 'help', T('Spielarten (optional)')), kinds, kt, expl, el('p', 'help', T('Andere sehen dich mit deinem Anzeigenamen in der Liste und können dich einladen oder anschreiben. Der Eintrag endet von selbst – oder sobald du in dieser Zeit irgendwo mitspielst.')));
    const acts = el('div', 'actions'); acts.append(save); if (cur || mine().length) acts.append(btn(T('Abbrechen'), 'btn-ghost', () => { editId = null; formNode = null; render$(); }));
    f.append(acts);
    formNode = f; formKey = key;
    return f;
  }

  function tableRow(t){
    const r = el('div', 'sk-item'), info = el('div', 'grow');
    const extras = [t.level ? tf('Schwierigkeit: {*}', T(t.level)) : '', t.erklaert ? T('Regeln werden erklärt') : t.erklaererFehlt ? T('Regelerklärer benötigt') : ''].filter(Boolean).join(' · ');
    const n = free(t), places = n === 1 ? T('1 Platz frei') : tf('{*} Plätze frei', n);
    info.append(noTr(el('b', null, t.spiel)), el('small', null, T(SHORT[t.tag] + ' ' + t.uhrzeit) + ' · ' + places), extras ? el('small', null, extras) : '');
    r.append(info, btn(T('Ansehen'), 'btn-ghost btn-sm', () => { $('seekmodal').close(); focusTable(t.id); }));
    return r;
  }
  /** Name, Zeit und Wünsche einer suchenden Person (Liste und Auswahl beim Einladen). */
  function seekerInfo(s){
    const info = el('div', 'grow'), name = s.nickname || s.name, plus = s.extra ? ' +' + s.extra : '';
    // Spielarten und Schwierigkeit sind Text der App, die eigene Spielart ist Eingabe der Person: einzeln setzen, damit nur Ersteres übersetzt wird
    const bits = el('small'), sep = () => { if (bits.childNodes.length) bits.append(' · '); };
    if (s.kinds.length || s.kindText) { bits.append(s.kinds.map(k => T(k)).join(', ')); if (s.kindText) { if (s.kinds.length) bits.append(', '); bits.append(el('span', null, s.kindText)); } }
    if (s.level) { sep(); bits.append(tf('Schwierigkeit: {*}', T(s.level))); }
    if (s.explain) { sep(); bits.append(T('möchte Regeln erklärt bekommen')); }
    info.append(noTr(el('b', null, name + plus)), el('small', null, span(s)), bits.childNodes.length ? bits : '');
    return info;
  }
  function seekerRow(s, myIds){
    const r = el('div', 'sk-item'), info = seekerInfo(s), name = s.nickname || s.name;
    const box = el('div', 'sk-btns');
    if (!myIds.has(s.personId)) {
      // Einladen: eigener offener Tisch mit Platz, der in ihre Zeit fällt
      const own = tablesNow().filter(t => t.own && fitting(t).some(x => x.id === s.id));
      if (own.length) box.append(btn(T('Einladen'), 'btn-soft btn-sm', () => invite(own[0], [s])));
      const from = me()[0];
      if (from) box.append(btn(T('Nachricht'), 'btn-ghost btn-sm', async () => {
        $('seekmodal').close();
        if (ctx.openMsg(s.personId, name, 'Runde gesucht', tf('{*} sucht eine Runde ({*}). Die Antwort kommt hier unter „Nachrichten“.', name, span(s)), T('z. B. Magst du bei uns mitspielen?'))) return; // i18n-ok: Thema der Nachricht, wird so gespeichert
        const text = prompt(tf('Nachricht an {*}:', name));
        if (!text || !text.trim()) return;
        try { await backend.sendDm(from.id, s.personId, text.trim(), 'Runde gesucht'); toast(tf('Nachricht an {*} gesendet', name)); } // i18n-ok: Thema der Nachricht, kein Oberflächentext
        catch (e) { toast(T(e.message), true); }
      }));
    }
    r.append(info, box);
    return r;
  }
  /** Eine Person einladen: kurze Rückfrage. */
  async function invite(t, list){
    const names = list.map(s => s.nickname || s.name).join(', ');
    if (await confirmDialog(tf('Zu „{*}“ einladen?', t.spiel), tf('{*} bekommt eine Push-Nachricht und eine Nachricht von dir.', names), T('Einladen'))) await sendInvites(t, list);
  }
  /** Mehrere passen: auswählen, wer eingeladen wird. Anfangs ist niemand angekreuzt; schon Eingeladene stehen dabei, sind aber gesperrt. */
  async function choose(t, list){
    let done = [];
    try { done = await backend.invitedTo(t.id, t.hostId); } catch { /* dann ohne Kennzeichen; doppelt eingeladen wird trotzdem niemand (Server) */ }
    const people = list.filter((s, i) => list.findIndex(x => x.personId === s.personId) === i), rows = [], places = free(t);
    const body = $('invite-body'), go = $('invite-go'), all = btn('', 'btn-ghost btn-sm', () => { const on = picked().length < rows.length; rows.forEach(r => { r.i.checked = on; }); sync(); });
    const warn = el('p', 'help'); warn.setAttribute('role', 'status');
    const picked = () => rows.filter(r => r.i.checked).map(r => r.s);
    const sync = () => {
      const p = picked(), n = p.length;
      go.disabled = !n; go.textContent = n > 1 ? tf('{*} Personen einladen', n) : n ? T('1 Person einladen') : T('Einladen');
      all.textContent = n && n === rows.length ? T('Auswahl aufheben') : T('Alle auswählen');
      warn.textContent = p.reduce((a, s) => a + 1 + (s.extra || 0), 0) > places ? T('Du lädst mehr Personen ein, als Plätze frei sind. Wer zuerst „Mitspielen“ tippt, bekommt den Platz.') : '';
    };
    $('invite-sub').textContent = t.spiel + ' · ' + T(SHORT[t.tag] + ' ' + t.uhrzeit) + ' · ' + (places === 1 ? T('1 Platz frei') : tf('{*} Plätze frei', places));
    const items = people.map(s => {
      const off = done.includes(s.personId), l = el('label', 'sk-item sk-pick' + (off ? ' off' : '')), i = el('input'); i.type = 'checkbox'; i.disabled = off;
      l.append(i, seekerInfo(s)); if (off) l.append(el('span', 'badge', T('schon eingeladen'))); else { rows.push({ i, s }); i.addEventListener('change', sync); }
      return l;
    });
    body.replaceChildren(...(rows.length > 1 ? [all] : []), ...items, warn, el('p', 'help', T('Eingeladene bekommen eine Push-Nachricht und eine Nachricht von dir.')));
    go.onclick = async () => { const p = picked(); if (!p.length) return; go.disabled = true; if (await sendInvites(t, p)) $('invitemodal').close(); else sync(); };
    sync(); $('invitemodal').showModal(); body.scrollTop = 0;
  }
  // Wen dieses Gerät schon eingeladen hat: Auf der Karte steht dann kein „Einladen“ mehr für dieselben Personen (doppelt eingeladen wird auch sonst niemand)
  const KEY_INV = KEY_HINT + '.eingeladen', invited = () => { try { return JSON.parse(localStorage.getItem(KEY_INV) || '[]'); } catch { return []; } };
  const saveInvited = ids => { try { localStorage.setItem(KEY_INV, JSON.stringify([...new Set([...ids, ...invited()])].slice(0, 200))); } catch { /* voll: dann eben ohne */ } };
  async function sendInvites(t, list){
    try {
      const r = await backend.inviteSeekers(t.id, t.hostId, list.map(s => s.personId));
      saveInvited(list.map(s => t.id + '|' + s.personId)); render();
      toast(r.invited ? (r.invited === 1 ? T('1 Person eingeladen.') : tf('{*} Personen eingeladen.', r.invited)) : T('Schon eingeladen.'));
      return true;
    } catch (e) { toast(T(e.message), true); return false; }
  }

  function render$(){ const body = $('seek-body'); if (body) keepFocus(body, () => draw(body)); }
  function draw(body){
    const out = [], all = backend.seekers(), myIds = new Set(me().map(p => p.id)), own = mine();
    const sec = (title, ...kids) => { const s = el('section', 'sk-sec'); s.append(el('h3', null, title), ...kids); return s; };
    const many = me().length > 1;
    if (own.length) {
      const kids = [];
      own.forEach(s => {
        if (editId === s.id) { kids.push(formEl(s)); return; }
        const sum = el('div', 'sk-item'), info = el('div', 'grow');
        const sm = el('small'); if (s.kinds.length || s.kindText) { sm.append(s.kinds.map(k => T(k)).join(', ')); if (s.kindText) { if (s.kinds.length) sm.append(', '); sm.append(el('span', null, s.kindText)); } }
        [s.level ? T(s.level) : '', s.explain ? T('mit Regelerklärung') : ''].filter(Boolean).forEach(x => { if (sm.childNodes.length) sm.append(' · '); sm.append(x); });
        const ttl = el('b'); if (many) ttl.append(el('span', null, s.nickname || s.name), ': '); ttl.append(span(s)); // Zeitangabe bleibt übersetzbar (12-Stunden-Anzeige)
        info.append(ttl, sm);
        const box = el('div', 'sk-btns');
        box.append(btn(T('Ändern'), 'btn-soft btn-sm', () => { editId = s.id; render$(); }), btn(T('Beenden'), 'btn-ghost btn-sm', async () => {
          try { await backend.endSeek(s.personId, s.id); toast(T('Suche beendet.')); render$(); render(); } catch (e) { toast(T(e.message), true); }
        }));
        sum.append(info, box);
        const sug = suggestions(s), sub = el('div', 'sk-sub');
        sub.append(el('small', 'sk-sub-h', sug.length ? T('Passende Tische') : T('Gerade passt kein offener Tisch. Sobald einer eröffnet wird, steht er hier – und wer einen Tisch hat, kann dich einladen.')), ...sug.slice(0, 6).map(tableRow));
        kids.push(sum, sub);
      });
      if (editId !== 'new' && own.length < MAX) kids.push(btn(T('Weitere Zeit suchen'), 'btn-soft btn-sm', () => { editId = 'new'; render$(); }, 'plus'));
      out.push(sec(T('Ich suche eine Runde'), ...kids));
    }
    if (editId === 'new' || !own.length) out.push(sec(own.length ? T('Weitere Zeit suchen') : T('Ich suche eine Runde'), formEl(null)));
    const others = all.filter(s => !myIds.has(s.personId));
    out.push(sec(T('Suchen eine Runde'), ...(others.length ? others.map(s => seekerRow(s, myIds)) : [el('p', 'help', own.length ? T('Außer dir sucht gerade niemand.') : T('Gerade sucht niemand.'))])));
    body.replaceChildren(...out);
  }

  /** Eigene Karte: „3 suchen eine Runde zu dieser Zeit“ mit „Einladen“. */
  function cardHint(t){
    if (!t.own || free(t) < 1) return null;
    const all = fitting(t), done = invited(), list = all.filter(s => !done.includes(t.id + '|' + s.personId)); if (!all.length) return null;
    if (!list.length) { const b = el('div', 'sk-hint'); b.append(el('span', null, T('Eingeladen. Sobald jemand mitspielt, siehst du es hier.'))); return b; }
    const box = el('div', 'sk-hint'), n = new Set(list.map(s => s.personId)).size;
    box.append(el('span', null, n === 1 ? T('1 Person sucht eine Runde zu dieser Zeit') : tf('{*} suchen eine Runde zu dieser Zeit', n)), btn(n === 1 ? T('Einladen') : T('Einladen …'), 'btn-soft btn-sm', () => (n === 1 ? invite(t, list) : choose(t, list))));
    return box;
  }
  /** „Erste Con?“ – solange man noch nirgends sitzt und keine Runde sucht (wegklickbar). */
  function hint(){
    if (ctx.conOver || !me().length || mine().length || localStorage.getItem(KEY_HINT)) return null;
    const ids = new Set(me().map(p => p.id));
    if (ctx.tables.some(t => t.own || t.teilnehmer.some(p => ids.has(p.personId)))) return null;
    const row = el('div', 'sk-hint');
    row.append(el('span', null, T('Erste Con? Hier findest du eine Runde mit Regelerklärung.')), btn(T('Runde suchen'), 'btn-soft btn-sm', open),
      btn(T('Ausblenden'), 'btn-ghost btn-sm', () => { localStorage.setItem(KEY_HINT, '1'); row.remove(); }));
    return row;
  }
  syncChip();
  return { cardHint, hint, onBoard(){ syncChip(); if ($('seekmodal').open) render$(); } };
});
})();
