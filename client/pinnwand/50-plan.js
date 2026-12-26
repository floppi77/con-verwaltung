// „Mein Plan“: Zeitleiste der eigenen Termine (Partien, Warteliste, Essen, Programm, eigene Termine) und Kalender-Abo.
// Teil der Pinnwand – zusammengefügt von tools/pinnwand-bauen.mjs zu public/pinnwand.js (ein Block, gemeinsamer Gültigkeitsbereich).
  // Eigene Termine liegen nur auf diesem Gerät (localStorage), nie auf dem Server – und stehen daher nicht im Kalender-Abo.
  const KEY_OWN = KP + 'ownEvents', KEY_PLAN_OPTS = KP + 'planOpts', KEY_PLAN_WHO = KP + 'planWho', calFeedKey = id => KP + 'calFeed.' + id;
  let planData = {}, planErr = '', planLoading = false, planTick = 0, planAdd = null, planReload = 0, planOffAt = 0;
  const planOpts = () => Object.assign({meal: true, prog: true, past: false}, readJson(KEY_PLAN_OPTS, {}));
  const hm = ms => { const p = conParts(ms); return p.hour + ':' + p.minute; };
  const dateOfMs = ms => { const p = conParts(ms); return p.year + '-' + p.month + '-' + p.day; };
  const ownEvents = () => (Array.isArray(readJson(KEY_OWN, [])) ? readJson(KEY_OWN, []) : []).filter(e => e && e.id && e.title && Number(e.startMs));
  const saveOwn = list => ls.set(KEY_OWN, JSON.stringify(list));
  const KIND = {host: T('Du leitest'), player: T('Du spielst mit'), explain: T('Du erklärst die Regeln'), wait: T('Warteliste'), meal: T('Essen'), programm: T('Programm'), own: T('Eigener Termin')};
  const KIND_IC = {host: '🎲', player: '🎲', explain: '📖', wait: '⏳', meal: '🍽️', programm: '📅', own: '📝'};

  /** Wer ist ausgewählt? Eine Person-ID oder 'all' (alle Personen dieses Geräts). */
  function planWho(){ const mine = backend.myPeople(), w = ls.get(KEY_PLAN_WHO) || 'all'; return w === 'all' || mine.some(p => p.id === w) ? w : 'all'; }

  async function loadPlan(){
    if (planLoading) return; planLoading = true; planErr = '';
    try {
      const out = {};
      for (const p of backend.myPeople()) out[p.id] = await backend.myPlan(p.id);
      if (Object.entries(out).map(([id, d]) => noteCalSub(id, d.calendar)).some(Boolean)) calSubRender(); // Abo-Stand für die Knöpfe
      planData = out; planOffAt = 0; saveOffline('plan', out);
    } catch (e) {
      // Ohne Netz: zuletzt gespeicherter Stand (nur Personen, die noch auf dem Gerät angemeldet sind)
      const c = offline().plan, ids = backend.myPeople().map(p => p.id);
      if (c && c.data && isOffline(e)) { planData = Object.fromEntries(Object.entries(c.data).filter(([id]) => ids.includes(id))); planOffAt = c.at; }
      else planErr = T(e.message || 'Der Plan ließ sich nicht laden.');
    }
    finally { planLoading = false; if ($('planmodal').open) renderPlan(); }
  }
  /** Termine der Auswahl, zusammengeführt (gleiche Partie bei zwei Personen nur einmal, mit beiden Namen). */
  function planItems(){
    const mine = backend.myPeople(), who = planWho(), o = planOpts(), map = new Map();
    for (const p of mine) {
      if (who !== 'all' && who !== p.id) continue;
      for (const i of ((planData[p.id] || {}).items || [])) {
        if (i.kind === 'meal' && !o.meal) continue;
        if (i.kind === 'programm' && !o.prog) continue;
        const prev = map.get(i.uid);
        if (prev) { if (mine.length > 1 && !prev.names.includes(p.name)) prev.names.push(p.name); continue; }
        map.set(i.uid, {...i, names: i.kind === 'programm' ? [] : [p.name]});
      }
    }
    // Programm auch ohne angemeldete Person (aus den Infos)
    if (!mine.length && o.prog) ((INFOS && INFOS.programm) || []).forEach(p => map.set('p-' + p.id, {uid: 'p-' + p.id, kind: 'programm', title: p.title, startMs: p.startMs, endMs: p.endMs, room: p.room, note: p.note, point: !!p.point, names: []}));
    ownEvents().forEach(e => map.set('o-' + e.id, {uid: 'o-' + e.id, kind: 'own', ownId: e.id, title: e.title, startMs: Number(e.startMs), endMs: Number(e.endMs) || Number(e.startMs) + 30 * 60e3, point: !!e.point || !Number(e.endMs), room: e.room || '', note: '', names: []}));
    return [...map.values()].sort((a, b) => a.startMs - b.startMs || a.title.localeCompare(b.title));
  }

  function openPlan(){
    planAdd = null; $('planmodal').showModal(); renderPlan(); $('plan-body').scrollTop = 0;
    loadPlan();
    clearInterval(planTick); planTick = setInterval(() => { if ($('planmodal').open) renderNextOnly(); else clearInterval(planTick); }, 30000);
  }
  $('f-plan').addEventListener('click', openPlan);
  /** Die Pinnwand hat sich geändert (Live-Verbindung): offenen Plan kurz danach neu laden. */
  function planBoardChanged(){ if (!$('planmodal').open) return; clearTimeout(planReload); planReload = setTimeout(() => planLoading ? planBoardChanged() : loadPlan(), 1200); }

  /** Kalendertage bis zu einem Termin (Zeitzone der Con). */
  const daysTo = ms => Math.round((Date.parse(dateOfMs(ms)) - Date.parse(localDate())) / 864e5);
  function nextBox(items){
    // Lange Dauerspiele (über mehrere Tage) überspringen – sonst stünde tagelang dasselbe oben
    const now = Date.now(), soon = items.filter(i => i.endMs > now && !i.multiDay && i.endMs - i.startMs <= 12 * 3600e3);
    const n = soon.find(i => i.kind !== 'meal') || soon[0];
    const box = eln('div', 'pl-next'); box.id = 'pl-next';
    if (!n) { box.append(eln('b', null, T('Keine Termine mehr'))); box.append(eln('span', 'help', T('Neue Partien und Programmpunkte erscheinen hier automatisch.'))); return box; }
    const m = Math.round((n.startMs - now) / 60000);
    box.append(eln('span', 'help', T('Als Nächstes')));
    const b = eln('b'); b.append(KIND_IC[n.kind] + ' ', n.kind === 'meal' ? eln('span', null, n.title) : noTr(eln('span', null, n.title))); box.append(b);
    const line = eln('div');
    line.append(eln('span', 'cd', m <= 0 ? tf('läuft seit {*}', fmtDur(-m)) : m >= 48 * 60 ? tf('in {*} Tagen', daysTo(n.startMs)) : tf('in {*}', fmtDur(m))), ' · ', eln('span', null, DAYS[dateOfMs(n.startMs)]), ', ', eln('span', null, tf('{*} Uhr', hm(n.startMs))));
    if (placeOf(n)) line.append(' · ', noTr(eln('span', null, placeOf(n))));
    box.append(line);
    return box;
  }
  /** Ort eines Termins: „Großer Saal · Tisch 3“ wie auf der Karte. */
  const placeOf = i => [i.room, i.spot && spotLabel(i.spot)].filter(Boolean).join(' · ');
  function renderNextOnly(){ const old = document.getElementById('pl-next'); if (old) old.replaceWith(nextBox(planItems())); }

  function itemRow(i){
    const now = Date.now(), r = eln('div', 'pl-item' + (i.kind === 'wait' ? ' wait' : '') + (i.endMs <= now ? ' past' : ''));
    const multi = i.multiDay || dateOfMs(i.endMs - 1) !== dateOfMs(i.startMs);
    // Mahlzeit zu einer Uhrzeit (Essensplan „zu einer Uhrzeit“): nur der Beginn, kein erfundenes Ende
    const t = eln('span', 't', clk(i.point ? hm(i.startMs) : hm(i.startMs) + '–' + hm(i.endMs)));
    if (multi) { t.append(eln('br'), eln('small', null, tf('bis {*}', DAYS[dateOfMs(i.endMs)]))); }
    r.append(t);
    const w = eln('div', 'w'), tag = eln('span', 'pl-tag' + (i.kind === 'wait' ? ' wait' : i.kind === 'programm' ? ' programm' : ''), KIND[i.kind]);
    let title;
    if (i.tableId && tables.some(t => t.id === i.tableId)) { title = eln('button', 'link'); title.type = 'button'; title.append(noTr(eln('span', null, i.title))); title.addEventListener('click', () => { $('planmodal').close(); focusTable(i.tableId); }); }
    else title = i.kind === 'meal' ? eln('b', null, i.title) : noTr(eln('b', null, i.title)); // Mahlzeiten sind feste Begriffe (übersetzen), alles andere Eingaben
    r.append(tag); w.append(KIND_IC[i.kind] + ' ', title);
    const sub = [];
    if (placeOf(i)) sub.push(noTr(eln('span', null, placeOf(i))));
    if (i.names && i.names.length && backend.myPeople().length > 1) sub.push(noTr(eln('span', null, i.names.join(', '))));
    if (i.note) sub.push(noTr(eln('span', null, i.note)));
    if (sub.length) { const s = eln('small'); sub.forEach((x, k) => { if (k) s.append(' · '); s.append(x); }); w.append(s); }
    r.append(w);
    if (i.kind === 'own') {
      const x = eln('button', 'x'); x.type = 'button'; x.setAttribute('aria-label', T('Eigenen Termin löschen')); x.append(icon('x'));
      x.addEventListener('click', () => { saveOwn(ownEvents().filter(e => e.id !== i.ownId)); renderPlan(); toast(T('Termin gelöscht.')); });
      r.append(x);
    } else r.append(eln('span'));
    return r;
  }

  function ownForm(){
    const sec = eln('section', 'inf-sec');
    sec.append(eln('h3', null, T('Eigener Termin')));
    if (!planAdd) {
      sec.append(eln('p', 'help', T('Zum Beispiel Abreise, Treffen oder Pause. Eigene Termine bleiben nur auf diesem Gerät und stehen nicht im Kalender-Abo.')));
      sec.append(btnN(T('Termin hinzufügen'), 'btn-soft btn-sm', () => { planAdd = {}; renderPlan(); const f = document.getElementById('pl-own-t'); if (f) f.focus(); }, 'plus'));
      return sec;
    }
    if (planAdd.node) return planAdd.node; // angefangene Eingaben bei Live-Updates behalten
    const f = eln('div', 'pl-form'), err = eln('div', 'err');
    const t = eln('input'); t.id = 'pl-own-t'; t.maxLength = 80; t.placeholder = T('Was? (z. B. Abreise)'); t.setAttribute('aria-label', T('Was?'));
    const days = CON_DAYS.filter(d => d.date).map(d => d.date), day = eln('select'); day.setAttribute('aria-label', T('Tag'));
    days.forEach(d => day.append(new Option(DAYS[d] + ', ' + fmtDate(d), d))); if (days.includes(localDate())) day.value = localDate();
    const from = eln('input'); from.type = 'time'; from.setAttribute('aria-label', T('Von'));
    const to = eln('input'); to.type = 'time'; to.setAttribute('aria-label', T('Bis (optional)'));
    const room = eln('input'); room.maxLength = 60; room.placeholder = T('Wo? (optional)'); room.setAttribute('aria-label', T('Wo?'));
    f.append(t, day, from, to, room);
    const save = btnN(T('Speichern'), 'btn-primary btn-sm', () => {
      err.textContent = '';
      if (!t.value.trim()) { err.textContent = T('Bitte eingeben, was ansteht.'); t.focus(); return; }
      if (!day.value || !/^\d{2}:\d{2}$/.test(from.value)) { err.textContent = T('Bitte Tag und Uhrzeit wählen.'); from.focus(); return; }
      const s = conMs(day.value, from.value);
      const point = !/^\d{2}:\d{2}$/.test(to.value); // ohne „bis“: Zeitpunkt (intern 30 Minuten)
      let e = point ? s + 30 * 60e3 : conMs(day.value, to.value);
      if (e <= s) e += 24 * 3600e3; // über Mitternacht
      const list = ownEvents(); if (list.length >= 50) { err.textContent = T('Es sind schon 50 eigene Termine gespeichert. Bitte zuerst alte löschen.'); return; }
      list.push({id: Math.random().toString(36).slice(2, 10), title: t.value.trim().slice(0, 80), startMs: s, endMs: e, room: room.value.trim().slice(0, 60), ...(point ? {point: true} : {})});
      saveOwn(list); planAdd = null; renderPlan(); toast(T('Termin gespeichert (nur auf diesem Gerät).'));
    }, 'check');
    const cancel = btnN(T('Abbrechen'), 'btn-ghost btn-sm', () => { planAdd = null; renderPlan(); });
    const row = eln('div', 'pl-cal'); const rr = eln('div', 'row'); rr.append(save, cancel); row.append(rr);
    sec.append(f, err, row);
    planAdd.node = sec;
    return sec;
  }

  let howOpen = !isApple; // auf Apple-Geräten genügt der Knopf; sonst steht die Anleitung gleich offen da
  /** Wie der Link in die verbreiteten Kalender kommt. Google: laut Hilfe nur im Browser am Computer, nicht in der App. */
  function calendarHow(){
    const d = eln('details', 'pl-how'), dl = eln('dl'), add = (t, ...x) => { const dd = eln('dd'); dd.append(...x); dl.append(eln('dt', null, t), dd); };
    const link = (href, t) => { const a = eln('a', null, t); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
    d.open = howOpen; d.addEventListener('toggle', () => { howOpen = d.open; });
    d.append(eln('summary', null, T('So kommt der Link in deinen Kalender')), dl);
    if (isApple) add(T('iPhone, iPad und Mac'), T('„Im Kalender öffnen“ antippen und das Abo bestätigen. Fertig.'));
    add(T('Google Kalender'), T('Google nimmt Abos nur im Browser am Computer an, nicht in der Handy-App. Einmal genügt: die Seite unten öffnen, den Link bei „Per URL“ einfügen und „Kalender hinzufügen“ wählen. Danach erscheint er auch in der App auf deinem Handy. Fehlt er dort, schalte ihn in den Einstellungen der App ein.'), ' ', link('https://calendar.google.com/calendar/u/0/r/settings/addbyurl', T('Google Kalender öffnen')));
    if (!isApple) add(T('Android ohne Computer'), T('Mit der App „ICSx⁵“: dort „+“ antippen und den Link einfügen. Die Termine erscheinen dann in deiner Kalender-App.'));
    add('Outlook' /* i18n-ok */, T('Im Browser unter outlook.com: im Kalender „Kalender hinzufügen“ wählen, dann das Abonnieren aus dem Web, und den Link einfügen.'));
    add(T('Gut zu wissen'), T('Manche Kalender holen Änderungen erst nach Stunden. Auf der Pinnwand steht immer der aktuelle Stand. Eine einzelne Partie kannst du auf jedem Handy direkt übernehmen: an der Partie über „In den Kalender“.'));
    return d;
  }
  function calendarSection(){
    const sec = eln('section', 'inf-sec pl-cal'), mine = backend.myPeople(), who = planWho();
    sec.append(eln('h3', null, T('Im Kalender abonnieren')));
    if (!mine.length) { sec.append(eln('p', 'help', T('Melde dich auf der Pinnwand an (Name und PIN bzw. Konto) – dann kannst du deinen Plan als Kalender abonnieren.'))); return sec; }
    sec.append(eln('p', 'help', T('Dein Kalender holt sich Partien, Warteliste, Essen und Programm selbst und bleibt aktuell. Das geht mit Apple, Google, Outlook und jedem anderen Kalender, der Abos per Link kennt. Der Link ist geheim – nicht weitergeben. Eigene Termine stehen nicht darin.')));
    let links = 0;
    for (const p of mine) {
      if (who !== 'all' && who !== p.id) continue;
      const box = eln('div', 'pl-calbox');
      if (mine.length > 1) box.append(noTr(eln('b', null, p.name)));
      const saved = ls.get(calFeedKey(p.id)), has = !!((planData[p.id] || {}).calendar);
      const url = saved ? location.origin + saved : '';
      const row = eln('div', 'row');
      if (has && url) {
        const inp = eln('input'); inp.readOnly = true; inp.value = url; inp.setAttribute('aria-label', T('Kalender-Link')); inp.addEventListener('focus', () => inp.select());
        box.append(inp);
        if (isApple) { const open = eln('a', 'btn btn-primary btn-sm'); open.href = url.replace(/^https?:/, 'webcal:'); open.append(icon('cal'), T('Im Kalender öffnen')); row.append(open); }
        row.append(btnN(T('Link kopieren'), isApple ? 'btn-soft btn-sm' : 'btn-primary btn-sm', async () => { if (await window.CV.copy(url)) { toast(T('Link kopiert – im Kalender als Abo hinzufügen.')); } else { inp.select(); toast(T('Kopieren ging nicht – bitte von Hand markieren.'), true); } }));
        // Manche Kalender (Google) nehmen Abos nur am Computer an: Link über das Teilen-Menü des Handys dorthin schicken
        if (navigator.share && matchMedia('(pointer: coarse)' /* i18n-ok */).matches) row.append(btnN(T('An mich schicken'), 'btn-soft btn-sm', () => navigator.share({title: T('Kalender-Link'), url}).catch(() => {}), 'share'));
        links++;
      }
      if (has) { // Rückmeldung: hat der Kalender schon abgeholt? (Daran hängt auch, ob die Knöpfe „In den Kalender“ verschwinden.)
        const got = (planData[p.id].calendar || {}).fetchedMs;
        const ago = Date.now() - got, min = Math.max(1, Math.round(ago / 60e3)), hrs = Math.round(ago / 3600e3), days = Math.round(ago / 864e5);
        // ganze Sätze je Fall (so übersetzbar)
        const when = min < 60 ? (min === 1 ? T('vor einer Minute') : tf('vor {*} Minuten', min)) : hrs < 36 ? (hrs === 1 ? T('vor einer Stunde') : tf('vor {*} Stunden', hrs)) : tf('vor {*} Tagen', days);
        box.append(eln('p', 'help', !got ? T('Dein Kalender hat das Abo noch nicht abgeholt. Kalender holen neue Abos meist innerhalb weniger Minuten bis Stunden ab.')
          : ago >= CALSUB_FRESH ? tf('Dein Kalender hat das Abo zuletzt {*} abgeholt. Ist es dort noch eingerichtet?', when)
          : tf('✓ Dein Kalender hat das Abo zuletzt {*} abgeholt. Die Knöpfe „In den Kalender“ an deinen Partien entfallen deshalb.', when)));
      }
      if (has && !url) box.append(eln('p', 'help', T('Für diese Person gibt es schon ein Abo (von einem anderen Gerät). Den Link kennt nur das Gerät, das ihn erzeugt hat – hier einen neuen erzeugen macht den alten ungültig.')));
      const make = btnN(has ? T('Neuen Link erzeugen') : T('Kalender-Link erzeugen'), has ? 'btn-ghost btn-sm' : 'btn-primary btn-sm', async () => {
        if (has && !(await confirmDialog(T('Neuen Link erzeugen?'), T('Der bisherige Link hört auf zu funktionieren – auch in Kalendern, die ihn schon abonniert haben.'), T('Neuen Link erzeugen')))) return;
        make.disabled = true;
        try { const r = await backend.calendarKey(p.id); ls.set(calFeedKey(p.id), r.path); (planData[p.id] = planData[p.id] || {items: []}).calendar = {createdMs: Date.now()}; renderPlan(); toast(T('Kalender-Link ist bereit.')); }
        catch (e) { toast(T(e.message), true); } finally { make.disabled = false; }
      }, has ? 'refresh' : 'cal');
      row.append(make);
      if (has) {
        const off = btnN(T('Abo beenden'), 'btn-ghost btn-sm', async () => {
          if (!(await confirmDialog(T('Kalender-Abo beenden?'), T('Der Link hört auf zu funktionieren; der Kalender zeigt die Termine nicht mehr.'), T('Abo beenden'), true))) return;
          off.disabled = true;
          try { await backend.calendarOff(p.id); localStorage.removeItem(calFeedKey(p.id)); planData[p.id].calendar = null; renderPlan(); toast(T('Abo beendet.')); }
          catch (e) { toast(T(e.message), true); } finally { off.disabled = false; }
        });
        row.append(off);
      }
      box.append(row); sec.append(box);
    }
    if (links) sec.append(calendarHow());
    return sec;
  }

  function renderPlan(){ keepFocus($('plan-body'), drawPlan); }
  function drawPlan(){
    const body = $('plan-body'), mine = backend.myPeople(), o = planOpts();
    body.replaceChildren();
    if (planOffAt) body.append(offNote(planOffAt, 'pl-off'));
    // Wer: Anna / Ben / alle
    if (mine.length > 1) {
      const w = eln('div', 'pl-who'), who = planWho();
      [...mine.map(p => [p.id, p.name, true]), ['all', T('Alle'), false]].forEach(([id, label, name]) => {
        const b = eln('button', 'chip'); b.type = 'button'; b.setAttribute('aria-pressed', String(who === id)); b.append(name ? noTr(eln('span', null, label)) : label);
        b.addEventListener('click', () => { ls.set(KEY_PLAN_WHO, id); renderPlan(); }); w.append(b);
      });
      body.append(w);
    }
    if (!mine.length) body.append(eln('p', 'help', T('Deine Partien siehst du hier, sobald du dich auf der Pinnwand angemeldet hast (z. B. beim Mitspielen). Programm und eigene Termine gehen schon jetzt.')));
    if (planErr) { const e = eln('div', 'warn'); e.setAttribute('role', 'alert'); e.append(eln('p', null, planErr)); e.append(btnN(T('Neu laden'), 'btn-soft btn-sm', loadPlan, 'refresh')); body.append(e); }
    const items = planItems();
    body.append(nextBox(items));
    // Was zeigen (gilt für dieses Gerät)
    const opts = eln('div', 'pl-opts');
    [['meal', T('Essen'), modOn('essen')], ['prog', T('Programm'), true], ['past', T('Vergangenes'), true]].forEach(([k, label, on]) => {
      if (!on) return;
      const l = eln('label'), c = eln('input'); c.type = 'checkbox'; c.checked = !!o[k];
      c.addEventListener('change', () => { ls.set(KEY_PLAN_OPTS, JSON.stringify({...planOpts(), [k]: c.checked})); renderPlan(); });
      l.append(c, label); opts.append(l);
    });
    body.append(opts);
    // Zeitleiste je Tag
    const today = localDate(), byDay = new Map();
    items.forEach(i => { const d = dateOfMs(i.startMs); if (!o.past && d < today && i.endMs <= Date.now()) return; if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(i); });
    if (planLoading && !Object.keys(planData).length && mine.length) body.append(eln('p', 'help', T('Lädt …')));
    else if (!byDay.size) body.append(eln('p', 'help', T('Noch keine Termine. Spiel irgendwo mit oder eröffne einen Tisch – dann steht er hier.')));
    [...byDay.keys()].sort().forEach(d => {
      const sec = eln('section', 'pl-day');
      const h = eln('h4'); if (d === today) h.append(eln('span', null, T('Heute')), ' · '); h.append(eln('span', null, DAYS[d] + ', ' + fmtDate(d))); sec.append(h);
      byDay.get(d).forEach(i => sec.append(itemRow(i)));
      body.append(sec);
    });
    body.append(ownForm(), calendarSection());
    alignTags(body);
  }
  /** Art-Spalte („Du spielst mit“ …) überall gleich breit, damit die Titel untereinander beginnen – in jeder Sprache.
   *  Erst danach messen: Die Übersetzung tauscht die Texte nach dem Einfügen aus (Mikrotask, also vor diesem Zeitgeber). */
  function alignTags(body){
    setTimeout(() => {
      body.style.removeProperty('--pl-tag-w'); // natürliche Breite messen, sonst wächst die Spalte nie mit
      const tw = Math.max(0, ...[...body.querySelectorAll('.pl-item .pl-tag')].map(x => x.getBoundingClientRect().width));
      if (tw) body.style.setProperty('--pl-tag-w', Math.ceil(tw) + 'px');
    }, 0);
  }

  /** Infos: Programm der Con je Tag (ab heute). */
  function programmeSection(){
    const items = (INFOS && INFOS.programm) || [], today = localDate(), now = Date.now();
    const list = items.filter(p => p.endMs > now || p.day >= today);
    if (!items.length) return null;
    const s = eln('section', 'inf-sec'); s.append(eln('h3', null, T('Programm')));
    if (!list.length) { s.append(eln('p', 'help', T('Das Programm ist vorbei.'))); return s; }
    let last = '';
    list.forEach(p => {
      if (p.day !== last) { last = p.day; const h = eln('h4'); if (p.day === today) h.append(eln('span', null, T('Heute')), ' · '); h.append(eln('span', null, DAYS[p.day] + ', ' + fmtDate(p.day))); s.append(h); }
      const r = eln('div', 'prog-row');
      r.append(eln('b', null, clk(p.point ? hm(p.startMs) : hm(p.startMs) + '–' + hm(p.endMs))));
      const t = eln('span'); t.append(noTr(eln('span', null, p.title))); if (p.room) t.append(' · ', noTr(eln('span', null, p.room))); r.append(t);
      if (p.note) r.append(noTr(eln('small', null, p.note)));
      s.append(r);
    });
    return s;
  }

  /* ---------- Offline (Plan 4): eigener Plan und Infos bleiben auf dem Gerät ----------
   * Gespeichert wird nur, was die Pinnwand ohnehin zeigt (eigene Partien mit Mitspielenden, Mitteilungen, Essenszeiten, Programm) –
   * und nur, solange hier jemand angemeldet ist. Weg beim Abmelden der letzten Person und spätestens 14 Tage nach dem Ende der Con.
   * Die Seite selbst hält der Service Worker bereit (sw.js); die Verwaltung gibt es nie offline. */
  const KEY_OFF = KP + 'offline', OFF_KEEP_MS = 14 * 864e5;
  const offUntil = () => { const last = CON_DAYS.length ? CON_DAYS[CON_DAYS.length - 1].date : ''; return (last ? conMs(last, '23:59') : Date.now()) + OFF_KEEP_MS; };
  function offline(){
    const o = readJson(KEY_OFF, null);
    if (!o || typeof o !== 'object' || !(o.until > Date.now())) { if (o) clearOffline(); return {}; }
    return o;
  }
  function clearOffline(){ try { localStorage.removeItem(KEY_OFF); } catch (_) {} }
  /** Nur Personen behalten, die noch auf dem Gerät angemeldet sind; ohne Person alles weg. */
  function pruneOffline(){
    const ids = backend.myPeople().map(p => p.id);
    if (!ids.length) { clearOffline(); return null; }
    const o = offline();
    if (o.plan && o.plan.data) o.plan.data = Object.fromEntries(Object.entries(o.plan.data).filter(([id]) => ids.includes(id)));
    return o;
  }
  function saveOffline(part, data){
    const o = pruneOffline(); if (!o) return;
    o[part] = {at: Date.now(), data}; o.until = offUntil();
    try { ls.set(KEY_OFF, JSON.stringify(o)); } catch (_) { /* Speicher voll: dann eben nicht */ }
  }
  /** Fehler wegen fehlender Verbindung (nicht: Server sagt nein)? */
  const isOffline = e => !navigator.onLine || !(e && e.status);
  let netDown = false; // letzter Abruf ging mangels Verbindung nicht (auch wenn der Browser „online“ meint)
  /** „Offline · Stand Sa 13:23“ (in Teilen, damit die Übersetzung greift). */
  function offNote(at, cls){
    const d = dateOfMs(at), n = eln('p', 'off-note' + (cls ? ' ' + cls : ''));
    n.append(eln('span', null, T('Offline · Stand')), ' ', eln('span', null, SHORT[d] || ''), ' ' + clk(hm(at)));
    return n;
  }
  /** Nach erfolgreichem Abruf: Infos sichern; ohne angemeldete Person alles vergessen. */
  function offlineSaved(infos){ if (!backend.myPeople().length) { clearOffline(); return; } if (infos) saveOffline('infos', infos); }
  /** Erster Abruf ging nicht: gesicherte Infos zeigen (Mitteilungen, Essen, Programm). */
  function offlineInfos(){ const c = offline().infos; if (c && c.data && !INFOS.meldungen.length) { applyInfos(c.data); return c.at; } return 0; }
  /** Leiste oben, solange das Gerät offline ist; mit Verbindung sofort neu laden. */
  function syncOffBar(err){
    if (err !== undefined) netDown = !!err && isOffline(err);
    let bar = $('offbar');
    if (navigator.onLine && !netDown) { if (bar) bar.remove(); return; }
    if (!bar) { bar = eln('div', 'offbar'); bar.id = 'offbar'; bar.setAttribute('role', 'status'); document.body.prepend(bar); }
    const o = offline(), at = Math.max(o.infos ? o.infos.at : 0, o.plan ? o.plan.at : 0, cachedAt || 0);
    bar.replaceChildren();
    if (at) bar.append(offNote(at)); else bar.append(eln('p', 'off-note', T('Offline')));
    bar.append(eln('span', 'off-sub', T('Ändern geht erst wieder mit Verbindung.')));
  }
  window.addEventListener('offline', () => syncOffBar());
  window.addEventListener('cv-people', () => { const o = pruneOffline(); if (o) { try { ls.set(KEY_OFF, JSON.stringify(o)); } catch (_) {} } planData = Object.fromEntries(Object.entries(planData).filter(([id]) => backend.myPeople().some(p => p.id === id))); });
  window.addEventListener('cv-gone', clearOffline); // Con archiviert oder gelöscht
  window.addEventListener('online', () => { syncOffBar(); if (!busy) { lastJson = ''; refresh(); } if ($('planmodal').open) loadPlan(); });

