// Raumplan (Verwaltung › Pinnwand › Spielräume & Tische, je Raum; für Fortgeschrittene): Bild hochladen, Tische darauf platzieren.
// Server: src/module/pinnwand/raumplan.ts. Das Bild verkleinert der Browser vorher (höchstens 1600 Pixel, WebP bzw. JPEG).
import { sketchButton } from './verwaltung-raumskizze.js';
import { T, tf } from './verwaltung-i18n.js';
import { cropDialog } from './zuschnitt.js';
const MAX_SIDE = 1600, MAX_BYTES = 1_500_000;

/** Bilddatei → verkleinertes WebP/JPEG (neu gezeichnet: Ortsangaben und andere Metadaten aus Fotos fallen dabei weg). crop: Ergebnis von cropDialog. */
async function shrink(file, crop) {
  let img;
  if (crop.whole) img = await createImageBitmap(file).catch(() => { throw new Error(T('Dieses Bild kann der Browser nicht öffnen. Bitte als JPEG oder PNG speichern.')); });
  else { img = document.createElement('canvas'); crop.draw(img, Math.min(1, MAX_SIDE / Math.max(crop.width, crop.height))); }
  const f = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
  const w = Math.max(50, Math.round(img.width * f)), h = Math.max(50, Math.round(img.height * f));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
  const blob = (type, q) => new Promise(r => c.toBlob(r, type, q));
  for (const q of [0.82, 0.65, 0.5]) {
    let b = await blob('image/webp', q);
    if (!b || b.type !== 'image/webp') b = await blob('image/jpeg', q); // Safari: kein WebP
    if (b && b.size <= MAX_BYTES) return { blob: b, w, h };
  }
  throw new Error(T('Das Bild ist auch verkleinert noch zu groß. Bitte ein einfacheres Bild wählen.'));
}

