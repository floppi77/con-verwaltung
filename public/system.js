// Einstellungen › System: „Datensicherung“ (Liste, jetzt sichern, herunterladen, hochladen, zurückspielen) und „Störungen“; dazu Zugang & Konten › „Datenauskunft“.
import { T, tf } from './verwaltung-i18n.js';
const loc = () => window.CV?.locale || 'de-DE';
const when = ms => new Date(ms).toLocaleString(loc(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const ago = ms => { const m = Math.max(0, Math.round((Date.now() - ms) / 6e4)); return m < 1 ? T('gerade eben') : m === 1 ? T('vor einer Minute') : m < 60 ? tf('vor {*} Minuten', m) : m < 90 ? T('vor einer Stunde') : m < 48 * 60 ? tf('vor {*} Stunden', Math.round(m / 60)) : tf('vor {*} Tagen', Math.round(m / 1440)); };
const size = b => (b < 1e6 ? Math.max(1, Math.round(b / 1e3)) + ' KB' : (b / 1e6).toLocaleString(loc(), { maximumFractionDigits: 1 }) + ' MB');

/** Eine Sicherung als Datei laden (nur Haupt-Admin). rootApi: Aufruf mit voller Adresse. */
export async function downloadBackup(el, rootApi, b) {
  let after = 0, head = null; const parts = [];
  do { const r = await rootApi('/api/admin/sicherung/datei?id=' + b.id + '&nach=' + after); head = r.head; parts.push(...r.parts); after = r.next; } while (after); // i18n-ok: Adresse
  const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ ...head, parts })], { type: 'application/json' })), download: 'con-verwaltung-sicherung-' + new Date(b.atMs).toLocaleDateString('sv-SE') + '.json' });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
}
/** Vor einem Update: mit einem Tipp sichern. Der Haupt-Admin kann die Sicherung danach zusätzlich als Datei laden (freiwillig). */
export function backupBeforeUpdate(el, rootApi) {
  const line = el('span', { class: 'help', style: 'margin:0', role: 'status', text: T('Lädt …') }), err = el('div', { class: 'err', role: 'alert' });
  let owner = false, last = null;
  const run = async (b, wait, fn) => {
    const label = b.textContent; err.replaceChildren(); save.disabled = load.disabled = true; b.textContent = wait;
    try { await fn(); } catch (e) { err.replaceChildren(e.message + ' ', el('a', { href: '#/einstellungen/sicherung', text: T('Datensicherung öffnen') })); }
    b.textContent = label; save.disabled = load.disabled = false;
  };
  const save = el('button', { class: 'btn btn-soft btn-sm', type: 'button', disabled: true, onclick: () => run(save, T('Sichert …'), async () => { last = (await rootApi('/api/admin/sicherung', {})).backups[0]; show(T('✓ Gesichert.')); }) }, T('Jetzt sichern'));
  const load = el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => run(load, T('Lädt …'), async () => { await downloadBackup(el, rootApi, last); show(T('✓ Heruntergeladen. Die Datei enthält persönliche Daten, bewahre sie sicher auf.')); }) }, T('Herunterladen'));
  const extra = el('div', { class: 'row', style: 'justify-content:flex-start;gap:6px 12px;flex-wrap:wrap;align-items:center', hidden: true }, load, el('span', { class: 'help', style: 'margin:0', text: T('Freiwillig: zusätzlich als Datei auf deinem Gerät') }));
  const show = text => { line.textContent = text; extra.hidden = !(owner && last); };
  rootApi('/api/admin/sicherung').then(d => { owner = d.owner; last = d.backups[0] || null; save.disabled = false; show(last ? tf('Letzte Sicherung {*}', ago(last.atMs)) : T('Noch keine Sicherung')); }).catch(e => { line.textContent = e.message; });
  return el('div', { style: 'display:grid;gap:8px' }, el('b', { text: T('1. Daten sichern') }), el('div', { class: 'row', style: 'justify-content:flex-start;gap:6px 12px;flex-wrap:wrap;align-items:center' }, save, line), extra, err);
}

