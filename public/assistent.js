// Einrichtungsassistent (0.59)
// 1. Nach der Ersteinrichtung: Schritt für Schritt durch die Grundeinstellungen (Sprache und Farben, Zwei-Faktor,
//    E-Mail-Versand, Updates, erste Con). Jeder Schritt lässt sich überspringen; auf der Startseite steht danach
//    „Einrichtung fortsetzen“, solange etwas offen ist (ausblendbar).
// 2. „Neue Con“: leer oder aus einer Vorlage beginnen, Eckdaten, dann per Frage, welche Teile die Con nutzt
//    („Genauer einstellen“ zeigt alle Module). Danach geht es direkt in die Verwaltung der neuen Con.
// Alles lässt sich später ändern – das steht bei jedem Schritt dabei.

const WIZ = 'cv.wiz', WIZ_HIDE = 'cv.wiz.hide', WIZ_BACK = 'cv.wiz.back', WIZ_ON = 'cv.wiz.on'; // WIZ_ON: auf diesem Gerät eingerichtet bzw. Assistent geöffnet
const store = s => ({
  get: k => { try { return s().getItem(k) || ''; } catch { return ''; } },
  set: (k, v) => { try { if (v) s().setItem(k, v); else s().removeItem(k); } catch { /* privates Fenster */ } },
});
const ses = store(() => sessionStorage), loc = store(() => localStorage);
import { ico } from './symbole.js';

/** Aus dem E-Mail-Assistenten zurück zur Einrichtung (nur wenn man von dort kam). */
export function wizBackLink(el) {
  return ses.get(WIZ_BACK) ? el('div', null, el('a', { class: 'btn btn-ghost btn-sm', href: '#/einrichtung', text: '‹ Zurück zur Einrichtung' })) : null;
}
/** Nach der Ersteinrichtung: mit Schritt 1 beginnen. */
export const startWizard = (step = 0) => { ses.set(WIZ, String(step)); loc.set(WIZ_HIDE, ''); loc.set(WIZ_ON, '1'); };

