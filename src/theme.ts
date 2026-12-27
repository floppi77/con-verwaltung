/**
 * Farbschema je Con: Vorlage („gruen“, „himmel-minze“ …), drei eigene Farben („#rrggbb,#rrggbb,#rrggbb“) oder nur eine („#rrggbb“, die beiden anderen wählt die App).
 * Jedes Schema hat eine Hauptfarbe (Knöpfe, Auswahl, Links), eine zweite (Mitteilungen, „Startet bald“), eine dritte (Programm, „Regeln werden erklärt“)
 * und einen getönten Hintergrund. Daraus entstehen alle Farben für hell und dunkel; Kontraste werden nachgeregelt.
 * Die Signalfarben (Läuft, Warnung, Fehler) gehören nicht zum Schema und bleiben immer gleich (con.html, style.css; Auswahl und Vorschau: public/farben.js).
 */
type Tone = [hue: number, sat: number];
interface Scheme {
  label: string; main: string; second: Tone; third: Tone; ground: Tone;
  /** Nur Pastell: Schrift auf der Hauptfarbe, zarte Fläche, Textfarbe, Hauptfarbe beim Überfahren. */
  pastel?: [on: string, soft: string, ink: string, hover: string];
  /** Ausgangsfarbe für die dunkle Ansicht, wenn sie von der Hauptfarbe abweicht. */
  dark?: string;
}
export const SCHEMES: Record<string, Scheme> = {
  gruen: { label: 'Grün', main: '#1e6b3c', second: [204, 70], third: [318, 48], ground: [46, 34] },
  petrol: { label: 'Petrol', main: '#0f766e', second: [262, 48], third: [326, 58], ground: [176, 26] },
  blau: { label: 'Blau', main: '#1f5fa8', second: [162, 72], third: [280, 50], ground: [212, 34] },
  lila: { label: 'Lila', main: '#6b3fa0', second: [186, 78], third: [326, 60], ground: [268, 28] },
  pink: { label: 'Beere', main: '#a8306b', second: [214, 62], third: [168, 68], ground: [336, 26] },
  rot: { label: 'Rot', main: '#b3261e', second: [184, 78], third: [232, 46], ground: [34, 36] },
  orange: { label: 'Orange', main: '#b45309', second: [212, 66], third: [290, 40], ground: [38, 44] },
  grau: { label: 'Anthrazit', main: '#44505c', second: [206, 74], third: [166, 66], ground: [212, 14] },
  'minze-flieder': { label: 'Minze & Flieder', main: '#9fdcc2', pastel: ['#0f3327', '#e2f6ec', '#1c5f48', '#86cfb0'], dark: '#2f9e78', second: [264, 46], third: [206, 66], ground: [154, 34] },
  'flieder-vanille': { label: 'Flieder & Vanille', main: '#c9b8ee', pastel: ['#291b48', '#f0eafc', '#57398f', '#b8a3e6'], dark: '#7a55b8', second: [206, 64], third: [322, 52], ground: [48, 76] },
  'himmel-minze': { label: 'Himmel & Minze', main: '#a9d0f2', pastel: ['#0e2f4c', '#e5f1fc', '#1c5080', '#91c1eb'], dark: '#3b82c4', second: [160, 62], third: [266, 46], ground: [208, 40] },
  'rose-himmel': { label: 'Rosé & Himmel', main: '#f5bccd', pastel: ['#471427', '#fcebf1', '#8f2f56', '#efa5bb'], dark: '#c94f7c', second: [208, 66], third: [168, 60], ground: [342, 40] },
  'pfirsich-salbei': { label: 'Pfirsich & Salbei', main: '#fac5a5', pastel: ['#47210d', '#fdeee4', '#874019', '#f5b18a'], dark: '#d2703a', second: [142, 28], third: [222, 38], ground: [26, 60] },
  hafen: { label: 'Hafen', main: '#1d4e89', second: [184, 80], third: [322, 46], ground: [42, 42] },
  herbstlaub: { label: 'Herbstlaub', main: '#a5420f', second: [186, 74], third: [304, 38], ground: [38, 56] },
  lavendelfeld: { label: 'Lavendelfeld', main: '#6b3fa0', second: [158, 46], third: [208, 64], ground: [270, 36] },
  beerengarten: { label: 'Beerengarten', main: '#a02c63', second: [152, 50], third: [236, 44], ground: [334, 34] },
};
export const DEFAULT_THEME = 'gruen';

