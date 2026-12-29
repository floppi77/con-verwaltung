// Fehlende oder ungültige Angaben am Feld selbst zeigen – auf allen Seiten gleich.
// Alle Fehlermeldungen erscheinen in einem roten Kasten (.err) oder als Kurzmeldung (.toast). Verlangt eine davon nach einem Tipp auf „Speichern“ & Co.
// eine Angabe („Bitte …“), sucht diese Datei das gemeinte Feld: zuerst das, auf das die Seite selbst springt, sonst das mit passender Beschriftung.
// Es bekommt einen roten Rand, die Meldung darunter und den Fokus; andere leere Pflichtfelder daneben werden ebenfalls markiert.
// Findet sich nichts Eindeutiges, bleibt es bei der Meldung der Seite.
const tr = s => window.CV?.t ? window.CV.t(s) : s;
const EMPTY = 'Bitte ausfüllen.', PICK = 'Bitte auswählen.', TICK = 'Bitte bestätigen.', MAIL = 'Bitte eine gültige E-Mail-Adresse eingeben.'; // i18n-ok: werden mit tr() übersetzt
const seen = e => e.isConnected && e.getClientRects().length > 0;
const isText = i => i.matches('textarea,select,input:not([type=radio]):not([type=checkbox]):not([type=hidden]):not([type=button]):not([type=submit]):not([type=file]):not([type=range]):not([type=search]):not([type=color])') && !i.disabled && !i.readOnly; // i18n-ok: Selektor
const flags = new Map(); // markiertes Element → wieder wegnehmen

/** Feld markieren: Rand, Text darunter, für Vorleseprogramme verknüpft. Verschwindet bei der nächsten Eingabe dort. at: Eingabefeld, Auswahlknopf oder deren Gruppe. */
export function flag(at, text) { if (act) act.own = true; mark(at, text); } // die Seite markiert selbst: dann nichts dazuraten
/** beside: Meldung der Seite, die schon direkt neben dem Feld steht – dann nur den Rand zeigen und sie verknüpfen. */
function mark(at, text, beside) {
  const group = at.matches('[role=radiogroup],fieldset') ? at : at.type === 'radio' ? at.closest('[role=radiogroup],fieldset') : null, days = !group && at.closest('.days'); // i18n-ok: Selektor
  const on = group || at, box = group || days || at.closest('label.consent') || on;
  unflag(on);
  // Text direkt unter die Eingabe; steht sie in einer Zeile mit Knöpfen, unter die ganze Zeile
  const f = !group && !days && on.closest('.f'); let row = box; while (f && row.parentElement !== f) row = row.parentElement;
  const near = [...(f || box.parentElement || document.body).children].some(x => x.classList.contains('f-err') && x.textContent === text), m = near || beside ? null : document.createElement('p'), old = on.getAttribute('aria-describedby');
  on.setAttribute('aria-invalid', 'true');
  if (m) { m.className = 'f-err'; m.id = 'pf-' + Math.random().toString(36).slice(2, 8); m.setAttribute('translate', 'no'); m.textContent = text; row.after(m); }
  if (m || beside?.id) on.setAttribute('aria-describedby', (old ? old + ' ' : '') + (m || beside).id);
  const off = () => { on.removeAttribute('aria-invalid'); if (m) m.remove(); if (old) on.setAttribute('aria-describedby', old); else on.removeAttribute('aria-describedby'); box.removeEventListener('input', off); box.removeEventListener('change', off); flags.delete(on); };
  box.addEventListener('input', off); box.addEventListener('change', off); flags.set(on, off);
}
/** Die Meldung steht schon am Feld: denselben Text nicht noch einmal im Kasten zeigen. Bekommt der Kasten etwas Neues, ist er wieder da. */
function tuck(box, text) {
  if (!box || box.classList.contains('f-dup') || box.querySelector('a,button,input')) return; // i18n-ok: Selektor
  box.classList.add('f-dup');
  const o = new MutationObserver(() => { if (box.textContent.replace(/\s+/g, ' ').trim() === text && atField(text)) return; o.disconnect(); box.classList.remove('f-dup'); });
  o.observe(box, { childList: true, characterData: true, subtree: true });
}
const atField = text => [...document.querySelectorAll('.f-err')].some(x => seen(x) && x.textContent === text);
export const unflag = on => flags.get(on)?.();
export function unflagAll(root = document) { for (const [on, off] of [...flags]) if (!on.isConnected || root.contains(on)) off(); }
/** Kurzer Text für ein leeres oder falsch ausgefülltes Feld. */
export const gapText = at => tr(at.type === 'radio' || at.matches('select,[role=radiogroup],fieldset') || at.closest('.days') ? PICK : at.type === 'checkbox' ? TICK : at.type === 'email' && at.value.trim() ? MAIL : EMPTY); // i18n-ok: Selektor
const go = at => { const i = at.matches('input,textarea,select') ? at : at.querySelector('input'); if (!i) return; if (document.activeElement !== i) i.focus({ preventScroll: true }); const r = i.getBoundingClientRect(); if (r.top < 90 || r.bottom > innerHeight - 110) i.scrollIntoView({ block: 'center' }); };

