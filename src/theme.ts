/**
 * Farbschema je Con: Vorlage („gruen“, „blau“ …), Kombination aus zwei Farben („himmel-minze“ …) oder eigene Farbe („#rrggbb“).
 * Grün ist das eingebaute Schema der Pinnwand – dafür gibt es keine Überschreibung.
 * Aus einer Grundfarbe entstehen alle Markenfarben für hell und dunkel; Kontraste werden nachgeregelt.
 */
export const THEMES: Record<string, { label: string; base: string }> = {
  gruen: { label: 'Grün', base: '#1e6b3c' },
  petrol: { label: 'Petrol', base: '#0f766e' },
  blau: { label: 'Blau', base: '#1f5fa8' },
  lila: { label: 'Lila', base: '#6b3fa0' },
  pink: { label: 'Beere', base: '#a8306b' },
  rot: { label: 'Rot', base: '#b3261e' },
  orange: { label: 'Orange', base: '#b45309' },
  grau: { label: 'Anthrazit', base: '#44505c' },
};
export const DEFAULT_THEME = 'gruen';

/**
 * Kombinationen: Hauptfarbe, zweite Farbe für Hinweise (sonst Gold) und ein leicht getönter Hintergrund.
 * Auswahl mit Farbfeldern: public/farben.js (gleiche Schlüssel und Farben).
 */
interface Combo {
  label: string; main: string;
  /** Nur Pastell: Schrift auf der Hauptfarbe, zarte Fläche, Textfarbe, Hauptfarbe beim Überfahren. */
  pastel?: [on: string, soft: string, ink: string, hover: string];
  /** Zweite Farbe: Text/Symbol und Fläche. */
  accent: [text: string, soft: string];
  /** Hintergrund: Farbton und Sättigung. */
  ground: [hue: number, sat: number];
  /** Ausgangsfarben für die dunkle Ansicht: Hauptfarbe, zweite Farbe. */
  dark: [main: string, accent: string];
}
export const COMBOS: Record<string, Combo> = {
  'minze-flieder': { label: 'Minze & Flieder', main: '#9fdcc2', pastel: ['#0f3327', '#e2f6ec', '#1c5f48', '#86cfb0'], accent: ['#65469a', '#eee7fb'], ground: [155, 32], dark: ['#2f9e78', '#7a55b8'] },
  'flieder-vanille': { label: 'Flieder & Vanille', main: '#c9b8ee', pastel: ['#291b48', '#f0eafc', '#57398f', '#b8a3e6'], accent: ['#6f5200', '#fbf1c9'], ground: [262, 34], dark: ['#7a55b8', '#b08900'] },
  'himmel-minze': { label: 'Himmel & Minze', main: '#a9d0f2', pastel: ['#0e2f4c', '#e5f1fc', '#1c5080', '#91c1eb'], accent: ['#1b6349', '#dcf4e8'], ground: [208, 38], dark: ['#3b82c4', '#2f9e78'] },
  'rose-himmel': { label: 'Rosé & Himmel', main: '#f5bccd', pastel: ['#471427', '#fcebf1', '#8f2f56', '#efa5bb'], accent: ['#1c5080', '#e2effb'], ground: [340, 34], dark: ['#c94f7c', '#3b82c4'] },
  'pfirsich-salbei': { label: 'Pfirsich & Salbei', main: '#fac5a5', pastel: ['#47210d', '#fdeee4', '#874019', '#f5b18a'], accent: ['#3f6238', '#e4f1de'], ground: [24, 48], dark: ['#d2703a', '#6d9a5f'] },
  hafen: { label: 'Hafen', main: '#1d4e89', accent: ['#865500', '#fdebc4'], ground: [212, 26], dark: ['#1d4e89', '#c98500'] },
  herbstlaub: { label: 'Herbstlaub', main: '#a5420f', accent: ['#0d5f63', '#dcf1f1'], ground: [30, 36], dark: ['#a5420f', '#0f6a6e'] },
  lavendelfeld: { label: 'Lavendelfeld', main: '#6b3fa0', accent: ['#3f6628', '#e6f2db'], ground: [268, 24], dark: ['#6b3fa0', '#4f7a34'] },
  beerengarten: { label: 'Beerengarten', main: '#a02c63', accent: ['#55671a', '#eff3d6'], ground: [335, 24], dark: ['#a02c63', '#5f7320'] },
};

