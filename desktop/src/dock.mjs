// 便签贴在离它最近的屏幕边上，藏起时只留一条边。
export const NOTE_WIDTH = 320;
export const NOTE_HEIGHT = 560;
export const PEEK = 8;
export const PEEK_CM = 0.1;
export const EDGE_THRESHOLD = 10;
export const DOCK_SNAP = 36;
export const SLIDE_MS = 380;
export const EDGES = ['left', 'right', 'top', 'bottom'];

export function easeOutCubic(t) {
  const x = Math.min(1, Math.max(0, t));
  return 1 - (1 - x) ** 3;
}

export function normalizeEdge(edge) {
  return EDGES.includes(edge) ? edge : 'right';
}

function clamp(number, min, max) {
  return Math.min(max, Math.max(min, number));
}

export function hitDockEdge(point, display, edge, threshold = EDGE_THRESHOLD) {
  if (!point || !display?.bounds) return false;
  const bounds = display.bounds;
  const area = display.workArea || bounds;
  const side = normalizeEdge(edge);
  if (side === 'left' || side === 'right') {
    if (point.y < bounds.y || point.y >= bounds.y + bounds.height) return false;
  } else if (point.x < bounds.x || point.x >= bounds.x + bounds.width) {
    return false;
  }
  if (side === 'left') return point.x <= Math.max(area.x, bounds.x) + threshold && point.x >= bounds.x - 12;
  if (side === 'right') {
    const edgeX = Math.min(area.x + area.width, bounds.x + bounds.width);
    return point.x >= edgeX - threshold && point.x <= bounds.x + bounds.width + 12;
  }
  if (side === 'top') return point.y <= Math.max(area.y, bounds.y) + threshold && point.y >= bounds.y - 12;
  const edgeY = Math.min(area.y + area.height, bounds.y + bounds.height);
  return point.y >= edgeY - threshold && point.y <= bounds.y + bounds.height + 12;
}

export function hitRightEdge(point, display, threshold = EDGE_THRESHOLD) {
  return hitDockEdge(point, display, 'right', threshold);
}

export function displayAtRightEdge(point, displays, threshold = EDGE_THRESHOLD) {
  return (displays || []).find((display) => hitRightEdge(point, display, threshold)) || null;
}

export function displayContaining(bounds, displays) {
  if (!bounds) return null;
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  return (displays || []).find((display) => {
    const box = display.bounds;
    return cx >= box.x && cx < box.x + box.width && cy >= box.y && cy < box.y + box.height;
  }) || null;
}

export function dockedEdge(bounds, display, snap = DOCK_SNAP) {
  const area = display?.workArea || display?.bounds;
  if (!bounds || !area) return null;
  const gaps = [
    ['left', bounds.x - area.x],
    ['right', area.x + area.width - (bounds.x + bounds.width)],
    ['top', bounds.y - area.y],
    ['bottom', area.y + area.height - (bounds.y + bounds.height)],
  ].filter(([, gap]) => gap <= snap);
  if (!gaps.length) return null;
  gaps.sort((a, b) => a[1] - b[1]);
  return gaps[0][0];
}

export function snapToEdge(workArea, bounds, edge) {
  const next = {
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
  };
  if (edge === 'left') next.x = workArea.x;
  if (edge === 'right') next.x = workArea.x + workArea.width - bounds.width;
  if (edge === 'top') next.y = workArea.y;
  if (edge === 'bottom') next.y = workArea.y + workArea.height - bounds.height;
  return next;
}

export function nearestEdge(bounds, display) {
  const area = display?.workArea || display?.bounds;
  if (!bounds || !area) return 'right';
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  const scores = [
    ['left', cx - area.x],
    ['right', area.x + area.width - cx],
    ['top', cy - area.y],
    ['bottom', area.y + area.height - cy],
  ];
  scores.sort((a, b) => a[1] - b[1]);
  return scores[0][0];
}

export function defaultResting(workArea, size, edge = 'right') {
  const side = normalizeEdge(edge);
  const width = Math.min(size.width, Math.max(220, workArea.width));
  const height = Math.min(size.height, Math.max(160, workArea.height - 16));
  let x = workArea.x + Math.round((workArea.width - width) / 2);
  let y = workArea.y + Math.max(8, Math.round((workArea.height - height) / 2));
  if (side === 'left') x = workArea.x;
  if (side === 'right') x = workArea.x + workArea.width - width;
  if (side === 'top') y = workArea.y + 8;
  if (side === 'bottom') y = workArea.y + workArea.height - height;
  return { x, y, width, height };
}

