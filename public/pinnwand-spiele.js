// ERZEUGT aus client/pinnwand/ mit tools/pinnwand-bauen.mjs – nicht von Hand ändern.
(() => {
  'use strict';
// Module „Mitgebrachte Spiele“ und „Flohmarkt“ samt Nachrichten (ein Dialog mit Reitern).
// Modul der Pinnwand mit fester Schnittstelle: sieht nur ctx (siehe CTX in 90-start.js), meldet sich bei PinnwandModul an.
// Quelle für public/pinnwand-<datei>.js (tools/pinnwand-bauen.mjs); geladen nur, wenn das Modul an ist und der Zugang bestätigt.
PinnwandModul.registrieren('spiele', ctx => {
  const { $, icon, toast, confirmDialog, openReport, pinInput, loginPrompt, personPicker, nameInputs, nameFromInputs, claimErr, nameKey, gameKey, norm, withNick, fmtWhen, pluralT: plural, DAYS, SHORT, backend, closedBoard, modOn, free, endOf, whereOf, whereEl, noTr, focusTable, openNew, renderMsgHint, keepFocus, enterSends, T, tf } = ctx;
  // Umgestellt (Weg 1): Text der App geht durch T()/tf(), Spielnamen, Namen und Nachrichten werden nie übersetzt. Was hier entsteht, trägt translate="no".
  const el = (tag, cls, txt) => noTr(ctx.el(tag, cls, txt)), btn = (label, cls, onClick, ic) => noTr(ctx.btn(label, cls, onClick, ic));
  /* ---------- Mitgebrachte Spiele ---------- */
  let games = [], gmLend = false, gmHot = false, gmEdit = '', myInt = null;
  const gErr = m => { $('games-error').textContent = m || ''; };
  async function loadGames(){
    try { const [g, m] = await Promise.all([backend.listGames(), backend.myGameInterest().catch(() => null)]); games = g; myInt = m; gErr(''); } catch (e) { gErr(T(e.message)); }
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
    $('games-sub').textContent = T(t === 'brought' ? 'Wer bringt was mit – und was darf auch ohne die Person gespielt werden?' : t === 'wish' ? 'Welche Spiele wünscht ihr euch?' : t === 'market' ? 'Con-Flohmarkt: Spiele verkaufen und kaufen' : 'Deine Gespräche mit anderen');
    if (t === 'brought' || t === 'wish') loadGames(); else if (t === 'market') { renderMarketAdd(); loadMarket(); } else loadInbox();
  }
  ['brought', 'wish', 'market', 'inbox'].forEach(k => $('tab-' + k).addEventListener('click', () => setGTab(k)));


  /* ---------- Flohmarkt ---------- */
  let market = {items: [], conditions: []}, mkFree = false, mkMine = false, mkCompose = '', mkEdit = '';
  const MK_STATUS = {available: ['', T('Verfügbar')], reserved: ['reserved', T('Reserviert')], sold: ['sold', T('Verkauft')]};
  async function loadMarket(){ try { market = await backend.listMarket(); } catch (e) { gErr(T(e.message)); } renderMarket(); }
  /** Eingabefelder eines Angebots (Anlegen und Bearbeiten), optional mit den bisherigen Werten. */
  function itemFields(i){
    const title = el('input'); title.type = 'text'; title.maxLength = 100; title.placeholder = T('Welches Spiel?'); title.autocomplete = 'off'; title.setAttribute('aria-label', T('Spiel'));
    const price = el('input'); price.type = 'text'; price.maxLength = 20; price.placeholder = T('Preis, z. B. 15 €').replaceAll('€', window.CV.currencySymbol); price.autocomplete = 'off'; price.setAttribute('aria-label', T('Preis'));
    const cond = el('select'); cond.setAttribute('aria-label', T('Zustand')); cond.append(new Option(T('Zustand'), '')); (market.conditions.length ? market.conditions : ['neu', 'wie neu', 'gut', 'bespielt', 'unvollständig']).forEach(c => cond.append(new Option(T(c), c))); // i18n-ok: Werte, angezeigt wird T(c)
    const note = el('input'); note.type = 'text'; note.maxLength = 300; note.placeholder = T('Notiz (optional), z. B. mit Erweiterung, Sleeves'); note.autocomplete = 'off'; note.setAttribute('aria-label', T('Notiz'));
    if (i) { title.value = i.title; price.value = i.price || ''; cond.value = i.condition || ''; note.value = i.note || ''; }
    return { title, price, cond, note };
  }
  /** Eigenes Angebot ändern (Titel, Preis, Zustand, Notiz); Status bleibt. */
  function itemEditForm(i){
    const f = el('div', 'mk-compose'), { title, price, cond, note } = itemFields(i);
    const save = btn(T('Speichern'), 'btn-primary btn-sm', async () => {
      gErr('');
      if (!title.value.trim()) { title.focus(); gErr(T('Bitte den Namen des Spiels eingeben.')); return; }
      save.disabled = true;
      try { await backend.updateItem(i.id, i.seller.id, {title: title.value.trim(), price: price.value.trim(), condition: cond.value, note: note.value.trim()}); mkEdit = ''; toast(T('Angebot geändert')); await loadMarket(); }
      catch (e) { gErr(T(e.message)); save.disabled = false; }
    });
    const row = el('div', 'gm-tools'); row.append(price, cond);
    const acts = el('div', 'row2'); acts.append(btn(T('Abbrechen'), 'btn-ghost btn-sm', () => { mkEdit = ''; renderMarket(); }), save);
    f.append(title, row, note, acts);
    return f;
  }
  let mkAddOpen = false, wishAddOpen = false; // Formulare erst nach „+“ – zuerst kommt die Liste (wie bei „Mitgebracht“)
  const formHead = (title, close) => { const h = el('div', 'row2'); h.append(el('b', null, title), btn(T('Schließen'), 'btn-ghost btn-sm', close)); return h; };
  function renderMarketAdd(){
    const box = $('mk-add'); box.replaceChildren(); box.classList.toggle('closed', !mkAddOpen);
    if (!mkAddOpen) { if (!ctx.conOver) box.append(btn(T('Spiel anbieten'), 'btn-soft', () => { mkAddOpen = true; renderMarketAdd(); const f = box.querySelector('input,select'); if (f) f.focus(); }, 'plus')); return; }
    box.append(formHead(T('Ich verkaufe'), () => { mkAddOpen = false; renderMarketAdd(); }));
    const getName = personPicker(box);
    const { title, price, cond, note } = itemFields();
    const add = btn(T('Anbieten'), 'btn-primary', async () => {
      gErr(''); add.disabled = true;
      try {
        if (!title.value.trim()) { title.focus(); throw new Error(T('Bitte den Namen des Spiels eingeben.')); }
        const name = await getName();
        await backend.addItem(name, {title: title.value.trim(), price: price.value.trim(), condition: cond.value, note: note.value.trim()});
        toast(tf('„{*}“ steht im Flohmarkt', title.value.trim())); mkAddOpen = false; renderMarketAdd(); await loadMarket();
      } catch (e) { claimErr($('games-error'), e, add); }
      finally { add.disabled = false; }
    }, 'plus');
    const row = el('div', 'gm-tools'); row.append(price, cond);
    box.append(title, row, note, add); // Absenden zuletzt, nach den freiwilligen Angaben
  }
  function renderMarket(){
    const q = norm($('mk-q').value.trim()), list = $('mk-list'); list.replaceChildren();
    const ids = new Set(backend.myPeople().map(p => p.id)), own = market.items.filter(i => ids.has(i.seller.id)).length;
    // „Nur eigene“: nur mit angemeldeter Person, die etwas anbietet
    $('mk-mine').hidden = !own; if (!own) mkMine = false; $('mk-mine').setAttribute('aria-pressed', String(mkMine));
    const shown = market.items.filter(i => (!mkFree || i.status === 'available') && (!mkMine || ids.has(i.seller.id)) && (!q || norm(i.title + ' ' + i.seller.name + ' ' + i.seller.nickname + ' ' + i.note).includes(q)));
    const avail = market.items.filter(i => i.status === 'available').length;
    const availTxt = tf('{*} verfügbar', avail), ownTxt = own ? tf('{*} von dir', own) : '';
    // jedes Stück für sich, damit die Übersetzung greift
    $('mk-count').replaceChildren(); if (market.items.length) [plural(market.items.length, 'Angebot', 'Angebote'), availTxt, ownTxt].filter(Boolean).forEach((x, n) => { if (n) $('mk-count').append(' · '); $('mk-count').append(el('span', null, x)); });
    if (!shown.length) { list.append(el('p', 'help', market.items.length ? T('Nichts passt zur Suche.') : T('Noch bietet niemand etwas an.'))); return; }
    shown.forEach(i => {
      const mine = ids.has(i.seller.id), it = el('article', 'gm-item' + (i.status === 'sold' ? ' sold' : ''));
      const h = el('div', 'gm-title'); h.append(noTr(el('span', null, i.title)));
      if (i.price) h.append(noTr(el('span', 'mk-price', i.price)));
      it.append(h);
      const row = el('div', 'gm-owner');
      row.append(el('span', null, (mine ? T('Dein Angebot') : tf('von {*}', withNick(i.seller.name, i.seller.nickname)))));
      if (i.condition) row.append(el('span', 'badge', T(i.condition)));
      const st = MK_STATUS[i.status] || MK_STATUS.available; row.append(el('span', 'badge ' + (st[0] || 'lend'), st[1]));
      if (i.note) row.append(noTr(el('p', 'gm-note', i.note)));
      it.append(row);
      const acts = el('div', 'gm-owner');
      if (mine || ctx.adminKey) {
        const setSt = (status, label) => btn(label, 'btn-ghost btn-sm', async () => { try { await backend.updateItem(i.id, i.seller.id, {status}); await loadMarket(); } catch (e) { gErr(T(e.message)); } });
        acts.append(btn(mkEdit === i.id ? T('Abbrechen') : T('Bearbeiten'), 'btn-ghost btn-sm', () => { mkEdit = mkEdit === i.id ? '' : i.id; renderMarket(); }, mkEdit === i.id ? null : 'edit'));
        if (i.status !== 'available') acts.append(setSt('available', T('Wieder verfügbar')));
        if (i.status === 'available') acts.append(setSt('reserved', T('Reserviert')));
        if (i.status !== 'sold') acts.append(setSt('sold', T('Verkauft')));
        acts.append(btn(T('Entfernen'), 'btn-ghost btn-sm', async () => {
          if (!(await confirmDialog(tf('„{*}“ entfernen?', i.title), T('Das Angebot und alle Nachrichten dazu verschwinden.'), T('Entfernen'), true))) return;
          try { await backend.deleteItem(i.id, i.seller.id); await loadMarket(); } catch (e) { gErr(T(e.message)); }
        }, 'trash'));
        if (mine) acts.append(btn(T('Nachrichten'), 'btn-soft btn-sm', () => setGTab('inbox'), 'chat'));
      }
      if (!mine && i.status !== 'sold') acts.append(btn(mkCompose === i.id ? T('Abbrechen') : tf('Nachricht an {*}', i.seller.name), mkCompose === i.id ? 'btn-ghost btn-sm' : 'btn-primary btn-sm', () => { mkCompose = mkCompose === i.id ? '' : i.id; renderMarket(); }, mkCompose === i.id ? null : 'chat'));
      if (!mine) acts.append(btn(T('Melden'), 'btn-ghost btn-sm', () => openReport('market', i.id, i.title), 'flag'));
      if (acts.childElementCount) it.append(acts);
      if (mkEdit === i.id && (mine || ctx.adminKey)) it.append(itemEditForm(i));
      if (mkCompose === i.id && !mine) {
        const c = el('div', 'mk-compose'), getName = personPicker(c);
        const ta = el('textarea'); ta.maxLength = 500; ta.placeholder = T('z. B. Ich hätte Interesse – wann und wo können wir uns treffen?'); ta.setAttribute('aria-label', T('Nachricht'));
        const send = btn(T('Senden'), 'btn-primary', async () => {
          gErr(''); send.disabled = true;
          try {
            if (!ta.value.trim()) { ta.focus(); throw new Error(T('Bitte eine Nachricht eingeben.')); }
            const name = await getName(), me = backend.myPeople().find(p => nameKey(p.name) === nameKey(name));
            if (me && me.id === i.seller.id) throw new Error(T('Das ist dein eigenes Angebot.'));
            await backend.sendMarketMessage(i.id, me.id, ta.value.trim());
            mkCompose = ''; toast(tf('Nachricht an {*} gesendet', i.seller.name)); setGTab('inbox');
          } catch (e) { claimErr($('games-error'), e, send); }
          finally { send.disabled = false; }
        }, 'chat');
        c.append(ta, send); enterSends(ta, send); it.append(c); setTimeout(() => ta.focus(), 0);
      }
      list.append(it);
    });
  }
  $('mk-q').addEventListener('input', renderMarket);
  $('mk-free').addEventListener('click', () => { mkFree = !mkFree; $('mk-free').setAttribute('aria-pressed', String(mkFree)); renderMarket(); });
  $('mk-mine').addEventListener('click', () => { mkMine = !mkMine; renderMarket(); });

  /** „Melden“ an einer Nachricht von anderen */
  const flag = (kind, m, me) => { const b = btn(T('Melden'), 'bub-flag', () => openReport(kind, m.id, m.text, me)); return b; };
  /* ---------- Flohmarkt-Nachrichten ---------- */
  let threads = [], dms = [], openThread = '', openDm = '';
  const thKey = t => t.itemId + '|' + t.buyerId + '|' + t.me.id;
  async function loadInbox(){
    if (!backend.myPeople().length) { $('inbox-list').replaceChildren(...[hostBox, el('p', 'help', T('Hier erscheinen deine Gespräche aus dem Flohmarkt. Schreib einem Verkäufer oder biete selbst etwas an.'))].filter(Boolean)); return; }
    try { [threads, dms] = await Promise.all([backend.inbox(), backend.dmInbox()]); } catch (e) { gErr(T(e.message)); }
    renderInbox(); syncMarketDot();
  }
  // Antwortfelder je Gespräch: bleiben beim Neuaufbau (neue Nachricht) samt angefangenem Text erhalten
  const composes = new Map(); // Schlüssel wie openDm (zwei Teile) bzw. thKey (drei Teile)
  let hostBox = null; // „Nachricht an …“ an den Ersteller eines Tisches, ebenso
  function compose(key, submit){
    let c = composes.get(key); if (c) return c;
    const ta = el('textarea'); ta.maxLength = 500; ta.placeholder = T('Antwort schreiben …'); ta.setAttribute('aria-label', T('Antwort'));
    const send = btn(T('Senden'), 'btn-primary btn-sm', async () => {
      if (!ta.value.trim()) { ta.focus(); return; }
      send.disabled = true; gErr('');
      try { await submit(ta.value.trim()); ta.value = ''; await loadInbox(); } catch (e) { gErr(T(e.message)); } finally { send.disabled = false; }
    }, 'chat');
    c = el('div', 'mk-compose'); c.append(ta, send); enterSends(ta, send); composes.set(key, c);
    return c;
  }
  function renderInbox(){ keepFocus($('inbox-list'), drawInbox); }
  function drawInbox(){
    const list = $('inbox-list'); list.replaceChildren(...(hostBox ? [hostBox] : []));
    if (!threads.length && !dms.length) { list.append(el('p', 'help', T('Noch keine Gespräche. Unter „Mitgebracht“ kannst du Mitbringern schreiben, im „Flohmarkt“ Verkäufern.'))); return; }
    // Direktnachrichten (z. B. an Mitbringer)
    const multiDm = new Set(dms.map(c => c.me.id)).size > 1;
    dms.forEach(cv => {
      const k = cv.me.id + '|' + cv.other.id, open = openDm === k, it = el('article', 'gm-item');
      const head = el('button', 'th-head'); head.type = 'button'; head.setAttribute('aria-expanded', String(open));
      const topic = [...cv.messages].reverse().find(m => m.topic);
      head.append(noTr(el('b', null, withNick(cv.other.name, cv.other.nickname))), (() => { const s = el('small'); s.append(topic ? el('span', null, topic.topic) : el('span', null, T('Nachricht'))); if (multiDm) s.append(' · ', el('span', null, tf('als {*}', cv.me.name))); return s; })());
      if (cv.unread) head.append(el('span', 'tab-n', String(cv.unread)));
      head.addEventListener('click', async () => {
        openDm = open ? '' : k; renderInbox();
        if (!open && cv.unread) { try { await backend.dmRead(cv.me.id, cv.other.id); cv.unread = 0; await loadInbox(); } catch (_) {} }
      });
      it.append(head);
      if (!open) { const last = cv.messages[cv.messages.length - 1]; const pv = el('p', 'th-prev'); if (last.mine) pv.append(T('Du: ')); pv.append(noTr(el('span', null, last.text))); it.append(pv); }
      else {
        const bub = el('div', 'bubbles');
        cv.messages.forEach(m => { const b = el('div', 'bubble' + (m.mine ? ' mine' : '')); b.append(noTr(el('span', null, m.text)), el('small', null, (m.topic ? m.topic + ' · ' : '') + fmtWhen(m.atMs))); if (!m.mine) b.append(flag('dm', m, cv.me.id)); bub.append(b); });
        // Thema erst beim Senden nachschlagen: inzwischen kann eine Nachricht mit anderem Thema gekommen sein
        it.append(bub, compose(k, text => {
          const now = dms.find(x => x.me.id + '|' + x.other.id === k) || cv, about = [...now.messages].reverse().find(m => m.topic);
          return backend.sendDm(cv.me.id, cv.other.id, text, about ? about.topic : '');
        }));
      }
      list.append(it);
    });
    if (threads.length && dms.length) list.append(el('div', 'gm-sub-h', T('Flohmarkt')));
    const multi = new Set(threads.map(t => t.me.id)).size > 1;
    threads.forEach(t => {
      const k = thKey(t), open = openThread === k, it = el('article', 'gm-item');
      const head = el('button', 'th-head'); head.type = 'button'; head.setAttribute('aria-expanded', String(open));
      head.append(noTr(el('b', null, t.title)), (() => { const s = el('small'); s.append(el('span', null, T(t.role === 'seller' ? 'Interesse von ' : 'Verkäufer: ')), el('span', null, withNick(t.other.name, t.other.nickname))); if (multi) s.append(' · ', el('span', null, tf('als {*}', t.me.name))); return s; })());
      if (t.status !== 'available') head.append(el('span', 'badge ' + (t.status === 'sold' ? 'sold' : 'reserved'), !t.reservedForThem ? (t.status === 'sold' ? T('Verkauft') : T('Reserviert')) : t.status === 'sold' ? (t.role === 'seller' ? tf('Verkauft an {*}', t.other.name) : T('Verkauft an dich')) : (t.role === 'seller' ? tf('Reserviert für {*}', t.other.name) : T('Reserviert für dich'))));
      if (t.unread) head.append(el('span', 'tab-n', String(t.unread)));
      head.addEventListener('click', async () => {
        openThread = open ? '' : k; renderInbox();
        if (!open && t.unread) { try { await backend.markRead(t.me.id, t.itemId, t.buyerId); t.unread = 0; await loadInbox(); } catch (_) {} }
      });
      it.append(head);
      if (!open) { const last = t.messages[t.messages.length - 1]; const pv = el('p', 'th-prev'); if (last.mine) pv.append(T('Du: ')); pv.append(noTr(el('span', null, last.text))); it.append(pv); }
      else {
        const bub = el('div', 'bubbles');
        t.messages.forEach(m => { const b = el('div', 'bubble' + (m.mine ? ' mine' : '')); b.append(noTr(el('span', null, m.text)), el('small', null, fmtWhen(m.atMs))); if (!m.mine) b.append(flag('marketmsg', m, t.me.id)); bub.append(b); });
        it.append(bub);
        if (t.role === 'seller' && t.status !== 'sold') {
          const acts = el('div', 'gm-owner');
          acts.append(btn(tf('Für {*} reservieren', t.other.name), 'btn-ghost btn-sm', async () => { try { await backend.updateItem(t.itemId, t.me.id, {status: 'reserved', buyerId: t.buyerId}); await loadInbox(); } catch (e) { gErr(T(e.message)); } }));
          acts.append(btn(tf('An {*} verkauft', t.other.name), 'btn-soft btn-sm', async () => { try { await backend.updateItem(t.itemId, t.me.id, {status: 'sold', buyerId: t.buyerId}); await loadInbox(); toast(T('Als verkauft markiert')); } catch (e) { gErr(T(e.message)); } }));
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
      box.append(btn(T('Spiel eintragen'), 'btn-soft', () => { gmAddOpen = true; renderGameAdd(); const f = box.querySelector('input,select'); if (f) f.focus(); }, 'plus'));
      return;
    }
    const mine = backend.myPeople();
    const head = el('div', 'row2'); head.append(el('b', null, T('Ich bringe mit')), btn(T('Schließen'), 'btn-ghost btn-sm', () => { gmAddOpen = false; renderGameAdd(); }));
    box.append(head);
    let who = null, nm = null, nl = null, nick = null, pin = null;
    if (mine.length > 1) { who = el('select'); who.setAttribute('aria-label', T('Wer bringt es mit?')); mine.forEach(p => who.append(new Option(withNick(p.name, p.nickname), p.name))); box.append(who); }
    else if (!mine.length && closedBoard()) { loginPrompt(box, T('Spiele eintragen')); return; }
    else if (!mine.length) {
      box.append(el('p', 'help', T('Zum Eintragen kurz mit Name und PIN anmelden – wie beim Mitspielen. Neu hier? Dann wählst du jetzt deinen Namen und deine PIN.')));
      ({ nm, nl, nick } = nameInputs()); pin = pinInput(T('Deine PIN'), '····');
      const g = el('div', 'gm-tools'); g.append(...[nm, nl, nick].filter(Boolean), pin); box.append(g);
    } else box.append(el('p', 'help', tf('als {*}', withNick(mine[0].name, mine[0].nickname))));
    const title = el('input'); title.type = 'text'; title.maxLength = 100; title.placeholder = T('Welches Spiel?'); title.autocomplete = 'off'; title.setAttribute('aria-label', T('Spiel')); title.setAttribute('list', 'game-list');
    const note = el('input'); note.type = 'text'; note.maxLength = 120; note.placeholder = T('Notiz (optional), z. B. mit Erweiterung'); note.autocomplete = 'off'; note.setAttribute('aria-label', T('Notiz'));
    const lend = el('input'); lend.type = 'checkbox'; lend.id = 'gm-new-lend';
    const lab = el('label', 'gm-check'); lab.htmlFor = 'gm-new-lend'; lab.append(lend, el('span', null, T('Darf auch ohne mich gespielt werden (verleihbar)')));
    const add = btn(T('Eintragen'), 'btn-primary', async () => {
      gErr(''); add.disabled = true;
      try {
        if (!title.value.trim()) { title.focus(); throw new Error(T('Bitte den Namen des Spiels eingeben.')); }
        let name = who ? who.value : mine.length ? mine[0].name : '';
        if (!mine.length) {
          name = await nameFromInputs(nm, nl);
          if (!/^\d{4}$/.test(pin.value.trim())) { pin.focus(); throw new Error(T('Bitte deine PIN (4 Ziffern) eingeben.')); }
          await backend.ensurePerson(name, pin.value.trim(), nick ? nick.value.trim() : '');
          ctx.forceRefresh();
        }
        await backend.addGame(name, title.value.trim(), lend.checked, note.value.trim());
        toast(tf('„{*}“ eingetragen', title.value.trim()));
        gmAddOpen = false; renderGameAdd(); await loadGames();
      } catch (e) { claimErr($('games-error'), e, add); }
      finally { add.disabled = false; }
    }, 'plus');
    box.append(title, note, lab, add); // Absenden zuletzt, nach den freiwilligen Angaben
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
    $('gm-count').textContent = games.length ? tf('{*} von {*} · {*} verleihbar', plural(titles, 'Spiel', 'Spiele'), plural(new Set(games.map(g => g.personId)).size, 'Person', 'Personen'), games.filter(g => g.lendable).length) : '';
    // Heatmap: Interesse je Titel; Stufe 1–5 (ab 5 Stimmen skaliert am beliebtesten Spiel)
    const heat = backend.gameHeat(), maxH = Math.max(5, ...Object.values(heat));
    const lvl = n => n ? Math.max(1, Math.min(5, Math.ceil(5 * n / maxH))) : 0;
    if (games.length) {
      const lg = el('span', 'gm-legend'); lg.setAttribute('aria-hidden', 'true');
      [1, 2, 3, 4, 5].forEach(i => { const c = el('i', 'gm-heat h' + i); c.style.cssText = 'width:12px;height:12px;border-radius:3px;display:inline-block'; lg.append(c); });
      $('gm-count').append(T(' · Interesse: wenig '), lg, ' ', el('span', null, T('viel')));
    }
    const hh = $('gm-heat-help');
    hh.hidden = !games.length;
    hh.textContent = !myInt ? '' : myInt.allowed ? T('Tippe auf „Will ich spielen“, damit alle sehen, welche Spiele gefragt sind.') : T(myInt.why);
    if (!shown.length) { list.append(el('p', 'help', games.length ? T('Nichts passt zur Suche.') : T('Noch hat niemand ein Spiel eingetragen. Fang gern an!'))); return; }
    [...groups.entries()].sort((x, y) => (gmHot ? (heat[y[0]] || 0) - (heat[x[0]] || 0) : 0) || x[1][0].title.localeCompare(y[1][0].title, 'de')).forEach(([k, items]) => {
      items.sort((x, y) => (y.lendable - x.lendable) || x.name.localeCompare(y.name, 'de')); // verleihbare zuerst
      const open = gmOpen === k, planned = tablesFor(items[0].title), lend = items.filter(g => g.lendable).length;
      const it = el('article', 'gm-item gm-group' + (open ? ' open' : ''));
      // Kopf: Titel + Zusammenfassung; antippen = geplante Tische und Mitbringer im Detail
      const head = el('button', 'gm-head'); head.type = 'button'; head.setAttribute('aria-expanded', String(open));
      const tl = el('span', 'gm-ht'); tl.append(noTr(el('b', null, items[0].title)));
      // Jeder Teil ein eigenes Stück (übersetzbar), der Name bleibt unübersetzt
      const who = () => { const s = el('span'); s.append(el('span', null, T(items[0].lendable ? 'von' : 'nur mit')), ' ', el('span', null, withNick(items[0].name, items[0].nickname))); return s; };
      const facts = items.length > 1 ? [el('span', null, tf('{*}× mitgebracht', items.length)), el('span', null, lend ? tf('{*} verleihbar', lend) : T('keins verleihbar'))]
        : [who(), items[0].lendable ? el('span', null, T('verleihbar')) : null];
      facts.push(el('span', null, planned.length ? plural(planned.length, 'Tisch geplant', 'Tische geplant') : T('noch kein Tisch')));
      const sm = el('small'); facts.filter(Boolean).forEach((f, i) => { if (i) sm.append(' · '); sm.append(f); }); tl.append(sm);
      const chev = icon('chev'); chev.setAttribute('class', 'i ct-i');
      head.append(tl, chev);
      head.addEventListener('click', () => { gmOpen = open ? '' : k; gmMsg = ''; renderGames(); });
      const n = heat[k] || 0, hc = el('span', 'gm-heat' + (lvl(n) ? ' h' + lvl(n) : ''));
      hc.setAttribute('role', 'img'); hc.setAttribute('aria-label', plural(n, 'Person will', 'Personen wollen') + ' ' + T('das spielen'));
      hc.title = hc.getAttribute('aria-label');
      hc.append(String(n), el('small', null, n === 1 ? T('will') : T('wollen')));
      const top = el('div', 'gm-top'); top.append(hc, head);
      if (myInt && myInt.allowed) {
        const on = myInt.keys.has(k), w = el('button', 'gm-want'); w.type = 'button'; w.setAttribute('aria-pressed', String(on));
        w.setAttribute('aria-label', tf(on ? 'Interesse zurücknehmen: {*}' : 'Will ich spielen: {*}', items[0].title));
        w.append(on ? '★' : '☆', el('span', 'gm-want-t', T('Will ich spielen')));
        w.addEventListener('click', async () => {
          w.disabled = true;
          try {
            const r = await backend.setGameInterest(myInt.personId, items[0].title, !on);
            if (r.on) myInt.keys.add(k); else myInt.keys.delete(k);
            heat[k] = r.count; renderGames();
          } catch (e) { gErr(T(e.message)); w.disabled = false; }
        });
        top.append(w);
      }
      it.append(top);
      if (open) {
        // Geplante Tische mit diesem Spiel
        const tb = el('div', 'gm-sub'); tb.append(el('div', 'gm-sub-h', T('Geplante Tische')));
        if (planned.length) planned.forEach(t => {
          const r = el('button', 'gm-table'); r.type = 'button';
          const when = el('span', null, T(SHORT[t.tag] + ' ' + t.uhrzeit)); if (whereOf(t)) when.append(' · ', whereEl(t));
          r.append(when, el('small', null, t.anzahl + '/' + t.maxSpieler + ' · ' + (t.teilnehmer.some(p => p.me) ? T('du bist dabei') : free(t) ? (free(t) === 1 ? T('1 Platz frei') : tf('{*} Plätze frei', free(t))) : T('voll'))));
          r.addEventListener('click', () => { $('gamesmodal').close(); focusTable(t.id); });
          tb.append(r);
        });
        else tb.append(el('p', 'help', T('Noch kein Tisch mit diesem Spiel.')));
        if (!ctx.conOver) tb.append(btn(T('Tisch mit diesem Spiel eröffnen'), 'btn-soft btn-sm', () => { $('gamesmodal').close(); openNew(); $('spiel').value = items[0].title; $('spiel').dispatchEvent(new Event('input', {bubbles: true})); }, 'plus'));
        it.append(tb);
      }
      // Mitbringer: je Person eine klare Zeile
      const ow = el('div', 'gm-owners');
      items.forEach(g => {
        const row = el('div', 'gm-row');
        const who = el('div', 'gm-who');
        const nm = el('span', 'gm-name'); nm.append(withNick(g.name, g.nickname)); if (g.mine) nm.append(el('span', 'p-tag', T('DU')));
        who.append(nm, el('span', 'badge ' + (g.lendable ? 'lend' : ''), g.lendable ? T('verleihbar') : T('spielt mit')));
        if (g.note) who.append(noTr(el('span', 'gm-note', g.note)));
        row.append(who);
        const acts = el('div', 'acts');
        if (g.mine || ctx.adminKey) {
          acts.append(btn(g.lendable ? T('Nicht verleihen') : T('Verleihbar'), 'btn-ghost btn-sm', async () => {
            try { await backend.updateGame(g.id, g.personId, g.title, !g.lendable, g.note); await loadGames(); } catch (e) { gErr(T(e.message)); }
          }));
          acts.append(btn(T('Entfernen'), 'btn-ghost btn-sm', async () => {
            if (!(await confirmDialog(tf('„{*}“ entfernen?', g.title), tf('Der Eintrag von {*} verschwindet aus der Liste.', g.name), T('Entfernen'), true))) return;
            try { await backend.deleteGame(g.id, g.personId); await loadGames(); } catch (e) { gErr(T(e.message)); }
          }, 'trash'));
        }
        if (!g.mine) acts.append(btn(gmMsg === g.id ? T('Abbrechen') : T('Nachricht'), gmMsg === g.id ? 'btn-ghost btn-sm' : 'btn-soft btn-sm', () => { gmMsg = gmMsg === g.id ? '' : g.id; renderGames(); }, gmMsg === g.id ? null : 'chat'));
        if (!g.mine) acts.append(btn(T('Melden'), 'btn-ghost btn-sm', () => openReport('game', g.id, g.title), 'flag'));
        if (acts.childElementCount) row.append(acts);
        ow.append(row);
        if (gmMsg === g.id) {
          const c = el('div', 'mk-compose'), getName = personPicker(c);
          const ta = el('textarea'); ta.maxLength = 500; ta.placeholder = tf('z. B. Bringst du „{*}“ am Samstag mit? Ich würde es gern spielen.', g.title); ta.setAttribute('aria-label', tf('Nachricht an {*}', g.name));
          const send = btn(T('Senden'), 'btn-primary', async () => {
            gErr(''); send.disabled = true;
            try {
              if (!ta.value.trim()) { ta.focus(); throw new Error(T('Bitte eine Nachricht eingeben.')); }
              const name = await getName(), me = backend.myPeople().find(p => nameKey(p.name) === nameKey(name));
              await backend.sendDm(me.id, g.personId, ta.value.trim(), 'Spiel: ' + g.title); // i18n-ok: Thema der Nachricht, wird so gespeichert
              gmMsg = ''; toast(tf('Nachricht an {*} gesendet', g.name)); setGTab('inbox');
            } catch (e) { claimErr($('games-error'), e, send); }
            finally { send.disabled = false; }
          }, 'chat');
          c.append(ta, send); enterSends(ta, send); ow.append(c); setTimeout(() => ta.focus(), 0);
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
    const may = !!(myInt && myInt.allowed), openWish = v => { wishAddOpen = v; renderWishes(); const f = v && add.querySelector('input,select'); if (f) f.focus(); };
    add.classList.toggle('closed', may && !wishAddOpen);
    if (!may) add.append(el('b', null, T('Ich wünsche mir'))); else if (wishAddOpen) add.append(formHead(T('Ich wünsche mir'), () => openWish(false)));
    if (may && !wishAddOpen) add.append(btn(T('Spiel wünschen'), 'btn-soft', () => openWish(true), 'plus'));
    else if (!may) add.append(el('p', 'help', myInt ? T(myInt.why.replace('Interesse zeigen', 'Spiele wünschen').replace('Zum Interesse-Zeigen', 'Zum Wünschen')) : T('Lädt …')));
    else {
      const title = el('input'); title.type = 'text'; title.maxLength = 100; title.placeholder = T('Welches Spiel?'); title.autocomplete = 'off'; title.setAttribute('aria-label', T('Gewünschtes Spiel')); title.setAttribute('list', 'wish-game-list');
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
        hint.textContent = !title.value.trim() ? '' : brought.has(k) ? tf('„{*}“ bringt schon jemand mit – tippe unter „Mitgebracht“ auf „Will ich spielen“.', brought.get(k))
          : w ? tf('„{*}“ wünscht sich schon jemand{*}', w.title, myInt.keys.has(k) ? T(' – du auch.') : T(' – „Wünschen“ zählt als deine Stimme.')) : '';
      };
      title.addEventListener('input', check);
      const go = btn(T('Wünschen'), 'btn-primary', async () => {
        gErr(''); go.disabled = true;
        try {
          if (!title.value.trim()) { title.focus(); throw new Error(T('Bitte den Namen des Spiels eingeben.')); }
          await backend.addWish(myInt.personId, title.value.trim()); toast(tf('„{*}“ gewünscht', title.value.trim()));
          myInt.keys.add(gameKey(title.value.trim())); wishAddOpen = false; await loadGames();
        } catch (e) { gErr(T(e.message)); } finally { go.disabled = false; }
      }, 'plus');
      title.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go.click(); } });
      add.append(el('p', 'help', tf('als {*}', myInt.name)), title, hint, dl, go);
    }
    if (!wishes.length) { list.append(el('p', 'help', T('Noch hat sich niemand ein Spiel gewünscht.'))); return; }
    wishes.slice().sort((a, b) => (heat[b.key] || 0) - (heat[a.key] || 0) || a.title.localeCompare(b.title, 'de')).forEach(w => {
      const n = heat[w.key] || 0, it = el('article', 'gm-item'), top = el('div', 'gm-top');
      const hc = el('span', 'gm-heat' + (n ? ' h' + Math.min(5, n) : '')); hc.setAttribute('role', 'img'); hc.setAttribute('aria-label', plural(n, 'Person will', 'Personen wollen') + ' ' + T('das spielen'));
      hc.append(String(n), el('small', null, n === 1 ? T('will') : T('wollen')));
      const tl = el('span', 'gm-ht'); tl.append(noTr(el('b', null, w.title)), el('small', null, tf('gewünscht von {*}', withNick(w.name, w.nickname))));
      top.append(hc, tl);
      if (myInt && myInt.allowed && !w.mine) {
        const on = myInt.keys.has(w.key), b = el('button', 'gm-want'); b.type = 'button'; b.setAttribute('aria-pressed', String(on));
        b.setAttribute('aria-label', tf(on ? 'Stimme zurücknehmen: {*}' : 'Will ich auch: {*}', w.title));
        b.append(on ? '★' : '☆', el('span', 'gm-want-t', T('Will ich auch')));
        b.addEventListener('click', async () => {
          b.disabled = true;
          try { const r = await backend.setGameInterest(myInt.personId, w.title, !on); if (r.on) myInt.keys.add(w.key); else myInt.keys.delete(w.key); heat[w.key] = r.count; renderWishes(); }
          catch (e) { gErr(T(e.message)); b.disabled = false; }
        });
        top.append(b);
      }
      it.append(top);
      const acts = el('div', 'wish-acts');
      // „Bring ich mit“: trägt das Spiel bei den mitgebrachten ein (als die eigene Person auf diesem Gerät)
      if (mine.length && !ctx.conOver) acts.append(btn(T('Bring ich mit'), 'btn-soft btn-sm', async () => {
        const me = mine.length > 1 && myInt && myInt.name ? mine.find(p => p.name === myInt.name) || mine[0] : mine[0];
        if (!(await confirmDialog(tf('„{*}“ mitbringen?', w.title), tf('{*} steht dann bei den mitgebrachten Spielen. Alle, die es sich gewünscht haben, bekommen Bescheid.', me.name), T('Bring ich mit')))) return;
        try { await backend.addGame(me.name, w.title, false, ''); toast(tf('Danke! „{*}“ steht jetzt bei den mitgebrachten Spielen.', w.title)); await loadGames(); }
        catch (e) { claimErr($('games-error'), e); }
      }, 'plus'));
      if (w.mine || ctx.adminKey) acts.append(btn(T('Entfernen'), 'btn-ghost btn-sm', async () => {
        if (!(await confirmDialog(tf('Wunsch „{*}“ entfernen?', w.title), T('Der Wunsch und die Stimmen dazu verschwinden.'), T('Entfernen'), true))) return;
        try { await backend.deleteWish(w.title, w.personId); await loadGames(); } catch (e) { gErr(T(e.message)); }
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
  const openHostMsg = t => openMsg(t.hostId, t.ersteller, 'Tisch: ' + t.spiel + ' (' + SHORT[t.tag] + ' ' + t.uhrzeit + ')', // i18n-ok: Thema der Nachricht, wird so gespeichert
    tf('Zum Tisch „{*}“ · {*}, {*} Uhr. Die Antwort kommt hier unter „Nachrichten“.', t.spiel, DAYS[t.tag], t.uhrzeit), T('z. B. Kann ich auch ohne Regelkenntnis mitspielen?'));
  /** Nachricht schreiben: öffnet „Nachrichten“ mit dem leeren Feld (true = offen). */
  function openMsg(toId, toName, topic, help, example){
    openGames('inbox');
    const box = $('inbox-list'), c = el('div', 'gm-add');
    c.append(el('b', null, tf('Nachricht an {*}', toName)), el('p', 'help', help));
    const getName = personPicker(c);
    const ta = el('textarea'); ta.maxLength = 500; ta.placeholder = example; ta.setAttribute('aria-label', tf('Nachricht an {*}', toName));
    const send = btn(T('Senden'), 'btn-primary', async () => {
      gErr(''); send.disabled = true;
      try {
        if (!ta.value.trim()) { ta.focus(); throw new Error(T('Bitte eine Nachricht eingeben.')); }
        const name = await getName(), mePerson = backend.myPeople().find(p => nameKey(p.name) === nameKey(name));
        await backend.sendDm(mePerson.id, toId, ta.value.trim(), topic);
        toast(tf('Nachricht an {*} gesendet', toName)); hostBox = null; await loadInbox();
      } catch (e) { claimErr($('games-error'), e, send); }
      finally { send.disabled = false; }
    }, 'chat');
    const wrap = el('div', 'mk-compose'); wrap.append(ta, send); c.append(wrap); enterSends(ta, send);
    hostBox = c;
    setTimeout(() => { box.prepend(c); ta.focus(); }, 400);
    return true;
  }


  let lastInboxJson = '';
  /** Nach jedem Abruf der Pinnwand: Punkt für Ungelesenes, offenes Postfach bei neuen Nachrichten neu laden. */
  function onBoard(){
    syncMarketDot();
    if ($('gamesmodal').open && gTab === 'inbox' && String(backend.marketUnread()) !== lastInboxJson) { lastInboxJson = String(backend.marketUnread()); loadInbox(); }
  }
  /** Live: neue Nachricht. */
  function onInbox(){ syncMarketDot(); if ($('gamesmodal').open && gTab === 'inbox') loadInbox(); }

  return { openGames, openHostMsg, openMsg, syncDot: syncMarketDot, onBoard, onInbox };
});
})();