const HEX = /^#[0-9a-f]{6}$/;
export function validTheme(v: unknown): string | null {
  const t = String(v ?? '').trim().toLowerCase();
  if (!t) return DEFAULT_THEME;
  if (Object.hasOwn(SCHEMES, t)) return t;
  const own = t.split(',').map(x => x.trim());
  return (own.length === 1 || own.length === 3) && own.every(x => HEX.test(x)) ? own.join(',') : null;
}
export const themeOf = (v: unknown) => validTheme(v) || DEFAULT_THEME;

/* ---------- Farbrechnung ---------- */
type HSL = [number, number, number];
function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHsl([r, g, b]: [number, number, number]): HSL {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s * 100, l * 100];
}
function hslToHex([h, s, l]: HSL): string {
  s = Math.max(0, Math.min(100, s)) / 100; l = Math.max(0, Math.min(100, l)) / 100;
  const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return '#' + [f(0), f(8), f(4)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}
function lum(hex: string) {
  const c = hexToRgb(hex).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function contrast(a: string, b: string) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
/** Helligkeit in Schritten ändern, bis der Kontrast zu „against“ reicht. */
function tune([h, s, l]: HSL, against: string, min: number, step: number): string {
  for (let i = 0; i < 100; i++) {
    const hex = hslToHex([h, s, l]);
    if (contrast(hex, against) >= min || (step < 0 ? l <= 0 : l >= 100)) return hex; // Weiß darf dunkler werden, Schwarz heller
    l += step;
  }
  return hslToHex([h, s, l]);
}

/** Farbabstand im OKLab-Raum (× 100): ab etwa 9 sind zwei Schriftfarben auf einen Blick zu unterscheiden. */
function lab(hex: string): HSL {
  const [r, g, b] = hexToRgb(hex).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export function distance(a: string, b: string) { const x = lab(a), y = lab(b); return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); }

export interface Palette {
  light: Record<string, string>;
  dark: Record<string, string>;
  /** Farbe für theme-color. */
  base: string;
  /** Standard-Symbol: Grund, äußere Punkte, mittlerer Punkt. */
  icon: [string, string, string];
}
const LIGHT_SURFACE = '#fffdf9', DARK_SURFACE = '#181b1e';

/** Zweite oder dritte Farbe: Schrift und zarte Fläche für hell und dunkel. */
function tone([h, s]: Tone) {
  const soft = hslToHex([h, Math.min(78, s * 1.25), 90.5]), dSoft = hslToHex([h, Math.min(46, s * 0.62), 17.5]);
  return { light: [tune([h, s, 34], soft, 6, -1), soft], dark: [tune([h, Math.min(70, s), 74], dSoft, 6.8, 1), dSoft] };
}
/** Farbfeld für die Auswahl: Pastell zart, sonst kräftig (Grün- und Türkistöne dunkler, sonst wirken sie grell). */
const chip = ([h, s]: Tone, soft: boolean) => soft ? hslToHex([h, Math.min(66, s * 1.15), 78]) : hslToHex([h, Math.min(66, s), h > 140 && h < 196 ? 35 : 45]);
/** Hauptfarbe, zweite, dritte und Hintergrund eines Schemas als Farbfelder. */
export const chips = (key: string): string[] => { const c = SCHEMES[key], g = c.ground; return [c.main, chip(c.second, !!c.pastel), chip(c.third, !!c.pastel), hslToHex([g[0], g[1] * 0.85, 91])]; };

/** Nur eine eigene Farbe: Die beiden anderen sind die Töne, die sich am besten von ihr und voneinander abheben (nie im Bereich der Signalfarben). */
const PARTNERS: Tone[] = [[206, 66], [162, 62], [268, 48], [322, 50], [186, 76], [232, 46]];
function partners(ink: string): [Tone, Tone] {
  const far = (from: string[], skip?: Tone) => PARTNERS.filter(x => x !== skip).map(x => [x, Math.min(...from.map(f => distance(f, tone(x).light[0])))] as const).sort((a, b) => b[1] - a[1])[0][0];
  const a = far([ink]); return [a, far([ink, tone(a).light[0]], a)];
}
/** Helle eigene Hauptfarbe: wie bei den Pastell-Schemen dunkle Schrift auf der gewählten Farbe, statt sie bis zu weißer Schrift abzudunkeln. */
function pale(main: string): Pick<Scheme, 'main' | 'pastel'> {
  if (contrast(main, '#ffffff') >= 2.4) return { main };
  const [h, s, l] = rgbToHsl(hexToRgb(main)), base = hslToHex([h, s, Math.min(l, 82)]), ls = Math.min(l, 82), soft = hslToHex([h, Math.min(s, 70), 94]);
  return { main: base, pastel: [tune([h, Math.min(s, 60), 18], hslToHex([h, s, ls - 7]), 6.5, -1), soft, tune([h, Math.min(s, 60), 34], soft, 6.2, -1), hslToHex([h, s, ls - 7])] };
}
const toneOf = (hex: string): Tone => { const [h, s] = rgbToHsl(hexToRgb(hex)); return [h, s]; };
function schemeOf(t: string): Scheme {
  if (Object.hasOwn(SCHEMES, t)) return SCHEMES[t];
  const [main, b, c] = t.split(','), [h, s] = toneOf(main), [second, third] = b ? [toneOf(b), toneOf(c)] : partners(mainColors(main).light['--brand-ink']);
  return { label: '', ...pale(main), second, third, ground: [h, Math.min(30, s * 0.6)] };
}

const palettes = new Map<string, Palette>();
/** Farben eines Schemas. Das Ausrechnen dauert (viele Kontrastschritte), das Ergebnis hängt nur vom Schema ab: im Arbeitsspeicher merken, höchstens 50. */
export function palette(theme: string): Palette {
  const t = themeOf(theme), known = palettes.get(t);
  if (known) return known;
  const p = makePalette(t); Object.freeze(p.light); Object.freeze(p.dark); Object.freeze(p.icon);
  if (palettes.size >= 50) palettes.clear();
  palettes.set(t, Object.freeze(p));
  return p;
}
function makePalette(t: string): Palette {
  const c = schemeOf(t), own = mainColors(c.main), dark = mainColors(c.dark || c.main).dark, a = tone(c.second), b = tone(c.third), [h, s] = c.ground, [mh, ms] = toneOf(c.main), sat = Math.min(ms, 52);
  // Kästen heben sich vom Hintergrund ab: feste Mindestabstände statt fester Helligkeit, denn Gelb- und Grüntöne wirken bei gleicher Helligkeit viel heller als Blau
  const surface = hslToHex([h, s, 99.2]), bg = tune([h, Math.min(40, s * 0.85), 96], surface, 1.17, -0.25), field = tune([h, Math.min(34, s * 0.7), 98], surface, 1.06, -0.25), surface2 = tune([h, Math.min(32, s * 0.65), 94], surface, 1.27, -0.25), border = tune([h, Math.min(30, s * 0.55), 86], bg, 1.45, -0.25), strong = tune([h, s * 0.4, 62], surface, 3, -0.25);
  const dBg = hslToHex([h, Math.min(16, s * 0.35), 6.5]), dSurface = tune([h, Math.min(14, s * 0.3), 9], dBg, 1.16, 0.25), dBorder = tune([h, Math.min(13, s * 0.28), 18], dSurface, 1.65, 0.25);
  const grey = tune([mh, Math.min(ms, 9), 40], surface2, 4.8, -1);
  const dSurface2 = tune([h, Math.min(13, s * 0.28), 12], dSurface, 1.12, 0.25);
  const main: Record<string, string> = c.pastel
    ? { '--brand': c.main, '--brand-hover': c.pastel[3], '--on-brand': c.pastel[0], '--brand-soft': c.pastel[1], '--brand-ink': c.pastel[2],
      // Pastell trägt keine weiße Schrift und hebt sich als Punkt, Balken oder Rahmen kaum ab: dafür kräftigere Töne derselben Farbe
      '--mark': tune([mh, sat, 58], '#ffffff', 3.5, -1), '--print': tune([mh, sat, 50], '#ffffff', 5, -1) }
    : { ...own.light, '--mark': own.light['--brand'] };
  const light = { '--bg': bg, '--surface': surface, '--surface-2': surface2, '--field': field, '--border': border, '--border-strong': strong, '--seat-empty': hslToHex([h, s * 0.45, 83]),
    '--text': hslToHex([mh, Math.min(ms, 14), 11]), '--muted': grey, '--faint': grey, ...main, '--gold': a.light[0], '--gold-soft': a.light[1], '--third': b.light[0], '--third-soft': b.light[1] };
  return { light, base: main['--brand'], icon: [main['--brand'], main['--print'] || main['--brand'], t === DEFAULT_THEME ? main['--brand'] : a.light[0]],
    dark: { '--bg': dBg, '--surface': dSurface, '--surface-2': dSurface2, '--field': dBg, '--border': dBorder, '--border-strong': tune([h, Math.min(13, s * 0.28), 36], dSurface, 3, 0.25), '--seat-empty': hslToHex([h, Math.min(12, s * 0.25), 25]),
      '--text': '#ebedef', '--muted': '#a9b0b8', '--faint': '#9ca4ad', ...dark, '--mark': 'var(--brand)', '--gold': a.dark[0], '--gold-soft': a.dark[1], '--third': b.dark[0], '--third-soft': b.dark[1] } };
}

/** Knöpfe, Auswahl und Links aus der Hauptfarbe #rrggbb. */
function mainColors(base: string) {
  const [h, s] = rgbToHsl(hexToRgb(base));
  const brand = tune(rgbToHsl(hexToRgb(base)), LIGHT_SURFACE, 4.8, -2);
  const [, , lb] = rgbToHsl(hexToRgb(brand));
  const soft = hslToHex([h, Math.min(s, 45), 93]);
  const light: Record<string, string> = { '--brand': brand, '--brand-hover': hslToHex([h, s, lb - 6]), '--on-brand': '#ffffff', '--brand-soft': soft, '--brand-ink': tune([h, s, lb - 3], soft, 6.5, -2) };
  const dBrand = tune([h, Math.min(s, 70), 60], DARK_SURFACE, 6, 2);
  const [, , ld] = rgbToHsl(hexToRgb(dBrand));
  const dSoft = hslToHex([h, Math.min(s, 35), 17]);
  const dark: Record<string, string> = { '--brand': dBrand, '--brand-hover': hslToHex([h, Math.min(s, 70), ld + 7]), '--on-brand': hslToHex([h, Math.min(s, 60), 7]), '--brand-soft': dSoft, '--brand-ink': tune([h, Math.min(s, 70), 72], dSoft, 6.5, 2) };
  return { light, dark };
}

/** Farbe der Con in der dunklen Leiste oben (Admins): der Ton, der auf dunklem Grund gut zu sehen ist. */
export const barColor = (theme: unknown) => palette(themeOf(theme)).dark['--brand'];

/** CSS, das die Farben der Seite überschreibt. Gleiche Auswahl wie in con.html (hell, dunkel per System, dunkel erzwungen). */
export function themeCss(theme: string): string {
  const p = palette(theme);
  const decl = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => k + ':' + v).join(';');
  return ':root{' + decl(p.light) + '}'
    + '@media (prefers-color-scheme:dark){:root:not([data-theme=light]){' + decl(p.dark) + '}}'
    + ':root[data-theme=dark]{' + decl(p.dark) + '}';
}

/** Standard-Symbol der Pinnwand (Karte mit drei Punkten) in der Farbe der Con. */
export function iconSvg(theme: string): string {
  const [c, d, m] = palette(theme).icon;
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="' + c + '"/>'
    + '<g fill="#fffdf9"><rect x="104" y="150" width="304" height="212" rx="34"/></g><g fill="' + d + '"><circle cx="186" cy="226" r="26"/>'
    + '<circle cx="256" cy="256" r="26" fill="' + m + '"/><circle cx="326" cy="286" r="26"/></g></svg>';
}
