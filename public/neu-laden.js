// „Aktualisieren“ mit sichtbarer Rückmeldung (Verbrauch, Statistiken): Im Knopf stehen das Zeichen und der Stand. Beim Laden dreht sich
// das Zeichen, der Inhalt bleibt stehen; danach kurz ein Haken. Eine Zeile darunter nur, wenn nichts neu ist oder es nicht geklappt hat.
// Der Fokus bleibt auf dem Knopf (aria-disabled statt disabled).
import { ico } from './symbole.js';
import { T, tf } from './verwaltung-i18n.js';

/** Uhrzeit „22:14“. Nur als Wert in tf() verwenden: Das stellt auf das 12-Stunden-Format um und lässt dabei „Uhr“ weg. */
export const clock = ms => new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const MIN = 400, DONE = 3000; // „Lädt …“ mindestens so lange, damit es nicht nur aufblitzt; so lange bleibt der Haken
/** Vergleich ohne den Zeitpunkt des Abrufs. */
const values = d => JSON.stringify(d, (k, v) => (k === 'atMs' ? undefined : v));

/**
 * data(): die gerade angezeigten Daten (mit atMs); load(): holt neu und übernimmt sie, wirft bei Fehlern (alte Daten bleiben);
 * redraw(): Seite neu zeichnen; loading(): lädt die Seite gerade aus anderem Grund (z. B. andere Auswahl)?
 * Liefert button(id), status() (beide beim Zeichnen einsetzen) und reset().
 */
export function refresher({ el, data, load, redraw, loading = () => false }) {
  let busy = false, width = 0, result = null, run = 0, doneUntil = 0, id = '';
  const msg = el('p', { role: 'status', 'aria-live': 'polite', translate: 'no' });
  const fill = () => {
    msg.className = !result || result.quiet ? 'sr-only' : result.bad ? 'nl-msg warn' : 'nl-msg';
    msg.textContent = result ? result.text : '';
    return msg;
  };
  const paint = b => {
    const wait = busy || loading(), stand = tf('Stand {*} Uhr', clock(data().atMs));
    b.replaceChildren(ico(!wait && Date.now() < doneUntil ? 'haken' : 'neuladen', wait ? 'spin' : ''), el('span', { text: wait ? T('Lädt …') : stand }));
    const name = wait ? T('Lädt …') : tf('Aktualisieren, Stand {*} Uhr', clock(data().atMs));
    b.setAttribute('aria-label', name); b.title = name;
    b.style.minWidth = width ? width + 'px' : ''; // i18n-ok: CSS
    for (const a of ['aria-busy', 'aria-disabled']) { if (wait) b.setAttribute(a, 'true'); else b.removeAttribute(a); }
  };
  async function start(button) {
    if (busy || loading()) return;
    const no = ++run, before = values(data()), t0 = Date.now();
    let error = null;
    width = button.offsetWidth; busy = true; doneUntil = 0; result = null; fill(); paint(button);
    try { await load(); } catch (e) { error = e; }
    await new Promise(done => setTimeout(done, Math.max(0, MIN - (Date.now() - t0))));
    if (no !== run) return;
    busy = false;
    if (!error) doneUntil = Date.now() + DONE;
    // Neue Werte sieht man; angesagt werden sie trotzdem (unsichtbar)
    const next = error ? { bad: true, text: T('Das Laden hat nicht geklappt. Bitte noch einmal versuchen.') + ' ' + error.message }
      : values(data()) === before ? { text: T('Keine neuen Werte seit dem letzten Abruf.') } : { quiet: true, text: T('Aktualisiert.') };
    redraw();
    // erst danach füllen: So sagen Vorleser die Änderung an
    setTimeout(() => { if (no === run) { result = next; fill(); } }, 50);
    if (!error) setTimeout(() => { const b = document.getElementById(id); if (no === run && b) paint(b); }, DONE + 20);
  }
  return {
    button(name) { id = name; const b = el('button', { class: 'btn btn-ghost btn-sm nl-btn', type: 'button', id, translate: 'no', onclick: e => start(e.currentTarget) }); paint(b); return b; },
    status: fill,
    reset() { run++; busy = false; result = null; doneUntil = 0; width = 0; },
  };
}
