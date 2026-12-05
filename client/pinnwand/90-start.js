// Start der Pinnwand: Zwischenspeicher, erster Abruf, Live-Verbindung; Nachricht an den Ersteller; kleine Handys.
// Teil der Pinnwand – zusammengefügt von tools/pinnwand-bauen.mjs zu public/pinnwand.js (ein Block, gemeinsamer Gültigkeitsbereich).
  // Geschlossene Pinnwand (Server setzt body.pending): nichts aus dem Zwischenspeicher zeigen, bevor der Server den Zugang bestätigt
  const pendingAccess = document.body.classList.contains('pending');
  if (!pendingAccess) loadCache();
  render();
  let paramsDone = false;
  refresh().then(readParams).then(async p => {
    if (p.admin && String(p.admin) !== adminKey) await enableAdmin(String(p.admin)); // schon aktiv (z. B. Home-Bildschirm-App) → kein erneuter Hinweis
    paramsDone = true; syncAddress(true);
    if (p.t) focusTable(String(p.t));
  });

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
        toast('Nachricht an ' + t.ersteller + ' gesendet'); await loadInbox();
      } catch (e) { gErr(claimMsg(e)); }
      finally { send.disabled = false; }
    }, 'chat');
    const wrap = el('div', 'mk-compose'); wrap.append(ta, send); c.append(wrap);
    setTimeout(() => { box.prepend(c); ta.focus(); }, 400);
  }


  /* ---------- Kleine Handys: Filterzeile beim Herunterscrollen einklappen ---------- */
  // Das Ein-/Ausklappen verschiebt den Inhalt; der Browser gleicht das per Scroll-Anker aus. Diese Ausgleichs-
  // Bewegung darf nicht als „Hochscrollen“ zählen, sonst klappt die Zeile im Wechsel auf und zu.
  let lastY = window.scrollY, quietUntil = 0;
  const setMin = on => { if (document.body.classList.contains('bar-min') === on) return; document.body.classList.toggle('bar-min', on); quietUntil = performance.now() + 300; };
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    if (performance.now() < quietUntil) { lastY = y; return; }
    const narrow = window.matchMedia('(max-width:760px)').matches;
    const past = y > $('list').offsetTop - 120, keep = !narrow || query.trim() || document.activeElement === $('q');
    if (keep || !past) setMin(false);
    else if (y < lastY - 12) setMin(false);
    else if (y > lastY + 6) setMin(true);
    lastY = y;
  }, {passive: true});

  // Live-Verbindung: Änderungen kommen sofort. Ohne Verbindung (z. B. Funkloch) fragt die App ersatzweise jede Minute nach.
  backend.startLive(() => { if (!busy) refresh(); }, () => { syncMarketDot(); if ($('gamesmodal').open && gTab === 'inbox') loadInbox(); if ($('chatmodal').open && chatTable) loadChat(); else if (!anyOpen()) render(); });
  let lastPoll = Date.now();
  setInterval(() => {
    tick();
    const due = backend.liveOk() ? 300e3 : 60e3;
    if (!busy && document.visibilityState === 'visible' && Date.now() - lastPoll >= due - 1000) { lastPoll = Date.now(); refresh(); }
  }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !busy && !anyOpen()) refresh(); });