export function backupSection(k) {
  const { el, rootApi, toast, help } = k, B = '/api/admin/sicherung';
  let d = null, err = '', busy = '', open = null; // open: Vergleich zu einer Sicherung
  const load = () => rootApi(B).then(r => { d = r; err = ''; }).catch(e => { err = e.message; }).finally(() => k.render());
  const KIND = { auto: T('Automatisch'), hand: T('Von Hand'), vorher: T('Vor dem Zurückspielen'), datei: T('Hochgeladene Datei') };
  const run = async (what, fn) => { if (busy) return; busy = what; k.render(); try { await fn(); } catch (e) { toast(e.message, 7000); } busy = ''; k.render(); };
  const NAMES = [['cons', T('1 Con'), n => tf('{*} Cons', n)], ['registrations', T('1 Anmeldung'), n => tf('{*} Anmeldungen', n)], ['game_tables', T('1 Tisch'), n => tf('{*} Tische', n)],
    ['people', T('1 Name auf der Pinnwand'), n => tf('{*} Namen auf der Pinnwand', n)], ['accounts', T('1 Benutzerkonto'), n => tf('{*} Benutzerkonten', n)], ['expenses', T('1 Ausgabe'), n => tf('{*} Ausgaben', n)]];
  const words = key => NAMES.flatMap(([t, one, more]) => { const n = open.changes[t][key]; return n ? [n === 1 ? one : more(n)] : []; }).join(', ');
  async function download(b) {
    await downloadBackup(el, rootApi, b);
    toast(T('Heruntergeladen. Die Datei enthält persönliche Daten – bewahre sie sicher auf.'), 7000);
  }
  async function upload(file) {
    let x; try { x = JSON.parse(await file.text()); } catch { throw new Error(T('Das ist keine Sicherungsdatei der Con-Verwaltung.')); }
    const { parts, ...head } = x || {}; if (!Array.isArray(parts) || !parts.length) throw new Error(T('Das ist keine Sicherungsdatei der Con-Verwaltung.'));
    const { id } = await rootApi(B + '/hochladen', head);
    for (let i = 0; i < parts.length; i += 8) { const r = await rootApi(B + '/hochladen', { id, parts: parts.slice(i, i + 8), done: i + 8 >= parts.length }); if (r.backups) d = { ...d, ...r }; }
    toast(T('Hochgeladen. Sie steht jetzt in der Liste und lässt sich zurückspielen.'), 6000);
  }
  async function restore(b) {
    const word = window.CV?.lang === 'en' ? 'RESTORE' : 'ZURÜCK', v = prompt(tf('Alles auf den Stand vom {*} zurücksetzen? Der jetzige Stand wird vorher gesichert. Zur Bestätigung bitte {*} eintippen.', when(b.atMs), word)); // i18n-ok: Bestätigungswort je Sprache // i18n-ok
    if (v === null) return;
    await rootApi(B + '/zurueck', { id: b.id, confirm: v }); open = null; d = await rootApi(B);
    toast(T('Zurückgespielt. Der Stand von eben liegt als Sicherung „Vor dem Zurückspielen“ in der Liste.'), 9000);
  }
  /** Zusätzlich je eine Sicherung pro Monat: Schalter für den Haupt-Admin, für andere nur der Stand */
  function monthly() {
    if (d.demo) return null;
    const old = d.backups.filter(b => b.kind === 'auto' && Date.now() - b.atMs > (d.keepDays + 1) * 864e5).length, sub = tf('Bleibt {*} Monate. Hilft, wenn ein Versehen erst nach Wochen auffällt. Die Datenschutzhinweise passt die App dabei selbst an.', d.keepMonths);
    const set = async e => { const on = e.target.checked;
      if (!on && old && !confirm(old === 1 ? T('Die ältere Monatssicherung wird dabei gelöscht. Ausschalten?') : tf('Die {*} älteren Monatssicherungen werden dabei gelöscht. Ausschalten?', old))) { e.target.checked = true; return; }
      await run('monat', async () => { d = { ...d, ...await rootApi(B + '/monatlich', { on }) }; toast(T('Gespeichert.')); }); };
    if (!d.owner) return d.monthly ? help(tf('Zusätzlich bleibt je eine Sicherung pro Monat, {*} Monate lang.', d.keepMonths)) : null;
    return el('div', { class: 'vw-sec' },
      el('label', { class: 'switch' }, el('span', null, el('b', { text: T('Zusätzlich je eine Sicherung pro Monat') }), el('small', { text: sub })), el('input', { type: 'checkbox', role: 'switch', 'aria-label': T('Zusätzlich je eine Sicherung pro Monat'), checked: d.monthly ? true : null, disabled: busy ? true : null, onchange: set })),
      ...monthlyTexts());
  }
  /** Was der Schalter an den Datenschutzhinweisen geändert hat – und welche der Haupt-Admin selbst ansehen muss */
  function monthlyTexts() {
    const cons = (list, hash) => el('ul', null, list.map(c => el('li', null, el('a', { href: '/c/' + c.slug + '/verwaltung#' + hash, text: c.name, translate: 'no' })))), done = d.adjusted || [], known = d.texts.filter(c => c.known), own = d.texts.filter(c => !c.known), p = text => el('p', { style: 'margin:0', text });
    return [
      done.length ? el('div', { class: 'okbox vw-sec', role: 'status' }, el('b', { text: done.length === 1 ? T('Datenschutzhinweis angepasst') : T('Datenschutzhinweise angepasst') }),
        p(d.monthly ? tf('Dort steht jetzt, dass Sicherungen nach {*} Tagen gelöscht werden und eine je Monat nach {*} Monaten:', d.keepDays, d.keepMonths) : tf('Dort steht jetzt wieder, dass Sicherungen nach {*} Tagen gelöscht werden:', d.keepDays)), cons(done, 'texte'),
        d.monthly && done.some(c => c.signed) ? p(T('Wer schon angemeldet ist, kennt noch den alten Text. Sag am besten kurz Bescheid, zum Beispiel per Rundmail.')) : null) : null,
      known.length ? el('div', { class: 'warn vw-sec', role: 'status' }, p(known.length === 1 ? tf('Dieser Datenschutzhinweis nennt noch {*} Tage:', d.keepDays) : tf('Diese Datenschutzhinweise nennen noch {*} Tage:', d.keepDays)), cons(known, 'texte'),
        el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn btn-soft btn-sm', disabled: busy ? true : null, text: T('Jetzt anpassen'), onclick: () => run('monat', async () => { d = { ...d, ...await rootApi(B + '/monatlich', { on: true }) }; }) }))) : null,
      own.length ? el('div', { class: 'warn vw-sec', role: 'status' }, p(own.length === 1 ? T('Diesen Datenschutzhinweis habt ihr selbst formuliert, deshalb ändert die App ihn nicht. Er nennt die Frist für Sicherungen anders oder gar nicht. Öffne ihn und ergänze {Löschung Sicherungen}:')
        : T('Diese Datenschutzhinweise habt ihr selbst formuliert, deshalb ändert die App sie nicht. Sie nennen die Frist für Sicherungen anders oder gar nicht. Öffne sie und ergänze {Löschung Sicherungen}:')), cons(own, 'texte')) : null,
    ].filter(Boolean);
  }
  function row(b) {
    const month = b.kind === 'auto' && Date.now() - b.atMs > (d.keepDays + 1) * 864e5;
    const cmp = open && open.backup.id === b.id;
    return el('div', { class: 'card vw-sec sys-row' },
      el('div', { class: 'sys-top' }, el('b', { text: when(b.atMs) }), el('span', { class: 'badge' + (b.kind === 'auto' ? ' active' : ''), text: month ? T('Monatlich') : KIND[b.kind] || b.kind }), el('span', { class: 'help', text: size(b.bytes) + ' · ' + tf('Version {*}', b.version) })),
      cmp ? el('div', { class: 'vw-sec sys-cmp' },
        el('p', null, el('b', { text: T('Geht verloren: ') }), words('added') || T('Nichts'), el('small', { class: 'help', text: ' ' + T('(seitdem dazugekommen)') })),
        el('p', null, el('b', { text: T('Kommt zurück: ') }), words('missing') || T('Nichts'), el('small', { class: 'help', text: ' ' + T('(seitdem gelöscht)') })),
        help(T('Auch Änderungen seit der Sicherung sind danach rückgängig. Rechnungen, Zahlungsverlauf, Admins und der E-Mail-Versand bleiben, wie sie sind.')),
        el('div', { class: 'actions' }, el('button', { class: 'btn btn-primary btn-sm', type: 'button', disabled: busy ? true : null, onclick: () => run('zurueck', () => restore(b)) }, busy === 'zurueck' ? T('Spielt zurück …') : T('Jetzt zurückspielen …')),
          el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => { open = null; k.render(); } }, T('Abbrechen'))))
        : d.owner ? el('div', { class: 'actions' },
          el('button', { class: 'btn btn-soft btn-sm', type: 'button', disabled: busy ? true : null, onclick: () => run('datei' + b.id, () => download(b)) }, busy === 'datei' + b.id ? T('Lädt …') : T('Herunterladen')),
          el('button', { class: 'btn btn-ghost btn-sm', type: 'button', disabled: busy ? true : null, onclick: () => run('cmp', async () => { open = await rootApi(B + '/vergleich?id=' + b.id); }) }, T('Zurückspielen …')),
          b.kind === 'auto' ? null : el('button', { class: 'btn btn-ghost btn-sm danger-link', type: 'button', disabled: busy ? true : null, onclick: () => confirm(T('Diese Sicherung löschen?')) && run('del', async () => { d = { ...d, ...await rootApi(B + '/loeschen', { id: b.id }) }; }) }, T('Löschen'))) : null);
  }
  function render() {
    if (!d) { if (!err) load(); return err ? el('div', { class: 'warn', role: 'alert', text: err }) : el('p', { class: 'help', text: T('Lädt …') }); }
    const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: e => { const f = e.target.files[0]; if (f) run('hoch', () => upload(f)); } });
    const last = d.backups[0];
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec' },
        el('h3', { style: 'margin:0', text: last ? tf('Letzte Sicherung {*}', ago(last.atMs)) : T('Noch keine Sicherung') }),
        help(tf('Jede Nacht wird alles automatisch gesichert, die letzten {*} Tage bleiben. Damit holst du versehentlich Gelöschtes zurück.', d.keepDays)),
        help(T('Die Sicherungen liegen in derselben Datenbank. Lade deshalb ab und zu eine herunter, vor allem vor einem Update und direkt vor der Con.')),
        el('div', { class: 'actions' }, el('button', { class: 'btn btn-primary btn-sm', type: 'button', disabled: busy ? true : null, onclick: () => run('neu', async () => { d = { ...d, ...await rootApi(B, {}) }; toast(T('Gesichert.')); }) }, busy === 'neu' ? T('Sichert …') : T('Jetzt sichern')), // i18n-ok
          d.owner ? el('button', { class: 'btn btn-ghost btn-sm', type: 'button', disabled: busy ? true : null, onclick: () => file.click() }, busy === 'hoch' ? T('Lädt hoch …') : T('Datei hochladen')) : null, file),
        monthly(),
        d.owner ? null : help(T('Herunterladen und zurückspielen kann nur der Haupt-Admin.'))),
      ...d.backups.map(row),
      el('details', { class: 'mini' }, el('summary', { text: T('Was ist drin, was nicht?') }), el('div', { class: 'vw-sec' },
        help(T('Drin: Cons, Anmeldungen, Konten, Pinnwand, Nachrichten, Essen, Ausgaben, Texte und Einstellungen.')),
        help(T('Nicht drin: Raumplan-Bilder, Rechnungs-PDFs, Belege, das Protokoll sowie Zugänge und Anmeldungen der Admins.')),
        help(T('Datenschutz: Löschst du Daten nach der Con, fallen alle älteren Sicherungen weg, auch die monatlichen. Löschst du eine Con mit Anmeldungen, sind sie nach gut einer Woche weg. Wer die eigene Anmeldung oder das Konto löscht, kommt durch eine Sicherung nicht wieder.')))));
  }
  return { id: 'sicherung', ic: '💾', title: T('Datensicherung'), sub: T('Jede Nacht automatisch, zum Herunterladen und Zurückspielen'), render, refresh: () => { d = null; open = null; }, real: true };
}

