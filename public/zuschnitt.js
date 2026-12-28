// Fenster „Foto zuschneiden“: Ausschnitt und Drehung wählen, bei Kassenbons mit Vorschlag. Alles im Browser; gezeichnet wird aus dem Original.
import { T } from './verwaltung-i18n.js';
import { clampRect, detectPaper, dragRect, isWhole, rotatedSize, tiltRect, turnRect } from './zuschnitt-rechnen.js';

const DETECT_SIDE = 320, VIEW_SIDE = 1600, TILT = 15;
const load = url => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(T('Dieses Bild kann der Browser nicht öffnen. Bitte als JPEG oder PNG speichern.'))); i.src = url; });
/** Bild verkleinert auf eine Zeichenfläche legen (weißer Grund für durchsichtige Stellen). */
function small(img, side) {
  const f = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * f)); c.height = Math.max(1, Math.round(img.naturalHeight * f));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
function detectOn(img) {
  const c = small(img, DETECT_SIDE), found = detectPaper(c.getContext('2d').getImageData(0, 0, c.width, c.height));
  if (!found) return null;
  const fx = img.naturalWidth / c.width, fy = img.naturalHeight / c.height, r = found.rect; // Seiten sind gleich verkleinert, bis auf Rundung
  return { tilt: found.tilt, rect: { x: r.x * fx, y: r.y * fy, w: r.w * fx, h: r.h * fy } };
}

/** → { state, whole, width, height, draw(canvas, scale) } bei „Übernehmen“, null bei Abbrechen. state zum erneuten Öffnen wieder mitgeben. */
export async function cropDialog(el, file, { detect = false, state } = {}) {
  const url = URL.createObjectURL(file);
  try {
    const img = await load(url), W = img.naturalWidth, H = img.naturalHeight;
    return await open(el, img, W, H, detect, state);
  } finally { URL.revokeObjectURL(url); }
}

