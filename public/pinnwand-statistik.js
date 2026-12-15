// ERZEUGT aus client/pinnwand/ mit tools/pinnwand-bauen.mjs – nicht von Hand ändern.
(() => {
  'use strict';
// Modul „Statistik“: Auswertung der Partien (Überblick, Spiele, Personen).
// Modul der Pinnwand mit fester Schnittstelle: sieht nur ctx (siehe CTX in 90-start.js), meldet sich bei PinnwandModul an.
// Quelle für public/pinnwand-<datei>.js (tools/pinnwand-bauen.mjs); geladen nur, wenn das Modul an ist und der Zugang bestätigt.
PinnwandModul.registrieren('statistik', ctx => {
  const { $, icon, toast, norm, isQuizName, DAYS, SHORT, call, auth, refresh, updateGameList, noTr, T, tf, pluralT } = ctx;
  // Umgestellt (Weg 1): Text der App geht durch T()/tf()/pluralT(), Spiel- und Personennamen werden nie übersetzt. Was hier entsteht, trägt translate="no".
  const el = (tag, cls, txt) => noTr(ctx.el(tag, cls, txt)), btn = (label, cls, onClick, ic) => noTr(ctx.btn(label, cls, onClick, ic)), plural = pluralT;
  /* ---------- Statistik ---------- */
  const ST_VIEWS = [['overview','Überblick'], ['games','Spiele'], ['people','Personen']].map(([k, l]) => [k, T(l)]); // i18n-ok: wird hier übersetzt
  let stAgg = null, stats = null, statsLoading = false, stView = 'overview', stDay = 'all', stPlanned = false, stQuery = '';
  const stOpen = new Set();
  const fmtDay = ms => { const d = new Date(ms); return (window.CV?.lang === 'en' ? ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'] : ['So','Mo','Di','Mi','Do','Fr','Sa'])[new Date(d.toLocaleString('en-US', {timeZone:'Europe/Berlin'})).getDay()] + ' ' + d.toLocaleDateString((window.CV?.locale || 'de-DE'), {timeZone:'Europe/Berlin', day:'2-digit', month:'2-digit'}); }; // i18n-ok: Wochentage hier per Sprache gewählt
  const fmtTime = ms => new Date(ms).toLocaleTimeString((window.CV?.locale || 'de-DE'), {timeZone:'Europe/Berlin', hour:'2-digit', minute:'2-digit'});
  const inc = (map, k, n = 1) => map.set(k, (map.get(k) || 0) + n);
  const pName = i => stats.people[i].name;

  function openStats(){
    $('statsmodal').showModal(); renderStats(); loadStats(false);
  }
  async function loadStats(manual){
    if (statsLoading) return;
    statsLoading = true; $('stats-refresh').classList.add('loading');
    if (!stats) renderStats();
    try { stats = await call('getStats', auth()); updateGameList(); if (manual) toast(T('Statistik aktualisiert')); }
    catch (e) { toast(tf('Statistik konnte nicht geladen werden: {*}', T(e.message)), true); }
    finally { statsLoading = false; $('stats-refresh').classList.remove('loading'); if ($('statsmodal').open) renderStats(); }
  }
  $('open-stats').addEventListener('click', openStats);

  $('mobile-stats').addEventListener('click', openStats);
  $('stats-refresh').addEventListener('click', () => loadStats(true));

  function segButtons(box, items, current, onPick){
    box.replaceChildren(...items.map(([k, label]) => {
      const b = el('button', null, label); b.type = 'button'; b.setAttribute('aria-pressed', String(k === current));
      b.addEventListener('click', () => onPick(k)); return b;
    }));
  }

  function aggregate(){
    const now = Date.now();
    const inDay = stats.matches.filter(m => m.n > 0 && (stDay === 'all' || m.tag === stDay)).map(m => Object.assign({}, m, {planned: m.startMs > now}));
    const M = inDay.filter(m => stPlanned || !m.planned);
    const games = new Map(), people = new Map(), days = new Map(), rooms = new Map(), hours = new Map(), hosts = new Map();
    const G = i => { if (!games.has(i)) games.set(i, {i, name: stats.games[i].name, count:0, seats:0, players:new Map(), matches:[]}); return games.get(i); };
    const P = i => { if (!people.has(i)) people.set(i, {i, name: pName(i), me: stats.people[i].me, count:0, hosted:0, games:new Map(), matches:[]}); return people.get(i); };
    M.forEach(m => {
      const g = G(m.g); g.count++; g.seats += m.n; g.matches.push(m);
      m.p.forEach(pi => { const p = P(pi); p.count++; p.matches.push(m); inc(p.games, m.g); inc(g.players, pi); });
      inc(days, m.tag); inc(rooms, m.raum || '–'); inc(hours, m.uhrzeit === '24:00' ? '24' : m.uhrzeit.slice(0, 2));
      if (m.host >= 0) inc(hosts, m.host);
    });
    hosts.forEach((n, pi) => { if (people.has(pi)) people.get(pi).hosted = n; });
    // Spielpaare: wer saß wie oft zusammen am Tisch (ohne Kneipenquiz und Runden über 12 Personen).
    const pairs = new Map();
    M.forEach(m => {
      if (m.p.length < 2 || m.n > 12 || isQuizName(stats.games[m.g].name)) return;
      for (let a = 0; a < m.p.length; a++) for (let b = a + 1; b < m.p.length; b++) {
        const x = Math.min(m.p[a], m.p[b]), y = Math.max(m.p[a], m.p[b]);
        inc(pairs, x + '|' + y);
      }
    });
    const ranked = (arr, val, sec) => {
      arr.sort((a, b) => val(b) - val(a) || sec(b) - sec(a) || a.name.localeCompare(b.name, 'de'));
      arr.forEach((x, i) => { x.rank = i && val(arr[i-1]) === val(x) ? arr[i-1].rank : i + 1; });
      return arr;
    };
    return {
      M, plannedCount: inDay.filter(m => m.planned).length,
      games: ranked([...games.values()], x => x.count, x => x.seats),
      people: ranked([...people.values()], x => x.count, x => x.games.size),
      days, rooms, hours, hosts, pairs, seats: M.reduce((s, m) => s + m.n, 0)
    };
  }

  function stEmpty(emoji, title, text, action){
    const e = el('div', 'st-empty'); e.append(el('div', 'big', emoji), el('h3', null, title), el('p', null, text));
    if (action) e.append(action);
    return e;
  }
  function section(title, ...children){ const s = el('section', 'st-sec'); s.append(el('h3', 'st-h', title), ...children); return s; }
  function hbars(entries){
    const max = Math.max(1, ...entries.map(e => e[1])), box = el('div', 'hbars');
    entries.forEach(([label, v]) => {
      const r = el('div', 'hbar'); const tr = el('div', 'track'); const f = el('div'); f.style.width = (100 * v / max) + '%'; tr.append(f);
      r.append(el('span', 'lab', label), tr, el('span', 'v', v)); box.append(r);
    });
    return box;
  }
  const topOf = (arr, val) => { if (!arr.length) return null; const best = val(arr[0]); const all = arr.filter(x => val(x) === best); return {best, names: all.slice(0, 3).map(x => x.name).join(', ') + (all.length > 3 ? ' +' + (all.length - 3) : '')}; };
  function hl(emoji, label, main, sub){
    const d = el('div', 'hl-item'); const t = el('div', 'hl-txt');
    t.append(el('small', null, label), el('b', null, main)); if (sub) t.append(' · ' + sub);
    d.append(el('span', 'hl-emoji', emoji), t); return d;
  }

  function renderStats(){
    segButtons($('st-views'), ST_VIEWS, stView, k => { stView = k; stQuery = ''; renderStats(); $('st-body').scrollTop = 0; });
    segButtons($('st-days'), [['all', T('Alle')], ...ctx.dayKeys.map(k => [k, SHORT[k]])], stDay, k => { stDay = k; renderStats(); });
    const body = $('st-body'); body.replaceChildren();
    if (!stats) {
      if (statsLoading) { const sk = el('div', 'st-sec'); [['100%', 70], ['100%', 120], ['70%', 18], ['100%', 160]].forEach(([w, h]) => { const s = el('div', 'sk'); s.style.width = w; s.style.height = h + 'px'; sk.append(s); }); body.append(sk); }
      else body.append(stEmpty('📊', T('Statistik nicht geladen'), T('Bitte prüfe die Verbindung und versuche es erneut.'), btn(T('Erneut laden'), 'btn-soft', () => loadStats(true), 'refresh')));
      return;
    }
    $('stats-sub').textContent = fmtDay(stats.fromMs) + ' – ' + fmtDay(stats.toMs - 1) + ' · ' + tf('Stand {*}', fmtTime(stats.now));
    const a = aggregate(); stAgg = a;

    // Geplante Partien zählen erst ab Startzeit – optional zuschaltbar.
    if (a.plannedCount || stPlanned) {
      const top = el('div', 'st-top');
      const chip = el('button', 'chip'); chip.type = 'button'; chip.setAttribute('aria-pressed', String(stPlanned));
      chip.append(icon(stPlanned ? 'check' : 'clock'), stPlanned ? T('Geplante Partien mitgezählt') : tf('Geplante mitzählen ({*})', a.plannedCount));
      chip.addEventListener('click', () => { stPlanned = !stPlanned; renderStats(); });
      top.append(chip); body.append(top);
    }
    if (!a.M.length) {
      const onDayTxt = stDay === 'all' ? '' : ' ' + tf('am {*}', DAYS[stDay]);
      body.append(a.plannedCount && !stPlanned
        ? stEmpty('⏳', T('Noch keine Partie gestartet') + onDayTxt, a.plannedCount === 1 ? T('Gezählt wird ab der Startzeit. 1 Partie ist schon geplant.') : tf('Gezählt wird ab der Startzeit. {*} Partien sind schon geplant.', a.plannedCount), btn(T('Geplante anzeigen'), 'btn-soft', () => { stPlanned = true; renderStats(); }, 'clock'))
        : stEmpty('🎲', T('Noch keine Partien') + onDayTxt, T('Sobald Spieltische eröffnet und gespielt werden, erscheint hier die Auswertung.')));
      return;
    }
    if (stView === 'overview') renderOverview(body, a); else renderRanking(body, a, stView);
  }

  function renderOverview(body, a){
    const me = a.people.find(p => p.me);
    if (me) {
      const b = el('button', 'st-me'); b.type = 'button';
      const t = el('span'); t.append(T('Deine Con: '), el('b', null, plural(me.count, 'Partie', 'Partien')), ', ', el('b', null, plural(me.games.size, 'Spiel', 'Spiele')), ' · ', el('span', null, tf('Platz {*} von {*}', me.rank, a.people.length)));
      if (me.hosted) t.append(' · ', el('span', null, me.hosted === 1 ? T('1 Tisch eröffnet') : tf('{*} Tische eröffnet', me.hosted)));
      b.append(el('span', 'big', '🎉'), t);
      b.addEventListener('click', () => { stView = 'people'; stQuery = ''; stOpen.add('p' + me.i); renderStats(); const n = $('st-body').querySelector('.rk.me'); if (n) n.scrollIntoView({block:'center'}); });
      body.append(b);
    }
    const kpis = el('div', 'kpis');
    const EN = window.CV?.lang === 'en'; // Partie und Spiel heißen englisch beide „game“ – hier eindeutig
    [[a.M.length, EN ? (a.M.length === 1 ? 'play' : 'plays') : T(a.M.length === 1 ? 'Partie' : 'Partien')],
      [a.games.length, EN ? (a.games.length === 1 ? 'different game' : 'different games') : T(a.games.length === 1 ? 'Spiel' : 'Spiele')],
      [a.people.length, T(a.people.length === 1 ? 'Person' : 'Personen')], [a.seats, T('Plätze belegt')]]
      .forEach(([v, l]) => { const k = el('div', 'kpi'); k.append(el('b', null, v), el('span', null, l)); kpis.append(k); });
    body.append(kpis);

    const h = el('div', 'hl');
    const tg = topOf(a.games, x => x.count); if (tg) h.append(hl('🏆', T('Meistgespielt'), tg.names, plural(tg.best, 'Partie', 'Partien')));
    const tp = topOf(a.people, x => x.count); if (tp) h.append(hl('🎲', T('Meiste Partien'), tp.names, plural(tp.best, 'Partie', 'Partien')));
    const variety = topOf(a.people.slice().sort((x, y) => y.games.size - x.games.size || x.name.localeCompare(y.name, 'de')), x => x.games.size);
    if (variety && variety.best > 1) h.append(hl('🧭', T('Meiste verschiedene Spiele'), variety.names, plural(variety.best, 'Spiel', 'Spiele')));
    const big = a.M.reduce((m, x) => x.n > m.n ? x : m, a.M[0]);
    h.append(hl('👥', T('Größte Runde'), stats.games[big.g].name, plural(big.n, 'Person', 'Personen') + ', ' + T(SHORT[big.tag] + ' ' + big.uhrzeit)));
    const hosts = [...a.hosts].map(([i, n]) => ({name: pName(i), n})).sort((x, y) => y.n - x.n || x.name.localeCompare(y.name, 'de'));
    const th = topOf(hosts, x => x.n); if (th) h.append(hl('🎩', T('Meiste Tische eröffnet'), th.names, plural(th.best, 'Tisch', 'Tische')));
    const duos = [...a.pairs].filter(([, n]) => n >= 2).sort((x, y) => y[1] - x[1]).map(([k, n]) => { const [i, j] = k.split('|').map(Number); return {name: pName(i) + ' & ' + pName(j), n}; });
    const duo = topOf(duos, x => x.n); if (duo) h.append(hl('🤝', T('Bestes Duo'), duo.names, plural(duo.best, 'Partie', 'Partien') + ' ' + T('zusammen')));
    const hour = [...a.hours].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0];
    if (hour) h.append(hl('🕗', T('Beliebteste Startzeit'), tf('{*} Uhr', Number(hour[0])), plural(hour[1], 'Partie', 'Partien')));
    const room = [...a.rooms].sort((x, y) => y[1] - x[1])[0];
    if (room && a.rooms.size > 1) h.append(hl('📍', T('Beliebtester Raum'), room[0], plural(room[1], 'Partie', 'Partien')));
    body.append(section(T('Highlights'), h));

    if (stDay === 'all') body.append(section(T('Partien pro Tag'), hbars(ctx.dayKeys.map(k => [DAYS[k], a.days.get(k) || 0]))));
    body.append(section(T('Startzeiten'), hbars([...a.hours].sort((x, y) => x[0].localeCompare(y[0])).map(([k, v]) => [tf('{*} Uhr', Number(k)), v]))));
    if (a.rooms.size > 1) body.append(section(T('Räume'), hbars([...a.rooms].sort((x, y) => y[1] - x[1]))));
    body.append(section(T('Top 5 Spiele'), hbars(a.games.slice(0, 5).map(g => [g.name, g.count]))));
    if (duos.length) body.append(section(T('Häufigste Spielpaare'), hbars(duos.slice(0, 5).map(d => [d.name, d.n]))));
    body.append(el('p', 'st-note', T('Gezählt werden Partien ab ihrer Startzeit mit mindestens einer angemeldeten Person; gelöschte Tische zählen nicht. Spiele und Personen werden über den Namen zusammengefasst, Groß-/Kleinschreibung und Satzzeichen spielen keine Rolle.')));
  }

  function renderRanking(body, a, view){
    const isGames = view === 'games', items = isGames ? a.games : a.people;
    const s = el('div', 'search');
    const inp = el('input'); inp.type = 'search'; inp.placeholder = isGames ? T('Spiel suchen') : T('Name suchen'); inp.value = stQuery;
    inp.setAttribute('aria-label', inp.placeholder); inp.autocomplete = 'off'; inp.setAttribute('enterkeyhint', 'search');
    s.append(icon('search'), inp);
    const list = el('ul', 'rank');
    const draw = () => {
      const q = norm(stQuery), max = Math.max(1, ...items.map(x => x.count));
      const shown = items.filter(x => !q || norm(x.name).includes(q));
      list.replaceChildren(...shown.map(x => rankRow(x, max, isGames)));
      if (!shown.length) list.append(el('li', 'st-note', T('Nichts gefunden.')));
    };
    inp.addEventListener('input', () => { stQuery = inp.value; draw(); });
    draw();
    body.append(s, el('p', 'st-note', isGames
      ? tf('{*} · antippen zeigt, wer wie oft mitgespielt hat.', plural(items.length, 'Spiel', 'Spiele'))
      : tf('{*} · antippen zeigt, wer welche Spiele gespielt hat.', plural(items.length, 'Person', 'Personen'))), list);
  }

  function matchLine(m, isGames, selfIdx){
    const li = el('li'); li.append(el('b', null, T(SHORT[m.tag] + ' ' + m.uhrzeit)), ' · ');
    if (isGames) {
      const names = m.p.map(pName), more = names.length > 8 ? ' +' + (names.length - 8) : '';
      li.append(names.slice(0, 8).join(', ') + more);
    } else {
      li.append(stats.games[m.g].name + (m.host === selfIdx ? ' ' + T('(eröffnet)') : ''));
    }
    if (m.raum) li.append(' · ' + m.raum);
    if (m.planned) li.append(el('span', 'plan', T('geplant')));
    return li;
  }

  function rankRow(x, max, isGames){
    const key = (isGames ? 'g' : 'p') + x.i, open = stOpen.has(key);
    const li = el('li', 'rk' + (x.me ? ' me' : ''));
    const b = el('button', 'rk-btn'); b.type = 'button'; b.setAttribute('aria-expanded', String(open));
    const medal = ['🥇', '🥈', '🥉'][x.rank - 1];
    const nm = el('span', 'rk-name', x.name); if (x.me) nm.append(el('span', 'p-tag', T('DU')));
    const val = el('span', 'rk-val'); val.append(String(x.count), el('small', null, isGames ? '×' : T(x.count === 1 ? 'Partie' : 'Partien')));
    const chev = icon('chev'); chev.setAttribute('class', 'i rk-chev');
    const sub = isGames
      ? plural(x.players.size, 'Person', 'Personen') + ' · ' + plural(x.seats, 'Platz', 'Plätze') + ' ' + T('belegt')
      : (x.games.size === 1 ? plural(1, 'Spiel', 'Spiele') : tf('{*} verschiedene Spiele', x.games.size)) + (x.hosted ? ' · ' + plural(x.hosted, 'Tisch', 'Tische') + ' ' + T('eröffnet') : '');
    const bar = el('span', 'rk-bar'); const f = el('span'); f.style.width = (100 * x.count / max) + '%'; bar.append(f);
    b.append(el('span', 'rk-n' + (medal ? ' top' : ''), medal || x.rank + '.'), nm, val, chev, el('span', 'rk-sub', sub), bar);
    b.addEventListener('click', () => {
      open ? stOpen.delete(key) : stOpen.add(key);
      const n = rankRow(x, max, isGames); li.replaceWith(n); n.querySelector('.rk-btn').focus({preventScroll:true});
    });
    li.append(b);
    if (open) {
      const more = el('div', 'rk-more');
      const chips = el('div', 'tchips');
      const counts = [...(isGames ? x.players : x.games)].sort((p, q) => q[1] - p[1] || (isGames ? pName(p[0]) : stats.games[p[0]].name).localeCompare(isGames ? pName(q[0]) : stats.games[q[0]].name, 'de'));
      counts.forEach(([i, n]) => {
        const c = el('span', 'tchip' + (isGames && stats.people[i].me ? ' me' : ''), isGames ? pName(i) : stats.games[i].name);
        if (n > 1) c.append(el('em', null, n + '×'));
        chips.append(c);
      });
      const ml = el('ul', 'mlist'); x.matches.forEach(m => ml.append(matchLine(m, isGames, x.i)));
      more.append(el('h4', null, isGames ? T('Gespielt von') : T('Gespielte Spiele')), chips);
      if (!isGames) {
        const mates = [...stAgg.pairs].map(([k, n]) => { const [i, j] = k.split('|').map(Number); return i === x.i ? [j, n] : j === x.i ? [i, n] : null; })
          .filter(Boolean).sort((p, q) => q[1] - p[1] || pName(p[0]).localeCompare(pName(q[0]), 'de')).slice(0, 6);
        if (mates.length) {
          const mc = el('div', 'tchips');
          mates.forEach(([i, n]) => { const c = el('span', 'tchip' + (stats.people[i].me ? ' me' : ''), pName(i)); if (n > 1) c.append(el('em', null, n + '×')); mc.append(c); });
          more.append(el('h4', null, T('Am häufigsten zusammen mit')), mc);
        }
      }
      more.append(el('h4', null, T('Partien')), ml);
      li.append(more);
    }
    return li;
  }

  /** Spielnamen aus der Statistik (für einheitliche Vorschläge beim Tisch eröffnen). */
  const gameNames = () => stats ? stats.games.map(g => g.name) : [];

  return { open: openStats, gameNames };
});
})();
