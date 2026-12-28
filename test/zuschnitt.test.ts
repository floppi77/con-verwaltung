import { describe, expect, it } from 'vitest';
// @ts-ignore – reines JavaScript-Modul der Oberfläche
import { clampRect, detectPaper, dragRect, isWhole, rotatedSize, rotatePoint, tiltRect, turnRect } from '../public/zuschnitt-rechnen.js';

type Sheet = { cx: number; cy: number; w: number; h: number; deg: number; lum?: number; text?: boolean };
const W = 240, H = 320;
/** Künstliches Foto: Tisch (bg), darauf gedrehte Blätter mit dunklen „Schriftzeilen“, wahlweise Rauschen (immer gleich). */
function photo(sheets: Sheet[], bg = 60, noise = 0) {
  const data = new Uint8ClampedArray(W * H * 4); let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = bg;
    for (const s of sheets) {
      const [u, w] = rotatePoint(x + .5 - s.cx, y + .5 - s.cy, -s.deg);
      if (Math.abs(u) > s.w / 2 || Math.abs(w) > s.h / 2) continue;
      v = s.lum ?? 230;
      if (s.text && Math.abs(u) < s.w / 2 - 8 && Math.abs(w) < s.h / 2 - 8 && ((w + s.h / 2) % 14) < 4 && ((u + s.w) % 11) < 8) v = 30;
    }
    v += (rnd() - .5) * noise;
    data.set([v, v, v, 255], 4 * (y * W + x));
  }
  return { data, width: W, height: H };
}
/** Alle Papierecken liegen im vorgeschlagenen Rahmen. */
function holds(found: { tilt: number; rect: { x: number; y: number; w: number; h: number } }, s: Sheet) {
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const [px, py] = rotatePoint(a * s.w / 2, b * s.h / 2, s.deg), [x, y] = rotatePoint(s.cx + px - W / 2, s.cy + py - H / 2, found.tilt), r = found.rect;
    expect(x).toBeGreaterThanOrEqual(r.x - .5); expect(x).toBeLessThanOrEqual(r.x + r.w + .5);
    expect(y).toBeGreaterThanOrEqual(r.y - .5); expect(y).toBeLessThanOrEqual(r.y + r.h + .5);
  }
}

