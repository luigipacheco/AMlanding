// Themes: Paper (light, the default) and Ink (dark). The interface's colours are CSS tokens (core/tokens.css:
// `:root` is Paper, `:root[data-theme="dark"]` is Ink); the 3D world's colours are here, because WebGL does not read
// CSS. Ink is the Blender theme made for IML (black world, graphite panels, lime selection) and its cutting-mat
// floor (the "Prototype measurement grid" material). See DESIGN.md.

export const THEMES = {
  light: {
    label: 'Paper',
    // background of the 3D view; the mat: its base, the thin lines every 10 cm, the lines every 50 cm
    // depth: shadow (how dark things' shadows are on the mat), rim (a light edge on shapes), pool (how much the
    // mat darkens away from the middle); the mat's lines fade out with distance in both themes
    world: { background: '#ffffff', floor: '#ffffff', minor: '#f1f2f4', major: '#dee0e3', checker: 0, cross: 0, shadow: 0.2, rim: 0, pool: 0 },
    // what draws in 3D: robot shades (light, mid, dark) and ink (lines, arrows, edges, loose points)
    tones: { light: '#eeeeec', mid: '#b9b9b5', dark: '#1a1a1a', ink: '#111111' },
  },
  dark: {
    label: 'Ink',
    // Blender: world #000000; mat Background #29292C, Grid #403F41, Major Grid #AEB0AD, Checker Contrast 0.08, Crosshairs on
    world: { background: '#000000', floor: '#29292c', minor: '#403f41', major: '#aeb0ad', checker: 0.08, cross: 1, shadow: 0.6, rim: 0.1, pool: 0.45 },
    // Blender: Robot Light #EAEAEC, wire #8C8C94, text #E8E8E8
    tones: { light: '#eaeaec', mid: '#8c8c94', dark: '#3a3a40', ink: '#e8e8e8' },
  },
};

/** Where the one light of the 3D view is, from what is looked at (metres, Z up): above, to the upper left of the usual view. */
export const SUN = [0.6, 1.8, 4.0];

const KEY = 'animaquina.theme';
const valid = name => (Object.hasOwn(THEMES, name) ? name : 'light');

/** The theme chosen before in this browser (Paper when none was, or storage is closed). */
export function storedTheme() {
  try { return valid(globalThis.localStorage?.getItem(KEY)); } catch { return 'light'; }
}

/** Put a theme on the page (the CSS tokens follow) and remember it. Returns its 3D colours: { world, tones }. */
export function setTheme(name, { remember = true } = {}) {
  const theme = valid(name), root = globalThis.document?.documentElement;
  if (root) { if (theme === 'dark') root.dataset.theme = 'dark'; else delete root.dataset.theme; }
  if (remember) { try { globalThis.localStorage?.setItem(KEY, theme); } catch { /* private window: this visit only */ } }
  return { name: theme, ...THEMES[theme] };
}