let openState = null; // nicht gespeicherte Plätze: beim Schließen der Seite nachfragen
window.addEventListener('beforeunload', e => { if (openState && openState.dirty) { e.preventDefault(); e.returnValue = ''; } });
export function planEditor(k, room) {
  const { el, api, upload, toast, help, btn, busy, board, reload, state, SLUG } = k;
  const r = (board().rooms || []).find(x => x.name === room);
  if (!r || !r.id) return help(T('Bitte den Raum erst speichern.'));
  const spots = (board().spots || []).filter(s => s.room === r.name);
  // Bearbeitungsstand bleibt beim Neuzeichnen erhalten (je Raum)
  if (state.room !== r.id || state.rev !== r.planRev) Object.assign(state, { room: r.id, rev: r.planRev, sel: '', dirty: false, pos: new Map(spots.map(s => [s.id, s.x != null && s.y != null ? [s.x, s.y] : null])) });
  const file = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', 'aria-label': T('Bild des Raumplans wählen'), hidden: true });
  const pick = btn(r.planRev ? T('Bild ersetzen') : T('Raumplan hochladen'), r.planRev ? 'btn-ghost btn-sm' : 'btn-primary btn-sm', () => { if (r.planSketch && !confirm(tf('Ein hochgeladenes Bild ersetzt die gezeichnete Skizze von „{*}“. Trotzdem ein Bild hochladen?', r.name))) return; file.click(); });
  file.addEventListener('change', () => busy(pick, async () => {
    const f = file.files && file.files[0]; if (!f) return;
    file.value = ''; // dieselbe Datei nach „Abbrechen“ noch einmal wählen können
    if (!/^image\/(jpeg|png|webp|gif|bmp|heic|heif)$/i.test(f.type || '')) throw new Error(T('Bitte ein Bild wählen (JPEG, PNG oder WebP).'));
    const crop = await cropDialog(el, f); if (!crop) return;
    const s = await shrink(f, crop);
    await upload(tf('orga/raumplan/bild?raum={*}&w={*}&h={*}', r.id, s.w, s.h), s.blob);
    await reload(); toast(tf('Raumplan für „{*}“ gespeichert.', r.name));
  }));
  const intro = help(T('Für Fortgeschrittene: ein Bild des Raums (Foto, Skizze oder Grundriss), darauf die Tische dieses Raums. Die Pinnwand zeigt ihn in der Raumübersicht; ohne Plan bleiben die Kacheln.'));
  const sketchBtn = sketchButton(k, r, spots);
  if (!r.planRev) return el('div', { class: 'rp' }, el('h4', { class: 'sub-h', text: T('Raumplan') }), intro,
    help(T('Kein Bild zur Hand? „Skizze zeichnen“ schlägt eine Skizze aus den Tischen des Raums vor – mit Stühlen, Türen und Fenstern zum Anpassen.')),
    el('div', { class: 'actions' }, sketchBtn, pick, file));

  openState = state;
  const left = help(''), pos = state.pos, label = n => /^\d/.test(n) ? tf('Tisch {*}', n) : n;
  const wrap = el('div', { class: 'rp-plan', style: 'aspect-ratio:' + r.planW + '/' + r.planH });
  wrap.append(el('img', { src: '/api/c/' + SLUG + '/raumplan/' + r.id + '?v=' + r.planRev, alt: tf('Raumplan {*}', r.name), draggable: 'false' }));
  const save = btn(T('Plätze speichern'), 'btn-primary btn-sm', () => busy(save, async () => {
    await api('orga/raumplan/plaetze', { raum: r.id, tische: spots.map(s => { const p = pos.get(s.id); return { id: s.id, x: p ? p[0] : null, y: p ? p[1] : null }; }) });
    state.dirty = false; await reload(); toast(T('Plätze gespeichert.'));
  }));
  save.disabled = !state.dirty;
  const hint = el('p', { class: 'help', role: 'status' });
  const changed = () => { state.dirty = true; save.disabled = false; draw(); };
  const at = e => { const b = wrap.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), Math.min(1, Math.max(0, (e.clientY - b.top) / b.height))]; };
  const round = v => Math.round(v * 1000) / 1000;
  // Antippen des Plans: gewählten Tisch dorthin setzen
  wrap.addEventListener('click', e => {
    if (!state.sel || e.target.closest('.rp-pin')) return;
    pos.set(state.sel, at(e).map(round)); state.sel = ''; changed();
  });
  function pin(s) {
    const p = pos.get(s.id), b = el('button', { class: 'rp-pin' + (state.sel === s.id ? ' sel' : ''), type: 'button', style: tf('left:{*}%;top:{*}%', (p[0] * 100), (p[1] * 100)),
      'aria-label': tf('{*} verschieben (Pfeiltasten, Entf nimmt ihn vom Plan)', label(s.name)), text: s.name });
    // Ziehen mit Maus, Finger oder Stift
    b.addEventListener('pointerdown', e => {
      b.setPointerCapture(e.pointerId); let moved = false;
      const mv = ev => { moved = true; const q = at(ev); b.style.left = q[0] * 100 + '%'; b.style.top = q[1] * 100 + '%'; pos.set(s.id, q.map(round)); };
      const up = () => { b.removeEventListener('pointermove', mv); b.removeEventListener('pointerup', up); b.removeEventListener('pointercancel', up); if (moved) changed(); };
      b.addEventListener('pointermove', mv); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    });
    b.addEventListener('keydown', e => {
      const d = e.shiftKey ? 0.05 : 0.01, q = pos.get(s.id).slice(), k2 = { ArrowLeft: [0, -d], ArrowRight: [0, d], ArrowUp: [1, -d], ArrowDown: [1, d] }[e.key];
      if (k2) { e.preventDefault(); q[k2[0]] = round(Math.min(1, Math.max(0, q[k2[0]] + k2[1]))); pos.set(s.id, q); changed(); wrap.querySelector(tf('[data-id="{*}"]', s.id))?.focus(); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); pos.set(s.id, null); changed(); }
    });
    b.dataset.id = s.id;
    return b;
  }
  const chips = el('div', { class: 'rp-chips' });
  function draw() {
    wrap.querySelectorAll('.rp-pin').forEach(x => x.remove());
    spots.filter(s => pos.get(s.id)).forEach(s => wrap.append(pin(s)));
    wrap.classList.toggle('picking', !!state.sel);
    chips.replaceChildren(...spots.map(s => {
      const on = !!pos.get(s.id);
      return el('button', { class: 'rl-pill', type: 'button', 'aria-pressed': String(state.sel === s.id),
        onclick: () => { state.sel = state.sel === s.id ? '' : s.id; draw(); } }, (on ? '📍 ' : '') + label(s.name));
    }));
    const n = spots.filter(x => !pos.get(x.id)).length;
    left.hidden = !n || !spots.length; left.textContent = n === 1 ? T('1 Tisch steht noch nicht auf dem Plan – er erscheint auf der Pinnwand unter dem Plan.') : tf('{*} Tische stehen noch nicht auf dem Plan – sie erscheinen auf der Pinnwand unter dem Plan.', n);
    const s = spots.find(x => x.id === state.sel);
    hint.textContent = s ? tf('Jetzt auf den Plan tippen, wo „{*}“ steht.', label(s.name)) : spots.length ? T('Tisch antippen, dann auf den Plan tippen. Gesetzte Tische lassen sich verschieben.') : '';
  }
  draw();
  const del = btn(T('Plan löschen'), 'btn-danger btn-sm', () => busy(del, async () => {
    if (!confirm(tf('Raumplan von „{*}“ löschen?\n\nDie Plätze der Tische gehen mit verloren; die Pinnwand zeigt wieder Kacheln.', r.name))) return;
    await api('orga/raumplan/loeschen', { raum: r.id }); state.room = ''; await reload(); toast(T('Raumplan gelöscht.'));
  }));
  return el('div', { class: 'rp' }, el('h4', { class: 'sub-h', text: T('Raumplan') }), intro,
    spots.length ? null : help(T('Diesem Raum ist noch kein Tisch zugeordnet (Tischliste unten, „Raum“ je Tisch).')),
    chips, hint, wrap,
    left,
    el('div', { class: 'actions' }, save, sketchButton(k, r, spots), pick, del, file));
}
