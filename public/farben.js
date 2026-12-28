// Farbschema wählen (Con › Name & Aussehen, Startseite › Einstellungen): Farbfelder, drei eigene Farben und eine kleine Pinnwand als Vorschau.
// Schlüssel und Farben wie src/theme.ts (test/theme.test.ts vergleicht beide). Alle Töne für die Vorschau rechnet der Server aus (theme.css).
/** Gruppen: [Name, [Schlüssel, Name, Hauptfarbe, zweite, dritte, Hintergrund]] */
export const GROUPS = [
  ['Klassisch', [
    ['gruen', 'Grün', '#1e6b3c', '#2782be', '#aa3c89', '#efece1'],
    ['petrol', 'Petrol', '#0f766e', '#643caa', '#b5307c', '#e3edec'],
    ['blau', 'Blau', '#1f5fa8', '#1e9471', '#8639ac', '#e1e8ef'],
    ['lila', 'Lila', '#6b3fa0', '#1e8894', '#b82e7c', '#e8e3ee'],
    ['pink', 'Beere', '#a8306b', '#2c69ba', '#1e947d', '#ede3e7'],
    ['rot', 'Rot', '#b3261e', '#1e8c94', '#3e4ca8', '#efe9e1'],
    ['orange', 'Orange', '#b45309', '#276ebe', '#9145a1', '#f1eadf'],
    ['grau', 'Anthrazit', '#44505c', '#277dbe', '#1e9479', '#e5e8eb']]],
  ['Pastell', [
    ['minze-flieder', 'Minze & Flieder', '#9fdcc2', '#c1a9e5', '#a2ccec', '#e1efe9'],
    ['flieder-vanille', 'Flieder & Vanille', '#c9b8ee', '#a2ccec', '#e8a5d0', '#f7f1d9'],
    ['himmel-minze', 'Himmel & Minze', '#a9d0f2', '#a2ecd3', '#c3a9e5', '#e0e9f0'],
    ['rose-himmel', 'Rosé & Himmel', '#f5bccd', '#a2c9ec', '#a2ecdd', '#f0e0e5'],
    ['pfirsich-salbei', 'Pfirsich & Salbei', '#fac5a5', '#b5d9c2', '#aebddf', '#f4e6dc']]],
  ['Kräftig', [
    ['hafen', 'Hafen', '#1d4e89', '#1e8c94', '#a83e81', '#f0ebe0'],
    ['herbstlaub', 'Herbstlaub', '#a5420f', '#1e8894', '#9e4799', '#f3ebdd'],
    ['lavendelfeld', 'Lavendelfeld', '#6b3fa0', '#308264', '#2978bc', '#e8e1ef'],
    ['beerengarten', 'Beerengarten', '#a02c63', '#2d865c', '#4047a5', '#efe1e7']]]];
const ALL = GROUPS.flatMap(g => g[1]);
/** Signalfarben [Schrift, Fläche]: gehören zu keinem Schema und bleiben immer gleich (con.html, style.css). */
export const SIGNALS = {
  light: { live: ['#b03a0a', '#fde8dc'], warn: ['#825815', '#f7ead0'], danger: ['#b42318', '#fde7e4'] },
  dark: { live: ['#ff9d6b', '#3a2117'], warn: ['#e7bd6c', '#33291a'], danger: ['#ff8f84', '#3a1c1a'] } };
const one = t => /^#[0-9a-f]{6}$/i.test(t || '');
/** Eigene Farben? („#rrggbb“ oder „#rrggbb,#rrggbb,#rrggbb“) */
export const isOwn = t => !!t && String(t).split(',').every(one);
/** Die drei Farben eines Schemas (Startwerte für „Eigene Farben“); bei nur einer eigenen Farbe fehlen die beiden anderen. */
export const colorsOf = t => isOwn(t) ? t.toLowerCase().split(',') : (ALL.find(x => x[0] === t) || ALL[0]).slice(2, 5);

/* Farbabstand (OKLab × 100): darunter sind zwei Farben kaum auseinanderzuhalten */
const NEAR = 9;
function lab(hex) {
  const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const apart = (a, b) => { const x = lab(a), y = lab(b); return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
const cache = new Map();
/** Alle Farben eines Schemas für hell und dunkel, vom Server gerechnet. */
async function colors(t) {
  if (!cache.has(t)) {
    const css = await (await fetch('/api/theme.css?t=' + encodeURIComponent(t), { cache: 'no-cache' })).text(); // no-cache: nach einem Update nie die Datei der alten Version (0.90 lieferte für Grün eine leere)
    const read = re => Object.fromEntries((re.exec(css)?.[1] || '').split(';').filter(Boolean).map(x => { const i = x.indexOf(':'); return [x.slice(0, i), x.slice(i + 1)]; }));
    const c = { light: read(/:root\{([^}]*)\}/), dark: read(/data-theme=dark\]\{([^}]*)\}/) }; if (!Object.keys(c.light).length || !Object.keys(c.dark).length) throw new Error('theme.css'); // i18n-ok: unvollständige Farbdatei nicht merken, die Meldung sieht niemand
    cache.set(t, c);
  }
  return cache.get(t);
}