describe('Bon erkennen', () => {
  for (const deg of [0, 4, -12, 30]) for (const noise of [0, 40]) it(`gekippt um ${deg} Grad, Rauschen ${noise}`, () => {
    const s = { cx: 125, cy: 165, w: 100, h: 200, deg, text: true }, found = detectPaper(photo([s], 60, noise));
    expect(found).not.toBeNull();
    expect(Math.abs(found.tilt + deg)).toBeLessThanOrEqual(1.5);
    holds(found, s);
    expect(found.rect.w).toBeLessThan(s.w * 1.12); expect(found.rect.h).toBeLessThan(s.h * 1.08); // eng genug: kaum Tisch dabei
  });
  // je Richtung ein eigener Test (60 Fälle), damit auch langsame Rechner unter der Zeitgrenze bleiben
  const shadow = { some: 0, all: 0 }, DIRS = [0, 40, 90, 140, 180, 250, 270, 320];
  it.each(DIRS)('Schatten auf dem Bon, Richtung %i Grad: lieber kein Vorschlag als ein abgeschnittenes Stück', dir => {
    let some = 0, all = 0; const cut: string[] = [];
    for (const dark of [1, .75, .6, .45, .3]) for (const soft of [2, 40]) for (const shift of [-45, 0, 45]) for (const bg of [45, 100]) {
      const deg = [0, 5, -11][all % 3], s = { cx: 120, cy: 160, w: 90, h: 210, deg, text: true }, pic = photo([s], bg, 16), d = pic.data;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { // Schattenkante mit weichem Rand
        const k = rotatePoint(x - 120, y - 160, dir)[1] - shift, f = 1 - (1 - dark) * Math.min(1, Math.max(0, k / soft + .5)), i = 4 * (y * W + x);
        for (let c = 0; c < 3; c++) d[i + c] *= f;
      }
      const found = detectPaper(pic); all++; if (dark === 1) expect(found, 'ohne Schatten immer ein Vorschlag').not.toBeNull(); if (!found) continue;
      some++; try { holds(found, s); } catch { cut.push(JSON.stringify({ deg, dir, dark, soft, shift, bg })); }
    }
    expect(cut).toEqual([]); shadow.some += some; shadow.all += all;
  }, 60_000);
  it('Schatten auf dem Bon: trotzdem oft genug ein Vorschlag', () => {
    expect(shadow.all).toBe(DIRS.length * 60); expect(shadow.some).toBeGreaterThan(shadow.all * .35);
  });
  it('vor unruhigem Hintergrund: heller Boden daneben, dunkles Regal dahinter, Daumen am Rand', () => {
    for (const deg of [0, 9, -7]) for (const flip of [false, true]) {
      const s = { cx: 118, cy: 160, w: 92, h: 230, deg, text: true }, pic = photo([s], 60, 16), d = pic.data;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const [u, v] = rotatePoint(x + .5 - s.cx, y + .5 - s.cy, -deg), yy = flip ? H - y : y, i = 4 * (y * W + x);
        const thumb = (u + 52) ** 2 / 340 + (v - 20) ** 2 / 90 < 1, on = Math.abs(u) <= s.w / 2 && Math.abs(v) <= s.h / 2;
        if (thumb) d.set([205, 150, 125], i);
        else if (!on && yy > 150 && x > 110) d.set([178 + (x % 37 < 2 ? -40 : 0), 166, 150], i); // Fliesen, fast so hell wie Papier
        else if (!on && yy < 90) d.set(x % 14 < 5 ? [215, 170, 40] : [40, 45, 60], i);           // bunte Packungen
      }
      const found = detectPaper(pic); expect(found, 'Drehung ' + deg + (flip ? ' umgedreht' : '')).not.toBeNull(); holds(found, s);
      expect(found.rect.w).toBeLessThan(s.w * 1.2); expect(found.rect.h).toBeLessThan(s.h * 1.1);
    }
  });
  it('gemusterter Holztisch: Der Bon wird trotzdem gefunden', () => {
    for (const deg of [0, 5, -11, -28]) {
      const s = { cx: 120, cy: 160, w: 90, h: 210, deg, text: true }, pic = photo([s], 80, 16), d = pic.data;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { // helle und dunkle Schlieren, nur auf dem Tisch
        const [u, v] = rotatePoint(x + .5 - s.cx, y + .5 - s.cy, -deg); if (Math.abs(u) <= s.w / 2 && Math.abs(v) <= s.h / 2) continue;
        const f = 1 + .12 * (Math.sin(.042 * x + .026 * y) + Math.sin(.1 * x - .062 * y + 2) + Math.sin(.18 * x + .16 * y + 4)), i = 4 * (y * W + x);
        for (let c = 0; c < 3; c++) d[i + c] *= f;
      }
      const found = detectPaper(pic); expect(found, 'Winkel ' + deg).not.toBeNull(); holds(found, s);
    }
  });
  it('kein Vorschlag bei hellem Papier auf hellem Grund, weißem oder dunklem Bild und bildfüllendem Blatt', () => {
    expect(detectPaper(photo([{ cx: 120, cy: 160, w: 100, h: 200, deg: 3 }], 205, 12))).toBeNull();
    expect(detectPaper(photo([], 255))).toBeNull();
    expect(detectPaper(photo([], 40, 30))).toBeNull();
    expect(detectPaper(photo([{ cx: 120, cy: 160, w: 236, h: 316, deg: 0 }]))).toBeNull();
  });
  it('kein Vorschlag, wenn die helle Fläche nicht rechteckig oder winzig ist', () => {
    expect(detectPaper(photo([{ cx: 90, cy: 160, w: 60, h: 220, deg: 0 }, { cx: 130, cy: 240, w: 140, h: 60, deg: 0 }]))).toBeNull();
    expect(detectPaper(photo([{ cx: 120, cy: 160, w: 30, h: 40, deg: 0 }]))).toBeNull();
  });
  it('zwei Blätter: das größere gewinnt', () => {
    const big = { cx: 80, cy: 170, w: 100, h: 220, deg: 5 }, found = detectPaper(photo([big, { cx: 190, cy: 60, w: 60, h: 70, deg: -20 }]));
    expect(Math.abs(found.tilt + 5)).toBeLessThanOrEqual(1.5); holds(found, big); expect(found.rect.w).toBeLessThan(115);
  });
});

