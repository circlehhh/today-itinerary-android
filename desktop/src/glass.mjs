// 透明度 0 接近实心磨砂，100 非常透。文字不跟这块玻璃一起变淡。
export const DEFAULT_TRANSPARENCY = 72;

export function clampTransparency(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return DEFAULT_TRANSPARENCY;
  return Math.min(100, Math.max(0, Math.round(number)));
}

export function panelAlpha(transparency) {
  const amount = clampTransparency(transparency);
  return Math.round((0.88 - amount * 0.0076) * 1000) / 1000;
}