/** Kleine Pinnwand in Hell und Dunkel. show(t) zeigt ein Schema und nennt Farben, die einem Signal zu ähnlich sind. */
function preview({ el, T }) {
  const b = (cls, text) => el('span', { class: 'tp-b ' + cls, text: T(text) });
  const panel = mode => el('div', { class: 'tp-p', 'data-mode': mode },
    el('div', { class: 'tp-top' }, el('i', { class: 'tp-logo' }), el('b', { text: T('Pinnwand') }), el('span', { class: 'tp-b two', text: '📣 2' }), el('span', { class: 'tp-b one', text: '💬 1' })),
    el('div', { class: 'tp-days' }, el('span', { text: T('Fr') }), el('span', { class: 'on', text: T('Sa') }), el('span', { text: T('So') })),
    el('div', { class: 'tp-n two' }, el('b', { text: T('Mitteilung') }), ' ', el('span', { text: T('Abendessen um 18 Uhr') })),
    el('div', { class: 'tp-n three' }, el('b', { text: T('Programm') }), ' ', el('span', { text: T('Kneipenquiz') })),
    el('div', { class: 'tp-c' }, el('div', { class: 'tp-r' }, el('b', { text: 'Heat', translate: 'no' }), b('live', 'Läuft')), el('small', { text: T('Saal · 4/6 Spieler') })),
    el('div', { class: 'tp-c mine' }, el('div', { class: 'tp-r' }, b('me', 'Du bist dabei'), b('two', 'Startet bald'), b('one', '2 Plätze frei'), b('three', 'Regeln werden erklärt')),
      el('b', { class: 'tp-g', text: 'Azul', translate: 'no' }), el('div', { class: 'tp-r' }, el('span', { class: 'tp-t', text: T('20:00 Uhr') }), el('span', { class: 'tp-s' }, [1, 1, 0, 0].map(x => el('i', { class: x ? 'on' : null })))),
      el('div', { class: 'tp-r' }, el('span', { class: 'tp-btn', text: T('Mitspielen') }), el('span', { class: 'tp-btn soft', text: 'Chat' }))),
    el('div', { class: 'tp-sig' }, el('small', { text: T('Signalfarben, immer gleich') }), el('div', { class: 'tp-r' }, b('live', 'Läuft'), b('warn', 'Warnung'), b('danger', 'Fehler'), b('need', 'Regelerklärer benötigt'))));
  const L = panel('light'), D = panel('dark'), hint = el('p', { class: 'tp-hint', role: 'status', hidden: true }); // steht bei den eigenen Farben
  for (const [p, m] of [[L, 'light'], [D, 'dark']]) for (const [k, [ink, soft]] of Object.entries(SIGNALS[m])) { p.style.setProperty('--' + k, ink); p.style.setProperty('--' + k + '-soft', soft); }
  const fig = (name, p) => el('div', { class: 'tp-f' }, el('span', { class: 'lbl', text: T(name) }), p); [L, D].forEach(p => p.setAttribute('aria-hidden', 'true')); // nur ein Bild: Vorlesehilfen überspringen es
  let n = 0; const set = new Set();
  const show = async t => {
    const my = ++n; let c; try { c = await colors(t); } catch { return; } if (my !== n) return;
    for (const [p, m] of [[L, 'light'], [D, 'dark']]) { for (const k of set) if (!(k in c[m])) p.style.removeProperty(k); for (const k in c[m]) { p.style.setProperty(k, c[m][k]); set.add(k); } } // nichts vom vorigen Schema stehen lassen
    // Hell und dunkel prüfen: Welche der drei Farben liegt nah an einem Signal, welche gleichen sich?
    const near = (x, y) => ['light', 'dark'].some(m => apart(x(m), y(m)) < NEAR), role = [['--brand-ink', 'Hauptfarbe'], ['--gold', 'Zweite Farbe'], ['--third', 'Dritte Farbe']], sig = [['live', 'Läuft'], ['warn', 'Warnung'], ['danger', 'Fehler']], out = [];
    if (isOwn(t)) for (const [v, name] of role) { const like = sig.filter(([k]) => near(m => c[m][v], m => SIGNALS[m][k][0])).map(x => x[1]); if (like.length) out.push([name, ...like]); }
    const same = [[1, 2], [0, 1], [0, 2]].filter(([i, j]) => isOwn(t) && near(m => c[m][role[i][0]], m => c[m][role[j][0]]) && apart(c.light[role[i][0]], c.light[role[j][0]]) < 5);
    hint.replaceChildren(...[...out, ...same.map(([i, j]) => [role[i][1], role[j][1]])].map(([x, ...ys]) => el('span', { class: 'tp-near' }, el('span', { text: T(x) }), ' ≈ ', ys.map((y, i) => [i ? ', ' : null, el('span', { text: T(y) })]).flat())));
    if (hint.childElementCount) hint.prepend(el('span', { text: T('Leicht zu verwechseln:') })); hint.hidden = !hint.childElementCount;
  };
  return { box: el('div', { class: 'tp', role: 'group', 'aria-label': T('Vorschau der Pinnwand') }, el('div', { class: 'tp-two' }, fig('Hell', L), fig('Dunkel', D))), hint, show };
}
/** Farbauswahl. o: { el, T, name, value, shown?, pick, first?, heading?, late? } – shown: gezeigtes Schema, wenn value leer ist; first: Wahl vor der Vorschau; heading: Zeile vor den Schemen; late: eigene Farben erst nach dem Loslassen übernehmen */
export function schemePicker({ el, T, name, value, shown, pick, first, heading, late }) {
  const view = preview({ el, T }), strip = cs => el('span', { class: 'sw-strip' }, cs.map(c => el('i', { style: 'background:' + c })));
  const radio = (v, on, fn) => el('input', { type: 'radio', name, value: v, checked: on ? true : null, onchange: fn });
  let cur = colorsOf(value || shown); const mine = isOwn(value);
  const rows = [['Hauptfarbe', 'Knöpfe, Auswahl und Links'], ['Zweite Farbe', 'Mitteilungen, „Startet bald“'], ['Dritte Farbe', 'Programm, „Regeln werden erklärt“']].map(([label, use], i) => {
    const c = el('input', { type: 'color', 'aria-label': T(label) }), h = el('input', { type: 'text', maxlength: 7, placeholder: '#1e6b3c', autocomplete: 'off', spellcheck: 'false', 'aria-label': T(label) + ' – ' + T('Farbcode') });
    c.addEventListener('input', () => { cur[i] = c.value.toLowerCase(); fill(); own(false); });
    c.addEventListener('change', () => { cur[i] = c.value.toLowerCase(); fill(); own(true); });
    h.addEventListener('input', () => { let v = h.value.trim().toLowerCase(); if (/^[0-9a-f]{6}$/.test(v)) v = '#' + v; const ok = one(v); h.toggleAttribute('aria-invalid', !ok); if (ok) { cur[i] = v; c.value = v; dots(); own(false); } });
    h.addEventListener('change', () => { if (one(cur[i])) { h.value = cur[i]; h.removeAttribute('aria-invalid'); own(true); } });
    return { c, h, box: el('div', { class: 'own-row' }, c, el('div', null, el('b', { text: T(label) }), el('small', { text: T(use) })), h) };
  });
  const ownRadio = radio('eigen', mine, () => own(true)), ownStrip = strip(['', '', '']);
  const dots = () => [...ownStrip.children].forEach((d, i) => { d.style.background = cur[i]; });
  const fill = () => { rows.forEach((r, i) => { r.c.value = cur[i]; r.h.value = cur[i]; r.h.removeAttribute('aria-invalid'); }); dots(); };
  let wait = 0;
  /** Eigene Farben gelten: übernommen wird sofort (sonst ginge beim schnellen „Speichern“ die letzte Farbe verloren) oder mit late erst am Ende der Auswahl; nur die Vorschau wartet kurz. */
  function own(done) { ownRadio.checked = true; const t = cur.join(','); if (done || !late) pick(t); clearTimeout(wait); wait = setTimeout(() => view.show(t), done ? 0 : 150); }
  const swatch = s => el('label', { class: 'swatch' }, radio(s[0], value === s[0], () => { clearTimeout(wait); cur = s.slice(2, 5); fill(); view.show(s[0]); pick(s[0]); }), strip(s.slice(2)), el('span', { text: T(s[1]) }));
  const group = (title, kids) => el('div', { class: 'scheme-g' }, el('span', { class: 'lbl', text: title }), kids);
  // Früher gab es nur eine eigene Farbe: Die beiden anderen hat dann der Server gewählt – hier als Startwerte zeigen
  if (cur.length < 3) { const t = cur[0]; cur = [t, t, t]; colors(t).then(c => { if (cur.join() === [t, t, t].join()) { cur = [t, c.light['--gold'], c.light['--third']]; fill(); } }).catch(() => {}); }
  fill(); view.show(value || shown || 'gruen');
  const root = el('div', { class: 'schemes', role: 'radiogroup', 'aria-label': T('Farbschema') }, first || null, view.box, heading || null,
    GROUPS.map(([title, list]) => group(T(title), el('div', { class: 'swatches' }, list.map(swatch)))),
    group(T('Selbst wählen'), el('div', { class: 'own' }, el('label', { class: 'swatch' }, ownRadio, ownStrip, el('span', { text: T('Eigene Farben') })), rows.map(r => r.box), view.hint, el('small', { text: T('Helligkeit und Hintergrund passt die App an, damit alles lesbar bleibt.') }))));
  root.show = t => { if (!isOwn(t)) { cur = colorsOf(t); fill(); } view.show(t); };
  return root;
}