/* ---------- Welches Feld meint die Meldung? ---------- */
const ASKS = /(?<!\p{L})(?:bitte|fehlt|fehlen|braucht|brauchen|muss|darf|stimmt nicht|stimmen nicht|un?gültig\p{L}*|please|missing|needs?|must|required|(?:in)?valid|does not match|do not match)(?!\p{L})/iu; // i18n-ok: Suchmuster
const WRONG = /(?<!\p{L})(?:(?:un)?gültig\p{L}*|stimm(?:t|en)|braucht|brauchen|mindestens|höchstens|genau|zwischen|ziffern|zeichen|darf|(?:in)?valid|match|needs?|at least|at most|exactly|between|digits|characters)(?!\p{L})/iu; // i18n-ok: Suchmuster
const TYPE = /ein(?:geben|tragen|tippen)|angeben|ausfüllen|schreiben|(?<!\p{L})(?:enter|type|fill|write|give)(?!\p{L})/iu, OTHER = /neu laden|aktualisier|markiert|reload|refresh|pop-?up|(?<!nicht |not )(?<!\p{L})(?:gespeichert|eingefügt|erstellt|angelegt|kopiert|verschickt|gesendet|entfernt|gelöscht|übernommen|saved|inserted|created|copied|sent|removed|deleted|applied)(?:[.:!]| –)/iu; // i18n-ok: Suchmuster
const STOP = new Set('bitte eine einen einer eines dein deine deinen deiner diese dieser dieses oder und nicht noch einmal zuerst erst dann auch damit sonst wenn feld leer lassen eingeben eintragen angeben ausfüllen schreiben wählen auswählen eintippen bestätigung gültige gültigen gültiger mindestens höchstens genau braucht fehlt zeichen ziffern stimmt für vom von der die das den dem des mit ohne aus auf ist sind wird hat haben kann please enter choose select type valid your this that with without from leave empty field blank again first least most exactly characters digits needs must required missing and the for fill confirm write give'.split(' ')); // i18n-ok: Suchmuster
const SAME = [['text', 'nachricht', 'mitteilung', 'message', 'beschreibung', 'description'], ['email', 'mail', 'mailadresse']]; // i18n-ok: Suchmuster
const words = s => (s.toLowerCase().replace(/e-?mail/g, 'email').match(/[\p{L}\d]+(?:-[\p{L}\d]+)*/gu) || []).flatMap(w => w.includes('-') ? [w, ...w.split('-')] : [w]).filter(w => w.length > 2 && !STOP.has(w));
const alike = (a, b) => a === b ? 1 : Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)) ? 0.9 : SAME.some(l => l.includes(a) && l.includes(b)) ? 0.8 : Math.min(a.length, b.length) >= 4 && (a.includes(b) || b.includes(a) || a.endsWith(b.replace(/n$/, ''))) ? 0.5 : 0;
/** Beschriftung ohne Hinweis und Zusatz „(optional)“. */
function labelOf(i) {
  const by = (i.getAttribute('aria-labelledby') || '').split(/\s+/).map(x => x && document.getElementById(x)?.textContent).filter(Boolean).join(' '), f = i.closest('.f');
  const l = i.matches('fieldset') ? i.querySelector('legend') : i.labels?.[0] || f?.querySelector('label,.lbl'); let own = ''; // i18n-ok: Selektor
  if (l) { const c = l.cloneNode(true); c.querySelectorAll('.opt,.help,small,input,select,textarea,button').forEach(x => x.remove()); own = c.textContent; }
  return [i.getAttribute('aria-label'), by, own].filter(Boolean).join(' ');
}
const optional = i => /optional|freiwillig|leer lassen|leer =|leave (?:it )?(?:blank|empty)/iu.test((i.closest('.f')?.textContent || '') + ' ' + (i.placeholder || '')); // i18n-ok: Suchmuster
const blank = i => i.matches('[role=radiogroup],fieldset') ? !i.querySelector('input:checked') : !i.value.trim(); // i18n-ok: Selektor
const fieldsIn = root => [...root.querySelectorAll('input,textarea,select,[role=radiogroup],fieldset')].filter(i => seen(i) && (i.matches('[role=radiogroup],fieldset') ? i.querySelector('input[type=radio]') && !i.closest('fieldset [role=radiogroup]') : isText(i))); // i18n-ok: Selektor
function byLabel(msg, list) {
  const m = words(msg); let best = null, top = 0.45, tie = false;
  for (const i of list) {
    const l = [...new Set(words(labelOf(i)))]; if (!l.length || (!blank(i) && !WRONG.test(msg))) continue;
    const hits = l.map(x => Math.max(0, ...m.map(y => alike(x, y)))), sum = hits.reduce((a, b) => a + b, 0); if (sum < 0.5) continue;
    const score = Math.max(...hits) + sum / l.length + (blank(i) ? 0.6 : 0) + (i.type === 'email' && m.includes('email') ? 0.5 : 0) - (blank(i) && optional(i) ? 0.7 : 0);
    if (score > top + 1e-6) { best = i; top = score; tie = false; } else if (Math.abs(score - top) <= 1e-6) tie = true;
  }
  return best && !(tie && !blank(best)) ? best : null; // gleich gut: das erste leere Feld, sonst lieber keins
}
/** Das gemeinte Feld, vom Knopf aus nach außen gesucht: Karte, Formular, Fenster, Seite. */
function find(msg, box) {
  const now = document.activeElement, dlg = [...document.querySelectorAll('dialog[open],[role=dialog]')].filter(seen).pop(); // i18n-ok: Selektor
  if (now && now !== act.focus && isText(now) && seen(now) && (blank(now) || WRONG.test(msg)) && (!box || box.closest('form,dialog,[role=dialog]')?.contains(now) !== false)) return { at: now, root: now.closest('form,dialog,.card') || document.body }; // i18n-ok: Selektor
  const roots = []; for (let e = box?.closest('form,dialog') || (act.btn?.isConnected ? act.btn.parentElement : dlg || document.querySelector('main') || document.body); e; e = e.parentElement) { roots.push(e); if (e.matches('dialog,[role=dialog],main,body')) break; } // i18n-ok: Selektor
  for (const root of roots) { const l = fieldsIn(root), at = l.length && byLabel(msg, l); if (at) return { at, root }; }
  // Keine passende Beschriftung: nur, wenn im nächsten Umkreis genau ein Feld in Frage kommt
  if (TYPE.test(msg)) for (const root of roots) { const l = fieldsIn(root).filter(i => i.matches('input,textarea')); if (!l.length) continue; const e = l.filter(i => blank(i) && !optional(i)); return e.length === 1 ? { at: e[0], root } : l.length === 1 ? { at: l[0], root } : null; } // i18n-ok: Selektor
  return null;
}
function show(node, again) {
  if (node.matches('[role=note]')) return; // dauerhafter Hinweis, keine Antwort auf den Klick // i18n-ok: Selektor
  const msg = (node.textContent || '').replace(/\s+/g, ' ').trim(), box = node.matches('.err') ? node : null;
  if (msg && seen(node) && atField(msg)) return tuck(box, msg); // steht schon am Feld
  if (!act || act.own || !msg || msg.length > 260 || !seen(node) || !ASKS.test(msg) || OTHER.test(msg)) return;
  const hit = find(msg, box); if (!hit) return;
  if (!again) unflagAll();
  const f = hit.at.closest('.f') || hit.at; mark(hit.at, msg, box && (box.nextElementSibling === f || box.previousElementSibling === f || (f !== hit.at && f.contains(box))) ? box : null);
  if (atField(msg)) tuck(box, msg);
  if (blank(hit.at)) for (const i of hit.root.querySelectorAll('input[required],textarea[required],select[required]')) if (i !== hit.at && isText(i) && seen(i) && blank(i)) mark(i, gapText(i)); // i18n-ok: Selektor
  go(hit.at);
  if (!again) setTimeout(() => { if (!hit.at.isConnected && act) show(node, true); }, 350); // die Seite hat sich inzwischen neu gezeichnet
}