export function validTheme(v: unknown): string | null {
  const t = String(v ?? '').trim().toLowerCase();
  if (!t) return DEFAULT_THEME;
  if (Object.hasOwn(THEMES, t) || Object.hasOwn(COMBOS, t)) return t;
  if (/^#[0-9a-f]{6}$/.test(t)) return t;
  return null;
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

export interface Palette {
  light: Record<string, string>;
  dark: Record<string, string>;
  /** Farbe für theme-color. */
  base: string;
  /** Standard-Symbol: Grund, äußere Punkte, mittlerer Punkt. */
  icon: [string, string, string];
}
const LIGHT_SURFACE = '#fffdf9', DARK_SURFACE = '#181b1e';

function comboPalette(c: Combo): Palette {
  const main = singlePalette(c.pastel ? c.dark[0] : c.main), [h, s] = c.ground, grey = hslToHex([h, 9, 37]);
  const [mh, ms] = rgbToHsl(hexToRgb(c.main)), sat = Math.min(ms, 52);
  const ground = { '--bg': hslToHex([h, s, 96]), '--surface': hslToHex([h, s, 99.3]), '--surface-2': hslToHex([h, s * 0.75, 92.5]), '--border': hslToHex([h, s * 0.7, 85.5]),
    '--border-strong': hslToHex([h, s * 0.45, 63]), '--seat-empty': hslToHex([h, s * 0.5, 84]), '--text': hslToHex([h, 16, 12]), '--muted': grey, '--faint': grey };
  const own: Record<string, string> = c.pastel
    ? { '--brand': c.main, '--brand-hover': c.pastel[3], '--on-brand': c.pastel[0], '--brand-soft': c.pastel[1], '--brand-ink': c.pastel[2],
      // Pastell trägt keine weiße Schrift und hebt sich als Punkt, Balken oder Rahmen kaum ab: dafür kräftigere Töne derselben Farbe
      '--mark': tune([mh, sat, 58], '#ffffff', 3.5, -1), '--print': tune([mh, sat, 50], '#ffffff', 5, -1) }
    : main.light;
  const second = singlePalette(c.dark[1]).dark;
  return { light: { ...ground, ...own, '--gold': c.accent[0], '--gold-soft': c.accent[1] },
    dark: { ...singlePalette(c.dark[0]).dark, '--mark': 'var(--brand)', '--gold': second['--brand-ink'], '--gold-soft': second['--brand-soft'] },
    base: own['--brand'], icon: [own['--brand'], own['--print'] || own['--brand'], c.accent[0]] };
}

export function palette(theme: string): Palette {
  const t = themeOf(theme);
  return Object.hasOwn(COMBOS, t) ? comboPalette(COMBOS[t]) : singlePalette(t);
}

/** Einzelfarbe: Vorlage oder #rrggbb. */
function singlePalette(t: string): Palette {
  const base = THEMES[t]?.base || t;
  const [h, s] = rgbToHsl(hexToRgb(base));
  const brand = tune(rgbToHsl(hexToRgb(base)), LIGHT_SURFACE, 4.8, -2);
  const [, , lb] = rgbToHsl(hexToRgb(brand));
  const soft = hslToHex([h, Math.min(s, 45), 93]);
  const grey = tune([h, Math.min(s, 8), 40], '#efeadf', 4.8, -1);
  const light = {
    '--brand': brand,
    '--brand-hover': hslToHex([h, s, lb - 6]),
    '--on-brand': '#fff',
    '--brand-soft': soft,
    '--brand-ink': tune([h, s, lb - 3], soft, 6.5, -2),
    // Text- und Grautöne sind im eingebauten Schema leicht grünlich – hier im Ton der gewählten Farbe
    '--text': hslToHex([h, Math.min(s, 14), 11]), '--muted': grey, '--faint': grey,
  };
  const dBrand = tune([h, Math.min(s, 70), 60], DARK_SURFACE, 6, 2);
  const [, , ld] = rgbToHsl(hexToRgb(dBrand));
  const dSoft = hslToHex([h, Math.min(s, 35), 17]);
  const dark = {
    '--brand': dBrand,
    '--brand-hover': hslToHex([h, Math.min(s, 70), ld + 7]),
    '--on-brand': hslToHex([h, 60, 7]),
    '--brand-soft': dSoft,
    '--brand-ink': tune([h, Math.min(s, 70), 72], dSoft, 6.5, 2),
    // Grün getönte Flächen der Pinnwand gegen neutrale tauschen
    '--bg': '#111315', '--surface': DARK_SURFACE, '--surface-2': '#1f2327', '--border': '#2b3036', '--border-strong': '#4c5560', '--seat-empty': '#353b42',
    '--text': '#ebedef', '--muted': '#a9b0b8', '--faint': '#9ca4ad',
  };
  return { light, dark, base: brand, icon: [brand, brand, brand] };
}

/** Farbe der Con in der dunklen Leiste oben (Admins): der Ton, der auf dunklem Grund gut zu sehen ist. */
export const barColor = (theme: unknown) => palette(themeOf(theme)).dark['--brand'];

/** CSS, das die Pinnwand-Farben überschreibt (leer für Grün). Gleiche Auswahl wie in con.html (hell, dunkel per System, dunkel erzwungen). */
export function themeCss(theme: string): string {
  if (themeOf(theme) === DEFAULT_THEME) return '';
  const p = palette(theme);
  const decl = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => k + ':' + v).join(';');
  return ':root{' + decl(p.light) + '}'
    + '@media (prefers-color-scheme:dark){:root:not([data-theme=light]){' + decl(p.dark) + '}}'
    + ':root[data-theme=dark]{' + decl(p.dark) + '}';
}

/** Standard-Symbol der Pinnwand (Karte mit drei Punkten) in der Farbe der Con. */
export function iconSvg(theme: string): string {
  const [c, d, m] = themeOf(theme) === DEFAULT_THEME ? ['#1e6b3c', '#1e6b3c', '#1e6b3c'] : palette(theme).icon;
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="' + c + '"/>'
    + '<g fill="#fffdf9"><rect x="104" y="150" width="304" height="212" rx="34"/></g><g fill="' + d + '"><circle cx="186" cy="226" r="26"/>'
    + '<circle cx="256" cy="256" r="26" fill="' + m + '"/><circle cx="326" cy="286" r="26"/></g></svg>';
}