describe('Rahmen rechnen', () => {
  const r = { x: -40, y: -10, w: 30, h: 80 };
  it('Vierteldrehungen: Der Rahmen bleibt auf demselben Bildinhalt', () => {
    const [x, y] = rotatePoint(r.x, r.y, 90), t = turnRect(r, 1); // alte Ecke oben links liegt danach oben rechts
    expect(t.x + t.w).toBeCloseTo(x); expect(t.y).toBeCloseTo(y);
    expect(turnRect(t, -1)).toEqual(r);
    expect(turnRect(turnRect(turnRect(turnRect(r, 1), 1), 1), 1)).toEqual(r);
  });
  it('feines Drehen nimmt die Mitte mit und lässt die Größe', () => {
    const t = tiltRect(r, 10), [x, y] = rotatePoint(r.x + 15, r.y + 40, 10);
    expect([t.x + 15, t.y + 40, t.w, t.h]).toEqual([expect.closeTo(x), expect.closeTo(y), 30, 80]);
  });
  it('gedrehtes Feld', () => {
    expect(rotatedSize(300, 200, 90).w).toBeCloseTo(200); expect(rotatedSize(300, 200, 90).h).toBeCloseTo(300);
    expect(rotatedSize(100, 100, 45).w).toBeCloseTo(141.42, 1);
  });
  it('Begrenzen und Mindestgröße', () => {
    const box = { w: 200, h: 300 };
    expect(clampRect(null, box)).toEqual({ x: -100, y: -150, w: 200, h: 300 });
    expect(clampRect({ x: 500, y: -500, w: 1, h: 900 }, box)).toEqual({ x: 50, y: -150, w: 50, h: 300 });
    expect(clampRect({ x: 0, y: 0, w: 5, h: 5 }, { w: 20, h: 20 })).toEqual({ x: -10, y: -10, w: 20, h: 20 });
    const all = clampRect(null, box);
    expect(dragRect(all, -1, -1, 30, 40, box)).toEqual({ x: -70, y: -110, w: 170, h: 260 });
    expect(dragRect(all, -1, 0, 999, 999, box)).toEqual({ x: 50, y: -150, w: 50, h: 300 });
    expect(dragRect(all, 1, 1, -999, 999, box)).toEqual({ x: -100, y: -150, w: 50, h: 300 });
    expect(dragRect({ x: 0, y: 0, w: 60, h: 60 }, 0, 0, -999, 5, box)).toEqual({ x: -100, y: 5, w: 60, h: 60 });
  });
  it('„ganzes Foto“ erkennen', () => {
    expect(isWhole({ turn: 0, tilt: 0, rect: null }, 200, 300)).toBe(true);
    expect(isWhole({ turn: 0, tilt: 0, rect: { x: -100, y: -150, w: 200, h: 300 } }, 200, 300)).toBe(true);
    expect(isWhole({ turn: 90, tilt: 0, rect: null }, 200, 300)).toBe(false);
    expect(isWhole({ turn: 0, tilt: .5, rect: null }, 200, 300)).toBe(false);
    expect(isWhole({ turn: 0, tilt: 0, rect: { x: -90, y: -150, w: 190, h: 300 } }, 200, 300)).toBe(false);
  });
});
