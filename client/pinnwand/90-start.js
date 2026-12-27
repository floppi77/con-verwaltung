  // Fußzeile neben „Impressum“: Name und Version der Software, führt zur Website
  if (window.CV_VERSION) $('app-link').textContent = 'Con-Verwaltung ' + window.CV_VERSION; // i18n-ok: Eigenname
  /* ---------- Kontext für die Module (feste Schnittstelle, siehe PinnwandModul in 00-kern.js) ----------
   * Werkzeuge und Aktionen als Funktionen; was sich zur Laufzeit ändert (Tische, Infos, Con vorbei, Admin), nur lesend über Getter. */
  const CTX = Object.freeze({
    // Werkzeuge
    $, el, btn, icon, toast, confirmDialog, openReport, pinInput, loginPrompt, personPicker, nameInputs, nameFromInputs, claimErr, keepFocus, enterSends, withLinks,
    nameKey, gameKey, norm, withNick, fmtWhen, whenTxt, plural, isQuizName, DAYS, SHORT, T, tf, pluralT,
    // Schnittstelle zum Server
    backend, call, auth,
    // Zustand (nur lesen)
    get tables(){ return tables; }, get INFOS(){ return INFOS; }, get conOver(){ return conOver; }, get adminKey(){ return adminKey; }, get conZone(){ return conZone; },
    get dayKeys(){ return dayKeys; }, // Con-Tage kommen erst mit dem ersten Abruf (vorher Do–So)
    closedBoard, nameMode, modOn, free, endOf, whereOf, whereEl, noTr, anyOpen,
    // Aktionen des Kerns
    render, refresh, forceRefresh: () => { lastJson = ''; return refresh(); }, focusTable, openNew, startSuggestion, openMsg: (...a) => modCall('spiele', 'openMsg', ...a), renderMsgHint, updateGameList,
  });
  /** Dateien der Module und welches Modul sie einschaltet („Spiele & Flohmarkt“ enthält die Nachrichten, daher mit der Pinnwand). */
  const MODULE_FILES = [['chat', 'chat'], ['statistik', 'statistik'], ['essen', 'essen'], ['spiele', 'pinnwand'], ['spielpartner', 'spielpartner']];
  const modRequested = new Set();
  /** Eingeschaltete Module nachladen – erst nach bestätigtem Zugang (Aufruf nach dem ersten erfolgreichen Abruf). */
  function loadModules(){
    for (const [file, need] of MODULE_FILES) {
      if (modRequested.has(file) || !modOn(need)) continue;
      modRequested.add(file);
      const s = document.createElement('script'); s.src = '/pinnwand-' + file + '.js?v=' + PINNWAND_BUILD; s.async = true;
      s.onerror = () => { modRequested.delete(file); };
      document.head.append(s);
    }
  }

// Start der Pinnwand: Zwischenspeicher, erster Abruf, Live-Verbindung; Nachricht an den Ersteller; kleine Handys.
// Teil der Pinnwand – zusammengefügt von tools/pinnwand-bauen.mjs zu public/pinnwand.js (ein Block, gemeinsamer Gültigkeitsbereich).
  // Geschlossene Pinnwand (Server setzt body.pending): nichts aus dem Zwischenspeicher zeigen, bevor der Server den Zugang bestätigt
  // Vorgabetexte im HTML (translate=no, damit nichts nachträglich übersetzt wird) einmal in die gewählte Sprache bringen
  for (const id of ['status-txt', 'con-over-h', 'device-h', 'device-sub', 'dauer-val', 'max-help', 'modal-title', 'save', 'join-h', 'join-save-txt', 'con-name']) { const n = $(id); if (n && !n.firstElementChild && n.textContent.trim()) n.textContent = T(n.textContent.trim()); }
  const pendingAccess = document.body.classList.contains('pending');
  if (!pendingAccess) loadCache();
  render();
  let paramsDone = false;
  refresh().then(readParams).then(async p => {
    loginFromHash();
    if (p.admin && String(p.admin) !== adminKey) await enableAdmin(String(p.admin)); // schon aktiv (z. B. Home-Bildschirm-App) → kein erneuter Hinweis
    paramsDone = true; syncAddress(true);
    if (p.t) focusTable(String(p.t));
    else if (p.tisch) openSpotLater(String(p.tisch)); // Tischaufsteller mit QR-Code (auch erst nach dem Anmelden)
  });

  /* ---------- Kleine Handys: Filterzeile beim Herunterscrollen einklappen; quer verschwindet die ganze Zeile mit Tagen und Filtern ---------- */
  // Das Ein-/Ausklappen verschiebt den Inhalt; der Browser gleicht das per Scroll-Anker aus. Diese Ausgleichs-
  // Bewegung darf nicht als „Hochscrollen“ zählen, sonst klappt die Zeile im Wechsel auf und zu.
  // Ganz oben neu geladen heißt: wieder ganz oben anfangen. Chrome merkt sich sonst das oberste Element und läuft ihm beim Aufbau der Liste
  // hinterher – die Seite landete dann weit unten, mit eingeklappter Filterzeile. Weiter unten stellt der Browser die Stelle wie gewohnt wieder her.
  window.addEventListener('pagehide', () => { try { history.scrollRestoration = window.scrollY > 0 ? 'auto' : 'manual'; } catch (_) { /* egal */ } });
  let lastY = window.scrollY, quietUntil = 0;
  const setMin = on => { if (document.body.classList.contains('bar-min') === on) return; document.body.classList.toggle('bar-min', on); quietUntil = performance.now() + 300; };
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    if (performance.now() < quietUntil) { lastY = y; return; }
    const narrow = window.matchMedia('(max-width:760px), (max-width:960px) and (max-height:540px) and (orientation:landscape) and (pointer:coarse)').matches; // i18n-ok
    const past = y > $('list').offsetTop - 120, keep = !narrow || query.trim() || document.activeElement === $('q');
    if (keep || !past) setMin(false);
    else if (y < lastY - 12) setMin(false);
    else if (y > lastY + 6) setMin(true);
    lastY = y;
  }, {passive: true});

  // Die Ersatzabfrage läuft nur im Vordergrund. Uhr und Terminhinweise behalten ihren eigenen Takt.
  function goLive(){ backend.startLive(() => { if (!busy) refresh(); }, () => { modCall('spiele', 'onInbox'); if (!modCall('chat', 'onInbox') && !anyOpen()) render(); }); }
  if (!gateShown) goLive(); // mit Sperrseite erst nach der Anmeldung (liftGate)
  setInterval(tick, 30000);
  let lastPoll = Date.now();
  setInterval(() => {
    if (gateShown) return; // gesperrt: nicht weiterfragen – nach dem Einloggen und beim Zurückkehren in den Reiter wird neu geladen
    const due = backend.pollMs ? backend.pollMs() : (backend.liveOk() ? 300e3 : 60e3);
    if (!busy && document.visibilityState === 'visible' && Date.now() - lastPoll >= due - 1000) { lastPoll = Date.now(); refresh(); }
  }, 10000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !busy && (!anyOpen() || $('planmodal').open || $('infosmodal').open)) refresh(); }); // „Mein Plan“ und „Infos“ nur zum Lesen: auch offen auffrischen
  window.CV_READY?.(); // die Seite steht (stoerung.js)