/* ---------- Nur nach einem Tipp auf einen Knopf hinsehen ---------- */
let act = null, watch = null, stop = 0;
const look = list => {
  const nodes = new Set();
  for (const r of list) for (const n of [r.target, ...r.addedNodes]) { const e = n.nodeType === 1 ? n : n.parentElement, x = e && (e.closest('.err,.toast') || (n.nodeType === 1 && n.querySelector('.err,.toast'))); if (x) nodes.add(x); }
  for (const n of nodes) setTimeout(() => { if (n.isConnected) show(n); }, 40); // erst übersetzen und springen lassen
};
function arm(btn) {
  act = { btn, focus: document.activeElement };
  if (!watch) watch = new MutationObserver(look);
  watch.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
  clearTimeout(stop); stop = setTimeout(() => { watch.disconnect(); act = null; }, 20e3);
}
document.addEventListener('click', e => { const b = e.target.closest?.('button,input[type=submit],[role=button]'); if (b) arm(b); }, true); // i18n-ok: Selektor
document.addEventListener('submit', e => { if (!act || act.btn?.form !== e.target) arm(e.submitter || e.target.querySelector('button,input') || e.target); }, true); // i18n-ok: Selektor
// Prüfung des Browsers („Füllen Sie dieses Feld aus“): stattdessen dieselbe Anzeige in der Sprache der App
let first = null;
document.addEventListener('invalid', e => {
  const i = e.target, v = i.validity; e.preventDefault(); mark(i, v.customError ? i.validationMessage : gapText(i));
  if (!first) { first = i; setTimeout(() => { go(first); first = null; }, 0); }
}, true);
