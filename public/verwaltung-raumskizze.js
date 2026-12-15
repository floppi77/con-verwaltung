// Raumskizze-Editor (Verwaltung › Pinnwand › Spielräume & Tische › Raum › Raumplan): kleines Zeichenprogramm in einem Fenster.
// Raumform (Rechteck, Quadrat, rund, oval, L-Form) mit Maßen in Metern; Tische des Raums mit Plätzen (Stühle erscheinen von selbst),
// Rechtecke mit Text (auch senkrecht), Türen, Fenster und Texte. „Speichern“ zeichnet daraus das Bild, lädt es hoch,
// speichert die Skizze und setzt die Tische auf der Pinnwand an ihre Stelle. Zeichnen: public/raumskizze.js.
import { MARGIN, ROOM_SHAPES, CORNERS, drawSketch, suggestSketch, sketchBlob, tableSpot, seatsGuess } from './raumskizze.js';
import { T, tf } from './verwaltung-i18n.js';

const snap = v => Math.round(v * 20) / 20; // 5 cm
const clone = o => JSON.parse(JSON.stringify(o));
const KIND = { table: T('Tisch'), box: T('Rechteck'), door: T('Tür'), window: T('Fenster'), text: T('Text') };

export function sketchButton(k, r, spots) {
  return k.btn(r.planSketch ? T('Skizze bearbeiten') : T('Skizze zeichnen'), r.planRev && !r.planSketch ? 'btn-ghost btn-sm' : 'btn-primary btn-sm', () => openEditor(k, r, spots).catch(e => k.toast(e.message, 6000)));
}

