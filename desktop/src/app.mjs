import {
  addDays,
  arrangeDay,
  dateParts,
  normalizeItem,
  progressOf,
  monthGrid,
  relativeLabel,
  shanghaiToday,
} from './logic.mjs';
import { clampTransparency, panelAlpha } from './glass.mjs';
import {
  DEFAULT_TEXT_DARK,
  DEFAULT_TEXT_LIGHT,
  DEFAULT_THEME_DARK,
  DEFAULT_THEME_LIGHT,
  isLightColor,
  normalizeHex,
  textColors,
} from './colors.mjs';

const $ = (id) => document.getElementById(id);
const RING_C = 2 * Math.PI * 16;
const STORAGE_KEY = 'today-itinerary';

function browserApi() {
  const listeners = new Set();
  let pinned = false;
  let transparency = 72;
  const snapshot = () => ({ pinned, visible: true, edge: 'right', transparency });
  return {
    async load() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : { version: 1, theme: 'light', days: {} };
      } catch {
        return { version: 1, theme: 'light', days: {} };
      }
    },
    async save(data) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return true;
    },
    async minimize() {},
    async toggleMaximize() {
      return false;
    },
    async close() {},
    async isMaximized() {
      return false;
    },
    onWindowState() {},
    async getDock() {
      return snapshot();
    },
    async setPinned(value) {
      pinned = Boolean(value);
      for (const listener of listeners) listener(snapshot());
      return snapshot();
    },
    async setTransparency(value) {
      transparency = clampTransparency(value);
      for (const listener of listeners) listener(snapshot());
      return snapshot();
    },
    beginDrag() {},
    endDrag() {},
    beginResize() {},
    endResize() {},
    setInteracting() {},
    onDock(callback) {
      listeners.add(callback);
    },
  };
}

const desktop = window.todayApp || browserApi();

const state = {
  data: { version: 1, theme: 'light', days: {} },
  today: '',
  selected: '',
  editingId: null,
  undo: null,
  toastTimer: 0,
  hideTimer: 0,
  glassTimer: 0,
  composing: false,
};

function clip(text, max) {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  return `${chars.slice(0, max).join('')}…`;
}

function currentItems() {
  const list = state.data.days[state.selected];
  return Array.isArray(list) ? list : [];
}

function writeDay(iso, items) {
  if (!items.length) delete state.data.days[iso];
  else state.data.days[iso] = items;
}

// 主题色决定玻璃底色；偏浅的主题色用浅色那套描边和填充，偏深的用深色那套。
// 文字色是透明度低于 60% 时的文字颜色；浅色主题透明度升高时，文字从 60% 起逐渐变白。
const THEME_SWATCHES = ['#ffffff', '#f3efe6', '#fbe4ea', '#fde8d0', '#fff6c9', '#e1f2df', '#dcecfb', '#e7e1f7', '#d5d7dc', '#8e8e93', '#3a3a3c', '#161618'];
const TEXT_SWATCHES = ['#161618', '#ffffff', '#4a4a4f', '#8a5a2b', '#b3261e', '#c2410c', '#1f7a3a', '#0b6bcb', '#5b3fb5', '#b5179e', '#0f766e', '#7a4b1d'];

function themeColor() {
  return normalizeHex(state.data.themeColor) || (state.data.theme === 'dark' ? DEFAULT_THEME_DARK : DEFAULT_THEME_LIGHT);
}

function textColor() {
  return normalizeHex(state.data.textColor) || (isLightColor(themeColor()) ? DEFAULT_TEXT_LIGHT : DEFAULT_TEXT_DARK);
}

