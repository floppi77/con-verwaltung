// Verwaltungsseite, Teil Pinnwand: die bisherigen Einstellungsfenster der Pinnwand
// – Zeitraum, Name & Aussehen, Essensplan, Spielräume & Tische, Personen & PINs, Mitteilungen (mit Rückfragen zum Essen), Aushang,
// für den Admin Orga-Links und „Daten nach der Con“. Helfer kommen von verwaltung.js (k).
import { csvSafe } from './verwaltung-tabelle.js';
import { aushang, orgaHinweise, themeColors, tischAufsteller } from './verwaltung-druck.js';
import { statsView } from './kennzahlen.js';
import { problems, textEditor } from './textbausteine.js';
import { ALLERGEN_NOTE, recipeLibrary, scaleNote } from './verwaltung-rezepte.js';
import { planEditor } from './verwaltung-raumplan.js';
import { ico, mitIco } from './symbole.js';
import { schemePicker } from './farben.js';
import { zoneSelect } from './zeitzone.js';
import { joinSpan, spanError, splitSpan } from './essenszeit.js';
import { conProblems, needField } from './pruefregeln.js';
import { mehr } from './verwaltung-mehr.js';
import { combos, groupAllergies, persons } from './allergiegruppen.js';
import { kitchenKit } from './kueche-teile.js';
import { changeAllergy } from './allergie-aendern.js';
import { askMove } from './umzug.js';
import { T, tf, pluralT, tH, raw, htmlLang, printBar, pageFootCss, clk } from './verwaltung-i18n.js';

