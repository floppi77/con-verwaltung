// Anfasser unter mehrzeiligen Eingabefeldern: Ziehen (Maus, Finger, Stift), Pfeiltasten oder Doppelklick/Enter ändern die Höhe.
// Bindet sich selbst ein, auch für Felder, die erst später entstehen. Die Höhe übersteht das Neuzeichnen (nur solange die Seite offen ist).
const tr = s => window.CV?.t ? window.CV.t(s) : s;
const STEP = 24, MAX = 3000;
const SKIP = '#chat-text,.mk-compose textarea,#sec-inbox textarea,[data-anfasser="nein"]'; // Chat und Nachrichten
const heights = new Map(), fields = new WeakMap(), owners = new WeakMap(), waiting = new WeakSet(); // fields: Feld → Anfasser (null: bekommt keinen)

/** Pinnwand: erst ab 3 Zeilen. Anmeldung: ebenso (an der Höhe gemessen). Sonst alles ab 60 px. */
function wanted(t) {
  if (t.readOnly || t.matches(SKIP)) return false;
  if (document.getElementById('chat-text')) return Number(t.getAttribute('rows')) >= 3;
  if (t.offsetHeight < (document.querySelector('.reg-main') ? 84 : 60)) return false;
  const p = getComputedStyle(t.parentElement); // neben dem Feld wäre kein Platz
  return !(/flex/.test(p.display) && !p.flexDirection.startsWith('column'));
}
const anchor = t => t.closest('.hl-wrap') || t; // Datenschutzfeld: unter die Markierungs-Ebene, nicht hinein
/** Woran ein neu gezeichnetes Feld wiedererkannt wird. */
function keyOf(t) {
  const name = x => x.dataset.rule || x.getAttribute('aria-label') || x.dataset.k || (x.labels?.[0] || x.closest('.f')?.querySelector('label,.lbl'))?.textContent.trim().slice(0, 80) || x.id; // i18n-ok: Selektor und Tastennamen
  const n = name(t), same = [...document.getElementsByTagName('textarea')].filter(x => name(x) === n);
  return location.pathname + location.hash + '|' + n + '|' + same.indexOf(t);
}
function setup(t) {
  if (!wanted(t)) { fields.set(t, null); return; }
  const base = t.offsetHeight, key = keyOf(t), bar = document.createElement('div');
  const size = h => {
    h = Math.round(Math.min(MAX, Math.max(base, h)));
    t.style.boxSizing = 'border-box';
    t.style.height = h > base ? h + 'px' : '';
    if (h > base) heights.set(key, h); else heights.delete(key);
    bar.setAttribute('aria-valuenow', String(h));
  };
  /** Auf die Höhe des Inhalts aufziehen, beim nächsten Mal zurück. */
  const toggle = () => {
    const now = t.offsetHeight; size(base);
    const all = Math.max(base, t.scrollHeight + t.offsetHeight - t.clientHeight);
    size(Math.abs(now - Math.min(MAX, all)) < 3 ? base : all);
  };
  bar.className = 'anfasser'; bar.tabIndex = 0; bar.title = tr('Ziehen zum Vergrößern, Doppelklick zeigt den ganzen Text'); // i18n-ok: wird mit tr() übersetzt
  for (const [k, v] of [['role', 'separator'], ['aria-orientation', 'horizontal'], ['aria-label', tr('Feld vergrößern oder verkleinern')], ['aria-valuemin', base], ['aria-valuemax', MAX], ['aria-valuenow', base]]) bar.setAttribute(k, String(v)); // i18n-ok: wird mit tr() übersetzt
  let from = null;
  bar.addEventListener('pointerdown', e => {
    if (e.button) return;
    e.preventDefault(); bar.focus({ preventScroll: true }); bar.setPointerCapture(e.pointerId);
    from = { y: e.clientY + scrollY, h: t.offsetHeight }; bar.classList.add('on');
  });
  bar.addEventListener('pointermove', e => {
    if (!from) return;
    if (e.clientY > innerHeight - 24) scrollBy(0, 12); // am unteren Rand mitlaufen
    const h = from.h + e.clientY + scrollY - from.y;
    if (Math.abs(h - t.offsetHeight) >= 1) size(h);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) bar.addEventListener(type, () => { from = null; bar.classList.remove('on'); });
  bar.addEventListener('dblclick', toggle);
  bar.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') size(t.offsetHeight + STEP); // i18n-ok: Selektor und Tastennamen
    else if (e.key === 'ArrowUp') size(t.offsetHeight - STEP); // i18n-ok: Selektor und Tastennamen
    else if (e.key === 'Enter') toggle();
    else return;
    e.preventDefault(); bar.scrollIntoView({ block: 'nearest' });
  });
  fields.set(t, bar); owners.set(bar, t); t.classList.add('has-anfasser'); anchor(t).after(bar);
  if (heights.has(key)) size(heights.get(key));
}
// Zugeklappte Abschnitte und noch geschlossene Fenster: nachholen, sobald das Feld zu sehen ist
const later = window.ResizeObserver && new ResizeObserver(list => {
  for (const { target: t } of list) if (t.offsetHeight && !fields.has(t)) { later.unobserve(t); setup(t); }
});
export function enhanceFields() {
  for (const bar of [...document.getElementsByClassName('anfasser')]) if (!owners.get(bar)?.isConnected) bar.remove();
  for (const t of [...document.getElementsByTagName('textarea')]) {
    const bar = fields.get(t);
    if (bar) { if (anchor(t).nextElementSibling !== bar) anchor(t).after(bar); } // z. B. nach einer Fehlermeldung am Feld
    else if (bar === null) continue;
    else if (t.offsetHeight) setup(t);
    else if (later && !waiting.has(t)) { waiting.add(t); later.observe(t); }
  }
}
new MutationObserver(enhanceFields).observe(document.body, { childList: true, subtree: true });
enhanceFields();