function applyColors() {
  const root = document.documentElement;
  const theme = themeColor();
  const light = isLightColor(theme);
  state.data.theme = light ? 'light' : 'dark';
  root.dataset.theme = state.data.theme;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(theme.slice(i, i + 2), 16));
  root.style.setProperty('--glass', 'rgba(' + r + ', ' + g + ', ' + b + ', var(--panel))');
  if (light) {
    root.style.setProperty('--glass-strong', 'rgba(' + r + ', ' + g + ', ' + b + ', min(0.9, calc(var(--panel) + 0.08)))');
  } else {
    const lift = (v) => Math.round(v + (255 - v) * 0.08);
    root.style.setProperty('--glass-strong', 'rgba(' + lift(r) + ', ' + lift(g) + ', ' + lift(b) + ', min(0.92, calc(var(--panel) + 0.06)))');
  }
  const colors = textColors(textColor(), state.transparency ?? 72, theme);
  root.style.setProperty('--text', colors.text);
  root.style.setProperty('--text-secondary', colors.secondary);
  root.style.setProperty('--text-tertiary', colors.tertiary);
  const themeSwatch = document.getElementById('theme-swatch');
  const textSwatch = document.getElementById('text-swatch');
  if (themeSwatch) themeSwatch.style.setProperty('--swatch', theme);
  if (textSwatch) textSwatch.style.setProperty('--swatch', textColor());
  if (state.paletteKind) renderPalette();
}

function applyTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light';
  state.data.theme = next;
  document.documentElement.dataset.theme = next;
}

function normalizeData(raw) {
  const theme = raw && raw.theme === 'dark' ? 'dark' : 'light';
  const days = {};
  const source = raw && raw.days && typeof raw.days === 'object' ? raw.days : {};
  for (const [iso, list] of Object.entries(source)) {
    if (!dateParts(iso) || !Array.isArray(list)) continue;
    const items = [];
    for (const rawItem of list) {
      const item = normalizeItem(rawItem);
      if (!item) continue;
      if (!item.id) item.id = crypto.randomUUID();
      if (!item.createdAt) item.createdAt = new Date().toISOString();
      items.push(item);
    }
    if (items.length) days[iso] = items;
  }
  const result = { version: 1, theme, days };
  // 主题色、文字色：旧数据没有这两个字段时按原来的浅色/深色外观。
  const themeColorValue = normalizeHex(raw && raw.themeColor);
  const textColorValue = normalizeHex(raw && raw.textColor);
  if (themeColorValue) result.themeColor = themeColorValue;
  if (textColorValue) result.textColor = textColorValue;
  return result;
}

async function commit() {
  render();
  try {
    await desktop.save(JSON.parse(JSON.stringify(state.data)));
  } catch {
    showToast('没能保存到本机，请再试一次', false);
  }
}

function render() {
  const parts = dateParts(state.selected);
  if (!parts) return;
  const items = currentItems();
  const progress = progressOf(items);
  const isToday = state.selected === state.today;
  const label = relativeLabel(state.selected, state.today);

  $('rail-year').textContent = parts.year;
  $('rail-day').textContent = parts.day;
  $('rail-month').textContent = parts.month;
  $('rail-weekday').textContent = parts.weekday;

  const pill = $('rail-pill');
  pill.textContent = label;
  pill.classList.toggle('is-today', isToday);
  $('back-today').hidden = isToday;
  renderMonth(state.selected, state.today);

  const summary = `已完成 ${progress.done} / ${progress.total}`;
  $('progress-card').hidden = progress.total === 0;
  $('progress-count').textContent = summary;
  $('progress-caption').textContent = progress.remaining === 0 ? '都做完了' : `还剩 ${progress.remaining} 件`;
  $('progress-card').setAttribute('aria-label', summary);

  const ratio = progress.total === 0 ? 0 : progress.done / progress.total;
  const ring = $('ring-value');
  ring.setAttribute('stroke-dasharray', RING_C.toFixed(3));
  ring.setAttribute('stroke-dashoffset', (RING_C * (1 - ratio)).toFixed(3));
  ring.classList.toggle('is-empty', ratio === 0);


  const isEmpty = items.length === 0;
  const addButton = $('add-button');
  $('add-slot-empty').hidden = !isEmpty;
  $('add-slot-dock').hidden = isEmpty;
  (isEmpty ? $('add-slot-empty') : $('add-slot-dock')).append(addButton);
  $('list').hidden = isEmpty;

  renderList(items);
}