function open(el, img, W, H, detect, start) {
  const view = small(img, VIEW_SIDE);
  let found, status = '';
  const suggest = () => { if (found === undefined) found = detectOn(img); return found; };
  const st = start ? { ...start } : { turn: 0, tilt: 0, rect: null };
  /** Vorschlag übernehmen; schon gemachte Vierteldrehungen bleiben. */
  function auto() {
    const s = suggest();
    if (!s) { st.tilt = 0; st.rect = null; status = T('Kein Bon erkannt. Zieh den Rahmen selbst zurecht.'); return; }
    st.tilt = s.tilt; st.rect = s.rect;
    for (let i = 0; i < st.turn / 90; i++) st.rect = turnRect(st.rect, 1);
    status = T('Bon erkannt. Bitte prüfen, ob alles drauf ist.');
  }
  if (!start && detect) auto();
  const angle = () => st.turn + st.tilt, box = () => rotatedSize(W, H, angle()), frameRect = () => clampRect(st.rect, box());

  const canvas = el('canvas', { 'aria-label': T('Vorschau des Fotos') }), shade = el('div', { class: 'zs-shade' });
  const names = [[-1, -1, T('Ecke oben links verschieben (Pfeiltasten)')], [0, -1, T('Obere Kante verschieben (Pfeiltasten)')], [1, -1, T('Ecke oben rechts verschieben (Pfeiltasten)')],
    [1, 0, T('Rechte Kante verschieben (Pfeiltasten)')], [1, 1, T('Ecke unten rechts verschieben (Pfeiltasten)')], [0, 1, T('Untere Kante verschieben (Pfeiltasten)')],
    [-1, 1, T('Ecke unten links verschieben (Pfeiltasten)')], [-1, 0, T('Linke Kante verschieben (Pfeiltasten)')]];
  const move = el('button', { type: 'button', class: 'zs-move', 'aria-label': T('Ganzen Rahmen verschieben (Pfeiltasten)') });
  const handles = names.map(([hx, hy, label]) => { const b = el('button', { type: 'button', class: 'zs-h ' + (hx && hy ? 'zs-corner' : 'zs-edge'), 'aria-label': label }); b.style.left = (hx + 1) * 50 + '%'; b.style.top = (hy + 1) * 50 + '%'; return [b, hx, hy]; });
  const frame = el('div', { class: 'zs-frame' }, move, ...handles.map(h => h[0]));
  const pic = el('div', { class: 'zs-pic' }, canvas, el('div', { class: 'zs-clip' }, shade), frame);
  const stage = el('div', { class: 'zs-stage' }, pic);
  let scale = 1;

  /** Nur den Rahmen neu setzen (beim Ziehen), ohne das Bild neu zu zeichnen. */
  function place() {
    const b = box(), r = frameRect(), pct = v => v * 100 + '%';
    for (const e of [frame, shade]) Object.assign(e.style, { left: pct(r.x / b.w + .5), top: pct(r.y / b.h + .5), width: pct(r.w / b.w), height: pct(r.h / b.h) });
  }
  function paint() {
    const b = box(), w = stage.clientWidth - 44, h = stage.clientHeight - 44; // Platz für die Griffe am Rand
    if (w <= 0 || h <= 0) return;
    scale = Math.min(w / b.w, h / b.h);
    pic.style.width = b.w * scale + 'px'; pic.style.height = b.h * scale + 'px';
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(b.w * scale * dpr)); canvas.height = Math.max(1, Math.round(b.h * scale * dpr));
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
    g.translate(canvas.width / 2, canvas.height / 2); g.scale(scale * dpr, scale * dpr); g.rotate(angle() * Math.PI / 180);
    g.drawImage(view, -W / 2, -H / 2, W, H);
    place();
  }
  const drag = (hx, hy, dx, dy, from) => { st.rect = dragRect(from, hx, hy, dx, dy, box()); place(); };
  for (const [b, hx, hy] of [[move, 0, 0], ...handles]) {
    b.addEventListener('pointerdown', e => {
      if (e.button) return;
      e.preventDefault(); b.focus(); b.setPointerCapture(e.pointerId);
      const x = e.clientX, y = e.clientY, from = frameRect();
      const mv = ev => drag(hx, hy, (ev.clientX - x) / scale, (ev.clientY - y) / scale, from);
      const up = () => { b.removeEventListener('pointermove', mv); b.removeEventListener('pointerup', up); b.removeEventListener('pointercancel', up); };
      b.addEventListener('pointermove', mv); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    });
    b.addEventListener('keydown', e => {
      const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!k) return;
      e.preventDefault();
      const d = e.shiftKey ? .05 : .01, bx = box();
      drag(hx, hy, k[0] * d * bx.w, k[1] * d * bx.h, frameRect());
    });
  }

  const info = el('p', { class: 'help zs-status', role: 'status' });
  const slider = el('input', { type: 'range', step: '0.25', oninput: () => { const v = Number(slider.value); if (st.rect) st.rect = tiltRect(st.rect, v - st.tilt); st.tilt = v; paint(); } });
  function refresh() {
    const max = Math.max(TILT, Math.ceil(Math.abs(st.tilt))); // ein Vorschlag darf über die üblichen 15 Grad hinausgehen
    slider.min = String(-max); slider.max = String(max); slider.value = String(st.tilt);
    info.textContent = status; info.hidden = !status; paint();
  }
  const turn = dir => { if (st.rect) st.rect = turnRect(st.rect, dir); st.turn = (st.turn + dir * 90 + 360) % 360; refresh(); };
  const button = (text, onclick, cls = 'btn-ghost') => el('button', { type: 'button', class: 'btn ' + cls, onclick, text });
  /** Bon noch einmal suchen: erst sichtbar suchen, dann das Ergebnis melden, auch wenn sich der Rahmen nicht ändert. */
  const seek = button(T('Automatisch'), () => {
    const before = JSON.stringify([st.tilt, st.rect]);
    seek.disabled = true; status = T('Suche den Bon …'); refresh();
    setTimeout(() => {
      auto(); if (found && JSON.stringify([st.tilt, st.rect]) === before) status = T('Bon erkannt. Der Rahmen saß schon richtig.');
      seek.disabled = false; seek.focus(); refresh();
      for (const e of [frame, info]) { e.classList.remove('zs-flash'); void e.offsetWidth; e.classList.add('zs-flash'); }
    }, 350);
  });
  let ok = false;
  const d = el('dialog', { class: 'zs-dlg', 'aria-label': T('Foto zuschneiden') });
  const apply = button(T('Übernehmen'), () => { ok = true; d.close(); }, 'btn-primary');
  d.append(el('div', { class: 'zs-wrap' }, stage, el('div', { class: 'zs-side' },
    el('div', { class: 'zs-tools' }, info,
      el('div', { class: 'zs-row' }, button(T('Links drehen'), () => turn(-1)), button(T('Rechts drehen'), () => turn(1))),
      el('label', { class: 'zs-tilt' }, el('span', { text: T('Gerade ausrichten') }), slider),
      el('div', { class: 'zs-row' }, detect ? seek : null,
        button(T('Ganzes Foto'), () => { st.turn = 0; st.tilt = 0; st.rect = null; status = ''; refresh(); }))),
    el('div', { class: 'zs-row zs-done' }, apply, button(T('Abbrechen'), () => d.close())))));
  return new Promise(resolve => {
    const watch = new ResizeObserver(() => paint());
    d.addEventListener('close', () => {
      watch.disconnect(); d.remove();
      if (!ok) return resolve(null);
      const whole = isWhole(st, W, H), r = frameRect(), deg = angle();
      resolve({ state: { ...st }, whole, width: Math.max(1, Math.round(r.w)), height: Math.max(1, Math.round(r.h)),
        draw(c, f = 1) {
          c.width = Math.max(1, Math.round(r.w * f)); c.height = Math.max(1, Math.round(r.h * f));
          const g = c.getContext('2d');
          g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
          g.scale(c.width / r.w, c.height / r.h); g.translate(-r.x, -r.y); g.rotate(deg * Math.PI / 180); g.drawImage(img, -W / 2, -H / 2, W, H);
        } });
    });
    document.body.append(d); d.showModal(); apply.focus(); refresh(); watch.observe(stage);
  });
}