/* ---------- Grundeinstellungen nach der Ersteinrichtung ---------- */
export function setupWizard(k) {
  const { el, api, toast } = k;
  const STEPS = [
    ...(window.CV_SELF ? [] : [{ id: 'db', title: 'Standort der Datenbank' }]), // selbst gehostet: liegt auf dem eigenen Gerät
    { id: 'look', title: 'Land, Sprache und Farben' },
    { id: 'tfa', title: 'Admin-Zugang absichern' },
    { id: 'mail', title: 'E-Mail-Versand' },
    { id: 'update', title: 'Updates' },
    { id: 'con', title: 'Die erste Con' },
  ];
  /** Was ist noch offen? Zwei-Faktor, E-Mail, GitHub-Projekt, erste Con. */
  async function state() {
    const [tfa, mail, gh, use] = await Promise.all([api('admin/2fa').catch(() => ({ enabled: true })), api('admin/mail').catch(() => ({ configured: true })),
      api('admin/github').catch(() => ({ repo: '-' })), window.CV_SELF ? {} : api('admin/verbrauch').catch(() => ({}))]);
    return { tfa: !!tfa.enabled, mail: !!mail.configured, repo: gh.repo || '', con: k.cons().length > 0, region: use.region || '', place: use.place || '', eu: use.jurisdiction === 'eu', open: use.jurisdiction === 'none' };
  }
  const done = text => el('p', { class: 'wiz-done', text });
  /** Standort der Datenbank: Der Rechtsraum („Jurisdiction“) lässt sich nur beim Anlegen wählen. Die App kennt ihn vom Veröffentlichen (tools/veroeffentlichen.mjs), sonst nur die momentane Region. */
  const D1_URL = 'https://dash.cloudflare.com/?to=/:account/workers/d1', EU_GUIDE = 'https://github.com/floppi77/con-verwaltung/blob/main/docs/EU-Datenbank.md';
  function databasePlace(st) {
    const link = (href, text) => el('a', { href, target: '_blank', rel: 'noopener', text }), place = st.place, away = place && !/EUR$/.test(st.region);
    const snippet = '{ "binding": "DB", "database_name": "con-verwaltung-eu", "database_id": "…", "migrations_dir": "migrations" }';
    if (st.eu) return [done('Eure Datenbank liegt fest in der EU.'), el('p', { class: 'help', text: 'Dort stehen Namen, Adressen und Allergien eurer Gäste. Hier ist nichts zu tun, die Datenschutz-Vorlage nennt den Standort von selbst.' })];
    return [
      el('p', { class: 'help', text: 'In der Datenbank stehen Namen, Adressen und Allergien eurer Gäste. Ob sie fest in der EU bleibt, lässt sich bei Cloudflare nur beim Anlegen festlegen, nicht nachträglich.' }),
      place ? el('p', { class: away ? 'warn' : 'note', id: 'wiz-region' }, 'Eure Datenbank läuft gerade hier: ', el('b', { text: place }), '.') : null,
      el('p', { class: 'help', text: st.open ? 'Fest auf die EU beschränkt ist sie nicht. Der Ort kann sich also ändern.' : 'Hast du sie vor der Installation selbst angelegt und dabei die EU gewählt? Dann ist alles erledigt.' }),
      el('p', { class: 'help', text: st.open ? 'Wollt ihr das ändern, ist jetzt der beste Zeitpunkt, denn es steht noch fast nichts drin:' : 'Wenn nicht, ist jetzt der beste Zeitpunkt zum Wechseln, denn es steht noch fast nichts drin:' }),
      el('details', { class: 'more', id: 'wiz-eu' }, el('summary', { text: 'Datenbank in der EU anlegen (etwa 5 Minuten)' }),
        el('ol', { class: 'wiz-eu' },
          el('li', null, 'Bei Cloudflare ', link(D1_URL, 'D1 SQL database'), ' öffnen und auf „Create Database“ tippen. Name: ', el('b', { text: 'con-verwaltung-eu' })),
          el('li', { text: 'Bei „Data location“ die Auswahl „Specify jurisdiction“ nehmen, dann die EU („European Union“) und „Create“.' }),
          el('li', { text: 'Die „Database ID“ der neuen Datenbank kopieren.' }),
          el('li', null, 'In deinem GitHub-Projekt die Datei wrangler.jsonc öffnen und auf den Stift tippen. Bei „d1_databases“ Name und ID eintragen, danach „Commit changes“:', el('code', { class: 'wiz-code', text: snippet })), // i18n-ok: Dateiname und Code
          el('li', { text: 'Nach 1 bis 3 Minuten diese Seite neu laden. Die Einrichtung beginnt dann von vorn. Daran erkennst du, dass die neue Datenbank benutzt wird.' })),
        el('p', { class: 'help' }, link(EU_GUIDE, 'Ausführliche Anleitung'), el('span', { text: ', auch zum Prüfen und für den Umzug mit Daten.' })))];
  }

  async function renderWizard(main, gone) {
    if (!k.token() || k.demo()) { location.hash = '#/'; return; }
    ses.set(WIZ_BACK, '');
    main.replaceChildren(el('p', { class: 'help', text: 'Lädt …' }));
    let i = Math.min(STEPS.length - 1, Math.max(0, Number(ses.get(WIZ)) || 0));
    const st = await state(); if (gone()) return;
    const finish = () => { ses.set(WIZ, ''); location.hash = '#/'; };
    const go = async n => { if (!await k.leave()) return; if (n >= STEPS.length) return finish(); i = n; ses.set(WIZ, String(i)); draw(); scrollTo(0, 0); };
    const btn = (text, cls, onclick) => el('button', { class: 'btn ' + cls, type: 'button', text, onclick });

    function body(id) {
      if (id === 'db') return databasePlace(st);
      if (id === 'look') return [
        el('p', { class: 'help', text: 'In welchem Land sitzt ihr, und in welcher Sprache und welchen Farben erscheint die Startseite? Jede Con bekommt in ihrer Verwaltung eigene Farben.' }),
        k.landCard(), k.langCard(), k.themeCard()];
      if (id === 'tfa') return st.tfa ? [done('✓ Die Zwei-Faktor-Anmeldung ist eingeschaltet.')] : [
        el('p', { class: 'help', text: 'Empfohlen: Zusätzlich zum Passwort fragt die Anmeldung nach einem Code aus einer Authenticator-App auf deinem Handy. Wer nur dein Passwort kennt, kommt so nicht hinein. Dauert etwa 2 Minuten.' }),
        k.tfaSetup({ post: (p, b) => api(p, b), toast, instance: k.status().instanceName, onDone: () => { st.tfa = true; go(i + 1); }, onCancel: () => go(i + 1), cancelText: 'Überspringen' })];
      if (id === 'mail') return st.mail ? [done('✓ Der E-Mail-Versand ist eingerichtet.')] : [
        el('p', { class: 'help', text: 'Ohne E-Mail-Versand gehen keine Anmeldebestätigungen, Zusagen, Rundmails, Einladungen und „PIN vergessen“-Mails raus. Nutzt ihr nur die Pinnwand, braucht ihr ihn nicht.' }),
        el('p', { class: 'help', text: 'Möglich über ein eigenes Postfach (z. B. GMX, WEB.DE, Proton Mail), einen Versanddienst (Brevo, Mailjet, Mailgun) oder ein Google-Konto. Ein eigener Assistent führt dich mit Testmail hindurch, etwa 5 bis 10 Minuten.' }),
        el('div', null, el('a', { class: 'btn btn-primary', href: '#/e-mail-versand', text: 'E-Mail-Versand einrichten', onclick: () => ses.set(WIZ_BACK, '1') }))];
      if (id === 'update') {
        if (st.repo === '-') return [done('✓ Du brauchst keine Update-Funktion (z. B. weil du selbst vom PC aus veröffentlichst).')];
        if (st.repo) return [done('✓ Dein GitHub-Projekt: github.com/' + st.repo), el('p', { class: 'help', text: 'Gibt es eine neue Version, steht oben auf der Startseite ein Hinweis mit dem Knopf „Update holen“.' })];
        const inp = el('input', { type: 'text', placeholder: 'https://github.com/dein-name/con-verwaltung', 'aria-label': 'Adresse deines GitHub-Projekts', autocapitalize: 'none', spellcheck: 'false' });
        const err = el('div', { class: 'err', role: 'alert' });
        const save = async repo => {
          err.textContent = '';
          try { st.repo = (await api('admin/github', { repo })).repo || repo; go(i + 1); } catch (e) { err.textContent = e.message; }
        };
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') save(inp.value); });
        return [
          el('p', { class: 'help', text: 'Neue Versionen der Con-Verwaltung holst du später mit einem Klick über GitHub. Eure Daten und Einstellungen bleiben. Dafür trägst du einmal die Adresse deines GitHub-Projekts ein: die Kopie, die der Deploy-Knopf angelegt hat, z. B. github.com/anna/con-verwaltung.' }),
          inp, err,
          el('div', { class: 'row', style: 'justify-content:flex-start' }, btn('Speichern', 'btn-primary', () => save(inp.value)),
            btn('Brauche ich nicht', 'btn-ghost', () => save('-'))),
          el('p', { class: 'help', text: '„Brauche ich nicht“ passt, wenn du selbst vom PC aus veröffentlichst.' })];
      }
      // erste Con
      return st.con ? [done('✓ Es gibt schon eine Con.'), el('p', { class: 'help', text: 'Weitere legst du auf der Startseite mit „+ Neue Con“ an.' })] : [
        el('p', { class: 'help', text: 'Jetzt die erste Con: Name, Ort, Termine und welche Teile ihr nutzt (Pinnwand, Anmeldung, Essen). Dauert etwa 2 Minuten.' }),
        el('div', null, el('a', { class: 'btn btn-primary', href: '#/neu', text: 'Erste Con anlegen', onclick: () => ses.set(WIZ, '') }))];
    }
    function draw() {
      const s = STEPS[i], last = i === STEPS.length - 1;
      const isDone = { db: true, look: true, tfa: st.tfa, mail: st.mail, update: !!st.repo, con: st.con }[s.id];
      const nav = el('div', { class: 'row wiz-nav' },
        i ? btn('Zurück', 'btn-ghost', () => go(i - 1)) : null,
        // Zwei-Faktor bringt eigenes „Überspringen“ mit; sonst: erledigt → Weiter, offen → Überspringen
        s.id === 'tfa' && !isDone ? null : btn(isDone ? (last ? 'Fertig' : 'Weiter') : (last ? 'Später' : 'Überspringen'), isDone ? 'btn-primary' : 'btn-ghost', () => go(i + 1)));
      main.replaceChildren(el('div', { class: 'card narrow wiz' },
        el('div', { class: 'steps', 'aria-hidden': 'true' }, STEPS.map((_, j) => el('span', { class: j <= i ? 'on' : null }))),
        el('p', { class: 'wiz-count', text: 'Einrichtung · Schritt ' + (i + 1) + ' von ' + STEPS.length }),
        el('h2', { style: 'margin:0', text: s.title }),
        ...body(s.id),
        s.id === 'db' && st.eu ? null : el('p', { class: 'wiz-later', text: s.id === 'con' ? 'Cons legst du jederzeit auf der Startseite an.' : s.id === 'db' ? 'Ist euch der Standort egal, tippe einfach auf „Weiter“.' : 'Das kannst du später jederzeit unter Einstellungen ändern.' }),
        nav,
        el('a', { class: 'wiz-end', href: '#/', text: 'Einrichtung beenden und zur Startseite', onclick: () => ses.set(WIZ, '') })));
    }
    draw();
  }

  /** Startseite: „Einrichtung fortsetzen“, solange etwas offen ist. quiet(): ob die Karte gezeigt werden kann – dann schweigen E-Mail- und Update-Hinweis. */
  // nur nach einer Einrichtung mit Assistent (bzw. wenn er geöffnet wurde) – bestehende Instanzen bekommen nach dem Update keine neue Karte
  const quiet = () => !!k.token() && !k.demo() && !!loc.get(WIZ_ON) && !loc.get(WIZ_HIDE);
  function resumeCard() {
    const box = el('div', { class: 'note wiz-resume', hidden: true });
    if (!quiet()) return box;
    state().then(st => {
      const at = id => STEPS.findIndex(s => s.id === id);
      const open = [[!st.con, 'erste Con', at('con')], [!st.mail, 'E-Mail-Versand', at('mail')], [!st.tfa, 'Zwei-Faktor-Anmeldung', at('tfa')], [!st.repo, 'Updates', at('update')]].filter(x => x[0] && x[2] >= 0);
      if (!open.length) return;
      const first = Math.min(...open.map(x => x[2]));
      box.hidden = false;
      box.replaceChildren(
        el('div', null, el('b', { text: 'Einrichtung fortsetzen' }), '. Noch offen: ', ...open.flatMap((x, j) => [j ? ', ' : '', el('span', { text: x[1] })]), '.'),
        el('div', { class: 'row', style: 'justify-content:flex-start;gap:8px' },
          el('a', { class: 'btn btn-primary btn-sm', href: '#/einrichtung', text: 'Fortsetzen', onclick: () => ses.set(WIZ, String(first)) }),
          el('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Ausblenden', onclick: () => {
            loc.set(WIZ_HIDE, '1'); box.hidden = true; toast('Ausgeblendet. Den Einrichtungsassistenten findest du unter Einstellungen.', 6000); k.rerender();
          } })));
    }).catch(() => {});
    return box;
  }
  return { renderWizard, resumeCard, quiet };
}

