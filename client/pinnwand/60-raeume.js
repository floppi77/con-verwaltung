// Raumübersicht (je Raum die Tische als Kacheln, Zeitregler) und Tischansicht (?tisch=<id>, auch von der Kachel aus).
// Teil der Pinnwand – zusammengefügt von tools/pinnwand-bauen.mjs zu public/pinnwand.js (ein Block, gemeinsamer Gültigkeitsbereich).
  // Nur mit Tischliste (Spielräume & Tische › Tische) und eingeschaltetem Feld „Tisch“.
  function roomsUsable(){ return FIELDS.spot === true && SPOTS.length > 0; } // Funktion: wird schon beim Start aus dem Kern aufgerufen
  let roDay = '', roMin = 0, roSpot = '';
  // Raumplan (für Fortgeschrittene): Plan oder Kacheln – gemerkt auf diesem Gerät
  let roView = ls.get(KP + 'roView') === 'tiles' ? 'tiles' : 'plan';
  // Pläne, deren Bild nicht lädt (Plan inzwischen ersetzt oder entfernt, Seite schon lange offen): dann stehen die Tische als Kacheln da statt auf leerem Grund
  const planBad = new Set(), planKey = p => p.id + '.' + p.planRev;
  const roDate = k => (CON_DAYS.find(d => d.key === k) || {}).date || localDate();
  const clockOf = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const roMs = () => berlinMs(roDate(roDay), clockOf(roMin));
  /** Partien an einem Tisch (ohne Dauerspiele), zeitlich sortiert. */
  const spotGames = name => tables.filter(t => t.tisch === name && !t.dauer && !t.mittag).sort((a, b) => a.startMs - b.startMs);
  /** Zustand einer Kachel zur gewählten Zeit: läuft (Partie zu dieser Zeit), bald (beginnt in den nächsten 30 Min.), frei. */
  function spotState(name, at){
    const list = spotGames(name);
    const cur = list.find(t => t.startMs <= at && at < endOf(t)) || list.find(t => at <= t.startMs && t.startMs < at + 30 * 60000);
    const next = list.find(t => t.startMs >= at + (cur ? 0 : 30 * 60000) && t !== cur);
    return { cur, next, full: !!cur && cur.anzahl >= cur.maxSpieler };
  }
  const freeTxt = t => { const n = t.maxSpieler - t.anzahl; return n > 0 ? (n === 1 ? T('1 Platz frei') : tf('{*} Plätze frei', n)) : T('voll'); };
  const nowSlot = () => { const p = berlinParts(Date.now()); return Math.floor((+p.hour * 60 + +p.minute) / 30) * 30; };
  function syncRoomsChip(){ const c = $('f-rooms'); if (c) c.hidden = !roomsUsable(); }

  function openRooms(){
    if (!roomsUsable()) return;
    if (!roDay || !dayKeys.includes(roDay)) {
      const today = dayKeys.includes(todayKey) ? todayKey : '';
      roDay = today || (dayKeys.includes(active) ? active : dayKeys[0]); roMin = today ? nowSlot() : 14 * 60;
    }
    planBad.clear(); renderRooms(); $('roomsmodal').showModal(); $('ro-body').scrollTop = 0;
  }
  $('f-rooms').addEventListener('click', openRooms);
  function stepRooms(d){ roMin = Math.max(0, Math.min(23 * 60 + 30, roMin + d)); renderRooms(); }
  $('ro-prev').addEventListener('click', () => stepRooms(-30));
  $('ro-next').addEventListener('click', () => stepRooms(30));
  $('ro-now').addEventListener('click', () => { if (dayKeys.includes(todayKey)) roDay = todayKey; roMin = nowSlot(); renderRooms(); });

  // Auf Fotos liegen hintere Tische oft sehr dicht beieinander. Nur das Schild
  // anheben, nicht die gespeicherte Tischposition. Eine Linie zeigt auf das Ziel.
  const planSize = new ResizeObserver(entries => {
    for (const { target: box } of entries) {
      const pins = [...box.querySelectorAll('.ro-pin')].map(pin => ({
        pin, x: pin.offsetLeft, y: pin.offsetTop, w: pin.offsetWidth, h: pin.offsetHeight
      })).sort((a, b) => b.y - a.y);
      const placed = [];
      for (const item of pins) {
        const { pin, x, y, w, h } = item;
        let top = y;
        for (const other of placed) {
          if (Math.abs(x - other.x) < (w + other.w) / 2 + 3 && Math.abs(top - other.y) < (h + other.h) / 2 + 3)
            top = other.y - (h + other.h) / 2 - 3;
        }
        if (top < h / 2) top = y;
        pin.classList.toggle('raised', top < y);
        pin.style.setProperty('--y', (y - top) + 'px');
        placed.push({ x, y: top, w, h });
      }
    }
  });

  function renderRooms(){
    planSize.disconnect();
    $('ro-days').replaceChildren(...dayKeys.map(k => {
      const b = eln('button', null, SHORT[k]); b.type = 'button'; b.setAttribute('aria-pressed', String(k === roDay));
      b.addEventListener('click', () => { roDay = k; renderRooms(); }); return b;
    }));
    $('ro-time').textContent = clk(clockOf(roMin));
    $('ro-now').hidden = !dayKeys.includes(todayKey);
    const at = roMs(), now = Date.now(), body = $('ro-body');
    // Gruppen: je Raum (Reihenfolge der Raumliste), dann Tische ohne festen Raum; ohne Feld „Raum“ alle zusammen
    const roomsOn = FIELDS.room !== false && ROOMS.length > 0, known = new Set(ROOMS.map(([v]) => v));
    const groups = roomsOn
      ? [...ROOMS.map(([v]) => [v, SPOTS.filter(s => s.room === v)]), ['', SPOTS.filter(s => !s.room || !known.has(s.room))]]
      : [['', SPOTS.slice()]];
    const out = [];
    const tileOf = s => {
      const st = spotState(s.name, at), cur = st.cur, kind = cur ? (st.full ? 'full' : 'open') : 'free';
      const tile = eln('button', 'ro-tile ' + kind); tile.type = 'button';
      const name = eln('b', null); name.append(symOf(kind), noTr(eln('span', null, spotLabel(s.name)))); tile.append(name);
      if (cur) {
        const running = cur.startMs <= now && now < endOf(cur);
        const when = cur.startMs > at ? tf('ab {*}', cur.uhrzeit) : running ? T('läuft gerade') : tf('bis {*}', hm(endOf(cur)));
        tile.append(noTr(eln('span', 'ro-game', cur.spiel)), eln('small', null, tf('{*} · {*}', when, freeTxt(cur))));
      } else {
        const nx = st.next && st.next.tag === roDay ? tf('frei bis {*}', st.next.uhrzeit) : T('frei');
        tile.append(eln('span', 'ro-game', nx));
      }
      const say = cur ? tf('{*}, {*}', cur.spiel, freeTxt(cur)) : T('frei');
      tile.setAttribute('aria-label', tf('{*}: {*}', spotLabel(s.name), say));
      tile.addEventListener('click', () => openSpot(s.id));
      return tile;
    };
    // Raumplan: Bild des Raums, darauf die platzierten Tische als Punkte in den Farben der Kacheln
    const planOf = room => FIELDS.roomPlan === true && roomsOn && room ? ROOM_LIST.find(r => r.name === room && r.id && r.planRev && !planBad.has(planKey(r))) : null;
    const anyPlan = groups.some(([room, spots]) => spots.length && planOf(room));
    if (anyPlan) {
      const seg = eln('div', 'segbtn small ro-view'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', T('Ansicht'));
      [['plan', T('Plan')], ['tiles', T('Kacheln')]].forEach(([v, t]) => {
        const b = eln('button', null, t); b.type = 'button'; b.setAttribute('aria-pressed', String(roView === v));
        b.addEventListener('click', () => { roView = v; ls.set(KP + 'roView', v); renderRooms(); }); seg.append(b);
      });
      out.push(seg);
    }
    const noPlan = []; // Plan-Ansicht: Räume ohne Plan nicht als Kacheln dazwischen, sondern unten als kurze Liste zum Antippen
    for (const [room, spots] of groups) {
      if (!spots.length) continue;
      if (anyPlan && roView === 'plan' && !planOf(room)) { noPlan.push([roomsOn ? (room || T('Ohne festen Raum')) : T('Tische'), spots]); continue; }
      const h = roomsOn ? (room || T('Ohne festen Raum')) : T('Tische');
      const p = roView === 'plan' ? planOf(room) : null, placed = p ? spots.filter(s => s.x != null && s.y != null) : [];
      // je Raum ein Abschnitt: der Raumname läuft beim Scrollen mit, solange man in diesem Raum ist
      const sec = eln('section', 'ro-room'); out.push(sec);
      sec.append(roomsOn && room ? noTr(eln('h3', 'ro-h', h)) : eln('h3', 'ro-h', h)); // Raumname der Orga: nicht übersetzen
      if (p && placed.length) {
        const box = eln('div', 'ro-plan'); box.style.aspectRatio = p.planW + ' / ' + p.planH;
        const img = eln('img'); img.src = '/api/c/' + SLUG + '/raumplan/' + p.id + '?v=' + p.planRev; img.alt = tf('Raumplan {*}', room); img.loading = 'lazy'; img.decoding = 'async';
        img.addEventListener('error', () => { planBad.add(planKey(p)); call('getEventInfo').then(applyEventInfo).catch(() => {}).then(() => { if ($('roomsmodal').open) renderRooms(); }); });
        box.append(img);
        for (const s of placed) {
          const t = tileOf(s), kind = t.className.replace('ro-tile ', ''), pin = eln('button', 'ro-pin ' + kind); pin.type = 'button';
          pin.append(symOf(kind), noTr(eln('b', null, s.name)));
          pin.style.left = s.x * 100 + '%'; pin.style.top = s.y * 100 + '%';
          pin.setAttribute('aria-label', t.getAttribute('aria-label')); pin.title = t.getAttribute('aria-label');
          pin.addEventListener('click', () => openSpot(s.id));
          box.append(pin);
        }
        planSize.observe(box);
        sec.append(box);
      }
      const rest = p && placed.length ? spots.filter(s => !placed.includes(s)) : spots;
      if (rest.length) { const grid = eln('div', 'ro-grid'); rest.forEach(s => grid.append(tileOf(s))); sec.append(grid); }
    }
    for (const [h, spots] of noPlan) {
      const sec = eln('section', 'ro-room'); out.push(sec);
      const head = eln('h3', 'ro-h'); head.append(noTr(eln('span', null, h)), eln('small', 'muted', T(' · ohne Raumplan'))); sec.append(head);
      const row = eln('div', 'ro-chips');
      for (const s of spots) {
        const t = tileOf(s), kind = t.className.replace('ro-tile ', ''), c = eln('button', 'ro-chip ' + kind); c.type = 'button';
        const st = spotState(s.name, at);
        c.append(symOf(kind), noTr(eln('b', null, spotLabel(s.name))), st.cur ? noTr(eln('span', null, st.cur.spiel)) : eln('span', null, T('frei')));
        c.setAttribute('aria-label', t.getAttribute('aria-label'));
        c.addEventListener('click', () => openSpot(s.id));
        row.append(c);
      }
      sec.append(row);
    }
    if (noPlan.length) {
      const sw = eln('button', 'link', T('Alle als Kacheln zeigen')); sw.type = 'button';
      sw.addEventListener('click', () => { roView = 'tiles'; ls.set(KP + 'roView', 'tiles'); renderRooms(); });
      const np = eln('p', 'ro-noplan'); np.append(sw); out.push(np);
    }
    const leg = eln('p', 'ro-legend');
    leg.append(symOf('free'), T(' Grün: frei · '), symOf('open'), T(' Gelb: Partie mit freien Plätzen · '), symOf('full'), T(' Grau: voll. Antippen zeigt den Tisch.'));
    out.push(leg);
    body.replaceChildren(...out);
  }

  /** Zustand auch ohne Farbe erkennbar (Farbfehlsichtigkeit): leerer, halber, voller Kreis. */
  function symOf(kind){ const s = eln('span', 'ro-sym', {free: '○', open: '◐', full: '●'}[kind] || ''); s.setAttribute('aria-hidden', 'true'); return s; }

  /** Tischansicht: läuft gerade, als Nächstes, später – mit „Ansehen“ und „Tisch hier eröffnen“. */
  function openSpot(id){
    const s = SPOTS.find(x => x.id === id);
    if (!s) { toast(T('Diesen Tisch gibt es nicht mehr.'), true); return; }
    roSpot = id; renderSpot(); if (!$('spotmodal').open) $('spotmodal').showModal();
  }
  function renderSpot(){
    const s = SPOTS.find(x => x.id === roSpot); if (!s) { $('spotmodal').close(); return; }
    $('spot-h').textContent = spotLabel(s.name);
    const sub = [FIELDS.room !== false ? s.room : '', s.hint].filter(Boolean).join(' · ');
    $('spot-sub').textContent = sub; $('spot-sub').hidden = !sub;
    const now = Date.now(), list = spotGames(s.name).filter(t => endOf(t) > now);
    const body = $('spot-body'), out = [];
    if (!list.length) out.push(eln('p', 'muted', T('Hier ist gerade nichts geplant – der Tisch ist frei.')));
    list.slice(0, 6).forEach((t, i) => {
      const running = t.startMs <= now;
      const lbl = running ? T('Läuft gerade') : i === 0 || (i === 1 && list[0].startMs <= now) ? T('Als Nächstes') : T('Später');
      const row = eln('div', 'spot-row');
      const info = eln('div', 'grow');
      const when = eln('small', 'muted'); when.append(eln('span', null, lbl), ' · ', eln('span', null, SHORT[t.tag]), ' ' + clk(t.uhrzeit + '–' + hm(endOf(t))));
      info.append(when, noTr(eln('b', null, t.spiel)), eln('div', 'muted', freeTxt(t)));
      // „Mitspielen“ gleich hier – derselbe Dialog wie auf der Karte (Name, PIN, Überschneidungen); danach zeichnet die Tischansicht neu
      const canJoin = t.status !== 'geschlossen' && !conOver && !signupLater() && free(t) > 0 && !t.teilnehmer.some(p => p.me) && !(t.warteliste || []).some(p => p.me);
      const acts = eln('div', 'spot-acts');
      if (canJoin) acts.append(btnN(T('Mitspielen'), 'btn-primary btn-sm', () => openJoin(t), 'plus'));
      acts.append(btnN(T('Ansehen'), 'btn-sm', () => { $('spotmodal').close(); if ($('roomsmodal').open) $('roomsmodal').close(); focusTable(t.id); }));
      row.append(info, acts);
      out.push(row);
    });
    body.replaceChildren(...out);
  }
  $('spot-open').addEventListener('click', () => {
    const s = SPOTS.find(x => x.id === roSpot); if (!s) return;
    // Zeit: die gewählte Zeit der Raumübersicht, sonst die nächste halbe Stunde
    const fromRooms = $('roomsmodal').open, day = fromRooms ? roDay : (dayKeys.includes(todayKey) ? todayKey : active);
    const min = fromRooms ? roMin : Math.min(23 * 60 + 30, nowSlot() + 30);
    $('spotmodal').close(); if (fromRooms) $('roomsmodal').close();
    openNew(); if (!$('modal').open) return;
    setRadio('tag', day); $('uhrzeit').value = clockOf(min); syncQuick();
    if (FIELDS.room !== false && s.room) { ensureRoom(s.room); setRadio('raum', s.room); }
    fillSpots(s.name); syncClash();
  });
  $('spot-link').addEventListener('click', async () => {
    const s = SPOTS.find(x => x.id === roSpot); if (!s) return;
    const url = location.origin + location.pathname + '?tisch=' + encodeURIComponent(s.id);
    try { await navigator.clipboard.writeText(url); toast(T('Link zum Tisch kopiert.')); } catch (_) { toast(url, false, 8000); }
  });
  /** Tischlink (?tisch=): Die Adresse wird gleich bereinigt, darum merkt sich der Tab den Tisch – bei einer Pinnwand nur für
   *  Angemeldete öffnet die Tischansicht dann nach dem Anmelden, sobald die Tischliste da ist. */
  const KEY_SPOT_LINK = KP + 'spotLink';
  function openSpotLater(id){ try { sessionStorage.setItem(KEY_SPOT_LINK, id); } catch (_) {} pendingSpotLink(); }
  function pendingSpotLink(){
    let id = ''; try { id = sessionStorage.getItem(KEY_SPOT_LINK) || ''; } catch (_) {}
    if (!id || !SPOTS.length || document.body.classList.contains('pending')) return; // Tischliste noch nicht geladen
    try { sessionStorage.removeItem(KEY_SPOT_LINK); } catch (_) {}
    openSpot(id);
  }
  /** Pinnwand neu geladen: offene Übersicht bzw. Tischansicht mitziehen. */
  function roomsBoardChanged(){ syncRoomsChip(); if ($('roomsmodal').open) renderRooms(); if ($('spotmodal').open) renderSpot(); pendingSpotLink(); }