export function pinSections(k) {
  const { $, el, api, apiUpload, rootApi, toast, help, field, sw, onOff, eitherOr, SLUG } = k;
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
    el('div', { class: 'actions' }, el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: retry }, T('Neu laden')), el('a', { class: 'btn btn-ghost btn-sm', href: '/c/' + SLUG }, T('Zur Pinnwand (neu anmelden)'))));
  const need = () => {
    if (board) return null;
    if (boardErr) return failed(boardErr, () => loadBoard(true));
    loadBoard(); return el('p', { class: 'help', text: T('Lädt …') });
  };
  const tz = () => (board && board.con.timeZone) || 'Europe/Berlin';
  const whenTxt = ms => new Date(ms).toLocaleString((window.CV?.locale || 'de-DE'), { timeZone: tz(), weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
  const dayTxt = d => new Date(d + 'T12:00:00Z').toLocaleDateString((window.CV?.locale || 'de-DE'), { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
  const dayLong = d => new Date(d + 'T12:00:00Z').toLocaleDateString((window.CV?.locale || 'de-DE'), { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
  const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: tz() });
  const plural = pluralT;
  /* Küche und Kochen: Mengen, Zählung und Ausdrucke (auch auf der Seite des Küchen-Links) */
  const { AL_NAMES, MEALN, TARGET, gName, pers, alsoTxt, sumTxt, countTxt, leftTxt, alTitle, howMany, whenTxt: eatDays, eatsOn, among, DIET: DIETS, dishTxt, overview, breakdown, eaters, qtyTxt, scaled, slotTitle, shoppingLists, allergenTxt, printShopping, printCookPlan, printKitchen } =
    kitchenKit(() => ({ kitchen: kitchenData, cooking, name: board.con.name, tz: tz(), toast, stampMs: kitchenData && kitchenData.stampMs, fresh: freshKitchen }));
  /** Vor jedem Ausdruck: Küche (und Kochplan) neu laden. Ein offenes Formular im Kochplan bleibt dabei stehen. */
  async function freshKitchen(withCooking) {
    const [a, b] = await Promise.all([api('orga/kueche'), withCooking ? api('orga/kochen') : null]);
    kitchenData = a; kitchenAt = Date.now(); if (b) cooking = b; if (!recEdit && !teamFor && !pickFor) rerender();
  }
  const btn = (label, cls, onclick, attrs) => el('button', { class: 'btn ' + cls, type: 'button', onclick, ...(attrs || {}) }, label);
  async function busy(b, fn) {
    b.disabled = true;
    try { await fn(); } catch (e) { toast(e.message, 6000); } finally { b.disabled = false; }
  }
  const input = (o = {}) => el(o.multi ? 'textarea' : 'input', { type: o.multi ? null : (o.type || 'text'), maxlength: o.max, placeholder: o.ph, value: o.value ?? '', inputmode: o.mode, autocomplete: 'off', 'aria-label': o.label, 'data-rule': o.rule, rows: o.rows });
  const LIB = recipeLibrary({ el, api, toast, help, field, btn, busy, input, failed, rerender, qtyTxt: (a, u) => qtyTxt(a, u), conName: () => board && board.con.name });

  /* ---------- Formular „Con“: Zeitraum, Felder, Aussehen (eine Speichern-Leiste) ---------- */
  const conOf = c => ({
    firstDay: c.firstDay, lastDay: c.lastDay, startTime: c.startTime, endTime: c.endTime === '24:00' ? '23:59' : c.endTime, timeZone: c.timeZone,
    tablesFrom: c.tablesFrom || '', signupOnlyDuring: c.signupOnlyDuring !== false,
    tableFields: JSON.parse(JSON.stringify(c.tableFields)),
    name: c.name, subtitle: c.subtitle || '', place: c.place || '', logoUrl: c.logoUrl || '', faviconUrl: c.faviconUrl || '', theme: c.theme || 'gruen' });
  /** Seite hat einen alten Stand (Server: 409 stale) → anbieten, neu zu laden, statt fremde Änderungen zu überschreiben. */
  const staleReload = e => {
    if (!e?.data?.stale) throw e;
    if (confirm(tf('{*}\n\nJetzt neu laden? Deine ungespeicherten Änderungen auf dieser Seite gehen dabei verloren.', e.message))) location.reload();
    throw new Error(T('Nicht gespeichert: Die Einstellungen wurden inzwischen geändert. Bitte die Seite neu laden.'));
  };
  const conForm = {
    draft: null, saved: '', stamp: '',
    reset() { if (!board) return; this.draft = conOf(board.con); this.saved = JSON.stringify(this.draft); this.stamp = board.con.formStamp || ''; },
    dirty() { return !!this.draft && JSON.stringify(this.draft) !== this.saved; },
    label: T('Con & Aussehen'),
    async save() {
      const d = this.draft;
      ['extra', 'extra2', 'extra3'].forEach((x, i) => { const f = d.tableFields[x]; if (f && f.on && !f.label.trim()) throw new Error(tf('Bitte das eigene Feld {*} beschriften (z. B. „Tisch-Nr.“) oder ausschalten.', (i + 1))); });
      const body = { ...d, name: d.name.trim(), subtitle: d.subtitle.trim(), place: d.place.trim(), logoUrl: d.logoUrl.trim(), faviconUrl: d.faviconUrl.trim(), stamp: this.stamp };
      // Der Server fragt nach: Einträge an den alten Con-Tagen (move), Ende in der Vergangenheit bei automatischem Löschen (confirmPast)
      const send = extra => api('orga/settings', { ...body, askMove: true, ...extra }).catch(async e => {
        if (e?.data?.move) { const move = await askMove({ el, popup: k.popup, help }, e.data.move); if (move) return send({ ...extra, move }); throw new Error(T('Nicht gespeichert.')); }
        if (!e?.data?.confirmPast) return staleReload(e);
        if (!confirm(e.message)) throw new Error(T('Nicht gespeichert.'));
        return send({ ...extra, confirmPast: true });
      });
      const r = await send({}), moved = d.firstDay !== board.con.firstDay || d.lastDay !== board.con.lastDay;
      board.con = r.con; this.reset(); applyLook(); applyScheme(r.con.theme); k.setHeader(r.con); k.notes(r.warnings);
      if (moved) { polls = null; newForm = null; mpView = null; sq = null; sqNode = null; kitchenData = null; cooking = null; loadBoard(true); k.conMoved(r.con); } // Tische, Essen und Anmeldungen stehen jetzt an anderen Tagen
    },
    discard() { this.reset(); },
    // „Tische eröffnen ab“ zieht beim Verschieben der Con von selbst mit, solange es niemand geändert hat
    problems() { const d = this.draft, was = board.con, drag = d.firstDay !== was.firstDay && d.tablesFrom === (was.tablesFrom || ''); return conProblems(drag ? { ...d, tablesFrom: '' } : d).map(p => ({ ...p, at: /^(name|logoUrl|faviconUrl)$/.test(p.key) ? 'aussehen' : /^(tablesFrom|extra)/.test(p.key) ? 'raeume' : 'con' })); },
  };
  k.addForm(conForm);
  const cd = () => conForm.draft;
  const conChanged = (re = true) => k.changed(re);

  /* Farbschema: Die Auswahl zeigt nur die kleine Pinnwand (farben.js). Diese Seite wechselt erst mit „Speichern“ – sonst sieht es aus, als gälte sie schon. */
  const themeIcon = t => '/c/' + SLUG + '/icon.svg?t=' + encodeURIComponent(t || 'gruen');
  let themeReq = 0;
  async function applyScheme(t) {
    t = t || 'gruen'; const st = document.getElementById('con-theme'); if (!st || st.dataset.themeKey === t) return;
    const n = ++themeReq;
    try {
      const css = await (await fetch('/c/' + SLUG + '/theme.css?t=' + encodeURIComponent(t), { cache: 'no-cache' })).text();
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

  function timeInput(get, set, rule) { const i = input({ type: 'time', value: get(), rule }); i.addEventListener('input', () => { set(i.value); conChanged(false); }); return i; }
  function dateInput(get, set, rule) { const i = input({ type: 'date', value: get(), rule }); i.addEventListener('input', () => { set(i.value); conChanged(false); summary(); }); return i; }
  function summary() {
    const o = $('con-sum'); if (!o || !cd()) return;
    const d = cd(), days = Math.round((Date.parse(d.lastDay + 'T12:00Z') - Date.parse(d.firstDay + 'T12:00Z')) / 864e5) + 1;
    o.textContent = days > 0
      ? tf('{*}: {*} {*} bis {*} {*}.', plural(days, 'Tag', 'Tage'), dayTxt(d.firstDay), d.startTime, dayTxt(d.lastDay), d.endTime)
      : ''; // die Meldung steht schon unter „Letzter Con-Tag“
  }

  function secCon() {
    const wait = need(); if (wait) return wait;
    const d = cd();
    const sumP = el('p', { class: 'help', id: 'con-sum' });
    setTimeout(summary, 0);
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec' },
        el('h3', { text: T('Ort & Zeitraum') }),
        field(T('Ort'), k.text(() => d.place, v => { d.place = v; }, { multi: true, lines: 3, max: 120, rule: 'place', ph: T('Jugendherberge Musterstadt\nBurgweg 1\n12345 Musterstadt') }), null, 'optional'),
        help(T('Steht in Texten und Mails überall dort, wo {Con-Ort} vorkommt (Anmeldung einrichten › Texte, Rundmails, Einladungen).')),
        help(T('Mit Enter beginnt eine neue Zeile, z. B. für Straße und Ort. Steht {Con-Ort} allein in einer Zeile, bleiben die Zeilen untereinander. Mitten im Satz und im Betreff werden daraus Kommas.')),
        el('div', { class: 'cols' },
          field(T('Erster Con-Tag'), dateInput(() => d.firstDay, v => { d.firstDay = v; }, 'firstDay')),
          field(T('Beginn'), timeInput(() => d.startTime, v => { d.startTime = v; }, 'startTime'))),
        el('div', { class: 'cols' },
          field(T('Letzter Con-Tag'), dateInput(() => d.lastDay, v => { d.lastDay = v; }, 'lastDay')),
          field(T('Ende'), timeInput(() => d.endTime, v => { d.endTime = v; }, 'endTime'))),
        sumP,
        field(T('Zeitzone'), zoneSelect(d.timeZone, v => { d.timeZone = v; conChanged(false); }, { 'aria-label': T('Zeitzone') })),
        help(T('Alle Uhrzeiten dieser Con gelten in dieser Zeitzone. Änderst du sie, bleiben eingetragene Uhrzeiten gleich: 14:00 Uhr bleibt 14:00 Uhr.')),
        help(T('Neue Partien müssen zwischen Beginn und Ende starten. Eine Stunde nach dem Ende zeigt die Pinnwand „Die Con ist vorbei“ und die Statistik.')),
        // Regeln der Pinnwand („Tische eröffnen ab“, „Mitspielen nur während der Con“) stehen bei der Pinnwand
        k.mods().pinnwand === false ? null : el('p', { class: 'help' }, T('Ab wann Tische eröffnet werden und ob man nur während der Con mitspielen kann, stellst du unter '),
          el('a', { href: '#raeume', text: T('Pinnwand › Spielräume & Tische') }), ' ' + T('ein.'))),
      // Admin: Vorlagen haben einen eigenen Bereich
      k.isAdmin() ? el('p', { class: 'help' }, T('Einstellungen für die nächste Con aufheben: '), el('a', { href: '#vorlagen', text: T('Con › Vorlagen') })) : null);
  }

  function secLook() {
    const wait = need(); if (wait) return wait;
    const d = cd();
    // Farbschema
    const box = schemePicker({ el, T, name: 'theme', value: d.theme, pick: t => { d.theme = t; conChanged(false); } });
    // Bilder mit Vorschau
    const prev = (url, fallback, cls) => { const img = el('img', { class: cls, alt: '' }); img.src = /^https:\/\//i.test(url) ? url : fallback; return img; };
    const logoPrev = prev(d.logoUrl, themeIcon(d.theme), 'look-prev'), favPrev = prev(d.faviconUrl, themeIcon(d.theme), 'look-fav');
    const url = (key, img, label, ph) => {
      const i = input({ type: 'url', max: 500, ph, value: d[key], label, rule: key });
      i.addEventListener('input', () => { d[key] = i.value; img.src = /^https:\/\//i.test(i.value.trim()) ? i.value.trim() : themeIcon(d.theme); conChanged(false); });
      return el('div', { class: 'look-row' }, i, img);
    };
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec' },
        field(T('Name der Con'), k.text(() => d.name, v => { d.name = v; }, { max: 60, rule: 'name', ph: T('z. B. Spiele-Con 2027') })),
        field(T('Untertitel'), k.text(() => d.subtitle, v => { d.subtitle = v; }, { multi: true, max: 200, ph: T('z. B. Vier Tage, viele Spiele.') }), null, 'optional')),
      el('div', { class: 'card vw-sec' },
        el('h3', { text: T('Farbschema') }), box,
        help(T('Gilt nur für diese Con: Pinnwand, Anmeldung und Verwaltung, hell und dunkel. Ohne eigenes Logo färbt es auch das Symbol. Die kleine Pinnwand oben zeigt deine Auswahl sofort, für alle gilt sie erst mit „Speichern“.'))),
      el('div', { class: 'card vw-sec' },
        el('h3', { text: T('Logo und Favicon') }),
        field(T('Logo-Adresse'), url('logoUrl', logoPrev, T('Logo-Adresse'), 'https://…/logo.png'), null, T('leer = Standardlogo')),
        field(T('Favicon-Adresse'), url('faviconUrl', favPrev, T('Favicon-Adresse'), 'https://…/icon.png'), null, T('leer = Standard')),
        help(T('Bilder brauchen eine direkte Bildadresse (https://…, z. B. .png), keine Google-Drive-Freigabe. Das Logo erscheint rund in der Kopfzeile, am besten quadratisch. Das Favicon wirkt beim nächsten Aufruf der Seite.'))));
  }

  /* ---------- Räume und Tische ---------- */
  // Zwei gleich gebaute Listen: Spielräume (orga/rooms) und Tische (orga/tische). Partien ziehen beim Umbenennen mit.
  const PLACE = {
    room: { route: 'orga/rooms', key: 'rooms', col: 'room', title: T('Spielräume'), one: T('Raum'), many: T('Räume'), newLbl: T('Neuer Raum'), ph: T('Name, z. B. Saal'), hintPh: T('z. B. Raum noch offen'), label: n => n },
    spot: { route: 'orga/tische', key: 'spots', col: 'spot', title: T('Tischliste'), one: T('Tisch'), many: T('Tische'), newLbl: T('Neuer Tisch'), ph: T('Name oder Nummer, z. B. 5'), hintPh: T('z. B. großer Tisch, 8 Plätze'), label: n => /^\d/.test(n) ? tf('Tisch {*}', n) : n },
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
    const from = input({ type: 'datetime-local', value: d.tablesFrom.replace(' ', 'T'), label: T('Tische eröffnen ab'), rule: 'tablesFrom' });
    from.addEventListener('input', () => { d.tablesFrom = from.value ? from.value.replace('T', ' ').slice(0, 16) : ''; conChanged(false); });
    const start = d.tablesFrom ? tf('Eröffnen ab {*}', new Date(d.tablesFrom.replace(' ', 'T')).toLocaleString(window.CV?.locale || 'de-DE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })) : T('Eröffnen: sofort');
    return k.foldCard('rt-regeln', el('h3', { text: T('Wann und wer') }), start + ' · ' + (d.signupOnlyDuring ? T('Mitspielen nur während der Con') : T('Mitspielen jederzeit')), { keep: true },
      field(T('Tische eröffnen ab'), from, T('Vorher kann niemand einen Tisch eröffnen.'), T('leer = sofort')),
      sw(T('Mitspielen nur während der Con'), onOff(d.signupOnlyDuring,
        T('Mitspielen und Warteliste erst ab Beginn bis zum Ende der Con. Wer einen Tisch eröffnet, belegt den eigenen Platz schon vorher; die Orga trägt jederzeit Leute ein.'),
        T('Mitspielen geht, sobald ein Tisch eröffnet ist, auch schon vor der Con.')), () => d.signupOnlyDuring, v => { d.signupOnlyDuring = v; }));
  }
  /** Raumpläne zeigen erst etwas mit Tisch-Feld, Räumen und Tischen. Fehlt etwas: Schalter gesperrt (aus) bzw. Hinweis (an). */
  function roomPlanSwitch(f) {
    const missing = [f.spot === true ? null : T('das Feld „Tisch“ (unter „Felder beim Tisch eröffnen“)'),
      (board.rooms || []).length ? null : T('mindestens einen Raum (Liste „Spielräume“)'),
      f.spot === true && !(board.spots || []).length ? T('Tische (Liste „Tische“)') : null].filter(Boolean);
    const s = sw(T('Raumpläne (für Fortgeschrittene)'), onOff(f.roomPlan === true,
      T('Je Raum ein Bild (Foto, Skizze oder Grundriss) mit den Tischen darauf. Zum Einrichten in der Raumliste den Raum antippen. Die Raumübersicht der Pinnwand zeigt dann den Plan.'),
      T('Die Raumübersicht zeigt die Tische als Kacheln.')), () => f.roomPlan === true, v => { f.roomPlan = v; });
    if (!missing.length) return s;
    const i = s.querySelector('input');
    if (f.roomPlan !== true) { i.disabled = true; s.classList.add('sw-blocked'); }
    // je Teil ein eigener Text (wird so einzeln übersetzt)
    return [s, el('p', { class: 'help sw-need' }, el('span', { text: f.roomPlan === true ? T('Damit Raumpläne etwas zeigen, fehlt noch:') : T('Raumpläne gehen erst mit:') }), ' ',
      ...missing.flatMap((m, j) => [j ? ', ' : '', el('span', { text: m })]), '.')];
  }
  function tableFieldsCard() {
    const f = cd().tableFields;
    const rooms = k.mods().raeume !== false, on = [rooms && f.room !== false && T('Raum'), rooms && f.spot === true && T('Tisch'), rooms && f.roomPlan === true && T('Raumpläne'), f.duration !== false && T('Spieldauer'), f.multiDayAll === true && T('Dauerspiele für alle'), f.level === true && T('Schwierigkeit'), f.description !== false && T('Hinweise'), (f.explains === true || f.explainer === true) && T('Regeln'),
      ...['extra', 'extra2', 'extra3'].map(x => f[x] && f[x].on && f[x].label.trim())].filter(Boolean);
    // Reihenfolge im Aufbau = sichtbare Reihenfolge (Tastatur und Vorleser)
    const group = (title, ...kids) => el('div', { class: 'vw-sec tf-group', role: 'group', 'aria-label': title }, el('h4', { class: 'sub-h', text: title }), ...kids);
    return k.foldCard('rt-felder', el('h3', { text: T('Felder beim Tisch eröffnen') }), on.join(', '), { keep: true },
        help(T('Was beim Eröffnen eines Tisches abgefragt und auf den Karten gezeigt wird. Ausgeschaltete Felder verschwinden; bestehende Tische behalten ihre Angaben.')),
        help(T('Schalte nur ein, was ihr wirklich braucht: Mit vielen Feldern werden das Eröffnen und die Karten schnell unübersichtlich.')),
        el('div', { class: 'tf-groups' },
          !rooms ? null : group(T('Ort'),
            sw(T('Raum'), T('Auswahl aus der Raumliste'), () => f.room, v => { f.room = v; }),
            sw(T('Tisch'), onOff(f.spot === true, T('Auswahl aus der Tischliste; belegte Tische sind markiert, ein Tisch trägt zur selben Zeit nur eine Partie.'), T('Kein Tisch-Feld beim Eröffnen.')), () => f.spot === true, v => { f.spot = v; }),
            roomPlanSwitch(f)),
          group(T('Dauer'),
            sw(T('Spieldauer'), T('Aus: alle Partien gelten als ca. 2 Stunden'), () => f.duration, v => { f.duration = v; }),
            // Dauerspiele (über mehrere Tage) gibt es immer – der Schalter regelt nur, wer sie eröffnen darf
            sw(T('Dauerspiele für alle'), onOff(f.multiDayAll === true,
              T('Alle dürfen beim Tisch eröffnen ein Dauerspiel anlegen.'),
              T('Nur Orga und Admins dürfen Dauerspiele eröffnen.')), () => f.multiDayAll === true, v => { f.multiDayAll = v; }),
            help(T('Dauerspiele laufen über mehrere Tage (z. B. Schnitzeljagd, Kennenlern-Bingo) und stehen an jedem ihrer Tage oben auf der Pinnwand.'))),
          group(T('Zur Partie'),
            sw(T('Schwierigkeit'), T('leicht, mittel oder schwer (hilft, Mitspieler zu finden)'), () => f.level === true, v => { f.level = v; }),
            sw(T('Hinweise zur Partie'), T('Freitext, z. B. „mit Erweiterung“ oder die Beschreibung einer Rollenspielrunde (bis 1500 Zeichen)'), () => f.description, v => { f.description = v; })),
          group(T('Regeln'),
            sw(T('Ich erkläre die Regeln'), T('Schalter beim Eröffnen; auf der Karte steht „Regeln werden erklärt“. Solche Tische schlägt „Runde suchen“ zuerst vor, wer eine Regelerklärung möchte.'), () => f.explains === true, v => { f.explains = v; }),
            sw(T('Regelerklärer benötigt'), T('Schalter beim Eröffnen; auf der Karte steht „Regelerklärer benötigt“. Wer die Regeln kennt, trägt sich dort ein (auch ohne mitzuspielen). Dann steht dort „Regeln werden erklärt“ und alle am Tisch bekommen eine Benachrichtigung.'), () => f.explainer === true, v => { f.explainer = v; })),
          // drei eigene Felder, jedes einzeln an/aus, mit eigener Beschriftung
          group(T('Eigene Felder'), ...[['extra', T('Z. B. „Treffpunkt“ oder „Bitte mitbringen“'), T('z. B. Treffpunkt')], ['extra2', T('Z. B. „Sprache“ oder „Regeln erklärt?“'), T('z. B. Sprache')], ['extra3', T('Z. B. „Level“ oder „Altersempfehlung“'), T('z. B. Level')]].map(([x, sub, ph], i) => {
            if (!f[x]) f[x] = { on: false, label: '', required: false };
            if (i && !f[x].on && !(f[i === 1 ? 'extra' : 'extra2'] || {}).on) return []; // Feld 2 und 3 erst, wenn das vorige benutzt wird
            const nodes = [sw(tf('Eigenes Feld {*}', (i + 1) + (f[x].on && f[x].label.trim() ? ': ' + f[x].label.trim() : '')), sub, () => f[x].on, v => { f[x].on = v; }),
              f[x].on ? el('div', { class: 'sub' },
                field(T('Beschriftung'), k.text(() => f[x].label, v => { f[x].label = v; }, { max: 20, ph, rule: x })),
                sw(T('Pflichtfeld'), T('Ohne Angabe lässt sich kein Tisch eröffnen'), () => f[x].required, v => { f[x].required = v; })) : null];
            return nodes;
          }).flat())));
  }
  /** Liste der Räume bzw. Tische: Reihenfolge, Umbenennen, Löschen mit Umzug der Partien. */
  function placeCard(kind) {
    const P = PLACE[kind], counts = {}, ahead = {}; // ahead: noch nicht vorbei – nur die halten einen Eintrag fest
    board.tables.forEach(t => { if (t[P.col]) { counts[t[P.col]] = (counts[t[P.col]] || 0) + 1; if (t.endMs > Date.now()) ahead[t[P.col]] = (ahead[t[P.col]] || 0) + 1; } });
    // Tische: Raum je Tisch (nur mit Feld „Raum“ und Raumliste; leer = in jedem Raum)
    const roomsOn = kind === 'spot' && cd().tableFields.room !== false && (board.rooms || []).length > 0;
    const list = (board[P.key] || []).map(r => roomsOn ? { name: r.name, hint: r.hint || '', room: r.room || '' } : { name: r.name, hint: r.hint || '' });
    const roomSel = (value, label) => el('select', { 'aria-label': label }, new Option(T('– jeder Raum –'), ''), ...(board.rooms || []).map(x => { const o = new Option(x.name, x.name); o.selected = x.name === value; o.setAttribute('translate', 'no'); return o; }));
    const save = (l, extra) => savePlaces(kind, l, extra);
    const nm = input({ max: 60, ph: P.ph, label: P.newLbl }), hi = input({ max: 60, ph: T('Zusatz (optional)'), label: tf('Zusatz zum neuen {*}', kind === 'room' ? T('Raum') : T('Tisch')) });
    const nr = roomsOn ? roomSel('', T('Raum des neuen Tisches')) : null;
    const add = btn(tf('{*} hinzufügen', P.one), 'btn-primary', () => busy(add, async () => {
      const name = nm.value.trim(); if (!name) { nm.focus(); throw new Error(T('Bitte einen Namen eingeben.')); }
      await save([...list, { name, hint: hi.value.trim(), ...(nr ? { room: nr.value } : {}) }]); toast(tf('{*} „{*}“ hinzugefügt.', P.one, P.label(name)));
    }));
    hi.addEventListener('keydown', e => { if (e.key === 'Enter') add.click(); });
    const rows = list.map((r, i) => {
      const n = counts[r.name] || 0, soon = ahead[r.name] || 0, open = placeOpen[kind] === r.name;
      const move = (dir, up) => { const b = btn(dir < 0 ? '↑' : '↓', 'btn-ghost btn-sm', () => busy(b, async () => { const l = list.slice(); [l[i], l[i + dir]] = [l[i + dir], l[i]]; await save(l); }), { 'aria-label': tf(up ? '{*} nach oben' : '{*} nach unten', P.label(r.name)) }); b.disabled = i + dir < 0 || i + dir >= list.length; return b; };
      const head = el('div', { class: 'type-h' },
        el('button', { class: 'linkish grow', type: 'button', 'aria-expanded': String(open), onclick: () => { placeOpen[kind] = open ? '' : r.name; rerender(); } },
          el('b', { translate: 'no', text: P.label(r.name) }), (() => { // Raum und Zusatz sind Eingaben der Orga: einzeln setzen, damit nur Text der App übersetzt wird
            const sm = el('small'), add = x => { if (sm.childNodes.length) sm.append(' · '); sm.append(x); };
            if (roomsOn) add(r.room ? el('span', { translate: 'no', text: r.room }) : T('jeder Raum'));
            if (r.hint) add(el('span', { translate: 'no', text: r.hint }));
            add(n ? plural(n, 'Partie', 'Partien') : T('keine Partien'));
            return sm; })()),
        move(-1, true), move(1, false));
      if (!open) return el('div', { class: 'type' }, head);
      const en = input({ max: 60, value: r.name, label: T('Name') }), eh = input({ max: 60, value: r.hint, ph: P.hintPh, label: T('Zusatz') }), er = roomsOn ? roomSel(r.room, T('Raum')) : null;
      const others = list.filter(x => x.name !== r.name);
      const sel = soon || (n && others.length) ? el('select', { 'aria-label': T('Partien umziehen nach') }, new Option(tf('– {*} wählen –', P.one), ''), ...others.map(x => new Option(P.label(x.name), x.name)),
        soon ? new Option(soon === 1 ? T('Nicht umziehen: 1 Partie löschen') : tf('Nicht umziehen: {*} Partien löschen', soon), ' ') : null) : null, drops = () => !!sel && sel.value === ' '; // „ “: kein Raum heißt so, Namen werden gekürzt
      const ok = btn(T('Speichern'), 'btn-primary btn-sm', () => busy(ok, async () => {
        const to = en.value.trim(); if (!to) throw new Error(T('Bitte einen Namen eingeben.'));
        if (to !== r.name && n && !confirm(tf('{*} mit: Dort steht dann „{*}“. Schon heruntergeladene Kalendereinträge zeigen weiter den alten Namen.', plural(n, 'Partie zieht', 'Partien ziehen'), P.label(to)))) return;
        const l = list.slice(); l[i] = { name: to, hint: eh.value.trim(), from: r.name, ...(er ? { room: er.value } : {}) };
        placeOpen[kind] = to; await save(l); toast(tf('{*} gespeichert.', P.one));
      }));
      const del = btn(tf('{*} löschen', P.one), 'btn-danger btn-sm', () => busy(del, async () => {
        if (kind === 'room' && list.length <= 1) throw new Error(T('Mindestens ein Raum muss bleiben.'));
        if (sel && !sel.value) { sel.focus(); throw new Error(n === 1 ? T('Bitte zuerst wählen, wohin die Partie umzieht.') : tf('Bitte zuerst wählen, wohin die {*} Partien umziehen.', n)); }
        if (!confirm(tf('„{*}“ löschen?\n\n{*}', P.label(r.name), drops() ? (soon === 1 ? T('1 Partie wird mit allen Eintragungen gelöscht. Wer dabei ist, bekommt eine Push-Nachricht.') : tf('{*} Partien werden mit allen Eintragungen gelöscht. Wer dabei ist, bekommt eine Push-Nachricht.', soon))
          : sel ? tf('{*} nach „{*}“ um.', plural(n, 'Partie zieht', 'Partien ziehen'), P.label(sel.value)) : T('Der Eintrag verschwindet aus der Auswahl beim Tisch-Eröffnen.')))) return;
        placeOpen[kind] = ''; await save(others, drops() ? { dropTables: { from: r.name, n: soon } } : sel ? { moveTo: { from: r.name, to: sel.value } } : undefined); toast(tf('„{*}“ gelöscht.', P.label(r.name)));
      }));
      return el('div', { class: 'type' }, head, el('div', { class: 'type-f' },
        el('div', { class: 'cols' }, field(T('Name'), en), field(T('Zusatz'), eh, null, 'optional')),
        er ? field(T('Raum'), er, T('Beim Tisch eröffnen steht der Tisch nur in diesem Raum zur Auswahl.'), T('leer = jeder Raum')) : null,
        sel ? field(tf('{*} umziehen nach', plural(n, 'Partie', 'Partien')), sel, T('Nur zum Löschen nötig.')) : null,
        el('div', { class: 'actions' }, ok, del),
        // Raumplan: nur mit eingeschalteten Raumplänen und Tisch-Feld
        kind === 'room' && cd().tableFields.roomPlan === true && cd().tableFields.spot === true
          ? planEditor({ el, api, upload: apiUpload, toast, help, btn, busy, SLUG, board: () => board, state: planState, reload: async () => { board = await api('board'); rerender(); } }, r.name) : null));
    });
    // Tische: viele auf einmal nummeriert anlegen (1 bis N, vorhandene bleiben)
    let bulk = null;
    if (kind === 'spot') {
      const upto = input({ type: 'number', mode: 'numeric', ph: 'z. B. 20', label: T('Tische nummerieren bis') }); upto.style.maxWidth = '9em';
      const go = btn(T('Anlegen'), 'btn-sm', () => busy(go, async () => {
        const n = Math.floor(Number(upto.value)); if (!(n >= 1 && n <= 200)) { upto.focus(); throw new Error(T('Bitte eine Zahl von 1 bis 200 eingeben.')); }
        const have = new Set(list.map(x => x.name.toLowerCase())), more = [];
        for (let x = 1; x <= n; x++) if (!have.has(String(x))) more.push({ name: String(x), hint: '', ...(nr ? { room: nr.value } : {}) });
        if (!more.length) { toast(n === 1 ? T('Den Tisch 1 gibt es schon.') : tf('Die Tische 1 bis {*} gibt es schon.', n)); return; }
        await save([...list, ...more]); toast(tf('{*} angelegt.', plural(more.length, 'Tisch', 'Tische')));
      }));
      upto.addEventListener('keydown', e => { if (e.key === 'Enter') go.click(); });
      bulk = [el('h4', { class: 'sub-h', text: T('Nummerierte Tische auf einmal') }), el('div', { class: 'actions' }, el('span', { text: T('Tisch 1 bis') }), upto, go), help(T('Legt „Tisch 1“ bis zur gewählten Nummer an; vorhandene bleiben, wie sie sind.'))];
    }
    const on = cd().tableFields[kind];
    const names = list.map(r => r.name), note = !list.length ? T('noch leer') : kind === 'spot' ? plural(list.length, 'Tisch', 'Tische') : names.slice(0, 4).join(', ') + (names.length > 4 ? ' …' : '');
    return k.foldCard('rt-' + kind, el('h3', { text: P.title }), note, { keep: true, open: !list.length && kind === 'room' },
      on || kind === 'spot' ? help(T('In dieser Reihenfolge stehen sie beim Tisch-Eröffnen zur Auswahl. Antippen zum Umbenennen oder Löschen.')) : el('div', { class: 'warn', role: 'note', text: T('Das Feld „Raum“ ist unter „Felder beim Tisch eröffnen“ ausgeschaltet. Die Räume bleiben gespeichert, werden aber nicht abgefragt.') }),
      kind === 'spot' && !list.length ? help(T('Ohne Liste tippen alle den Tisch frei ein.')) : null,
      el('div', { class: 'types' }, rows.length ? rows : help(kind === 'room' ? T('Noch keine Räume.') : T('Noch keine Tische.'))),
      el('h4', { class: 'sub-h', text: P.newLbl }), el('div', { class: 'cols' }, nm, hi), nr ? field(T('Raum'), nr, T('Gilt auch für „Nummerierte Tische auf einmal“.'), T('leer = jeder Raum')) : null, el('div', { class: 'actions' }, add),
      ...(bulk || []));
  }
  function secRooms() {
    const wait = need(); if (wait) return wait;
    // Modul „Räume & Tische“ aus: nur Regeln und Felder – ohne Raum- und Tischliste
    if (k.mods().raeume === false) return el('div', { class: 'vw-sec' }, tableRulesCard(), tableFieldsCard(),
      el('div', { class: 'card vw-sec' }, el('h3', { text: T('Räume und Tische') }),
        help(T('Das Modul „Räume & Tische“ ist aus: Beim Tisch eröffnen gibt es kein Raum- und kein Tisch-Feld, die Pinnwand zeigt keine Raumübersicht. Für mehrere Räume, Tischnummern, Tischaufsteller und Raumpläne unter „Module“ einschalten.')),
        k.isAdmin() ? el('div', { class: 'actions' }, el('a', { class: 'btn btn-soft btn-sm', href: '#module' }, T('Module …'))) : null));
    return el('div', { class: 'vw-sec' }, placeCard('room'), cd().tableFields.spot === true ? placeCard('spot') : null, tableFieldsCard(), tableRulesCard());
  }

  /* ---------- Personen & PINs ---------- */
  let people = null, peopleReq = null, peopleErr = '', personOpen = '', peopleQ = '', personNew = false, peopleSay = false;
  function loadPeople() {
    if (peopleReq) return;
    peopleErr = '';
    peopleReq = api('orga/people').then(r => { people = r.people; if (peopleSay) toast(T('Liste neu geladen.')); }).catch(e => { peopleErr = e.message; }).finally(() => { peopleReq = null; peopleSay = false; rerender(); });
  }
  async function afterPeople(msg) { toast(msg, 5000); people = (await api('orga/people')).people; rerender(); }
  const weak = p => /^(\d)\1{3}$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p) || /^(\d\d)\1$/.test(p);
  function secPeople() {
    if (!people) { if (peopleErr) return failed(peopleErr, loadPeople); loadPeople(); return el('p', { class: 'help', text: T('Lädt …') }); }
    if (!board) { if (boardErr) return failed(boardErr, () => loadBoard(true)); loadBoard(); return el('p', { class: 'help', text: T('Lädt …') }); }
    const nmode = (board && board.con && board.con.nameMode) || 'voll', full = nmode === 'voll'; // i18n-ok: Datenwert
    const q = peopleQ.trim().toLowerCase(), shown = people.filter(p => !q || k.fold(p.name + ' ' + (p.nickname || '') + ' ' + (p.firstName || '') + ' ' + (p.lastName || '')).includes(k.fold(q)));
    const search = el('input', { type: 'search', placeholder: T('Name suchen'), value: peopleQ, 'aria-label': T('Name suchen'), id: 'people-q',
      oninput: e => { peopleQ = e.target.value; rerender(); } });
    const rows = shown.map(p => {
      const open = personOpen === p.id;
      const facts = [plural(p.games, 'Partie', 'Partien')];
      if (p.waiting) facts.push(plural(p.waiting, 'Warteliste', 'Wartelisten'));
      if (p.hosting) facts.push(plural(p.hosting, 'Tisch eröffnet', 'Tische eröffnet'));
      if (p.cancelled) facts.unshift(T('Anmeldung storniert'));
      if (p.hasEmail) facts.push(T('E-Mail hinterlegt'));
      const head = el('div', { class: 'type-h' },
        el('button', { class: 'linkish grow', type: 'button', 'aria-expanded': String(open), onclick: () => { personOpen = open ? '' : p.id; rerender(); } },
          el('b', { text: p.name + (p.nickname ? ' (' + p.nickname + ')' : '') }), el('small', { text: (p.firstName ? p.firstName + ' ' + p.lastName + ' · ' : '') + facts.join(' · ') })),
        el('span', { class: 'badge ' + (p.account || p.hasPin ? 'active' : 'draft'), text: p.account ? T('Konto ✓') : p.hasPin ? T('PIN ✓') : T('keine PIN') }));
      if (!open) return el('div', { class: 'type' }, head);
      // Vor- + Nachname (Name wird daraus gebildet) bzw. nur der Nickname – je nach Namensregel der Con
      const fn = input({ max: 20, value: p.firstName || '', label: T('Vorname') }), ln = input({ max: 30, value: p.lastName || '', label: T('Nachname') });
      const nm = input({ max: 50, value: p.name, label: full ? T('Pinnwand-Name') : nmode === 'nick' ? T('Nickname') : T('Name') }), nk = input({ max: 8, value: p.nickname || '', label: T('Nickname') });
      const ren = btn(T('Name ändern'), 'btn-soft btn-sm', () => busy(ren, async () => {
        let body;
        if (full) {
          if (!fn.value.trim() || !ln.value.trim()) throw new Error(T('Bitte trage Vor- und Nachnamen ein. Daraus wird der Name auf der Pinnwand („Anna Al.“).'));
          body = { firstName: fn.value.trim(), lastName: ln.value.trim(), nickname: nk.value.trim() };
          // Pinnwand-Name nur mitschicken, wenn die Orga ihn selbst geändert hat – sonst bildet ihn der Server aus Vor- und Nachname
          const to = nm.value.trim().replace(/\s+/g, ' ');
          if (to && to !== p.name) body.name = to;
        } else {
          const to = nm.value.trim().replace(/\s+/g, ' '); if (!to) throw new Error(T('Bitte einen Namen eintragen.'));
          body = nmode === 'nick' ? { nickname: to } : { name: to, nickname: nk.value.trim() };
        }
        const r = await api('orga/people/' + p.id + '/rename', body);
        await afterPeople(tf('Gespeichert: „{*}“.', r.name));
      }));
      const pin = el('input', { type: 'text', inputmode: 'numeric', maxlength: 4, placeholder: T('Neue PIN'), autocomplete: 'off', 'aria-label': tf('Neue PIN für {*}', p.name), class: 'pin-input' });
      const setPin = btn(T('Neue PIN setzen'), 'btn-soft btn-sm', () => busy(setPin, async () => {
        const v = pin.value.trim();
        if (!/^\d{4}$/.test(v)) { pin.focus(); throw new Error(T('Die PIN hat genau 4 Ziffern.')); }
        if (weak(v)) throw new Error(T('Diese PIN ist zu leicht zu erraten (z. B. 1234, 0000, 1212). Bitte eine andere wählen.'));
        await api('orga/people/' + p.id + '/pin', { pin: v }); pin.value = '';
        await afterPeople(tf('Neue PIN für „{*}“ gesetzt. Sag sie der Person persönlich.', p.name));
      }));
      const rmPin = p.hasPin ? btn(T('PIN entfernen'), 'btn-ghost btn-sm', () => busy(rmPin, async () => {
        if (!confirm(tf('PIN von „{*}“ entfernen?\n\nDie Einträge bleiben bestehen. Ohne PIN kann sich die Person auf einem anderen Gerät nicht wiedererkennen lassen; auf ihrem Handy kann sie eine neue PIN festlegen.', p.name))) return;
        await api('orga/people/' + p.id + '/remove-pin', {}); await afterPeople(tf('PIN von „{*}“ entfernt.', p.name));
      })) : null;
      const del = btn(T('Person löschen'), 'btn-danger btn-sm', () => busy(del, async () => {
        const what = [p.games ? plural(p.games, 'Partie', 'Partien') : '', p.waiting ? plural(p.waiting, 'Warteliste', 'Wartelisten') : ''].filter(Boolean).join(' ' + T('und') + ' ');
        const txt = (what ? tf('„{*}“ wird aus {*} ausgetragen. Freie Plätze rücken von der Warteliste nach.', p.name, what) : tf('„{*}“ wird gelöscht.', p.name)) +
          (p.hosting ? '\n\n' + tf('{*} bestehen. Deshalb bleibt der Name als Gastgeber „ohne Handy“ in der Liste stehen. Soll er ganz verschwinden: erst auf der Pinnwand löschen, was die Person eröffnet hat, dann hier noch einmal die Person.', plural(p.hosting, 'eröffneter Tisch bleibt', 'eröffnete Tische bleiben')) : '') + '\n\n' + (p.hosting ? '' : T('Der Name ist danach wieder frei.') + ' ') + T('Das lässt sich nicht rückgängig machen.');
        if (!confirm(tf('„{*}“ löschen?\n\n{*}', p.name, txt))) return;
        await api('orga/people/' + p.id + '/delete', {}); personOpen = ''; await afterPeople(p.hosting ? tf('„{*}“ ausgetragen. Der Name bleibt als Gastgeber in der Liste.', p.name) : tf('„{*}“ gelöscht.', p.name));
      }));
      return el('div', { class: 'type' }, head, el('div', { class: 'type-f' },
        full ? el('div', { class: 'cols' }, field(T('Vorname'), fn), field(T('Nachname'), ln)) : null,
        el('div', { class: 'cols' }, field(full ? T('Pinnwand-Name') : nmode === 'nick' ? T('Nickname') : T('Name'), nm, full ? T('So steht die Person auf der Pinnwand. Unverändert lassen: wird aus Vor- und Nachname gebildet („Anna Al.“). Selbst ändern geht auch, z. B. „Anni Albers“.') : null), nmode === 'nick' ? null : field(T('Nickname'), nk, null, 'optional')), el('div', { class: 'actions' }, ren),
        field(T('Neue PIN vergeben (z. B. PIN vergessen)'), el('div', { class: 'linkrow' }, pin, setPin), T('Die alte PIN wird nicht gebraucht und gilt danach nicht mehr. Sag die neue PIN der Person persönlich.')),
        el('div', { class: 'actions' }, rmPin, del)));
    });
    const withPin = people.filter(p => p.hasPin).length, withAcc = people.filter(p => p.account).length;
    const swapIf = (yes, a, b) => yes ? [b, a] : [a, b]; // zuerst, was gerade gilt
    // Wer darf auf die Pinnwand? (automatisch: zu, sobald die Con Anmeldungen hat)
    const cur = board && board.con ? board.con.boardClosedSetting : null;
    const mode = el('select', { 'aria-label': T('Wer darf auf die Pinnwand?'), onchange: async e => {
      const v = e.target.value === 'auto' ? null : e.target.value === 'zu';
      try { const r = await api('orga/settings', { ...conOf(board.con), boardClosed: v, stamp: board.con.formStamp }).catch(staleReload); board.con = r.con; if (!conForm.dirty()) conForm.reset(); toast(T('Gespeichert.')); rerender(); }
      catch (err) { toast(err.message, 6000); rerender(); }
    } },
      el('option', { value: 'auto', selected: cur === null ? true : null, text: T('Automatisch: nur Angemeldete, sobald die Con eine Anmeldung nutzt') }),
      el('option', { value: 'zu', selected: cur === true ? true : null, text: T('Nur angemeldete Teilnehmende (und von der Orga angelegte Personen)') }),
      el('option', { value: 'offen' /* i18n-ok: Wert */, selected: cur === false ? true : null, text: T('Für alle offen (mit Name + PIN)') }));
    const nowClosed = board && board.con && board.con.boardClosed;
    const nn = input({ max: full ? 20 : nmode === 'nick' ? 12 : 30, ph: full ? T('z. B. Helga') : nmode === 'nick' ? T('z. B. Helferlein') : T('z. B. Helga (Helferin)'), label: full ? T('Vorname') : nmode === 'nick' ? T('Nickname') : T('Name') }),
      nnl = input({ max: 30, ph: T('z. B. Hansen'), label: T('Nachname') }), nnk = input({ max: 8, ph: 'optional', label: T('Nickname') });
    const npin = el('input', { type: 'text', inputmode: 'numeric', maxlength: 4, placeholder: 'PIN', autocomplete: 'off', 'aria-label': 'PIN', class: 'pin-input' });
    const create = btn(T('Person anlegen'), 'btn-primary', () => busy(create, async () => {
      const v = npin.value.trim();
      if (!nn.value.trim()) { nn.focus(); throw new Error(full ? T('Bitte den Vornamen eintragen.') : T('Bitte einen Namen eintragen.')); }
      if (full && !nnl.value.trim()) { nnl.focus(); throw new Error(T('Bitte auch den Nachnamen eintragen. Daraus wird der Name auf der Pinnwand („Helga Ha.“).')); }
      if (!/^\d{4}$/.test(v)) { npin.focus(); throw new Error(T('Die PIN hat genau 4 Ziffern.')); }
      if (weak(v)) throw new Error(T('Diese PIN ist zu leicht zu erraten (z. B. 1234, 0000, 1212). Bitte eine andere wählen.'));
      const body = full ? { firstName: nn.value.trim(), lastName: nnl.value.trim(), nickname: nnk.value.trim(), pin: v } : nmode === 'nick' ? { nickname: nn.value.trim(), pin: v } : { name: nn.value.trim(), nickname: nnk.value.trim(), pin: v };
      const r = await api('orga/people/create', body);
      personNew = false;
      await afterPeople(tf('„{*}“ angelegt. Sag der Person {*} und PIN persönlich.', r.person.name, full ? T('Vor- und Nachname') : T('Name')));
    }));
    // Namen auf der Pinnwand: Vor- + Nachname („Anna Al.“) oder nur Nicknamen
    const nameSel = el('select', { 'aria-label': T('Namen auf der Pinnwand'), onchange: async e => {
      if (e.target.value === 'nick' && !confirm(T('Auf der Pinnwand nur noch Nicknamen verwenden?\n\nNeue Personen geben dann nur einen Nickname ein (Vor- und Nachname gesperrt), die Anmeldung fragt den Nickname als Pflichtfeld ab. Wer schon eingetragen ist, behält seinen Namen. Ändern geht unten je Person.'))) { rerender(); return; }
      try { const r = await api('orga/settings', { ...conOf(board.con), nameMode: e.target.value, stamp: board.con.formStamp }).catch(staleReload); board.con = r.con; if (!conForm.dirty()) conForm.reset(); toast(T('Gespeichert.')); rerender(); }
      catch (err) { toast(err.message, 6000); rerender(); }
    } },
      el('option', { value: 'voll' /* i18n-ok: Datenwert */, selected: nmode !== 'nick' ? true : null, text: T('Vor- und Nachname, angezeigt als „Anna Al.“ (Nickname optional in Klammern)') }),
      el('option', { value: 'nick', selected: nmode === 'nick' ? true : null, text: T('Nur Nicknamen: Vor- und Nachname werden nicht abgefragt') }));
    return el('div', { class: 'vw-sec' },
      // Zwei Einstellungen, die man selten anfasst: zugeklappt, der Stand steht in der Zeile
      k.foldCard('pp-zugang', el('h3', { text: T('Wer darf auf die Pinnwand?') }), nowClosed ? T('Nur Angemeldete') : T('Für alle offen'), { open: false }, k.mods().konten ? mode : null,
        !k.mods().konten ? help(T('Für alle offen: Jede Person trägt sich mit Name und PIN selbst ein. „Nur Angemeldete“ geht nur mit dem Modul „Teilnehmer-Konten“ (Con › Module).'))
        : eitherOr('zugang', ...swapIf(nowClosed, [T('Für alle offen'), T('Jede Person trägt sich mit Name und PIN selbst ein.')], [T('Nur Angemeldete'), T('Teilnehmende melden sich mit dem Link aus ihrer Zugangs-Mail an (kommt, sobald bezahlt), auf Wunsch mit Passwort; Mitspieler werden aus der Liste gewählt. Helfer ohne Anmeldung legst du unten an.')]))),
      k.foldCard('pp-namen', el('h3', { text: T('Namen auf der Pinnwand') }), nmode === 'nick' ? T('Nur Nicknamen') : T('Vor- und Nachname, z. B. „Anna Al.“'), { open: false }, nameSel,
        eitherOr('namen', ...swapIf(nmode === 'nick', [T('Vor- und Nachname'), T('Auf der Pinnwand steht der Vorname mit den ersten zwei Buchstaben des Nachnamens („Anna Al.“), bei Gleichstand drei („Anna Alb.“). Wieder anmelden geht mit Vor- und Nachnamen und der PIN.')], [T('Nur Nicknamen'), T('Wer sich einträgt, gibt nur einen Nickname (bis 12 Zeichen) ein; in der Anmeldung ist der Nickname Pflicht. Vor- und Nachname stehen nirgends auf der Pinnwand.')]))),
      el('div', { class: 'reg-tools' }, search, personNew ? null : el('button', { class: 'btn btn-primary', type: 'button', id: 'pp-neu', onclick: () => { personNew = true; rerender(); nn.isConnected || document.querySelector('.pp-new input')?.focus(); } }, ico('plus'), ' ', T('Person anlegen')),
        btn(T('Neu laden'), 'btn-ghost btn-sm', () => { people = null; peopleSay = true; rerender(); })),
      personNew ? el('div', { class: 'card vw-sec pp-new' }, el('div', { class: 'card-h' }, el('h3', { text: T('Person anlegen') }), btn(T('Abbrechen'), 'btn-ghost btn-sm', () => { personNew = false; rerender(); })),
        help(full ? T('Für Helfer, Gäste oder Leute ohne Anmeldung. Auf der Pinnwand steht dann z. B. „Helga Ha.“. Sie melden sich mit Vor- und Nachnamen und der PIN an. Sag ihnen die PIN persönlich.')
          : tf('Für Helfer, Gäste oder Leute ohne Anmeldung. Sie melden sich mit diesem {*} und der PIN an. Sag ihnen beides persönlich.', nmode === 'nick' ? T('Nickname') : T('Namen'))),
        full ? el('div', { class: 'cols' }, field(T('Vorname'), nn), field(T('Nachname'), nnl)) : null,
        full ? field(T('Nickname'), nnk, T('Steht in Klammern hinter dem Namen.'), 'optional') : el('div', { class: 'cols' }, field(nmode === 'nick' ? T('Nickname') : T('Name'), nn), nmode === 'nick' ? null : field(T('Nickname'), nnk, null, 'optional')),
        field('PIN', el('div', { class: 'linkrow' }, npin, create), T('4 Ziffern, nicht zu leicht zu erraten.'))) : null,
      el('div', { class: 'stat' }, el('span', { text: plural(people.length, 'Name', 'Namen') }), el('span', { text: tf('{*} mit Konto', withAcc) }), el('span', { text: tf('{*} mit PIN', withPin) })),
      el('div', { class: 'types' }, rows.length ? rows : help(people.length ? T('Kein Name passt zur Suche.') : T('Noch niemand auf der Pinnwand eingetragen.'))));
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
    qp = { ...qp, builtins: r.builtins, custom: r.custom, stamp: r.stamp }; toast(msg || T('Gespeichert. Die Pinnwand zeigt es sofort.')); rerender();
  }
  const durName = m => m % 60 ? (m >= 60 ? tf('{*},5 Std.', Math.floor(m / 60)) : T('30 Min.')) : (m / 60) + (m === 60 ? T(' Std.') : T(' Std.'));
  function secQuick() {
    if (!qp) { if (qpErr) return failed(qpErr, () => loadQp(true)); loadQp(); return el('p', { class: 'help', text: T('Lädt …') }); }
    const toggle = (key) => { const i = el('input', { type: 'checkbox', role: 'switch', 'aria-label': T(qp.builtinInfo[key].title), checked: qp.builtins[key] ? true : null,
      onchange: async () => { try { await saveQp({ builtins: { ...qp.builtins, [key]: i.checked }, custom: qp.custom }, i.checked ? tf('„{*}“ steht in der Schnellauswahl.', T(qp.builtinInfo[key].title)) : tf('„{*}“ ausgeblendet.', T(qp.builtinInfo[key].title))); } catch (e) { toast(e.message, 6000); rerender(); } } });
      const b = qp.builtinInfo[key];
      return el('label', { class: 'switch' }, el('span', null, el('b', { text: b.icon + ' ' + T(b.title) }), el('small', { text: (b.label ? tf('Knopf „{*}“ · ', T(b.label)) : '') + T(b.hint) + (b.description ? ' – „' + T(b.description) + '“' : '') })), i); };
    const rows = qp.custom.map((p, i) => el('div', { class: 'type' },
      el('div', { class: 'type-h' },
        el('div', { class: 'grow' }, el('b', { translate: 'no', text: p.icon + ' ' + p.title }), el('small', { text: durName(p.durationMin) + ' · ' + plural(p.maxPlayers, 'Platz', 'Plätze') + ' · ' + (p.hostPlays ? T('Ersteller spielt mit') : T('Ersteller spielt nicht mit')) + (p.description ? ' · „' + p.description + '“' : '') })),
        el('div', { class: 'actions' },
          i > 0 ? btn('↑', 'btn-ghost btn-sm', () => { const c = qp.custom.slice(); [c[i - 1], c[i]] = [c[i], c[i - 1]]; saveQp({ builtins: qp.builtins, custom: c }, T('Reihenfolge gespeichert.')).catch(e => toast(e.message, 6000)); }, { 'aria-label': T('Nach oben') }) : null,
          btn(T('Bearbeiten'), 'btn-ghost btn-sm', () => { qpEdit = { index: i, ...JSON.parse(JSON.stringify(p)) }; rerender(); }),
          btn(T('Löschen'), 'btn-ghost btn-sm danger-link', () => { if (!confirm(tf('„{*}“ aus der Schnellauswahl löschen? Schon eröffnete Tische bleiben.', p.title))) return;
            saveQp({ builtins: qp.builtins, custom: qp.custom.filter((_, j) => j !== i) }, T('Gelöscht.')).catch(e => toast(e.message, 6000)); }))),
      qpEdit && qpEdit.index === i ? qpForm() : null));
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec' }, el('h3', { text: T('Eingebaute Spiele') }),
        help(T('Beim „Tisch eröffnen“ stehen diese Knöpfe über dem Spielnamen. Ein Tipp füllt Titel und Standardwerte aus; alles lässt sich danach noch ändern.')),
        toggle('quiz'), toggle('botc'), toggle('filler'), toggle('werwolf')),
      el('div', { class: 'card vw-sec' }, el('h3', { text: T('Eigene Spiele für diese Con') }),
        help(tf('Z. B. ein Turnier, eine feste Demo-Runde oder ein Lieblingsspiel der Con: mit Symbol, Dauer, Plätzen, Beschreibung und ob der Ersteller mitspielt. Bis zu {*} eigene Spiele. Gilt nur für diese Con. „Neue Con aus Vorlage“ übernimmt die Liste.', qp.maxCustom)),
        el('div', { class: 'types' }, rows.length ? rows : help(T('Noch keine eigenen Spiele.'))),
        qpEdit && qpEdit.index === -1 ? qpForm() : qp.custom.length < qp.maxCustom ? el('div', { class: 'actions' }, btn(T('+ Eigenes Spiel hinzufügen'), 'btn-soft', () => { qpEdit = { index: -1, title: '', icon: '🎲', durationMin: 120, maxPlayers: 4, description: '', hostPlays: true }; rerender(); })) : null));
  }
  function qpForm() {
    const d = qpEdit;
    const title = el('input', { type: 'text', maxlength: 60, value: d.title, placeholder: T('z. B. Turnier: Carcassonne'), 'aria-label': T('Titel'), oninput: e => { d.title = e.target.value; } });
    const icons = el('div', { class: 'icon-pick', role: 'radiogroup', 'aria-label': T('Symbol') }, qp.icons.map(ic => el('button', { type: 'button', class: 'icon-btn', role: 'radio', 'aria-checked': String(ic === d.icon), 'aria-label': tf('Symbol {*}', ic),
      onclick: e => { d.icon = ic; e.currentTarget.parentElement.querySelectorAll('.icon-btn').forEach(b => b.setAttribute('aria-checked', String(b === e.currentTarget))); } }, ic)));
    const dur = el('select', { 'aria-label': T('Dauer'), onchange: e => { d.durationMin = Number(e.target.value); } },
      Array.from({ length: 10 }, (_, i) => (i + 1) * 30).map(m => el('option', { value: m, selected: m === d.durationMin ? true : null, text: durName(m) })));
    const max = el('input', { type: 'number', min: 1, max: qp.maxPlayers, value: d.maxPlayers, inputmode: 'numeric', 'aria-label': T('Plätze'), oninput: e => { d.maxPlayers = Number(e.target.value); } });
    const desc = el('textarea', { maxlength: 1500, rows: 2, placeholder: T('z. B. Regeln werden erklärt, Einsteiger willkommen.'), 'aria-label': T('Beschreibung'), oninput: e => { d.description = e.target.value; } });
    desc.value = d.description || '';
    const host = el('input', { type: 'checkbox', role: 'switch', 'aria-label': T('Ersteller spielt mit'), checked: d.hostPlays ? true : null, onchange: e => { d.hostPlays = e.target.checked; } });
    const save = btn(T('Speichern'), 'btn-primary', () => busy(save, async () => {
      if (!d.title.trim()) { title.focus(); throw new Error(T('Bitte einen Titel eintragen.')); }
      const item = { id: d.id, title: d.title.trim(), icon: d.icon, durationMin: d.durationMin, maxPlayers: d.maxPlayers, description: d.description.trim(), hostPlays: d.hostPlays };
      const c = qp.custom.slice(); if (d.index === -1) c.push(item); else c[d.index] = item;
      await saveQp({ builtins: qp.builtins, custom: c }, tf('„{*}“ steht in der Schnellauswahl.', item.title)); qpEdit = null; rerender();
    }));
    return el('div', { class: 'type-f' },
      field(T('Symbol'), icons),
      el('div', { class: 'cols' }, field(T('Titel'), title, T('Steht so als Spielname am Tisch.')), field(T('Plätze'), max, tf('Inklusive Ersteller, höchstens {*}.', qp.maxPlayers))),
      el('div', { class: 'cols' }, field(T('Dauer'), dur), el('label', { class: 'switch' }, el('span', null, el('b', { text: T('Ersteller spielt mit') }), el('small', { text: T('Belegt dann gleich einen Platz.') })), host)),
      field(T('Beschreibung'), desc, T('Wird als „Hinweise zur Partie“ vorgeschlagen.'), 'optional'),
      el('div', { class: 'actions' }, save, btn(T('Abbrechen'), 'btn-ghost', () => { qpEdit = null; rerender(); })));
  }

  /* ---------- Mitteilungen & Essenszeiten ---------- */
  const MEALTIMES = [['fruehstueck', T('Frühstück')], ['mittag', T('Mittagessen')], ['abend', T('Abendessen')]];
  const MEAL_MODES = [['kochen', T('Wir kochen gemeinsam')], ['bestellen', T('Wird bestellt')], ['selbst', T('Jeder für sich')]];
  const openMealDetails = new Set();
  /** Von–bis: halbe oder vertauschte Angaben nicht speichern (nur bei Mahlzeiten, die es gibt). */
  function spanProblems(dr) {
    const out = [];
    if (dr.timeMode === 'span') for (const { date: d } of board.con.days) for (const [m, label] of MEALTIMES) {
      const e = ((dr.plan || dr.planDefault || {})[d] || []).includes(m) ? spanError(dr.essen[d]?.[m]) : '';
      if (e) out.push({ key: 'span:' + d + ':' + m, at: 'essensplan', text: e === 'from' ? '{*}: Bitte auch den Beginn eintragen.' : '{*}: Das Ende muss nach dem Beginn liegen.' /* i18n-ok: Anzeige über say() */, args: [label + ', ' + dayLong(d)] });
    }
    return out;
  }
  const essenForm = {
    draft: null, saved: '', label: T('Essen'),
    // essen: Zeiten je Tag und Mahlzeit; plan: angebotene Mahlzeiten je Tag (null = alle an allen Tagen)
    reset() { if (!board) return; const ck = board.infos.cooking || {};
      this.draft = JSON.parse(JSON.stringify({ essen: board.infos.essen || {}, plan: board.infos.planSaved === false ? null : board.infos.plan || null, planDefault: board.infos.plan || null, menu: board.infos.menu || {}, timeMode: board.infos.timeMode || 'point', selfCater: !!ck.selfCater, modes: ck.modes || {}, notes: ck.notes || {} })); this.saved = JSON.stringify(this.draft); },
    dirty() { return !!this.draft && JSON.stringify(this.draft) !== this.saved; },
    problems() { return spanProblems(this.draft); },
    async save() { const r = await api('orga/meals', { ...this.draft, stamp: board.con.mealStamp }); board.con.mealStamp = r.stamp; board.infos = { ...board.infos, ...r, cooking: { ...(board.infos.cooking || {}), selfCater: r.selfCater, modes: r.modes, notes: r.notes } }; this.reset(); kitchenData = null; cooking = null; k.notes(r.warnings); },
    discard() { this.reset(); },
  };
  k.addForm(essenForm);
  let msgDraft = '', msgKind = 'info'; // 'info' = nur informieren, 'meal' = mit Rückfrage zum Essen
  function secInfos() {
    const wait = need(); if (wait) return wait;
    const food = !!k.mods().essen; // ohne Modul „Essen“ gibt es nur die einfache Mitteilung
    if (food && !polls && !pollsErr) loadPolls();
    if (food && polls && mpView) {
      if (mpView.report) return pollReport(mpView);
      mpView.node = mpView.node || pollForm(mpView.edit);
      return el('div', { class: 'vw-sec' }, el('div', { class: 'actions' }, btn(T('‹ Zurück zur Liste'), 'btn-ghost btn-sm', () => { mpView = null; rerender(); })), mpView.node);
    }
    const msgs = board.infos.meldungen || [], asks = (food && polls) || [], on = asks.filter(p => p.active), off = asks.filter(p => !p.active);
    const ta = input({ multi: true, max: 600, rows: 3, value: msgDraft, ph: T('Neue Mitteilung an alle (z. B. „Frühstück heute erst ab 9 Uhr“)'), label: T('Neue Mitteilung') });
    ta.addEventListener('input', () => { msgDraft = ta.value; });
    const post = btn(T('Mitteilung veröffentlichen'), 'btn-primary', () => busy(post, async () => {
      if (!ta.value.trim()) { ta.focus(); throw new Error(T('Bitte einen Text eingeben.')); }
      if (!confirm(T('Mitteilung jetzt veröffentlichen? Alle sehen sie auf der Pinnwand, und wer Benachrichtigungen eingeschaltet hat, bekommt sie aufs Handy.'))) return;
      board.infos = await api('orga/messages', { text: ta.value }); msgDraft = ''; rerender(); toast(T('Mitteilung ist für alle sichtbar.'));
    }));
    // Bestehende Mitteilungen in Gold mit Megafon – so sehen sie auch auf der Pinnwand aus
    const list = msgs.map(m => el('li', { class: 'mitt' }, el('span', { class: 'mitt-ic' }, ico('📣')),
      el('div', { class: 'mitt-t' }, el('p', { translate: 'no', text: m.text }), el('small', { text: tf('Seit {*} Uhr für alle sichtbar', whenTxt(m.atMs)) })),
        el('button', { class: 'x-btn', type: 'button', 'aria-label': T('Mitteilung löschen'), onclick: async e => {
          if (!confirm(tf('Mitteilung löschen?\n\n„{*}“\n\nSie verschwindet für alle.', m.text.slice(0, 120) + (m.text.length > 120 ? '…' : '')))) return;
          await busy(e.currentTarget, async () => { board.infos = await api('orga/messages/delete', { id: m.id }); rerender(); toast(T('Mitteilung gelöscht.')); });
        } }, '✕')));
    const count = msgs.length + on.length;
    let fresh;
    if (food && msgKind === 'meal') fresh = polls ? (newForm = newForm || pollForm(null)) : pollsErr ? failed(pollsErr, loadPolls) : el('p', { class: 'help', text: T('Lädt …') });
    else fresh = [help(T('Alle sehen auf der Pinnwand einen Hinweis, bis sie die Mitteilung geöffnet haben; wer Benachrichtigungen eingeschaltet hat, bekommt sie aufs Handy. Sie bleibt sichtbar, bis du sie löschst. Essenszeiten stehen im Essensplan.')),
      ta, el('div', { class: 'actions' }, post)];
    const choose = !food ? null : el('div', { class: 'seg', role: 'radiogroup', 'aria-label': T('Art der Mitteilung') }, [['info', T('Nur informieren')], ['meal', T('Mit Rückfrage zum Essen')]].map(([v, t]) =>
      el('label', null, el('input', { type: 'radio', name: 'msg-kind', value: v, checked: msgKind === v, onchange: () => { msgKind = v; rerender(); } }), t)));
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec' },
        el('h3', { text: count ? tf('Aktuell auf der Pinnwand ({*})', count) : T('Aktuell auf der Pinnwand') }),
        msgs.length ? el('ul', { class: 'mitts' }, list) : null,
        on.length ? el('div', { class: 'types' }, on.map(pollItem)) : null,
        food && !polls ? (pollsErr ? failed(pollsErr, loadPolls) : el('p', { class: 'help', text: T('Lädt …') })) : null,
        count || (food && !polls) ? null : help(T('Zurzeit keine Mitteilungen.'))),
      off.length ? el('div', { class: 'card vw-sec' }, el('h3', { text: T('Ausgeschaltete Rückfragen') }), el('div', { class: 'types' }, off.map(pollItem))) : null,
      el('div', { class: 'card vw-sec', id: 'mitt-neu' }, el('h3', { text: T('Neue Mitteilung') }), choose, fresh));
  }

  /** Programm: Veranstaltungen der Orga (Infos, „Mein Plan“, Kalender-Abo). */
  let progEdit = null; // Entwurf { id?, title, day, from, to, room, note }
  function secProgramme() {
    const wait = need(); if (wait) return wait;
    const items = (board.infos && board.infos.programm) || [], days = board.con.days.map(d => d.date);
    const clock = ms => new Date(ms).toLocaleTimeString('de-DE', { timeZone: tz(), hour: '2-digit', minute: '2-digit' });
    const blank = () => ({ title: '', day: days.includes(today()) ? today() : days[0], from: '', to: '', room: '', note: '' });
    const d = progEdit || blank(); // Entwurf bleibt beim Neuzeichnen erhalten; ohne Entwurf ist das Formular zu
    const openForm = draft => { progEdit = draft; rerender(); setTimeout(() => { const f = document.getElementById('prog-form'); if (f) { f.scrollIntoView({ block: 'center', behavior: window.CV.scrollBehavior() }); f.querySelector('input').focus({ preventScroll: true }); } }, 0); };
    const title = input({ max: 80, value: d.title, ph: T('z. B. Kneipenquiz, Turnier, Begrüßung'), label: T('Titel') });
    const day = el('select', { 'aria-label': T('Tag') }, days.map(x => el('option', { value: x, text: dayLong(x), selected: x === d.day })));
    const from = input({ type: 'time', value: d.from, label: T('Beginn') }), to = input({ type: 'time', value: d.to, label: T('Ende') });
    const room = input({ max: 60, value: d.room, ph: T('z. B. Saal'), label: T('Raum') });
    const dl = el('datalist', { id: 'prog-rooms' }, (board.rooms || []).map(r => el('option', { value: r.name })));
    room.setAttribute('list', 'prog-rooms');
    const note = input({ max: 200, value: d.note, ph: T('z. B. Anmeldung am Orga-Tisch'), label: T('Hinweis') });
    [['title', title], ['day', day], ['from', from], ['to', to], ['room', room], ['note', note]].forEach(([k2, i]) => i.addEventListener('input', () => { d[k2] = i.value; }));
    const save = btn(d.id ? T('Änderung speichern') : T('Programmpunkt anlegen'), 'btn-primary', () => !title.value.trim() ? needField(title, T('Bitte einen Titel eingeben.')) : !from.value ? needField(from, T('Bitte eine Uhrzeit für den Beginn eingeben (z. B. 19:00).')) : busy(save, async () => {
      const r = await api('orga/programm', { id: d.id || '', title: title.value, day: day.value, from: from.value, to: to.value, room: room.value, note: note.value });
      board.infos.programm = r.programme; progEdit = null; rerender(); toast(d.id ? T('Programmpunkt geändert.') : T('Programmpunkt angelegt. Er steht in den Infos und im Plan aller.'));
    }));
    const cancel = btn(T('Abbrechen'), 'btn-ghost', () => { progEdit = null; rerender(); });
    // Je Tag eine Überschrift, darunter die Punkte als Zeilen in der Con-Farbe – wie die Programm-Zeilen auf der Pinnwand
    const rows = days.filter(x => items.some(p => p.day === x)).map(x => el('section', { class: 'prog-day' }, el('h4', { text: dayLong(x) }),
      el('ul', { class: 'progs' }, items.filter(p => p.day === x).map(p => el('li', { class: 'prog-r' },
        el('b', { class: 'prog-z', text: p.point ? clock(p.startMs) : clock(p.startMs) + '–' + clock(p.endMs) }),
        el('div', { class: 'prog-t' }, el('b', { class: 'notranslate', translate: 'no', text: p.title }),
          p.room || p.note ? el('small', { class: 'notranslate', translate: 'no', text: [p.room, p.note].filter(Boolean).join(' · ') }) : null),
        el('div', { class: 'prog-b' },
          el('button', { class: 'btn btn-ghost btn-sm', type: 'button', 'aria-label': tf('{*} ändern', p.title), onclick: () => openForm({ id: p.id, title: p.title, day: p.day, from: clock(p.startMs), to: p.point ? '' : clock(p.endMs), room: p.room, note: p.note }) }, T('Ändern')),
          el('button', { class: 'x-btn', type: 'button', 'aria-label': tf('{*} löschen', p.title), onclick: async e => {
            if (!confirm(tf('Programmpunkt löschen?\n\n„{*}“\n\nEr verschwindet aus den Infos und aus allen Plänen.', p.title))) return;
            await busy(e.currentTarget, async () => { board.infos.programm = (await api('orga/programm/delete', { id: p.id })).programme; if (progEdit && progEdit.id === p.id) progEdit = null; rerender(); toast(T('Programmpunkt gelöscht.')); });
          } }, '✕')))))));
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec' },
        el('div', { class: 'card-h' }, el('h3', { text: T('Programm der Con') }), progEdit ? null : btn(T('+ Programmpunkt'), 'btn-primary', () => openForm(blank()), { id: 'prog-neu' })),
        help(T('Veranstaltungen für alle, z. B. Begrüßung, Turnier oder Kneipenquiz. Sie stehen auf der Pinnwand unter „Infos“, in „Mein Plan“ jeder Person und in ihrem Kalender-Abo. Neue Cons aus einer Vorlage übernehmen sie (mit verschobenen Tagen).')),
        rows.length ? el('div', { class: 'prog-days' }, rows) : help(T('Noch keine Programmpunkte.'))),
      !progEdit ? null : el('div', { class: 'card vw-sec', id: 'prog-form' },
        el('h3', { text: d.id ? T('Programmpunkt ändern') : T('Neuer Programmpunkt') }),
        field(T('Titel'), title), field(T('Tag'), day),
        el('div', { class: 'cols' }, field(T('Beginn'), from), field(T('Ende (leer = nur Beginn)'), to)),
        help(T('Endet er nach Mitternacht, einfach die Uhrzeit eintragen (z. B. 01:00). Das zählt dann zum nächsten Morgen.')),
        field(T('Raum (optional)'), room), dl, field(T('Hinweis (optional)'), note),
        el('div', { class: 'actions' }, save, cancel)));
  }

  /** Essensplan: welche Mahlzeiten es an welchem Tag gibt, mit Zeiten (Infos der Pinnwand, Küche). */
  function secPlan() {
    const wait = need(); if (wait) return wait;
    const dr = essenForm.draft, ed = dr.essen, days = board.con.days.map(x => x.date);
    // Was es gibt: je Ernährungsform, die die Anmeldung anbietet (ohne Angebot nur ein Feld)
    const rs = k.regSettings(), diets = [['normal' /* i18n-ok: Datenwert */, rs && rs.meals && (rs.meals.veg || rs.meals.vegan) ? T('Normal') : T('Gericht')]]
      .concat(rs && rs.meals && rs.meals.veg ? [['veg', T('Vegetarisch')]] : [], rs && rs.meals && rs.meals.vegan ? [['vegan' /* i18n-ok: Datenwert */, T('Vegan')]] : []);
    const on = (d, m) => ((dr.plan || dr.planDefault || {})[d] || []).includes(m);
    const toggle = (d, m, v) => {
      if (!dr.plan) dr.plan = JSON.parse(JSON.stringify(dr.planDefault || {})); // erster Haken: Plan anlegen
      const cur = new Set(dr.plan[d] || []); v ? cur.add(m) : cur.delete(m);
      dr.plan[d] = MEALTIMES.map(([mm]) => mm).filter(mm => cur.has(mm));
      k.changed();
    };
    /** Zwei Zeitfelder „von … bis …“. Älterer Text, der keine Uhrzeit ist, bleibt sichtbar, bis eine Zeit eingetragen wird. */
    function spanFields(get, set, context, rule) {
      const start = splitSpan(get()), old = start ? null : el('small', { class: 'help', text: tf('Bisher: „{*}“', get()) });
      const write = () => { old?.remove(); set(joinSpan(from.value, to.value)); mark(); };
      const from = k.text(() => start?.from || '', write, { type: 'time' }), to = k.text(() => start?.to || '', write, { type: 'time' });
      const mark = () => { const e = spanError(joinSpan(from.value, to.value)); [[from, e === 'from'], [to, e === 'order']].forEach(([i, bad]) => { bad ? i.setAttribute('aria-invalid', 'true') : i.removeAttribute('aria-invalid'); }); };
      from.setAttribute('aria-label', tf('Beginn: {*}', context)); to.setAttribute('aria-label', tf('Ende: {*}', context)); mark();
      return el('div', { class: 'meal-plan-time is-span err-box', 'data-rule': rule, role: 'group', 'aria-label': tf('Von–bis: {*}', context) }, from, el('span', { 'aria-hidden': 'true', text: T('bis') }), to, old);
    }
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
        preview.textContent = note || (n ? plural(n, 'Gericht', 'Gerichte') : hasNoteField() ? T('+ Hinweis oder Gericht') : T('+ Gericht hinzufügen'));
      }
      const panelId = 'meal-plan-details-' + key;
      const panel = el('div', { class: 'meal-plan-fields', id: panelId, hidden: !openMealDetails.has(key) });
      function renderFields() {
        panel.replaceChildren(...[
          hasNoteField() ? el('label', { class: 'meal-plan-note' }, el('span', { text: T('Hinweis (optional)') }),
            k.text(getNote, v => { (dr.notes[d] ||= {})[m] = v; refreshPreview(); }, { max: 160, ph: modeOf() === 'bestellen' ? T('z. B. Pizza bis 18 Uhr') : T('z. B. Küche ab 17 Uhr frei') })) : null,
          ...diets.map(([k2, diet]) => el('label', null, el('span', { text: diet }),
            k.text(() => getMenu(k2), v => { ((dr.menu[d] ||= {})[m] ||= {})[k2] = v; refreshPreview(); }, { max: 120, ph: T('Was gibt es? (optional)') }))),
        ].filter(Boolean));
        refreshPreview();
      }
      const details = el('button', { type: 'button', class: 'meal-plan-details', 'aria-controls': panelId, 'aria-expanded': String(!panel.hidden),
        onclick: () => {
          panel.hidden = !panel.hidden;
          if (panel.hidden) openMealDetails.delete(key); else openMealDetails.add(key);
          details.setAttribute('aria-expanded', String(!panel.hidden));
        } }, el('span', { class: 'meal-plan-sr', text: tf('Details für {*}: ', context) }), preview, el('span', { class: 'meal-plan-chevron', 'aria-hidden': 'true', text: '›' }));
      const span = dr.timeMode === 'span';
      const get = () => ed[d]?.[m] || '', set = v => { (ed[d] ||= {})[m] = v; };
      const time = span ? spanFields(get, set, context, 'span:' + d + ':' + m) : k.text(get, set, { max: 60, ph: '12:30' });
      if (!span) { time.className = 'meal-plan-time'; time.setAttribute('aria-label', tf('Uhrzeit: {*}', context)); }
      const mode = dr.selfCater ? el('select', { class: 'meal-plan-mode', 'aria-label': tf('Art: {*}', context),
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
        k.sw(T('Selbstversorger-Con'), k.onOff(!!dr.selfCater,
          T('Teilnehmende kochen selbst. Je Mahlzeit wählst du unten „Wir kochen gemeinsam“, „Wird bestellt“ oder „Jeder für sich“. In den Rückfragen zum Essen tragen sich alle mit „Ich koche mit: Was?“ bzw. „Ich bestelle mit: Was?“ ein; unter Essen › Kochen & Einkaufen stehen Köche, Kochteams, Bestellungen, Rezepte und die Einkaufsliste.'),
          T('Die Küche kocht (oder es gibt kein Essen über die Con).')), () => !!dr.selfCater, v => { dr.selfCater = v; })),
      el('div', { class: 'card vw-sec' },
        el('h3', { text: T('Essen: Mahlzeiten und Zeiten') }),
        help(T('Nur angehakte Mahlzeiten stehen auf der Pinnwand und zählen in der Küche. Ohne Uhrzeit steht dort „noch offen“. Hinweis und Gerichte kannst du je Mahlzeit aufklappen und nach Bedarf ergänzen.')),
        el('div', { class: 'f' }, el('span', { class: 'lbl', id: 'meal-time-lbl', text: T('Essen gibt es') }),
          el('div', { class: 'seg', role: 'radiogroup', 'aria-labelledby': 'meal-time-lbl' }, [['point', T('zu einer Uhrzeit')], ['span', T('in einem Zeitraum')]].map(([v, t]) =>
            el('label', null, el('input', { type: 'radio', name: 'meal-time-mode', value: v, checked: (dr.timeMode || 'point') === v, onchange: () => { dr.timeMode = v; k.changed(); } }), t))),
          help(dr.timeMode === 'span' ? T('Trag Beginn und Ende ein, zum Beispiel 12:00 bis 13:30. In „Mein Plan“ und im Kalender steht die Mahlzeit dann von–bis.')
            : T('Zum Beispiel „12:30“. In „Mein Plan“ und im Kalender steht nur die Uhrzeit, ohne Ende.'))),
        el('div', { class: 'meal-plan-days' + (dr.selfCater ? ' self-cater' : '') + (dr.timeMode === 'span' ? ' span-times' : '') }, cards),
        dr.plan ? null : help(T('Noch kein Plan gespeichert: Zurzeit gelten alle Mahlzeiten zwischen Beginn und Ende der Con, wie hier angehakt.'))),
      askHint(),
      dietHint());
  }

  /** Admins: Die Fragen zum Essen stehen nicht im Essensplan, sondern bei der Verpflegung und unter „Mitteilungen“. */
  function askHint() {
    const reg = k.mods().anmeldung, pin = k.mods().pinnwand;
    if (!k.isAdmin() || !(reg || pin)) return null;
    return el('div', { class: 'card vw-sec' },
      reg ? help(T('Isst bei einzelnen Mahlzeiten nicht jeder mit? Bei der Verpflegung legst du fest, wonach die Anmeldung zusätzlich fragt.')) : null,
      pin ? help(T('Rückfragen während der Con stellst du unter „Mitteilungen“.')) : null,
      el('div', { class: 'actions' }, reg ? el('a', { class: 'btn btn-soft btn-sm', href: '#essen' }, k.mods().zahlung === false ? T('Verpflegung …') : T('Verpflegung & Preise …')) : null,
        pin ? el('a', { class: 'btn btn-soft btn-sm', href: '#infos' }, T('Mitteilungen …')) : null));
  }

  /* ---------- Selbstversorger: Kochen & Einkaufen ---------- */
  let cooking = null, cookingReq = null, cookingErr = '', recEdit = null, teamFor = null, pickFor = null;
  function loadCooking() {
    if (cookingReq) return;
    cookingErr = '';
    cookingReq = api('orga/kochen').then(r => { cooking = r; }).catch(e => { cookingErr = e.message; }).finally(() => { cookingReq = null; rerender(); });
  }
  function cookTeamForm(x, reload) {
    const picked = new Set(), picker = el('div', { class: 'cook-team-picker' });
    const count = el('small', { class: 'help', 'aria-live': 'polite' });
    const norm = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('de-DE');
    function showPeople(people) {
      if (!people.length) { picker.replaceChildren(help(T('Noch keine bestätigten Teilnehmenden. Freitext ist trotzdem möglich.'))); return; }
      const search = input({ type: 'search', label: T('Teilnehmende suchen'), ph: T('Name oder Nickname suchen') });
      const list = el('div', { class: 'cook-team-options' });
      const refreshCount = () => { count.textContent = tf('{*} ausgewählt', picked.size); };
      function filter() {
        const terms = norm(search.value.trim()).split(/\s+/);
        const matches = people.filter(p => terms.every(t => norm(p.name).includes(t)));
        list.replaceChildren(...(matches.length ? matches.map(p => el('label', null,
          el('input', { type: 'checkbox', checked: picked.has(p.id), onchange: e => {
            if (e.target.checked) picked.add(p.id); else picked.delete(p.id);
            refreshCount();
          } }), p.name)) : [help(T('Keine passenden Namen.'))]));
        list.scrollTop = 0;
      }
      search.addEventListener('input', filter);
      filter(); refreshCount();
      picker.replaceChildren(search, count, list);
    }
    function load() {
      picker.replaceChildren(help(T('Teilnehmende werden geladen …')));
      api('orga/kochen/team-personen').then(r => showPeople(r.people)).catch(e => {
        picker.replaceChildren(help(tf('Teilnehmende konnten nicht geladen werden: {*}', e.message)), btn(T('Erneut laden'), 'btn-ghost btn-sm', load));
      });
    }
    const nm = input({ max: 80, ph: T('z. B. Team Nudel oder Helfer ohne Anmeldung') });
    const tx = input({ max: 120, ph: T('Was wird gekocht?') });
    const ok = btn(T('Eintragen'), 'btn-primary btn-sm', () => busy(ok, async () => {
      await api('orga/kochen/eintrag', { day: x.day, meal: x.meal, kind: 'kochen', personIds: [...picked], name: nm.value.trim(), text: tx.value.trim() });
      teamFor = null; reload(); toast(T('Kochteam eingetragen.'));
    }));
    load();
    return el('div', { class: 'cook-team-form' },
      el('fieldset', { class: 'cook-team-fieldset' }, el('legend', { text: T('Bestätigte Teilnehmende auswählen') }), picker),
      el('div', { class: 'cols' }, field(T('Teamname oder weitere Namen'), nm, null, 'optional'), field(T('Gericht'), tx, null, 'optional')),
      help(T('Ausgewählte Personen erscheinen auf der Pinnwand mit ihrem Pinnwand-Namen, Nickname oder Kurznamen. Der Freitext ist dort ebenfalls sichtbar.')),
      el('div', { class: 'actions' }, btn(T('Abbrechen'), 'btn-ghost btn-sm', () => { teamFor = null; rerender(); }), ok));
  }
  function secCooking() {
    const wait = need(); if (wait) return wait;
    if (!cooking) { if (cookingErr) return failed(cookingErr, loadCooking); loadCooking(); return el('p', { class: 'help', text: T('Lädt …') }); }
    if (!kitchenData) { if (kitchenErr) return failed(kitchenErr, loadKitchen); loadKitchen(); return el('p', { class: 'help', text: T('Lädt …') }); }
    if (!cooking.selfCater) return el('div', { class: 'card vw-sec' }, help(T('Für Selbstversorger-Cons: wer kocht wann was, Kochteams, Bestellungen, Rezepte und Einkaufsliste. Einschalten unter Essen › Essensplan › „Selbstversorger-Con“.')),
      el('div', { class: 'actions' }, el('a', { class: 'btn btn-soft', href: '#essensplan' }, T('Zum Essensplan'))));
    if (recEdit) return recipeForm(recEdit);
    const reload = () => { cooking = null; kitchenData = null; rerender(); };
    const del = (id, what) => async e => { if (!confirm(tf('{*} entfernen?', what))) return; await busy(e.currentTarget, async () => { await api('orga/kochen/eintrag-loeschen', { id }); reload(); toast(T('Entfernt.')); }); };
    const card = x => {
      const n = eaters(x.day, x.meal, 'alle'), d = kitchenData.days.find(q => q.date === x.day), c = d && d.meals.find(q => q.meal === x.meal);
      const head = el('div', { class: 'type-h' }, el('span', { class: 'grow' }, el('b', { text: slotTitle(x) }),
        el('small', { text: { kochen: T('Wir kochen gemeinsam'), bestellen: T('Wird bestellt'), selbst: T('Jeder für sich') }[x.mode] + ' · ' + n + (n === 1 ? T(' isst mit') : T(' essen mit')) + (c && (c.veg || c.vegan) ? ' (' + [c.veg ? tf('{*} veg.', c.veg) : '', c.vegan ? tf('{*} vegan', c.vegan) : ''].filter(Boolean).join(', ') + ')' : '') + (x.note ? ' · ' + x.note : '') })));
      if (x.mode === 'selbst') return el('div', { class: 'type' }, head);
      const body = [];
      if (x.mode === 'kochen') {
        body.push(el('b', { text: T('Wer kocht') }), x.cooks.length ? el('div', { class: 'persons' }, x.cooks.map(k2 => el('div', { class: 'occ-row' },
          el('span', null, k2.team ? mitIco(T('👥 Kochteam: ')) : null, k2.team ? ' ' : null, k2.name + (k2.text ? ' – ' + k2.text : '') + (k2.source === 'r' ? T(' (Anmeldung)') : k2.source === 'p' ? T(' (Pinnwand)') : '')),
          el('button', { class: 'x-btn', type: 'button', 'aria-label': k2.name + ' entfernen', text: '✕', onclick: del(k2.id, '„' + k2.name + '“') })))) : help(T('Noch niemand. Teilnehmende tragen sich in der Rückfrage zum Essen ein („Ich koche mit“), oder du teilst ein Kochteam ein.')));
        const key = x.day + '|' + x.meal;
        if (teamFor === key) body.push(cookTeamForm(x, reload));
        else body.push(el('div', { class: 'actions' }, btn(T('Kochteam einteilen'), 'btn-soft btn-sm', () => { teamFor = key; rerender(); })));
        const recs = cooking.recipes.filter(r => r.day === x.day && r.meal === x.meal);
        body.push(el('b', { text: T('Rezepte und Einkauf') }), ...recs.map(r => { const m = eaters(x.day, x.meal, r.target); return el('div', { class: 'per' },
          el('div', { class: 'per-h' }, el('b', { text: r.title }), el('small', { text: tf('Rezept für {*} → für {*} ({*})', r.base, plural(m, 'Person', 'Personen'), TARGET[r.target]) })),
          el('div', { class: 'help', text: scaled(r, m).map(it => (qtyTxt(it.amount, it.unit) ? qtyTxt(it.amount, it.unit) + ' ' : '') + it.name + (it.pantry ? T(' (Vorrat)') : '')).join(' · ') || T('Noch keine Zutaten.') }),
          r.allergens.length || r.maybe.length ? el('div', { class: 'rl-inline' }, el('small', { text: T('Allergene:') }), LIB.chips(r.allergens, r.maybe)) : null,
          r.steps.length || r.note ? el('details', { class: 'rl-howto' }, el('summary', { text: r.steps.length ? tf('Zubereitung ({*})', pluralT(r.steps.length, 'Schritt', 'Schritte')) : T('Hinweis') }),
            r.steps.length ? el('ol', { class: 'rl-steps' }, r.steps.map(t => el('li', { text: t }))) : null, r.note ? el('p', { class: 'help', text: scaleNote(r.note, r.base, m) }) : null) : null,
          el('div', { class: 'actions' }, btn(T('Bearbeiten'), 'btn-ghost btn-sm', () => { recEdit = { day: x.day, meal: x.meal, r }; rerender(); }),
            btn(T('Löschen'), 'btn-ghost btn-sm danger-link', async e => { if (!confirm(tf('Rezept „{*}“ löschen?', r.title))) return; await busy(e.currentTarget, async () => { await api('orga/kochen/rezept-loeschen', { id: r.id }); reload(); }); }))); }),
          pickFor === key ? LIB.picker(lr => { pickFor = null; recEdit = { day: x.day, meal: x.meal, r: null, from: lr }; rerender(); window.scrollTo({ top: 0 }); }, () => { pickFor = null; rerender(); })
            : el('div', { class: 'actions' }, btn(mitIco(T('📖 Aus der Rezeptsammlung')), 'btn-soft btn-sm', () => { pickFor = key; teamFor = null; rerender(); }),
              btn(T('+ Eigenes Rezept'), 'btn-ghost btn-sm', () => { recEdit = { day: x.day, meal: x.meal, r: null }; rerender(); })));
      } else {
        body.push(el('b', { text: tf('Bestellungen ({*})', x.orders.length) }), x.orders.length ? el('div', { class: 'persons' }, x.orders.map(o => el('div', { class: 'occ-row' },
          el('span', { text: o.name + (o.text ? ': ' + o.text : '') }), el('button', { class: 'x-btn', type: 'button', 'aria-label': o.name + ' entfernen', text: '✕', onclick: del(o.id, tf('Bestellung von „{*}“', o.name)) })))) : help(T('Noch keine Bestellwünsche. Teilnehmende tragen sie in der Rückfrage zum Essen ein („Ich bestelle mit: Was?“).')));
        const key = 'b' + x.day + '|' + x.meal;
        if (teamFor === key) {
          const nm = input({ max: 80, ph: T('Name'), label: T('Name') }), tx = input({ max: 120, ph: T('z. B. Pizza Margherita'), label: T('Bestellung') });
          const ok = btn(T('Eintragen'), 'btn-primary btn-sm', () => busy(ok, async () => { await api('orga/kochen/eintrag', { day: x.day, meal: x.meal, kind: 'bestellen', name: nm.value.trim(), text: tx.value.trim() }); teamFor = null; reload(); }));
          body.push(el('div', { class: 'cols' }, field(T('Name'), nm), field(T('Bestellung'), tx)), el('div', { class: 'actions' }, btn(T('Abbrechen'), 'btn-ghost btn-sm', () => { teamFor = null; rerender(); }), ok));
        } else body.push(el('div', { class: 'actions' }, btn(T('Bestellung von Hand'), 'btn-ghost btn-sm', () => { teamFor = key; rerender(); })));
      }
      return el('div', { class: 'type' }, head, el('div', { class: 'type-f', style: 'display:grid;gap:8px' }, body));
    };
    const L = shoppingLists();
    return el('div', { class: 'vw-sec' },
      help(T('Je Mahlzeit: wer isst mit (Küchenzählung), wer kocht (aus der Rückfrage zum Essen, der Anmeldung oder als von dir eingeteiltes Kochteam), Bestellwünsche und Rezepte. Rezepte nimmst du aus der Rezeptsammlung oder gibst sie für 1–4 Personen ein; die Einkaufsliste rechnet sie auf die Mitessenden hoch (vegetarische Rezepte nur für die Vegetarier usw.). Der Kochplan zum Drucken enthält Mengen, Allergene und Zubereitung.')),
      el('div', { class: 'actions' }, btn(T('Einkaufsliste drucken'), 'btn-primary', printShopping), btn(T('Kochplan & Bestellungen drucken'), 'btn-soft', printCookPlan), btn(T('Neu laden'), 'btn-ghost', reload)),
      el('div', { class: 'types' }, cooking.slots.map(card)),
      el('div', { class: 'card vw-sec' }, el('h3', { text: T('Allgemeine Einkaufsliste') }), help(T('Was nicht zu einer Mahlzeit gehört: Öl, Salz, Gewürze, Kaffee, Spülmittel … (feste Mengen).')),
        ...cooking.recipes.filter(r => !r.day).map(r => el('div', { class: 'per' }, el('div', { class: 'per-h' }, el('b', { text: r.title })),
          el('div', { class: 'help', text: r.items.map(it => (qtyTxt(it.amount, it.unit) ? qtyTxt(it.amount, it.unit) + ' ' : '') + it.name).join(' · ') || T('Noch leer.') }),
          el('div', { class: 'actions' }, btn(T('Bearbeiten'), 'btn-ghost btn-sm', () => { recEdit = { day: '', meal: '', r }; rerender(); }),
            btn(T('Löschen'), 'btn-ghost btn-sm danger-link', async e => { if (!confirm(tf('„{*}“ löschen?', r.title))) return; await busy(e.currentTarget, async () => { await api('orga/kochen/rezept-loeschen', { id: r.id }); reload(); }); })))),
        el('div', { class: 'actions' }, btn(T('+ Liste'), 'btn-soft btn-sm', () => { recEdit = { day: '', meal: '', r: null }; rerender(); }))),
      el('div', { class: 'card vw-sec' }, el('h3', { text: tf('Einkaufsliste gesamt ({*})', L.total.length) }),
        L.total.length ? el('div', { class: 'persons' }, L.total.map(it => el('div', { class: 'occ-row' }, el('span', { text: it.name }), el('b', { text: qtyTxt(it.amount, it.unit) })))) : help(T('Noch keine Rezepte oder Listen.')),
        L.pantry.length ? el('details', { class: 'rl-howto' }, el('summary', { text: tf('Aus dem Vorrat: vorher prüfen ({*})', L.pantry.length) }),
          el('div', { class: 'persons' }, L.pantry.map(it => el('div', { class: 'occ-row' }, el('span', { text: it.name }), el('b', { text: qtyTxt(it.amount, it.unit) }))))) : null));
  }
  /** Rezept bzw. allgemeine Liste bearbeiten: Zutaten mit Menge und Einheit; Rezepte für 1–4 Personen. */
  function recipeForm(v) {
    const general = !v.day, r = v.r || (v.from ? { title: v.from.title, base: v.from.base, target: 'alle', items: v.from.items, steps: v.from.steps, note: v.from.note } : null), isNew = !v.r;
    const title = input({ max: 80, value: r ? r.title : (general ? 'Allgemein' /* i18n-ok: wird so gespeichert */ : ''), ph: general ? T('z. B. Grundvorrat') : T('z. B. Chili sin Carne'), label: T('Name') });
    const base = el('select', { 'aria-label': T('Rezept für') }, [1, 2, 3, 4].map(n => el('option', { value: n, selected: (r ? r.base : 4) === n ? true : null, text: n + (n === 1 ? T(' Person') : T(' Personen')) })));
    const target = el('select', { 'aria-label': T('Für wen') }, Object.entries(TARGET).map(([k2, t]) => el('option', { value: k2, selected: (r ? r.target : 'alle') === k2 ? true : null, text: t })));
    const itemLabel = general ? T('Artikel') : T('Zutat');
    const rows = el('div', { class: 'recipe-rows' });
    const add = btn(general ? T('+ Artikel') : T('+ Zutat'), 'btn-ghost btn-sm', () => addRow().focus());
    const itemField = (kind, label, control) => el('label', { class: 'recipe-' + kind }, el('span', { class: 'recipe-field-label', text: label }), control);
    function addRow(it = { amount: null, unit: 'g', name: '' }) {
      const a = el('input', { type: 'text', inputmode: 'decimal', value: it.amount === null ? '' : String(it.amount).replace('.', ',') });
      const u = el('select', null, cooking.units.map(x => el('option', { value: x, selected: x === it.unit, text: T(x) })));
      const n = el('input', { type: 'text', value: it.name, maxlength: 80, placeholder: general ? T('z. B. Olivenöl') : T('z. B. Nudeln') });
      const row = el('div', { class: 'recipe-item' },
        itemField('name', itemLabel, n),
        el('div', { class: 'recipe-measures' }, itemField('amount', T('Menge'), a), itemField('unit', T('Einheit'), u)),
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
    const steps = el('textarea', { rows: 5, placeholder: T('Ein Schritt pro Zeile (optional)'), 'aria-label': T('Zubereitung') }); steps.value = (r && r.steps || []).join('\n');
    const note = input({ max: 300, value: r ? r.note || '' : '', ph: T('z. B. Dazu passt Reis.'), label: T('Hinweis') });
    const save = btn(T('Speichern'), 'btn-primary', () => busy(save, async () => {
      await api('orga/kochen/rezept', { id: isNew ? undefined : r.id, day: v.day, meal: v.meal, title: title.value.trim(), base: Number(base.value), target: target.value, items: [...rows.children].map(x => x._get()).filter(x => x.name),
        steps: steps.value, note: note.value.trim(), source: v.from ? v.from.id : undefined });
      recEdit = null; cooking = null; rerender(); toast(T('Gespeichert.'));
    }));
    return el('div', { class: 'card vw-sec' },
      el('h3', { text: general ? T('Allgemeine Einkaufsliste') : (v.from ? T('Aus der Sammlung übernehmen') : isNew ? T('Neues Rezept') : T('Rezept bearbeiten')) + ' – ' + dayLong(v.day) + ' · ' + MEALN[v.meal] }),
      v.from ? help(tf('Übernommen aus der Rezeptsammlung: „{*}“. Wähle, für wen gekocht wird; Änderungen hier gelten nur für diese Mahlzeit.', v.from.title)) : null,
      field(T('Name'), title),
      general ? help(T('Feste Mengen. Sie werden nicht hochgerechnet.')) : el('div', { class: 'cols' }, field(T('Rezept für'), base, T('Die Mengen unten gelten für so viele Personen.')), field(T('Für wen kochen?'), target, T('Danach richtet sich die Hochrechnung (z. B. ein vegetarisches Gericht nur für die Vegetarier).'))),
      el('div', { class: 'f recipe-items' }, el('span', { class: 'lbl', text: general ? T('Was einkaufen') : T('Zutaten') }),
        el('div', { class: 'recipe-columns', 'aria-hidden': 'true' }, el('span', { text: itemLabel }), el('span', { text: T('Menge') }), el('span', { text: T('Einheit') })),
        rows, el('div', null, add)),
      general ? null : field(T('Zubereitung'), steps, T('Steht im Kochplan zum Drucken.')),
      general ? null : field(T('Hinweis'), note, T('Steht „Ergibt ca. 8 Stück“ darin, rechnet die App die Zahl auf die Mitessenden um.'), 'optional'),
      el('div', { class: 'actions' }, btn(T('Abbrechen'), 'btn-ghost', () => { recEdit = null; rerender(); }), save));
  }

  /* ---------- Zusätzlich Mahlzeiten abfragen: Ja oder Nein je Mahlzeit bei der Anmeldung (Pflicht) ---------- */
  let sq = null, sqReq = null, sqErr = '', sqEdit = undefined, sqFull = true; // undefined = Liste, null = neue Abfrage, Objekt = bearbeiten
  let sqNode = null; // offenes Formular: bleibt beim Neuzeichnen stehen, damit Eingaben nicht verloren gehen
  function loadSq() {
    if (sqReq) return;
    sqErr = '';
    sqReq = api('orga/essensfragen').then(r => { sq = r.polls; sqFull = r.fullDays; }).catch(e => { sqErr = e.message; }).finally(() => { sqReq = null; rerender(); });
  }
  /** Was die Küche ohne Abfrage zählt, passend zu den Einstellungen der Verpflegung (m, auch noch nicht gespeicherte). */
  const plainCount = m => !m.offered ? T('Die Anmeldung bietet kein Essen an. In der Küche zählt nur, wer hier „Ja“ sagt.')
    : sqFull ? T('Wer mit Essen angemeldet ist, zählt in der Küche an jedem Tag bei allen Mahlzeiten aus dem Essensplan. Passt das für alle, brauchst du hier nichts einzustellen.')
    : T('Die Küche zählt bei dieser Con genau nach An- und Abreise: Wer übernachtet, zählt vom Abendessen am Anreisetag bis zum Frühstück am Abreisetag. Dazu kommt, wer hier „Ja“ sagt.');
  function signupQuestionCard(m) {
    if (!sq) { if (sqErr) return failed(sqErr, loadSq); loadSq(); return el('p', { class: 'help', text: T('Lädt …') }); }
    if (sqEdit !== undefined) return (sqNode = sqNode || sqForm(sqEdit));
    return el('div', { class: 'card vw-sec', id: 'mahlzeiten' },
      el('h3', { text: T('Zusätzlich Mahlzeiten abfragen') }),
      help(plainCount(m)),
      help(T('Isst bei einzelnen Mahlzeiten nicht jeder mit, frag sie hier ab, zum Beispiel das Abendessen am Anreisetag oder das Mittagessen am Abreisetag.')),
      help(T('Alle, die an dem Tag da sind, antworten dann bei der Anmeldung mit Ja oder Nein. Bei „Nein“ rechnet die Küche ohne sie.')),
      sq.length ? el('div', { class: 'types' }, sq.map(q => el('div', { class: 'type' },
        el('div', { class: 'type-h' }, el('span', { class: 'grow' }, el('b', { text: q.active ? T('Wird bei der Anmeldung abgefragt') : T('Ausgeschaltet') }),
          el('small', { text: q.editUntilMs ? tf('änderbar bis {*}', whenTxt(q.editUntilMs)) : T('nach der Anmeldung ändert nur die Orga') }))),
        el('div', { class: 'type-f' },
          el('div', { class: 'persons' }, q.slots.map(x => el('div', { class: 'occ-row' }, el('span', { text: dayTxt(x.day) + ' · ' + MEAL[x.meal] }),
            el('span', { class: 'mq-n' }, el('b', { text: tf('{*} ja · {*} nein', x.yes.length, x.no) }), x.waiting ? el('small', { text: tf('dazu {*} ohne Zusage', x.waiting) }) : null)))),
          q.note ? el('p', { class: 'help', translate: 'no', text: q.note }) : null,
          q.slots.some(x => x.yes.length) ? el('details', { class: 'more' }, el('summary', { text: T('Wer isst mit?') }), q.slots.map(x => el('p', { class: 'help', text: dayTxt(x.day) + ' · ' + MEAL[x.meal] + ': ' + (x.yes.join(', ') || '–') }))) : null,
          el('div', { class: 'actions' },
            btn(T('Bearbeiten'), 'btn-soft btn-sm', () => { sqEdit = q; rerender(); }),
            btn(T('Löschen'), 'btn-ghost btn-sm danger-link', async e => {
              if (!confirm(T('Diese Abfrage löschen?\n\nSie verschwindet aus der Anmeldung. Die Antworten zählen in der Küche nicht mehr.'))) return;
              await busy(e.currentTarget, async () => { await api('orga/mealpolls/' + q.id + '/delete', {}); sq = null; kitchenData = null; rerender(); toast(T('Gelöscht.')); });
            })))))) : null,
      sq.length ? help(sqFull && m.offered ? T('Wer sich schon vor der Abfrage angemeldet hat, wurde nicht gefragt und zählt mit. Die Antwort kannst du unter Teilnehmende › Anmeldungen nachtragen.') : T('Wer sich schon vor der Abfrage angemeldet hat, wurde nicht gefragt. Die Antwort kannst du unter Teilnehmende › Anmeldungen nachtragen.')) : null,
      el('div', { class: 'actions' }, btn(sq.length ? T('Weitere Mahlzeiten abfragen') : T('Mahlzeiten abfragen'), sq.length ? 'btn-soft' : 'btn-primary', () => { sqEdit = null; rerender(); }),
        k.mods().essen ? el('a', { class: 'btn btn-ghost', href: '#essensplan' }, T('Essensplan ansehen')) : null));
  }
  function sqForm(q) {
    const note = input({ max: 300, value: q ? q.note : '', ph: T('z. B. Manche kommen erst spät an oder reisen früher ab.'), label: T('Hinweis') });
    const active = el('input', { type: 'checkbox', role: 'switch', checked: q ? q.active : true });
    const until = input({ type: 'datetime-local', value: q && q.editUntilMs ? localOf(q.editUntilMs) : '', label: T('Änderbar bis') });
    const checks = [], had = (d, m) => !!q && q.slots.some(x => x.day === d && x.meal === m), plan = (board.infos && board.infos.plan) || {};
    // nur Mahlzeiten aus dem Essensplan (und schon abgefragte); „Ganzer Tag“ ist eine einzige Frage für den Tag und schließt einzelne aus
    const mealsOn = d => { const l = Object.keys(MEAL).filter(m => m !== 'ganztag' && ((plan[d] || []).includes(m) || had(d, m))); return l.length > 1 || had(d, 'ganztag') ? ['ganztag', ...l] : l; };
    const days = board.con.days.map(d => d.date).filter(d => mealsOn(d).length).map(d => {
      const mine = mealsOn(d).map(m => { const i = el('input', { type: 'checkbox', checked: had(d, m), onchange: () => { if (i.checked) mine.forEach(x => { if (x !== i && (m === 'ganztag' || x.dataset.meal === 'ganztag')) x.checked = false; }); } }); i.dataset.day = d; i.dataset.meal = m; checks.push(i); return i; });
      return el('fieldset', { class: 'room-box' }, el('legend', { text: dayLong(d) }), el('div', { class: 'checks' }, mine.map(i => el('label', null, i, MEAL[i.dataset.meal]))));
    });
    const save = btn(T('Speichern'), 'btn-primary', () => {
      const slots = checks.filter(i => i.checked).map(i => ({ day: i.dataset.day, meal: i.dataset.meal }));
      const lost = q ? q.slots.filter(x => (x.yes.length || x.no || x.waiting) && !slots.some(s => s.day === x.day && s.meal === x.meal)) : [];
      if (slots.length && lost.length && !confirm(tf('Die Antworten zu diesen Mahlzeiten gehen verloren:\n\n{*}\n\nTrotzdem speichern?', lost.map(x => dayTxt(x.day) + ' · ' + MEAL[x.meal] + ': ' + tf('{*} ja · {*} nein', x.yes.length, x.no) + (x.waiting ? ', ' + tf('dazu {*} ohne Zusage', x.waiting) : '')).join('\n')))) return;
      return busy(save, async () => {
        await api('orga/mealpolls', { signup: true, id: q ? q.id : undefined, note: note.value.trim(), active: active.checked, editUntil: until.value ? until.value.replace('T', ' ') : '', slots });
        sqEdit = undefined; sqNode = null; sq = null; kitchenData = null; rerender(); toast(active.checked ? T('Gespeichert. Die Anmeldung fragt jetzt danach.') : T('Gespeichert (ausgeschaltet).'), 5000);
      });
    });
    return el('div', { class: 'card vw-sec', id: 'mahlzeiten' },
      el('h3', { text: T('Zusätzlich Mahlzeiten abfragen') }),
      el('div', { class: 'f' }, el('span', { class: 'lbl', text: T('Bei welchen Mahlzeiten soll die Anmeldung nachfragen?') }),
        help(T('Haken heißt: Jede Person, die an dem Tag da ist, wählt Ja oder Nein. Mahlzeiten ohne Haken zählen wie gewohnt.')),
        days.length ? el('div', { class: 'room-grid mq-days' }, days) : el('p', { class: 'warn', text: T('Im Essensplan steht noch keine Mahlzeit.') }),
        help(T('Fehlt eine Mahlzeit? Hier steht, was im Essensplan angehakt ist. „Ganzer Tag“ stellt eine einzige Frage für alle Mahlzeiten des Tages.'))),
      field(T('Hinweis'), note, T('Steht in der Anmeldung über den Fragen.'), 'optional'),
      field(T('Änderbar bis'), until, T('Bis dahin können Teilnehmende ihre Antwort unter „Meine Anmeldung“ ändern (höchstens bis „Ändern und Stornieren bis“ der Anmeldung). Leer = nach der Anmeldung ändert nur die Orga.'), 'optional'),
      el('label', { class: 'switch' }, el('span', null, el('b', { text: T('Bei der Anmeldung abfragen') }), el('small', { text: T('Aus: Es wird nicht mehr gefragt, bisherige Antworten bleiben gespeichert.') })), active),
      el('div', { class: 'actions' }, btn(T('Abbrechen'), 'btn-ghost', () => { sqEdit = undefined; sqNode = null; rerender(); }), save));
  }

  /* ---------- Küche: wie viele essen wann mit ---------- */
  let kitchenData = null, kitchenReq = null, kitchenErr = '', kitchenAt = 0;
  function loadKitchen() {
    if (kitchenReq) return;
    kitchenErr = '';
    kitchenReq = api('orga/kueche').then(r => { kitchenData = r; kitchenAt = Date.now(); }).catch(e => { kitchenErr = e.message; }).finally(() => { kitchenReq = null; rerender(); });
  }

  /** Bereich „Küche“ geöffnet oder Fenster wieder nach vorn geholt: neu laden, der bisherige Stand bleibt so lange stehen. */
  const renewKitchen = after => { if (kitchenData && Date.now() - kitchenAt > after) loadKitchen(); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && location.hash === '#kueche' && !document.querySelector('dialog[open]')) renewKitchen(60e3); });

  /** Admin: Allergie-Angabe löschen (z. B. Spaßeinträge); danach Küche neu laden. */
  async function delAllergy(b, x) {
    if (!confirm(tf('Allergie-Angabe von „{*}“ löschen?\n\n„{*}“\n\nNur für offensichtlich falsche oder Spaß-Einträge. Die Küche sieht sie danach nicht mehr.', x.name, x.text))) return;
    await busy(b, async () => { await api('orga/kueche/allergie-loeschen', x.ref); kitchenData = null; loadKitchen(); toast(T('Allergie-Angabe gelöscht.')); });
  }
  /** Admin: Allergie-Angabe berichtigen; danach Küche neu laden. */
  const editAllergy = x => k.isAdmin() && x.ref ? btn(T('Ändern'), 'btn-ghost btn-sm', () => changeAllergy({ el, api, popup: k.popup, toast, help }, x, () => { kitchenData = null; loadKitchen(); }), { 'aria-label': tf('Allergie-Angabe von {*} ändern', x.name) }) : null;
  const alOpen = new Set(), koOpen = new Map();
  /** Eine Zeile je Gruppe: Name und Anzahl; wer es ist und wann die Person mitisst, erst unter „Mehr“. */
  const groupRow = (id, title, n, at, items, own, also) => {
    const m = mehr(el, alOpen, id, tf('Mehr zu {*}', title), el('ul', { class: 'al-p' }, items));
    return el('li', null, el('span', null, el('b', { text: title, translate: own ? 'no' : null }), el('span', { class: 'al-n', text: howMany(n, at) }), el('small', { class: 'al-days', text: eatDays(n, at) }), also && also.length ? el('small', { class: 'al-also', text: also.join(' · ') }) : null), m.b, m.box);
  };
  const whoWhen = x => [el('span', { class: 'al-name', translate: 'no', text: x.name }), el('small', { text: [eatsOn(x), x.when === undefined ? '' : x.info].filter(Boolean).join(' · ') })];
  /** Allergien (Küche): gleichartige zusammengefasst, damit auf einen Blick klar ist, worauf zu achten ist. */
  function allergyBox() {
    if (!kitchenData) { if (!kitchenErr) loadKitchen(); return null; }
    const a = kitchenData.allergies || [];
    if (!a.length) return el('p', { class: 'help', text: T('🌾 Keine Allergien angegeben (Anmeldung und Rückfragen zum Essen).') });
    const gs = groupAllergies(a), cs = combos(gs);
    return el('div', { class: 'allergy-list', role: 'note' },
      el('h3', { text: alTitle(a) }),
      el('ul', { class: 'al' }, gs.map(g => groupRow('al-' + g.key.replace(/[^\p{L}\d]/gu, x => '-' + x.codePointAt(0).toString(36) + '-'), g.text || AL_NAMES[g.key], g.n, among(g.items), g.items.map(x => el('li', null,
        el('span', null, whoWhen(x)[0], el('b', { translate: 'no', text: x.text }), whoWhen(x)[1]),
        k.isAdmin() && x.ref ? el('span', { class: 'al-tools' }, editAllergy(x), btn(T('Löschen'), 'btn-ghost btn-sm danger-link', e => delAllergy(e.currentTarget, x))) : null)), !!g.text, alsoTxt(g, cs)))),
      el('p', { class: 'al-note', text: T('Zusammengefasst nach Stichworten. Entscheidend ist der genaue Wortlaut: Er steht unter „Mehr“ und auf beiden Ausdrucken.') }));
  }
  /** Essensplan: nur eine Zeile, wie viele Allergien und vegetarisch/vegan – die Listen mit Namen stehen in der Küche. */
  function dietHint() {
    if (!kitchenData) { if (!kitchenErr) loadKitchen(); return null; }
    const a = (kitchenData.allergies || []).length, ds = kitchenData.diets || [];
    const veg = ds.filter(x => x.diet === 'veg').length, vegan = ds.filter(x => x.diet === 'vegan').length;
    const parts = [a ? '🌾 ' + plural(a, 'Allergie', 'Allergien') : T('🌾 keine Allergien'), vegan ? tf('🌱 {*} vegan', vegan) : '', veg ? tf('🥕 {*} vegetarisch', veg) : ''].filter(Boolean);
    return el('p', { class: 'help' }, tf('Über die ganze Con: {*}. Je Mahlzeit, mit Namen und Ausdruck:', parts.join(' · ')) + ' ', el('a', { href: '#kueche', text: T('Küche') }));
  }
  /** Vegetarisch / vegan: nur die Anzahl, Namen und Tage unter „Mehr“. */
  function dietBox() {
    const ds = (kitchenData && kitchenData.diets) || [];
    if (!kitchenData || !ds.length) return null;
    const part = (d, t) => { const l = ds.filter(x => x.diet === d); const sick = new Set((kitchenData.allergies || []).map(x => x.who)), s = persons(l.filter(x => sick.has(x.who))); return l.length ? groupRow('diet-' + d, t, persons(l), DIETS[d], l.map(x => el('li', null, el('span', null, whoWhen(x)))), false, s ? [tf('{*} davon mit Allergie', s)] : null) : null; };
    return el('div', { class: 'allergy-list diet-list', role: 'note' }, el('ul', { class: 'al' }, part('vegan', T('🌱 Vegan')), part('veg', T('🥕 Vegetarisch')))); /* i18n-ok: Datenwert */
  }
  /* Küchen-Link (Admins): eigene Seite nur zum Lesen, mit oder ohne Namen, bis zum Ende der Con */
  let kLinks = null, kReq = null, kErr = '', kNames = false, kLabel = '';
  const kShown = new Map();
  const kUrl = key => location.origin + '/c/' + SLUG + '/kueche#k=' + key;
  const loadLinks = () => { if (kReq) return; kErr = ''; kReq = api('orga/kueche/links').then(r => { kLinks = r; }).catch(e => { kErr = e.message; }).finally(() => { kReq = null; rerender(); }); };
  function linkRow(link, label) {
    const f = el('input', { type: 'text', readonly: true, value: link, 'aria-label': label });
    return el('div', { class: 'linkrow' }, f, btn(T('Kopieren'), 'btn-soft btn-sm', async () => { if (await window.CV.copy(link)) toast(T('Kopiert.')); else { f.select(); toast(T('Kopieren ging nicht. Bitte markiere es von Hand.'), 5000); } }),
      el('a', { class: 'btn btn-ghost btn-sm', href: link, target: '_blank', rel: 'noopener', text: T('Ansehen') }));
  }
  /** Zur Kontrolle: die Angaben genau so, wie sie ohne Namen weitergegeben werden. Spitznamen und Tippfehler erkennt nur ein Mensch. */
  const plainOpen = new Map(); // offen oder zu, auch wenn die Küche im Hintergrund neu lädt
  function plainCheck(id, open) {
    const l = (kitchenData && kitchenData.allergies || []).filter(x => x.plain !== undefined); if (!l.length) return null;
    const shown = document.getElementById(id); if (shown) plainOpen.set(id, shown.open); // gerade erst aufgeklappt: „toggle“ kommt einen Moment später
    return el('details', { class: 'more', id, open: (plainOpen.has(id) ? plainOpen.get(id) : open) ? true : null, ontoggle: e => { plainOpen.set(id, e.target.open); } }, el('summary', { text: tf('So stehen die Allergie-Angaben ohne Namen da ({*})', l.length) }),
      el('ul', { class: 'plain-list' }, l.map(x => el('li', null, el('span', { translate: 'no', text: x.plain }), editAllergy(x)))),
      help(T('Bitte kurz durchsehen: Spitznamen, Tippfehler und Namen anderer Leute erkennt die App nicht. Was nicht hineingehört, berichtigen Admins hier mit „Ändern“.')));
  }
  function linkCard() {
    if (!kLinks) { if (kErr) return failed(kErr, loadLinks); loadLinks(); return null; }
    const over = Date.now() >= kLinks.endMs, check = plainCheck('k-plain', true), label = input({ max: 40, value: kLabel, ph: T('z. B. Küche Jugendhof'), label: T('Bezeichnung') });
    label.addEventListener('input', () => { kLabel = label.value; });
    const pick = (v, t, sub) => el('label', { class: 'pick' }, el('input', { type: 'radio', name: 'k-names', checked: kNames === v ? true : null, onchange: () => { kNames = v; const c = document.getElementById('k-check'); if (c) c.hidden = v; } }), el('span', null, el('b', { text: t }), el('small', { text: sub })));
    const make = btn(T('Küchen-Link erstellen'), 'btn-primary', () => busy(make, async () => {
      const r = await api('orga/kueche/links', { names: kNames, label: label.value.trim() });
      kLinks = r; kLabel = ''; kShown.set(r.links[r.links.length - 1].id, kUrl(r.key)); rerender(); loadKitchen(); toast(T('Link erstellt. Kopier ihn jetzt und gib ihn weiter.'), 5000);
    }));
    const row = x => el('div', { class: 'type' }, el('div', { class: 'type-h' },
      el('span', { class: 'grow' }, el('b', { text: x.label || T('ohne Bezeichnung') }), el('small', { text: (x.names ? T('mit Namen') : T('ohne Namen')) + ' · ' + (x.lastMs ? tf('zuletzt geöffnet: {*}', fmtMs(x.lastMs)) : T('noch nicht geöffnet')) })),
      x.viewable ? btn(kShown.has(x.id) ? T('Ausblenden') : T('Link anzeigen'), 'btn-soft btn-sm', async e => {
        if (kShown.has(x.id)) { kShown.delete(x.id); rerender(); return; }
        await busy(e.currentTarget, async () => { const r = await api('orga/kueche/links/show', { id: x.id }); kShown.set(x.id, kUrl(r.key)); rerender(); });
      }) : null,
      btn(T('Sperren'), 'btn-ghost btn-sm danger-link', async e => {
        if (!confirm(tf('Küchen-Link „{*}“ sperren?\n\nDie Seite zeigt dann nichts mehr an. Andere Küchen-Links gelten weiter.', x.label || T('ohne Bezeichnung')))) return;
        await busy(e.currentTarget, async () => { kLinks = await api('orga/kueche/links/delete', { id: x.id }); kShown.delete(x.id); rerender(); toast(T('Gesperrt.')); });
      })), kShown.has(x.id) ? el('div', { style: 'margin:0 14px 12px' }, linkRow(kShown.get(x.id), tf('Küchen-Link {*}', x.label || ''))) : null);
    return el('div', { class: 'card vw-sec', id: 'kuechen-link' }, el('h3', { text: T('Link für die Küche') }),
      help(tf('Eine eigene Seite nur zum Ansehen und Drucken: Personen je Mahlzeit, Allergien, Gerichte, Kochplan und Einkaufsliste. Mehr kann der Link nicht. Er gilt bis zum Ende der Con ({*} Uhr), danach zeigt er nichts mehr an.', fmtMs(kLinks.endMs))),
      kLinks.links.length ? el('div', { class: 'types' }, kLinks.links.map(row)) : null,
      over ? el('p', { class: 'help', text: T('Die Con ist vorbei, neue Küchen-Links gibt es nicht mehr.') }) : el('div', { class: 'vw-sec' },
        el('fieldset', { class: 'picks' }, el('legend', { text: T('Was soll die Küche sehen?') }),
          pick(false, T('Ohne Namen'), T('Anzahlen und Wortlaut der Allergien, aber nicht, wer es ist. Reicht meistens, z. B. für eine fremde Küche. Namen, E-Mail-Adressen und Telefonnummern in der Allergie-Angabe werden verdeckt, soweit die App sie erkennt.')),
          pick(true, T('Mit Namen'), T('Auch, wer welche Allergie hat. Das sind Gesundheitsdaten: Gib sie nur an Leute, die das zum Kochen wissen müssen.'))),
        check ? el('div', { id: 'k-check', class: 'vw-sec', hidden: kNames ? true : null }, check, help(T('Neue Anmeldungen kommen später von selbst dazu, auch ihr Wortlaut. Schau die Liste deshalb kurz vor der Con noch einmal durch.'))) : null,
        field(T('Bezeichnung'), label, T('Damit du die Links später unterscheiden kannst.'), 'optional'),
        el('div', { class: 'actions' }, make)));
  }
  function secKitchen() {
    const wait = need(); if (wait) return wait;
    if (!kitchenData) { if (kitchenErr) return failed(kitchenErr, loadKitchen); loadKitchen(); return el('p', { class: 'help', text: T('Lädt …') }); }
    const kd = kitchenData, inf = board.infos || {};
    const table = overview(el, { days: kd.days, today: today(), open: koOpen, time: (d, m) => ((inf.essen || {})[d] || {})[m], dishes: (d, m) => dishTxt(inf.menu, d, m),
      notes: c => [breakdown(c), !c.kind && !c.offered && c.total ? T('nicht im Essensplan') : ''] });
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec' }, table || help(T('Noch keine Mahlzeiten im Essensplan.')),
        table ? el('p', { class: 'help', text: sumTxt() + ' ' + countTxt() + (kd.stampMs ? ' ' + tf('Stand: {*}', whenTxt(kd.stampMs)) : '') }) : null, leftTxt() ? el('p', { class: 'warn', text: leftTxt() }) : null,
        el('div', { class: 'actions' }, btn(T('Mit Namen drucken'), 'btn-primary', () => printKitchen(true)), btn(T('Ohne Namen drucken'), 'btn-soft', () => printKitchen(false)), btn(T('Neu laden'), 'btn-ghost', () => { kitchenData = null; rerender(); }),
          el('a', { class: 'btn btn-ghost', href: '#essensplan' }, T('Essensplan ändern')),
          k.mods().pinnwand ? el('a', { class: 'btn btn-ghost', href: '#infos', onclick: () => { msgKind = 'meal'; mpView = null; } }, T('Rückfrage stellen')) : null), plainCheck('k-print')),
      allergyBox(), dietBox(), countCard(kd),
      k.isAdmin() ? linkCard() : null);
  }
  /** So wird gezählt: genau nach An- und Abreise oder in vollen Tagen. Umstellen kann nur ein Admin; es gilt überall, wo die Küche Zahlen nennt. */
  function countCard(kd) {
    const pick = (v, t, sub) => el('label', { class: 'pick' }, el('input', { type: 'radio', name: 'k-count', checked: !!kd.fullDays === v ? true : null, disabled: k.isAdmin() ? null : true, onchange: async e => {
      const i = e.currentTarget; i.disabled = true;
      try { await api('orga/kueche/zaehlung', { full: v }); cooking = null; loadKitchen(); toast(v ? T('Die Küche zählt jetzt in vollen Tagen.') : T('Die Küche zählt jetzt genau nach An- und Abreise.'), 5000); } catch (err) { toast(err.message, 6000); rerender(); }
    } }), el('span', null, el('b', { text: t }), el('small', { text: sub })));
    const plan = kd.planSet ? T('Gezählt werden nur Mahlzeiten aus dem Essensplan.') : T('Noch kein Essensplan gespeichert: Es zählen alle Mahlzeiten zwischen Beginn und Ende der Con. Unter „Essensplan“ hakst du an, was es wirklich gibt.');
    return el('div', { class: 'card vw-sec', id: 'zaehlung' }, el('h3', { text: T('So wird gezählt') }),
      kd.regMeals ? el('fieldset', { class: 'picks' }, el('legend', { class: 'sr-only', text: T('So wird gezählt') }),
        pick(true, T('Volle Tage'), T('Wer mit Essen angemeldet ist, zählt vom Anreisetag bis zum Abreisetag bei jeder Mahlzeit, Tagesgäste an ihren Tagen. Fragt die Anmeldung einzelne Mahlzeiten ab, zählt dort nicht, wer „Nein“ sagt. Wer noch nicht geantwortet hat, zählt mit.')),
        pick(false, T('Genau nach An- und Abreise'), T('Wer übernachtet, zählt vom Abendessen am Anreisetag bis zum Frühstück am Abreisetag. Tagesgäste zählen an ihren Tagen bei jeder Mahlzeit. Dazu kommt, wer bei einer abgefragten Mahlzeit „Ja“ sagt.')))
        : help(T('Die Anmeldung fragt kein Essen ab. Hier zählen nur die Antworten auf Rückfragen zum Essen.')),
      help([T('Es zählen nur bestätigte Anmeldungen mit Essen. Antworten auf Rückfragen „Wer isst mit?“ und „Etwas anderes stattdessen“ gelten in beiden Fällen, niemand zählt doppelt.'), plan, kd.regMeals ? T('Die Wahl gilt auch für Küchen-Link, Ausdrucke, Rezeptmengen und Einkaufsliste.') + (k.isAdmin() ? '' : ' ' + T('Umschalten kann nur ein Admin.')) : ''].filter(Boolean).join(' ')));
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
    if (!rm) { if (rmErr) return failed(rmErr, loadRm); loadRm(); return el('p', { class: 'help', text: T('Lädt …') }); }
    const n = rm.counts[rmDraft.audience] || 0;
    const sel = el('select', { 'aria-label': T('Empfänger'), onchange: e => { rmDraft.audience = e.target.value; rerender(); } },
      Object.entries(rm.audiences).map(([k, t]) => el('option', { value: k, selected: k === rmDraft.audience ? true : null, text: T(t) + ' (' + rm.counts[k] + ')' })));
    const editor = textEditor({ kind: 'rundmail', api, toast, draft: rmDraft, rerender, subjectPh: T('z. B. Infos zur Anreise'), bodyPh: T('Hallo {Vorname},\n\n…'),
      note: T('Unten hängt die App einen Hinweis an, warum die Mail kommt.') });
    const to = input({ type: 'email', max: 200, value: rmDraft.to, ph: T('deine@adresse.de'), label: T('Probe an') });
    to.addEventListener('input', () => { rmDraft.to = to.value; });
    const probe = btn(T('Probe senden'), 'btn-ghost', () => busy(probe, async () => {
      await api('orga/rundmail/probe', { ...rmDraft, to: rmDraft.to.trim() }); toast(tf('Probe an {*} verschickt.', rmDraft.to.trim()), 5000);
    }));
    const look = btn(T('Mailvorschau ansehen'), 'btn-soft', () => busy(look, async () => {
      if (!rmDraft.subject.trim() || !rmDraft.body.trim()) throw new Error(T('Bitte erst Betreff und Text schreiben.'));
      const r = await api('orga/rundmail/vorschau', rmDraft);
      k.popup(T('Mailvorschau'),
        el('p', { class: 'help', style: 'margin:0' }, el('b', { text: T('An: ') }), T(rm.audiences[rmDraft.audience]) + ' (' + n + ')'),
        el('p', { class: 'help', style: 'margin:0' }, el('b', { text: T('Betreff: ') }), r.subject),
        el('pre', { class: 'mail-preview', text: r.text }),
        help(T('Persönliche Angaben ({Vorname}, {Nummer}, {Betrag} …) sind hier mit einer Beispielperson gefüllt: Anna Beispiel, 42 €. In der echten Mail stehen die Angaben der jeweiligen Anmeldung.').replaceAll('€', window.CV.currencySymbol)));
    }));
    const send = btn(tf('An {*} verschicken', n), 'btn-primary', () => busy(send, async () => {
      if (!rmDraft.subject.trim() || !rmDraft.body.trim()) throw new Error(T('Bitte Betreff und Text ausfüllen.'));
      const p = problems('rundmail', [rmDraft.subject, rmDraft.body]); if (p.length) throw new Error(tf('Nicht verschickt: {*}.', p.join('; ')));
      if (!confirm(tf('Rundmail „{*}“ an {*} verschicken?\n\n{*}. Das lässt sich nicht zurückholen.', rmDraft.subject.trim(), n === 1 ? T('1 Empfänger') : tf('{*} Empfänger', n), T(rm.audiences[rmDraft.audience])))) return;
      const r = await api('orga/rundmail', rmDraft);
      rmDraft.subject = ''; rmDraft.body = ''; rmDraft.tpl = ''; rm = null; rerender();
      toast(tf('{*} von {*} verschickt', r.sent, r.recipients) + (r.recipients > r.sent ? '. ' + tf('Der Rest folgt automatisch{*}.', r.left ? T(' (Tageskontingent)') : '') : '.'), 7000);
    }));
    send.disabled = !rm.mailReady || !n;
    const hist = rm.mailings.map(m => {
      const more = m.waiting ? btn(T('Jetzt weiter senden'), 'btn-soft btn-sm', async e => {
        await busy(e.currentTarget, async () => { const r = await api('orga/rundmail/senden', {}); rm = null; rerender(); toast(r.sent ? tf('{*} weitere verschickt.', r.sent) : T('Heute geht nichts mehr. Der Rest folgt automatisch.'), 5000); });
      }) : null;
      return el('div', { class: 'type' }, el('div', { class: 'type-h' },
        el('span', { class: 'grow' }, el('b', { text: m.subject }),
          el('small', { text: new Date(m.createdMs).toLocaleString((window.CV?.locale || 'de-DE'), { timeZone: tz(), day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' · ' + T((rm.audiences || {})[m.audience] || (rm.decisions || {})[m.audience] || m.audience) }),
          el('small', { text: m.sent + ' von ' + m.total + ' verschickt' + (m.waiting ? (m.waiting === 1 ? T(' · 1 wartet') : tf(' · {*} warten', m.waiting)) : '') + (m.skipped ? tf(' · {*} übersprungen', m.skipped) : '') + (m.failed ? tf(' · {*} fehlgeschlagen', m.failed) : '') })),
        more));
    });
    return el('div', { class: 'vw-sec' },
      rm.mailReady ? null : el('div', { class: 'warn', role: 'note' }, T('Der E-Mail-Versand ist noch nicht eingerichtet. Bis dahin geht keine Rundmail. '), el('a', { href: '/#/e-mail-versand', text: T('E-Mail-Versand einrichten') }), T(' (als Admin).')),
      el('div', { class: 'card vw-sec' },
        el('h3', { text: T('Neue Rundmail') }),
        field(T('Empfänger'), sel, T('Je Anmeldung eine Mail an die Anmelde-Adresse (Begleitpersonen bekommen keine eigene). Stornierte nie.')),
        editor,
        el('div', { class: 'actions', style: 'justify-content:flex-start' }, look),
        el('div', { class: 'cols' }, field(T('Probe an'), to, T('Oder erst sich selbst schicken und im Postfach ansehen.'), 'optional'), el('div', { class: 'f', style: 'align-self:end' }, probe)),
        help(rm.left === 1 ? T('Heute geht noch etwa 1 Mail raus; ein Rest geht automatisch an den nächsten Tagen (alle 20 Minuten, mit Turbo alle 2 Minuten).') : tf('Heute gehen noch etwa {*} Mails raus; ein Rest geht automatisch an den nächsten Tagen (alle 20 Minuten, mit Turbo alle 2 Minuten).', rm.left)),
        el('div', { class: 'actions' }, send)),
      rm.mailings.length ? el('div', { class: 'card vw-sec' }, el('h3', { text: T('Bisherige Rundmails') }), el('div', { class: 'types' }, hist)) : null);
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
    const head = el('span', { class: 'purge-head' }, el('span', { class: 'purge-no', 'aria-hidden': 'true', text: String(o.no) }), el('h3', { text: o.title }));
    const card = (cls, ...kids) => k.foldCard('purge-' + o.id, head, null, { id: 'purge-' + o.id, cls: 'purge-card' + cls, open: false }, el('p', { class: 'help', style: 'margin:0', text: o.when }), ...kids);
    const au = (pg.auto || {})[AUTO_STEP[o.id]];
    const doneLine = [o.done ? el('div', { class: 'banner-ok', text: tf('✓ Zuletzt gelöscht am {*}.', fmtMs(o.done)) }) : null,
      au && !(o.done && o.done >= pg.endMs) ? el('div', { class: 'warn', role: 'note', text: tf('⏱ Automatisch: {*} nach der Con, am {*} Uhr. Ändern oder ausschalten oben im Fahrplan.', daysTxt(au.days), fmtMs(au.atMs)) }) : null];
    const body = [el('p', { class: 'help', style: 'margin:0' }, el('b', { text: T('Wird gelöscht: ') }), ...o.what), o.extra || null,
      el('p', { class: 'help', style: 'margin:0' }, el('b', { text: T('Bleibt: ') }), o.keep)];
    if (o.empty) return card(' done', ...doneLine, ...body,
      el('p', { class: 'help', style: 'margin:0' }, el('b', { text: o.done ? T('Nichts mehr zu löschen.') : T('Gerade nichts zu löschen.') })));
    const word = input({ max: 10, ph: T('LÖSCHEN'), label: T('Zur Bestätigung LÖSCHEN eintippen') }); word.style.maxWidth = '14em';
    const go = btn(o.title, 'btn-danger', () => busy(go, async () => {
      if (!/^(LÖSCHEN|DELETE)$/.test(word.value.trim().toUpperCase())) { word.focus(); throw new Error(T('Zur Bestätigung bitte LÖSCHEN eintippen.')); }
      if (!confirm(o.title + '?\n\n' + (pg.ended ? '' : T('Achtung: Die Con ist noch nicht vorbei. Gelöscht wird alles, was jetzt da ist, auch echte Daten.\n\n')) + T('Das lässt sich nicht rückgängig machen.'))) return;
      pg = await api(o.path, { confirm: word.value.trim() }); rerender(); toast(T('Gelöscht.'), 5000);
    }));
    return card('', ...doneLine, ...body,
      el('div', { class: 'stat' }, ...o.count.filter(Boolean).map(t => el('span', { text: t }))),
      field(T('Zur Bestätigung LÖSCHEN eintippen'), word), el('div', { class: 'actions' }, go));
  }
  /** Automatisch löschen: je Schritt „X Tage nach der Con“. Einschalten wird doppelt bestätigt (Dialog, dann LÖSCHEN eintippen). */
  const AUTO_STEP = { sensibel: 'sensitive', nachrichten: 'messages', anmeldungen: 'regs', pinnwand: 'board' };
  const daysTxt = d => d === 1 ? T('1 Tag') : tf('{*} Tage', d);
  function autoPicker(x) {
    const step = AUTO_STEP[x.id], cur = (pg.auto || {})[step];
    const sel = el('select', { 'aria-label': tf('Automatisch löschen: {*}', x.title.replace(/ löschen$/, '')), onchange: async e => {
      const days = Number(e.target.value);
      try {
        let word = '';
        if (days) {
          const at = fmtMs(pg.endMs + days * 864e5);
          if (!confirm(tf('{*}: automatisch {*} nach der Con einschalten?\n\nDann löscht die Con-Verwaltung am {*} Uhr von selbst, ohne weitere Nachfrage: {*}\n\nDas lässt sich nicht rückgängig machen.', x.title, daysTxt(days), at, x.what.join(' ') +
            (pg.endMs + days * 864e5 <= Date.now() ? T('\n\nAchtung: Dieser Termin ist schon vorbei. Gelöscht wird beim nächsten Durchlauf, also in den nächsten 20 Minuten.') : '')))) { e.target.value = String(cur ? cur.days : 0); return; }
          word = prompt(T('Zweite Bestätigung: Zum Einschalten bitte LÖSCHEN eintippen.')) || '';
          if (!/^(LÖSCHEN|DELETE)$/.test(word.trim().toUpperCase())) { e.target.value = String(cur ? cur.days : 0); toast(T('Nicht eingeschaltet. Dafür LÖSCHEN eintippen.'), 5000); return; }
        }
        pg = await api('orga/datenschutz/automatik', { step, days, confirm: word.trim() });
        toast(days ? tf('Automatik eingeschaltet: {*} nach der Con.', daysTxt(days)) : T('Automatik ausgeschaltet.'), 5000); rerender();
      } catch (err) { toast(err.message, 6000); e.target.value = String(cur ? cur.days : 0); }
    } }, el('option', { value: '0', text: T('Nicht automatisch') }),
      ...(pg.autoDays || []).map(d => el('option', { value: String(d), selected: cur && cur.days === d ? true : null, text: tf('Automatisch nach {*}', d === 1 ? T('1 Tag') : tf('{*} Tagen', d)) })));
    return el('div', { class: 'purge-auto' }, sel,
      cur ? el('small', { text: (cur.atMs <= Date.now() ? T('Fällig: wird in den nächsten 20 Minuten gelöscht') : tf('Löscht am {*} Uhr', fmtMs(cur.atMs))) + ' ' + T('(ohne weitere Nachfrage).') }) : null);
  }
  function secPurge() {
    if (!pg) { if (pgErr) return failed(pgErr, loadPg); loadPg(); return el('p', { class: 'help', text: T('Lädt …') }); }
    const S = pg.sensitive, M = pg.messages, R = pg.regs, B = pg.board;
    const steps = [
      { id: 'sensibel', no: 1, title: T('Sensible Daten löschen'), when: T('Direkt nach der Con, denn Küche und Zimmerverteilung brauchen sie dann nicht mehr.'),
        path: 'orga/datenschutz/sensibel', done: S.purgedMs, empty: !(S.persons + S.notes + S.polls),
        what: [T('die Angaben im Kasten darunter, bei allen Anmeldungen und in den Rückfragen zum Essen auf der Pinnwand.')],
        extra: el('div', { class: 'purge-box' },
          el('b', { text: T('Was zählt als sensibel?') }),
          el('ul', null,
            el('li', null, el('b', { text: T('Gesundheitsdaten (besonders geschützt): ') }),
              T('Allergien und Unverträglichkeiten, die Ernährungsform (vegetarisch/vegan; sie kann auf Gesundheit oder eine religiöse oder weltanschauliche Überzeugung schließen lassen, die ebenfalls besonders geschützt ist), ob jemand raucht, und Hinweise aus den Essensabfragen der Pinnwand.')),
            el('li', null, el('b', { text: T('Bemerkungen der Teilnehmenden an die Orga: ') }), T('freier Text. Darin stehen oft Gesundheitsangaben (z. B. Rollstuhl, Medikamente, Schwangerschaft).')),
            el('li', null, el('b', { text: T('Weitere persönliche Angaben: ') }), T('Geschlecht, „unter 18“ mit Aufsichtsperson, Zimmerwünsche, der gewählte Tarif (z. B. „ermäßigt“, denn das kann auf Schwerbehinderung oder Einkommen schließen lassen; der Betrag bleibt).')))),
        keep: T('Anmeldungen mit Namen, Tagen, Zimmer, Essen ja/nein, Beträge und Zahlungsstand, die Pinnwand. Auch die Notizen der Orga bleiben. Schreibt dort am besten keine Gesundheitsangaben hinein.'),
        count: [tf('{*} mit Angaben', plural(S.persons, 'Person', 'Personen')), S.notes ? plural(S.notes, 'Bemerkung', 'Bemerkungen') : '', S.polls ? tf('{*} aus Rückfragen zum Essen', plural(S.polls, 'Antwort', 'Antworten')) : ''] },
      { id: 'nachrichten', no: 2, title: T('Private Nachrichten löschen'), when: T('Direkt nach der Con, weil danach niemand mehr am Tisch schreibt.'),
        path: 'orga/datenschutz/nachrichten', done: M.purgedMs, empty: !(M.chat + M.direct + M.market + M.push),
        what: [T('Tisch-Chats, Direktnachrichten, Nachrichten im Flohmarkt und die Push-Abos (Benachrichtigungen) der Geräte.')],
        keep: T('Tische, Mitspielende, Flohmarkt-Angebote, Personen und die Statistik. Nach dem Ende der Con lassen sich danach keine neuen Nachrichten mehr schreiben.'),
        count: [plural(M.chat, 'Chat-Nachricht', 'Chat-Nachrichten'), plural(M.direct, 'Direktnachricht', 'Direktnachrichten'), M.market ? plural(M.market, 'Flohmarkt-Nachricht', 'Flohmarkt-Nachrichten') : '', M.push ? plural(M.push, 'Push-Abo', 'Push-Abos') : ''] },
      { id: 'anmeldungen', no: 3, title: T('Anmeldedaten löschen'), when: T('Nach der Abrechnung. Vorher bei Bedarf sichern: Export & Druck › CSV.'),
        path: 'orga/datenschutz/anmeldungen', done: R.purgedMs, empty: !R.open,
        what: [T('Begleitpersonen, Tage, Zimmer, Essen, Allergien, Zimmerwünsche, Bemerkungen, Beträge und Zahlungsstand, Check-in, die persönlichen Anmelde-Links, Rundmails und Einladungen zu dieser Con. Die Anmeldung wird geschlossen.')],
        keep: T('Wer Einladungen zu künftigen Cons zugestimmt hat, behält nur Vor- und Nachname und E-Mail, damit die Einladung zur nächsten Con klappt. Alle anderen Anmeldungen verschwinden ganz. Von bezahlten Anmeldungen bleiben außerdem Name, Betrag, Verwendungszweck und Zahlungsdatum als Zahlungsunterlagen (Startseite › Einstellungen › Zahlungsunterlagen).'),
        count: [plural(R.open, 'Anmeldung', 'Anmeldungen'), tf('{*} davon mit Einladungs-Einwilligung', R.keep), R.payments ? plural(R.payments, 'Zahlung wird aufbewahrt', 'Zahlungen werden aufbewahrt') : ''] },
      { id: 'pinnwand', no: 4, title: T('Pinnwand-Daten löschen'), when: T('Wenn ihr die Statistik der Con nicht mehr braucht.'),
        path: 'orga/datenschutz/pinnwand', done: B.purgedMs, empty: !(B.people + B.tables),
        what: [T('alle Pinnwand-Personen mit PINs und E-Mail-Adressen, Spieltische, Plätze, Tisch-Chats, Direktnachrichten, Flohmarkt, mitgebrachte Spiele und Wunschspiele, Antworten auf Rückfragen zum Essen, Push- und Kalender-Abos, „Ich suche eine Runde“. Die Statistik der Con ist danach leer; das Programm bleibt.')],
        keep: T('Einstellungen, Räume, Mitteilungen der Orga und der Essensplan; die Con bleibt bestehen. Nach dem Ende der Con kann sich danach niemand mehr neu auf der Pinnwand eintragen.'),
        count: [plural(B.people, 'Person', 'Personen'), plural(B.tables, 'Tisch', 'Tische')] },
    ];
    const plan = el('ol', { class: 'purge-plan' }, ...steps.map(x => el('li', { class: x.empty ? 'ok' : '' },
      el('div', null,
        el('a', { href: '#datenschutz', onclick: e => { e.preventDefault(); const c = document.getElementById('purge-' + x.id); if (c) c.open = true; c?.scrollIntoView({ behavior: window.CV.scrollBehavior(), block: 'start' }); } }, x.title),
        el('span', { class: 'help', text: ' ' + (x.empty ? (x.done ? T('(erledigt ✓)') : T('(nichts zu löschen)')) : '(' + { sensibel: T('direkt nach der Con'), nachrichten: T('direkt nach der Con'), anmeldungen: T('nach der Abrechnung'), pinnwand: T('wenn ihr die Statistik nicht mehr braucht') }[x.id] + ')') })),
      x.done && x.done >= pg.endMs ? null : autoPicker(x))));
    return el('div', { class: 'vw-sec' },
      pg.ended ? help(T('Die Con ist vorbei. Was eure Datenschutzhinweise versprechen („spätestens … Monate nach der Con“), löschst du hier. Üblich ist die Reihenfolge von oben nach unten, es geht aber auch jede andere: Kein Schritt braucht einen anderen. Jeder Schritt wird einzeln bestätigt und lässt sich nicht rückgängig machen. Im Fahrplan kannst du jeden Schritt auch automatisch einige Tage nach der Con laufen lassen.'))
        : el('div', { class: 'warn', role: 'note', text: tf('Die Con ist noch nicht vorbei (Ende {*}). Löschen geht trotzdem, z. B. um Test- oder importierte Daten vor der Con loszuwerden. Gelöscht wird dann alles, was da ist, auch echte Anmeldungen und Tische.', fmtMs(pg.endMs)) }),
      el('div', { class: 'card vw-sec' }, el('h3', { text: T('Fahrplan'), style: 'margin:0' }), plan),
      statsCard(),
      ...steps.map(purgeCard));
  }
  // Kennzahlen: vor „Anmeldedaten“ und „Pinnwand-Daten löschen“ automatisch gesichert, hier auch per Knopf (nach dem Ende)
  let kz = null, kzLoaded = false;
  function statsCard() {
    if (!kzLoaded) { kzLoaded = true; api('orga/kennzahlen').then(r => { kz = r.stats; rerender(); }).catch(() => {}); }
    const go = btn(T('Kennzahlen jetzt sichern'), 'btn-soft btn-sm', () => busy(go, async () => { kz = (await api('orga/kennzahlen', {})).stats; toast(T('Kennzahlen gesichert.')); rerender(); }));
    if (!pg.ended) go.disabled = true;
    return k.foldCard('purge-kennzahlen', el('h3', { text: T('Kennzahlen') }), null, { id: 'purge-kennzahlen', open: false },
      help(T('Bevor Anmelde- oder Pinnwand-Daten gelöscht werden, sichert die App Zahlen für die Nachbetrachtung: Teilnehmende je Tag, Zimmer, Anmeldungen je Woche, Tische, Stoßzeiten, Räume, gefragteste Spiele, Wartelisten (ohne Namen). Sie bleiben, auch wenn die Con gelöscht wird (Startseite › Einstellungen › Kennzahlen).')),
      kz ? statsView(el, kz) : el('p', { class: 'help', text: pg.ended ? T('Noch nicht gesichert.') : T('Gibt es erst nach dem Ende der Con.') }),
      el('div', { class: 'actions' }, go));
  }

  /* ---------- Aushang und Orga-Hinweise (Druck / PDF) ---------- */
  const druck = { kontakt: '', withQr: true, withKey: false, keyLabel: 'Ausdruck Orga-Hinweise' /* i18n-ok: wird so gespeichert */, loaded: false, spots: '' };
  async function openPrint(kind, b) {
    const w = window.open('', '_blank'); // sofort öffnen (sonst blockiert Safari das Fenster nach dem Laden)
    if (!w) { toast(T('Bitte Pop-ups für diese Seite erlauben.'), 6000); return; }
    w.document.write(tH('<p style="font:16px system-ui;padding:20px">Wird vorbereitet …</p>'));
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
        if (!list.length) throw new Error(T('Keine Tische ausgewählt.'));
        const svgs = (await api('orga/qr', { texts: list.map(s => url + '?tisch=' + encodeURIComponent(s.id)) })).svgs;
        tischAufsteller(w, { conName: con.name, logo, c, spots: list.map((s, i) => ({ label: /^\d/.test(s.name) ? tf('Tisch {*}', s.name) : s.name, room: roomsOn ? s.room || '' : '', qr: svgs[i] })) });
      } else if (kind === 'aushang' && druck.withQr) {
        const qr = (await api('orga/qr', { text: url })).svg;
        aushang(w, { con, url, logo, qr, kontakt: druck.kontakt.trim(), c });
      } else if (kind === 'aushang') {
        const now = await api('board'); // frisch laden: Essenszeiten, Räume und Programm sollen dem Stand auf dem Blatt entsprechen
        aushang(w, { con: now.con, url, logo, qr: '', rooms: now.rooms, infos: now.infos, kontakt: druck.kontakt.trim(), c });
      } else {
        let orgaUrl = '', orgaQr = '';
        if (druck.withKey && k.isAdmin()) {
          const r = await api('orga/keys', { label: druck.keyLabel.trim() || 'Ausdruck Orga-Hinweise' /* i18n-ok */, printed: true });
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
    const kontakt = input({ max: 80, value: druck.kontakt, ph: T('z. B. Anna, Ben oder Chris'), label: T('Ansprechpersonen') });
    kontakt.addEventListener('input', () => { druck.kontakt = kontakt.value; });
    kontakt.addEventListener('change', () => { api('orga/aushang', { kontakt: kontakt.value }).catch(e => toast(e.message)); });
    const a = btn(T('Aushang öffnen'), 'btn-primary', () => openPrint('aushang', a));
    const o = btn(T('Orga-Hinweise öffnen'), 'btn-primary', () => openPrint('orga', o));
    const label = input({ max: 40, value: druck.keyLabel, label: T('Bezeichnung des Orga-Links') });
    // Tischaufsteller nur mit Tischliste (Feld „Tisch“ an)
    const spots = cd().tableFields.spot === true && k.mods().raeume !== false ? (board.spots || []) : [];
    let tents = null;
    if (spots.length) {
      const rooms = cd().tableFields.room !== false ? [...new Set(spots.map(s => s.room).filter(Boolean))] : [];
      const pick = el('select', { 'aria-label': T('Welche Tische') }, new Option(tf('Alle Tische ({*})', spots.length), ''),
        ...rooms.map(r => new Option(tf('Alle im Raum {*}', r), 'r:' + r)), ...spots.map(s => new Option(/^\d/.test(s.name) ? tf('Tisch {*}', s.name) : s.name, 's:' + s.id)));
      pick.value = druck.spots; pick.addEventListener('change', () => { druck.spots = pick.value; });
      const t = btn(T('Tischaufsteller öffnen'), 'btn-primary', () => openPrint('tische', t));
      tents = el('div', { class: 'card vw-sec' },
        el('h3', { text: T('Tischaufsteller') }),
        help(T('Je Tisch ein Aufsteller (A6, zwei je A4-Blatt) mit Tischname, Raum und QR-Code. Wer ihn scannt, sieht, was an diesem Tisch läuft und als Nächstes kommt, mit „Mitspielen“ oder „Tisch hier eröffnen“.')),
        field(T('Welche Tische'), pick),
        el('div', { class: 'actions' }, t));
    }
    label.addEventListener('input', () => { druck.keyLabel = label.value; });
    return el('div', { class: 'vw-sec' },
      help(T('Alle öffnen eine Druckansicht im Format A4 mit dem Farbschema und Logo der Con. Dort „Drucken“ oder „Als PDF sichern“ wählen (PC, iPad, Handy). Fehlen die Farben, schalte im Druckdialog „Hintergrundgrafiken“ ein.')),
      el('div', { class: 'card vw-sec' },
        el('h3', { text: T('Aushang für alle') }),
        help(T('Eine Seite zum Aufhängen: der Weg zur Pinnwand, so funktioniert’s und Hilfe bei Problemen.')),
        sw(T('Mit QR-Code zur Pinnwand'), T('Ausschalten, wenn alle schon ihren Zugang haben. Dann stehen dort stattdessen Essenszeiten, Räume und Programm, soweit eingetragen.'), () => druck.withQr, v => { druck.withQr = v; }),
        field(T('Ansprechpersonen für die Fußzeile'), kontakt, T('„Fragen oder Probleme? Sprich … an.“ Leer = „die Orga“.'), 'optional'),
        el('div', { class: 'actions' }, a)),
      tents,
      el('div', { class: 'card vw-sec' },
        el('h3', { text: T('Orga-Hinweise') }),
        help(T('Für Helfer: Zugang, was die Verwaltung kann, was im Orga-Modus am Tisch geht, häufige Fälle.')),
        k.isAdmin()
          ? el('div', { class: 'vw-sec' },
              sw(T('Mit QR-Code für den Orga-Modus'), T('Legt dafür bei jedem Öffnen einen neuen Orga-Link an. Wer den QR-Code scannt, ist im Orga-Modus. Das Blatt ist dann vertraulich. Sperren unter Orga-Links.'), () => druck.withKey, v => { druck.withKey = v; }),
              druck.withKey ? field(T('Bezeichnung des Orga-Links'), label, T('Steht in der Liste der Orga-Links, z. B. „Ausdruck Theke“.')) : null)
          : help(T('Einen QR-Code für den Orga-Modus kann nur der Admin mitdrucken.')),
        el('div', { class: 'actions' }, o)));
  }

  /* ---------- Rückfragen zum Essen (stehen unter „Mitteilungen“) ---------- */
  const MEAL = { ganztag: T('Ganzer Tag'), fruehstueck: T('Frühstück'), mittag: T('Mittagessen'), abend: T('Abendessen') };
  const DIET = { normal: 'normal', veg: 'vegetarisch', vegan: 'vegan' }; // i18n-ok: Werte; die CSV ist deutsch
  const mealCount = c => plural(c.total, 'Person', 'Personen') + (c.veg || c.vegan ? ' (' + [c.veg ? tf('{*} veg.', c.veg) : '', c.vegan ? tf('{*} vegan', c.vegan) : ''].filter(Boolean).join(', ') + ')' : '');
  let polls = null, pollsReq = null, pollsErr = '', mpView = null; // null = Liste, {edit: poll, node}, {report: poll, data}
  let newForm = null; // Formular „neue Rückfrage“: bleibt beim Neuzeichnen stehen
  function loadPolls() {
    if (pollsReq) return;
    pollsErr = '';
    pollsReq = api('meals').then(r => { polls = r.polls; }).catch(e => { pollsErr = e.message; }).finally(() => { pollsReq = null; rerender(); });
  }
  const localOf = ms => { if (!ms) return ''; const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).map(x => [x.type, x.value])); return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute; };
  const KIND = { mit: T('Wer isst mit?'), statt: T('Etwas anderes stattdessen'), extra: T('Zusätzlich') };
  const KINDS = {
    mit: { example: T('Zum Beispiel Mittag am Abreisetag. „Ja“ zählt zur Mahlzeit dazu, „Nein“ zieht ab, auch wenn die Person laut Anmeldung isst.'), counts: T('So zählt es: Die neueste Antwort gilt. Ohne Antwort gilt die Anmeldung. Niemand zählt doppelt.'), title: T('z. B. Mittagessen am Sonntag'), note: T('z. B. Wer isst am Abreisetag noch mit?') },
    statt: { example: T('Zum Beispiel Pizza statt Abendessen. Wer zusagt, zählt dort und nicht mehr beim normalen Essen. „Nein“ ändert nichts.'), counts: T('So zählt es: Zusagen zählen bei dieser Rückfrage und fallen beim normalen Essen dieser Mahlzeit weg. Niemand zählt doppelt.'), title: T('z. B. Pizza statt Abendessen'), note: T('z. B. Wir bestellen beim Italiener.') },
    extra: { example: T('Zum Beispiel Grillen oder Kuchen. Die Antworten bekommen eine eigene Zahl. Die Mahlzeiten bleiben gleich.'), counts: T('So zählt es: Die Zahl steht bei dieser Rückfrage. Frühstück, Mittag- und Abendessen bleiben unverändert.'), title: T('z. B. Grillen am Samstagabend'), note: T('z. B. Jede Person bringt etwas mit.') },
  };
  function pollItem(p) {
    const edit = () => { mpView = { edit: p }; rerender(); window.scrollTo(0, 0); };
    return el('div', { class: 'type' },
      el('div', { class: 'type-h' }, el('span', { class: 'grow' }, el('b', { translate: 'no', text: p.title }), el('small', { text: [KIND[p.kind] || T('Art noch nicht gewählt'), p.active ? T('aktiv') : T('ausgeschaltet'), p.openFromMs > Date.now() ? tf('eintragen ab {*}', whenTxt(p.openFromMs)) : ''].filter(Boolean).join(' · ') }))),
      el('div', { class: 'type-f' },
        p.kind ? null : el('div', { class: 'warn' }, el('p', { style: 'margin:0 0 8px', text: T('Bei dieser Rückfrage ist noch nicht festgelegt, was die Antwort für die Küche bedeutet. Bis dahin zählt sie wie bisher.') }),
          btn(T('Art wählen'), 'btn-soft btn-sm', edit)),
        el('div', { class: 'persons' }, p.slots.map(s => el('div', { class: 'occ-row' }, el('span', { text: dayTxt(s.day) + ' · ' + MEAL[s.meal] }), el('b', { text: s.counts ? mealCount(s.counts) : '' })))),
        el('div', { class: 'actions' },
          btn(T('Bearbeiten'), 'btn-soft btn-sm', edit),
          btn(T('Auswertung & Liste'), 'btn-soft btn-sm', () => { mpView = { report: p, data: null }; rerender(); window.scrollTo(0, 0); }),
          btn(T('Löschen'), 'btn-ghost btn-sm danger-link', async e => {
            if (!confirm(tf('„{*}“ löschen?\n\nDie Rückfrage und alle Antworten verschwinden.', p.title))) return;
            await busy(e.currentTarget, async () => { await api('orga/mealpolls/' + p.id + '/delete', {}); polls = null; kitchenData = null; rerender(); toast(T('Gelöscht.')); });
          }))));
  }
  function pollForm(p) {
    let kind = (p && p.kind) || '';
    const rs = k.regSettings(), regMeals = !!(rs && rs.enabled && rs.meals && rs.meals.offered);
    const title = input({ max: 80, value: p ? p.title : '', label: T('Titel') });
    const note = input({ max: 300, value: p ? p.note : '', label: T('Hinweis') });
    const active = el('input', { type: 'checkbox', role: 'switch', checked: p ? p.active : true });
    const from = input({ type: 'datetime-local', value: p ? localOf(p.openFromMs) : '', label: T('Offen ab') });
    const veg = el('input', { type: 'checkbox', checked: p ? p.diets.includes('veg') : !!(regMeals && rs.meals.veg) }), vegan = el('input', { type: 'checkbox', checked: p ? p.diets.includes('vegan' /* i18n-ok: Datenwert */) : !!(regMeals && rs.meals.vegan) });
    const dl = input({ type: 'time', value: p && p.slots[0] ? localOf(p.slots[0].deadlineMs).slice(11) : '21:00', label: T('Schluss: Uhrzeit') });
    const isSame = !!(p && p.slots[0] && localOf(p.slots[0].deadlineMs).slice(0, 10) === p.slots[0].day);
    const dlDay = el('select', { 'aria-label': T('Schluss: Tag') }, [['prev', T('am Vortag')], ['same', T('am selben Tag')]].map(([v, t]) => el('option', { value: v, selected: (v === 'same') === isSame ? true : null, text: t })));
    const checks = [];
    const days = board.con.days.map(d => d.date).map(d => el('fieldset', { class: 'room-box' }, el('legend', { text: dayLong(d) }),
      el('div', { class: 'checks' }, Object.keys(MEAL).map(m => { const i = el('input', { type: 'checkbox', checked: !!(p && p.slots.some(s => s.day === d && s.meal === m)) }); i.dataset.day = d; i.dataset.meal = m; checks.push(i); return el('label', null, i, MEAL[m]); }))));
    const counts = el('p', { class: 'help', role: 'status' });
    const radios = [];
    const drawKind = () => {
      const x = KINDS[kind];
      counts.hidden = !x; counts.textContent = x ? x.counts + (kind === 'mit' && regMeals ? ' ' + T('Wer sich mit Essen angemeldet hat, zählt schon. Frag nur, wenn sich etwas geändert haben kann.') : '') : '';
      title.placeholder = (x || KINDS.mit).title; note.placeholder = (x || KINDS.mit).note;
    };
    const picks = el('fieldset', { class: 'picks' }, el('legend', { text: T('Was bedeutet die Antwort für die Küche?') }), Object.keys(KINDS).map(v => {
      const i = el('input', { type: 'radio', name: p ? 'mp-kind-' + p.id : 'mp-kind', value: v, checked: kind === v, onchange: () => { kind = v; radios[0].dispatchEvent(new Event('input')); drawKind(); } });
      radios.push(i);
      return el('label', { class: 'pick' }, i, el('span', null, el('b', { text: KIND[v] }), el('small', { text: KINDS[v].example })));
    }));
    drawKind();
    const save = btn(T('Speichern'), 'btn-primary', () => busy(save, async () => {
      if (!kind) return needField(radios[0], T('Bitte wähle eine Art.'));
      if (!title.value.trim()) return needField(title, T('Bitte einen Titel eingeben.'));
      const slots = checks.filter(i => i.checked).map(i => { const prev = new Date(i.dataset.day + 'T12:00:00Z'); if (dlDay.value === 'prev') prev.setUTCDate(prev.getUTCDate() - 1); return { day: i.dataset.day, meal: i.dataset.meal, deadline: prev.toISOString().slice(0, 10) + ' ' + (dl.value || '21:00') }; });
      // Mahlzeit weggenommen, für die es schon Antworten gibt: die sind danach weg
      const lost = p ? p.slots.filter(s => s.counts && s.counts.total && !slots.some(x => x.day === s.day && x.meal === s.meal)) : [];
      if (lost.length && !confirm(tf('Die Antworten zu diesen Mahlzeiten gehen verloren:\n\n{*}\n\nTrotzdem speichern?', lost.map(s => dayTxt(s.day) + ' · ' + MEAL[s.meal] + ': ' + mealCount(s.counts)).join('\n')))) return;
      if (!p && active.checked && slots.length && !confirm(T('Rückfrage jetzt veröffentlichen? Alle sehen sie auf der Pinnwand, und wer Benachrichtigungen eingeschaltet hat, bekommt sie aufs Handy.'))) return;
      const r = await api('orga/mealpolls', { id: p ? p.id : undefined, kind, title: title.value.trim(), note: note.value.trim(), active: active.checked, openFrom: from.value ? from.value.replace('T', ' ') : '',
        diets: [veg.checked ? 'veg' : '', vegan.checked ? 'vegan' /* i18n-ok: Datenwert */ : ''].filter(Boolean), slots });
      if (p) mpView = null; else { newForm = null; msgKind = 'info'; }
      polls = null; kitchenData = null; rerender(); window.scrollTo(0, 0); toast([T('Gespeichert.'), ...(r.warnings || [])].join(' '), r.warnings && r.warnings.length ? 12000 : undefined);
    }));
    return el('div', { class: p ? 'card vw-sec' : 'vw-sec' },
      p ? el('h3', { text: T('Rückfrage bearbeiten') }) : null,
      el('div', { class: 'f' }, picks), counts,
      field(T('Titel'), title), field(T('Hinweis'), note, null, 'optional'),
      el('div', { class: 'f' }, el('span', { class: 'lbl', text: T('Tage und Mahlzeiten') }), help(T('„Ganzer Tag“ z. B., wenn der Tag bezahlt wird, auch wenn jemand nur abends kommt.')), el('div', { class: 'room-grid' }, days)),
      el('div', { class: 'cols' }, field(T('Schluss für Ein- und Austragen'), dlDay), field(T('Uhrzeit'), dl)),
      field(T('Offen ab'), from, T('Auch vor der Con möglich.'), T('leer = sofort')),
      el('div', { class: 'f' }, el('span', { class: 'lbl', text: T('Ernährungsformen') }), el('div', { class: 'checks' }, el('label', null, veg, T('Vegetarisch anbieten')), el('label', null, vegan, T('Vegan anbieten')))),
      el('label', { class: 'switch' }, el('span', null, el('b', { text: T('Aktiv') }), el('small', { text: T('Für alle auf der Pinnwand sichtbar') })), active),
      el('div', { class: 'actions' }, save));
  }
  function pollReport(v) {
    if (!v.data) {
      api('orga/mealpolls/' + v.report.id + '/report').then(r => { v.data = r; rerender(); }).catch(e => { toast(e.message, 6000); mpView = null; rerender(); });
      return el('p', { class: 'help', text: T('Lädt …') });
    }
    const r = v.data, csv = [[T('Tag'), T('Mahlzeit'), T('Name'), T('Nickname'), T('Ernährung'), T('Hinweis')].join(';')];
    const blocks = r.poll.slots.map(s => {
      const ppl = r.people.filter(x => x.slotId === s.id);
      ppl.forEach(x => csv.push([s.day, MEAL[s.meal], x.name, x.nickname, DIET[x.diet], x.note].map(c => '"' + csvSafe(c || '').replace(/"/g, '""') + '"').join(';')));
      return el('div', { class: 'card vw-sec' }, el('h3', { text: dayLong(s.day) + ' · ' + MEAL[s.meal] + ' – ' + mealCount(s.counts) }),
        ppl.length ? el('div', { class: 'persons' }, ppl.map(x => el('div', { class: 'occ-row' }, el('span', { text: x.name + (x.nickname ? ' (' + x.nickname + ')' : '') + (x.note ? ' – ' + x.note : '') }), x.diet !== 'normal' ? el('span', { class: 'badge', text: T(DIET[x.diet]) }) : null)))
          : help(T('Noch niemand.')));
    });
    const a = el('a', { class: 'btn btn-soft btn-sm', download: 'essen-' + SLUG + '.csv' }, T('Liste als CSV (Excel)'));
    a.href = URL.createObjectURL(new Blob(['﻿' + csv.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'actions' }, btn(T('‹ Zurück zur Liste'), 'btn-ghost btn-sm', () => { mpView = null; rerender(); }), a),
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
    if (!keys) { if (keysErr) return failed(keysErr, loadKeys); loadKeys(); return el('p', { class: 'help', text: T('Lädt …') }); }
    const label = input({ max: 40, ph: T('Bezeichnung, z. B. Theke oder Anna'), label: T('Bezeichnung') });
    const make = btn(T('Orga-Link erstellen'), 'btn-primary', () => busy(make, async () => {
      const r = await api('orga/keys', { label: label.value.trim() });
      newLink = location.origin + '/c/' + SLUG + '?admin=' + r.key; keys = (await api('orga/keys')).keys; rerender();
    }));
    const out = newLink ? (() => {
      const f = el('input', { type: 'text', readonly: true, value: newLink, 'aria-label': T('Neuer Orga-Link') });
      return el('div', { class: 'banner-ok vw-sec' }, el('span', { text: T('Kopieren und nur an Orga-Leute geben. Später wieder abrufbar unter „Link anzeigen“.') }),
        el('div', { class: 'linkrow' }, f, btn(T('Kopieren'), 'btn-soft btn-sm', async () => { if (await window.CV.copy(newLink)) { toast(T('Kopiert.')); } else { f.select(); toast(T('Kopieren ging nicht. Bitte markiere es von Hand.'), 5000); } })));
    })() : null;
    return el('div', { class: 'vw-sec' },
      help(T('Mit einem Orga-Link kommen Helfer ohne Admin-Passwort in den Orga-Modus dieser Con. Gedacht für die Hilfe vor Ort: alle Tische, Anmeldeliste, Ankunft, Zimmerplan, Essen, Programm und Mitteilungen. Con und Anmeldung einrichten, Preise, Rechnungen, Einladungen und Orga-Links bleiben bei den Admins.')),
      el('div', { class: 'card vw-sec' }, el('h3', { text: T('Neuer Orga-Link') }), label, el('div', { class: 'actions' }, make), out),
      el('div', { class: 'types' }, keys.length ? keys.map(x => el('div', { class: 'type' }, el('div', { class: 'type-h' },
        el('span', { class: 'grow' }, el('b', { text: x.label || T('ohne Bezeichnung') }), el('small', { text: tf('seit {*}', new Date(x.createdMs).toLocaleDateString((window.CV?.locale || 'de-DE'))) + (x.viewable ? '' : T(' · vor dem Update angelegt, nicht mehr anzeigbar')) }),
          x.printed ? el('small', { class: 'key-print', text: T('Von der App angelegt: Dieser Link steckt im QR-Code auf den gedruckten Orga-Hinweisen. Sperrst du ihn, funktioniert der QR-Code auf diesen Blättern nicht mehr.') }) : null),
        x.viewable ? btn(shownKeys.has(x.id) ? T('Ausblenden') : T('Link anzeigen'), 'btn-soft btn-sm', async e => {
          if (shownKeys.has(x.id)) { shownKeys.delete(x.id); rerender(); return; }
          await busy(e.currentTarget, async () => { const r = await api('orga/keys/show', { id: x.id }); shownKeys.set(x.id, location.origin + '/c/' + SLUG + '?admin=' + r.key); rerender(); });
        }) : null,
        btn(T('Sperren'), 'btn-ghost btn-sm danger-link', async e => {
          if (!confirm(tf('Orga-Link „{*}“ sperren?\n\nWer diesen Link benutzt, ist danach nicht mehr im Orga-Modus. Alle Orga-Anmeldungen dieser Con enden; andere Links gelten weiter (einfach neu öffnen).', x.label || T('ohne Bezeichnung')) + (x.printed ? '\n\n' + T('Auch der QR-Code auf den gedruckten Orga-Hinweisen funktioniert dann nicht mehr. Danach bitte neu ausdrucken.') : ''))) return;
          await busy(e.currentTarget, async () => { await api('orga/keys/delete', { id: x.id }); newLink = ''; shownKeys.delete(x.id); keys = (await api('orga/keys')).keys; rerender(); toast(T('Gesperrt.')); });
        })), shownKeys.has(x.id) ? (() => {
          const link = shownKeys.get(x.id), f = el('input', { type: 'text', readonly: true, value: link, 'aria-label': tf('Orga-Link {*}', x.label || '') });
          return el('div', { class: 'linkrow', style: 'margin:0 14px 12px' }, f, btn(T('Kopieren'), 'btn-soft btn-sm', async () => { if (await window.CV.copy(link)) { toast(T('Kopiert.')); } else { f.select(); toast(T('Kopieren ging nicht. Bitte markiere es von Hand.'), 5000); } }));
        })() : null)) : help(T('Noch kein Orga-Link.'))));
  }

  /* Beim ersten Aufruf eines Pinnwand-Bereichs laden; Verlassen der Seite mit offener Vorschau setzt nichts zurück (nur Vorschau). */
  return {
    signupQuestionCard: m => need() || signupQuestionCard(m),
    sections: [
      { id: 'con', group: 'con', ic: '🗓️', title: T('Ort & Zeitraum'), sub: T('Ort, erster und letzter Tag, Beginn und Ende'), render: secCon },
      { id: 'aussehen', group: 'con', ic: '🎨', title: T('Name & Aussehen'), sub: T('Name, Untertitel, Farbschema, Logo, Favicon'), render: secLook },
      { id: 'essensplan', group: 'food', ic: '🍽️', title: T('Essensplan'), sub: T('Welche Mahlzeiten an welchem Tag, mit Zeiten'), render: secPlan },
      { id: 'kueche', group: 'food', ic: '🍳', title: T('Küche'), sub: T('Wie viele essen wann mit (zum Drucken)'), render: secKitchen, refresh: () => renewKitchen(15e3) },
      { id: 'kochen', group: 'food', ic: '🧑‍🍳', title: T('Kochen & Einkaufen'), sub: T('Selbstversorger: wer kocht, Bestellungen, Rezepte, Einkaufsliste'), render: secCooking },
      { id: 'rezepte', group: 'food', ic: '📖', title: T('Rezeptsammlung'), sub: T('Vorlagen und eigene Rezepte, Allergene, Kochanleitung'), render: LIB.section },
      { id: 'rundmail', group: 'people', ic: '📨', title: T('Rundmail'), get sub() { return k.mods().zahlung === false ? T('Mail an alle mit zugesagtem Platz, z. B. Infos kurz vor der Con') : T('Mail an alle mit zugesagtem Platz, z. B. Zahlungserinnerung'); }, render: secMailing },
      { id: 'raeume', group: 'pin', ic: '🚪', get title() { return k.mods().raeume === false ? T('Spieltische') : T('Spielräume & Tische'); },
        get sub() { return k.mods().raeume === false ? T('„Tische ab“, Mitspielen nur während der Con, Felder') : T('„Tische ab“, Mitspielen nur während der Con, Felder, Räume'); }, render: secRooms },
      { id: 'schnellauswahl', group: 'pin', ic: '⚡', title: T('Schnellauswahl'), sub: T('Kneipenquiz, Clocktower, Fillergames, Werwölfe und eigene Spiele mit Standardwerten'), render: secQuick },
      { id: 'personen', group: 'pin', ic: '🙋', title: T('Personen & PINs'), sub: T('Wer darf auf die Pinnwand, Person anlegen, PINs'), render: secPeople },
      { id: 'infos', group: 'pin', ic: '📣', title: T('Mitteilungen'), get sub() { return k.mods().essen ? T('Mitteilungen und Rückfragen zum Essen, mit Push-Nachricht') : T('Mitteilungen an alle mit Push-Nachricht'); }, render: secInfos },
      { id: 'programm', group: 'pin', ic: '📅', title: T('Programm'), sub: T('Begrüßung, Turniere, Quiz: in Infos, „Mein Plan“ und Kalender'), render: secProgramme },
      { id: 'druck', group: 'pin', ic: '🖨️', title: T('Aushang & Orga-Hinweise'), sub: T('Zum Drucken oder als PDF'), render: secPrint },
    ],
    adminSections: [
      { id: 'orgalinks', group: 'admin', ic: '🔗', title: T('Orga-Links'), sub: T('Zugänge für Helfer erstellen und sperren'), render: secKeys },
      { id: 'datenschutz', group: 'admin', ic: '🧹', title: T('Daten nach der Con'), sub: T('Sensible Daten, Nachrichten, Anmelde- und Pinnwand-Daten löschen'), render: secPurge },
    ],
  };
}