/* ---------- Neue Con: leer oder Vorlage → Eckdaten → Module ---------- */
// Fragen statt 21 Schalter: je Frage ein Hauptschalter, darunter Extras. Alles andere bleibt, wie es ist (Standard: an).
const QUESTIONS = [
  { ids: ['pinnwand'], ic: '📌', title: 'Spieltisch-Pinnwand', desc: 'Tische eröffnen und mitspielen, live auf allen Handys, mit Warteliste, Räumen und Push-Nachrichten.',
    extras: [[['raeume'], 'Räume und Tischnummern, Tischaufsteller mit QR-Code'], [['spiele', 'wunschspiele'], 'Mitgebrachte Spiele und Wunschspiele'], [['flohmarkt'], 'Flohmarkt'], [['programm', 'meinplan'], 'Programm (Begrüßung, Turniere …) und „Mein Plan“']] },
  { ids: ['anmeldung'], ic: '📝', title: 'Anmeldung', desc: 'Anmeldeformular mit Plätzen, Warteliste, Preisen und Zahlung; Teilnehmerliste und Namensschilder.',
    extras: [[['zahlung'], 'Kostenpflichtig: Preise, Tarife und Zahlung'], [['zimmer'], 'Wir bieten Zimmer an (sonst kümmert sich jeder selbst um die Übernachtung)']] },
  { ids: ['essen'], ic: '🍽️', title: 'Essen', desc: 'Essensplan, Essensabfragen und eine Übersicht für die Küche mit Allergien.',
    extras: [[['selbstversorger', 'rezepte'], 'Selbstversorger: Kochen, Einkaufen, Rezepte']] },
];
/** Wirksame Module wie auf dem Server: an, wenn selbst an und alles an, was es braucht. */
function effective(catalog, choice) {
  const by = new Map(catalog.map(m => [m.id, m])), out = {};
  const on = id => {
    if (id in out) return out[id];
    const m = by.get(id); out[id] = false; // Schutz vor Kreisen
    out[id] = !!m && choice[id] !== false && m.needs.every(on) && (!m.needsAny || m.needsAny.some(on));
    return out[id];
  };
  catalog.forEach(m => on(m.id));
  return out;
}

