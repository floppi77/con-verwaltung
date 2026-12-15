// Verwaltungsseite, Teil Pinnwand (Phase 9e): die bisherigen Einstellungsfenster der Pinnwand
// – Zeitraum, Name & Aussehen, Essensplan, Spielräume & Tische, Personen & PINs, Mitteilungen, Essensabfragen, Aushang,
// für den Admin Orga-Links und „Daten nach der Con“. Helfer kommen von verwaltung.js (k).
import { csvSafe } from './verwaltung-tabelle.js';
import { aushang, orgaHinweise, themeColors, tischAufsteller } from './verwaltung-druck.js';
import { statsView } from './kennzahlen.js';
import { problems, textEditor } from './textbausteine.js';
import { ALLERGEN_NOTE, recipeLibrary, scaleNote } from './verwaltung-rezepte.js';
import { planEditor } from './verwaltung-raumplan.js';

export function pinSections(k) {
  const { $, el, api, apiUpload, rootApi, toast, help, field, sw, onOff, SLUG } = k;
  const planState = {};
  const rerender = () => k.render();

  /* ---------- Pinnwand-Daten (einmal laden, nach Änderungen neu) ---------- */
  let board = null, boardReq = null, boardErr = '';
  function loadBoard(force) {
    if (!force && (board || boardReq || boardErr)) return;
    boardErr = '';
    boardReq = api('board').then(b => { board = b; if (!conForm.dirty()) conForm.reset(); if (!essenForm.dirty()) essenForm.reset(); })
      .catch(e => { boardErr = e.message; }).finally(() => { boardReq = null; rerender(); });
  }
  /** Ladefehler: Meldung mit „Neu laden“ statt selbst immer wieder zu laden (sonst Dauerschleife, z. B. nach gesperrtem Orga-Link). */
  const failed = (msg, retry) => el('div', { class: 'warn', role: 'alert' }, el('p', { style: 'margin:0 0 8px', text: msg }),
    el('div', { class: 'actions' }, el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: retry }, 'Neu laden'), el('a', { class: 'btn btn-ghost btn-sm', href: '/c/' + SLUG }, 'Zur Pinnwand (neu anmelden)')));
  const need = () => {
    if (board) return null;
    if (boardErr) return failed(boardErr, () => loadBoard(true));
    loadBoard(); return el('p', { class: 'help', text: 'Lädt …' });
  };
  const tz = () => (board && board.con.timeZone) || 'Europe/Berlin';
  const whenTxt = ms => new Date(ms).toLocaleString((window.CV?.locale || 'de-DE'), { timeZone: tz(), weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
  const dayTxt = d => new Date(d + 'T12:00:00Z').toLocaleDateString((window.CV?.locale || 'de-DE'), { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
  const dayLong = d => new Date(d + 'T12:00:00Z').toLocaleDateString((window.CV?.locale || 'de-DE'), { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
  const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: tz() });
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const btn = (label, cls, onclick, attrs) => el('button', { class: 'btn ' + cls, type: 'button', onclick, ...(attrs || {}) }, label);
  async function busy(b, fn) {
    b.disabled = true;
    try { await fn(); } catch (e) { toast(e.message, 6000); } finally { b.disabled = false; }
  }
  const input = (o = {}) => el(o.multi ? 'textarea' : 'input', { type: o.multi ? null : (o.type || 'text'), maxlength: o.max, placeholder: o.ph, value: o.value ?? '', inputmode: o.mode, autocomplete: 'off', 'aria-label': o.label, rows: o.rows });
  const LIB = recipeLibrary({ el, api, toast, help, field, btn, busy, input, failed, rerender, qtyTxt: (a, u) => qtyTxt(a, u), conName: () => board && board.con.name });

  /* ---------- Formular „Con“: Zeitraum, Felder, Aussehen (eine Speichern-Leiste) ---------- */
  const conOf = c => ({
    firstDay: c.firstDay, lastDay: c.lastDay, startTime: c.startTime, endTime: c.endTime === '24:00' ? '23:59' : c.endTime,
    tablesFrom: c.tablesFrom || '', signupOnlyDuring: c.signupOnlyDuring !== false,
    tableFields: JSON.parse(JSON.stringify(c.tableFields)),
    name: c.name, subtitle: c.subtitle || '', place: c.place || '', logoUrl: c.logoUrl || '', faviconUrl: c.faviconUrl || '', theme: c.theme || 'gruen' });
  /** Seite hat einen alten Stand (Server: 409 stale) → anbieten, neu zu laden, statt fremde Änderungen zu überschreiben. */
  const staleReload = e => {
    if (!e?.data?.stale) throw e;
    if (confirm(e.message + '\n\nJetzt neu laden? Deine ungespeicherten Änderungen auf dieser Seite gehen dabei verloren.')) location.reload();
    throw new Error('Nicht gespeichert: Die Einstellungen wurden inzwischen geändert. Bitte die Seite neu laden.');
  };
  const conForm = {
    draft: null, saved: '', stamp: '',
    reset() { if (!board) return; this.draft = conOf(board.con); this.saved = JSON.stringify(this.draft); this.stamp = board.con.formStamp || ''; },
    dirty() { return !!this.draft && JSON.stringify(this.draft) !== this.saved; },
    label: 'Con & Aussehen',
    async save() {
      const d = this.draft;
      ['extra', 'extra2', 'extra3'].forEach((x, i) => { const f = d.tableFields[x]; if (f && f.on && !f.label.trim()) throw new Error('Bitte das eigene Feld ' + (i + 1) + ' beschriften (z. B. „Tisch-Nr.“) oder ausschalten.'); });
      const body = { ...d, name: d.name.trim(), subtitle: d.subtitle.trim(), place: d.place.trim(), logoUrl: d.logoUrl.trim(), faviconUrl: d.faviconUrl.trim(), stamp: this.stamp };
      // Ende in der Vergangenheit bei eingeschaltetem automatischen Löschen: der Server fragt nach
      const r = await api('orga/settings', body).catch(e => {
        if (!e?.data?.confirmPast) return staleReload(e);
        if (!confirm(e.message)) throw new Error('Nicht gespeichert.');
        return api('orga/settings', { ...body, confirmPast: true }).catch(staleReload);
      });
      board.con = r.con; this.reset(); applyLook(); k.setHeader(r.con);
    },
    discard() { this.reset(); applyScheme(this.draft ? this.draft.theme : null); },
  };
  k.addForm(conForm);
  const cd = () => conForm.draft;
  const conChanged = (re = true) => k.changed(re);

  /* Farbschema: Vorschau sofort auf dieser Seite, gültig nach „Speichern“ */
  const SCHEMES = [['gruen', 'Grün', '#1e6b3c'], ['petrol', 'Petrol', '#0f766e'], ['blau', 'Blau', '#1f5fa8'], ['lila', 'Lila', '#6b3fa0'], ['pink', 'Beere', '#a8306b'], ['rot', 'Rot', '#b3261e'], ['orange', 'Orange', '#b45309'], ['grau', 'Anthrazit', '#44505c']];
  const isHex = t => /^#[0-9a-f]{6}$/i.test(t || '');
  const baseOf = t => isHex(t) ? t.toLowerCase() : ((SCHEMES.find(x => x[0] === t) || SCHEMES[0])[2]);
  const themeIcon = t => '/c/' + SLUG + '/icon.svg?t=' + encodeURIComponent(t || 'gruen');
  let themeReq = 0;
  async function applyScheme(t) {
    t = t || 'gruen'; const st = document.getElementById('con-theme'); if (!st || st.dataset.themeKey === t) return;
    const n = ++themeReq;
    try {
      const css = await (await fetch('/c/' + SLUG + '/theme.css?t=' + encodeURIComponent(t))).text();
      if (n !== themeReq) return;
      st.textContent = css; st.dataset.themeKey = t;
      const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue('--brand').trim() || meta.content;
      applyLook(t);
    } catch { /* bleibt beim bisherigen Schema */ }
  }
  function applyLook(previewTheme) {
    if (!board) return;
    const c = board.con, t = previewTheme || c.theme;
    $('con-logo').src = c.logoUrl || themeIcon(t);
    const fav = document.querySelector('link[rel="icon"]'); if (fav) fav.setAttribute('href', c.faviconUrl || themeIcon(t));
  }

  function timeInput(get, set, label) { const i = input({ type: 'time', value: get(), label }); i.addEventListener('input', () => { set(i.value); conChanged(false); }); return i; }
  function dateInput(get, set, label) { const i = input({ type: 'date', value: get(), label }); i.addEventListener('input', () => { set(i.value); conChanged(false); summary(); }); return i; }
  function summary() {
    const o = $('con-sum'); if (!o || !cd()) return;
    const d = cd(), days = Math.round((Date.parse(d.lastDay + 'T12:00Z') - Date.parse(d.firstDay + 'T12:00Z')) / 864e5) + 1;
    o.textContent = days > 0
      ? plural(days, 'Tag', 'Tage') + ': ' + dayTxt(d.firstDay) + ' ' + d.startTime + ' bis ' + dayTxt(d.lastDay) + ' ' + d.endTime+ '.'
      : 'Der letzte Tag liegt vor dem ersten.';
  }

  function secCon() {
    const wait = need(); if (wait) return wait;
    const d = cd();
    const sumP = el('p', { class: 'help', id: 'con-sum' });
    setTimeout(summary, 0);
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec' },
        el('h3', { text: 'Ort & Zeitraum' }),
        field('Ort', k.text(() => d.place, v => { d.place = v; }, { max: 120, ph: 'z. B. Jugendherberge Musterstadt, Burgweg 1' }), null, 'optional'),
        help('Steht in Texten und Mails überall dort, wo {Con-Ort} vorkommt (Anmeldung einrichten › Texte, Rundmails, Einladungen).'),
        el('div', { class: 'cols' },
          field('Erster Con-Tag', dateInput(() => d.firstDay, v => { d.firstDay = v; })),
          field('Beginn', timeInput(() => d.startTime, v => { d.startTime = v; }))),
        el('div', { class: 'cols' },
          field('Letzter Con-Tag', dateInput(() => d.lastDay, v => { d.lastDay = v; })),
          field('Ende', timeInput(() => d.endTime, v => { d.endTime = v; }))),
        sumP,
        help('Neue Partien müssen zwischen Beginn und Ende starten. Eine Stunde nach dem Ende zeigt die Pinnwand „Die Con ist vorbei“ und die Statistik.'),
        // Regeln der Pinnwand („Tische eröffnen ab“, „Mitspielen nur während der Con“) stehen bei der Pinnwand
        k.mods().pinnwand === false ? null : el('p', { class: 'help' }, 'Ab wann Tische eröffnet werden und ob man nur während der Con mitspielen kann, stellst du unter ',
          el('a', { href: '#raeume', text: 'Pinnwand › Spielräume & Tische' }), ' ein.')),
      // Admin: Einstellungen als Vorlage sichern (für „Neue Con“; bleibt, auch wenn diese Con gelöscht wird)
      k.isAdmin() ? el('div', { class: 'card vw-sec' },
        el('h3', { text: 'Als Vorlage sichern' }),
        help('Sichert die Einstellungen dieser Con als eigene Vorlage – ohne Personen, Anmeldungen und Nachrichten. „Neue Con“ bietet sie dann an, auch wenn diese Con längst gelöscht ist. Gleicher Name: Die Vorlage wird mit dem jetzigen Stand überschrieben.'),
        el('div', { class: 'actions' }, btn('Als Vorlage sichern', 'btn-soft btn-sm', async e => {
          const name = prompt('Name der Vorlage:', board.con.name);
          if (!name || !name.trim()) return;
          e.target.disabled = true;
          try { const r = await api('orga/vorlage', { name: name.trim() }); toast(r.replaced ? 'Vorlage aktualisiert.' : 'Als Vorlage gesichert.'); }
          catch (x) { toast(x.message, 6000); } finally { e.target.disabled = false; }
        }))) : null);
  }

  function secLook() {
    const wait = need(); if (wait) return wait;
    const d = cd();
    // Farbschema
    const box = el('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Farbschema' });
    const pick = t => { d.theme = t; applyScheme(t); conChanged(false); box.querySelectorAll('input').forEach(r => { r.checked = r.value === (isHex(t) ? 'eigen' : t); }); };
    for (const [key, label, col] of SCHEMES) {
      const r = el('input', { type: 'radio', name: 'theme', value: key, checked: d.theme === key, onchange: () => pick(key) });
      const dot = el('i'); dot.style.background = col;
      box.append(el('label', { class: 'swatch' }, r, dot, label));
    }
    const startCol = baseOf(d.theme), dot = el('i'); dot.style.background = startCol;
    const c = el('input', { type: 'color', value: startCol, 'aria-label': 'Eigene Farbe im Farbwähler wählen' });
    const hex = el('input', { type: 'text', value: startCol, maxlength: 7, placeholder: '#1e6b3c', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Eigene Farbe als Farbcode, z. B. #2a7ab0' });
    hex.style.cssText = 'width:9em;flex:none';
    const useCustom = v => { c.value = v; hex.value = v; dot.style.background = v; pick(v); };
    box.append(el('label', { class: 'swatch' }, el('input', { type: 'radio', name: 'theme', value: 'eigen', checked: isHex(d.theme), onchange: () => useCustom(c.value.toLowerCase()) }), dot, 'Eigene Farbe'));
    c.addEventListener('input', () => useCustom(c.value.toLowerCase()));
    hex.addEventListener('input', () => { let v = hex.value.trim().toLowerCase(); if (/^[0-9a-f]{6}$/.test(v)) v = '#' + v; const ok = isHex(v); hex.toggleAttribute('aria-invalid', !ok); if (ok) useCustom(v); });
    // Bilder mit Vorschau
    const prev = (url, fallback, cls) => { const img = el('img', { class: cls, alt: '' }); img.src = /^https:\/\//i.test(url) ? url : fallback; return img; };
    const logoPrev = prev(d.logoUrl, themeIcon(d.theme), 'look-prev'), favPrev = prev(d.faviconUrl, themeIcon(d.theme), 'look-fav');
    const url = (key, img, label, ph) => {
      const i = input({ type: 'url', max: 500, ph, value: d[key], label });
      i.addEventListener('input', () => { d[key] = i.value; img.src = /^https:\/\//i.test(i.value.trim()) ? i.value.trim() : themeIcon(d.theme); conChanged(false); });
      return el('div', { class: 'look-row' }, i, img);
    };
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec' },
        field('Name der Con', k.text(() => d.name, v => { d.name = v; }, { max: 60, ph: 'z. B. VPS Con 2027' })),
        field('Untertitel', k.text(() => d.subtitle, v => { d.subtitle = v; }, { multi: true, max: 200, ph: 'z. B. Vier Tage, viele Spiele.' }), null, 'optional')),
      el('div', { class: 'card vw-sec' },
        el('h3', { text: 'Farbschema' }), box,
        el('div', { class: 'swatch-custom' }, c, hex, el('span', { class: 'help', text: 'Farbwähler oder Farbcode' })),
        help('Gilt für Pinnwand, Anmeldung und Verwaltung – hell und dunkel. Ohne eigenes Logo färbt es auch das Symbol. Die Vorschau siehst du sofort hier, gültig wird es mit „Speichern“.')),
      el('div', { class: 'card vw-sec' },
        el('h3', { text: 'Logo und Favicon' }),
        field('Logo-Adresse', url('logoUrl', logoPrev, 'Logo-Adresse', 'https://…/logo.png'), null, 'leer = Standardlogo'),
        field('Favicon-Adresse', url('faviconUrl', favPrev, 'Favicon-Adresse', 'https://…/icon.png'), null, 'leer = Standard'),
        help('Bilder brauchen eine direkte Bildadresse (https://…, z. B. .png), keine Google-Drive-Freigabe. Das Logo erscheint rund in der Kopfzeile – am besten quadratisch. Das Favicon wirkt beim nächsten Aufruf der Seite.')));
  }

  /* ---------- Räume und Tische ---------- */
  // Zwei gleich gebaute Listen: Spielräume (orga/rooms) und Tische (orga/tische). Partien ziehen beim Umbenennen mit.
  const PLACE = {
    room: { route: 'orga/rooms', key: 'rooms', col: 'room', title: 'Spielräume', one: 'Raum', many: 'Räume', newLbl: 'Neuer Raum', ph: 'Name, z. B. Saal', hintPh: 'z. B. Raum noch offen', label: n => n },
    spot: { route: 'orga/tische', key: 'spots', col: 'spot', title: 'Tischliste', one: 'Tisch', many: 'Tische', newLbl: 'Neuer Tisch', ph: 'Name oder Nummer, z. B. 5', hintPh: 'z. B. großer Tisch, 8 Plätze', label: n => /^\d/.test(n) ? 'Tisch ' + n : n },
  };
  const placeOpen = { room: '', spot: '' };
  async function savePlaces(kind, list, extra) {
    // base: der Stand, von dem diese Seite ausgeht – hat jemand anderes inzwischen geändert, lehnt der Server ab
    const base = (board[PLACE[kind].key] || []).map(r => ({ name: r.name, hint: r.hint || '', room: r.room || '' }));
    try { await api(PLACE[kind].route, { [PLACE[kind].key]: list, base, ...(extra || {}) }); }
    catch (e) { if (e.data && e.data.stale) { board = await api('board'); rerender(); } throw e; } // jetzt die aktuelle Liste zeigen
    board = await api('board'); rerender();
  }
  /** Wann und wer: „Tische eröffnen ab“, „Mitspielen nur während der Con“, Dauerspiele – gespeichert mit dem Con-Formular. */
  function tableRulesCard() {
    const d = cd(), f = d.tableFields;
    const from = input({ type: 'datetime-local', value: d.tablesFrom.replace(' ', 'T'), label: 'Tische eröffnen ab' });
    from.addEventListener('input', () => { d.tablesFrom = from.value ? from.value.replace('T', ' ').slice(0, 16) : ''; conChanged(false); });
    return el('div', { class: 'card vw-sec' },
      el('h3', { text: 'Wann und wer' }),
      field('Tische eröffnen ab', from, 'Vorher kann niemand einen Tisch eröffnen.', 'leer = sofort'),
      sw('Mitspielen nur während der Con', onOff(d.signupOnlyDuring,
        'Mitspielen und Warteliste erst ab Beginn bis zum Ende der Con. Wer einen Tisch eröffnet, belegt den eigenen Platz schon vorher; die Orga trägt jederzeit Leute ein.',
        'Mitspielen geht, sobald ein Tisch eröffnet ist – auch schon vor der Con.'), () => d.signupOnlyDuring, v => { d.signupOnlyDuring = v; }),
      // Dauerspiele (über mehrere Tage) gibt es immer – der Schalter regelt nur, wer sie eröffnen darf
      k.rare('multiDayAll', f.multiDayAll !== true, [sw('Dauerspiele für alle', onOff(f.multiDayAll === true,
        'Alle dürfen beim Tisch eröffnen ein Dauerspiel anlegen.',
        'Nur Orga und Admins dürfen Dauerspiele eröffnen.'), () => f.multiDayAll === true, v => { f.multiDayAll = v; }),
      help('Dauerspiele laufen über mehrere Tage (z. B. Schnitzeljagd, Kennenlern-Bingo) und stehen an jedem ihrer Tage oben auf der Pinnwand.')]));
  }
  /** Raumpläne zeigen erst etwas mit Tisch-Feld, Räumen und Tischen. Fehlt etwas: Schalter gesperrt (aus) bzw. Hinweis (an). */
  function roomPlanSwitch(f) {
    const missing = [f.spot === true ? null : 'das Feld „Tisch“ (unter „Felder beim Tisch eröffnen“)',
      (board.rooms || []).length ? null : 'mindestens einen Raum (Liste „Spielräume“ unten)',
      f.spot === true && !(board.spots || []).length ? 'Tische (Liste „Tische“ unten)' : null].filter(Boolean);
    const s = sw('Raumpläne (für Fortgeschrittene)', onOff(f.roomPlan === true,
      'Je Raum ein Bild (Foto, Skizze oder Grundriss) mit den Tischen darauf – einzurichten unten in der Raumliste, Raum antippen. Die Raumübersicht der Pinnwand zeigt dann den Plan.',
      'Die Raumübersicht zeigt die Tische als Kacheln.'), () => f.roomPlan === true, v => { f.roomPlan = v; });
    if (!missing.length) return s;
    const i = s.querySelector('input');
    if (f.roomPlan !== true) { i.disabled = true; s.classList.add('sw-blocked'); }
    // je Teil ein eigener Text (wird so einzeln übersetzt)
    return [s, el('p', { class: 'help sw-need' }, el('span', { text: f.roomPlan === true ? 'Damit Raumpläne etwas zeigen, fehlt noch:' : 'Raumpläne gehen erst mit:' }), ' ',
      ...missing.flatMap((m, j) => [j ? ', ' : '', el('span', { text: m })]), '.')];
  }
  function tableFieldsCard() {
    const f = cd().tableFields;
    return el('div', { class: 'card vw-sec' },
        el('h3', { text: 'Felder beim Tisch eröffnen' }),
        help('Was beim Eröffnen eines Tisches abgefragt und auf den Karten gezeigt wird. Ausgeschaltete Felder verschwinden; bestehende Tische behalten ihre Angaben.'),
        k.mods().raeume === false ? null : sw('Raum', 'Auswahl aus der Raumliste unten', () => f.room, v => { f.room = v; }),
        k.mods().raeume === false ? null : sw('Tisch', onOff(f.spot === true, 'Auswahl aus der Tischliste unten; belegte Tische sind markiert, ein Tisch trägt zur selben Zeit nur eine Partie.', 'Kein Tisch-Feld beim Eröffnen.'), () => f.spot === true, v => { f.spot = v; }),
        sw('Spieldauer', 'Aus: alle Partien gelten als ca. 2 Stunden', () => f.duration, v => { f.duration = v; }),
        sw('Hinweise zur Partie', 'Freitext, z. B. „mit Erweiterung“ oder die Beschreibung einer Rollenspielrunde (bis 1500 Zeichen)', () => f.description, v => { f.description = v; }),
        k.rare('level', f.level !== true, sw('Schwierigkeit', 'leicht, mittel oder schwer – hilft beim Spielpartner-Finden', () => f.level === true, v => { f.level = v; })),
        k.mods().raeume === false ? null : k.rare('roomPlan', f.roomPlan !== true, roomPlanSwitch(f)),
        k.rare('explains', f.explains !== true, sw('Ich erkläre die Regeln', 'Schalter beim Eröffnen; solche Tische schlägt „Runde suchen“ zuerst vor, wer eine Regelerklärung möchte', () => f.explains === true, v => { f.explains = v; })),
        // drei eigene Felder, jedes einzeln an/aus, mit eigener Beschriftung
        [['extra', 'Z. B. „Treffpunkt“ oder „Bitte mitbringen“', 'z. B. Treffpunkt'], ['extra2', 'Z. B. „Sprache“ oder „Regeln erklärt?“', 'z. B. Sprache'], ['extra3', 'Z. B. „Level“ oder „Altersempfehlung“', 'z. B. Level']].map(([x, sub, ph], i) => {
          if (!f[x]) f[x] = { on: false, label: '', required: false };
          const nodes = [sw('Eigenes Feld ' + (i + 1) + (f[x].on && f[x].label.trim() ? ': ' + f[x].label.trim() : ''), sub, () => f[x].on, v => { f[x].on = v; }),
            f[x].on ? el('div', { class: 'sub' },
              field('Beschriftung', k.text(() => f[x].label, v => { f[x].label = v; }, { max: 20, ph })),
              sw('Pflichtfeld', 'Ohne Angabe lässt sich kein Tisch eröffnen', () => f[x].required, v => { f[x].required = v; })) : null];
          return i > 0 ? k.rare(x, !f[x].on, nodes) : nodes; // Feld 2 und 3: selten gebraucht
        }).flat());
  }
  /** Liste der Räume bzw. Tische: Reihenfolge, Umbenennen, Löschen mit Umzug der Partien. */
  function placeCard(kind) {
    const P = PLACE[kind], counts = {};
    board.tables.forEach(t => { if (t[P.col]) counts[t[P.col]] = (counts[t[P.col]] || 0) + 1; });
    // Tische: Raum je Tisch (nur mit Feld „Raum“ und Raumliste; leer = in jedem Raum)
    const roomsOn = kind === 'spot' && cd().tableFields.room !== false && (board.rooms || []).length > 0;
    const list = (board[P.key] || []).map(r => roomsOn ? { name: r.name, hint: r.hint || '', room: r.room || '' } : { name: r.name, hint: r.hint || '' });
    const roomSel = (value, label) => el('select', { 'aria-label': label }, new Option('– jeder Raum –', ''), ...(board.rooms || []).map(x => { const o = new Option(x.name, x.name); o.selected = x.name === value; o.setAttribute('translate', 'no'); return o; }));
    const save = (l, extra) => savePlaces(kind, l, extra);
    const nm = input({ max: 60, ph: P.ph, label: P.newLbl }), hi = input({ max: 60, ph: 'Zusatz (optional)', label: 'Zusatz zum neuen ' + (kind === 'room' ? 'Raum' : 'Tisch') });
    const nr = roomsOn ? roomSel('', 'Raum des neuen Tisches') : null;
    const add = btn(P.one + ' hinzufügen', 'btn-primary', () => busy(add, async () => {
      const name = nm.value.trim(); if (!name) { nm.focus(); throw new Error('Bitte einen Namen eingeben.'); }
      await save([...list, { name, hint: hi.value.trim(), ...(nr ? { room: nr.value } : {}) }]); toast(P.one + ' „' + P.label(name) + '“ hinzugefügt.');
    }));
    hi.addEventListener('keydown', e => { if (e.key === 'Enter') add.click(); });
    const rows = list.map((r, i) => {
      const n = counts[r.name] || 0, open = placeOpen[kind] === r.name;
      const move = (dir, label) => { const b = btn(dir < 0 ? '↑' : '↓', 'btn-ghost btn-sm', () => busy(b, async () => { const l = list.slice(); [l[i], l[i + dir]] = [l[i + dir], l[i]]; await save(l); }), { 'aria-label': P.label(r.name) + ' ' + label }); b.disabled = i + dir < 0 || i + dir >= list.length; return b; };
      const head = el('div', { class: 'type-h' },
        el('button', { class: 'linkish grow', type: 'button', 'aria-expanded': String(open), onclick: () => { placeOpen[kind] = open ? '' : r.name; rerender(); } },
          el('b', { translate: 'no', text: P.label(r.name) }), (() => { // Raum und Zusatz sind Eingaben der Orga: einzeln setzen, damit nur Text der App übersetzt wird
            const sm = el('small'), add = x => { if (sm.childNodes.length) sm.append(' · '); sm.append(x); };
            if (roomsOn) add(r.room ? el('span', { translate: 'no', text: r.room }) : 'jeder Raum');
            if (r.hint) add(el('span', { translate: 'no', text: r.hint }));
            add(n ? plural(n, 'Partie', 'Partien') : 'keine Partien');
            return sm; })()),
        move(-1, 'nach oben'), move(1, 'nach unten'));
      if (!open) return el('div', { class: 'type' }, head);
      const en = input({ max: 60, value: r.name, label: 'Name' }), eh = input({ max: 60, value: r.hint, ph: P.hintPh, label: 'Zusatz' }), er = roomsOn ? roomSel(r.room, 'Raum') : null;
      const others = list.filter(x => x.name !== r.name);
      const sel = n && others.length ? el('select', { 'aria-label': 'Partien umziehen nach' }, new Option('– ' + P.one + ' wählen –', ''), ...others.map(x => new Option(P.label(x.name), x.name))) : null;
      const ok = btn('Speichern', 'btn-primary btn-sm', () => busy(ok, async () => {
        const to = en.value.trim(); if (!to) throw new Error('Bitte einen Namen eingeben.');
        if (to !== r.name && n && !confirm(plural(n, 'Partie zieht', 'Partien ziehen') + ' mit: Dort steht dann „' + P.label(to) + '“. Angemeldete sehen den Hinweis, ihren Kalendereintrag zu aktualisieren.')) return;
        const l = list.slice(); l[i] = { name: to, hint: eh.value.trim(), from: r.name, ...(er ? { room: er.value } : {}) };
        placeOpen[kind] = to; await save(l); toast(P.one + ' gespeichert.');
      }));
      const del = btn(P.one + ' löschen', 'btn-danger btn-sm', () => busy(del, async () => {
        if (kind === 'room' && list.length <= 1) throw new Error('Mindestens ein Raum muss bleiben.');
        if (sel && !sel.value) { sel.focus(); throw new Error('Bitte zuerst wählen, wohin ' + (n === 1 ? 'die Partie' : 'die ' + n + ' Partien') + ' umziehen.'); }
        if (!confirm('„' + P.label(r.name) + '“ löschen?\n\n' + (sel ? plural(n, 'Partie zieht', 'Partien ziehen') + ' nach „' + P.label(sel.value) + '“ um.' : 'Der Eintrag verschwindet aus der Auswahl beim Tisch-Eröffnen.'))) return;
        placeOpen[kind] = ''; await save(others, sel ? { moveTo: { from: r.name, to: sel.value } } : undefined); toast('„' + P.label(r.name) + '“ gelöscht.');
      }));
      return el('div', { class: 'type' }, head, el('div', { class: 'type-f' },
        el('div', { class: 'cols' }, field('Name', en), field('Zusatz', eh, null, 'optional')),
        er ? field('Raum', er, 'Beim Tisch eröffnen steht der Tisch nur in diesem Raum zur Auswahl.', 'leer = jeder Raum') : null,
        sel ? field(plural(n, 'Partie', 'Partien') + ' umziehen nach', sel, 'Nur zum Löschen nötig.') : null,
        el('div', { class: 'actions' }, ok, del),
        // Raumplan: nur mit eingeschalteten Raumplänen und Tisch-Feld
        kind === 'room' && cd().tableFields.roomPlan === true && cd().tableFields.spot === true
          ? planEditor({ el, api, upload: apiUpload, toast, help, btn, busy, SLUG, board: () => board, state: planState, reload: async () => { board = await api('board'); rerender(); } }, r.name) : null));
    });
    // Tische: viele auf einmal nummeriert anlegen (1 bis N, vorhandene bleiben)
    let bulk = null;
    if (kind === 'spot') {
      const upto = input({ type: 'number', mode: 'numeric', ph: 'z. B. 20', label: 'Tische nummerieren bis' }); upto.style.maxWidth = '9em';
      const go = btn('Anlegen', 'btn-sm', () => busy(go, async () => {
        const n = Math.floor(Number(upto.value)); if (!(n >= 1 && n <= 200)) { upto.focus(); throw new Error('Bitte eine Zahl von 1 bis 200 eingeben.'); }
        const have = new Set(list.map(x => x.name.toLowerCase())), more = [];
        for (let x = 1; x <= n; x++) if (!have.has(String(x))) more.push({ name: String(x), hint: '', ...(nr ? { room: nr.value } : {}) });
        if (!more.length) { toast('Die Tische 1 bis ' + n + ' gibt es schon.'); return; }
        await save([...list, ...more]); toast(plural(more.length, 'Tisch', 'Tische') + ' angelegt.');
      }));
      upto.addEventListener('keydown', e => { if (e.key === 'Enter') go.click(); });
      bulk = [el('h4', { class: 'sub-h', text: 'Nummerierte Tische auf einmal' }), el('div', { class: 'actions' }, el('span', { text: 'Tisch 1 bis' }), upto, go), help('Legt „Tisch 1“ bis zur gewählten Nummer an; vorhandene bleiben, wie sie sind.')];
    }
    const on = cd().tableFields[kind];
    return el('div', { class: 'card vw-sec' },
      el('h3', { text: P.title }),
      on || kind === 'spot' ? help('In dieser Reihenfolge stehen sie beim Tisch-Eröffnen zur Auswahl. Antippen zum Umbenennen oder Löschen.') : el('div', { class: 'warn', role: 'note', text: 'Das Feld „Raum“ ist unter „Felder beim Tisch eröffnen“ ausgeschaltet – die Räume bleiben gespeichert, werden aber nicht abgefragt.' }),
      kind === 'spot' && !list.length ? help('Ohne Liste tippen alle den Tisch frei ein.') : null,
      el('div', { class: 'types' }, rows.length ? rows : help(kind === 'room' ? 'Noch keine Räume.' : 'Noch keine Tische.')),
      el('h4', { class: 'sub-h', text: P.newLbl }), el('div', { class: 'cols' }, nm, hi), nr ? field('Raum', nr, 'Gilt auch für „Nummerierte Tische auf einmal“.', 'leer = jeder Raum') : null, el('div', { class: 'actions' }, add),
      ...(bulk || []));
  }
  function secRooms() {
    const wait = need(); if (wait) return wait;
    // Modul „Räume & Tische“ aus: nur Regeln und Felder – ohne Raum- und Tischliste
    if (k.mods().raeume === false) return el('div', { class: 'vw-sec' }, tableRulesCard(), tableFieldsCard(),
      el('div', { class: 'card vw-sec' }, el('h3', { text: 'Räume und Tische' }),
        help('Das Modul „Räume & Tische“ ist aus: Beim Tisch eröffnen gibt es kein Raum- und kein Tisch-Feld, die Pinnwand zeigt keine Raumübersicht. Für mehrere Räume, Tischnummern, Tischaufsteller und Raumpläne unter „Module“ einschalten.'),
        k.isAdmin() ? el('div', { class: 'actions' }, el('a', { class: 'btn btn-soft btn-sm', href: '#module' }, 'Module …')) : null));
    return el('div', { class: 'vw-sec' }, tableRulesCard(), tableFieldsCard(), placeCard('room'), cd().tableFields.spot === true ? placeCard('spot') : null);
  }

  /* ---------- Personen & PINs ---------- */
  let people = null, peopleReq = null, peopleErr = '', personOpen = '', peopleQ = '';
  function loadPeople() {
    if (peopleReq) return;
    peopleErr = '';
    peopleReq = api('orga/people').then(r => { people = r.people; }).catch(e => { peopleErr = e.message; }).finally(() => { peopleReq = null; rerender(); });
  }
  async function afterPeople(msg) { toast(msg, 5000); people = (await api('orga/people')).people; rerender(); }
  const weak = p => /^(\d)\1{3}$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p) || /^(\d\d)\1$/.test(p);
  function secPeople() {
    if (!people) { if (peopleErr) return failed(peopleErr, loadPeople); loadPeople(); return el('p', { class: 'help', text: 'Lädt …' }); }
    if (!board) { if (boardErr) return failed(boardErr, () => loadBoard(true)); loadBoard(); return el('p', { class: 'help', text: 'Lädt …' }); }
    const nmode = (board && board.con && board.con.nameMode) || 'voll', full = nmode === 'voll';
    const q = peopleQ.trim().toLowerCase(), shown = people.filter(p => !q || (p.name + ' ' + (p.nickname || '') + ' ' + (p.firstName || '') + ' ' + (p.lastName || '')).toLowerCase().includes(q));
    const search = el('input', { type: 'search', placeholder: 'Name suchen', value: peopleQ, 'aria-label': 'Name suchen', id: 'people-q',
      oninput: e => { peopleQ = e.target.value; rerender(); } });
    const rows = shown.map(p => {
      const open = personOpen === p.id;
      const facts = [plural(p.games, 'Partie', 'Partien')];
      if (p.waiting) facts.push(plural(p.waiting, 'Warteliste', 'Wartelisten'));
      if (p.hosting) facts.push(plural(p.hosting, 'Tisch eröffnet', 'Tische eröffnet'));
      if (p.hasEmail) facts.push('E-Mail hinterlegt');
      const head = el('div', { class: 'type-h' },
        el('button', { class: 'linkish grow', type: 'button', 'aria-expanded': String(open), onclick: () => { personOpen = open ? '' : p.id; rerender(); } },
          el('b', { text: p.name + (p.nickname ? ' (' + p.nickname + ')' : '') }), el('small', { text: (p.firstName ? p.firstName + ' ' + p.lastName + ' · ' : '') + facts.join(' · ') })),
        el('span', { class: 'badge ' + (p.account || p.hasPin ? 'active' : 'draft'), text: p.account ? 'Konto ✓' : p.hasPin ? 'PIN ✓' : 'keine PIN' }));
      if (!open) return el('div', { class: 'type' }, head);
      // Vor- + Nachname (Name wird daraus gebildet) bzw. nur der Nickname – je nach Namensregel der Con
      const fn = input({ max: 20, value: p.firstName || '', label: 'Vorname' }), ln = input({ max: 30, value: p.lastName || '', label: 'Nachname' });
      const nm = input({ max: 50, value: p.name, label: full ? 'Pinnwand-Name' : nmode === 'nick' ? 'Nickname' : 'Name' }), nk = input({ max: 8, value: p.nickname || '', label: 'Nickname' });
      const ren = btn('Name ändern', 'btn-soft btn-sm', () => busy(ren, async () => {
        let body;
        if (full) {
          if (!fn.value.trim() || !ln.value.trim()) throw new Error('Bitte Vor- und Nachnamen eintragen – daraus wird der Name auf der Pinnwand („Anna Al.“).');
          body = { firstName: fn.value.trim(), lastName: ln.value.trim(), nickname: nk.value.trim() };
          // Pinnwand-Name nur mitschicken, wenn die Orga ihn selbst geändert hat – sonst bildet ihn der Server aus Vor- und Nachname
          const to = nm.value.trim().replace(/\s+/g, ' ');
          if (to && to !== p.name) body.name = to;
        } else {
          const to = nm.value.trim().replace(/\s+/g, ' '); if (!to) throw new Error('Bitte einen Namen eintragen.');
          body = nmode === 'nick' ? { nickname: to } : { name: to, nickname: nk.value.trim() };
        }
        const r = await api('orga/people/' + p.id + '/rename', body);
        await afterPeople('Gespeichert: „' + r.name + '“.');
      }));
      const pin = el('input', { type: 'text', inputmode: 'numeric', maxlength: 4, placeholder: 'Neue PIN', autocomplete: 'off', 'aria-label': 'Neue PIN für ' + p.name, class: 'pin-input' });
      const setPin = btn('Neue PIN setzen', 'btn-soft btn-sm', () => busy(setPin, async () => {
        const v = pin.value.trim();
        if (!/^\d{4}$/.test(v)) { pin.focus(); throw new Error('Die PIN hat genau 4 Ziffern.'); }
        if (weak(v)) throw new Error('Diese PIN ist zu leicht zu erraten (z. B. 1234, 0000, 1212). Bitte eine andere wählen.');
        await api('orga/people/' + p.id + '/pin', { pin: v }); pin.value = '';
        await afterPeople('Neue PIN für „' + p.name + '“ gesetzt – sag sie der Person persönlich.');
      }));
      const rmPin = p.hasPin ? btn('PIN entfernen', 'btn-ghost btn-sm', () => busy(rmPin, async () => {
        if (!confirm('PIN von „' + p.name + '“ entfernen?\n\nDie Einträge bleiben bestehen. Ohne PIN kann sich die Person auf einem anderen Gerät nicht wiedererkennen lassen; auf ihrem Handy kann sie eine neue PIN festlegen.')) return;
        await api('orga/people/' + p.id + '/remove-pin', {}); await afterPeople('PIN von „' + p.name + '“ entfernt.');
      })) : null;
      const del = btn('Person löschen', 'btn-danger btn-sm', () => busy(del, async () => {
        const what = [p.games ? plural(p.games, 'Partie', 'Partien') : '', p.waiting ? plural(p.waiting, 'Warteliste', 'Wartelisten') : ''].filter(Boolean).join(' und ');
        const txt = (what ? '„' + p.name + '“ wird aus ' + what + ' ausgetragen. Freie Plätze rücken von der Warteliste nach.' : '„' + p.name + '“ wird gelöscht.') +
          (p.hosting ? '\n\n' + plural(p.hosting, 'eröffneter Tisch bleibt', 'eröffnete Tische bleiben') + ' bestehen.' : '') + '\n\nDer Name ist danach wieder frei. Das lässt sich nicht rückgängig machen.';
        if (!confirm('„' + p.name + '“ löschen?\n\n' + txt)) return;
        await api('orga/people/' + p.id + '/delete', {}); personOpen = ''; await afterPeople('„' + p.name + '“ gelöscht.');
      }));
      return el('div', { class: 'type' }, head, el('div', { class: 'type-f' },
        full ? el('div', { class: 'cols' }, field('Vorname', fn), field('Nachname', ln)) : null,
        el('div', { class: 'cols' }, field(full ? 'Pinnwand-Name' : nmode === 'nick' ? 'Nickname' : 'Name', nm, full ? 'So steht die Person auf der Pinnwand. Unverändert lassen: wird aus Vor- und Nachname gebildet („Anna Al.“). Selbst ändern geht auch, z. B. „Anni Albers“.' : null), nmode === 'nick' ? null : field('Nickname', nk, null, 'optional')), el('div', { class: 'actions' }, ren),
        field('Neue PIN vergeben (z. B. PIN vergessen)', el('div', { class: 'linkrow' }, pin, setPin), 'Die alte PIN wird nicht gebraucht und gilt danach nicht mehr. Sag die neue PIN der Person persönlich.'),
        el('div', { class: 'actions' }, rmPin, del)));
    });
    const withPin = people.filter(p => p.hasPin).length, withAcc = people.filter(p => p.account).length;
    // Wer darf auf die Pinnwand? (automatisch: zu, sobald die Con Anmeldungen hat)
    const cur = board && board.con ? board.con.boardClosedSetting : null;
    const mode = el('select', { 'aria-label': 'Wer darf auf die Pinnwand?', onchange: async e => {
      const v = e.target.value === 'auto' ? null : e.target.value === 'zu';
      try { const r = await api('orga/settings', { ...conOf(board.con), boardClosed: v, stamp: board.con.formStamp }).catch(staleReload); board.con = r.con; if (!conForm.dirty()) conForm.reset(); toast('Gespeichert.'); rerender(); }
      catch (err) { toast(err.message, 6000); rerender(); }
    } },
      el('option', { value: 'auto', selected: cur === null ? true : null, text: 'Automatisch – nur Angemeldete, sobald die Con eine Anmeldung nutzt' }),
      el('option', { value: 'zu', selected: cur === true ? true : null, text: 'Nur angemeldete Teilnehmende (und von der Orga angelegte Personen)' }),
      el('option', { value: 'offen', selected: cur === false ? true : null, text: 'Für alle offen (mit Name + PIN)' }));
    const nowClosed = board && board.con && board.con.boardClosed;
    const nn = input({ max: full ? 20 : nmode === 'nick' ? 12 : 30, ph: full ? 'z. B. Helga' : nmode === 'nick' ? 'z. B. Helferlein' : 'z. B. Helga (Helferin)', label: full ? 'Vorname' : nmode === 'nick' ? 'Nickname' : 'Name' }),
      nnl = input({ max: 30, ph: 'z. B. Hansen', label: 'Nachname' }), nnk = input({ max: 8, ph: 'optional', label: 'Nickname' });
    const npin = el('input', { type: 'text', inputmode: 'numeric', maxlength: 4, placeholder: 'PIN', autocomplete: 'off', 'aria-label': 'PIN', class: 'pin-input' });
    const create = btn('Person anlegen', 'btn-primary', () => busy(create, async () => {
      const v = npin.value.trim();
      if (!nn.value.trim()) { nn.focus(); throw new Error(full ? 'Bitte den Vornamen eintragen.' : 'Bitte einen Namen eintragen.'); }
      if (full && !nnl.value.trim()) { nnl.focus(); throw new Error('Bitte auch den Nachnamen eintragen – daraus wird der Name auf der Pinnwand („Helga Ha.“).'); }
      if (!/^\d{4}$/.test(v)) { npin.focus(); throw new Error('Die PIN hat genau 4 Ziffern.'); }
      if (weak(v)) throw new Error('Diese PIN ist zu leicht zu erraten (z. B. 1234, 0000, 1212). Bitte eine andere wählen.');
      const body = full ? { firstName: nn.value.trim(), lastName: nnl.value.trim(), nickname: nnk.value.trim(), pin: v } : nmode === 'nick' ? { nickname: nn.value.trim(), pin: v } : { name: nn.value.trim(), nickname: nnk.value.trim(), pin: v };
      const r = await api('orga/people/create', body);
      nn.value = nnl.value = nnk.value = npin.value = '';
      await afterPeople('„' + r.person.name + '“ angelegt – ' + (full ? 'Vor- und Nachname' : 'Name') + ' und PIN der Person persönlich sagen.');
    }));
    // Namen auf der Pinnwand: Vor- + Nachname („Anna Al.“) oder nur Nicknamen
    const nameSel = el('select', { 'aria-label': 'Namen auf der Pinnwand', onchange: async e => {
      if (e.target.value === 'nick' && !confirm('Auf der Pinnwand nur noch Nicknamen verwenden?\n\nNeue Personen geben dann nur einen Nickname ein (Vor- und Nachname gesperrt), die Anmeldung fragt den Nickname als Pflichtfeld ab. Wer schon eingetragen ist, behält seinen Namen – ändern geht unten je Person.')) { rerender(); return; }
      try { const r = await api('orga/settings', { ...conOf(board.con), nameMode: e.target.value, stamp: board.con.formStamp }).catch(staleReload); board.con = r.con; if (!conForm.dirty()) conForm.reset(); toast('Gespeichert.'); rerender(); }
      catch (err) { toast(err.message, 6000); rerender(); }
    } },
      el('option', { value: 'voll', selected: nmode !== 'nick' ? true : null, text: 'Vor- und Nachname – angezeigt als „Anna Al.“ (Nickname optional in Klammern)' }),
      el('option', { value: 'nick', selected: nmode === 'nick' ? true : null, text: 'Nur Nicknamen – Vor- und Nachname werden nicht abgefragt' }));
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec' }, el('h3', { text: 'Namen auf der Pinnwand' }), nameSel,
        help(nmode === 'nick' ? 'Gerade: nur Nicknamen. Wer sich einträgt, gibt nur einen Nickname (bis 12 Zeichen) ein; in der Anmeldung ist der Nickname Pflicht. Vor- und Nachname stehen nirgends auf der Pinnwand.'
          : 'Gerade: Vor- und Nachname. Auf der Pinnwand steht der Vorname mit den ersten zwei Buchstaben des Nachnamens („Anna Al.“), bei Gleichstand drei („Anna Alb.“). Wieder anmelden geht mit Vor- und Nachnamen und der PIN.')),
      el('div', { class: 'card vw-sec' }, el('h3', { text: 'Wer darf auf die Pinnwand?' }), k.mods().konten ? mode : null,
        !k.mods().konten ? help('Für alle offen – jede Person trägt sich mit Name und PIN selbst ein. „Nur Angemeldete“ geht nur mit dem Modul „Teilnehmer-Konten“ (Con › Module).')
        : help(nowClosed ? 'Gerade: nur Angemeldete. Teilnehmende melden sich mit Benutzername und Passwort an (kommt per Mail, sobald bezahlt); Mitspieler werden aus der Liste gewählt. Helfer ohne Anmeldung legst du unten an.'
          : 'Gerade: für alle offen – jede Person trägt sich mit Name und PIN selbst ein.')),
      el('div', { class: 'card vw-sec' }, el('h3', { text: 'Person anlegen' }),
        help(full ? 'Für Helfer, Gäste oder Leute ohne Anmeldung. Auf der Pinnwand steht dann z. B. „Helga Ha.“. Sie melden sich mit Vor- und Nachnamen und der PIN an – sag ihnen die PIN persönlich.'
          : 'Für Helfer, Gäste oder Leute ohne Anmeldung. Sie melden sich mit diesem ' + (nmode === 'nick' ? 'Nickname' : 'Namen') + ' und der PIN an – sag ihnen beides persönlich.'),
        full ? el('div', { class: 'cols' }, field('Vorname', nn), field('Nachname', nnl)) : null,
        full ? field('Nickname', nnk, 'Steht in Klammern hinter dem Namen.', 'optional') : el('div', { class: 'cols' }, field(nmode === 'nick' ? 'Nickname' : 'Name', nn), nmode === 'nick' ? null : field('Nickname', nnk, null, 'optional')),
        field('PIN', el('div', { class: 'linkrow' }, npin, create), '4 Ziffern, nicht zu leicht zu erraten.')),
      el('div', { class: 'reg-tools' }, search, btn('Neu laden', 'btn-ghost btn-sm', () => { people = null; rerender(); })),
      el('div', { class: 'stat' }, el('span', { text: plural(people.length, 'Name', 'Namen') }), el('span', { text: withAcc + ' mit Konto' }), el('span', { text: withPin + ' mit PIN' })),
      el('div', { class: 'types' }, rows.length ? rows : help(people.length ? 'Kein Name passt zur Suche.' : 'Noch niemand auf der Pinnwand eingetragen.')));
  }

  /* ---------- Schnellauswahl beim Tisch eröffnen (Orga und Admin) ---------- */
  let qp = null, qpReq = null, qpErr = '', qpEdit = null; // qpEdit: Entwurf eines eigenen Titels (index -1 = neu)
  function loadQp(force) {
    if (qpReq || (qp && !force)) return;
    qpErr = '';
    qpReq = api('orga/schnellauswahl').then(r => { qp = r; }).catch(e => { qpErr = e.message; }).finally(() => { qpReq = null; rerender(); });
  }
  async function saveQp(next, msg) {
    let r;
    try { r = await api('orga/schnellauswahl', { builtins: next.builtins, custom: next.custom, stamp: qp.stamp }); }
    catch (e) { if (e.data && e.data.stale) loadQp(true); throw e; } // veraltet: aktuelle Liste laden
    qp = { ...qp, builtins: r.builtins, custom: r.custom, stamp: r.stamp }; toast(msg || 'Gespeichert – die Pinnwand zeigt es sofort.'); rerender();
  }
  const durName = m => m % 60 ? (m >= 60 ? Math.floor(m / 60) + ',5 Std.' : '30 Min.') : (m / 60) + (m === 60 ? ' Std.' : ' Std.');
  function secQuick() {
    if (!qp) { if (qpErr) return failed(qpErr, () => loadQp(true)); loadQp(); return el('p', { class: 'help', text: 'Lädt …' }); }
    const toggle = (key) => { const i = el('input', { type: 'checkbox', role: 'switch', 'aria-label': qp.builtinInfo[key].title, checked: qp.builtins[key] ? true : null,
      onchange: async () => { try { await saveQp({ builtins: { ...qp.builtins, [key]: i.checked }, custom: qp.custom }, i.checked ? '„' + qp.builtinInfo[key].title + '“ steht in der Schnellauswahl.' : '„' + qp.builtinInfo[key].title + '“ ausgeblendet.'); } catch (e) { toast(e.message, 6000); rerender(); } } });
      const b = qp.builtinInfo[key];
      return el('label', { class: 'switch' }, el('span', null, el('b', { text: b.icon + ' ' + b.title }), el('small', { text: (b.label ? 'Knopf „' + b.label + '“ · ' : '') + b.hint + (b.description ? ' – „' + b.description + '“' : '') })), i); };
    const rows = qp.custom.map((p, i) => el('div', { class: 'type' },
      el('div', { class: 'type-h' },
        el('div', { class: 'grow' }, el('b', { translate: 'no', text: p.icon + ' ' + p.title }), el('small', { text: durName(p.durationMin) + ' · ' + plural(p.maxPlayers, 'Platz', 'Plätze') + ' · ' + (p.hostPlays ? 'Ersteller spielt mit' : 'Ersteller spielt nicht mit') + (p.description ? ' · „' + p.description + '“' : '') })),
        el('div', { class: 'actions' },
          i > 0 ? btn('↑', 'btn-ghost btn-sm', () => { const c = qp.custom.slice(); [c[i - 1], c[i]] = [c[i], c[i - 1]]; saveQp({ builtins: qp.builtins, custom: c }, 'Reihenfolge gespeichert.').catch(e => toast(e.message, 6000)); }, { 'aria-label': 'Nach oben' }) : null,
          btn('Bearbeiten', 'btn-ghost btn-sm', () => { qpEdit = { index: i, ...JSON.parse(JSON.stringify(p)) }; rerender(); }),
          btn('Löschen', 'btn-ghost btn-sm danger-link', () => { if (!confirm('„' + p.title + '“ aus der Schnellauswahl löschen? Schon eröffnete Tische bleiben.')) return;
            saveQp({ builtins: qp.builtins, custom: qp.custom.filter((_, j) => j !== i) }, 'Gelöscht.').catch(e => toast(e.message, 6000)); }))),
      qpEdit && qpEdit.index === i ? qpForm() : null));
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec' }, el('h3', { text: 'Eingebaute Spiele' }),
        help('Beim „Tisch eröffnen“ stehen diese Knöpfe über dem Spielnamen. Ein Tipp füllt Titel und Standardwerte aus; alles lässt sich danach noch ändern.'),
        toggle('quiz'), toggle('botc'), toggle('filler')),
      el('div', { class: 'card vw-sec' }, el('h3', { text: 'Eigene Spiele für diese Con' }),
        help('Z. B. ein Turnier, eine feste Demo-Runde oder ein Lieblingsspiel der Con: mit Symbol, Dauer, Plätzen, Beschreibung und ob der Ersteller mitspielt. Bis zu ' + qp.maxCustom + ' eigene Spiele. Gilt nur für diese Con – „Neue Con aus Vorlage“ übernimmt die Liste.'),
        el('div', { class: 'types' }, rows.length ? rows : help('Noch keine eigenen Spiele.')),
        qpEdit && qpEdit.index === -1 ? qpForm() : qp.custom.length < qp.maxCustom ? el('div', { class: 'actions' }, btn('+ Eigenes Spiel hinzufügen', 'btn-soft', () => { qpEdit = { index: -1, title: '', icon: '🎲', durationMin: 120, maxPlayers: 4, description: '', hostPlays: true }; rerender(); })) : null));
  }
  function qpForm() {
    const d = qpEdit;
    const title = el('input', { type: 'text', maxlength: 60, value: d.title, placeholder: 'z. B. Turnier: Carcassonne', 'aria-label': 'Titel', oninput: e => { d.title = e.target.value; } });
    const icons = el('div', { class: 'icon-pick', role: 'radiogroup', 'aria-label': 'Symbol' }, qp.icons.map(ic => el('button', { type: 'button', class: 'icon-btn', role: 'radio', 'aria-checked': String(ic === d.icon), 'aria-label': 'Symbol ' + ic,
      onclick: e => { d.icon = ic; e.currentTarget.parentElement.querySelectorAll('.icon-btn').forEach(b => b.setAttribute('aria-checked', String(b === e.currentTarget))); } }, ic)));
    const dur = el('select', { 'aria-label': 'Dauer', onchange: e => { d.durationMin = Number(e.target.value); } },
      Array.from({ length: 10 }, (_, i) => (i + 1) * 30).map(m => el('option', { value: m, selected: m === d.durationMin ? true : null, text: durName(m) })));
    const max = el('input', { type: 'number', min: 1, max: qp.maxPlayers, value: d.maxPlayers, inputmode: 'numeric', 'aria-label': 'Plätze', oninput: e => { d.maxPlayers = Number(e.target.value); } });
    const desc = el('textarea', { maxlength: 1500, rows: 2, placeholder: 'z. B. Regeln werden erklärt, Einsteiger willkommen.', 'aria-label': 'Beschreibung', oninput: e => { d.description = e.target.value; } });
    desc.value = d.description || '';
    const host = el('input', { type: 'checkbox', role: 'switch', 'aria-label': 'Ersteller spielt mit', checked: d.hostPlays ? true : null, onchange: e => { d.hostPlays = e.target.checked; } });
    const save = btn('Speichern', 'btn-primary', () => busy(save, async () => {
      if (!d.title.trim()) { title.focus(); throw new Error('Bitte einen Titel eintragen.'); }
      const item = { id: d.id, title: d.title.trim(), icon: d.icon, durationMin: d.durationMin, maxPlayers: d.maxPlayers, description: d.description.trim(), hostPlays: d.hostPlays };
      const c = qp.custom.slice(); if (d.index === -1) c.push(item); else c[d.index] = item;
      await saveQp({ builtins: qp.builtins, custom: c }, '„' + item.title + '“ steht in der Schnellauswahl.'); qpEdit = null; rerender();
    }));
    return el('div', { class: 'type-f' },
      field('Symbol', icons),
      el('div', { class: 'cols' }, field('Titel', title, 'Steht so als Spielname am Tisch.'), field('Plätze', max, 'Inklusive Ersteller, höchstens ' + qp.maxPlayers + '.')),
      el('div', { class: 'cols' }, field('Dauer', dur), el('label', { class: 'switch' }, el('span', null, el('b', { text: 'Ersteller spielt mit' }), el('small', { text: 'Belegt dann gleich einen Platz.' })), host)),
      field('Beschreibung', desc, 'Wird als „Hinweise zur Partie“ vorgeschlagen.', 'optional'),
      el('div', { class: 'actions' }, save, btn('Abbrechen', 'btn-ghost', () => { qpEdit = null; rerender(); })));
  }

  /* ---------- Mitteilungen & Essenszeiten ---------- */
  const MEALTIMES = [['fruehstueck', 'Frühstück'], ['mittag', 'Mittagessen'], ['abend', 'Abendessen']];
  const MEAL_MODES = [['kochen', 'Wir kochen gemeinsam'], ['bestellen', 'Wird bestellt'], ['selbst', 'Jeder für sich']];
  const openMealDetails = new Set();
  const essenForm = {
    draft: null, saved: '', label: 'Essen',
    // essen: Zeiten je Tag und Mahlzeit; plan: angebotene Mahlzeiten je Tag (null = alle an allen Tagen)
    reset() { if (!board) return; const ck = board.infos.cooking || {};
      this.draft = JSON.parse(JSON.stringify({ essen: board.infos.essen || {}, plan: board.infos.plan || null, menu: board.infos.menu || {}, timeMode: board.infos.timeMode || 'point', selfCater: !!ck.selfCater, modes: ck.modes || {}, notes: ck.notes || {} })); this.saved = JSON.stringify(this.draft); },
    dirty() { return !!this.draft && JSON.stringify(this.draft) !== this.saved; },
    async save() { const r = await api('orga/meals', { ...this.draft, stamp: board.con.mealStamp }); board.con.mealStamp = r.stamp; board.infos = { ...board.infos, ...r, cooking: { ...(board.infos.cooking || {}), selfCater: r.selfCater, modes: r.modes, notes: r.notes } }; this.reset(); kitchenData = null; cooking = null; },
    discard() { this.reset(); },
  };
  k.addForm(essenForm);
  function secInfos() {
    const wait = need(); if (wait) return wait;
    const msgs = board.infos.meldungen || [];
    const ta = input({ multi: true, max: 600, rows: 3, ph: 'Neue Mitteilung an alle (z. B. „Frühstück heute erst ab 9 Uhr“)', label: 'Neue Mitteilung' });
    const post = btn('Mitteilung veröffentlichen', 'btn-primary', () => busy(post, async () => {
      if (!ta.value.trim()) { ta.focus(); throw new Error('Bitte einen Text eingeben.'); }
      board.infos = await api('orga/messages', { text: ta.value }); ta.value = ''; rerender(); toast('Mitteilung ist für alle sichtbar.');
    }));
    const list = msgs.map(m => el('div', { class: 'per' },
      el('div', { class: 'per-h' }, el('span', { style: 'flex:1;white-space:pre-wrap', translate: 'no', text: m.text }),
        el('button', { class: 'x-btn', type: 'button', 'aria-label': 'Mitteilung löschen', onclick: async e => {
          if (!confirm('Mitteilung löschen?\n\n„' + m.text.slice(0, 120) + (m.text.length > 120 ? '…' : '') + '“\n\nSie verschwindet für alle.')) return;
          await busy(e.currentTarget, async () => { board.infos = await api('orga/messages/delete', { id: m.id }); rerender(); toast('Mitteilung gelöscht.'); });
        } }, '✕')),
      el('small', { class: 'help', text: whenTxt(m.atMs) + ' Uhr' })));
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec' },
        el('h3', { text: 'Mitteilungen der Orga' }),
        help('Alle sehen auf der Pinnwand einen Hinweis, bis sie die Mitteilung geöffnet haben; wer Benachrichtigungen eingeschaltet hat, bekommt sie aufs Handy. Sie bleibt sichtbar, bis du sie löschst. Essenszeiten stehen im Essensplan.'),
        msgs.length ? el('div', { class: 'persons' }, list) : help('Zurzeit keine Mitteilungen.'),
        ta, el('div', { class: 'actions' }, post)));
  }

  /** Programm: Veranstaltungen der Orga (Infos, „Mein Plan“, Kalender-Abo). */
  let progEdit = null; // Entwurf { id?, title, day, from, to, room, note }
  function secProgramme() {
    const wait = need(); if (wait) return wait;
    const items = (board.infos && board.infos.programm) || [], days = board.con.days.map(d => d.date);
    const clock = ms => new Date(ms).toLocaleTimeString('de-DE', { timeZone: tz(), hour: '2-digit', minute: '2-digit' });
    const blank = () => ({ title: '', day: days.includes(today()) ? today() : days[0], from: '', to: '', room: '', note: '' });
    const d = progEdit = progEdit || blank(); // Entwurf bleibt beim Neuzeichnen erhalten
    const title = input({ max: 80, value: d.title, ph: 'z. B. Kneipenquiz, Turnier, Begrüßung', label: 'Titel' });
    const day = el('select', { 'aria-label': 'Tag' }, days.map(x => el('option', { value: x, text: dayLong(x), selected: x === d.day })));
    const from = input({ type: 'time', value: d.from, label: 'Beginn' }), to = input({ type: 'time', value: d.to, label: 'Ende' });
    const room = input({ max: 60, value: d.room, ph: 'z. B. Saal', label: 'Raum' });
    const dl = el('datalist', { id: 'prog-rooms' }, (board.rooms || []).map(r => el('option', { value: r.name })));
    room.setAttribute('list', 'prog-rooms');
    const note = input({ max: 200, value: d.note, ph: 'z. B. Anmeldung am Orga-Tisch', label: 'Hinweis' });
    [['title', title], ['day', day], ['from', from], ['to', to], ['room', room], ['note', note]].forEach(([k2, i]) => i.addEventListener('input', () => { d[k2] = i.value; }));
    const save = btn(d.id ? 'Änderung speichern' : 'Programmpunkt anlegen', 'btn-primary', () => busy(save, async () => {
      const r = await api('orga/programm', { id: d.id || '', title: title.value, day: day.value, from: from.value, to: to.value, room: room.value, note: note.value });
      board.infos.programm = r.programme; progEdit = null; rerender(); toast(d.id ? 'Programmpunkt geändert.' : 'Programmpunkt angelegt – steht in den Infos und im Plan aller.');
    }));
    const cancel = d.id || d.title ? btn(d.id ? 'Abbrechen' : 'Leeren', 'btn-ghost', () => { progEdit = null; rerender(); }) : null;
    const rows = days.filter(x => items.some(p => p.day === x)).map(x => el('div', { class: 'room-box' }, el('b', { text: dayLong(x) }),
      el('div', { class: 'persons' }, items.filter(p => p.day === x).map(p => el('div', { class: 'per' },
        el('div', { class: 'per-h' },
          el('span', { style: 'flex:1' }, el('b', { text: p.point ? clock(p.startMs) : clock(p.startMs) + '–' + clock(p.endMs) }), ' ', el('span', { class: 'notranslate', translate: 'no', text: p.title }),
            p.room ? el('span', { class: 'help' }, ' · ', el('span', { class: 'notranslate', translate: 'no', text: p.room })) : ''),
          el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => {
            progEdit = { id: p.id, title: p.title, day: p.day, from: clock(p.startMs), to: p.point ? '' : clock(p.endMs), room: p.room, note: p.note }; rerender();
            setTimeout(() => { const f = document.getElementById('prog-form'); if (f) f.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 0);
          } }, 'Ändern'),
          el('button', { class: 'x-btn', type: 'button', 'aria-label': 'Programmpunkt löschen', onclick: async e => {
            if (!confirm('Programmpunkt löschen?\n\n„' + p.title + '“\n\nEr verschwindet aus den Infos und aus allen Plänen.')) return;
            await busy(e.currentTarget, async () => { board.infos.programm = (await api('orga/programm/delete', { id: p.id })).programme; if (progEdit && progEdit.id === p.id) progEdit = null; rerender(); toast('Programmpunkt gelöscht.'); });
          } }, '✕')),
        p.note ? el('small', { class: 'help notranslate', translate: 'no', text: p.note }) : '')))));
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec' },
        el('h3', { text: 'Programm der Con' }),
        help('Veranstaltungen für alle, z. B. Begrüßung, Turnier oder Kneipenquiz. Sie stehen auf der Pinnwand unter „Infos“, in „Mein Plan“ jeder Person und in ihrem Kalender-Abo. Neue Cons aus einer Vorlage übernehmen sie (mit verschobenen Tagen).'),
        rows.length ? el('div', null, rows) : help('Noch keine Programmpunkte.')),
      el('div', { class: 'card vw-sec', id: 'prog-form' },
        el('h3', { text: d.id ? 'Programmpunkt ändern' : 'Neuer Programmpunkt' }),
        field('Titel', title), field('Tag', day),
        el('div', { class: 'cols' }, field('Beginn', from), field('Ende (leer = nur Beginn)', to)),
        help('Endet er nach Mitternacht, einfach die Uhrzeit eintragen (z. B. 01:00) – das zählt dann zum nächsten Morgen.'),
        field('Raum (optional)', room), dl, field('Hinweis (optional)', note),
        el('div', { class: 'actions' }, save, cancel)));
  }

  /** Essensplan: welche Mahlzeiten es an welchem Tag gibt, mit Zeiten (Infos der Pinnwand, Küche). */
  function secPlan() {
    const wait = need(); if (wait) return wait;
    const dr = essenForm.draft, ed = dr.essen, days = board.con.days.map(x => x.date);
    // Was es gibt: je Ernährungsform, die die Anmeldung anbietet (ohne Angebot nur ein Feld)
    const rs = k.regSettings(), diets = [['normal', rs && rs.meals && (rs.meals.veg || rs.meals.vegan) ? 'Normal' : 'Gericht']]
      .concat(rs && rs.meals && rs.meals.veg ? [['veg', 'Vegetarisch']] : [], rs && rs.meals && rs.meals.vegan ? [['vegan', 'Vegan']] : []);
    const on = (d, m) => !dr.plan || (dr.plan[d] || []).includes(m);
    const toggle = (d, m, v) => {
      if (!dr.plan) dr.plan = Object.fromEntries(days.map(x => [x, MEALTIMES.map(([mm]) => mm)])); // erster Haken: Plan anlegen (bisher alles an)
      const cur = new Set(dr.plan[d] || []); v ? cur.add(m) : cur.delete(m);
      dr.plan[d] = MEALTIMES.map(([mm]) => mm).filter(mm => cur.has(mm));
      k.changed();
    };
    function mealRow(d, m, label) {
      const key = d + '-' + m, context = label + ', ' + dayLong(d), active = on(d, m);
      const checkId = 'meal-plan-check-' + key;
      const check = el('label', { class: 'meal-plan-check' }, el('input', { id: checkId, type: 'checkbox', checked: active,
        'aria-label': context, onchange: e => {
          const keepFocus = document.activeElement === e.target;
          toggle(d, m, e.target.checked);
          if (keepFocus) $(checkId)?.focus({ preventScroll: true });
        } }), label);
      const row = el('div', { class: 'meal-plan-row' + (!active ? ' is-off' : '') }, check);
      if (!active) return row;

      const modeOf = () => dr.modes[d]?.[m] || 'kochen';
      const hasNoteField = () => dr.selfCater && modeOf() !== 'selbst';
      const getNote = () => dr.notes[d]?.[m] || '';
      const getMenu = k2 => dr.menu[d]?.[m]?.[k2] || '';
      const preview = el('span', { class: 'meal-plan-preview' });
      function refreshPreview() {
        const note = hasNoteField() && getNote().trim(), n = diets.filter(([k2]) => getMenu(k2).trim()).length;
        preview.textContent = note || (n ? plural(n, 'Gericht', 'Gerichte') : hasNoteField() ? '+ Hinweis oder Gericht' : '+ Gericht hinzufügen');
      }
      const panelId = 'meal-plan-details-' + key;
      const panel = el('div', { class: 'meal-plan-fields', id: panelId, hidden: !openMealDetails.has(key) });
      function renderFields() {
        panel.replaceChildren(...[
          hasNoteField() ? el('label', { class: 'meal-plan-note' }, el('span', { text: 'Hinweis (optional)' }),
            k.text(getNote, v => { (dr.notes[d] ||= {})[m] = v; refreshPreview(); }, { max: 160, ph: modeOf() === 'bestellen' ? 'z. B. Pizza bis 18 Uhr' : 'z. B. Küche ab 17 Uhr frei' })) : null,
          ...diets.map(([k2, diet]) => el('label', null, el('span', { text: diet }),
            k.text(() => getMenu(k2), v => { ((dr.menu[d] ||= {})[m] ||= {})[k2] = v; refreshPreview(); }, { max: 120, ph: 'Was gibt es? (optional)' }))),
        ].filter(Boolean));
        refreshPreview();
      }
      const details = el('button', { type: 'button', class: 'meal-plan-details', 'aria-controls': panelId, 'aria-expanded': String(!panel.hidden),
        onclick: () => {
          panel.hidden = !panel.hidden;
          if (panel.hidden) openMealDetails.delete(key); else openMealDetails.add(key);
          details.setAttribute('aria-expanded', String(!panel.hidden));
        } }, el('span', { class: 'meal-plan-sr', text: 'Details für ' + context + ': ' }), preview, el('span', { class: 'meal-plan-chevron', 'aria-hidden': 'true', text: '›' }));
      const span = dr.timeMode === 'span';
      const time = k.text(() => ed[d]?.[m] || '', v => { (ed[d] ||= {})[m] = v; }, { max: 60, ph: span ? '12:00–13:30' : '12:30' });
      time.className = 'meal-plan-time' + (span ? ' is-span' : ''); time.setAttribute('aria-label', span ? 'Von–bis: ' + context : 'Uhrzeit: ' + context);
      const mode = dr.selfCater ? el('select', { class: 'meal-plan-mode', 'aria-label': 'Art: ' + context,
        onchange: e => { (dr.modes[d] ||= {})[m] = e.target.value; renderFields(); k.changed(false); } },
        MEAL_MODES.map(([v, t]) => el('option', { value: v, selected: modeOf() === v, text: t }))) : null;
      renderFields();
      row.append(time);
      if (mode) row.append(mode);
      row.append(details, panel);
      return row;
    }
    const cards = days.map(d => el('section', { class: 'meal-plan-day', 'aria-labelledby': 'meal-plan-day-' + d },
      el('h4', { id: 'meal-plan-day-' + d, text: dayLong(d) }),
      ...MEALTIMES.map(([m, label]) => mealRow(d, m, label))));
    return el('div', { class: 'vw-sec' },
      !k.mods().selbstversorger ? null : el('div', { class: 'card vw-sec' },
        k.sw('Selbstversorger-Con', k.onOff(!!dr.selfCater,
          'Teilnehmende kochen selbst. Je Mahlzeit wählst du unten „Wir kochen gemeinsam“, „Wird bestellt“ oder „Jeder für sich“. In den Essensabfragen tragen sich alle mit „Ich koche mit – was?“ bzw. „Ich bestelle mit – was?“ ein; unter Essen › Kochen & Einkaufen stehen Köche, Kochteams, Bestellungen, Rezepte und die Einkaufsliste.',
          'Die Küche kocht (oder es gibt kein Essen über die Con).'), () => !!dr.selfCater, v => { dr.selfCater = v; })),
      el('div', { class: 'card vw-sec' },
        el('h3', { text: 'Essen: Mahlzeiten und Zeiten' }),
        help('Nur angehakte Mahlzeiten stehen auf der Pinnwand und zählen in der Küche. Ohne Uhrzeit steht dort „noch offen“. Hinweis und Gerichte kannst du je Mahlzeit aufklappen und nach Bedarf ergänzen.'),
        el('div', { class: 'f' }, el('span', { class: 'lbl', id: 'meal-time-lbl', text: 'Essen gibt es' }),
          el('div', { class: 'seg', role: 'radiogroup', 'aria-labelledby': 'meal-time-lbl' }, [['point', 'zu einer Uhrzeit'], ['span', 'in einem Zeitraum']].map(([v, t]) =>
            el('label', null, el('input', { type: 'radio', name: 'meal-time-mode', value: v, checked: (dr.timeMode || 'point') === v, onchange: () => { dr.timeMode = v; k.changed(); } }), t))),
          help(dr.timeMode === 'span' ? 'Zum Beispiel „12:00–13:30“. In „Mein Plan“ und im Kalender steht die Mahlzeit dann von–bis.'
            : 'Zum Beispiel „12:30“. In „Mein Plan“ und im Kalender steht nur die Uhrzeit, ohne Ende.')),
        el('div', { class: 'meal-plan-days' + (dr.selfCater ? ' self-cater' : '') + (dr.timeMode === 'span' ? ' span-times' : '') }, cards),
        dr.plan ? null : help('Noch kein Plan gespeichert: Zurzeit gelten alle drei Mahlzeiten an allen Tagen.')),
      k.mods().anmeldung ? signupQuestionCard() : null,
      dietHint());
  }

  /* ---------- Selbstversorger: Kochen & Einkaufen ---------- */
  let cooking = null, cookingReq = null, cookingErr = '', recEdit = null, teamFor = null, pickFor = null;
  function loadCooking() {
    if (cookingReq) return;
    cookingErr = '';
    cookingReq = api('orga/kochen').then(r => { cooking = r; }).catch(e => { cookingErr = e.message; }).finally(() => { cookingReq = null; rerender(); });
  }
  const MEALN = { fruehstueck: 'Frühstück', mittag: 'Mittagessen', abend: 'Abendessen' };
  const TARGET = { alle: 'alle Mitessenden', normal: 'nur „normal“ (ohne vegetarisch/vegan)', veg: 'nur vegetarisch', vegan: 'nur vegan', vegveg: 'vegetarisch und vegan' };
  const COUNT_UNITS = ['Stück', 'Packung', 'Dose', 'Glas', 'Flasche', 'Bund'];
  /** Mitessende einer Mahlzeit laut Küchenzählung, je nach Zielgruppe des Rezepts. */
  function eaters(day, meal, target) {
    const d = kitchenData && kitchenData.days.find(x => x.date === day), c = d && d.meals.find(x => x.meal === meal);
    if (!c) return 0;
    return target === 'normal' ? c.normal : target === 'veg' ? c.veg : target === 'vegan' ? c.vegan : target === 'vegveg' ? c.veg + c.vegan : c.total;
  }
  /** Menge hochrechnen und sinnvoll runden: g/ml auf 5 bzw. 10, ab 1000 in kg/l; Stück, Dosen … ganze; EL/TL halbe. */
  const toBase = (a, u) => u === 'kg' ? [a * 1000, 'g'] : u === 'l' ? [a * 1000, 'ml'] : [a, u];
  function qtyTxt(a, u) {
    if (u === 'nach Bedarf') return 'nach Bedarf';
    if (a === null || a === undefined || Number.isNaN(a)) return u === 'Stück' ? '' : u;
    let [x, v] = toBase(a, u);
    if (v === 'g' || v === 'ml') { x = x >= 100 ? Math.ceil(x / 10 - 1e-9) * 10 : Math.ceil(x / 5 - 1e-9) * 5; return x >= 1000 ? (Math.ceil(x / 100 - 1e-9) / 10).toLocaleString((window.CV?.locale || 'de-DE')) + (v === 'g' ? ' kg' : ' l') : x + ' ' + v; }
    if (COUNT_UNITS.includes(v)) return Math.ceil(x - 1e-9) + ' ' + v;
    if (['EL', 'TL', 'Prise', 'Handvoll'].includes(v)) return (Math.ceil(x * 2 - 1e-9) / 2).toLocaleString((window.CV?.locale || 'de-DE')) + ' ' + v;
    return (Math.ceil(x * 10 - 1e-9) / 10).toLocaleString((window.CV?.locale || 'de-DE')) + ' ' + v;
  }
  /** Zutaten eines Rezepts für n Personen (allgemeine Liste: feste Mengen). */
  const scaled = (r, n) => r.items.map(it => ({ name: it.name, unit: it.unit, pantry: !!it.pantry, amount: it.amount === null ? null : (r.base ? it.amount * n / r.base : it.amount) }));
  /** Alles zusammengezählt (gleicher Name und gleiche Einheit, g/kg und ml/l zusammen). */
  function totals(lists) {
    const m = new Map();
    for (const it of lists.flat()) {
      const [a, u] = it.amount === null ? [null, it.unit] : toBase(it.amount, it.unit), key = it.name.trim().toLowerCase() + '|' + u;
      const o = m.get(key) || { name: it.name.trim(), unit: u, amount: null };
      if (a !== null) o.amount = (o.amount || 0) + a;
      m.set(key, o);
    }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }
  const slotTitle = x => dayLong(x.day) + ' · ' + MEALN[x.meal];
  /** Einkaufsliste: je Mahlzeit (hochgerechnet), allgemein und gesamt. */
  function shoppingLists() {
    const per = cooking.slots.filter(x => x.mode === 'kochen').map(x => ({ x, recipes: cooking.recipes.filter(r => r.day === x.day && r.meal === x.meal).map(r => { const n = eaters(x.day, x.meal, r.target); return { r, n, items: scaled(r, n) }; }) })).filter(p => p.recipes.length);
    const general = cooking.recipes.filter(r => !r.day).map(r => ({ r, items: scaled(r, 0) }));
    const all = [...per.flatMap(p => p.recipes.map(q => q.items)), ...general.map(g => g.items)].flat();
    return { per, general, total: totals(all.filter(it => !it.pantry)), pantry: totals(all.filter(it => it.pantry)) };
  }
  function printShopping() {
    const w = window.open('', '_blank'); if (!w) { toast('Bitte Pop-ups für diese Seite erlauben.', 6000); return; }
    const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const L = shoppingLists(), row = it => '<tr><td class="box">☐</td><td>' + esc(qtyTxt(it.amount, it.unit)) + '</td><td>' + esc(it.name) + (it.pantry ? ' <span class="m">(Vorrat)</span>' : '') + '</td></tr>';
    const al = r => r.allergens && (r.allergens.length || r.maybe.length) ? '<p class="m">Allergene: ' + esc([r.allergens.join(', '), r.maybe.length ? 'kann enthalten: ' + r.maybe.join(', ') : ''].filter(Boolean).join(' · ')) + '</p>' : '';
    const table = items => '<table><tbody>' + items.map(row).join('') + '</tbody></table>';
    w.document.write('<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Einkaufsliste</title><style>body{font:11pt system-ui,sans-serif;margin:14mm}.m{color:#555}h1{font-size:16pt;margin:0 0 4px}h2{font-size:13pt;margin:16px 0 4px}h3{font-size:11pt;margin:10px 0 2px}table{border-collapse:collapse;width:100%}td{border-bottom:1px solid #ccc;padding:4px 6px;vertical-align:top}td.box{width:18px}td:nth-child(2){width:110px;white-space:nowrap}.noprint{margin-bottom:10px}@media print{.noprint{display:none}body{margin:0}}@page{size:A4;margin:12mm}</style></head><body>' +
      '<div class="noprint"><button onclick="print()">Drucken / als PDF sichern</button></div><h1>Einkaufsliste – ' + esc(board.con.name) + '</h1><p>Mengen hochgerechnet auf die Mitessenden (Stand jetzt). Gerundet auf handliche Mengen.</p>' +
      '<h2>Alles zusammen</h2>' + (L.total.length ? table(L.total) : '<p>Noch keine Rezepte.</p>') +
      (L.pantry.length ? '<h2>Aus dem Vorrat – vorher prüfen</h2><p class="m">Salz, Öl, Gewürze … meist schon da; nur kaufen, was fehlt.</p>' + table(L.pantry) : '') +
      (L.general.length ? '<h2>Allgemein</h2>' + L.general.map(g => '<h3>' + esc(g.r.title) + '</h3>' + table(g.items)).join('') : '') +
      (L.per.length ? '<h2>Je Mahlzeit</h2>' + L.per.map(p => '<h3>' + esc(slotTitle(p.x)) + '</h3>' + p.recipes.map(q => '<p><b>' + esc(q.r.title) + '</b> – für ' + q.n + ' ' + (q.n === 1 ? 'Person' : 'Personen') + ' (' + esc(TARGET[q.r.target]) + '; Rezept für ' + q.r.base + ')</p>' + al(q.r) + table(q.items)).join('')).join('') : '') +
      '</body></html>');
    w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch { /* Knopf */ } }, 300);
  }
  function printCookPlan() {
    const w = window.open('', '_blank'); if (!w) { toast('Bitte Pop-ups für diese Seite erlauben.', 6000); return; }
    const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const MODE = { kochen: 'Wir kochen gemeinsam', bestellen: 'Wird bestellt', selbst: 'Jeder für sich' };
    const recs = x => cooking.recipes.filter(r => r.day === x.day && r.meal === x.meal).map(r => { const n = eaters(x.day, x.meal, r.target);
      return '<div class="rec"><h3>' + esc(r.title) + ' <span class="m">– für ' + n + ' (' + esc(TARGET[r.target]) + ')</span></h3>' +
        (r.allergens.length || r.maybe.length ? '<p class="al">Allergene: ' + esc([r.allergens.join(', '), r.maybe.length ? 'kann enthalten: ' + r.maybe.join(', ') : ''].filter(Boolean).join(' · ')) + '</p>' : '') +
        '<p>' + scaled(r, n).map(it => esc((qtyTxt(it.amount, it.unit) ? qtyTxt(it.amount, it.unit) + ' ' : '') + it.name)).join(' · ') + '</p>' +
        (r.steps.length ? '<ol>' + r.steps.map(t => '<li>' + esc(t) + '</li>').join('') + '</ol>' : '') + (r.note ? '<p class="m">' + esc(scaleNote(r.note, r.base, n)) + '</p>' : '') + '</div>'; }).join('');
    w.document.write('<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Kochplan</title><style>body{font:11pt system-ui,sans-serif;margin:14mm}h1{font-size:16pt;margin:0 0 6px}h2{font-size:12pt;margin:14px 0 2px}h3{font-size:11pt;margin:8px 0 2px}.rec{border-left:3px solid #ccc;padding-left:8px;margin:6px 0;break-inside:avoid}.al{border:1px solid #e0a040;border-radius:6px;padding:2px 6px;display:inline-block;margin:2px 0}ol{margin:4px 0 0 18px;padding:0}ul{margin:4px 0 0 18px;padding:0}.m{color:#555}.noprint{margin-bottom:10px}@media print{.noprint{display:none}body{margin:0}}@page{size:A4;margin:12mm}</style></head><body>' +
      '<div class="noprint"><button onclick="print()">Drucken / als PDF sichern</button></div><h1>Kochplan und Bestellungen – ' + esc(board.con.name) + '</h1><p class="m">' + esc(ALLERGEN_NOTE) + '</p>' +
      cooking.slots.map(x => '<h2>' + esc(slotTitle(x)) + ' <span class="m">· ' + MODE[x.mode] + ' · ' + eaters(x.day, x.meal, 'alle') + ' essen mit</span></h2>' + (x.note ? '<p>' + esc(x.note) + '</p>' : '') +
        (x.mode === 'kochen' ? (x.cooks.length ? '<ul>' + x.cooks.map(c => '<li>' + (c.team ? '<b>Kochteam:</b> ' : '') + esc(c.name) + (c.text ? ' – ' + esc(c.text) : '') + '</li>').join('') + '</ul>' : '<p class="m">Noch niemand eingetragen.</p>') + recs(x) : '') +
        (x.mode === 'bestellen' ? (x.orders.length ? '<ul>' + x.orders.map(o => '<li>' + esc(o.name) + (o.text ? ': ' + esc(o.text) : '') + '</li>').join('') + '</ul>' : '<p class="m">Noch keine Bestellwünsche.</p>') : '')).join('') +
      '</body></html>');
    w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch { /* Knopf */ } }, 300);
  }
  function cookTeamForm(x, reload) {
    const picked = new Set(), picker = el('div', { class: 'cook-team-picker' });
    const count = el('small', { class: 'help', 'aria-live': 'polite' });
    const norm = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('de-DE');
    function showPeople(people) {
      if (!people.length) { picker.replaceChildren(help('Noch keine bestätigten Teilnehmenden. Freitext ist trotzdem möglich.')); return; }
      const search = input({ type: 'search', label: 'Teilnehmende suchen', ph: 'Name oder Nickname suchen' });
      const list = el('div', { class: 'cook-team-options' });
      const refreshCount = () => { count.textContent = picked.size + ' ausgewählt'; };
      function filter() {
        const terms = norm(search.value.trim()).split(/\s+/);
        const matches = people.filter(p => terms.every(t => norm(p.name).includes(t)));
        list.replaceChildren(...(matches.length ? matches.map(p => el('label', null,
          el('input', { type: 'checkbox', checked: picked.has(p.id), onchange: e => {
            if (e.target.checked) picked.add(p.id); else picked.delete(p.id);
            refreshCount();
          } }), p.name)) : [help('Keine passenden Namen.')]));
        list.scrollTop = 0;
      }
      search.addEventListener('input', filter);
      filter(); refreshCount();
      picker.replaceChildren(search, count, list);
    }
    function load() {
      picker.replaceChildren(help('Teilnehmende werden geladen …'));
      api('orga/kochen/team-personen').then(r => showPeople(r.people)).catch(e => {
        picker.replaceChildren(help('Teilnehmende konnten nicht geladen werden: ' + e.message), btn('Erneut laden', 'btn-ghost btn-sm', load));
      });
    }
    const nm = input({ max: 80, ph: 'z. B. Team Nudel oder Helfer ohne Anmeldung' });
    const tx = input({ max: 120, ph: 'Was wird gekocht?' });
    const ok = btn('Eintragen', 'btn-primary btn-sm', () => busy(ok, async () => {
      await api('orga/kochen/eintrag', { day: x.day, meal: x.meal, kind: 'kochen', personIds: [...picked], name: nm.value.trim(), text: tx.value.trim() });
      teamFor = null; reload(); toast('Kochteam eingetragen.');
    }));
    load();
    return el('div', { class: 'cook-team-form' },
      el('fieldset', { class: 'cook-team-fieldset' }, el('legend', { text: 'Bestätigte Teilnehmende auswählen' }), picker),
      el('div', { class: 'cols' }, field('Teamname oder weitere Namen', nm, null, 'optional'), field('Gericht', tx, null, 'optional')),
      help('Ausgewählte Personen erscheinen auf der Pinnwand mit ihrem Pinnwand-Namen, Nickname oder Kurznamen. Der Freitext ist dort ebenfalls sichtbar.'),
      el('div', { class: 'actions' }, btn('Abbrechen', 'btn-ghost btn-sm', () => { teamFor = null; rerender(); }), ok));
  }
  function secCooking() {
    const wait = need(); if (wait) return wait;
    if (!cooking) { if (cookingErr) return failed(cookingErr, loadCooking); loadCooking(); return el('p', { class: 'help', text: 'Lädt …' }); }
    if (!kitchenData) { if (kitchenErr) return failed(kitchenErr, loadKitchen); loadKitchen(); return el('p', { class: 'help', text: 'Lädt …' }); }
    if (!cooking.selfCater) return el('div', { class: 'card vw-sec' }, help('Für Selbstversorger-Cons: wer kocht wann was, Kochteams, Bestellungen, Rezepte und Einkaufsliste. Einschalten unter Essen › Essensplan › „Selbstversorger-Con“.'),
      el('div', { class: 'actions' }, el('a', { class: 'btn btn-soft', href: '#essensplan' }, 'Zum Essensplan')));
    if (recEdit) return recipeForm(recEdit);
    const reload = () => { cooking = null; kitchenData = null; rerender(); };
    const del = (id, what) => async e => { if (!confirm(what + ' entfernen?')) return; await busy(e.currentTarget, async () => { await api('orga/kochen/eintrag-loeschen', { id }); reload(); toast('Entfernt.'); }); };
    const card = x => {
      const n = eaters(x.day, x.meal, 'alle'), d = kitchenData.days.find(q => q.date === x.day), c = d && d.meals.find(q => q.meal === x.meal);
      const head = el('div', { class: 'type-h' }, el('span', { class: 'grow' }, el('b', { text: slotTitle(x) }),
        el('small', { text: { kochen: 'Wir kochen gemeinsam', bestellen: 'Wird bestellt', selbst: 'Jeder für sich' }[x.mode] + ' · ' + n + (n === 1 ? ' isst mit' : ' essen mit') + (c && (c.veg || c.vegan) ? ' (' + [c.veg ? c.veg + ' veg.' : '', c.vegan ? c.vegan + ' vegan' : ''].filter(Boolean).join(', ') + ')' : '') + (x.note ? ' · ' + x.note : '') })));
      if (x.mode === 'selbst') return el('div', { class: 'type' }, head);
      const body = [];
      if (x.mode === 'kochen') {
        body.push(el('b', { text: 'Wer kocht' }), x.cooks.length ? el('div', { class: 'persons' }, x.cooks.map(k2 => el('div', { class: 'occ-row' },
          el('span', { text: (k2.team ? '👥 Kochteam: ' : '') + k2.name + (k2.text ? ' – ' + k2.text : '') + (k2.source === 'r' ? ' (Anmeldung)' : k2.source === 'p' ? ' (Pinnwand)' : '') }),
          el('button', { class: 'x-btn', type: 'button', 'aria-label': k2.name + ' entfernen', text: '✕', onclick: del(k2.id, '„' + k2.name + '“') })))) : help('Noch niemand – Teilnehmende tragen sich in der Essensabfrage ein („Ich koche mit“), oder du teilst ein Kochteam ein.'));
        const key = x.day + '|' + x.meal;
        if (teamFor === key) body.push(cookTeamForm(x, reload));
        else body.push(el('div', { class: 'actions' }, btn('Kochteam einteilen', 'btn-soft btn-sm', () => { teamFor = key; rerender(); })));
        const recs = cooking.recipes.filter(r => r.day === x.day && r.meal === x.meal);
        body.push(el('b', { text: 'Rezepte und Einkauf' }), ...recs.map(r => { const m = eaters(x.day, x.meal, r.target); return el('div', { class: 'per' },
          el('div', { class: 'per-h' }, el('b', { text: r.title }), el('small', { text: 'Rezept für ' + r.base + ' → für ' + m + (m === 1 ? ' Person' : ' Personen') + ' (' + TARGET[r.target] + ')' })),
          el('div', { class: 'help', text: scaled(r, m).map(it => (qtyTxt(it.amount, it.unit) ? qtyTxt(it.amount, it.unit) + ' ' : '') + it.name + (it.pantry ? ' (Vorrat)' : '')).join(' · ') || 'Noch keine Zutaten.' }),
          r.allergens.length || r.maybe.length ? el('div', { class: 'rl-inline' }, el('small', { text: 'Allergene:' }), LIB.chips(r.allergens, r.maybe)) : null,
          r.steps.length || r.note ? el('details', { class: 'rl-howto' }, el('summary', { text: r.steps.length ? 'Zubereitung (' + r.steps.length + ' Schritte)' : 'Hinweis' }),
            r.steps.length ? el('ol', { class: 'rl-steps' }, r.steps.map(t => el('li', { text: t }))) : null, r.note ? el('p', { class: 'help', text: scaleNote(r.note, r.base, m) }) : null) : null,
          el('div', { class: 'actions' }, btn('Bearbeiten', 'btn-ghost btn-sm', () => { recEdit = { day: x.day, meal: x.meal, r }; rerender(); }),
            btn('Löschen', 'btn-ghost btn-sm danger-link', async e => { if (!confirm('Rezept „' + r.title + '“ löschen?')) return; await busy(e.currentTarget, async () => { await api('orga/kochen/rezept-loeschen', { id: r.id }); reload(); }); }))); }),
          pickFor === key ? LIB.picker(lr => { pickFor = null; recEdit = { day: x.day, meal: x.meal, r: null, from: lr }; rerender(); window.scrollTo({ top: 0 }); }, () => { pickFor = null; rerender(); })
            : el('div', { class: 'actions' }, btn('📖 Aus der Rezeptsammlung', 'btn-soft btn-sm', () => { pickFor = key; teamFor = null; rerender(); }),
              btn('+ Eigenes Rezept', 'btn-ghost btn-sm', () => { recEdit = { day: x.day, meal: x.meal, r: null }; rerender(); })));
      } else {
        body.push(el('b', { text: 'Bestellungen (' + x.orders.length + ')' }), x.orders.length ? el('div', { class: 'persons' }, x.orders.map(o => el('div', { class: 'occ-row' },
          el('span', { text: o.name + (o.text ? ': ' + o.text : '') }), el('button', { class: 'x-btn', type: 'button', 'aria-label': o.name + ' entfernen', text: '✕', onclick: del(o.id, 'Bestellung von „' + o.name + '“') })))) : help('Noch keine Bestellwünsche – Teilnehmende tragen sie in der Essensabfrage ein („Ich bestelle mit – was?“).'));
        const key = 'b' + x.day + '|' + x.meal;
        if (teamFor === key) {
          const nm = input({ max: 80, ph: 'Name', label: 'Name' }), tx = input({ max: 120, ph: 'z. B. Pizza Margherita', label: 'Bestellung' });
          const ok = btn('Eintragen', 'btn-primary btn-sm', () => busy(ok, async () => { await api('orga/kochen/eintrag', { day: x.day, meal: x.meal, kind: 'bestellen', name: nm.value.trim(), text: tx.value.trim() }); teamFor = null; reload(); }));
          body.push(el('div', { class: 'cols' }, field('Name', nm), field('Bestellung', tx)), el('div', { class: 'actions' }, btn('Abbrechen', 'btn-ghost btn-sm', () => { teamFor = null; rerender(); }), ok));
        } else body.push(el('div', { class: 'actions' }, btn('Bestellung von Hand', 'btn-ghost btn-sm', () => { teamFor = key; rerender(); })));
      }
      return el('div', { class: 'type' }, head, el('div', { class: 'type-f', style: 'display:grid;gap:8px' }, body));
    };
    const L = shoppingLists();
    return el('div', { class: 'vw-sec' },
      help('Je Mahlzeit: wer isst mit (Küchenzählung), wer kocht – aus der Essensabfrage, der Anmeldung oder als von dir eingeteiltes Kochteam –, Bestellwünsche und Rezepte. Rezepte nimmst du aus der Rezeptsammlung oder gibst sie für 1–4 Personen ein; die Einkaufsliste rechnet sie auf die Mitessenden hoch (vegetarische Rezepte nur für die Vegetarier usw.). Der Kochplan zum Drucken enthält Mengen, Allergene und Zubereitung.'),
      el('div', { class: 'actions' }, btn('Einkaufsliste drucken', 'btn-primary', printShopping), btn('Kochplan & Bestellungen drucken', 'btn-soft', printCookPlan), btn('Neu laden', 'btn-ghost', reload)),
      el('div', { class: 'types' }, cooking.slots.map(card)),
      el('div', { class: 'card vw-sec' }, el('h3', { text: 'Allgemeine Einkaufsliste' }), help('Was nicht zu einer Mahlzeit gehört: Öl, Salz, Gewürze, Kaffee, Spülmittel … – feste Mengen.'),
        ...cooking.recipes.filter(r => !r.day).map(r => el('div', { class: 'per' }, el('div', { class: 'per-h' }, el('b', { text: r.title })),
          el('div', { class: 'help', text: r.items.map(it => (qtyTxt(it.amount, it.unit) ? qtyTxt(it.amount, it.unit) + ' ' : '') + it.name).join(' · ') || 'Noch leer.' }),
          el('div', { class: 'actions' }, btn('Bearbeiten', 'btn-ghost btn-sm', () => { recEdit = { day: '', meal: '', r }; rerender(); }),
            btn('Löschen', 'btn-ghost btn-sm danger-link', async e => { if (!confirm('„' + r.title + '“ löschen?')) return; await busy(e.currentTarget, async () => { await api('orga/kochen/rezept-loeschen', { id: r.id }); reload(); }); })))),
        el('div', { class: 'actions' }, btn('+ Liste', 'btn-soft btn-sm', () => { recEdit = { day: '', meal: '', r: null }; rerender(); }))),
      el('div', { class: 'card vw-sec' }, el('h3', { text: 'Einkaufsliste gesamt (' + L.total.length + ')' }),
        L.total.length ? el('div', { class: 'persons' }, L.total.map(it => el('div', { class: 'occ-row' }, el('span', { text: it.name }), el('b', { text: qtyTxt(it.amount, it.unit) })))) : help('Noch keine Rezepte oder Listen.'),
        L.pantry.length ? el('details', { class: 'rl-howto' }, el('summary', { text: 'Aus dem Vorrat – vorher prüfen (' + L.pantry.length + ')' }),
          el('div', { class: 'persons' }, L.pantry.map(it => el('div', { class: 'occ-row' }, el('span', { text: it.name }), el('b', { text: qtyTxt(it.amount, it.unit) }))))) : null));
  }
  /** Rezept bzw. allgemeine Liste bearbeiten: Zutaten mit Menge und Einheit; Rezepte für 1–4 Personen. */
  function recipeForm(v) {
    const general = !v.day, r = v.r || (v.from ? { title: v.from.title, base: v.from.base, target: 'alle', items: v.from.items, steps: v.from.steps, note: v.from.note } : null), isNew = !v.r;
    const title = input({ max: 80, value: r ? r.title : (general ? 'Allgemein' : ''), ph: general ? 'z. B. Grundvorrat' : 'z. B. Chili sin Carne', label: 'Name' });
    const base = el('select', { 'aria-label': 'Rezept für' }, [1, 2, 3, 4].map(n => el('option', { value: n, selected: (r ? r.base : 4) === n ? true : null, text: n + (n === 1 ? ' Person' : ' Personen') })));
    const target = el('select', { 'aria-label': 'Für wen' }, Object.entries(TARGET).map(([k2, t]) => el('option', { value: k2, selected: (r ? r.target : 'alle') === k2 ? true : null, text: t })));
    const itemLabel = general ? 'Artikel' : 'Zutat';
    const rows = el('div', { class: 'recipe-rows' });
    const add = btn(general ? '+ Artikel' : '+ Zutat', 'btn-ghost btn-sm', () => addRow().focus());
    const itemField = (kind, label, control) => el('label', { class: 'recipe-' + kind }, el('span', { class: 'recipe-field-label', text: label }), control);
    function addRow(it = { amount: null, unit: 'g', name: '' }) {
      const a = el('input', { type: 'text', inputmode: 'decimal', value: it.amount === null ? '' : String(it.amount).replace('.', ',') });
      const u = el('select', null, cooking.units.map(x => el('option', { value: x, selected: x === it.unit, text: x })));
      const n = el('input', { type: 'text', value: it.name, maxlength: 80, placeholder: general ? 'z. B. Olivenöl' : 'z. B. Nudeln' });
      const row = el('div', { class: 'recipe-item' },
        itemField('name', itemLabel, n),
        el('div', { class: 'recipe-measures' }, itemField('amount', 'Menge', a), itemField('unit', 'Einheit', u)),
        el('button', { class: 'x-btn recipe-remove', type: 'button', 'aria-label': itemLabel + ' entfernen', text: '✕', onclick: () => {
          const next = row.nextElementSibling || row.previousElementSibling;
          row.remove();
          (next?.querySelector('.recipe-name input') || add).focus();
        } }));
      // Allergene und „Vorrat“ bleiben erhalten, solange der Name gleich bleibt; sonst ergänzt sie der Server aus der Allergen-Tabelle
      row._get = () => { const o = { amount: a.value.trim(), unit: u.value, name: n.value.trim() };
        if (it.name && n.value.trim() === it.name) Object.assign(o, { allergens: it.allergens, maybe: it.maybe, pantry: it.pantry }); return o; };
      rows.append(row);
      return n;
    }
    (r && r.items.length ? r.items : [undefined]).forEach(it => addRow(it));
    const steps = el('textarea', { rows: 5, placeholder: 'Ein Schritt pro Zeile (optional)', 'aria-label': 'Zubereitung' }); steps.value = (r && r.steps || []).join('\n');
    const note = input({ max: 300, value: r ? r.note || '' : '', ph: 'z. B. Dazu passt Reis.', label: 'Hinweis' });
    const save = btn('Speichern', 'btn-primary', () => busy(save, async () => {
      await api('orga/kochen/rezept', { id: isNew ? undefined : r.id, day: v.day, meal: v.meal, title: title.value.trim(), base: Number(base.value), target: target.value, items: [...rows.children].map(x => x._get()).filter(x => x.name),
        steps: steps.value, note: note.value.trim(), source: v.from ? v.from.id : undefined });
      recEdit = null; cooking = null; rerender(); toast('Gespeichert.');
    }));
    return el('div', { class: 'card vw-sec' },
      el('h3', { text: general ? 'Allgemeine Einkaufsliste' : (v.from ? 'Aus der Sammlung übernehmen' : isNew ? 'Neues Rezept' : 'Rezept bearbeiten') + ' – ' + dayLong(v.day) + ' · ' + MEALN[v.meal] }),
      v.from ? help('Übernommen aus der Rezeptsammlung: „' + v.from.title + '“. Wähle, für wen gekocht wird; Änderungen hier gelten nur für diese Mahlzeit.') : null,
      field('Name', title),
      general ? help('Feste Mengen – sie werden nicht hochgerechnet.') : el('div', { class: 'cols' }, field('Rezept für', base, 'Die Mengen unten gelten für so viele Personen.'), field('Für wen kochen?', target, 'Danach richtet sich die Hochrechnung (z. B. ein vegetarisches Gericht nur für die Vegetarier).')),
      el('div', { class: 'f recipe-items' }, el('span', { class: 'lbl', text: general ? 'Was einkaufen' : 'Zutaten' }),
        el('div', { class: 'recipe-columns', 'aria-hidden': 'true' }, el('span', { text: itemLabel }), el('span', { text: 'Menge' }), el('span', { text: 'Einheit' })),
        rows, el('div', null, add)),
      general ? null : field('Zubereitung', steps, 'Steht im Kochplan zum Drucken.'),
      general ? null : field('Hinweis', note, 'Steht „Ergibt ca. 8 Stück“ darin, rechnet die App die Zahl auf die Mitessenden um.', 'optional'),
      el('div', { class: 'actions' }, btn('Abbrechen', 'btn-ghost', () => { recEdit = null; rerender(); }), save));
  }

  /* ---------- Essensfrage bei der Anmeldung (Pflicht, z. B. Mittag am Abreisetag) ---------- */
  let sq = null, sqReq = null, sqErr = '', sqEdit = undefined; // undefined = Liste, null = neue Frage, Objekt = bearbeiten
  function loadSq() {
    if (sqReq) return;
    sqErr = '';
    sqReq = api('orga/essensfragen').then(r => { sq = r.polls; }).catch(e => { sqErr = e.message; }).finally(() => { sqReq = null; rerender(); });
  }
  function signupQuestionCard() {
    if (!sq) { if (sqErr) return failed(sqErr, loadSq); loadSq(); return el('p', { class: 'help', text: 'Lädt …' }); }
    if (sqEdit !== undefined) return sqForm(sqEdit);
    const last = board.con.lastDay;
    const lastLunch = btn('Mittag am letzten Tag abfragen', 'btn-primary', () => { sqEdit = { title: 'Mittagessen am ' + dayLong(last), note: 'Manche reisen früher ab – isst du am letzten Tag noch mit zu Mittag?', active: true, editUntilMs: null, slots: [{ day: last, meal: 'mittag' }], fresh: true }; rerender(); });
    const has = sq.some(q => q.active && q.slots.some(x => x.day === last && x.meal === 'mittag'));
    return el('div', { class: 'card vw-sec' },
      el('h3', { text: 'Essensfrage bei der Anmeldung' }),
      help('Fragt bei der Anmeldung als Pflicht „ja oder nein“ ab, ob jemand zu einer Mahlzeit mitisst. Sinnvoll vor allem für das Mittagessen am letzten Con-Tag: Manche reisen früher ab, und die Küche will wissen, für wie viele sie kocht.'),
      help('Gefragt wird jede Person, die an diesem Tag da ist (Übernachtung bis zum Abreisetag oder Tagesgast an dem Tag). Die Antworten zählen in der Küche mit und stehen in der Anmeldeliste und im CSV. Wer sich schon vorher angemeldet hat, wurde noch nicht gefragt – unter Teilnehmende › Anmeldungen kannst du die Antwort nachtragen.'),
      sq.length ? el('div', { class: 'types' }, sq.map(q => el('div', { class: 'type' },
        el('div', { class: 'type-h' }, el('span', { class: 'grow' }, el('b', { text: q.title }),
          el('small', { text: (q.active ? 'wird bei der Anmeldung gefragt' : 'ausgeschaltet') + ' · ' + (q.editUntilMs ? 'änderbar bis ' + whenTxt(q.editUntilMs) : 'nach der Anmeldung ändert nur die Orga') }))),
        el('div', { class: 'type-f' },
          el('div', { class: 'persons' }, q.slots.map(x => el('div', { class: 'occ-row' }, el('span', { text: dayTxt(x.day) + ' · ' + MEAL[x.meal] }),
            el('b', { text: x.yes.length + ' ja · ' + x.no + ' nein', title: x.yes.join(', ') })))),
          q.slots.some(x => x.yes.length) ? el('details', { class: 'more' }, el('summary', { text: 'Wer isst mit?' }), q.slots.map(x => el('p', { class: 'help', text: dayTxt(x.day) + ' · ' + MEAL[x.meal] + ': ' + (x.yes.join(', ') || '–') }))) : null,
          el('div', { class: 'actions' },
            btn('Bearbeiten', 'btn-soft btn-sm', () => { sqEdit = q; rerender(); }),
            btn('Löschen', 'btn-ghost btn-sm danger-link', async e => {
              if (!confirm('„' + q.title + '“ löschen?\n\nDie Frage verschwindet aus der Anmeldung; die Antworten zählen nicht mehr in der Küche.')) return;
              await busy(e.currentTarget, async () => { await api('orga/mealpolls/' + q.id + '/delete', {}); sq = null; kitchenData = null; rerender(); toast('Gelöscht.'); });
            })))))) : null,
      el('div', { class: 'actions' }, has ? null : lastLunch, btn('Andere Mahlzeit abfragen', has ? 'btn-soft' : 'btn-ghost', () => { sqEdit = null; rerender(); })));
  }
  function sqForm(q) {
    const title = input({ max: 80, value: q ? q.title : '', ph: 'z. B. Mittagessen am Sonntag', label: 'Titel' });
    const note = input({ max: 300, value: q ? q.note : '', ph: 'z. B. Manche reisen früher ab …', label: 'Hinweis' });
    const active = el('input', { type: 'checkbox', role: 'switch', checked: q ? q.active : true });
    const until = input({ type: 'datetime-local', value: q && q.editUntilMs ? localOf(q.editUntilMs) : '', label: 'Änderbar bis' });
    const checks = [];
    const days = board.con.days.map(d => d.date).map(d => el('fieldset', { class: 'room-box' }, el('legend', { text: dayLong(d) }),
      el('div', { class: 'checks' }, Object.keys(MEAL).map(m => { const i = el('input', { type: 'checkbox', checked: !!(q && q.slots.some(x => x.day === d && x.meal === m)) }); i.dataset.day = d; i.dataset.meal = m; checks.push(i); return el('label', null, i, MEAL[m]); }))));
    const save = btn('Speichern', 'btn-primary', () => busy(save, async () => {
      const slots = checks.filter(i => i.checked).map(i => ({ day: i.dataset.day, meal: i.dataset.meal }));
      await api('orga/mealpolls', { signup: true, id: q && q.id ? q.id : undefined, title: title.value.trim(), note: note.value.trim(), active: active.checked, editUntil: until.value ? until.value.replace('T', ' ') : '', slots });
      sqEdit = undefined; sq = null; kitchenData = null; rerender(); toast(active.checked ? 'Gespeichert – die Frage steht jetzt in der Anmeldung.' : 'Gespeichert (ausgeschaltet).', 5000);
    }));
    return el('div', { class: 'card vw-sec' },
      el('h3', { text: q && q.id ? 'Essensfrage bearbeiten' : 'Neue Essensfrage bei der Anmeldung' }),
      field('Titel', title, 'Steht so in der Anmeldung.'), field('Hinweis', note, null, 'optional'),
      el('label', { class: 'switch' }, el('span', null, el('b', { text: 'Bei der Anmeldung fragen' }), el('small', { text: 'Pflichtfrage für alle, die an dem Tag da sind. Aus: wird nicht mehr gefragt, bisherige Antworten bleiben.' })), active),
      field('Änderbar bis', until, 'Bis dahin können Teilnehmende ihre Antwort unter „Meine Anmeldung“ ändern (höchstens bis „Ändern und Stornieren bis“ der Anmeldung). Leer = nach der Anmeldung ändert nur die Orga.', 'optional'),
      el('div', { class: 'f' }, el('span', { class: 'lbl', text: 'Welche Mahlzeiten?' }), el('div', { class: 'room-grid' }, days)),
      el('div', { class: 'actions' }, btn('Abbrechen', 'btn-ghost', () => { sqEdit = undefined; rerender(); }), save));
  }

  /* ---------- Küche: wie viele essen wann mit ---------- */
  let kitchenData = null, kitchenReq = null, kitchenErr = '';
  function loadKitchen() {
    if (kitchenReq) return;
    kitchenErr = '';
    kitchenReq = api('orga/kueche').then(r => { kitchenData = r; }).catch(e => { kitchenErr = e.message; }).finally(() => { kitchenReq = null; rerender(); });
  }
  const KNAMES = { fruehstueck: 'Frühstück', mittag: 'Mittagessen', abend: 'Abendessen' };
  /** Admin: Allergie-Angabe löschen (z. B. Spaßeinträge); danach Küche neu laden. */
  async function delAllergy(b, x) {
    if (!confirm('Allergie-Angabe von „' + x.name + '“ löschen?\n\n„' + x.text + '“\n\nNur für offensichtlich falsche oder Spaß-Einträge – die Küche sieht sie danach nicht mehr.')) return;
    await busy(b, async () => { await api('orga/kueche/allergie-loeschen', x.ref); kitchenData = null; loadKitchen(); toast('Allergie-Angabe gelöscht.'); });
  }
  /** Allergien gut sichtbar (Küche). */
  function allergyBox() {
    if (!kitchenData) { if (!kitchenErr) loadKitchen(); return null; }
    const a = kitchenData.allergies || [];
    if (!a.length) return el('p', { class: 'help', text: '🌾 Keine Allergien angegeben (Anmeldung und Essensabfragen).' });
    return el('div', { class: 'allergy-list', role: 'note' },
      el('h3', { text: '🌾 Allergien – ' + a.length + (a.length === 1 ? ' Person' : ' Personen') }),
      el('ul', null, a.map(x => el('li', null, el('b', { text: x.name + ': ' }), x.text, x.info ? el('small', { text: ' – ' + x.info }) : null,
        k.isAdmin() && x.ref ? [' ', btn('Löschen', 'btn-ghost btn-sm danger-link', e => delAllergy(e.currentTarget, x))] : null))),
      null);
  }
  /** Essensplan: nur eine Zeile, wie viele Allergien und vegetarisch/vegan – die Listen mit Namen stehen in der Küche. */
  function dietHint() {
    if (!kitchenData) { if (!kitchenErr) loadKitchen(); return null; }
    const a = (kitchenData.allergies || []).length, ds = kitchenData.diets || [];
    const veg = ds.filter(x => x.diet === 'veg').length, vegan = ds.filter(x => x.diet === 'vegan').length;
    const parts = [a ? '🌾 ' + a + (a === 1 ? ' Allergie' : ' Allergien') : '🌾 keine Allergien', vegan ? '🌱 ' + vegan + ' vegan' : '', veg ? '🥕 ' + veg + ' vegetarisch' : ''].filter(Boolean);
    return el('p', { class: 'help' }, parts.join(' · ') + ' – Namen und Ausdruck: ', el('a', { href: '#kueche', text: 'Küche' }));
  }
  /** Vegetarisch / vegan mit Namen – gleich sichtbar wie die Allergien. */
  function dietBox() {
    const ds = (kitchenData && kitchenData.diets) || [];
    if (!kitchenData || !ds.length) return null;
    const part = (k, t) => { const l = ds.filter(x => x.diet === k); return l.length ? [el('h3', { text: t + ' – ' + l.length + (l.length === 1 ? ' Person' : ' Personen') }), el('ul', null, l.map(x => el('li', null, el('b', { text: x.name }), x.info ? el('small', { text: ' – ' + x.info }) : null)))] : []; };
    return el('div', { class: 'allergy-list diet-list', role: 'note' }, ...part('vegan', '🌱 Vegan'), ...part('veg', '🥕 Vegetarisch'));
  }
  const cellTxt = c => !c.offered && !c.total ? '–' : c.total + (c.veg || c.vegan ? ' (' + [c.veg ? c.veg + ' veg.' : '', c.vegan ? c.vegan + ' vegan' : ''].filter(Boolean).join(', ') + ')' : '');
  function printKitchen() {
    const w = window.open('', '_blank'); if (!w) { toast('Bitte Pop-ups für diese Seite erlauben.', 6000); return; }
    const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const stamp = new Date().toLocaleString((window.CV?.locale || 'de-DE'), { timeZone: tz(), day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    w.document.write('<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Küche</title><style>@page{size:A4 landscape;margin:12mm 12mm 14mm;@bottom-left{content:' + JSON.stringify(board.con.name + (window.CV && CV.lang === 'en' ? ' · Kitchen · as of ' : ' · Küche · Stand ') + stamp).replace(/</g, '\\3c ') + ';font:8pt system-ui,sans-serif;color:#555}@bottom-right{content:' + (window.CV && CV.lang === 'en' ? '"Page " counter(page) " of " counter(pages)' : '"Seite " counter(page) " von " counter(pages)') + ';font:8pt system-ui,sans-serif;color:#555}}tr{break-inside:avoid}body{font:11pt/1.35 system-ui,sans-serif;color:#111;margin:16px}h1{font-size:17pt;margin:0 0 2px}p{margin:0 0 12px;color:#555;font-size:9.5pt}' +
      'table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:7px;text-align:left}th{background:#eee}td.na{color:#999;text-align:center}.noprint{margin:0 0 12px}@media print{.noprint{display:none}body{margin:0}}</style></head><body>' +
      '<div class="noprint"><button onclick="print()">Drucken / als PDF sichern</button> <span style="font-size:12px;color:#555">A4 quer. Zeigt der Druckdialog hochkant (z. B. Safari am iPad), dort „Querformat“ wählen.</span></div><h1>Küche: Essen je Mahlzeit</h1><p>' + esc(board.con.name) + ' · Stand ' + esc(stamp) + ' · normal + vegetarisch + vegan = gesamt</p>' +
      '<table><thead><tr><th>Tag</th>' + Object.values(KNAMES).map(n => '<th>' + n + '</th>').join('') + '</tr></thead><tbody>' +
      kitchenData.days.map(d => '<tr><th>' + esc(dayLong(d.date)) + '</th>' + d.meals.map(c => cellTxt(c) === '–' ? '<td class="na">–</td>' : '<td><b>' + c.total + '</b>' + (c.total ? '<br><small>' + c.normal + ' normal · ' + c.veg + ' veg. · ' + c.vegan + ' vegan</small>' : '') + '</td>').join('') + '</tr>').join('') +
      '</tbody></table>' + ((kitchenData.allergies || []).length ? '<h2 style="font-size:14pt;margin:16px 0 6px;color:#7a3e00">🌾 Allergien</h2><table><thead><tr><th>Name</th><th>Allergie</th><th>Wann / Essen</th></tr></thead><tbody>' +
        kitchenData.allergies.map(x => '<tr><td><b>' + esc(x.name) + '</b></td><td style="background:#fff3e0"><b>' + esc(x.text) + '</b></td><td>' + esc(x.info) + '</td></tr>').join('') + '</tbody></table>' : '<p>Keine Allergien angegeben.</p>') +
      ((kitchenData.diets || []).length ? '<h2 style="font-size:14pt;margin:16px 0 6px;color:#2e6b1f">🌱 Vegan und 🥕 vegetarisch</h2><table><thead><tr><th>Name</th><th>Essen</th><th>Wann</th></tr></thead><tbody>' +
        kitchenData.diets.map(x => '<tr><td><b>' + esc(x.name) + '</b></td><td style="background:#eaf5e4"><b>' + (x.diet === 'vegan' ? 'vegan' : 'vegetarisch') + '</b></td><td>' + esc(x.info) + '</td></tr>').join('') + '</tbody></table>' : '') + '</body></html>');
    w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch { /* Knopf */ } }, 300);
  }
  function secKitchen() {
    const wait = need(); if (wait) return wait;
    if (!kitchenData) { if (kitchenErr) return failed(kitchenErr, loadKitchen); loadKitchen(); return el('p', { class: 'help', text: 'Lädt …' }); }
    const kd = kitchenData;
    const table = el('table', { class: 'kitchen' },
      el('thead', null, el('tr', null, el('th', { text: 'Tag' }), ...['Frühstück', 'Mittag', 'Abend'].map(n => el('th', { text: n })))),
      el('tbody', null, kd.days.map(d => el('tr', null, el('th', { text: dayTxt(d.date) }),
        ...d.meals.map(c => el('td', { class: !c.offered && !c.total ? 'na' : '' }, el('b', { text: !c.offered && !c.total ? '–' : String(c.total) }),
          c.veg || c.vegan ? el('small', { text: [c.veg ? c.veg + ' veg.' : '', c.vegan ? c.vegan + ' vegan' : ''].filter(Boolean).join(' · ') }) : null,
          c.poll ? el('small', { text: 'davon ' + c.poll + ' aus Abfrage' }) : null,
          !c.offered && c.total ? el('small', { text: 'nicht im Essensplan' }) : null))))));
    return el('div', { class: 'vw-sec' },
      allergyBox(),
      dietBox(),
      el('div', { class: 'card vw-sec' },
        el('div', { class: 'kitchen-wrap' }, table),
        el('div', { class: 'actions' }, btn('Drucken', 'btn-primary', printKitchen), btn('Neu laden', 'btn-ghost', () => { kitchenData = null; rerender(); }),
          el('a', { class: 'btn btn-ghost', href: '#essensplan' }, 'Essensplan ändern'))),
      el('div', { class: 'card vw-sec' },
        el('h3', { text: 'So wird gezählt' }),
        el('ul', { class: 'tfa-steps' },
          el('li', null, 'Bestätigte Anmeldungen mit Essen: Tagesgäste alle angebotenen Mahlzeiten ihrer Tage; Übernachtung vom Abendessen am Anreisetag bis zum Frühstück am Abreisetag.'),
          el('li', null, 'Dazu aktive Essensabfragen der Pinnwand (z. B. Mittag am letzten Tag) – wer schon über die Anmeldung zählt, wird nicht doppelt gezählt.'),
          el('li', null, kd.planSet ? 'Gezählt werden nur Mahlzeiten aus dem Essensplan.' : 'Noch kein Essensplan: Es zählen alle drei Mahlzeiten an allen Tagen. Unter „Essensplan“ anhaken, was es wirklich gibt.')),
        kd.regMeals ? null : help('Die Anmeldung fragt kein Essen ab – hier zählen nur die Essensabfragen.')));
  }

  /* ---------- Rundmail an Angemeldete ---------- */
  let rm = null, rmReq = null, rmErr = '';
  const rmDraft = { audience: 'confirmed', subject: '', body: '', to: '', tpl: '' };
  function loadRm() {
    if (rmReq) return;
    rmErr = '';
    rmReq = api('orga/rundmail').then(r => { rm = r; }).catch(e => { rmErr = e.message; }).finally(() => { rmReq = null; rerender(); });
  }
  function secMailing() {
    if (!rm) { if (rmErr) return failed(rmErr, loadRm); loadRm(); return el('p', { class: 'help', text: 'Lädt …' }); }
    const n = rm.counts[rmDraft.audience] || 0;
    const sel = el('select', { 'aria-label': 'Empfänger', onchange: e => { rmDraft.audience = e.target.value; rerender(); } },
      Object.entries(rm.audiences).map(([k, t]) => el('option', { value: k, selected: k === rmDraft.audience ? true : null, text: t + ' (' + rm.counts[k] + ')' })));
    const editor = textEditor({ kind: 'rundmail', api, toast, draft: rmDraft, rerender, subjectPh: 'z. B. Infos zur Anreise', bodyPh: 'Hallo {Vorname},\n\n…',
      note: 'Unten hängt die App einen Hinweis an, warum die Mail kommt.' });
    const to = input({ type: 'email', max: 200, value: rmDraft.to, ph: 'deine@adresse.de', label: 'Probe an' });
    to.addEventListener('input', () => { rmDraft.to = to.value; });
    const probe = btn('Probe senden', 'btn-ghost', () => busy(probe, async () => {
      await api('orga/rundmail/probe', { ...rmDraft, to: rmDraft.to.trim() }); toast('Probe an ' + rmDraft.to.trim() + ' verschickt.', 5000);
    }));
    const look = btn('Mailvorschau ansehen', 'btn-soft', () => busy(look, async () => {
      if (!rmDraft.subject.trim() || !rmDraft.body.trim()) throw new Error('Bitte erst Betreff und Text schreiben.');
      const r = await api('orga/rundmail/vorschau', rmDraft);
      k.popup('Mailvorschau',
        el('p', { class: 'help', style: 'margin:0' }, el('b', { text: 'An: ' }), rm.audiences[rmDraft.audience] + ' (' + n + ')'),
        el('p', { class: 'help', style: 'margin:0' }, el('b', { text: 'Betreff: ' }), r.subject),
        el('pre', { class: 'mail-preview', text: r.text }),
        help('Persönliche Angaben ({Vorname}, {Nummer}, {Betrag} …) sind hier mit einer Beispielperson gefüllt: Anna Beispiel, 42 €. In der echten Mail stehen die Angaben der jeweiligen Anmeldung.'));
    }));
    const send = btn('An ' + n + ' verschicken', 'btn-primary', () => busy(send, async () => {
      if (!rmDraft.subject.trim() || !rmDraft.body.trim()) throw new Error('Bitte Betreff und Text ausfüllen.');
      const p = problems('rundmail', [rmDraft.subject, rmDraft.body]); if (p.length) throw new Error('Nicht verschickt: ' + p.join('; ') + '.');
      if (!confirm('Rundmail „' + rmDraft.subject.trim() + '“ an ' + n + (n === 1 ? ' Empfänger' : ' Empfänger') + ' verschicken?\n\n' + rm.audiences[rmDraft.audience] + '. Das lässt sich nicht zurückholen.')) return;
      const r = await api('orga/rundmail', rmDraft);
      rmDraft.subject = ''; rmDraft.body = ''; rmDraft.tpl = ''; rm = null; rerender();
      toast(r.sent + ' von ' + r.recipients + ' verschickt' + (r.recipients > r.sent ? ' – der Rest folgt automatisch' + (r.left ? ' (Tageskontingent)' : '') + '.' : '.'), 7000);
    }));
    send.disabled = !rm.mailReady || !n;
    const hist = rm.mailings.map(m => {
      const more = m.waiting ? btn('Jetzt weiter senden', 'btn-soft btn-sm', async e => {
        await busy(e.currentTarget, async () => { const r = await api('orga/rundmail/senden', {}); rm = null; rerender(); toast(r.sent ? r.sent + ' weitere verschickt.' : 'Heute geht nichts mehr – der Rest folgt automatisch.', 5000); });
      }) : null;
      return el('div', { class: 'type' }, el('div', { class: 'type-h' },
        el('span', { class: 'grow' }, el('b', { text: m.subject }),
          el('small', { text: new Date(m.createdMs).toLocaleString((window.CV?.locale || 'de-DE'), { timeZone: tz(), day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' · ' + ((rm.audiences || {})[m.audience] || (rm.decisions || {})[m.audience] || m.audience) }),
          el('small', { text: m.sent + ' von ' + m.total + ' verschickt' + (m.waiting ? ' · ' + m.waiting + ' warten' : '') + (m.skipped ? ' · ' + m.skipped + ' übersprungen' : '') + (m.failed ? ' · ' + m.failed + ' fehlgeschlagen' : '') })),
        more));
    });
    return el('div', { class: 'vw-sec' },
      rm.mailReady ? null : el('div', { class: 'warn', role: 'note' }, 'Der E-Mail-Versand ist noch nicht eingerichtet – bis dahin geht keine Rundmail. ', el('a', { href: '/#/e-mail-versand', text: 'E-Mail-Versand einrichten' }), ' (als Admin).'),
      el('div', { class: 'card vw-sec' },
        el('h3', { text: 'Neue Rundmail' }),
        field('Empfänger', sel, 'Je Anmeldung eine Mail an die Anmelde-Adresse (Begleitpersonen bekommen keine eigene). Stornierte nie.'),
        editor,
        el('div', { class: 'actions', style: 'justify-content:flex-start' }, look),
        el('div', { class: 'cols' }, field('Probe an', to, 'Oder erst sich selbst schicken und im Postfach ansehen.', 'optional'), el('div', { class: 'f', style: 'align-self:end' }, probe)),
        help('Heute gehen noch etwa ' + rm.left + ' Mails raus; ein Rest geht automatisch an den nächsten Tagen (alle 20 Minuten ein Stück).'),
        el('div', { class: 'actions' }, send)),
      rm.mailings.length ? el('div', { class: 'card vw-sec' }, el('h3', { text: 'Bisherige Rundmails' }), el('div', { class: 'types' }, hist)) : null);
  }

  /* ---------- Admin: Daten nach der Con löschen ---------- */
  let pg = null, pgReq = null, pgErr = '';
  function loadPg() {
    if (pgReq) return;
    pgErr = '';
    pgReq = api('orga/datenschutz').then(r => { pg = r; }).catch(e => { pgErr = e.message; }).finally(() => { pgReq = null; rerender(); });
  }
  const fmtMs = ms => new Date(ms).toLocaleString((window.CV?.locale || 'de-DE'), { timeZone: tz(), day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  /** Ein Lösch-Schritt: was weg ist, was bleibt, Zahlen, Bestätigung mit LÖSCHEN. Ohne Daten: nur „Nichts (mehr) zu löschen“. */
  function purgeCard(o) {
    const head = el('div', { class: 'purge-head' }, el('span', { class: 'purge-no', 'aria-hidden': 'true', text: String(o.no) }),
      el('div', null, el('h3', { text: o.title, style: 'margin:0' }), el('div', { class: 'help', style: 'margin:0', text: o.when })));
    const au = (pg.auto || {})[AUTO_STEP[o.id]];
    const doneLine = [o.done ? el('div', { class: 'banner-ok', text: '✓ Zuletzt gelöscht am ' + fmtMs(o.done) + '.' }) : null,
      au && !(o.done && o.done >= pg.endMs) ? el('div', { class: 'warn', role: 'note', text: '⏱ Automatisch: ' + daysTxt(au.days) + ' nach der Con, am ' + fmtMs(au.atMs) + ' Uhr. Ändern oder ausschalten oben im Fahrplan.' }) : null];
    const body = [el('p', { class: 'help', style: 'margin:0' }, el('b', { text: 'Wird gelöscht: ' }), ...o.what), o.extra || null,
      el('p', { class: 'help', style: 'margin:0' }, el('b', { text: 'Bleibt: ' }), o.keep)];
    if (o.empty) return el('div', { class: 'card vw-sec purge-card done', id: 'purge-' + o.id }, head, ...doneLine, ...body,
      el('p', { class: 'help', style: 'margin:0' }, el('b', { text: o.done ? 'Nichts mehr zu löschen.' : 'Gerade nichts zu löschen.' })));
    const word = input({ max: 10, ph: 'LÖSCHEN', label: 'Zur Bestätigung LÖSCHEN eintippen' }); word.style.maxWidth = '14em';
    const go = btn(o.title, 'btn-danger', () => busy(go, async () => {
      if (!/^(LÖSCHEN|DELETE)$/.test(word.value.trim().toUpperCase())) { word.focus(); throw new Error('Zur Bestätigung bitte LÖSCHEN eintippen.'); }
      if (!confirm(o.title + '?\n\n' + (pg.ended ? '' : 'Achtung: Die Con ist noch nicht vorbei. Gelöscht wird alles, was jetzt da ist – auch echte Daten.\n\n') + 'Das lässt sich nicht rückgängig machen.')) return;
      pg = await api(o.path, { confirm: word.value.trim() }); rerender(); toast('Gelöscht.', 5000);
    }));
    return el('div', { class: 'card vw-sec purge-card', id: 'purge-' + o.id }, head, ...doneLine, ...body,
      el('div', { class: 'stat' }, ...o.count.filter(Boolean).map(t => el('span', { text: t }))),
      field('Zur Bestätigung LÖSCHEN eintippen', word), el('div', { class: 'actions' }, go));
  }
  /** Automatisch löschen: je Schritt „X Tage nach der Con“. Einschalten wird doppelt bestätigt (Dialog, dann LÖSCHEN eintippen). */
  const AUTO_STEP = { sensibel: 'sensitive', nachrichten: 'messages', anmeldungen: 'regs', pinnwand: 'board' };
  const daysTxt = d => d === 1 ? '1 Tag' : d + ' Tage';
  function autoPicker(x) {
    const step = AUTO_STEP[x.id], cur = (pg.auto || {})[step];
    const sel = el('select', { 'aria-label': 'Automatisch löschen: ' + x.title.replace(/ löschen$/, ''), onchange: async e => {
      const days = Number(e.target.value);
      try {
        let word = '';
        if (days) {
          const at = fmtMs(pg.endMs + days * 864e5);
          if (!confirm(x.title + ' – automatisch ' + daysTxt(days) + ' nach der Con einschalten?\n\nDann löscht die Con-Verwaltung am ' + at + ' Uhr von selbst, ohne weitere Nachfrage: ' + x.what.join(' ') +
            (pg.endMs + days * 864e5 <= Date.now() ? '\n\nAchtung: Dieser Termin ist schon vorbei – gelöscht wird beim nächsten Durchlauf, also in den nächsten 20 Minuten.' : '') + '\n\nDas lässt sich nicht rückgängig machen.')) { e.target.value = String(cur ? cur.days : 0); return; }
          word = prompt('Zweite Bestätigung: Zum Einschalten bitte LÖSCHEN eintippen.') || '';
          if (!/^(LÖSCHEN|DELETE)$/.test(word.trim().toUpperCase())) { e.target.value = String(cur ? cur.days : 0); toast('Nicht eingeschaltet – dafür LÖSCHEN eintippen.', 5000); return; }
        }
        pg = await api('orga/datenschutz/automatik', { step, days, confirm: word.trim() });
        toast(days ? 'Automatik eingeschaltet: ' + daysTxt(days) + ' nach der Con.' : 'Automatik ausgeschaltet.', 5000); rerender();
      } catch (err) { toast(err.message, 6000); e.target.value = String(cur ? cur.days : 0); }
    } }, el('option', { value: '0', text: 'Nicht automatisch' }),
      ...(pg.autoDays || []).map(d => el('option', { value: String(d), selected: cur && cur.days === d ? true : null, text: 'Automatisch nach ' + (d === 1 ? '1 Tag' : d + ' Tagen') })));
    return el('div', { class: 'purge-auto' }, sel,
      cur ? el('small', { text: (cur.atMs <= Date.now() ? 'Fällig – wird in den nächsten 20 Minuten gelöscht' : 'Löscht am ' + fmtMs(cur.atMs) + ' Uhr') + ' (ohne weitere Nachfrage).' }) : null);
  }
  function secPurge() {
    if (!pg) { if (pgErr) return failed(pgErr, loadPg); loadPg(); return el('p', { class: 'help', text: 'Lädt …' }); }
    const S = pg.sensitive, M = pg.messages, R = pg.regs, B = pg.board;
    const steps = [
      { id: 'sensibel', no: 1, title: 'Sensible Daten löschen', when: 'Direkt nach der Con – die Küche und die Zimmerverteilung brauchen sie dann nicht mehr.',
        path: 'orga/datenschutz/sensibel', done: S.purgedMs, empty: !(S.persons + S.notes + S.polls),
        what: ['die Angaben im Kasten darunter – bei allen Anmeldungen und in den Essensabfragen der Pinnwand.'],
        extra: el('div', { class: 'purge-box' },
          el('b', { text: 'Was zählt als sensibel?' }),
          el('ul', null,
            el('li', null, el('b', { text: 'Gesundheitsdaten (Art. 9 DSGVO, besonders geschützt): ' }),
              'Allergien und Unverträglichkeiten, die Ernährungsform (vegetarisch/vegan – sie kann auf Gesundheit oder eine religiöse oder weltanschauliche Überzeugung schließen lassen, die ebenfalls unter Art. 9 fällt), ob jemand raucht, und Hinweise aus den Essensabfragen der Pinnwand.'),
            el('li', null, el('b', { text: 'Bemerkungen der Teilnehmenden an die Orga: ' }), 'freier Text – darin stehen oft Gesundheitsangaben (z. B. Rollstuhl, Medikamente, Schwangerschaft).'),
            el('li', null, el('b', { text: 'Weitere persönliche Angaben: ' }), 'Geschlecht, „unter 18“ mit Aufsichtsperson, Wunsch-Zimmerpartner, der gewählte Tarif (z. B. „ermäßigt“ – kann auf Schwerbehinderung oder Einkommen schließen lassen; der Betrag bleibt).'))),
        keep: 'Anmeldungen mit Namen, Tagen, Zimmer, Essen ja/nein, Beträge und Zahlungsstand, die Pinnwand. Auch die Notizen der Orga bleiben – schreibt dort am besten keine Gesundheitsangaben hinein.',
        count: [plural(S.persons, 'Person', 'Personen') + ' mit Angaben', S.notes ? plural(S.notes, 'Bemerkung', 'Bemerkungen') : '', S.polls ? plural(S.polls, 'Antwort', 'Antworten') + ' aus Essensabfragen' : ''] },
      { id: 'nachrichten', no: 2, title: 'Private Nachrichten löschen', when: 'Direkt nach der Con – nach der Con schreibt niemand mehr am Tisch.',
        path: 'orga/datenschutz/nachrichten', done: M.purgedMs, empty: !(M.chat + M.direct + M.market + M.push),
        what: ['Tisch-Chats, Direktnachrichten, Nachrichten im Flohmarkt und die Push-Abos (Benachrichtigungen) der Geräte.'],
        keep: 'Tische, Mitspielende, Flohmarkt-Angebote, Personen und die Statistik.',
        count: [plural(M.chat, 'Chat-Nachricht', 'Chat-Nachrichten'), plural(M.direct, 'Direktnachricht', 'Direktnachrichten'), M.market ? plural(M.market, 'Flohmarkt-Nachricht', 'Flohmarkt-Nachrichten') : '', M.push ? plural(M.push, 'Push-Abo', 'Push-Abos') : ''] },
      { id: 'anmeldungen', no: 3, title: 'Anmeldedaten löschen', when: 'Nach der Abrechnung – vorher bei Bedarf sichern: Export & Druck › CSV.',
        path: 'orga/datenschutz/anmeldungen', done: R.purgedMs, empty: !R.open,
        what: ['Begleitpersonen, Tage, Zimmer, Essen, Allergien, Zimmerwünsche, Bemerkungen, Beträge und Zahlungsstand, Check-in, die persönlichen Anmelde-Links, Rundmails und Einladungen zu dieser Con. Die Anmeldung wird geschlossen.'],
        keep: 'Wer Einladungen zu künftigen Cons zugestimmt hat, behält nur Vor- und Nachname und E-Mail – damit die Einladung zur nächsten Con klappt. Alle anderen Anmeldungen verschwinden ganz. Von bezahlten Anmeldungen bleiben außerdem Name, Betrag, Verwendungszweck und Zahlungsdatum als Zahlungsunterlagen (Startseite › Einstellungen › Zahlungsunterlagen).',
        count: [plural(R.open, 'Anmeldung', 'Anmeldungen'), R.keep + ' davon mit Einladungs-Einwilligung', R.payments ? plural(R.payments, 'Zahlung wird aufbewahrt', 'Zahlungen werden aufbewahrt') : ''] },
      { id: 'pinnwand', no: 4, title: 'Pinnwand-Daten löschen', when: 'Wenn ihr die Statistik der Con nicht mehr braucht.',
        path: 'orga/datenschutz/pinnwand', done: B.purgedMs, empty: !(B.people + B.tables),
        what: ['alle Pinnwand-Personen mit PINs und E-Mail-Adressen, Spieltische, Plätze, Tisch-Chats, Direktnachrichten, Flohmarkt, mitgebrachte Spiele und Wunschspiele, Antworten auf Essensabfragen, Push- und Kalender-Abos, „Ich suche eine Runde“. Die Statistik der Con ist danach leer; das Programm bleibt.'],
        keep: 'Einstellungen, Räume, Mitteilungen der Orga und der Essensplan; die Con bleibt bestehen.',
        count: [plural(B.people, 'Person', 'Personen'), plural(B.tables, 'Tisch', 'Tische')] },
    ];
    const plan = el('ol', { class: 'purge-plan' }, ...steps.map(x => el('li', { class: x.empty ? 'ok' : '' },
      el('div', null,
        el('a', { href: '#datenschutz', onclick: e => { e.preventDefault(); document.getElementById('purge-' + x.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, x.title),
        el('span', { class: 'help', text: x.empty ? (x.done ? ' – erledigt ✓' : ' – nichts zu löschen') : ' – ' + x.when.split(' – ')[0] })),
      x.done && x.done >= pg.endMs ? null : autoPicker(x))));
    return el('div', { class: 'vw-sec' },
      pg.ended ? help('Die Con ist vorbei. Was eure Datenschutzhinweise versprechen („spätestens … Monate nach der Con“), löschst du hier – am besten Schritt für Schritt in dieser Reihenfolge. Jeder Schritt wird einzeln bestätigt und lässt sich nicht rückgängig machen. Im Fahrplan kannst du jeden Schritt auch automatisch einige Tage nach der Con laufen lassen.')
        : el('div', { class: 'warn', role: 'note', text: 'Die Con ist noch nicht vorbei (Ende ' + fmtMs(pg.endMs) + '). Löschen geht trotzdem – z. B. um Test- oder importierte Daten vor der Con loszuwerden. Gelöscht wird dann alles, was da ist, auch echte Anmeldungen und Tische.' }),
      el('div', { class: 'card vw-sec' }, el('h3', { text: 'Fahrplan', style: 'margin:0' }), plan),
      statsCard(),
      ...steps.map(purgeCard));
  }
  // Kennzahlen: vor „Anmeldedaten“ und „Pinnwand-Daten löschen“ automatisch gesichert, hier auch per Knopf (nach dem Ende)
  let kz = null, kzLoaded = false;
  function statsCard() {
    if (!kzLoaded) { kzLoaded = true; api('orga/kennzahlen').then(r => { kz = r.stats; rerender(); }).catch(() => {}); }
    const go = btn('Kennzahlen jetzt sichern', 'btn-soft btn-sm', () => busy(go, async () => { kz = (await api('orga/kennzahlen', {})).stats; toast('Kennzahlen gesichert.'); rerender(); }));
    if (!pg.ended) go.disabled = true;
    return el('div', { class: 'card vw-sec', id: 'purge-kennzahlen' },
      el('h3', { text: 'Kennzahlen', style: 'margin:0' }),
      help('Bevor Anmelde- oder Pinnwand-Daten gelöscht werden, sichert die App Zahlen für die Nachbetrachtung: Teilnehmende je Tag, Zimmer, Anmeldungen je Woche, Tische, Stoßzeiten, Räume, gefragteste Spiele, Wartelisten – ohne Namen. Sie bleiben, auch wenn die Con gelöscht wird (Startseite › Einstellungen › Kennzahlen).'),
      kz ? statsView(el, kz) : el('p', { class: 'help', text: pg.ended ? 'Noch nicht gesichert.' : 'Gibt es erst nach dem Ende der Con.' }),
      el('div', { class: 'actions' }, go));
  }

  /* ---------- Aushang und Orga-Hinweise (Druck / PDF) ---------- */
  const druck = { kontakt: '', withKey: false, keyLabel: 'Ausdruck Orga-Hinweise', loaded: false, spots: '' };
  async function openPrint(kind, b) {
    const w = window.open('', '_blank'); // sofort öffnen (sonst blockiert Safari das Fenster nach dem Laden)
    if (!w) { toast('Bitte Pop-ups für diese Seite erlauben.', 6000); return; }
    w.document.write('<p style="font:16px system-ui;padding:20px">Wird vorbereitet …</p>');
    b.disabled = true;
    try {
      const con = board.con, url = location.origin + '/c/' + SLUG;
      const c = await themeColors(SLUG);
      const logo = con.logoUrl ? (/^https?:/.test(con.logoUrl) ? con.logoUrl : location.origin + con.logoUrl) : location.origin + themeIcon(con.theme);
      if (kind === 'tische') {
        // Auswahl: alle, alle eines Raums (r:<Raum>) oder ein Tisch (s:<id>)
        const all = board.spots || [], pick = druck.spots;
        const roomsOn = cd().tableFields.room !== false;
        const list = pick.startsWith('r:') ? all.filter(s => s.room === pick.slice(2)) : pick.startsWith('s:') ? all.filter(s => s.id === pick.slice(2)) : all;
        if (!list.length) throw new Error('Keine Tische ausgewählt.');
        const svgs = (await api('orga/qr', { texts: list.map(s => url + '?tisch=' + encodeURIComponent(s.id)) })).svgs;
        tischAufsteller(w, { conName: con.name, logo, c, spots: list.map((s, i) => ({ label: /^\d/.test(s.name) ? 'Tisch ' + s.name : s.name, room: roomsOn ? s.room || '' : '', qr: svgs[i] })) });
      } else if (kind === 'aushang') {
        const qr = (await api('orga/qr', { text: url })).svg;
        aushang(w, { con, url, logo, qr, kontakt: druck.kontakt.trim(), c });
      } else {
        let orgaUrl = '', orgaQr = '';
        if (druck.withKey && k.isAdmin()) {
          const r = await api('orga/keys', { label: druck.keyLabel.trim() || 'Ausdruck Orga-Hinweise' });
          orgaUrl = url + '?admin=' + r.key; orgaQr = (await api('orga/qr', { text: orgaUrl })).svg;
          keys = null; // Liste der Orga-Links neu laden
        }
        orgaHinweise(w, { con, logo, orgaUrl, orgaQr, c });
      }
    } catch (e) { try { w.close(); } catch { /* egal */ } toast(e.message, 6000); }
    finally { b.disabled = false; }
  }
  function secPrint() {
    const wait = need(); if (wait) return wait;
    // Ansprechpersonen sind gespeichert (auch für Con-Vorlagen): einmal laden, beim Verlassen des Feldes sichern
    if (!druck.loaded) { druck.loaded = true; api('orga/aushang').then(r => { if (!druck.kontakt) { druck.kontakt = r.kontakt; rerender(); } }).catch(() => {}); }
    const kontakt = input({ max: 80, value: druck.kontakt, ph: 'z. B. Anna, Ben oder Chris', label: 'Ansprechpersonen' });
    kontakt.addEventListener('input', () => { druck.kontakt = kontakt.value; });
    kontakt.addEventListener('change', () => { api('orga/aushang', { kontakt: kontakt.value }).catch(e => toast(e.message)); });
    const a = btn('Aushang öffnen', 'btn-primary', () => openPrint('aushang', a));
    const o = btn('Orga-Hinweise öffnen', 'btn-primary', () => openPrint('orga', o));
    const label = input({ max: 40, value: druck.keyLabel, label: 'Bezeichnung des Orga-Links' });
    // Tischaufsteller nur mit Tischliste (Feld „Tisch“ an)
    const spots = cd().tableFields.spot === true && k.mods().raeume !== false ? (board.spots || []) : [];
    let tents = null;
    if (spots.length) {
      const rooms = cd().tableFields.room !== false ? [...new Set(spots.map(s => s.room).filter(Boolean))] : [];
      const pick = el('select', { 'aria-label': 'Welche Tische' }, new Option('Alle Tische (' + spots.length + ')', ''),
        ...rooms.map(r => new Option('Alle im Raum ' + r, 'r:' + r)), ...spots.map(s => new Option(/^\d/.test(s.name) ? 'Tisch ' + s.name : s.name, 's:' + s.id)));
      pick.value = druck.spots; pick.addEventListener('change', () => { druck.spots = pick.value; });
      const t = btn('Tischaufsteller öffnen', 'btn-primary', () => openPrint('tische', t));
      tents = el('div', { class: 'card vw-sec' },
        el('h3', { text: 'Tischaufsteller' }),
        help('Je Tisch ein Aufsteller (A6, zwei je A4-Blatt) mit Tischname, Raum und QR-Code. Wer ihn scannt, sieht, was an diesem Tisch läuft und als Nächstes kommt – mit „Mitspielen“ oder „Tisch hier eröffnen“.'),
        field('Welche Tische', pick),
        el('div', { class: 'actions' }, t));
    }
    label.addEventListener('input', () => { druck.keyLabel = label.value; });
    return el('div', { class: 'vw-sec' },
      help('Beide öffnen eine Druckansicht im Format A4 mit dem Farbschema und Logo der Con. Dort „Drucken“ wählen – oder „Als PDF sichern“ (PC, iPad, Handy). Fehlen die Farben, im Druckdialog „Hintergrundgrafiken“ einschalten.'),
      el('div', { class: 'card vw-sec' },
        el('h3', { text: 'Aushang für alle' }),
        help('Eine Seite zum Aufhängen: QR-Code zur Pinnwand, so funktioniert’s, PIN-Tipp und Hilfe bei Problemen.'),
        field('Ansprechpersonen für die Fußzeile', kontakt, '„Fragen oder Probleme? Sprich … an.“ Leer = „die Orga“.', 'optional'),
        el('div', { class: 'actions' }, a)),
      tents,
      el('div', { class: 'card vw-sec' },
        el('h3', { text: 'Orga-Hinweise' }),
        help('Für Helfer: Zugang, was die Verwaltung kann, was im Orga-Modus am Tisch geht, häufige Fälle.'),
        k.isAdmin()
          ? el('div', { class: 'vw-sec' },
              sw('Mit QR-Code für den Orga-Modus', 'Legt dafür einen neuen Orga-Link an. Wer den QR-Code scannt, ist im Orga-Modus – das Blatt ist dann vertraulich. Sperren unter Orga-Links.', () => druck.withKey, v => { druck.withKey = v; }),
              druck.withKey ? field('Bezeichnung des Orga-Links', label, 'Steht in der Liste der Orga-Links, z. B. „Ausdruck Theke“.') : null)
          : help('Einen QR-Code für den Orga-Modus kann nur der Admin mitdrucken.'),
        el('div', { class: 'actions' }, o)));
  }

  /* ---------- Essensabfragen ---------- */
  const MEAL = { ganztag: 'Ganzer Tag', fruehstueck: 'Frühstück', mittag: 'Mittagessen', abend: 'Abendessen' };
  const DIET = { normal: 'normal', veg: 'vegetarisch', vegan: 'vegan' };
  const mealCount = c => plural(c.total, 'Person', 'Personen') + (c.veg || c.vegan ? ' (' + [c.veg ? c.veg + ' veg.' : '', c.vegan ? c.vegan + ' vegan' : ''].filter(Boolean).join(', ') + ')' : '');
  let polls = null, pollsReq = null, pollsErr = '', mpView = null; // null = Liste, {edit: poll|null}, {report: poll, data}
  function loadPolls() {
    if (pollsReq) return;
    pollsErr = '';
    pollsReq = api('meals').then(r => { polls = r.polls; }).catch(e => { pollsErr = e.message; }).finally(() => { pollsReq = null; rerender(); });
  }
  const localOf = ms => { if (!ms) return ''; const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).map(x => [x.type, x.value])); return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute; };
  function secPolls() {
    const wait = need(); if (wait) return wait;
    if (!polls) { if (pollsErr) return failed(pollsErr, loadPolls); loadPolls(); return el('p', { class: 'help', text: 'Lädt …' }); }
    if (mpView && 'edit' in mpView) return pollForm(mpView.edit);
    if (mpView && mpView.report) return pollReport(mpView);
    const items = polls.map(p => el('div', { class: 'type' },
      el('div', { class: 'type-h' }, el('span', { class: 'grow' }, el('b', { translate: 'no', text: p.title }), el('small', { text: (p.active ? 'aktiv' : 'ausgeschaltet') + (p.openFromMs > Date.now() ? ' · eintragen ab ' + whenTxt(p.openFromMs) : '') }))),
      el('div', { class: 'type-f' },
        el('div', { class: 'persons' }, p.slots.map(s => el('div', { class: 'occ-row' }, el('span', { text: dayTxt(s.day) + ' · ' + MEAL[s.meal] }), el('b', { text: s.counts ? mealCount(s.counts) : '' })))),
        el('div', { class: 'actions' },
          btn('Bearbeiten', 'btn-soft btn-sm', () => { mpView = { edit: p }; rerender(); }),
          btn('Auswertung & Liste', 'btn-soft btn-sm', () => { mpView = { report: p, data: null }; rerender(); }),
          btn('Löschen', 'btn-ghost btn-sm danger-link', async e => {
            if (!confirm('„' + p.title + '“ löschen?\n\nDie Abfrage und alle Antworten verschwinden.')) return;
            await busy(e.currentTarget, async () => { await api('orga/mealpolls/' + p.id + '/delete', {}); polls = null; rerender(); toast('Gelöscht.'); });
          })))));
    // Mittag am letzten Tag: das, was nach der Anmeldung meist noch offen ist (Abreisetag)
    const rs = k.regSettings(), regMeals = !!(rs && rs.enabled && rs.meals && rs.meals.offered), last = board.con.lastDay;
    const hasLastLunch = polls.some(p => p.slots.length === 1 && p.slots[0].day === last && p.slots[0].meal === 'mittag');
    const lastLunch = btn('Mittag am letzten Tag abfragen', regMeals ? 'btn-primary' : 'btn-soft', () => busy(lastLunch, async () => {
      const prev = new Date(last + 'T12:00:00Z'); prev.setUTCDate(prev.getUTCDate() - 1);
      await api('orga/mealpolls', { title: 'Mittagessen am ' + dayLong(last), note: 'Wer isst am Abreisetag noch mit zu Mittag?', active: true, openFrom: '',
        diets: rs && rs.meals ? [rs.meals.veg ? 'veg' : '', rs.meals.vegan ? 'vegan' : ''].filter(Boolean) : [],
        slots: [{ day: last, meal: 'mittag', deadline: prev.toISOString().slice(0, 10) + ' 21:00' }] });
      polls = null; rerender(); toast('Abfrage angelegt – sie steht jetzt auf der Pinnwand, und alle mit Benachrichtigungen bekommen eine Push-Nachricht.', 6000);
    }));
    return el('div', { class: 'vw-sec' },
      regMeals
        ? el('div', { class: 'banner-ok', role: 'note', text: 'Das Essen fragt schon die Anmeldung ab. Wer seine Anmeldung mit der Pinnwand verknüpft hat, sieht dort seine Auswahl und muss nichts mehr eintragen. Meist ist nur noch das Mittagessen am letzten Tag offen – das fragst du am besten gleich bei der Anmeldung (Essen › Essensplan › „Essensfrage bei der Anmeldung“). Eine Abfrage hier steht dagegen auf der Pinnwand und ist freiwillig.' })
        : help('Wer isst wann mit? Die Abfrage erscheint auf der Pinnwand; alle tragen sich mit Name und PIN ein. Beim Einschalten bekommen alle mit Benachrichtigungen eine Push-Nachricht (bei „offen ab“ erst dann). Alternativ fragt die Anmeldung die Verpflegung ab, wenn du sie dort einschaltest.'),
      el('div', { class: 'actions' }, hasLastLunch ? null : lastLunch, btn('Neue Essensabfrage', regMeals ? 'btn-soft' : 'btn-primary', () => { mpView = { edit: null }; rerender(); })),
      hasLastLunch ? help('Die Abfrage „Mittag am letzten Tag“ gibt es schon – unten bearbeiten, ausschalten oder auswerten.') : null,
      items.length ? el('div', { class: 'types' }, items) : help('Noch keine Essensabfrage. Lege eine an – sie kann schon vor der Con offen sein.'));
  }
  function pollForm(p) {
    const title = input({ max: 80, value: p ? p.title : 'Essen', ph: 'z. B. Essen am Wochenende', label: 'Titel' });
    const note = input({ max: 300, value: p ? p.note : '', ph: 'Hinweis für alle', label: 'Hinweis' });
    const active = el('input', { type: 'checkbox', role: 'switch', checked: p ? p.active : true });
    const from = input({ type: 'datetime-local', value: p ? localOf(p.openFromMs) : '', label: 'Offen ab' });
    const veg = el('input', { type: 'checkbox', checked: !!(p && p.diets.includes('veg')) }), vegan = el('input', { type: 'checkbox', checked: !!(p && p.diets.includes('vegan')) });
    const dl = input({ type: 'time', value: p && p.slots[0] ? localOf(p.slots[0].deadlineMs).slice(11) : '21:00', label: 'Schluss am Vortag um' });
    const checks = [];
    const days = board.con.days.map(d => d.date).map(d => el('fieldset', { class: 'room-box' }, el('legend', { text: dayLong(d) }),
      el('div', { class: 'checks' }, Object.keys(MEAL).map(m => { const i = el('input', { type: 'checkbox', checked: !!(p && p.slots.some(s => s.day === d && s.meal === m)) }); i.dataset.day = d; i.dataset.meal = m; checks.push(i); return el('label', null, i, MEAL[m]); }))));
    const save = btn('Speichern', 'btn-primary', () => busy(save, async () => {
      const slots = checks.filter(i => i.checked).map(i => { const prev = new Date(i.dataset.day + 'T12:00:00Z'); prev.setUTCDate(prev.getUTCDate() - 1); return { day: i.dataset.day, meal: i.dataset.meal, deadline: prev.toISOString().slice(0, 10) + ' ' + (dl.value || '21:00') }; });
      await api('orga/mealpolls', { id: p ? p.id : undefined, title: title.value.trim(), note: note.value.trim(), active: active.checked, openFrom: from.value ? from.value.replace('T', ' ') : '',
        diets: [veg.checked ? 'veg' : '', vegan.checked ? 'vegan' : ''].filter(Boolean), slots });
      mpView = null; polls = null; rerender(); toast('Gespeichert.');
    }));
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'actions' }, btn('‹ Zurück zur Liste', 'btn-ghost btn-sm', () => { mpView = null; rerender(); })),
      el('div', { class: 'card vw-sec' },
        el('h3', { text: p ? 'Essensabfrage bearbeiten' : 'Neue Essensabfrage' }),
        field('Titel', title), field('Hinweis', note, null, 'optional'),
        el('label', { class: 'switch' }, el('span', null, el('b', { text: 'Aktiv' }), el('small', { text: 'Für alle auf der Pinnwand sichtbar' })), active),
        field('Offen ab', from, 'Auch vor der Con möglich.', 'leer = sofort'),
        el('div', { class: 'f' }, el('span', { class: 'lbl', text: 'Ernährungsformen' }), el('div', { class: 'checks' }, el('label', null, veg, 'Vegetarisch anbieten'), el('label', null, vegan, 'Vegan anbieten')))),
      el('div', { class: 'card vw-sec' },
        el('h3', { text: 'Was wird abgefragt?' }),
        help('„Ganzer Tag“ z. B., wenn der Tag bezahlt wird – auch wenn jemand nur abends kommt.'),
        el('div', { class: 'room-grid' }, days),
        field('Schluss für Ein- und Austragen: am Vortag um', dl)),
      el('div', { class: 'actions' }, save));
  }
  function pollReport(v) {
    if (!v.data) {
      api('orga/mealpolls/' + v.report.id + '/report').then(r => { v.data = r; rerender(); }).catch(e => { toast(e.message, 6000); mpView = null; rerender(); });
      return el('p', { class: 'help', text: 'Lädt …' });
    }
    const r = v.data, csv = [['Tag', 'Mahlzeit', 'Name', 'Nickname', 'Ernährung', 'Hinweis'].join(';')];
    const blocks = r.poll.slots.map(s => {
      const ppl = r.people.filter(x => x.slotId === s.id);
      ppl.forEach(x => csv.push([s.day, MEAL[s.meal], x.name, x.nickname, DIET[x.diet], x.note].map(c => '"' + csvSafe(c || '').replace(/"/g, '""') + '"').join(';')));
      return el('div', { class: 'card vw-sec' }, el('h3', { text: dayLong(s.day) + ' · ' + MEAL[s.meal] + ' – ' + mealCount(s.counts) }),
        ppl.length ? el('div', { class: 'persons' }, ppl.map(x => el('div', { class: 'occ-row' }, el('span', { text: x.name + (x.nickname ? ' (' + x.nickname + ')' : '') + (x.note ? ' – ' + x.note : '') }), x.diet !== 'normal' ? el('span', { class: 'badge', text: DIET[x.diet] }) : null)))
          : help('Noch niemand.'));
    });
    const a = el('a', { class: 'btn btn-soft btn-sm', download: 'essen-' + SLUG + '.csv' }, 'Liste als CSV (Excel)');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'actions' }, btn('‹ Zurück zur Liste', 'btn-ghost btn-sm', () => { mpView = null; rerender(); }), a),
      el('h3', { text: r.poll.title }), ...blocks);
  }

  /* ---------- Admin: Orga-Links ---------- */
  let keys = null, keysReq = null, keysErr = '', newLink = '';
  const shownKeys = new Map(); // id → Link (nur in diesem Fenster, nach „Link anzeigen“)
  function loadKeys() {
    if (keysReq) return;
    keysErr = '';
    keysReq = api('orga/keys').then(r => { keys = r.keys; }).catch(e => { keysErr = e.message; }).finally(() => { keysReq = null; rerender(); });
  }
  function secKeys() {
    if (!keys) { if (keysErr) return failed(keysErr, loadKeys); loadKeys(); return el('p', { class: 'help', text: 'Lädt …' }); }
    const label = input({ max: 40, ph: 'Bezeichnung, z. B. Theke oder Anna', label: 'Bezeichnung' });
    const make = btn('Orga-Link erstellen', 'btn-primary', () => busy(make, async () => {
      const r = await api('orga/keys', { label: label.value.trim() });
      newLink = location.origin + '/c/' + SLUG + '?admin=' + r.key; keys = (await api('orga/keys')).keys; rerender();
    }));
    const out = newLink ? (() => {
      const f = el('input', { type: 'text', readonly: true, value: newLink, 'aria-label': 'Neuer Orga-Link' });
      return el('div', { class: 'banner-ok vw-sec' }, el('span', { text: 'Kopieren und nur an Orga-Leute geben. Später wieder abrufbar unter „Link anzeigen“.' }),
        el('div', { class: 'linkrow' }, f, btn('Kopieren', 'btn-soft btn-sm', async () => { try { await navigator.clipboard.writeText(newLink); toast('Kopiert.'); } catch { f.select(); } })));
    })() : null;
    return el('div', { class: 'vw-sec' },
      help('Mit einem Orga-Link kommen Helfer in den Orga-Modus dieser Con – ohne Admin-Passwort. Sie können alle Tische verwalten und diese Verwaltungsseite nutzen, aber keine Orga-Links anlegen und keine Adressen anderer Cons sehen.'),
      el('div', { class: 'card vw-sec' }, el('h3', { text: 'Neuer Orga-Link' }), label, el('div', { class: 'actions' }, make), out),
      el('div', { class: 'types' }, keys.length ? keys.map(x => el('div', { class: 'type' }, el('div', { class: 'type-h' },
        el('span', { class: 'grow' }, el('b', { text: x.label || 'ohne Bezeichnung' }), el('small', { text: 'seit ' + new Date(x.createdMs).toLocaleDateString((window.CV?.locale || 'de-DE')) + (x.viewable ? '' : ' · vor dem Update angelegt, nicht mehr anzeigbar') })),
        x.viewable ? btn(shownKeys.has(x.id) ? 'Ausblenden' : 'Link anzeigen', 'btn-soft btn-sm', async e => {
          if (shownKeys.has(x.id)) { shownKeys.delete(x.id); rerender(); return; }
          await busy(e.currentTarget, async () => { const r = await api('orga/keys/show', { id: x.id }); shownKeys.set(x.id, location.origin + '/c/' + SLUG + '?admin=' + r.key); rerender(); });
        }) : null,
        btn('Sperren', 'btn-ghost btn-sm danger-link', async e => {
          if (!confirm('Orga-Link „' + (x.label || 'ohne Bezeichnung') + '“ sperren?\n\nWer diesen Link benutzt, ist danach nicht mehr im Orga-Modus. Alle Orga-Anmeldungen dieser Con enden; andere Links gelten weiter (einfach neu öffnen).')) return;
          await busy(e.currentTarget, async () => { await api('orga/keys/delete', { id: x.id }); newLink = ''; shownKeys.delete(x.id); keys = (await api('orga/keys')).keys; rerender(); toast('Gesperrt.'); });
        })), shownKeys.has(x.id) ? (() => {
          const link = shownKeys.get(x.id), f = el('input', { type: 'text', readonly: true, value: link, 'aria-label': 'Orga-Link ' + (x.label || '') });
          return el('div', { class: 'linkrow', style: 'margin:0 14px 12px' }, f, btn('Kopieren', 'btn-soft btn-sm', async () => { try { await navigator.clipboard.writeText(link); toast('Kopiert.'); } catch { f.select(); } }));
        })() : null)) : help('Noch kein Orga-Link.')));
  }

  /* Beim ersten Aufruf eines Pinnwand-Bereichs laden; Verlassen der Seite mit offener Vorschau setzt nichts zurück (nur Vorschau). */
  return {
    sections: [
      { id: 'con', group: 'con', ic: '🗓️', title: 'Ort & Zeitraum', sub: 'Ort, erster und letzter Tag, Beginn und Ende', render: secCon },
      { id: 'aussehen', group: 'con', ic: '🎨', title: 'Name & Aussehen', sub: 'Name, Untertitel, Farbschema, Logo, Favicon', render: secLook },
      { id: 'essensplan', group: 'food', ic: '🍽️', title: 'Essensplan', sub: 'Welche Mahlzeiten an welchem Tag, mit Zeiten', render: secPlan },
      { id: 'kueche', group: 'food', ic: '🍳', title: 'Küche', sub: 'Wie viele essen wann mit – zum Drucken', keys: 'Allergien Unverträglichkeiten vegetarisch vegan Küchenliste', render: secKitchen },
      { id: 'kochen', group: 'food', ic: '🧑‍🍳', title: 'Kochen & Einkaufen', sub: 'Selbstversorger: wer kocht, Bestellungen, Rezepte, Einkaufsliste', render: secCooking },
      { id: 'rezepte', group: 'food', ic: '📖', title: 'Rezeptsammlung', sub: 'Vorlagen und eigene Rezepte, Allergene, Kochanleitung', render: LIB.section },
      { id: 'rundmail', group: 'people', ic: '📨', title: 'Rundmail', get sub() { return k.mods().zahlung === false ? 'Mail an alle Zugesagten, z. B. Infos kurz vor der Con' : 'Mail an alle Zugesagten, z. B. Zahlungserinnerung'; }, render: secMailing },
      { id: 'raeume', group: 'pin', ic: '🚪', get title() { return k.mods().raeume === false ? 'Spieltische' : 'Spielräume & Tische'; },
        get sub() { return k.mods().raeume === false ? '„Tische ab“, Mitspielen nur während der Con, Felder' : '„Tische ab“, Mitspielen nur während der Con, Felder, Räume'; }, render: secRooms },
      { id: 'schnellauswahl', group: 'pin', ic: '⚡', title: 'Schnellauswahl', sub: 'Kneipenquiz, Clocktower, Fillergames und eigene Spiele mit Standardwerten', render: secQuick },
      { id: 'personen', group: 'pin', ic: '🙋', title: 'Personen & PINs', sub: 'Wer darf auf die Pinnwand, Person anlegen, PINs', render: secPeople },
      { id: 'infos', group: 'pin', ic: '📣', title: 'Mitteilungen', sub: 'Mitteilungen an alle – mit Push-Nachricht', render: secInfos },
      { id: 'programm', group: 'pin', ic: '📅', title: 'Programm', sub: 'Begrüßung, Turniere, Quiz – in Infos, „Mein Plan“ und Kalender', render: secProgramme },
      { id: 'essensabfragen', group: 'food', ic: '🥗', title: 'Essensabfragen', sub: 'Wer isst wann mit? Auswertung für die Küche', render: secPolls },
      { id: 'druck', group: 'pin', ic: '🖨️', title: 'Aushang & Orga-Hinweise', sub: 'Zum Drucken oder als PDF', render: secPrint },
    ],
    adminSections: [
      { id: 'orgalinks', group: 'admin', ic: '🔗', title: 'Orga-Links', sub: 'Zugänge für Helfer erstellen und sperren', render: secKeys },
      { id: 'datenschutz', group: 'admin', ic: '🧹', title: 'Daten nach der Con', sub: 'Sensible Daten, Nachrichten, Anmelde- und Pinnwand-Daten löschen', render: secPurge },
    ],
  };
}
