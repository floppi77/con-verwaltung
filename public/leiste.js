// Schnellzugriff für Admins und Orga: dieselbe schmale Leiste oben auf Startseite, Einstellungen, Verwaltung, Anmeldung und Pinnwand.
// Links das Allgemeine (alle Cons, Einstellungen), daneben die gewählte Con mit Verwaltung, Anmeldungen und Pinnwand. Der Knopf mit dem
// Con-Namen wechselt die Con und bleibt dabei im selben Bereich; zweimal getippt führt er wie „Verwaltung“ an deren Anfang: am PC der
// Überblick, am Handy das Menü. Ohne Con in der Adresse gilt die zuletzt geöffnete, sonst die laufende.
// Gibt es eine neue Version, steht darunter ein schmaler Streifen „Update verfügbar“ – nur für den Haupt-Admin, je Version ausblendbar.
// Helfer mit Orga-Link sehen nur die Bereiche ihrer Con. Besucher sehen nichts: ohne Anmeldung tut dieses Skript nichts.
// Wird gleich am Anfang von <body> geladen und baut sich aus dem Gemerkten auf – so springt beim Laden nichts.
(() => {
  const T = s => (window.CV && window.CV.T ? window.CV.T(s) : s);
  const tf = (tpl, ...a) => { if (window.CV && window.CV.tf) return window.CV.tf(tpl, ...a); let i = 0; return tpl.replace(/\{\*\}/g, () => a[i++]); };
  const box = kind => ({ get: k => { try { return window[kind].getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { v ? window[kind].setItem(k, v) : window[kind].removeItem(k); } catch { /* privates Fenster */ } } });
  const store = box('localStorage');
  const TOKEN = 'cv.adminToken', CONS = 'cv.leiste.cons', AT = 'cv.leiste.at', LAST = 'cv.leiste.con', UP = 'cv.leiste.update';
  const at = location.pathname.match(/^\/c\/([a-z0-9-]{3,40})(?:\/(verwaltung|anmeldung))?\/?$/);
  const HERE = at ? at[1] : '', PAGE = at ? at[2] || 'pinnwand' : 'start';
  const small = matchMedia('(max-width:999px)'), root = document.documentElement; // i18n-ok: Medienabfrage

  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k === 'text') n.textContent = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v); }
    n.append(...kids.flat(Infinity).filter(x => x != null && x !== false)); return n;
  };
  const PATHS = {
    haus: '<path d="m3 11 9-8 9 8M5.5 9.5V20h13V9.5M10 20v-6h4v6"/>',
    zahnrad: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8"/>',
    kompass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5Z"/>',
    personen: '<circle cx="9" cy="8" r="3.3"/><path d="M3 20v-1.5a4.5 4.5 0 0 1 4.5-4.5h3a4.5 4.5 0 0 1 4.5 4.5V20M16 5a3.3 3.3 0 0 1 0 6.2M17.5 14.2A4.5 4.5 0 0 1 21 18.5V20"/>',
    pin: '<path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Z"/><circle cx="12" cy="10" r="2.5"/>',
    schild: '<path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6Z"/>',
    raus: '<path d="M14 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h8M10 12h10M16.5 8.5 20 12l-3.5 3.5"/>',
    formular: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>',
    neu: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/>', plus: '<path d="M12 5v14M5 12h14"/>', haken: '<path d="m5 12 5 5 9-10"/>', auf: '<path d="m7 10 5 5 5-5"/>',
  };
  const ico = (name, cls) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ls-i' + (cls ? ' ' + cls : '')); s.setAttribute('aria-hidden', 'true'); s.innerHTML = PATHS[name]; return s; };

  const CSS = `
  .leiste{--ls-bg:color-mix(in srgb,var(--mark,#5b6b7c) 16%,#1a1e25);--ls-hi:color-mix(in srgb,var(--mark,#5b6b7c) 22%,#fff);position:sticky;top:0;z-index:45;background:var(--ls-bg);color:#fff;
    padding:env(safe-area-inset-top) max(6px,env(safe-area-inset-right)) 0 max(6px,env(safe-area-inset-left));font:650 14px/1.2 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;transition:transform .2s;-webkit-print-color-adjust:exact}
  .leiste.ls-rand{margin:calc(-1*env(safe-area-inset-top)) calc(-1*env(safe-area-inset-right)) 0 calc(-1*env(safe-area-inset-left))}
  @media (prefers-color-scheme:dark){:root:not([data-theme=light]) .leiste{--ls-bg:color-mix(in srgb,var(--mark,#5b6b7c) 14%,#252a32);box-shadow:inset 0 -1px 0 #ffffff1f}}
  :root[data-theme=dark] .leiste{--ls-bg:color-mix(in srgb,var(--mark,#5b6b7c) 14%,#252a32);box-shadow:inset 0 -1px 0 #ffffff1f}
  .ls-in{display:flex;align-items:center;gap:4px;max-width:1180px;height:48px;margin:0 auto;padding:0 10px}
  .ls-b{display:flex;align-items:center;justify-content:center;gap:7px;min-width:0;height:38px;padding:0 12px;border:0;border-radius:10px;background:none;color:#e9edf2;font:inherit;text-decoration:none;white-space:nowrap;cursor:pointer}
  .ls-b:hover{background:#ffffff1f;color:#fff}
  .ls-b[aria-current]{background:var(--ls-hi);color:#14181e}
  .leiste :is(a,button):focus-visible{outline:2px solid #fff;outline-offset:-3px}.leiste .ls-b[aria-current]:focus-visible{outline-color:#14181e}
  .ls-i{width:19px;height:19px;flex:none;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
  .ls-con{display:flex;align-items:center;gap:2px;min-width:0;padding:2px;border-radius:12px;background:#ffffff14}
  .ls-sep{flex:none;width:1px;height:28px;margin:0 9px 0 11px;background:linear-gradient(transparent,#ffffff8c 28%,#ffffff8c 72%,transparent)} /* links alles für alle Cons, rechts die gewählte Con */
  .ls-logo{width:22px;height:22px;flex:none;border-radius:50%;background:#fff;object-fit:contain}
  .ls-pick{--ls-c:var(--mark,#8fa3b8);color:#fff;font-weight:750;max-width:230px;background:color-mix(in srgb,var(--ls-c) 30%,var(--ls-bg));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ls-c) 62%,transparent)}
  .ls-pick:hover,.ls-pick[aria-expanded=true]{background:color-mix(in srgb,var(--ls-c) 42%,var(--ls-bg))}.ls-pick .ls-t{min-width:0;overflow:hidden;text-overflow:ellipsis}
  .ls-pick .ls-auf{width:16px;height:16px;margin:0 -4px 0 -3px;transition:transform .15s}.ls-pick[aria-expanded=true] .ls-auf{transform:rotate(180deg)}
  .ls-role{cursor:default}.ls-role:hover{background:none}
  .ls-k{display:none}.ls-end{margin-left:auto}
  .ls-menu{position:absolute;top:calc(100% + 6px);left:50%;transform:translateX(-50%);width:min(420px,calc(100vw - 16px));max-height:min(70vh,560px);overflow-y:auto;overscroll-behavior:contain;padding:8px;border-radius:16px;
    background:var(--surface);color:var(--text);border:1px solid var(--border);box-shadow:0 18px 50px #0006;font-weight:600}
  .ls-menu[hidden]{display:none}
  .ls-menu h2{margin:6px 10px 4px;font-size:13px;font-weight:700;color:var(--muted)}
  .ls-menu a,.ls-menu button{display:flex;align-items:center;gap:12px;width:100%;min-height:48px;padding:6px 10px;border:0;border-radius:11px;background:none;color:var(--text);font:inherit;text-align:left;text-decoration:none;cursor:pointer}
  .ls-menu :is(a,button):hover{background:var(--surface-2)}.ls-menu :is(a,button):focus-visible{outline-color:var(--mark)}
  .ls-menu a[aria-current]{background:var(--brand-soft);color:var(--brand-ink)}
  .ls-menu .ls-logo{width:30px;height:30px;box-shadow:0 0 0 1px var(--border)}
  .ls-menu .ls-i{color:var(--muted)}.ls-menu .ls-ok{margin-left:auto;color:var(--brand-ink)}
  .ls-menu .ls-n{display:grid;gap:1px;min-width:0}.ls-menu .ls-n b{font-weight:700;overflow:hidden;text-overflow:ellipsis}
  .ls-menu small{font-size:12.5px;font-weight:500;color:var(--muted)}.ls-menu a[aria-current] small{color:inherit}
  .ls-more{margin-top:6px;padding-top:6px;border-top:1px solid var(--border)}.ls-more .ls-i{width:22px;margin:0 4px}
  .ls-menu .ls-out{display:none}
  .ls-up{display:flex;align-items:center;justify-content:center;gap:4px 18px;min-height:36px;padding:0 max(10px,env(safe-area-inset-right)) 0 max(10px,env(safe-area-inset-left));background:var(--brand-soft);color:var(--brand-ink);border-bottom:1px solid var(--border);
    font:600 13.5px/1.25 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
  .ls-up.ls-rand{margin:0 calc(-1*env(safe-area-inset-right)) 0 calc(-1*env(safe-area-inset-left))}
  .ls-up :is(a,button){display:inline-flex;align-items:center;gap:7px;min-height:36px;padding:0 4px;border:0;border-radius:8px;background:none;color:inherit;font:inherit;white-space:nowrap;cursor:pointer}
  .ls-up a{font-weight:750;text-decoration:underline;text-underline-offset:3px}.ls-up a .ls-i{width:16px;height:16px;stroke-width:2.2}
  .ls-up button{font-weight:500;text-decoration:underline;text-decoration-color:color-mix(in srgb,currentColor 45%,transparent);text-underline-offset:3px}
  .ls-up :is(a,button):hover{text-decoration-thickness:2px}.ls-up :is(a,button):focus-visible{outline:2px solid currentColor;outline-offset:-3px}
  html[data-leiste]{--leiste-h:calc(48px + env(safe-area-inset-top));--leiste-top:var(--leiste-h)}
  html[data-leiste] .ls-weg{transform:translateY(-101%)}
  @media (max-width:999px){
    html[data-leiste]{--leiste-h:calc(54px + env(safe-area-inset-top))}
    html[data-leiste].ls-zu{--leiste-top:0px}
    .leiste{font-size:11px;padding-inline:max(3px,env(safe-area-inset-left)) max(3px,env(safe-area-inset-right))}
    .ls-in{height:54px;gap:2px;padding:0;max-width:620px;justify-content:space-between}
    .ls-b{flex:1 1 auto;flex-direction:column;gap:3px;height:46px;min-width:42px;padding:0 5px;letter-spacing:-.005em}
    .ls-i,.ls-logo{width:20px;height:20px}
    .ls-con{flex:1 1 auto;justify-content:space-between;padding:2px 1px}.ls-sep{height:32px;margin:0 clamp(1px,1vw,8px)}
    .ls-con .ls-b{height:44px}
    .ls-pick{flex:0 1 74px;max-width:96px;position:relative}.ls-pick .ls-t{max-width:100%}.ls-pick .ls-auf{position:absolute;top:5px;left:calc(50% + 9px);margin:0}
    .ls-end{margin-left:0}[data-leiste=admin] .ls-in .ls-end{display:none}.ls-menu .ls-out{display:flex}
    .ls-menu{font-size:15px;top:calc(100% + 4px)}
    .ls-up,.ls-up :is(a,button){min-height:40px}.ls-up{font-size:13px;gap:4px 12px}
    html:has(.demo-min) .ls-up{padding-left:42px}html:has(.demo-min) .ls-up .ls-i{display:none} /* Demo-Schildchen links oben */
  }
  @media (max-width:999px) and (max-height:540px) and (orientation:landscape){ /* Handy quer: Symbol und Text nebeneinander, dafür flach */
    html[data-leiste]{--leiste-h:calc(40px + env(safe-area-inset-top))}
    .leiste{font-size:12.5px}.ls-in{height:40px;max-width:none;justify-content:center;gap:4px}
    .ls-b,.ls-con .ls-b{flex:0 1 auto;flex-direction:row;gap:6px;height:34px;padding:0 9px}.ls-i,.ls-logo{width:17px;height:17px}
    .ls-con{flex:0 1 auto;padding:1px 2px}.ls-sep{height:24px;margin:0 6px}.ls-pick{max-width:170px}.ls-pick .ls-auf{position:static;margin:0 -4px 0 -3px}
  }
  @media (max-width:740px) and (max-height:540px) and (orientation:landscape){.ls-l{display:none}.ls-k{display:inline}}
  @media (max-width:479px){.ls-l{display:none}.ls-k{display:inline}}
  @media (max-width:379px){.ls-up{gap:4px 8px;font-size:12.5px}.ls-up .ls-v{display:none}.leiste{font-size:10.5px}.ls-in{gap:0}.ls-con{gap:1px}.ls-sep{margin:0 2px}.ls-b{padding:0 3px}.ls-pick{flex-basis:52px}}
  @media (min-width:310px) and (max-width:345px){.leiste{font-size:10px}.ls-b{padding:0 1px;letter-spacing:-.03em}.ls-sep{margin:0 1.5px}.ls-pick{flex-basis:46px}} /* breite Ersatzschriften (DejaVu, Verdana) passen sonst nicht */
  @media (max-width:309px){.ls-in .ls-b{flex:1 1 0;min-width:0}.ls-con{flex:4 1 0}.ls-in .ls-t{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}} /* Klapphandy außen, stark vergrößert: nur Symbole, vorgelesen wird der Text weiter */
  @media (prefers-reduced-motion:reduce){.leiste,.ls-pick .ls-auf{transition:none}}
  @media print{.leiste,.ls-up{display:none!important}}
  html[data-leiste=admin] :is(#admin-btn,#settings-btn:not(.up),.vw-all,.con-set-btn){display:none!important}
  html[data-leiste] #to-board{display:none!important}
  html[data-leiste=admin] .brand-txt .eyebrow{display:none}html[data-leiste=admin] .brand-txt h1{display:grid;align-content:center;min-height:48px}
  @media (max-width:460px){html[data-leiste=admin] header.top :is(.lang-btn,.theme-btn){grid-row:1}html[data-leiste=admin] header.top .sub{grid-column:1/-1}}`;

  let cons = [], role = '', nav = null, away = false, tapped = 0;
  try { cons = JSON.parse(store.get(CONS) || '[]'); if (!Array.isArray(cons)) cons = []; } catch { cons = []; }
  const whoAmI = () => (store.get(TOKEN) ? 'admin' : HERE && (store.get('cv.' + HERE + '.orgaSession') || store.get('cv.' + HERE + '.orgaKey')) ? 'orga' : '');

  /* ---------- Welche Con, welcher Bereich ---------- */
  const today = () => new Date().toLocaleDateString('sv-SE');
  const past = c => c.status === 'archived' || c.lastDay < today();
  /** Reihenfolge im Menü: laufende und kommende (nächste zuerst), dann Entwürfe, dann vergangene (neueste zuerst). */
  const rank = c => (past(c) ? 2 : c.status === 'draft' ? 1 : 0);
  const sorted = () => [...cons].sort((a, b) => rank(a) - rank(b) || (rank(a) === 2 ? b.firstDay.localeCompare(a.firstDay) : a.firstDay.localeCompare(b.firstDay)));
  const chosen = () => (HERE ? cons.find(c => c.slug === HERE) || { slug: HERE, name: '' } : cons.find(c => c.slug === store.get(LAST)) || sorted()[0]);
  const state = c => (c.status === 'archived' ? T('Archiviert') : c.status === 'draft' ? T('Entwurf') : c.lastDay < today() ? T('Vorbei') : c.firstDay <= today() ? T('Läuft') : T('Kommt'));
  const days = c => { const d = (s, o) => new Date(s + 'T12:00:00').toLocaleDateString((window.CV && window.CV.locale) || 'de-DE', o), y = { day: 'numeric', month: 'numeric', year: 'numeric' };
    return c.firstDay === c.lastDay ? d(c.firstDay, y) : d(c.firstDay, { day: 'numeric', month: 'numeric' }) + ' – ' + d(c.lastDay, y); };
  const area = () => {
    const h = location.hash;
    if (PAGE === 'start') return /^#\/einstellungen/.test(h) ? 'einstellungen' : /^#?\/?$/.test(h) ? 'cons' : '';
    return PAGE === 'verwaltung' ? (h === '#anmeldungen' ? 'anmeldungen' : 'verwaltung') : PAGE === 'pinnwand' ? 'pinnwand' : '';
  };
  const conHref = (c, a) => '/c/' + c.slug + (a === 'pinnwand' ? '' : '/verwaltung' + (a === 'anmeldungen' ? '#anmeldungen' : ''));
  /** Die Verwaltung öffnet immer am Anfang. Ist man schon darin, ohne neu zu laden (Eingaben bleiben stehen). */
  const toStart = e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; if (PAGE === 'verwaltung') { e.preventDefault(); menu(false); if (location.hash.length > 1) location.hash = ''; else scrollTo(0, 0); } };
  const goStart = c => { if (PAGE === 'verwaltung' && c.slug === HERE) { menu(false); if (location.hash.length > 1) location.hash = ''; else scrollTo(0, 0); } else location.href = conHref(c, 'verwaltung'); };
  /** Con-Auswahl: dieselbe Con → Anfang der Verwaltung; eine andere → derselbe Bereich dort. */
  const switchHref = (c, same) => (same ? conHref(c, 'verwaltung') : PAGE === 'pinnwand' && c.board !== false && c.status !== 'archived' ? '/c/' + c.slug : '/c/' + c.slug + '/verwaltung' + (PAGE === 'verwaltung' ? location.hash : ''));

  /* ---------- Aufbau ---------- */
  const label = (long, short) => el('span', { class: 'ls-t' }, short ? [el('span', { class: 'ls-l', text: long }), el('span', { class: 'ls-k', text: short })] : long);
  const link = (id, href, icon, long, short, tip, onclick) => el('a', { class: 'ls-b', id: 'ls-' + id, 'data-area': id, href, onclick, title: tip || null, 'aria-label': tip || (short ? long : null) }, ico(icon), label(long, short));
  const logo = c => el('img', { class: 'ls-logo', alt: '', src: c.logoUrl || '/c/' + c.slug + '/icon.svg', onerror: e => { e.target.onerror = null; if (!/\/icon\.svg$/.test(e.target.src)) e.target.src = '/c/' + c.slug + '/icon.svg'; } });
  const conLinks = c => [
    link('verwaltung', conHref(c, 'verwaltung'), 'kompass', T('Verwaltung'), null, null, toStart),
    c.signups === false ? null : link('anmeldungen', conHref(c, 'anmeldungen'), 'personen', T('Anmeldungen'), T('Anmeld.')),
    c.board === false ? null : link('pinnwand', conHref(c, 'pinnwand'), 'pin', T('Pinnwand'))];

  function build() {
    const c = role === 'orga' ? { slug: HERE } : chosen(), out = role === 'admin' ? T('Abmelden') : T('Beenden');
    const pick = role === 'admin' && c ? el('button', { class: 'ls-b ls-pick', type: 'button', id: 'ls-pick', 'aria-expanded': 'false', 'aria-controls': 'ls-menu', 'aria-label': tf('Con wechseln (gewählt: {*})', c.name || c.slug), title: T('Con wechseln'), style: /^#[0-9a-f]{6}$/i.test(c.color || '') ? '--ls-c:' + c.color : null, onclick: () => { const twice = Date.now() - tapped < 700; tapped = Date.now(); if (twice) goStart(c); else menu(!opened()); } },
      logo(c), el('span', { class: 'ls-t', text: c.name || c.slug }), ico('auf', 'ls-auf')) : null;
    const next = el('nav', { class: 'leiste' + (PAGE === 'pinnwand' ? '' : ' ls-rand'), id: 'leiste', translate: 'no', 'aria-label': T('Schnellzugriff') },
      el('div', { class: 'ls-in' },
        role === 'admin' ? [link('cons', '/#/', 'haus', T('Cons'), null, T('Alle Cons')), link('einstellungen', '/#/einstellungen', 'zahnrad', T('Einstellungen'), T('Einstell.'), T('Einstellungen für alle Cons'))]
          : el('span', { class: 'ls-b ls-role' }, ico('schild'), label(T('Orga'))),
        c ? [el('span', { class: 'ls-sep', 'aria-hidden': 'true' }), el('div', { class: 'ls-con' }, pick, conLinks(c))] : null,
        el('button', { class: 'ls-b ls-end', type: 'button', onclick: leave, title: role === 'admin' && store.get('cv.adminUser') ? tf('Angemeldet als {*}', store.get('cv.adminUser')) : null }, ico('raus'), label(out))),
      pick ? el('div', { class: 'ls-menu', id: 'ls-menu', hidden: true }, el('h2', { text: T('Con wechseln') }),
        sorted().map(x => el('a', { href: switchHref(x, x.slug === c.slug), 'aria-current': x.slug === c.slug ? 'true' : null, onclick: e => { store.set(LAST, x.slug); menu(false); if (x.slug === HERE) toStart(e); } }, logo(x),
          el('span', { class: 'ls-n' }, el('b', { text: x.name }), el('small', { text: state(x) + ' · ' + days(x) })), x.slug === c.slug ? ico('haken', 'ls-ok') : null)),
        el('div', { class: 'ls-more' },
          c.signups === false ? null : el('a', { href: '/c/' + c.slug + '/anmeldung#vorschau-con' }, ico('formular'), T('Anmeldeseite (Vorschau)')),
          el('a', { href: '/#/neu', onclick: () => menu(false) }, ico('plus'), T('Neue Con')),
          el('button', { type: 'button', class: 'ls-out', onclick: leave }, ico('raus'), out))) : null);
    return next;
  }
  const opened = () => !!nav && !!nav.querySelector('.ls-menu:not([hidden])');
  function menu(open, focus) {
    const m = nav && nav.querySelector('.ls-menu'), b = nav && nav.querySelector('.ls-pick'); if (!m) return;
    m.hidden = !open; b.setAttribute('aria-expanded', String(open));
    if (open && !small.matches) { const r = b.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + 'px'; m.style.transform = 'none'; } else { m.style.left = ''; m.style.transform = ''; }
    if (!open && focus) b.focus();
  }
  /** Leiste (neu) aufbauen: nach An- und Abmelden, neuer Con-Liste, Wechsel des Bereichs. */
  function sync() {
    const was = role; role = whoAmI();
    if (was === 'admin' && role !== 'admin') { store.set(CONS, ''); store.set(AT, ''); store.set(LAST, ''); store.set(UP, ''); cons = []; }
    if (HERE && role === 'admin') store.set(LAST, HERE);
    if (!role) { nav && nav.remove(); nav = null; root.removeAttribute('data-leiste'); hide(false); strip(); return; }
    root.setAttribute('data-leiste', role);
    const keep = nav && nav.contains(document.activeElement) ? document.activeElement.id : '', open = opened(), next = build(), a = area();
    if (nav && nav.isConnected) nav.replaceWith(next); else document.body.prepend(next);
    nav = next;
    [...nav.querySelectorAll('[data-area]')].find(x => x.dataset.area === a)?.setAttribute('aria-current', 'page');
    if (was !== role) refresh();
    if (open) menu(true); if (keep) document.getElementById(keep)?.focus({ preventScroll: true });
    if (away) nav.classList.add('ls-weg');
    strip(); look();
  }
  /** Abmelden bzw. Orga-Modus beenden. Die Seite kann es selbst übernehmen (Startseite, Pinnwand: Ereignis „cv-leiste-ende“ abfangen). */
  async function leave() {
    menu(false);
    if (!dispatchEvent(new CustomEvent('cv-leiste-ende', { cancelable: true, detail: role }))) return;
    if (role === 'admin') { const t = store.get(TOKEN); store.set(TOKEN, ''); await fetch('/api/admin/logout', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t }, body: '{}', keepalive: true }).catch(() => {}); location.href = '/'; }
    else { store.set('cv.' + HERE + '.orgaSession', ''); store.set('cv.' + HERE + '.orgaKey', ''); location.href = '/c/' + HERE; }
  }

  /* ---------- Con-Liste ---------- */
  function setCons(list) {
    cons = (list || []).map(c => ({ slug: c.slug, name: c.name, firstDay: c.firstDay, lastDay: c.lastDay, status: c.status, board: c.board !== false, signups: c.signups !== false, logoUrl: c.logoUrl || '', color: c.color || '' }));
    if (!store.get(TOKEN)) return; // Besucher: nichts merken
    store.set(CONS, JSON.stringify(cons)); store.set(AT, String(Date.now())); sync();
  }
  /** Name, Logo oder Module einer Con haben sich gerade geändert (Verwaltung): gleich übernehmen. */
  function patch(slug, x) {
    const c = cons.find(y => y.slug === slug); if (!c || role !== 'admin' || Object.keys(x).every(k => c[k] === x[k])) return;
    Object.assign(c, x); store.set(CONS, JSON.stringify(cons)); sync();
  }
  /** Startseite lädt die Liste selbst; sonst höchstens einmal je Minute, damit die Leiste kaum Abfragen kostet. */
  async function refresh() {
    if (role !== 'admin' || PAGE === 'start') return;
    if (Date.now() - Number(store.get(AT) || 0) < 60000 && cons.some(c => c.slug === HERE)) return;
    try {
      const t = store.get(TOKEN), r = await fetch('/api/cons', { headers: { authorization: 'Bearer ' + t } }), d = await r.json();
      if (r.ok && 'archiveDeleteMonths' in d) setCons(d.cons); // nur Admins bekommen dieses Feld
      else if (r.ok && PAGE === 'pinnwand' && store.get(TOKEN) === t) { // Anmeldung abgelaufen: als Gast weiter, statt Knöpfe zu zeigen, die nirgends hinführen (die Verwaltung meldet es selbst)
        store.set(TOKEN, ''); if (!store.get(TOKEN) && performance.now() < 8000) location.reload(); else sync(); // später nicht neu laden: Es könnte schon etwas eingetippt sein
      }
    } catch { /* ohne Netz: das Gemerkte genügt */ }
  }

  /* ---------- „Update verfügbar“: nur für den Haupt-Admin, auf jeder Seite außer dort, wo der große Hinweis steht ---------- */
  let bar = null, looking = false, tried = 0;
  const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
  /** Gemerktes Ergebnis { who, at, own, v }: So steht der Streifen beim nächsten Seitenaufruf sofort da. Gilt nur für diese Anmeldung. */
  const known = () => { try { const u = JSON.parse(store.get(UP) || '{}'); return u.who === store.get(TOKEN).slice(-10) ? u : {}; } catch { return {}; } };
  const learn = x => { store.set(UP, JSON.stringify({ ...known(), who: store.get(TOKEN).slice(-10), ...x })); strip(); };
  const ask = async (path, body) => { const r = await fetch('/api/' + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + store.get(TOKEN) }, body: body && JSON.stringify(body) }), d = await window.CV.json(r); if (!r.ok) throw new Error(d.error || T('Keine Verbindung zum Server.')); return d; };
  /** Neueste Version im Original-Projekt. */
  const latest = async () => (await (await fetch('https://raw.githubusercontent.com/floppi77/con-verwaltung/main/package.json', { cache: 'no-store' })).json()).version || '';
  /** Höchstens alle fünf Minuten nachsehen. Ging es schief (kein Netz, Seite gleich wieder verlassen), versucht es die nächste Seite erneut. */
  async function look() {
    if (role !== 'admin' || looking || Date.now() - (known().at || 0) < 300000 || Date.now() - tried < 60000) return;
    looking = true; tried = Date.now(); const t = store.get(TOKEN); let x = null;
    try {
      const me = await ask('admin/me'); x = { own: !!me.owner && !me.demo, v: '' };
      if (x.own) { const v = await latest(); if (newer(v, window.CV_VERSION || v) && (await ask('admin/github')).dismissed !== v) x.v = v; }
    } catch { x = null; /* das Gemerkte bleibt */ }
    looking = false; if (x && store.get(TOKEN) === t) learn({ ...x, at: Date.now() });
  }
  function strip() {
    const u = known(), h = location.hash, big = PAGE === 'start' && (/^#?\/?$/.test(h) || h === '#/einstellungen/updates');
    if (role !== 'admin' || !nav || big || !u.own || !u.v || !newer(u.v, window.CV_VERSION || u.v)) { bar && bar.remove(); bar = null; return; }
    if (bar && bar.isConnected && bar.dataset.v === u.v) return;
    bar && bar.remove();
    const mine = bar = el('div', { class: 'ls-up' + (PAGE === 'pinnwand' ? '' : ' ls-rand'), id: 'ls-up', 'data-v': u.v, role: 'status', translate: 'no' },
      el('a', { href: '/#/einstellungen/updates' }, ico('neu'), el('span', {}, T('Update verfügbar'), el('span', { class: 'ls-v', text: ' (' + u.v + ')' }))),
      el('button', { type: 'button', title: T('Bis zur nächsten neuen Version ausblenden (für alle Admins)'), onclick: async e => {
        e.target.disabled = true; let msg = T('Ausgeblendet – der Hinweis kommt bei der nächsten neuen Version wieder.');
        try { await ask('admin/update-ausblenden', { version: u.v }); bar = null; learn({ v: '' }); setTimeout(() => mine.remove(), 5000); } catch (err) { msg = err.message; setTimeout(() => { mine.remove(); if (bar === mine) bar = null; strip(); }, 5000); }
        mine.replaceChildren(el('span', { text: msg }));
      } }, label(T('Hinweis nicht mehr anzeigen'), T('Nicht mehr anzeigen'))));
    nav.after(mine);
  }
  /** Startseite und Einstellungen › Updates sehen selbst nach: Ergebnis übernehmen („“ = nichts zu zeigen). */
  const update = v => { if (known().at) learn({ v }); };

  /* ---------- Kleine Bildschirme: beim Herunterscrollen macht die Leiste Platz, beim Hochscrollen ist sie wieder da ---------- */
  let lastY = 0, run = 0;
  function hide(v) { if (away === v) return; away = v; root.classList.toggle('ls-zu', v); nav && nav.classList.toggle('ls-weg', v); }
  addEventListener('scroll', () => {
    const y = Math.max(0, scrollY), d = y - lastY; lastY = y;
    if (!small.matches || !nav || y < 80) return hide(false);
    if (opened()) return;
    run = Math.sign(d) === Math.sign(run) ? run + d : d;
    if (run > 40) hide(true); else if (run < -24) hide(false);
  }, { passive: true });
  small.addEventListener('change', () => { hide(false); menu(false); });

  addEventListener('hashchange', sync);
  addEventListener('cv-admin', sync);
  addEventListener('storage', e => { if (e.key === TOKEN || e.key == null) sync(); else if (e.key === UP) strip(); });
  document.addEventListener('click', e => { if (opened() && !nav.contains(e.target)) menu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && opened()) { e.stopPropagation(); menu(false, true); } });
  document.addEventListener('focusin', e => { if (!nav) return; if (nav.contains(e.target)) hide(false); else if (opened()) menu(false); });

  window.cvLeiste = { sync, setCons, patch, update };
  document.head.append(el('style', { text: CSS }));
  sync();
})();