export function newConWizard(k) {
  const { el, api, toast } = k;
  return async function renderNewCon(main, gone) {
    if (!k.token()) { location.hash = '#/'; return; }
    main.replaceChildren(el('p', { class: 'help', text: 'Lädt …' }));
    let saved = [];
    try { saved = (await api('admin/vorlagen')).templates || []; } catch { /* ohne gesicherte Vorlagen */ }
    if (gone()) return;
    const sources = () => k.cons().length + saved.length > 0;
    const err = el('div', { class: 'err', role: 'alert' });
    const con = k.conFields('n-', [...k.cons()].sort((a, b) => b.firstDay.localeCompare(a.firstDay))[0]?.timeZone);
    const visible = el('input', { type: 'checkbox', id: 'n-vis', checked: !k.cons().length }); // erste Con: gleich sichtbar, wie früher bei der Einrichtung
    const tpl = el('select', { id: 'n-tpl', class: 'wiz-select' });
    const fillTpl = () => {
      const v = tpl.value;
      tpl.replaceChildren(...[
        k.cons().length ? el('optgroup', { label: 'Cons' }, ...k.cons().map(x => el('option', { value: x.slug, text: x.name + ' (' + k.rangeTxt(x) + ')' }))) : null,
        saved.length ? el('optgroup', { label: 'Gesicherte Vorlagen' }, ...saved.map(t => el('option', { value: 'tpl:' + t.id, text: t.name + ' (' + k.rangeTxt(t) + ')' }))) : null].filter(Boolean));
      if (v) tpl.value = v;
    };
    fillTpl();
    const del = el('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Diese Vorlage löschen' });
    del.addEventListener('click', async () => {
      const t = saved.find(x => 'tpl:' + x.id === tpl.value);
      if (!t || !confirm('Vorlage „' + t.name + '“ löschen? Die Cons selbst bleiben, wie sie sind.')) return;
      try { await api('admin/vorlagen/loeschen', { id: t.id }); saved = saved.filter(x => x !== t); fillTpl(); draw(); toast('Vorlage gelöscht.'); }
      catch (e) { err.textContent = e.message; }
    });
    let step = sources() ? 1 : 2, mode = sources() ? '' : 'leer';
    let pre = null, choice = null, touched = false, custom = false, detail = false, checkedFor = '';
    const key = () => mode + '|' + (mode === 'tpl' ? tpl.value : ''); // Quelle der Modulwahl: leer oder welche Vorlage
    // Zurück und Vorlagenwechsel behalten auch einen bewusst geleerten Ort je Quelle.
    const places = new Map();
    con.place.addEventListener('input', () => places.set(key(), con.place.value));
    function syncPlace() {
      const isSaved = tpl.value.startsWith('tpl:');
      del.hidden = !isSaved;
      const source = mode !== 'tpl' ? null : isSaved ? saved.find(t => 'tpl:' + t.id === tpl.value) : k.cons().find(c => c.slug === tpl.value);
      con.place.value = places.get(key()) ?? source?.place ?? '';
      con.times(source); // Beginn und Ende der Vorlage, solange sie niemand geändert hat
    }
    tpl.addEventListener('change', syncPlace);
    const btn = (text, cls, onclick, type) => el('button', { class: 'btn ' + cls, type: type || 'button', text, onclick });
    const count = n => el('p', { class: 'wiz-count', text: 'Neue Con · Schritt ' + n + ' von ' + (sources() ? 3 : 2) });

    async function create(withModules) {
      err.textContent = ''; if (step === 2 && !con.check()) return;
      const v = con.values();
      const body = { ...v, status: visible.checked ? 'active' : 'draft', copyFrom: mode === 'tpl' ? tpl.value : undefined,
        modules: withModules && (mode === 'leer' || touched) ? choice : undefined };
      try {
        const r = await api('cons', body);
        toast('Con angelegt.');
        location.href = '/c/' + encodeURIComponent((r.con && r.con.slug) || v.slug) + '/verwaltung';
      } catch (e) {
        err.textContent = e.message;
        if (/Kürzel/.test(e.message)) { if (step === 3) { step = 2; draw(); } err.textContent = ''; con.slugError(e.message); } // vergeben oder reserviert: Meldung am Feld
      }
    }
    async function toModules() {
      err.textContent = ''; if (!con.check()) return;
      try {
        const r = await api('cons', { ...con.values(), copyFrom: mode === 'tpl' ? tpl.value : undefined, dryRun: true });
        // andere Quelle (anderer Weg, andere Vorlage): Auswahl neu von der Vorlage bzw. „alles an“; geänderte Eckdaten behalten die Wahl
        if (key() !== checkedFor || !choice) { choice = { ...r.choice }; touched = false; custom = mode === 'leer'; detail = false; }
        pre = r; checkedFor = key(); step = 3; draw();
      } catch (e) { err.textContent = e.message; }
    }

    /* Schritt 1: Wie beginnen? */
    function stepStart() {
      const card = (v, title, sub) => el('label', { class: 'radio-card wiz-pick' },
        el('input', { type: 'radio', name: 'n-mode', value: v, checked: mode === v, onchange: () => { mode = v; } }),
        el('span', null, el('b', { text: title }), el('small', { text: sub })));
      const form = el('form', { class: 'card narrow wiz', novalidate: true }, count(1), el('h2', { style: 'margin:0', text: 'Neue Con: Wie möchtest du beginnen?' }), err,
        el('div', { role: 'radiogroup', 'aria-label': 'Wie möchtest du beginnen?', class: 'wiz-picks' },
          card('leer', 'Leer beginnen', 'Alles frisch. Gleich danach wählst du, welche Teile eure Con nutzt.'),
          card('tpl', 'Aus einer Vorlage oder früheren Con', 'Übernimmt Aussehen, Module, Räume und Tische, die Anmeldung mit Preisen und Zimmern, den Essensplan und mehr. Termine werden verschoben; Personen und Anmeldungen bleiben bei der alten Con.')),
        el('div', { class: 'row wiz-nav' }, el('a', { class: 'btn btn-ghost', href: '#/', text: 'Abbrechen' }), btn('Weiter', 'btn-primary', null, 'submit')));
      form.addEventListener('submit', ev => { ev.preventDefault(); if (!mode) { err.textContent = 'Bitte „Leer beginnen“ oder „Aus einer Vorlage“ wählen.'; return; } step = 2; draw(); });
      return form;
    }
    /* Schritt 2: Eckdaten */
    function stepData() {
      syncPlace();
      const go = btn('Weiter', 'btn-primary', null, 'submit');
      const form = el('form', { class: 'card narrow wiz', novalidate: true }, count(sources() ? 2 : 1),
        el('h2', { style: 'margin:0', text: mode === 'tpl' ? 'Vorlage und Eckdaten' : 'Eckdaten der Con' }), err,
        mode === 'tpl' ? el('div', { class: 'f' }, el('label', { for: 'n-tpl', text: 'Einstellungen übernehmen von' }), tpl,
          el('p', { class: 'help', text: 'Termine werden um den Abstand der ersten Tage verschoben. Im nächsten Schritt siehst du die Vorschau.' }), del) : null,
        ...con.nodes,
        el('label', { class: 'f', style: 'display:flex;gap:10px;align-items:center;font-weight:600' }, visible, 'Gleich für alle sichtbar (sonst Entwurf)'),
        el('p', { class: 'help', text: 'Als Entwurf sehen sie nur Admins und Orga. Veröffentlichen kannst du sie später mit einem Klick auf der Startseite.' }),
        el('div', { class: 'row wiz-nav' },
          sources() ? btn('Zurück', 'btn-ghost', () => { step = 1; draw(); }) : el('a', { class: 'btn btn-ghost', href: '#/', text: 'Abbrechen' }),
          mode === 'leer' ? btn('Ohne Fragen anlegen', 'btn-ghost', async e => { e.target.disabled = true; await create(false); e.target.disabled = false; }) : null,
          go));
      form.addEventListener('submit', async ev => { ev.preventDefault(); go.disabled = true; await toModules(); go.disabled = false; });
      return form;
    }
    /* Schritt 3: Was nutzt eure Con? */
    function stepModules() {
      const eff = effective(pre.catalog, choice), byId = new Map(pre.catalog.map(m => [m.id, m]));
      const set = (ids, v) => { ids.forEach(id => { choice[id] = v; }); touched = true; draw(true); };
      const allOn = ids => ids.every(id => choice[id] !== false);
      const sw = (ids, label, sub, small, ic) => el('label', { class: 'wiz-sw' + (small ? ' wiz-sw-sm' : '') },
        el('input', { type: 'checkbox', role: 'switch', 'data-k': ids.join(), checked: allOn(ids), onchange: e => set(ids, e.target.checked) }),
        el('span', null, el('b', null, ic ? ico(ic) : null, ic ? ' ' : null, el('span', { text: label })), sub ? el('small', { text: sub }) : null));
      const questions = () => QUESTIONS.map(q => el('div', { class: 'wiz-q' }, sw(q.ids, q.title, q.desc, false, q.ic),
        allOn(q.ids) && eff[q.ids[0]] !== false ? el('div', { class: 'wiz-extras' }, q.extras.map(([ids, label]) => sw(ids, label, null, true))) : null));
      const full = () => {
        const areas = [...new Set(pre.catalog.map(m => m.area))];
        return el('div', { class: 'wiz-full' }, areas.map(a => el('div', { class: 'wiz-area' }, el('h3', { text: a }),
          pre.catalog.filter(m => m.area === a).map(m => {
            const missing = choice[m.id] !== false && !eff[m.id] ? [...m.needs, ...(m.needsAny || [])].filter(n => !eff[n]).map(n => byId.get(n)?.title || n) : [];
            return el('div', null, sw([m.id], m.title, m.short, true, m.ic),
              missing.length ? el('p', { class: 'help wiz-need' }, el('span', { text: 'Wirkt erst mit:' }), ' ', ...missing.flatMap((t, j) => [j ? ', ' : '', el('span', { text: t })])) : null);
          }))));
      };
      const onList = pre.catalog.filter(m => eff[m.id]), offList = pre.catalog.filter(m => !eff[m.id]);
      const names = list => list.flatMap((m, j) => [j ? ', ' : '', el('span', { class: 'wiz-mod' }, ico(m.ic), ' ', el('span', { text: m.title }))]);
      const ok = eff.pinnwand || eff.anmeldung;
      const p = pre.preview;
      const previewBox = p ? el('details', { class: 'wiz-preview' }, el('summary', { text: 'Vorschau: verschobene Termine' }),
        el('p', { class: 'help', text: p.offsetDays === 0 ? 'Gleicher erster Tag, die Termine bleiben.' : p.offsetDays === 1 ? 'Alle Termine einen Tag später.' : p.offsetDays === -1 ? 'Alle Termine einen Tag früher.' : p.offsetDays > 0 ? 'Alle Termine ' + p.offsetDays + ' Tage später.' : 'Alle Termine ' + (-p.offsetDays) + ' Tage früher.' }),
        p.changes.length ? el('ul', { class: 'tpl-list' }, p.changes.map(c => el('li', null, el('span', { text: c.what }), c.name ? ' „' + c.name + '“' : '', ': ',
          el('s', { text: k.stampTxt(c.from) }), ' → ', el('b', { text: k.stampTxt(c.to) })))) : el('p', { class: 'help', text: 'Die Vorlage hat keine Termine.' }),
        p.dropped.length ? el('p', { class: 'tpl-warn', role: 'note', text: 'Diese Tage liegen außerhalb der neuen Con und fallen weg: ' + p.dropped.map(k.stampTxt).join(', ') }) : null,
        el('p', { class: 'help', text: 'Die Anmeldung bleibt zu, Essensabfragen auf der Pinnwand kommen ausgeschaltet.' })) : null;
      if (p && p.dropped.length) previewBox.open = true;
      const go = btn('Con anlegen', 'btn-primary', async e => { e.target.disabled = true; await create(true); e.target.disabled = !ok; });
      go.disabled = !ok;
      return el('div', { class: 'card narrow wiz' }, count(sources() ? 3 : 2),
        el('h2', { style: 'margin:0', text: 'Was nutzt eure Con?' }), err,
        mode === 'tpl' && !custom
          ? [el('p', { class: 'help', text: 'Aus der Vorlage übernommen. So passt es meistens schon.' }),
             el('div', { class: 'wiz-sum' }, el('b', { text: 'An:' }), ' ', ...names(onList)),
             offList.length ? el('div', { class: 'wiz-sum wiz-sum-off' }, el('b', { text: 'Aus:' }), ' ', ...names(offList)) : null,
             el('div', null, btn('Anpassen', 'btn-soft btn-sm', () => { custom = true; draw(true); }))]
          : [el('p', { class: 'help', text: 'Schalte ein, was ihr braucht. Was aus ist, verschwindet aus Pinnwand, Anmeldung und Verwaltung. So bleibt alles übersichtlich.' }),
             ...(detail ? [full()] : questions()),
             el('div', null, btn(detail ? 'Weniger anzeigen' : 'Genauer einstellen (alle Module)', 'btn-ghost btn-sm', () => { detail = !detail; draw(true); })),
             el('div', { class: 'wiz-sum' }, el('b', { text: 'Damit an:' }), ' ', ...(onList.length ? names(onList) : [el('span', { text: 'nichts' })]))],
        ok ? null : el('div', { class: 'err', role: 'alert', text: 'Mindestens „Pinnwand“ oder „Anmeldung“ muss an sein.' }),
        eff.pinnwand && eff.anmeldung ? el('p', { class: 'help', text: 'Gut zu wissen: Mit Anmeldung ist die Pinnwand automatisch nur für Angemeldete. Ändern kannst du das in der Verwaltung unter Pinnwand › Personen & PINs.' }) : null,
        previewBox,
        el('p', { class: 'wiz-later', text: 'Das kannst du später jederzeit in der Verwaltung der Con unter Con › Module ändern. Beim Ausschalten bleiben die Daten erhalten.' }),
        el('div', { class: 'row wiz-nav' }, btn('Zurück', 'btn-ghost', () => { step = 2; draw(); }), go));
    }
    /** same: nur umgeschaltet – Scrollposition und Fokus bleiben; sonst neuer Schritt von oben. */
    function draw(same) {
      if (!same) err.textContent = ''; // alte Meldung gehört zum vorigen Schritt
      const y = scrollY, f = same && document.activeElement && document.activeElement.getAttribute('data-k');
      main.replaceChildren(step === 1 ? stepStart() : step === 2 ? stepData() : stepModules());
      if (same) { scrollTo(0, y); if (f) [...main.getElementsByTagName('input')].find(x => x.getAttribute('data-k') === f)?.focus(); return; }
      scrollTo(0, 0);
      if (step === 2 && !con.values().name) con.focus();
    }
    draw();
  };
}
