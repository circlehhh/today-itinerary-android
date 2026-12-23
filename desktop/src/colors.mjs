
// 颜色工具：主题色、文字色，以及浅色主题随透明度变白。

export const DEFAULT_THEME_LIGHT = '#ffffff';
export const DEFAULT_THEME_DARK = '#161618';
export const DEFAULT_TEXT_LIGHT = '#161618';
export const DEFAULT_TEXT_DARK = '#ffffff';

// 透明度到达 60% 之前文字保持所选文字色；60% 到 100% 之间线性过渡到纯白。
export const WHITEN_START = 60;

export function normalizeHex(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim().toLowerCase();
  const short = /^#([0-9a-f]{3})$/.exec(text);
  if (short) return '#' + [...short[1]].map((c) => c + c).join('');
  return /^#[0-9a-f]{6}$/.test(text) ? text : null;
}

export function hexToRgb(hex) {
  const value = normalizeHex(hex) || '#000000';
  return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16));
}

const toHex = (n) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0');
export const rgbToHex = (rgb) => '#' + rgb.map(toHex).join('');

export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// 主题色偏浅还是偏深，决定用浅色还是深色那套底色、描边和填充。
export const isLightColor = (hex) => luminance(hex) >= 0.4;

export function mixHex(from, to, t) {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  const k = Math.min(1, Math.max(0, t));
  return rgbToHex(a.map((v, i) => v + (b[i] - v) * k));
}

export const rgbaOf = (hex, alpha) => {
  const [r, g, b] = hexToRgb(hex);
  return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + (Math.round(alpha * 1000) / 1000) + ')';
};

// 变白进度：仅当主题色偏浅时生效；深色主题上白字本来就清楚，不变。
export function whitenProgress(transparency, themeHex) {
  if (!isLightColor(themeHex)) return 0;
  const t = Math.min(100, Math.max(0, Number(transparency) || 0));
  if (t <= WHITEN_START) return 0;
  return (t - WHITEN_START) / (100 - WHITEN_START);
}

// 返回当前应使用的文字颜色（含次级、弱级透明度）。
export function textColors(textHex, transparency, themeHex) {
  const p = whitenProgress(transparency, themeHex);
  const base = normalizeHex(textHex) || DEFAULT_TEXT_LIGHT;
  const color = mixHex(base, '#ffffff', p);
  const fade = (from) => from + (1 - from) * p;
  return {
    progress: p,
    color,
    text: rgbaOf(color, fade(0.92)),
    secondary: rgbaOf(color, fade(0.64)),
    tertiary: rgbaOf(color, fade(0.42)),
  };
}
