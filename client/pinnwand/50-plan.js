// „Mein Plan“: Zeitleiste der eigenen Termine (Partien, Warteliste, Essen, Programm, eigene Termine) und Kalender-Abo.
// Teil der Pinnwand – zusammengefügt von tools/pinnwand-bauen.mjs zu public/pinnwand.js (ein Block, gemeinsamer Gültigkeitsbereich).
  // Eigene Termine liegen nur auf diesem Gerät (localStorage), nie auf dem Server – und stehen daher nicht im Kalender-Abo.
  const KEY_OWN = KP + 'ownEvents', KEY_PLAN_OPTS = KP + 'planOpts', KEY_PLAN_WHO = KP + 'planWho', calFeedKey = id => KP + 'calFeed.' + id;
  let planData = {}, planErr = '', planLoading = false, planTick = 0, planAdd = null, planReload = 0, planOffAt = 0;
  const planOpts = () => Object.assign({meal: true, prog: true, past: false}, readJson(KEY_PLAN_OPTS, {}));
  const hm = ms => { const p = berlinParts(ms); return p.hour + ':' + p.minute; };
  const dateOfMs = ms => { const p = berlinParts(ms); return p.year + '-' + p.month + '-' + p.day; };
  const ownEvents = () => (Array.isArray(readJson(KEY_OWN, [])) ? readJson(KEY_OWN, []) : []).filter(e => e && e.id && e.title && Number(e.startMs));
  const saveOwn = list => ls.set(KEY_OWN, JSON.stringify(list));
  const KIND = {host: 'Du leitest', player: 'Du spielst mit', wait: 'Warteliste', meal: 'Essen', programm: 'Programm', own: 'Eigener Termin'};
  const KIND_IC = {host: '🎲', player: '🎲', wait: '⏳', meal: '🍽️', programm: '📅', own: '📝'};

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
      else planErr = e.message || 'Der Plan ließ sich nicht laden.';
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
  function planBoardChanged(){ if (!$('planmodal').open) return; clearTimeout(planReload); planReload = setTimeout(loadPlan, 1200); }

  function nextBox(items){
    // Lange Dauerspiele (über mehrere Tage) überspringen – sonst stünde tagelang dasselbe oben
    const now = Date.now(), soon = items.filter(i => i.endMs > now && !i.multiDay && i.endMs - i.startMs <= 12 * 3600e3);
    const n = soon.find(i => i.kind !== 'meal') || soon[0];
    const box = el('div', 'pl-next'); box.id = 'pl-next';
    if (!n) { box.append(el('b', null, 'Keine Termine mehr')); box.append(el('span', 'help', 'Neue Partien und Programmpunkte erscheinen hier automatisch.')); return box; }
    const m = Math.round((n.startMs - now) / 60000);
    box.append(el('span', 'help', 'Als Nächstes'));
    const b = el('b'); b.append(KIND_IC[n.kind] + ' ', n.kind === 'meal' ? el('span', null, n.title) : noTr(el('span', null, n.title))); box.append(b);
    const line = el('div');
    line.append(el('span', 'cd', m <= 0 ? 'läuft seit ' + fmtDur(-m) : 'in ' + fmtDur(m)), ' · ', el('span', null, DAYS[dateOfMs(n.startMs)]), ', ', el('span', null, hm(n.startMs) + ' Uhr'));
    if (n.room) line.append(' · ', noTr(el('span', null, n.room)));
    box.append(line);
    return box;
  }
  function renderNextOnly(){ const old = document.getElementById('pl-next'); if (old) old.replaceWith(nextBox(planItems())); }

  function itemRow(i){
    const now = Date.now(), r = el('div', 'pl-item' + (i.kind === 'wait' ? ' wait' : '') + (i.endMs <= now ? ' past' : ''));
    const multi = i.multiDay || dateOfMs(i.endMs - 1) !== dateOfMs(i.startMs);
    // Mahlzeit zu einer Uhrzeit (Essensplan „zu einer Uhrzeit“): nur der Beginn, kein erfundenes Ende
    const t = el('span', 't', i.point ? hm(i.startMs) : hm(i.startMs) + '–' + hm(i.endMs));
    if (multi) { t.append(el('br'), el('small', null, 'bis ' + DAYS[dateOfMs(i.endMs)])); }
    r.append(t);
    const w = el('div', 'w'), tag = el('span', 'pl-tag' + (i.kind === 'wait' ? ' wait' : ''), KIND[i.kind]);
    let title;
    if (i.tableId && tables.some(t => t.id === i.tableId)) { title = el('button', 'link'); title.type = 'button'; title.append(noTr(el('span', null, i.title))); title.addEventListener('click', () => { $('planmodal').close(); focusTable(i.tableId); }); }
    else title = i.kind === 'meal' ? el('b', null, i.title) : noTr(el('b', null, i.title)); // Mahlzeiten sind feste Begriffe (übersetzen), alles andere Eingaben
    r.append(tag); w.append(KIND_IC[i.kind] + ' ', title);
    const sub = [];
    if (i.room) sub.push(noTr(el('span', null, i.room)));
    if (i.names && i.names.length && backend.myPeople().length > 1) sub.push(noTr(el('span', null, i.names.join(', '))));
    if (i.note) sub.push(noTr(el('span', null, i.note)));
    if (sub.length) { const s = el('small'); sub.forEach((x, k) => { if (k) s.append(' · '); s.append(x); }); w.append(s); }
    r.append(w);
    if (i.kind === 'own') {
      const x = el('button', 'x'); x.type = 'button'; x.setAttribute('aria-label', 'Eigenen Termin löschen'); x.append(icon('x'));
      x.addEventListener('click', () => { saveOwn(ownEvents().filter(e => e.id !== i.ownId)); renderPlan(); toast('Termin gelöscht.'); });
      r.append(x);
    } else r.append(el('span'));
    return r;
  }

  function ownForm(){
    const sec = el('section', 'inf-sec');
    sec.append(el('h3', null, 'Eigener Termin'));
    if (!planAdd) {
      sec.append(el('p', 'help', 'Zum Beispiel Abreise, Treffen oder Pause. Eigene Termine bleiben nur auf diesem Gerät und stehen nicht im Kalender-Abo.'));
      sec.append(btn('Termin hinzufügen', 'btn-soft btn-sm', () => { planAdd = {}; renderPlan(); const f = document.getElementById('pl-own-t'); if (f) f.focus(); }, 'plus'));
      return sec;
    }
    if (planAdd.node) return planAdd.node; // angefangene Eingaben bei Live-Updates behalten
    const f = el('div', 'pl-form'), err = el('div', 'err');
    const t = el('input'); t.id = 'pl-own-t'; t.maxLength = 80; t.placeholder = 'Was? (z. B. Abreise)'; t.setAttribute('aria-label', 'Was?');
    const days = CON_DAYS.filter(d => d.date).map(d => d.date), day = el('select'); day.setAttribute('aria-label', 'Tag');
    days.forEach(d => day.append(new Option(DAYS[d] + ', ' + fmtDate(d), d))); if (days.includes(localDate())) day.value = localDate();
    const from = el('input'); from.type = 'time'; from.setAttribute('aria-label', 'Von');
    const to = el('input'); to.type = 'time'; to.setAttribute('aria-label', 'Bis (optional)');
    const room = el('input'); room.maxLength = 60; room.placeholder = 'Wo? (optional)'; room.setAttribute('aria-label', 'Wo?');
    f.append(t, day, from, to, room);
    const save = btn('Speichern', 'btn-primary btn-sm', () => {
      err.textContent = '';
      if (!t.value.trim()) { err.textContent = 'Bitte eingeben, was ansteht.'; t.focus(); return; }
      if (!day.value || !/^\d{2}:\d{2}$/.test(from.value)) { err.textContent = 'Bitte Tag und Uhrzeit wählen.'; from.focus(); return; }
      const s = berlinMs(day.value, from.value);
      const point = !/^\d{2}:\d{2}$/.test(to.value); // ohne „bis“: Zeitpunkt (intern 30 Minuten)
      let e = point ? s + 30 * 60e3 : berlinMs(day.value, to.value);
      if (e <= s) e += 24 * 3600e3; // über Mitternacht
      const list = ownEvents(); if (list.length >= 50) { err.textContent = 'Es sind schon 50 eigene Termine gespeichert. Bitte zuerst alte löschen.'; return; }
      list.push({id: Math.random().toString(36).slice(2, 10), title: t.value.trim().slice(0, 80), startMs: s, endMs: e, room: room.value.trim().slice(0, 60), ...(point ? {point: true} : {})});
      saveOwn(list); planAdd = null; renderPlan(); toast('Termin gespeichert (nur auf diesem Gerät).');
    }, 'check');
    const cancel = btn('Abbrechen', 'btn-ghost btn-sm', () => { planAdd = null; renderPlan(); });
    const row = el('div', 'pl-cal'); const rr = el('div', 'row'); rr.append(save, cancel); row.append(rr);
    sec.append(f, err, row);
    planAdd.node = sec;
    return sec;
  }

  function calendarSection(){
    const sec = el('section', 'inf-sec pl-cal'), mine = backend.myPeople(), who = planWho();
    sec.append(el('h3', null, 'Im Kalender abonnieren'));
    if (!mine.length) { sec.append(el('p', 'help', 'Melde dich auf der Pinnwand an (Name und PIN bzw. Konto) – dann kannst du deinen Plan als Kalender abonnieren.')); return sec; }
    sec.append(el('p', 'help', 'Dein Handy-Kalender holt sich Partien, Warteliste, Essen und Programm selbst und bleibt aktuell. Der Link ist geheim – nicht weitergeben. Eigene Termine stehen nicht darin.'));
    for (const p of mine) {
      if (who !== 'all' && who !== p.id) continue;
      const box = el('div', 'pl-calbox');
      if (mine.length > 1) box.append(noTr(el('b', null, p.name)));
      const saved = ls.get(calFeedKey(p.id)), has = !!((planData[p.id] || {}).calendar);
      const url = saved ? location.origin + saved : '';
      const row = el('div', 'row');
      if (has && url) {
        const inp = el('input'); inp.readOnly = true; inp.value = url; inp.setAttribute('aria-label', 'Kalender-Link'); inp.addEventListener('focus', () => inp.select());
        box.append(inp);
        if (isApple) { const open = el('a', 'btn btn-primary btn-sm'); open.href = url.replace(/^https?:/, 'webcal:'); open.append(icon('cal'), 'Im Kalender öffnen'); row.append(open); }
        row.append(btn('Link kopieren', isApple ? 'btn-soft btn-sm' : 'btn-primary btn-sm', async () => { try { await navigator.clipboard.writeText(url); toast('Link kopiert – im Kalender als Abo hinzufügen.'); } catch (_) { inp.select(); } }));
        if (!isApple) box.append(el('p', 'help', 'Google Kalender: am Computer unter „Weitere Kalender“ › „Per URL“ den Link einfügen – danach erscheint er auch auf dem Handy.'));
      }
      if (has) { // Rückmeldung: hat der Kalender schon abgeholt? (Daran hängt auch, ob die Knöpfe „In den Kalender“ verschwinden.)
        const got = (planData[p.id].calendar || {}).fetchedMs;
        const ago = Date.now() - got, min = Math.max(1, Math.round(ago / 60e3)), hrs = Math.round(ago / 3600e3), days = Math.round(ago / 864e5);
        // ganze Sätze je Fall (so übersetzbar)
        const when = min < 60 ? (min === 1 ? 'vor einer Minute' : 'vor ' + min + ' Minuten') : hrs < 36 ? (hrs === 1 ? 'vor einer Stunde' : 'vor ' + hrs + ' Stunden') : 'vor ' + days + ' Tagen';
        box.append(el('p', 'help', !got ? 'Dein Kalender hat das Abo noch nicht abgeholt. Kalender holen neue Abos meist innerhalb weniger Minuten bis Stunden ab.'
          : ago >= CALSUB_FRESH ? 'Dein Kalender hat das Abo zuletzt ' + when + ' abgeholt. Ist es dort noch eingerichtet?'
          : '✓ Dein Kalender hat das Abo zuletzt ' + when + ' abgeholt. Die Knöpfe „In den Kalender“ an deinen Partien entfallen deshalb.'));
      }
      if (has && !url) box.append(el('p', 'help', 'Für diese Person gibt es schon ein Abo (von einem anderen Gerät). Den Link kennt nur das Gerät, das ihn erzeugt hat – hier einen neuen erzeugen macht den alten ungültig.'));
      const make = btn(has ? 'Neuen Link erzeugen' : 'Kalender-Link erzeugen', has ? 'btn-ghost btn-sm' : 'btn-primary btn-sm', async () => {
        if (has && !(await confirmDialog('Neuen Link erzeugen?', 'Der bisherige Link hört auf zu funktionieren – auch in Kalendern, die ihn schon abonniert haben.', 'Neuen Link erzeugen'))) return;
        make.disabled = true;
        try { const r = await backend.calendarKey(p.id); ls.set(calFeedKey(p.id), r.path); (planData[p.id] = planData[p.id] || {items: []}).calendar = {createdMs: Date.now()}; renderPlan(); toast('Kalender-Link ist bereit.'); }
        catch (e) { toast(e.message, true); } finally { make.disabled = false; }
      }, has ? 'refresh' : 'cal');
      row.append(make);
      if (has) {
        const off = btn('Abo beenden', 'btn-ghost btn-sm', async () => {
          if (!(await confirmDialog('Kalender-Abo beenden?', 'Der Link hört auf zu funktionieren; der Kalender zeigt die Termine nicht mehr.', 'Abo beenden', true))) return;
          off.disabled = true;
          try { await backend.calendarOff(p.id); localStorage.removeItem(calFeedKey(p.id)); planData[p.id].calendar = null; renderPlan(); toast('Abo beendet.'); }
          catch (e) { toast(e.message, true); } finally { off.disabled = false; }
        });
        row.append(off);
      }
      box.append(row); sec.append(box);
    }
    return sec;
  }

  function renderPlan(){ keepFocus($('plan-body'), drawPlan); }
  function drawPlan(){
    const body = $('plan-body'), mine = backend.myPeople(), o = planOpts();
    body.replaceChildren();
    if (planOffAt) body.append(offNote(planOffAt, 'pl-off'));
    // Wer: Anna / Ben / alle
    if (mine.length > 1) {
      const w = el('div', 'pl-who'), who = planWho();
      [...mine.map(p => [p.id, p.name, true]), ['all', 'Alle', false]].forEach(([id, label, name]) => {
        const b = el('button', 'chip'); b.type = 'button'; b.setAttribute('aria-pressed', String(who === id)); b.append(name ? noTr(el('span', null, label)) : label);
        b.addEventListener('click', () => { ls.set(KEY_PLAN_WHO, id); renderPlan(); }); w.append(b);
      });
      body.append(w);
    }
    if (!mine.length) body.append(el('p', 'help', 'Deine Partien siehst du hier, sobald du dich auf der Pinnwand angemeldet hast (z. B. beim Mitspielen). Programm und eigene Termine gehen schon jetzt.'));
    if (planErr) { const e = el('div', 'warn'); e.setAttribute('role', 'alert'); e.append(el('p', null, planErr)); e.append(btn('Neu laden', 'btn-soft btn-sm', loadPlan, 'refresh')); body.append(e); }
    const items = planItems();
    body.append(nextBox(items));
    // Was zeigen (gilt für dieses Gerät)
    const opts = el('div', 'pl-opts');
    [['meal', 'Essen', modOn('essen')], ['prog', 'Programm', true], ['past', 'Vergangenes', true]].forEach(([k, label, on]) => {
      if (!on) return;
      const l = el('label'), c = el('input'); c.type = 'checkbox'; c.checked = !!o[k];
      c.addEventListener('change', () => { ls.set(KEY_PLAN_OPTS, JSON.stringify({...planOpts(), [k]: c.checked})); renderPlan(); });
      l.append(c, label); opts.append(l);
    });
    body.append(opts);
    // Zeitleiste je Tag
    const today = localDate(), byDay = new Map();
    items.forEach(i => { const d = dateOfMs(i.startMs); if (!o.past && d < today && i.endMs <= Date.now()) return; if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(i); });
    if (planLoading && !Object.keys(planData).length && mine.length) body.append(el('p', 'help', 'Lädt …'));
    else if (!byDay.size) body.append(el('p', 'help', 'Noch keine Termine. Spiel irgendwo mit oder eröffne einen Tisch – dann steht er hier.'));
    [...byDay.keys()].sort().forEach(d => {
      const sec = el('section', 'pl-day');
      const h = el('h4'); if (d === today) h.append(el('span', null, 'Heute'), ' · '); h.append(el('span', null, DAYS[d] + ', ' + fmtDate(d))); sec.append(h);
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
    const s = el('section', 'inf-sec'); s.append(el('h3', null, 'Programm'));
    if (!list.length) { s.append(el('p', 'help', 'Das Programm ist vorbei.')); return s; }
    let last = '';
    list.forEach(p => {
      if (p.day !== last) { last = p.day; const h = el('h4'); if (p.day === today) h.append(el('span', null, 'Heute'), ' · '); h.append(el('span', null, DAYS[p.day] + ', ' + fmtDate(p.day))); s.append(h); }
      const r = el('div', 'prog-row');
      r.append(el('b', null, p.point ? hm(p.startMs) : hm(p.startMs) + '–' + hm(p.endMs)));
      const t = el('span'); t.append(noTr(el('span', null, p.title))); if (p.room) t.append(' · ', noTr(el('span', null, p.room))); r.append(t);
      if (p.note) r.append(noTr(el('small', null, p.note)));
      s.append(r);
    });
    return s;
  }

  /* ---------- Offline (Plan 4): eigener Plan und Infos bleiben auf dem Gerät ----------
   * Gespeichert wird nur, was die Pinnwand ohnehin zeigt (eigene Partien mit Mitspielenden, Mitteilungen, Essenszeiten, Programm) –
   * und nur, solange hier jemand angemeldet ist. Weg beim Abmelden der letzten Person und spätestens 14 Tage nach dem Ende der Con.
   * Die Seite selbst hält der Service Worker bereit (sw.js); die Verwaltung gibt es nie offline. */
  const KEY_OFF = KP + 'offline', OFF_KEEP_MS = 14 * 864e5;
  const offUntil = () => { const last = CON_DAYS.length ? CON_DAYS[CON_DAYS.length - 1].date : ''; return (last ? berlinMs(last, '23:59') : Date.now()) + OFF_KEEP_MS; };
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
    const d = dateOfMs(at), n = el('p', 'off-note' + (cls ? ' ' + cls : ''));
    n.append(el('span', null, 'Offline · Stand'), ' ', el('span', null, SHORT[d] || ''), ' ' + hm(at));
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
    if (!bar) { bar = el('div', 'offbar'); bar.id = 'offbar'; bar.setAttribute('role', 'status'); document.body.prepend(bar); }
    const o = offline(), at = Math.max(o.infos ? o.infos.at : 0, o.plan ? o.plan.at : 0, cachedAt || 0);
    bar.replaceChildren();
    if (at) bar.append(offNote(at)); else bar.append(el('p', 'off-note', 'Offline'));
    bar.append(el('span', 'off-sub', 'Ändern geht erst wieder mit Verbindung.'));
  }
  window.addEventListener('offline', () => syncOffBar());
  window.addEventListener('cv-people', () => { const o = pruneOffline(); if (o) { try { ls.set(KEY_OFF, JSON.stringify(o)); } catch (_) {} } planData = Object.fromEntries(Object.entries(planData).filter(([id]) => backend.myPeople().some(p => p.id === id))); });
  window.addEventListener('cv-gone', clearOffline); // Con archiviert oder gelöscht
  window.addEventListener('online', () => { syncOffBar(); if (!busy) { lastJson = ''; refresh(); } if ($('planmodal').open) loadPlan(); });