function renderMonth(iso, today) {
  const grid = monthGrid(iso);
  const root = $('month-grid');
  if (!grid || !root) return;
  root.replaceChildren();
  const title = document.createElement('p');
  title.className = 'mini-cal-title';
  title.textContent = grid.label;
  const table = document.createElement('div');
  table.className = 'mini-cal-grid';
  for (const head of grid.heads) {
    const cell = document.createElement('span');
    cell.className = 'mini-cal-head';
    cell.textContent = head;
    table.append(cell);
  }
  for (const week of grid.weeks) {
    for (const day of week) {
      if (!day) {
        table.append(document.createElement('span'));
        continue;
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'cal-day';
      button.dataset.date = day;
      button.textContent = String(Number(day.slice(-2)));
      if (day === today) button.classList.add('is-today');
      if (day === iso) button.classList.add('is-selected');
      const parts = dateParts(day);
      button.setAttribute('aria-label', parts ? parts.long : day);
      if (day === iso) button.setAttribute('aria-current', 'date');
      table.append(button);
    }
  }
  root.append(title, table);
}

function renderList(items) {
  const list = $('list');
  const active = document.activeElement;
  const activeId = active?.closest?.('.item')?.dataset.id;
  const action = active?.dataset?.action;
  list.replaceChildren();
  for (const group of arrangeDay(items)) {
    const section = document.createElement('section');
    section.className = 'group group-' + group.key;
    // 「随时」「已完成」两个分组不显示标题文字，只保留分组本身和间距。
    if (group.key !== 'anytime' && group.key !== 'done') {
      const heading = document.createElement('h2');
      heading.className = 'group-label';
      heading.textContent = group.label;
      section.append(heading);
    }
    for (const item of group.items) section.append(renderItem(item));
    list.append(section);
  }
  if (activeId && action) {
    const next = list.querySelector(
      `.item[data-id="${CSS.escape(activeId)}"] [data-action="${CSS.escape(action)}"]`,
    );
    next?.focus();
  }
}

function renderItem(item) {
  const row = document.createElement('article');
  row.className = 'item' + (item.done ? ' is-done' : '') + (item.pinned === true ? ' is-top' : '');
  row.dataset.id = item.id;

  const check = document.createElement('button');
  check.type = 'button';
  check.className = 'check';
  check.dataset.action = 'toggle';
  check.setAttribute('aria-pressed', item.done ? 'true' : 'false');
  check.setAttribute('aria-label', item.done ? `将「${item.title}」标为未完成` : `将「${item.title}」标为完成`);
  check.append(cloneIcon('tpl-check'));

  const when = document.createElement('div');
  when.className = item.time ? 'when' : 'when is-open';
  when.textContent = item.time || '—';

  const main = document.createElement('button');
  main.type = 'button';
  main.className = 'item-main';
  main.dataset.action = 'edit';
  main.setAttribute('aria-label', `编辑「${item.title}」`);
  const title = document.createElement('span');
  title.className = 'item-title';
  title.textContent = item.title;
  main.append(title);
  if (item.note) {
    const note = document.createElement('span');
    note.className = 'item-note';
    note.textContent = item.note;
    main.append(note);
  }

  const top = document.createElement('button');
  top.type = 'button';
  top.className = 'top-toggle';
  top.dataset.action = 'top';
  const isTop = item.pinned === true;
  top.setAttribute('aria-pressed', isTop ? 'true' : 'false');
  top.setAttribute('aria-label', isTop ? '取消置顶「' + item.title + '」' : '置顶「' + item.title + '」');
  top.title = isTop ? '取消置顶' : '置顶';
  top.append(cloneIcon('tpl-top'));

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'delete';
  del.dataset.action = 'delete';
  del.setAttribute('aria-label', `删除「${item.title}」`);
  del.append(cloneIcon('tpl-delete'));

  row.append(check, when, main, top, del);
  return row;
}

function cloneIcon(id) {
  return $(id).content.firstElementChild.cloneNode(true);
}

function reveal(id) {
  const row = document.querySelector(`.item[data-id="${CSS.escape(id)}"]`);
  if (!row) return;
  row.classList.add('is-fresh');
  row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function shiftDay(delta) {
  const next = addDays(state.selected, delta);
  if (!next) return;
  state.selected = next;
  render();
}

function goToday() {
  state.selected = state.today;
  render();
}

function openPalette(kind) {
  if (state.paletteKind === kind) {
    closePalette();
    return;
  }
  state.paletteKind = kind;
  $('palette').hidden = false;
  $('theme-color-btn').setAttribute('aria-expanded', String(kind === 'theme'));
  $('text-color-btn').setAttribute('aria-expanded', String(kind === 'text'));
  renderPalette();
  markInteracting(true);
}

function closePalette() {
  if (!state.paletteKind) return;
  state.paletteKind = null;
  $('palette').hidden = true;
  $('theme-color-btn').setAttribute('aria-expanded', 'false');
  $('text-color-btn').setAttribute('aria-expanded', 'false');
  markInteracting(false);
}

function renderPalette() {
  const kind = state.paletteKind;
  if (!kind) return;
  const isTheme = kind === 'theme';
  $('palette-title').textContent = isTheme ? '主题色' : '文字色';
  const current = isTheme ? themeColor() : textColor();
  const grid = $('palette-grid');
  grid.replaceChildren();
  for (const color of isTheme ? THEME_SWATCHES : TEXT_SWATCHES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.style.setProperty('--c', color);
    button.dataset.color = color;
    button.setAttribute('aria-label', (isTheme ? '主题色 ' : '文字色 ') + color);
    button.setAttribute('aria-pressed', String(color === current));
    grid.append(button);
  }
  const custom = $('palette-custom');
  if (document.activeElement !== custom) custom.value = current;
}

function chooseColor(kind, value) {
  const color = normalizeHex(value);
  if (!color) return;
  if (kind === 'theme') {
    const wasLight = isLightColor(themeColor());
    state.data.themeColor = color;
    // 换到深浅不同的主题、且文字色还是原来主题的默认色时，文字色跟着换成适合的默认色。
    const nowLight = isLightColor(color);
    if (wasLight !== nowLight) {
      const text = normalizeHex(state.data.textColor);
      if (!text || text === DEFAULT_TEXT_LIGHT || text === DEFAULT_TEXT_DARK) {
        state.data.textColor = nowLight ? DEFAULT_TEXT_LIGHT : DEFAULT_TEXT_DARK;
      }
    }
  } else {
    state.data.textColor = color;
  }
  applyColors();
  commit();
}

function resetColor(kind) {
  if (kind === 'theme') {
    // 恢复默认：浅色主题。文字色若还是深色主题的默认白字，也一起恢复成深色字。
    delete state.data.themeColor;
    state.data.theme = 'light';
    if (normalizeHex(state.data.textColor) === DEFAULT_TEXT_DARK) delete state.data.textColor;
  } else {
    delete state.data.textColor;
  }
  applyColors();
  commit();
}

function chooseTheme(theme) {
  if ((theme === 'dark' ? 'dark' : 'light') === state.data.theme) return;
  applyTheme(theme);
  commit();
}

function toggleDone(id) {
  const items = currentItems().map((item) => (
    item.id === id ? { ...item, done: !item.done } : item
  ));
  writeDay(state.selected, items);
  commit();
}

function toggleTop(id) {
  const items = currentItems().map((item) => (
    item.id === id ? { ...item, pinned: item.pinned !== true } : item
  ));
  writeDay(state.selected, items);
  commit();
}

function deleteItem(id) {
  const items = currentItems();
  const index = items.findIndex((item) => item.id === id);
  if (index < 0) return;
  const item = items[index];
  writeDay(state.selected, items.slice(0, index).concat(items.slice(index + 1)));
  state.undo = { iso: state.selected, item, index };
  if (state.editingId === id) closeEditor();
  showToast(`已删除「${clip(item.title, 18)}」`, true);
  commit();
}

function undoDelete() {
  const entry = state.undo;
  if (!entry) return;
  state.undo = null;
  hideToast();
  state.selected = entry.iso;
  const items = (state.data.days[entry.iso] || []).slice();
  if (!items.some((item) => item.id === entry.item.id)) {
    items.splice(Math.min(entry.index, items.length), 0, entry.item);
  }
  writeDay(entry.iso, items);
  commit();
  reveal(entry.item.id);
}

function dialogOpen() {
  return !$('overlay').hidden;
}

function markInteracting(active) {
  desktop.setInteracting?.(active);
}

function applyGlass(value) {
  const amount = clampTransparency(value);
  state.transparency = amount;
  document.documentElement.style.setProperty('--panel', panelAlpha(amount).toFixed(3));
  const slider = $('opacity-slider');
  const readout = $('opacity-readout');
  if (slider && document.activeElement !== slider) slider.value = String(amount);
  if (readout && document.activeElement !== slider) readout.textContent = `${amount}%`;
}

function applyDock(next) {
  const button = $('pin-toggle');
  if (!button || !next) return;
  button.setAttribute('aria-pressed', next.pinned ? 'true' : 'false');
  button.textContent = next.pinned ? '取消固定' : '固定';
  button.title = next.pinned ? '取消固定，鼠标离开后滑回' : '点击后停留在屏幕上';
  button.hidden = Boolean(next.floating);
  document.body.classList.toggle('is-floating', Boolean(next.floating));
  document.body.classList.toggle('is-peeking', Boolean(next.peeking));
  const edge = ['left', 'right', 'top', 'bottom'].includes(next.edge) ? next.edge : 'right';
  document.body.dataset.dockEdge = edge;
  const peek = Math.max(1, Math.round(Number(next.peek) || 0));
  if (peek) document.documentElement.style.setProperty('--peek', `${peek}px`);
  if (Number.isFinite(Number(next.transparency))) {
    applyGlass(next.transparency);
    applyColors();
  }
}

function openEditor(id) {
  const item = id ? currentItems().find((entry) => entry.id === id) || null : null;
  state.editingId = item ? item.id : null;
  $('editor-title').textContent = item ? '编辑事项' : '新事项';
  $('editor-save').textContent = item ? '保存' : '添加';
  $('editor-delete').hidden = !item;
  $('field-time').value = item?.time || '';
  $('field-title').value = item?.title || '';
  $('field-note').value = item?.note || '';
  $('form-error').textContent = '';
  const overlay = $('overlay');
  overlay.hidden = false;
  markInteracting(true);
  requestAnimationFrame(() => overlay.classList.add('is-open'));
  const title = $('field-title');
  title.focus();
  const length = title.value.length;
  title.setSelectionRange(length, length);
}

function closeEditor() {
  const overlay = $('overlay');
  overlay.classList.remove('is-open');
  state.editingId = null;
  window.setTimeout(() => {
    if (!overlay.classList.contains('is-open')) {
      overlay.hidden = true;
      markInteracting(false);
    }
  }, 180);
}

function saveEditor() {
  if (state.composing) return;
  const draft = normalizeItem({
    id: state.editingId || crypto.randomUUID(),
    title: $('field-title').value,
    note: $('field-note').value,
    time: $('field-time').value,
    done: false,
    createdAt: new Date().toISOString(),
  });
  if (!draft) {
    $('form-error').textContent = '请先写下事项';
    $('field-title').focus();
    return;
  }
  $('form-error').textContent = '';
  const items = currentItems().slice();
  if (state.editingId) {
    const index = items.findIndex((item) => item.id === state.editingId);
    if (index >= 0) {
      draft.id = items[index].id;
      draft.done = items[index].done;
      draft.createdAt = items[index].createdAt || draft.createdAt;
      draft.pinned = items[index].pinned === true;
      items[index] = draft;
    } else {
      items.push(draft);
    }
  } else {
    items.push(draft);
  }
  writeDay(state.selected, items);
  const savedId = draft.id;
  closeEditor();
  commit();
  reveal(savedId);
}

function showToast(text, canUndo) {
  const toast = $('toast');
  $('toast-text').textContent = text;
  $('toast-undo').hidden = !canUndo;
  window.clearTimeout(state.toastTimer);
  window.clearTimeout(state.hideTimer);
  toast.hidden = false;
  requestAnimationFrame(() => toast.classList.add('is-open'));
  state.toastTimer = window.setTimeout(hideToast, 180);
}

function hideToast() {
  const toast = $('toast');
  toast.classList.remove('is-open');
  window.clearTimeout(state.toastTimer);
  window.clearTimeout(state.hideTimer);
  state.hideTimer = window.setTimeout(() => {
    if (!toast.classList.contains('is-open')) toast.hidden = true;
  }, 180);
}

function setMaximized(value) {
  document.body.classList.toggle('is-maximized', Boolean(value));
  const button = $('win-max');
  const label = value ? '还原' : '最大化';
  button.setAttribute('aria-label', label);
  button.title = label;
}

function bindDrag() {
  const skip = 'button, input, textarea, select, a, label, .item, .list, .overlay, .toast';
  window.addEventListener('pointerenter', () => {
    desktop.nudge?.();
  });

  window.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const handle = event.target.closest?.('[data-resize]')?.dataset.resize;
    if (handle) {
      if (event.target.closest(skip)) return;
      event.preventDefault();
      event.target.setPointerCapture?.(event.pointerId);
      desktop.beginResize?.(handle);
      const end = () => {
        desktop.endResize?.();
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', end);
      };
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
      return;
    }
    if (event.target.closest(skip)) return;
    desktop.beginDrag?.();
    const end = () => {
      desktop.endDrag?.();
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  });
}

function bind() {
  $('win-close').addEventListener('click', () => desktop.close());
  $('win-min').addEventListener('click', () => desktop.minimize());
  $('win-max').addEventListener('click', () => desktop.toggleMaximize());
  document.querySelector('.chrome').addEventListener('dblclick', (event) => {
    if (!window.todayApp || event.target.closest('button')) return;
    desktop.toggleMaximize();
  });

  $('prev-day').addEventListener('click', () => shiftDay(-1));
  $('next-day').addEventListener('click', () => shiftDay(1));
  $('back-today').addEventListener('click', goToday);
  $('month-grid')?.addEventListener('click', (event) => {
    const date = event.target.closest('[data-date]')?.dataset.date;
    if (!date) return;
    state.selected = date;
    render();
  });
  $('add-button').addEventListener('click', () => openEditor(null));
  $('theme-color-btn').addEventListener('click', () => openPalette('theme'));
  $('text-color-btn').addEventListener('click', () => openPalette('text'));
  $('palette-close').addEventListener('click', closePalette);
  $('palette-grid').addEventListener('click', (event) => {
    const color = event.target.closest('[data-color]')?.dataset.color;
    if (color && state.paletteKind) chooseColor(state.paletteKind, color);
  });
  $('palette-custom').addEventListener('input', () => {
    if (state.paletteKind) chooseColor(state.paletteKind, $('palette-custom').value);
  });
  $('palette-reset').addEventListener('click', () => {
    if (state.paletteKind) resetColor(state.paletteKind);
  });
  document.addEventListener('pointerdown', (event) => {
    if (!state.paletteKind) return;
    if (event.target.closest('#palette, #theme-color-btn, #text-color-btn')) return;
    closePalette();
  }, true);
  $('pin-toggle')?.addEventListener('click', () => {
    const next = $('pin-toggle').getAttribute('aria-pressed') !== 'true';
    desktop.setPinned?.(next);
  });
  $('opacity-slider')?.addEventListener('input', () => {
    const value = clampTransparency($('opacity-slider').value);
    document.documentElement.style.setProperty('--panel', panelAlpha(value).toFixed(3));
    state.transparency = value;
    applyColors();
    $('opacity-readout').textContent = `${value}%`;
    window.clearTimeout(state.glassTimer);
    state.glassTimer = window.setTimeout(() => desktop.setTransparency?.(value), 80);
  });
  desktop.onDock?.(applyDock);
  desktop.getDock?.().then(applyDock).catch(() => {});
  if (window.todayApp) bindDrag();

  $('list').addEventListener('click', (event) => {
    const row = event.target.closest('.item');
    if (!row) return;
    const id = row.dataset.id;
    if (event.target.closest('[data-action="toggle"]')) {
      toggleDone(id);
      return;
    }
    if (event.target.closest('[data-action="top"]')) {
      toggleTop(id);
      return;
    }
    if (event.target.closest('[data-action="delete"]')) {
      deleteItem(id);
      return;
    }
    if (event.target.closest('[data-action="edit"]')) openEditor(id);
  });

  $('editor').addEventListener('submit', (event) => {
    event.preventDefault();
    saveEditor();
  });
  $('editor-cancel').addEventListener('click', closeEditor);
  $('editor-delete').addEventListener('click', () => {
    const id = state.editingId;
    closeEditor();
    if (id) deleteItem(id);
  });
  $('clear-time').addEventListener('click', () => {
    $('field-time').value = '';
    $('field-title').focus();
  });
  $('toast-undo').addEventListener('click', undoDelete);

  for (const input of [$('field-title'), $('field-note')]) {
    input.addEventListener('compositionstart', () => {
      state.composing = true;
    });
    input.addEventListener('compositionend', () => {
      state.composing = false;
    });
  }

  $('overlay').addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const focusable = [...$('overlay').querySelectorAll('button, input')].filter((el) => !el.hidden);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.isComposing || state.composing) return;
    const key = event.key;
    if (key === 'Escape' && state.paletteKind) {
      event.preventDefault();
      closePalette();
      return;
    }
    if (key === 'Escape' && dialogOpen()) {
      event.preventDefault();
      closeEditor();
      return;
    }
    if (window.todayApp && (event.ctrlKey || event.metaKey) && key.toLowerCase() === 'w') {
      event.preventDefault();
      desktop.close();
      return;
    }
    const typing = event.target.closest('input, textarea');
    if (typing || dialogOpen()) {
      if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'n' && !dialogOpen()) {
        event.preventDefault();
        openEditor(null);
      }
      return;
    }
    if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'n') {
      event.preventDefault();
      openEditor(null);
      return;
    }
    if (event.altKey && key === 'ArrowLeft') shiftDay(-1);
    if (event.altKey && key === 'ArrowRight') shiftDay(1);
    if (key === 'Home') goToday();
  });

  document.addEventListener('contextmenu', (event) => {
    if (!event.target.closest('input, textarea')) event.preventDefault();
  });

  desktop.onWindowState((next) => {
    if (typeof next.maximized === 'boolean') setMaximized(next.maximized);
    if (typeof next.focused === 'boolean') document.body.classList.toggle('is-focused', next.focused);
  });
}

async function boot() {
  bind();
  state.today = shanghaiToday();
  state.selected = state.today;
  let failed = false;
  try {
    state.data = normalizeData(await desktop.load());
  } catch {
    failed = true;
    state.data = normalizeData(null);
  }
  applyTheme(state.data.theme);
  applyColors();
  try {
    setMaximized(await desktop.isMaximized());
  } catch {
    setMaximized(false);
  }
  try {
    render();
  } finally {
    document.body.classList.remove('is-booting');
  }
  if (failed) showToast('没能读到本机记录，先从空白的一天开始', false);
}

boot();