export function incidentSection(k) {
  const { el, rootApi, toast, help } = k, P = '/api/admin/stoerungen';
  let d = null, err = '';
  const load = () => rootApi(P).then(r => { d = r; err = ''; }).catch(e => { err = e.message; }).finally(() => k.render());
  const KIND = { browser: T('Auf der Seite'), server: T('Im Server'), aufgabe: T('Automatische Aufgabe') };
  const done = async id => { try { d = await rootApi(P, id ? { id } : {}); toast(T('Erledigt. Tritt der Fehler wieder auf, steht er wieder hier.')); k.render(); } catch (e) { toast(e.message, 6000); } };
  const text = i => KIND[i.kind] + ': ' + i.place + '\n' + i.message + '\n' + [i.device, i.version && tf('Version {*}', i.version), tf('{*} × seit {*}', i.n, when(i.firstMs))].filter(Boolean).join(' · ');
  function render() {
    if (!d) { if (!err) load(); return err ? el('div', { class: 'warn', role: 'alert', text: err }) : el('p', { class: 'help', text: T('Lädt …') }); }
    const L = d.incidents;
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec' },
        el('h3', { style: 'margin:0', text: L.length || d.stalled ? (L.length === 1 ? T('1 offene Störung') : tf('{*} offene Störungen', L.length)) : T('✓ Alles läuft') }),
        d.stalled ? el('div', { class: 'warn', role: 'alert', text: tf('Die automatischen Aufgaben liefen zuletzt {*}. Mails, Erinnerungen und Sicherungen bleiben so liegen. Meist hilft es, die App noch einmal zu veröffentlichen.', ago(d.lastRunMs)) })
          : d.lastRunMs ? el('p', { class: 'help', text: tf('Automatische Aufgaben (Mails, Erinnerungen, Sicherung): zuletzt {*}.', ago(d.lastRunMs)) }) : null,
        help(T('Stürzt die Seite bei jemandem ab oder scheitert eine automatische Aufgabe, steht es hier und im Überblick. Gespeichert werden nur Stelle, Meldung und Art des Geräts, keine Namen oder Adressen.')),
        L.length > 1 ? el('div', { class: 'actions' }, el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => done('') }, T('Alle erledigt'))) : null),
      ...L.map(i => el('div', { class: 'card vw-sec sys-row' },
        el('div', { class: 'sys-top' }, el('b', { text: i.place, translate: 'no' }), el('span', { class: 'badge' + (i.kind === 'browser' ? '' : ' draft'), text: KIND[i.kind] || i.kind }), el('span', { class: 'help', text: (i.n > 1 ? i.n + ' × · ' : '') + tf('zuletzt {*}', ago(i.lastMs)) })),
        el('code', { class: 'sys-msg', translate: 'no', text: i.message }),
        el('p', { class: 'help', text: [i.device, i.version && tf('Version {*}', i.version) + (i.version !== d.version ? ' ' + T('(nicht die aktuelle)') : '')].filter(Boolean).join(' · ') }),
        el('div', { class: 'actions' },
          el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: () => done(i.id) }, T('Erledigt')),
          el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => { try { sessionStorage.setItem('cv.meldung', text(i)); } catch { /* dann ohne Vorlage */ } location.hash = '#/feedback'; } }, T('Dem Entwickler melden …'))))));
  }
  return { id: 'stoerungen', ic: '🚨', title: T('Störungen'), sub: T('Abstürze der Seite und gescheiterte automatische Aufgaben'), render, refresh: () => { d = null; }, real: true };
}