async function openEditor(k, r, spots) {
  const { el, api, upload, toast, busy, reload } = k;
  if (r.planRev && !r.planSketch && !confirm(tf('Für „{*}“ gibt es ein hochgeladenes Bild. Eine Skizze ersetzt es beim Speichern.\n\nTrotzdem eine Skizze zeichnen?', r.name))) return;
  let sk = null;
  if (r.planSketch) sk = (await api('orga/raumplan/skizze?raum=' + encodeURIComponent(r.id))).sketch;
  const names = new Map(spots.map(s => [s.id, s.name]));
  const gone = [];
  if (sk) {
    // Tische über ihre id zuordnen, sonst über den Namen (z. B. nach dem Kopieren einer Con); fehlende fallen weg
    sk.items = sk.items.filter(it => {
      if (it.t !== 'table') return true;
      if (names.has(it.spot)) return true;
      const by = spots.find(s => s.name === it.label);
      if (by) { it.spot = by.id; return true; }
      gone.push(it.label || '?'); return false;
    });
  } else sk = suggestSketch(spots);
  let sel = null, dirty = !r.planSketch;
  const label = n => /^\d/.test(n) ? tf('Tisch {*}', n) : n;

  const dlg = el('dialog', { class: 'sk-dlg', 'aria-labelledby': 'sk-h' });
  const close = () => { if (dirty && !confirm(T('Die Skizze ist nicht gespeichert. Trotzdem schließen?'))) return; dlg.close(); };
  dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
  dlg.addEventListener('close', () => dlg.remove());

  /* ---------- Raum ---------- */
  const num = (v, min, max, step = 0.1) => el('input', { type: 'number', inputmode: 'decimal', min: String(min), max: String(max), step: String(step), value: String(v) });
  const fld = (txt, input) => el('label', { class: 'sk-f' }, el('span', { text: txt }), input);
  const shape = el('select', { 'aria-label': T('Raumform') }); ROOM_SHAPES.forEach(([v, t]) => shape.append(new Option(t, v, false, sk.room.shape === v)));
  const rw = num(sk.room.w, 2, 100), rh = num(sk.room.h, 2, 100);
  const corner = el('select'); CORNERS.forEach(([v, t]) => corner.append(new Option(t, v, false, sk.room.corner === v)));
  const cw = num(sk.room.cutW || Math.round(sk.room.w / 3), 0, 99), ch = num(sk.room.cutH || Math.round(sk.room.h / 3), 0, 99);
  const lBox = el('span', { class: 'sk-l' }, fld(T('Ecke frei'), corner), fld(T('Aussparung Breite (m)'), cw), fld(T('Aussparung Tiefe (m)'), ch));
  // Trapez und Dreieck
  const inL = num(sk.room.inL ?? 0, 0, 100), inR = num(sk.room.inR ?? 0, 0, 100), apex = num(sk.room.apex ?? 0, 0, 100);
  const flip = el('input', { type: 'checkbox' }); flip.checked = !!sk.room.flip;
  const flipF = el('label', { class: 'sk-chk sk-chk-bar' }, flip, el('span', { text: T('Auf den Kopf stellen') }));
  const trapBox = el('span', { class: 'sk-l' }, fld(T('Einzug oben links (m)'), inL), fld(T('Einzug oben rechts (m)'), inR));
  const triBox = el('span', { class: 'sk-l' }, fld(T('Spitze ab links (m)'), apex));
  const shapeBoxes = () => { const s = sk.room.shape; lBox.hidden = s !== 'L'; trapBox.hidden = s !== 'trap'; triBox.hidden = s !== 'tri'; flipF.hidden = s !== 'trap' && s !== 'tri'; };
  const roomIn = () => {
    const R = sk.room; R.shape = shape.value;
    R.w = Math.min(100, Math.max(2, Number(rw.value) || R.w));
    R.h = R.shape === 'square' || R.shape === 'round' ? R.w : Math.min(100, Math.max(2, Number(rh.value) || R.h));
    if (R.shape === 'square' || R.shape === 'round') rh.value = String(R.w);
    rh.disabled = R.shape === 'square' || R.shape === 'round';
    R.corner = corner.value; R.cutW = Math.max(0, Math.min(R.w - 1, Number(cw.value) || 0)); R.cutH = Math.max(0, Math.min(R.h - 1, Number(ch.value) || 0));
    // beim ersten Wechsel zu Trapez/Dreieck sinnvolle Werte vorschlagen
    if (R.shape === 'trap' && !(Number(inL.value) || Number(inR.value))) { inL.value = inR.value = String(Math.round(R.w / 4 * 10) / 10); }
    if (R.shape === 'tri' && !Number(apex.value)) apex.value = String(Math.round(R.w / 2 * 10) / 10);
    R.inL = Math.max(0, Math.min(R.w, Number(inL.value) || 0)); R.inR = Math.max(0, Math.min(R.w - R.inL, Number(inR.value) || 0));
    R.apex = Math.max(0, Math.min(R.w, Number(apex.value) || 0)); R.flip = flip.checked;
    shapeBoxes(); dirty = true; paint();
  };
  [shape, rw, rh, corner, cw, ch, inL, inR, apex].forEach(x => x.addEventListener('input', roomIn)); flip.addEventListener('change', roomIn);
  shapeBoxes(); rh.disabled = sk.room.shape === 'square' || sk.room.shape === 'round';

  /* ---------- Hinzufügen ---------- */
  const freeSpots = () => spots.filter(s => !sk.items.some(it => it.t === 'table' && it.spot === s.id));
  const tablePick = el('select', { 'aria-label': T('Tisch zum Einzeichnen') });
  const add = it => { sk.items.push(it); sel = it; dirty = true; paint(); props(); canvas.focus(); };
  const mid = () => [snap(sk.room.w / 2), snap(sk.room.h / 2)];
  const addTable = k.btn(T('Tisch einzeichnen'), 'btn-sm', () => {
    const s = spots.find(x => x.id === tablePick.value); if (!s) return;
    const seats = seatsGuess(s), [x, y] = mid(); add({ t: 'table', spot: s.id, label: s.name, round: false, seats, w: seats > 6 ? 2.4 : 1.6, h: seats > 6 ? 1.0 : 0.9, x, y });
  });
  const addBtns = [
    k.btn(T('Rechteck mit Text'), 'btn-ghost btn-sm', () => { const [x, y] = mid(); add({ t: 'box', label: T('Regal'), vertical: false, w: 2, h: 0.6, x, y }); }),
    k.btn(T('Tür'), 'btn-ghost btn-sm', () => add({ t: 'door', x: snap(Math.min(1.2, sk.room.w / 2)), y: sk.room.h, w: 1, h: 0.2, flip: true })),
    k.btn(T('Fenster'), 'btn-ghost btn-sm', () => add({ t: 'window', x: snap(sk.room.w / 2), y: 0, w: Math.min(2, sk.room.w / 2), h: 0.2 })),
    k.btn(T('Text'), 'btn-ghost btn-sm', () => { const [x, y] = mid(); add({ t: 'text', label: T('Text'), vertical: false, w: 2, h: 0.5, x, y }); }),
    k.btn(T('Neu vorschlagen'), 'btn-ghost btn-sm', () => {
      if (!confirm(T('Die Skizze neu aus den Tischen des Raums vorschlagen? Was hier gezeichnet ist, wird ersetzt.'))) return;
      sk = suggestSketch(spots); sel = null; dirty = true; syncRoom(); paint(); props();
    }),
  ];
  const syncRoom = () => { shape.value = sk.room.shape; rw.value = String(sk.room.w); rh.value = String(sk.room.h); flip.checked = false; shapeBoxes(); rh.disabled = sk.room.shape === 'square' || sk.room.shape === 'round'; };
  function tableBar() {
    const f = freeSpots(); tablePick.replaceChildren(...f.map(s => new Option(label(s.name), s.id)));
    tablePick.hidden = addTable.hidden = !f.length; // alle Tische des Raums sind schon eingezeichnet
  }

  /* ---------- Zeichenfläche ---------- */
  const canvas = el('canvas', { class: 'sk-canvas', tabindex: '0', role: 'img', 'aria-label': tf('Skizze des Raums {*}. Teil antippen und ziehen; Pfeiltasten verschieben, Entf entfernt, R dreht.', r.name) });
  const stage = el('div', { class: 'sk-stage' }, canvas);
  let scale = 40;
  function paint() {
    const R = sk.room, W = R.w + 2 * MARGIN, H = R.h + 2 * MARGIN, dpr = window.devicePixelRatio || 1;
    const avail = Math.max(240, (stage.clientWidth || 600) - 12), maxH = Math.max(260, window.innerHeight * 0.55);
    scale = Math.min(avail / W, maxH / H);
    canvas.style.width = Math.round(W * scale) + 'px'; canvas.style.height = Math.round(H * scale) + 'px';
    canvas.width = Math.round(W * scale * dpr); canvas.height = Math.round(H * scale * dpr);
    drawSketch(canvas.getContext('2d'), sk, { scale: scale * dpr, sel, names });
    tableBar();
  }
  const toM = e => { const b = canvas.getBoundingClientRect(); return [(e.clientX - b.left) / scale - MARGIN, (e.clientY - b.top) / scale - MARGIN]; };
  const hit = ([mx, my]) => {
    const order = { text: 0, table: 1, box: 2, door: 3, window: 4 };
    return sk.items.slice().sort((a, b) => order[a.t] - order[b.t]).find(it => {
      const pad = it.t === 'table' && it.seats ? 0.6 : 0.1, w = Math.max(it.w, 0.4) / 2 + pad, h = Math.max(it.h, 0.4) / 2 + pad;
      return Math.abs(mx - it.x) <= w && Math.abs(my - it.y) <= h;
    }) || null;
  };
  canvas.addEventListener('pointerdown', e => {
    const p = toM(e), it = hit(p); sel = it; paint(); props();
    if (!it) return;
    canvas.setPointerCapture(e.pointerId);
    const ox = p[0] - it.x, oy = p[1] - it.y, lim = (v, max) => Math.min(max + MARGIN * 0.8, Math.max(-MARGIN * 0.8, v));
    const mv = ev => { const q = toM(ev); it.x = lim(snap(q[0] - ox), sk.room.w); it.y = lim(snap(q[1] - oy), sk.room.h); dirty = true; paint(); };
    const up = () => { canvas.removeEventListener('pointermove', mv); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up); props(); };
    canvas.addEventListener('pointermove', mv); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  });
  canvas.addEventListener('keydown', e => {
    if (!sel) return;
    const d = e.shiftKey ? 0.5 : 0.1, mv = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key];
    if (mv) { e.preventDefault(); sel.x = snap(sel.x + mv[0]); sel.y = snap(sel.y + mv[1]); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); return; }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); rotate(); return; }
    else return;
    dirty = true; paint(); props();
  });
  const rotate = () => { if (!sel) return; [sel.w, sel.h] = [sel.h, sel.w]; dirty = true; paint(); props(); };
  const remove = () => { if (!sel) return; sk.items = sk.items.filter(x => x !== sel); sel = null; dirty = true; paint(); props(); };

  /* ---------- Eigenschaften des gewählten Teils ---------- */
  const panel = el('div', { class: 'sk-props', 'aria-live': 'polite' });
  const nameOf = it => it.t === 'table' ? label(names.get(it.spot) || it.label || '?') : it.label ? KIND[it.t] + ' „' + it.label + '“' : KIND[it.t];
  function props() {
    const pick = el('select', { 'aria-label': T('Teil wählen') });
    pick.append(new Option(T('– Teil wählen –'), ''));
    sk.items.forEach((it, i) => pick.append(new Option(nameOf(it), String(i), false, it === sel)));
    pick.addEventListener('change', () => { sel = sk.items[Number(pick.value)] || null; paint(); props(); });
    const out = [fld(T('Teil'), pick)];
    if (!sel) {
      out.push(el('p', { class: 'help', text: T('Teil antippen oder oben wählen. Ziehen verschiebt, Pfeiltasten auch (mit Umschalt in größeren Schritten).') }));
      panel.replaceChildren(...out); return;
    }
    const it = sel, set = (key, v) => { it[key] = v; dirty = true; paint(); };
    const size = (key, txt, min) => { const i = num(it[key], min, 100); i.addEventListener('input', () => { const v = Number(i.value); if (v >= min) set(key, Math.min(100, v)); }); return fld(txt, i); };
    if (it.t === 'table') {
      const sp = el('select'); [...spots.filter(s => s.id === it.spot), ...freeSpots()].forEach(s => sp.append(new Option(label(s.name), s.id, false, s.id === it.spot)));
      sp.addEventListener('change', () => { it.spot = sp.value; it.label = names.get(sp.value) || ''; dirty = true; paint(); props(); });
      const form = el('select'); [[T('eckig'), false], [T('rund'), true]].forEach(([t, v]) => form.append(new Option(t, String(v), false, !!it.round === v)));
      form.addEventListener('change', () => set('round', form.value === 'true'));
      const seats = num(it.seats, 0, 24, 1); seats.addEventListener('input', () => { const v = Math.round(Number(seats.value)); if (v >= 0 && v <= 24) set('seats', v); });
      out.push(fld(T('Tisch'), sp), fld(T('Form'), form), fld(T('Plätze'), seats), size('w', T('Breite (m)'), 0.4), size('h', T('Tiefe (m)'), 0.4));
    } else if (it.t === 'box' || it.t === 'text') {
      const t = el('input', { type: 'text', maxlength: '60', value: it.label || '' }); t.addEventListener('input', () => set('label', t.value));
      const v = el('input', { type: 'checkbox' }); v.checked = !!it.vertical; v.addEventListener('change', () => set('vertical', v.checked));
      out.push(fld(T('Beschriftung'), t), el('label', { class: 'sk-chk' }, v, el('span', { text: T('Senkrecht (von unten nach oben)') })), size('w', T('Breite (m)'), 0.1), size('h', T('Tiefe (m)'), 0.1));
    } else {
      const len = num(Math.max(it.w, it.h), 0.4, 20); len.addEventListener('input', () => { const v = Number(len.value); if (v >= 0.4) { if (it.w >= it.h) it.w = Math.min(20, v); else it.h = Math.min(20, v); dirty = true; paint(); } });
      out.push(fld(T('Breite (m)'), len), el('p', { class: 'help', text: it.t === 'door' ? T('Auf die Wand ziehen. „Drehen“ stellt die Tür für eine senkrechte Wand quer.') : T('Auf die Wand ziehen. „Drehen“ stellt das Fenster für eine senkrechte Wand quer.') }));
      if (it.t === 'door') out.push(k.btn(T('Aufschlag wechseln'), 'btn-ghost btn-sm', () => { it.flip = !it.flip; dirty = true; paint(); }));
    }
    out.push(el('div', { class: 'actions' }, k.btn(T('Drehen'), 'btn-ghost btn-sm', rotate), k.btn(T('Entfernen'), 'btn-danger btn-sm', remove)));
    panel.replaceChildren(...out);
  }

  /* ---------- Speichern ---------- */
  const save = k.btn(T('Speichern'), 'btn-primary', () => busy(save, async () => {
    sk.items.forEach(it => { if (it.t === 'table') it.label = names.get(it.spot) || it.label || ''; });
    const b = await sketchBlob(sk, names);
    await upload(tf('orga/raumplan/bild?raum={*}&w={*}&h={*}', r.id, b.w, b.h), b.blob);
    await api('orga/raumplan/skizze', { raum: r.id, sketch: sk });
    const at = new Map(sk.items.filter(it => it.t === 'table' && it.spot).map(it => [it.spot, tableSpot(sk, it)]));
    await api('orga/raumplan/plaetze', { raum: r.id, tische: spots.map(s => { const p = at.get(s.id); return { id: s.id, x: p ? p[0] : null, y: p ? p[1] : null }; }) });
    dirty = false; dlg.close(); await reload(); toast(tf('Raumskizze für „{*}“ gespeichert.', r.name));
  }));
  const cancel = k.btn(T('Abbrechen'), 'btn-ghost', close);

  dlg.append(...[
    el('div', { class: 'sk-head' }, el('h2', { id: 'sk-h' }, T('Raumskizze: '), el('span', { translate: 'no', text: r.name })), k.btn(T('Schließen'), 'btn-ghost btn-sm', close)),
    gone.length ? el('p', { class: 'help', text: tf('Nicht mehr in diesem Raum und deshalb weggelassen: {*}', gone.join(', ')) }) : null,
    el('div', { class: 'sk-bar' }, fld(T('Raumform'), shape), fld(T('Breite (m)'), rw), fld(T('Tiefe (m)'), rh), lBox, trapBox, triBox, flipF),
    el('div', { class: 'sk-bar' }, tablePick, addTable, ...addBtns),
    el('div', { class: 'sk-main' }, stage, panel),
    el('div', { class: 'sk-foot' }, el('p', { class: 'help', text: T('Stühle erscheinen von selbst nach der Zahl der Plätze. Die Pinnwand zeigt die Skizze in der Raumübersicht; die Tische stehen dort, wo sie hier eingezeichnet sind.') }),
      el('div', { class: 'actions' }, cancel, save))].filter(Boolean));
  document.body.append(dlg);
  dlg.showModal();
  paint(); props();
  const ro = new ResizeObserver(() => paint()); ro.observe(stage);
  dlg.addEventListener('close', () => ro.disconnect());
  canvas.focus();
}
