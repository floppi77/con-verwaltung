// ERZEUGT aus client/pinnwand/ mit tools/pinnwand-bauen.mjs – nicht von Hand ändern.
(() => {
  'use strict';
// Module „Mitgebrachte Spiele“ und „Flohmarkt“ samt Nachrichten (ein Dialog mit Reitern).
// Modul der Pinnwand mit fester Schnittstelle: sieht nur ctx (siehe CTX in 90-start.js), meldet sich bei PinnwandModul an.
// Quelle für public/pinnwand-<datei>.js (tools/pinnwand-bauen.mjs); geladen nur, wenn das Modul an ist und der Zugang bestätigt.
PinnwandModul.registrieren('spiele', ctx => {
  const { $, el, btn, icon, toast, confirmDialog, pinInput, loginPrompt, personPicker, nameInputs, nameFromInputs, claimMsg, nameKey, gameKey, norm, withNick, fmtWhen, plural, DAYS, SHORT, backend, closedBoard, modOn, free, endOf, whereOf, whereEl, noTr, focusTable, openNew, renderMsgHint, keepFocus } = ctx;
  /* ---------- Mitgebrachte Spiele ---------- */
  let games = [], gmLend = false, gmHot = false, gmEdit = '', myInt = null;
  const gErr = m => { $('games-error').textContent = m || ''; };
  async function loadGames(){
    try { const [g, m] = await Promise.all([backend.listGames(), backend.myGameInterest().catch(() => null)]); games = g; myInt = m; gErr(''); } catch (e) { gErr(e.message); }
    renderGames(); renderWishes();
  }
  let gTab = 'brought';
  function openGames(tab){
    gmEdit = ''; gmAddOpen = false; hostBox = null; renderGameAdd(); setGTab(typeof tab === 'string' ? tab : gTab);
    if (!$('gamesmodal').open) $('gamesmodal').showModal();
  }
  function setGTab(t){
    // Mitgebrachte Spiele bzw. Flohmarkt aus: auf einen vorhandenen Reiter ausweichen
    if (t === 'wish' && !(modOn('spiele') && modOn('wunschspiele'))) t = 'brought';
    if (t === 'brought' && !modOn('spiele')) t = modOn('flohmarkt') ? 'market' : 'inbox';
    if (t === 'market' && !modOn('flohmarkt')) t = modOn('spiele') ? 'brought' : 'inbox';
    gTab = t; gErr('');
    ['brought', 'wish', 'market', 'inbox'].forEach(k => { $('tab-' + k).setAttribute('aria-selected', String(k === t)); $('sec-' + k).hidden = k !== t; });
    $('games-sub').textContent = t === 'brought' ? 'Wer bringt was mit – und was darf auch ohne die Person gespielt werden?' : t === 'wish' ? 'Welche Spiele wünscht ihr euch?' : t === 'market' ? 'Con-Flohmarkt: Spiele verkaufen und kaufen' : 'Deine Gespräche im Flohmarkt';
    if (t === 'brought' || t === 'wish') loadGames(); else if (t === 'market') { renderMarketAdd(); loadMarket(); } else loadInbox();
  }
  ['brought', 'wish', 'market', 'inbox'].forEach(k => $('tab-' + k).addEventListener('click', () => setGTab(k)));


  /* ---------- Flohmarkt ---------- */
  let market = {items: [], conditions: []}, mkFree = false, mkMine = false, mkCompose = '', mkEdit = '';
  const MK_STATUS = {available: ['', 'Verfügbar'], reserved: ['reserved', 'Reserviert'], sold: ['sold', 'Verkauft']};
  async function loadMarket(){ try { market = await backend.listMarket(); } catch (e) { gErr(e.message); } renderMarket(); }
  /** Eingabefelder eines Angebots (Anlegen und Bearbeiten), optional mit den bisherigen Werten. */
  function itemFields(i){
    const title = el('input'); title.type = 'text'; title.maxLength = 100; title.placeholder = 'Welches Spiel?'; title.autocomplete = 'off'; title.setAttribute('aria-label', 'Spiel');
    const price = el('input'); price.type = 'text'; price.maxLength = 20; price.placeholder = 'Preis, z. B. 15 €'; price.autocomplete = 'off'; price.setAttribute('aria-label', 'Preis');
    const cond = el('select'); cond.setAttribute('aria-label', 'Zustand'); cond.append(new Option('Zustand', '')); (market.conditions.length ? market.conditions : ['neu', 'wie neu', 'gut', 'bespielt', 'unvollständig']).forEach(c => cond.append(new Option(c, c)));
    const note = el('input'); note.type = 'text'; note.maxLength = 300; note.placeholder = 'Notiz (optional), z. B. mit Erweiterung, Sleeves'; note.autocomplete = 'off'; note.setAttribute('aria-label', 'Notiz');
    if (i) { title.value = i.title; price.value = i.price || ''; cond.value = i.condition || ''; note.value = i.note || ''; }
    return { title, price, cond, note };
  }
  /** Eigenes Angebot ändern (Titel, Preis, Zustand, Notiz); Status bleibt. */
  function itemEditForm(i){
    const f = el('div', 'mk-compose'), { title, price, cond, note } = itemFields(i);
    const save = btn('Speichern', 'btn-primary btn-sm', async () => {
      gErr('');
      if (!title.value.trim()) { title.focus(); gErr('Bitte den Namen des Spiels eingeben.'); return; }
      save.disabled = true;
      try { await backend.updateItem(i.id, i.seller.id, {title: title.value.trim(), price: price.value.trim(), condition: cond.value, note: note.value.trim()}); mkEdit = ''; toast('Angebot geändert'); await loadMarket(); }
      catch (e) { gErr(e.message); save.disabled = false; }
    });
    const row = el('div', 'gm-tools'); row.append(price, cond);
    const acts = el('div', 'row2'); acts.append(btn('Abbrechen', 'btn-ghost btn-sm', () => { mkEdit = ''; renderMarket(); }), save);
    f.append(title, row, note, acts);
    return f;
  }
  function renderMarketAdd(){
    const box = $('mk-add'); box.replaceChildren(el('b', null, 'Ich verkaufe'));
    const getName = personPicker(box);
    const { title, price, cond, note } = itemFields();
    const add = btn('Anbieten', 'btn-primary', async () => {
      gErr(''); add.disabled = true;
      try {
        if (!title.value.trim()) { title.focus(); throw new Error('Bitte den Namen des Spiels eingeben.'); }
        const name = await getName();
        await backend.addItem(name, {title: title.value.trim(), price: price.value.trim(), condition: cond.value, note: note.value.trim()});
        toast('„' + title.value.trim() + '“ steht im Flohmarkt'); renderMarketAdd(); await loadMarket();
      } catch (e) { gErr(claimMsg(e)); }
      finally { add.disabled = false; }
    }, 'plus');
    const row = el('div', 'gm-tools'); row.append(price, cond);
    const row2 = el('div', 'row2'); row2.append(title, add);
    box.append(row2, row, note);
  }
  function renderMarket(){
    const q = norm($('mk-q').value.trim()), list = $('mk-list'); list.replaceChildren();
    const ids = new Set(backend.myPeople().map(p => p.id)), own = market.items.filter(i => ids.has(i.seller.id)).length;
    // „Nur eigene“: nur mit angemeldeter Person, die etwas anbietet
    $('mk-mine').hidden = !own; if (!own) mkMine = false; $('mk-mine').setAttribute('aria-pressed', String(mkMine));
    const shown = market.items.filter(i => (!mkFree || i.status === 'available') && (!mkMine || ids.has(i.seller.id)) && (!q || norm(i.title + ' ' + i.seller.name + ' ' + i.seller.nickname + ' ' + i.note).includes(q)));
    const avail = market.items.filter(i => i.status === 'available').length;
    const availTxt = avail + ' verfügbar', ownTxt = own ? own + ' von dir' : '';
    // jedes Stück für sich, damit die Übersetzung greift
    $('mk-count').replaceChildren(); if (market.items.length) [plural(market.items.length, 'Angebot', 'Angebote'), availTxt, ownTxt].filter(Boolean).forEach((x, n) => { if (n) $('mk-count').append(' · '); $('mk-count').append(el('span', null, x)); });
    if (!shown.length) { list.append(el('p', 'help', market.items.length ? 'Nichts passt zur Suche.' : 'Noch bietet niemand etwas an.')); return; }
    shown.forEach(i => {
      const mine = ids.has(i.seller.id), it = el('article', 'gm-item' + (i.status === 'sold' ? ' sold' : ''));
      const h = el('div', 'gm-title'); h.append(noTr(el('span', null, i.title)));
      if (i.price) h.append(noTr(el('span', 'mk-price', i.price)));
      it.append(h);
      const row = el('div', 'gm-owner');
      row.append(el('span', null, (mine ? 'Dein Angebot' : 'von ' + withNick(i.seller.name, i.seller.nickname))));
      if (i.condition) row.append(el('span', 'badge', i.condition));
      const st = MK_STATUS[i.status] || MK_STATUS.available; row.append(el('span', 'badge ' + (st[0] || 'lend'), st[1]));
      if (i.note) row.append(noTr(el('p', 'gm-note', i.note)));
      it.append(row);
      const acts = el('div', 'gm-owner');
      if (mine || ctx.adminKey) {
        const setSt = (status, label) => btn(label, 'btn-ghost btn-sm', async () => { try { await backend.updateItem(i.id, i.seller.id, {status}); await loadMarket(); } catch (e) { gErr(e.message); } });
        acts.append(btn(mkEdit === i.id ? 'Abbrechen' : 'Bearbeiten', 'btn-ghost btn-sm', () => { mkEdit = mkEdit === i.id ? '' : i.id; renderMarket(); }, mkEdit === i.id ? null : 'edit'));
        if (i.status !== 'available') acts.append(setSt('available', 'Wieder verfügbar'));
        if (i.status === 'available') acts.append(setSt('reserved', 'Reserviert'));
        if (i.status !== 'sold') acts.append(setSt('sold', 'Verkauft'));
        acts.append(btn('Entfernen', 'btn-ghost btn-sm', async () => {
          if (!(await confirmDialog('„' + i.title + '“ entfernen?', 'Das Angebot und alle Nachrichten dazu verschwinden.', 'Entfernen', true))) return;
          try { await backend.deleteItem(i.id, i.seller.id); await loadMarket(); } catch (e) { gErr(e.message); }
        }, 'trash'));
        if (mine) acts.append(btn('Nachrichten', 'btn-soft btn-sm', () => setGTab('inbox'), 'chat'));
      }
      if (!mine && i.status !== 'sold') acts.append(btn(mkCompose === i.id ? 'Abbrechen' : 'Nachricht an ' + i.seller.name, mkCompose === i.id ? 'btn-ghost btn-sm' : 'btn-primary btn-sm', () => { mkCompose = mkCompose === i.id ? '' : i.id; renderMarket(); }, mkCompose === i.id ? null : 'chat'));
      if (acts.childElementCount) it.append(acts);
      if (mkEdit === i.id && (mine || ctx.adminKey)) it.append(itemEditForm(i));
      if (mkCompose === i.id && !mine) {
        const c = el('div', 'mk-compose'), getName = personPicker(c);
        const ta = el('textarea'); ta.maxLength = 500; ta.placeholder = 'z. B. Ich hätte Interesse – wann und wo können wir uns treffen?'; ta.setAttribute('aria-label', 'Nachricht');
        const send = btn('Senden', 'btn-primary', async () => {
          gErr(''); send.disabled = true;
          try {
            if (!ta.value.trim()) { ta.focus(); throw new Error('Bitte eine Nachricht eingeben.'); }
            const name = await getName(), me = backend.myPeople().find(p => nameKey(p.name) === nameKey(name));
            if (me && me.id === i.seller.id) throw new Error('Das ist dein eigenes Angebot.');
            await backend.sendMarketMessage(i.id, me.id, ta.value.trim());
            mkCompose = ''; toast('Nachricht an ' + i.seller.name + ' gesendet'); setGTab('inbox');
          } catch (e) { gErr(claimMsg(e)); }
          finally { send.disabled = false; }
        }, 'chat');
        c.append(ta, send); it.append(c); setTimeout(() => ta.focus(), 0);
      }
      list.append(it);
    });
  }
  $('mk-q').addEventListener('input', renderMarket);
  $('mk-free').addEventListener('click', () => { mkFree = !mkFree; $('mk-free').setAttribute('aria-pressed', String(mkFree)); renderMarket(); });
  $('mk-mine').addEventListener('click', () => { mkMine = !mkMine; renderMarket(); });

  /* ---------- Flohmarkt-Nachrichten ---------- */
  let threads = [], dms = [], openThread = '', openDm = '';
  const thKey = t => t.itemId + '|' + t.buyerId + '|' + t.me.id;
  async function loadInbox(){
    if (!backend.myPeople().length) { $('inbox-list').replaceChildren(...[hostBox, el('p', 'help', 'Hier erscheinen deine Gespräche aus dem Flohmarkt. Schreib einem Verkäufer oder biete selbst etwas an.')].filter(Boolean)); return; }
    try { [threads, dms] = await Promise.all([backend.inbox(), backend.dmInbox()]); } catch (e) { gErr(e.message); }
    renderInbox(); syncMarketDot();
  }
  // Antwortfelder je Gespräch: bleiben beim Neuaufbau (neue Nachricht) samt angefangenem Text erhalten
  const composes = new Map(); // Schlüssel wie openDm (zwei Teile) bzw. thKey (drei Teile)
  let hostBox = null; // „Nachricht an …“ an den Ersteller eines Tisches, ebenso
  function compose(key, submit){
    let c = composes.get(key); if (c) return c;
    const ta = el('textarea'); ta.maxLength = 500; ta.placeholder = 'Antwort schreiben …'; ta.setAttribute('aria-label', 'Antwort');
    const send = btn('Senden', 'btn-primary btn-sm', async () => {
      if (!ta.value.trim()) { ta.focus(); return; }
      send.disabled = true; gErr('');
      try { await submit(ta.value.trim()); ta.value = ''; await loadInbox(); } catch (e) { gErr(e.message); } finally { send.disabled = false; }
    }, 'chat');
    c = el('div', 'mk-compose'); c.append(ta, send); composes.set(key, c);
    return c;
  }
  function renderInbox(){ keepFocus($('inbox-list'), drawInbox); }
  function drawInbox(){
    const list = $('inbox-list'); list.replaceChildren(...(hostBox ? [hostBox] : []));
    if (!threads.length && !dms.length) { list.append(el('p', 'help', 'Noch keine Gespräche. Unter „Mitgebracht“ kannst du Mitbringern schreiben, im „Flohmarkt“ Verkäufern.')); return; }
    // Direktnachrichten (z. B. an Mitbringer)
    const multiDm = new Set(dms.map(c => c.me.id)).size > 1;
    dms.forEach(cv => {
      const k = cv.me.id + '|' + cv.other.id, open = openDm === k, it = el('article', 'gm-item');
      const head = el('button', 'th-head'); head.type = 'button'; head.setAttribute('aria-expanded', String(open));
      const topic = [...cv.messages].reverse().find(m => m.topic);
      head.append(noTr(el('b', null, withNick(cv.other.name, cv.other.nickname))), (() => { const s = el('small'); s.append(topic ? noTr(el('span', null, topic.topic)) : el('span', null, 'Nachricht')); if (multiDm) s.append(' · ', el('span', null, 'als ' + cv.me.name)); return s; })());
      if (cv.unread) head.append(el('span', 'tab-n', String(cv.unread)));
      head.addEventListener('click', async () => {
        openDm = open ? '' : k; renderInbox();
        if (!open && cv.unread) { try { await backend.dmRead(cv.me.id, cv.other.id); cv.unread = 0; await loadInbox(); } catch (_) {} }
      });
      it.append(head);
      if (!open) { const last = cv.messages[cv.messages.length - 1]; const pv = el('p', 'th-prev'); if (last.mine) pv.append('Du: '); pv.append(noTr(el('span', null, last.text))); it.append(pv); }
      else {
        const bub = el('div', 'bubbles');
        cv.messages.forEach(m => { const b = el('div', 'bubble' + (m.mine ? ' mine' : '')); b.append(noTr(el('span', null, m.text)), el('small', null, (m.topic ? m.topic + ' · ' : '') + fmtWhen(m.atMs))); bub.append(b); });
        // Thema erst beim Senden nachschlagen: inzwischen kann eine Nachricht mit anderem Thema gekommen sein
        it.append(bub, compose(k, text => {
          const now = dms.find(x => x.me.id + '|' + x.other.id === k) || cv, about = [...now.messages].reverse().find(m => m.topic);
          return backend.sendDm(cv.me.id, cv.other.id, text, about ? about.topic : '');
        }));
      }
      list.append(it);
    });
    if (threads.length && dms.length) list.append(el('div', 'gm-sub-h', 'Flohmarkt'));
    const multi = new Set(threads.map(t => t.me.id)).size > 1;
    threads.forEach(t => {
      const k = thKey(t), open = openThread === k, it = el('article', 'gm-item');
      const head = el('button', 'th-head'); head.type = 'button'; head.setAttribute('aria-expanded', String(open));
      head.append(noTr(el('b', null, t.title)), (() => { const s = el('small'); s.append(el('span', null, t.role === 'seller' ? 'Interesse von ' : 'Verkäufer: '), noTr(el('span', null, withNick(t.other.name, t.other.nickname)))); if (multi) s.append(' · ', el('span', null, 'als ' + t.me.name)); return s; })());
      if (t.status !== 'available') head.append(el('span', 'badge ' + (t.status === 'sold' ? 'sold' : 'reserved'), (t.status === 'sold' ? 'Verkauft' : 'Reserviert') + (t.reservedForThem ? (t.status === 'sold' ? ' an ' : ' für ') + (t.role === 'seller' ? t.other.name : 'dich') : '')));
      if (t.unread) head.append(el('span', 'tab-n', String(t.unread)));
      head.addEventListener('click', async () => {
        openThread = open ? '' : k; renderInbox();
        if (!open && t.unread) { try { await backend.markRead(t.me.id, t.itemId, t.buyerId); t.unread = 0; await loadInbox(); } catch (_) {} }
      });
      it.append(head);
      if (!open) { const last = t.messages[t.messages.length - 1]; const pv = el('p', 'th-prev'); if (last.mine) pv.append('Du: '); pv.append(noTr(el('span', null, last.text))); it.append(pv); }
      else {
        const bub = el('div', 'bubbles');
        t.messages.forEach(m => { const b = el('div', 'bubble' + (m.mine ? ' mine' : '')); b.append(noTr(el('span', null, m.text)), el('small', null, fmtWhen(m.atMs))); bub.append(b); });
        it.append(bub);
        if (t.role === 'seller' && t.status !== 'sold') {
          const acts = el('div', 'gm-owner');
          acts.append(btn('Für ' + t.other.name + ' reservieren', 'btn-ghost btn-sm', async () => { try { await backend.updateItem(t.itemId, t.me.id, {status: 'reserved', buyerId: t.buyerId}); await loadInbox(); } catch (e) { gErr(e.message); } }));
          acts.append(btn('An ' + t.other.name + ' verkauft', 'btn-soft btn-sm', async () => { try { await backend.updateItem(t.itemId, t.me.id, {status: 'sold', buyerId: t.buyerId}); await loadInbox(); toast('Als verkauft markiert'); } catch (e) { gErr(e.message); } }));
          it.append(acts);
        }
        if (t.status !== 'sold' || t.role === 'seller') it.append(compose(k, text => backend.sendMarketMessage(t.itemId, t.me.id, text, t.role === 'seller' ? t.buyerId : undefined)));
      }
      list.append(it);
    });
  }
  function syncMarketDot(){
    renderMsgHint();
    const n = backend.marketUnread();
    ['open-games', 'mobile-games'].forEach(id => { const d = $(id).querySelector('.dot'); if (d) d.hidden = !n; });
    $('tab-inbox-n').hidden = !n; $('tab-inbox-n').textContent = String(n);
  }
  let gmAddOpen = false; // Formular „Ich bringe mit“ erst nach „+ Spiel eintragen“ – zuerst kommt die Liste
  function renderGameAdd(){
    const box = $('gm-add'); box.replaceChildren();
    box.classList.toggle('closed', !gmAddOpen);
    if (!gmAddOpen) {
      if (ctx.conOver) return;
      box.append(btn('Spiel eintragen', 'btn-soft', () => { gmAddOpen = true; renderGameAdd(); const f = box.querySelector('input,select'); if (f) f.focus(); }, 'plus'));
      return;
    }
    const mine = backend.myPeople();
    const head = el('div', 'row2'); head.append(el('b', null, 'Ich bringe mit'), btn('Schließen', 'btn-ghost btn-sm', () => { gmAddOpen = false; renderGameAdd(); }));
    box.append(head);
    let who = null, nm = null, nl = null, nick = null, pin = null;
    if (mine.length > 1) { who = el('select'); who.setAttribute('aria-label', 'Wer bringt es mit?'); mine.forEach(p => who.append(new Option(withNick(p.name, p.nickname), p.name))); box.append(who); }
    else if (!mine.length && closedBoard()) { loginPrompt(box, 'Spiele eintragen'); return; }
    else if (!mine.length) {
      box.append(el('p', 'help', 'Zum Eintragen kurz mit Name und PIN anmelden – wie beim Mitspielen. Neu hier? Dann wählst du jetzt deinen Namen und deine PIN.'));
      ({ nm, nl, nick } = nameInputs()); pin = pinInput('Deine PIN', '····');
      const g = el('div', 'gm-tools'); g.append(...[nm, nl, nick].filter(Boolean), pin); box.append(g);
    } else box.append(el('p', 'help', 'als ' + withNick(mine[0].name, mine[0].nickname)));
    const title = el('input'); title.type = 'text'; title.maxLength = 100; title.placeholder = 'Welches Spiel?'; title.autocomplete = 'off'; title.setAttribute('aria-label', 'Spiel'); title.setAttribute('list', 'game-list');
    const note = el('input'); note.type = 'text'; note.maxLength = 120; note.placeholder = 'Notiz (optional), z. B. mit Erweiterung'; note.autocomplete = 'off'; note.setAttribute('aria-label', 'Notiz');
    const lend = el('input'); lend.type = 'checkbox'; lend.id = 'gm-new-lend';
    const lab = el('label', 'gm-check'); lab.htmlFor = 'gm-new-lend'; lab.append(lend, el('span', null, 'Darf auch ohne mich gespielt werden (verleihbar)'));
    const add = btn('Eintragen', 'btn-primary', async () => {
      gErr(''); add.disabled = true;
      try {
        if (!title.value.trim()) { title.focus(); throw new Error('Bitte den Namen des Spiels eingeben.'); }
        let name = who ? who.value : mine.length ? mine[0].name : '';
        if (!mine.length) {
          name = await nameFromInputs(nm, nl);
          if (!/^\d{4}$/.test(pin.value.trim())) { pin.focus(); throw new Error('Bitte deine PIN (4 Ziffern) eingeben.'); }
          await backend.ensurePerson(name, pin.value.trim(), nick ? nick.value.trim() : '');
          ctx.forceRefresh();
        }
        await backend.addGame(name, title.value.trim(), lend.checked, note.value.trim());
        toast('„' + title.value.trim() + '“ eingetragen');
        gmAddOpen = false; renderGameAdd(); await loadGames();
      } catch (e) { if (e.data && e.data.claimName) gErr('„' + e.data.claimName + '“ wurde ohne Handy eingetragen. Bitte zuerst über „Wiedererkennung & PIN“ übernehmen.'); else gErr(e.message); }
      finally { add.disabled = false; }
    }, 'plus');
    const row = el('div', 'row2'); row.append(title, add);
    box.append(row, note, lab);
  }
  // Geplante (noch nicht vorbeie) Tische mit diesem Spiel
  const tablesFor = title => ctx.tables.filter(t => gameKey(t.spiel) === gameKey(title) && endOf(t) > Date.now()).sort((a, b) => a.startMs - b.startMs);
  let gmOpen = '', gmMsg = '';
  function renderGames(){
    const q = norm($('gm-q').value.trim()), list = $('gm-list'); list.replaceChildren();
    const shown = games.filter(g => (!gmLend || g.lendable) && (!q || norm(g.title + ' ' + g.name + ' ' + g.nickname + ' ' + g.note).includes(q)));
    const groups = new Map();
    shown.forEach(g => { const k = gameKey(g.title); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(g); });
    const titles = new Set(games.map(g => gameKey(g.title))).size;
    $('gm-count').textContent = games.length ? plural(titles, 'Spiel', 'Spiele') + ' von ' + plural(new Set(games.map(g => g.personId)).size, 'Person', 'Personen') + ' · ' + games.filter(g => g.lendable).length + ' verleihbar' : '';
    // Heatmap: Interesse je Titel; Stufe 1–5 (ab 5 Stimmen skaliert am beliebtesten Spiel)
    const heat = backend.gameHeat(), maxH = Math.max(5, ...Object.values(heat));
    const lvl = n => n ? Math.max(1, Math.min(5, Math.ceil(5 * n / maxH))) : 0;
    if (games.length) {
      const lg = el('span', 'gm-legend'); lg.setAttribute('aria-hidden', 'true');
      [1, 2, 3, 4, 5].forEach(i => { const c = el('i', 'gm-heat h' + i); c.style.cssText = 'width:12px;height:12px;border-radius:3px;display:inline-block'; lg.append(c); });
      $('gm-count').append(' · Interesse: wenig ', lg, ' ', el('span', null, 'viel')); // „viel“ als eigenes Stück, damit es übersetzt wird
    }
    const hh = $('gm-heat-help');
    hh.hidden = !games.length;
    hh.textContent = !myInt ? '' : myInt.allowed ? 'Tippe auf „Will ich spielen“, damit alle sehen, welche Spiele gefragt sind.' : myInt.why;
    if (!shown.length) { list.append(el('p', 'help', games.length ? 'Nichts passt zur Suche.' : 'Noch hat niemand ein Spiel eingetragen. Fang gern an!')); return; }
    [...groups.entries()].sort((x, y) => (gmHot ? (heat[y[0]] || 0) - (heat[x[0]] || 0) : 0) || x[1][0].title.localeCompare(y[1][0].title, 'de')).forEach(([k, items]) => {
      items.sort((x, y) => (y.lendable - x.lendable) || x.name.localeCompare(y.name, 'de')); // verleihbare zuerst
      const open = gmOpen === k, planned = tablesFor(items[0].title), lend = items.filter(g => g.lendable).length;
      const it = el('article', 'gm-item gm-group' + (open ? ' open' : ''));
      // Kopf: Titel + Zusammenfassung; antippen = geplante Tische und Mitbringer im Detail
      const head = el('button', 'gm-head'); head.type = 'button'; head.setAttribute('aria-expanded', String(open));
      const tl = el('span', 'gm-ht'); tl.append(noTr(el('b', null, items[0].title)));
      // Jeder Teil ein eigenes Stück (übersetzbar), der Name bleibt unübersetzt
      const who = () => { const s = el('span'); s.append(el('span', null, items[0].lendable ? 'von' : 'nur mit'), ' ', noTr(el('span', null, withNick(items[0].name, items[0].nickname)))); return s; };
      const facts = items.length > 1 ? [el('span', null, items.length + '× mitgebracht'), el('span', null, lend ? lend + ' verleihbar' : 'keins verleihbar')]
        : [who(), items[0].lendable ? el('span', null, 'verleihbar') : null];
      facts.push(el('span', null, planned.length ? plural(planned.length, 'Tisch geplant', 'Tische geplant') : 'noch kein Tisch'));
      const sm = el('small'); facts.filter(Boolean).forEach((f, i) => { if (i) sm.append(' · '); sm.append(f); }); tl.append(sm);
      const chev = icon('chev'); chev.setAttribute('class', 'i ct-i');
      head.append(tl, chev);
      head.addEventListener('click', () => { gmOpen = open ? '' : k; gmMsg = ''; renderGames(); });
      const n = heat[k] || 0, hc = el('span', 'gm-heat' + (lvl(n) ? ' h' + lvl(n) : ''));
      hc.setAttribute('role', 'img'); hc.setAttribute('aria-label', plural(n, 'Person will', 'Personen wollen') + ' das spielen');
      hc.title = hc.getAttribute('aria-label');
      hc.append(String(n), el('small', null, n === 1 ? 'will' : 'wollen'));
      const top = el('div', 'gm-top'); top.append(hc, head);
      if (myInt && myInt.allowed) {
        const on = myInt.keys.has(k), w = el('button', 'gm-want'); w.type = 'button'; w.setAttribute('aria-pressed', String(on));
        w.setAttribute('aria-label', (on ? 'Interesse zurücknehmen: ' : 'Will ich spielen: ') + items[0].title);
        w.append(on ? '★' : '☆', el('span', 'gm-want-t', 'Will ich spielen'));
        w.addEventListener('click', async () => {
          w.disabled = true;
          try {
            const r = await backend.setGameInterest(myInt.personId, items[0].title, !on);
            if (r.on) myInt.keys.add(k); else myInt.keys.delete(k);
            heat[k] = r.count; renderGames();
          } catch (e) { gErr(e.message); w.disabled = false; }
        });
        top.append(w);
      }
      it.append(top);
      if (open) {
        // Geplante Tische mit diesem Spiel
        const tb = el('div', 'gm-sub'); tb.append(el('div', 'gm-sub-h', 'Geplante Tische'));
        if (planned.length) planned.forEach(t => {
          const r = el('button', 'gm-table'); r.type = 'button';
          const when = el('span', null, SHORT[t.tag] + ' ' + t.uhrzeit); if (whereOf(t)) when.append(' · ', whereEl(t));
          r.append(when, el('small', null, t.anzahl + '/' + t.maxSpieler + (t.teilnehmer.some(p => p.me) ? ' · du bist dabei' : free(t) ? ' · ' + (free(t) === 1 ? '1 Platz frei' : free(t) + ' Plätze frei') : ' · voll')));
          r.addEventListener('click', () => { $('gamesmodal').close(); focusTable(t.id); });
          tb.append(r);
        });
        else tb.append(el('p', 'help', 'Noch kein Tisch mit diesem Spiel.'));
        if (!ctx.conOver) tb.append(btn('Tisch mit diesem Spiel eröffnen', 'btn-soft btn-sm', () => { $('gamesmodal').close(); openNew(); $('spiel').value = items[0].title; $('spiel').dispatchEvent(new Event('input', {bubbles: true})); }, 'plus'));
        it.append(tb);
      }
      // Mitbringer: je Person eine klare Zeile
      const ow = el('div', 'gm-owners');
      items.forEach(g => {
        const row = el('div', 'gm-row');
        const who = el('div', 'gm-who');
        const nm = el('span', 'gm-name'); nm.append(withNick(g.name, g.nickname)); if (g.mine) nm.append(el('span', 'p-tag', 'DU'));
        who.append(nm, el('span', 'badge ' + (g.lendable ? 'lend' : ''), g.lendable ? 'verleihbar' : 'spielt mit'));
        if (g.note) who.append(noTr(el('span', 'gm-note', g.note)));
        row.append(who);
        const acts = el('div', 'acts');
        if (g.mine || ctx.adminKey) {
          acts.append(btn(g.lendable ? 'Nicht verleihen' : 'Verleihbar', 'btn-ghost btn-sm', async () => {
            try { await backend.updateGame(g.id, g.personId, g.title, !g.lendable, g.note); await loadGames(); } catch (e) { gErr(e.message); }
          }));
          acts.append(btn('Entfernen', 'btn-ghost btn-sm', async () => {
            if (!(await confirmDialog('„' + g.title + '“ entfernen?', 'Der Eintrag von ' + g.name + ' verschwindet aus der Liste.', 'Entfernen', true))) return;
            try { await backend.deleteGame(g.id, g.personId); await loadGames(); } catch (e) { gErr(e.message); }
          }, 'trash'));
        }
        if (!g.mine) acts.append(btn(gmMsg === g.id ? 'Abbrechen' : 'Nachricht', gmMsg === g.id ? 'btn-ghost btn-sm' : 'btn-soft btn-sm', () => { gmMsg = gmMsg === g.id ? '' : g.id; renderGames(); }, gmMsg === g.id ? null : 'chat'));
        if (acts.childElementCount) row.append(acts);
        ow.append(row);
        if (gmMsg === g.id) {
          const c = el('div', 'mk-compose'), getName = personPicker(c);
          const ta = el('textarea'); ta.maxLength = 500; ta.placeholder = 'z. B. Bringst du „' + g.title + '“ am Samstag mit? Ich würde es gern spielen.'; ta.setAttribute('aria-label', 'Nachricht an ' + g.name);
          const send = btn('Senden', 'btn-primary', async () => {
            gErr(''); send.disabled = true;
            try {
              if (!ta.value.trim()) { ta.focus(); throw new Error('Bitte eine Nachricht eingeben.'); }
              const name = await getName(), me = backend.myPeople().find(p => nameKey(p.name) === nameKey(name));
              await backend.sendDm(me.id, g.personId, ta.value.trim(), 'Spiel: ' + g.title);
              gmMsg = ''; toast('Nachricht an ' + g.name + ' gesendet'); setGTab('inbox');
            } catch (e) { gErr(claimMsg(e)); }
            finally { send.disabled = false; }
          }, 'chat');
          c.append(ta, send); ow.append(c); setTimeout(() => ta.focus(), 0);
        }
      });
      if (open) it.append(ow); // zugeklappt reicht die Kopfzeile
      list.append(it);
    });
  }
  /* ---------- Wunschspiele ---------- */
  function renderWishes(){
    if (gTab !== 'wish') return;
    const add = $('wish-add'), list = $('wish-list'); add.replaceChildren(); list.replaceChildren();
    const mine = backend.myPeople(), heat = backend.gameHeat(), wishes = backend.gameWishes();
    // Wünschen: gleiche Hürde wie „Will ich spielen“ (angemeldet und bezahlt bzw. auf der Pinnwand)
    add.append(el('b', null, 'Ich wünsche mir'));
    if (!myInt || !myInt.allowed) add.append(el('p', 'help', myInt ? myInt.why.replace('Interesse zeigen', 'Spiele wünschen').replace('Zum Interesse-Zeigen', 'Zum Wünschen') : 'Lädt …'));
    else {
      const title = el('input'); title.type = 'text'; title.maxLength = 100; title.placeholder = 'Welches Spiel?'; title.autocomplete = 'off'; title.setAttribute('aria-label', 'Gewünschtes Spiel'); title.setAttribute('list', 'wish-game-list');
      // Vorschläge: schon gewünschte und mitgebrachte Spiele zuerst, dann bekannte Spielnamen – gegen Doppeleinträge mit anderer Schreibweise
      const known = new Map(), brought = new Map();
      (games || []).forEach(g => { const k = gameKey(g.title); if (!brought.has(k)) brought.set(k, g.title); });
      wishes.forEach(w => known.set(w.key, w.title));
      brought.forEach((t, k) => { if (!known.has(k)) known.set(k, t); });
      [...$('game-list').options].forEach(o => { const k = gameKey(o.value); if (k && !known.has(k)) known.set(k, o.value); });
      const dl = el('datalist'); dl.id = 'wish-game-list';
      dl.append(...[...known.values()].map(t => { const o = el('option'); o.value = t; return o; }));
      // Sofort sagen, wenn es das Spiel (in anderer Schreibweise) schon gibt
      const hint = el('p', 'help wish-hint'); hint.setAttribute('aria-live', 'polite');
      const check = () => {
        const k = gameKey(title.value.trim()), w = title.value.trim() && wishes.find(x => x.key === k);
        hint.textContent = !title.value.trim() ? '' : brought.has(k) ? '„' + brought.get(k) + '“ bringt schon jemand mit – tippe unter „Mitgebracht“ auf „Will ich spielen“.'
          : w ? '„' + w.title + '“ wünscht sich schon jemand' + (myInt.keys.has(k) ? ' – du auch.' : ' – „Wünschen“ zählt als deine Stimme.') : '';
      };
      title.addEventListener('input', check);
      const go = btn('Wünschen', 'btn-primary', async () => {
        gErr(''); go.disabled = true;
        try {
          if (!title.value.trim()) { title.focus(); throw new Error('Bitte den Namen des Spiels eingeben.'); }
          await backend.addWish(myInt.personId, title.value.trim()); toast('„' + title.value.trim() + '“ gewünscht');
          myInt.keys.add(gameKey(title.value.trim())); await loadGames();
        } catch (e) { gErr(e.message); } finally { go.disabled = false; }
      }, 'plus');
      title.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go.click(); } });
      const row = el('div', 'row2'); row.append(title, go); add.append(el('p', 'help', 'als ' + myInt.name), row, hint, dl);
    }
    if (!wishes.length) { list.append(el('p', 'help', 'Noch hat sich niemand ein Spiel gewünscht.')); return; }
    wishes.slice().sort((a, b) => (heat[b.key] || 0) - (heat[a.key] || 0) || a.title.localeCompare(b.title, 'de')).forEach(w => {
      const n = heat[w.key] || 0, it = el('article', 'gm-item'), top = el('div', 'gm-top');
      const hc = el('span', 'gm-heat' + (n ? ' h' + Math.min(5, n) : '')); hc.setAttribute('role', 'img'); hc.setAttribute('aria-label', plural(n, 'Person will', 'Personen wollen') + ' das spielen');
      hc.append(String(n), el('small', null, n === 1 ? 'will' : 'wollen'));
      const tl = el('span', 'gm-ht'); tl.append(noTr(el('b', null, w.title)), el('small', null, 'gewünscht von ' + withNick(w.name, w.nickname)));
      top.append(hc, tl);
      if (myInt && myInt.allowed && !w.mine) {
        const on = myInt.keys.has(w.key), b = el('button', 'gm-want'); b.type = 'button'; b.setAttribute('aria-pressed', String(on));
        b.setAttribute('aria-label', (on ? 'Stimme zurücknehmen: ' : 'Will ich auch: ') + w.title);
        b.append(on ? '★' : '☆', el('span', 'gm-want-t', 'Will ich auch'));
        b.addEventListener('click', async () => {
          b.disabled = true;
          try { const r = await backend.setGameInterest(myInt.personId, w.title, !on); if (r.on) myInt.keys.add(w.key); else myInt.keys.delete(w.key); heat[w.key] = r.count; renderWishes(); }
          catch (e) { gErr(e.message); b.disabled = false; }
        });
        top.append(b);
      }
      it.append(top);
      const acts = el('div', 'wish-acts');
      // „Bring ich mit“: trägt das Spiel bei den mitgebrachten ein (als die eigene Person auf diesem Gerät)
      if (mine.length && !ctx.conOver) acts.append(btn('Bring ich mit', 'btn-soft btn-sm', async () => {
        const me = mine.length > 1 && myInt && myInt.name ? mine.find(p => p.name === myInt.name) || mine[0] : mine[0];
        if (!(await confirmDialog('„' + w.title + '“ mitbringen?', me.name + ' steht dann bei den mitgebrachten Spielen. Alle, die es sich gewünscht haben, bekommen Bescheid.', 'Bring ich mit'))) return;
        try { await backend.addGame(me.name, w.title, false, ''); toast('Danke! „' + w.title + '“ steht jetzt bei den mitgebrachten Spielen.'); await loadGames(); }
        catch (e) { gErr(claimMsg(e)); }
      }, 'plus'));
      if (w.mine || ctx.adminKey) acts.append(btn('Entfernen', 'btn-ghost btn-sm', async () => {
        if (!(await confirmDialog('Wunsch „' + w.title + '“ entfernen?', 'Der Wunsch und die Stimmen dazu verschwinden.', 'Entfernen', true))) return;
        try { await backend.deleteWish(w.title, w.personId); await loadGames(); } catch (e) { gErr(e.message); }
      }, 'trash'));
      if (acts.childElementCount) it.append(acts);
      list.append(it);
    });
  }
  $('gm-q').addEventListener('input', renderGames);
  $('gm-lend').addEventListener('click', () => { gmLend = !gmLend; $('gm-lend').setAttribute('aria-pressed', String(gmLend)); renderGames(); });
  $('gm-hot').addEventListener('click', () => { gmHot = !gmHot; $('gm-hot').setAttribute('aria-pressed', String(gmHot)); renderGames(); });
  $('open-games').addEventListener('click', () => openGames(backend.marketUnread() ? 'inbox' : undefined));
  $('mobile-games').addEventListener('click', () => openGames(backend.marketUnread() ? 'inbox' : undefined));

  /* ---------- Nachricht an den Ersteller eines Tisches ---------- */
  function openHostMsg(t){
    openGames('inbox');
    const box = $('inbox-list'), c = el('div', 'gm-add');
    c.append(el('b', null, 'Nachricht an ' + t.ersteller), el('p', 'help', 'Zum Tisch „' + t.spiel + '“ · ' + DAYS[t.tag] + ', ' + t.uhrzeit + ' Uhr. Die Antwort kommt hier unter „Nachrichten“.'));
    const getName = personPicker(c);
    const ta = el('textarea'); ta.maxLength = 500; ta.placeholder = 'z. B. Kann ich auch ohne Regelkenntnis mitspielen?'; ta.setAttribute('aria-label', 'Nachricht an ' + t.ersteller);
    const send = btn('Senden', 'btn-primary', async () => {
      gErr(''); send.disabled = true;
      try {
        if (!ta.value.trim()) { ta.focus(); throw new Error('Bitte eine Nachricht eingeben.'); }
        const name = await getName(), mePerson = backend.myPeople().find(p => nameKey(p.name) === nameKey(name));
        await backend.sendDm(mePerson.id, t.hostId, ta.value.trim(), 'Tisch: ' + t.spiel + ' (' + SHORT[t.tag] + ' ' + t.uhrzeit + ')');
        toast('Nachricht an ' + t.ersteller + ' gesendet'); hostBox = null; await loadInbox();
      } catch (e) { gErr(claimMsg(e)); }
      finally { send.disabled = false; }
    }, 'chat');
    const wrap = el('div', 'mk-compose'); wrap.append(ta, send); c.append(wrap);
    hostBox = c;
    setTimeout(() => { box.prepend(c); ta.focus(); }, 400);
  }


  let lastInboxJson = '';
  /** Nach jedem Abruf der Pinnwand: Punkt für Ungelesenes, offenes Postfach bei neuen Nachrichten neu laden. */
  function onBoard(){
    syncMarketDot();
    if ($('gamesmodal').open && gTab === 'inbox' && String(backend.marketUnread()) !== lastInboxJson) { lastInboxJson = String(backend.marketUnread()); loadInbox(); }
  }
  /** Live: neue Nachricht. */
  function onInbox(){ syncMarketDot(); if ($('gamesmodal').open && gTab === 'inbox') loadInbox(); }

  return { openGames, openHostMsg, syncDot: syncMarketDot, onBoard, onInbox };
});
})();