/** Datenauskunft: sofort automatisch oder erst nach Durchsicht; offene Anfragen ansehen und verschicken. */
export function reportSection(k) {
  const { el, rootApi, toast, help, field } = k, P = '/api/admin/auskunft';
  let d = null, err = '', seen = null, busy = false, bad = null; // seen: geöffnete Vorschau { ref, subject, text }; bad: Verschicken ging nicht { ref, text }
  const load = () => rootApi(P).then(r => { d = r; err = ''; }).catch(e => { err = e.message; }).finally(() => k.render());
  const act = async fn => { if (busy) return; busy = true; try { await fn(); } catch (e) { toast(e.message, 7000); } busy = false; k.render(); };
  const save = (mode, notify) => act(async () => { d = await rootApi(P, { mode, notify }); toast(T('Gespeichert.')); });
  const row = r => {
    const open = seen && seen.ref === r.ref ? seen : null;
    const b = (text, cls, fn, off) => el('button', { class: 'btn btn-sm ' + cls, type: 'button', disabled: busy || off ? true : null, onclick: fn }, text);
    return el('div', { class: 'card vw-sec sys-row' },
      el('div', { class: 'sys-top' }, el('b', { translate: 'no', text: r.name }), el('span', { class: 'help', text: tf('angefragt {*}', ago(r.askedMs)) })),
      el('p', { class: 'help', text: tf('Geht an {*}. Zeit bis {*}.', r.to, new Date(r.askedMs + 30 * 864e5).toLocaleDateString(loc(), { day: 'numeric', month: 'long' })) }),
      r.auto ? help(r.given ? T('Automatisch ging es mehrmals nicht. Stimmt die Adresse?') : T('Ließ sich nicht automatisch verschicken. Sobald der Mailversand wieder läuft, geht sie von selbst raus.')) : null,
      bad && bad.ref === r.ref ? el('div', { class: 'warn', role: 'alert' }, el('div', { text: bad.text }), el('a', { href: '#/e-mail-versand', text: T('E-Mail-Versand öffnen') })) : null,
      open ? el('pre', { class: 'mail-preview', style: 'max-height:50vh;overflow:auto', text: open.subject + '\n\n' + open.text }) : null,
      el('div', { class: 'actions' },
        open ? b(T('Verschicken'), 'btn-primary', () => act(async () => { bad = null; let x; try { x = await rootApi(P + '/senden', { ref: r.ref }); } catch (e) { bad = { ref: r.ref, text: e.message }; return; } seen = null; d = await rootApi(P); toast(tf('Datenauskunft an {*} ist unterwegs.', x.to), 6000); }), !d.mailReady)
          : b(T('Ansehen'), 'btn-primary', () => act(async () => { seen = { ref: r.ref, ...await rootApi(P + '/vorschau', { ref: r.ref }) }; })),
        open ? b(T('Text kopieren'), 'btn-soft', async () => { if (await window.CV.copy(open.subject + '\n\n' + open.text)) { toast(T('Text kopiert.')); } else { toast(T('Kopieren ging nicht – bitte im Text markieren.'), 5000); } }) : null,
        b(T('Ohne Mail erledigt'), 'btn-ghost', () => { if (confirm(tf('Anfrage von {*} ohne Mail abhaken?', r.name))) act(async () => { await rootApi(P + '/erledigt', { ref: r.ref }); seen = null; d = await rootApi(P); }); })));
  };
  function render() {
    if (!d) { if (!err) load(); return err ? el('div', { class: 'warn', role: 'alert', text: err }) : el('p', { class: 'help', text: T('Lädt …') }); }
    const opt = (mode, title, text) => el('label', { class: 'radio-card' }, el('input', { type: 'radio', name: 'self-report', value: mode, checked: d.mode === mode ? true : null, disabled: busy ? true : null, onchange: () => save(mode, d.notify) }),
      el('span', null, el('b', { text: title }), el('small', { class: 'muted', style: 'display:block', text })));
    const mail = el('input', { type: 'email', maxlength: 200, value: d.notify, placeholder: d.contact || T('name@example.org'), autocomplete: 'email', 'aria-label': T('Nachricht an'), onchange: e => save(d.mode, e.target.value.trim()) });
    const n = d.done.auto || 0, m = d.done.admin || 0;
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec' },
        help(T('Teilnehmende können unter „Meine Anmeldung“ und auf der Pinnwand unter „Dein Konto“ ihre gespeicherten Daten anfordern. Die Auskunft enthält nur die Daten dieser einen Person und geht nur an ihre hinterlegte E-Mail-Adresse.')),
        el('div', { role: 'radiogroup', 'aria-label': T('Ablauf der Datenauskunft'), style: 'display:grid;gap:8px' },
          opt('auto', T('Sofort automatisch'), T('Die Mail geht ohne dein Zutun raus. Auch Notizen der Orga zur Anmeldung stehen darin.')),
          opt('ask', T('Erst ansehen, dann verschicken'), T('Du bekommst eine Nachricht, liest die Auskunft und verschickst sie selbst.'))),
        d.mode === 'ask' ? field(T('Nachricht an'), mail, d.contact ? T('Leer: an die Empfangsadresse aus dem Impressum. Offene Anfragen stehen auch im Überblick.') : T('Leer: keine Mail. Offene Anfragen stehen trotzdem im Überblick und hier.')) : null,
        d.mailReady ? null : el('div', { class: 'warn', text: T('Der E-Mail-Versand ist nicht eingerichtet. Anfragen landen deshalb immer hier.') })),
      el('h3', { style: 'margin:8px 0 0', text: d.open.length ? (d.open.length === 1 ? T('1 offene Anfrage') : tf('{*} offene Anfragen', d.open.length)) : T('Keine offenen Anfragen') }),
      ...d.open.map(row),
      n + m ? el('p', { class: 'help', text: tf('In den letzten 90 Tagen verschickt: {*} automatisch, {*} von Hand.', n, m) }) : null);
  }
  return { id: 'auskunft', ic: '📄', title: T('Datenauskunft'), sub: T('Was passiert, wenn jemand die eigenen Daten anfordert'), render, refresh: () => { d = null; seen = null; bad = null; }, real: true };
}
