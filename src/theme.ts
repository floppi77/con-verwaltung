/**
 * Farbschema je Con: Vorlage („gruen“, „blau“ …) oder eigene Farbe („#rrggbb“).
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

export function validTheme(v: unknown): string | null {
  const t = String(v ?? '').trim().toLowerCase();
  if (!t) return DEFAULT_THEME;
  if (THEMES[t]) return t;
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
    if (contrast(hex, against) >= min || l <= 0 || l >= 100) return hex;
    l += step;
  }
  return hslToHex([h, s, l]);
}

export interface Palette {
  light: Record<string, string>;
  dark: Record<string, string>;
  /** Farbe für das Standard-Symbol und theme-color. */
  base: string;
}
const LIGHT_SURFACE = '#fffdf9', DARK_SURFACE = '#181b1e';

export function palette(theme: string): Palette {
  const t = themeOf(theme), base = THEMES[t]?.base || t;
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
  return { light, dark, base: brand };
}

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
  const c = themeOf(theme) === DEFAULT_THEME ? '#1e6b3c' : palette(theme).base;
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="' + c + '"/>'
    + '<g fill="#fffdf9"><rect x="104" y="150" width="304" height="212" rx="34"/></g><g fill="' + c + '"><circle cx="186" cy="226" r="26"/>'
    + '<circle cx="256" cy="256" r="26"/><circle cx="326" cy="286" r="26"/></g></svg>';
}