export function peekPixels(scaleFactor = 1) {
  const scale = Number.isFinite(scaleFactor) && scaleFactor > 0 ? scaleFactor : 1;
  const dpi = 96 * scale;
  const physical = (PEEK_CM / 2.54) * dpi;
  return Math.max(1, Math.round(physical / scale));
}

export function dockedFrames(workArea, bounds, edge, options = {}) {
  const side = normalizeEdge(edge);
  const peek = options.peek ?? peekPixels(options.scaleFactor);
  const width = Math.min(bounds.width, workArea.width);
  const height = Math.min(bounds.height, workArea.height);
  const shown = {
    x: clamp(bounds.x, workArea.x, workArea.x + workArea.width - width),
    y: clamp(bounds.y, workArea.y, workArea.y + workArea.height - height),
    width,
    height,
  };
  const hidden = { ...shown };
  if (side === 'left') hidden.x = workArea.x - width + peek;
  if (side === 'right') hidden.x = workArea.x + workArea.width - peek;
  if (side === 'top') hidden.y = workArea.y - height + peek;
  if (side === 'bottom') hidden.y = workArea.y + workArea.height - peek;
  return { shown, hidden };
}

export function noteFrame(workArea, size, options = {}) {
  const edge = normalizeEdge(options.edge);
  const resting = options.anchor || defaultResting(workArea, size, edge);
  const frames = dockedFrames(workArea, resting, edge, { peek: options.peek });
  return options.visible ? frames.shown : frames.hidden;
}

export function interpolateFrame(from, to, t) {
  const eased = easeOutCubic(t);
  return {
    x: Math.round(from.x + (to.x - from.x) * eased),
    y: Math.round(from.y + (to.y - from.y) * eased),
    width: to.width,
    height: to.height,
  };
}

export function resizeHandleAt(x, y, width, height, margin = 10) {
  if (x < 0 || y < 0 || x > width || y > height) return null;
  const left = x <= margin;
  const right = x >= width - margin;
  const top = y <= margin;
  const bottom = y >= height - margin;
  if (!left && !right && !top && !bottom) return null;
  return `${top ? 'n' : bottom ? 's' : ''}${left ? 'w' : right ? 'e' : ''}`;
}

export function resizeBounds(start, handle, dx, dy, limits) {
  const area = limits.workArea;
  const minWidth = limits.minWidth;
  const minHeight = limits.minHeight;
  const right = start.x + start.width;
  const bottom = start.y + start.height;
  let x = start.x;
  let y = start.y;
  let width = start.width;
  let height = start.height;
  if (handle.includes('e')) width += dx;
  if (handle.includes('s')) height += dy;
  if (handle.includes('w')) width -= dx;
  if (handle.includes('n')) height -= dy;
  width = Math.max(minWidth, width);
  height = Math.max(minHeight, height);
  if (handle.includes('w')) x = right - width;
  if (handle.includes('n')) y = bottom - height;
  if (handle.includes('e')) width = Math.min(width, area.x + area.width - x);
  if (handle.includes('s')) height = Math.min(height, area.y + area.height - y);
  if (handle.includes('w')) x = Math.max(area.x, x);
  if (handle.includes('n')) y = Math.max(area.y, y);
  width = Math.min(width, area.width);
  height = Math.min(height, area.height);
  if (handle.includes('w')) x = Math.max(area.x, right - width);
  if (handle.includes('n')) y = Math.max(area.y, bottom - height);
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
  };
}

export function pointInRect(point, rect, pad = 0) {
  if (!point || !rect) return false;
  return point.x >= rect.x - pad
    && point.x <= rect.x + rect.width + pad
    && point.y >= rect.y - pad
    && point.y <= rect.y + rect.height + pad;
}

// 只有光标落在这张便签自己的范围里才算碰到。藏起时，屏幕上的那一段就是露出的细边。
export function hitPeek(point, bounds) {
  return pointInRect(point, bounds, 0);
}
