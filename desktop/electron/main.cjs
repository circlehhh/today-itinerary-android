const { app, BrowserWindow, ipcMain, Menu, powerMonitor, screen } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

app.setName('today-itinerary');

if (process.platform === 'win32') {
  app.setAppUserModelId('personal.today-itinerary');
}

if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-transparent-visuals');
}

// 窗口藏在屏幕外时，渲染进程和计时器不能被闲置节流，否则贴边轮询会停。
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');

const gotLock = app.requestSingleInstanceLock();

function dataFile() {
  return path.join(app.getPath('userData'), 'itinerary.json');
}

function emptyData() {
  return { version: 1, theme: 'light', days: {}, pinned: false };
}

function loadData() {
  const file = dataFile();
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('bad shape');
    return data;
  } catch (error) {
    if (error && error.code !== 'ENOENT') {
      try {
        if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak`);
      } catch {
        // 备份失败时仍回到空白数据，避免打不开窗口。
      }
    }
    return emptyData();
  }
}

function writeAtomic(text) {
  const target = dataFile();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, text, { encoding: 'utf8', mode: 0o600 });
  try {
    fs.renameSync(tmp, target);
  } catch {
    fs.copyFileSync(tmp, target);
    fs.unlinkSync(tmp);
  }
  try {
    fs.chmodSync(target, 0o600);
  } catch {
    // Windows 上 chmod 不一定可用。
  }
}

let writeChain = Promise.resolve();

function enqueueWrite(produce) {
  const run = writeChain.then(() => {
    const text = typeof produce === 'function' ? produce() : produce;
    writeAtomic(text);
  });
  writeChain = run.catch((error) => {
    console.error(error);
  });
  return run;
}

function windowFrom(event) {
  return BrowserWindow.fromWebContents(event.sender);
}

let dock = null;
let win = null;
let pinned = false;
let interacting = false;
let dragging = false;
let resizing = null;
let resizeOrigin = null;
let dragOffset = { x: 0, y: 0 };
let mode = 'hidden';
let floating = false;
let edge = 'right';
let transparency = 72;
let resting = null;
let currentDisplay = null;
let animTimer = null;
let hideTimer = null;
let pollTimer = null;
let watchTimer = null;
let acceptFocusReveal = false;

function publishState() {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('win:state', {
    maximized: false,
    focused: win.isFocused(),
  });
}

function dockState() {
  return {
    pinned,
    visible: mode === 'visible',
    edge,
    transparency,
    floating,
    peeking: mode !== 'visible' && !floating && !animTimer,
    peek: dock ? dock.peekPixels(currentDisplay?.scaleFactor) : 8,
  };
}

function emitDock() {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('dock:state', dockState());
}

function activeDisplay(preferred) {
  if (preferred?.workArea) return preferred;
  if (currentDisplay?.workArea) return currentDisplay;
  return screen.getPrimaryDisplay();
}

function noteSize() {
  return {
    width: resting?.width || dock.NOTE_WIDTH,
    height: resting?.height || dock.NOTE_HEIGHT,
  };
}

function frameFor(display, visible) {
  const area = display.workArea || display.bounds;
  const size = noteSize();
  const anchor = resting || dock.defaultResting(area, size, edge);
  const frames = dock.dockedFrames(area, { ...anchor, width: size.width, height: size.height }, edge, {
    scaleFactor: display.scaleFactor,
  });
  resting = frames.shown;
  return visible ? frames.shown : frames.hidden;
}

function keepClickable() {
  if (!win || win.isDestroyed()) return;
  // 藏起时也要接收鼠标。忽略鼠标事件会让那条边在系统闲置后叫不醒进程。
  win.setIgnoreMouseEvents(false);
}

function overlapOn(bounds, display) {
  const area = display?.workArea || display?.bounds;
  if (!bounds || !area) return 0;
  const overlapX = Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x);
  const overlapY = Math.min(bounds.y + bounds.height, area.y + area.height) - Math.max(bounds.y, area.y);
  return Math.min(overlapX, overlapY);
}

function place(visible, display) {
  currentDisplay = activeDisplay(display);
  if (floating) {
    const area = currentDisplay.workArea || currentDisplay.bounds;
    const size = noteSize();
    const anchor = resting || dock.defaultResting(area, size, 'right');
    resting = dock.dockedFrames(area, { ...anchor, width: size.width, height: size.height }, 'right').shown;
    win.setBounds(resting);
    mode = 'visible';
    keepClickable();
    return;
  }
  const frame = frameFor(currentDisplay, visible);
  win.setBounds(frame);
  mode = visible ? 'visible' : 'hidden';
  keepClickable();
}

function slide(visible, display) {
  if (!win || win.isDestroyed() || !dock || dragging || resizing) return;
  if (display) currentDisplay = display;
  currentDisplay = activeDisplay(currentDisplay);
  const target = frameFor(currentDisplay, visible);
  const start = win.getBounds();
  if (mode === (visible ? 'visible' : 'hidden') && !animTimer && start.x === target.x && start.y === target.y) {
    return;
  }
  mode = visible ? 'visible' : 'hidden';
  if (visible) keepClickable();
  clearInterval(animTimer);
  const started = Date.now();
  animTimer = setInterval(() => {
    if (!win || win.isDestroyed()) {
      clearInterval(animTimer);
      animTimer = null;
      return;
    }
    const t = Math.min(1, (Date.now() - started) / dock.SLIDE_MS);
    win.setBounds(dock.interpolateFrame(start, target, t));
    if (t >= 1) {
      clearInterval(animTimer);
      animTimer = null;
      if (!visible) keepClickable();
      emitDock();
    }
  }, 16);
  emitDock();
}

function cancelHide() {
  clearTimeout(hideTimer);
  hideTimer = null;
}

function scheduleHide() {
  if (hideTimer || pinned || interacting) return;
  hideTimer = setTimeout(() => {
    hideTimer = null;
    if (pinned || interacting || animTimer) return;
    const point = screen.getCursorScreenPoint();
    const onEdge = currentDisplay && dock.hitDockEdge(point, currentDisplay, edge);
    const inside = dock.pointInRect(point, win.getBounds(), 10);
    if (!onEdge && !inside) slide(false);
  }, 260);
}

function revealFrom(display) {
  cancelHide();
  slide(true, display || currentDisplay);
}

function dragMove() {
  if (!dragging || !win || win.isDestroyed()) return;
  const cursor = screen.getCursorScreenPoint();
  const bounds = win.getBounds();
  win.setBounds({
    x: Math.round(cursor.x - dragOffset.x),
    y: Math.round(cursor.y - dragOffset.y),
    width: bounds.width,
    height: bounds.height,
  });
}

function settleAfterDrag() {
  if (!win || win.isDestroyed()) return;
  const bounds = win.getBounds();
  const displays = screen.getAllDisplays();
  const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  currentDisplay = dock.displayContaining(bounds, displays) || screen.getDisplayNearestPoint(center);
  const area = currentDisplay.workArea || currentDisplay.bounds;
  const side = dock.dockedEdge(bounds, currentDisplay);
  if (side) {
    const wasFloating = floating;
    floating = false;
    edge = side;
    if (wasFloating) pinned = false;
    const clamped = dock.dockedFrames(area, bounds, side, { scaleFactor: currentDisplay.scaleFactor }).shown;
    resting = dock.snapToEdge(area, clamped, side);
  } else {
    floating = true;
    pinned = false;
    resting = dock.dockedFrames(area, bounds, 'right').shown;
  }
  win.setBounds(resting);
  mode = 'visible';
  keepClickable();
  rememberDock();
  emitDock();
}

function resizeMove() {
  if (!resizing || !resizeOrigin || !win || win.isDestroyed()) return;
  const cursor = screen.getCursorScreenPoint();
  const area = (currentDisplay || screen.getPrimaryDisplay()).workArea;
  const next = dock.resizeBounds(
    resizeOrigin.bounds,
    resizing,
    cursor.x - resizeOrigin.cursor.x,
    cursor.y - resizeOrigin.cursor.y,
    { minWidth: dock.NOTE_WIDTH, minHeight: dock.NOTE_HEIGHT, workArea: area },
  );
  win.setBounds(next);
}

function tick() {
  if (!win || win.isDestroyed() || !dock || !currentDisplay) return;
  if (resizing) {
    resizeMove();
    return;
  }
  if (dragging) {
    dragMove();
    return;
  }
  if (animTimer) return;
  if (floating) {
    if (mode !== 'visible') place(true, currentDisplay);
    return;
  }
  const point = screen.getCursorScreenPoint();
  const onEdge = dock.hitDockEdge(point, currentDisplay, edge);
  if (pinned || interacting) {
    if (mode !== 'visible') revealFrom(currentDisplay);
    return;
  }
  if (mode !== 'visible') {
    if (dock.hitPeek(point, win.getBounds())) revealFrom(currentDisplay);
    return;
  }
  const inside = dock.pointInRect(point, win.getBounds(), 10);
  if (inside || onEdge) cancelHide();
  else scheduleHide();
}

function armTopmost() {
  if (!win || win.isDestroyed()) return;
  win.setSkipTaskbar(true);
  win.setAlwaysOnTop(true, 'floating');
  try {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } catch {
    // 部分平台没有这个选项。
  }
}

function recoverDock() {
  if (!win || win.isDestroyed() || !dock) return;
  armTopmost();
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.showInactive();
  const display = currentDisplay || screen.getPrimaryDisplay();
  currentDisplay = display;
  const bounds = win.getBounds();
  const overlap = overlapOn(bounds, display);
  const shouldShow = floating || pinned || mode === 'visible';
  if (shouldShow && overlap < 8) place(true, display);
  else if (!shouldShow && overlap < 8) place(false, display);
  if (!pollTimer) pollTimer = setInterval(tick, 32);
}

function shellFields() {
  return {
    pinned,
    floating,
    edge,
    transparency,
    ...(resting ? { x: resting.x, y: resting.y, width: resting.width, height: resting.height } : {}),
  };
}

function rememberDock() {
  enqueueWrite(() => {
    const data = loadData();
    return `${JSON.stringify({ ...data, ...shellFields(), version: 1 }, null, 2)}\n`;
  });
}

function createWindow() {
  const stored = loadData();
  pinned = stored.pinned === true;
  floating = stored.floating === true;
  edge = dock.normalizeEdge(stored.edge);
  transparency = Math.min(100, Math.max(0, Math.round(Number(stored.transparency))));
  if (!Number.isFinite(transparency)) transparency = 72;
  const savedWidth = Number(stored.width);
  const savedHeight = Number(stored.height);
  const width = Number.isFinite(savedWidth) ? Math.max(dock.NOTE_WIDTH, Math.round(savedWidth)) : dock.NOTE_WIDTH;
  const height = Number.isFinite(savedHeight) ? Math.max(dock.NOTE_HEIGHT, Math.round(savedHeight)) : dock.NOTE_HEIGHT;
  if (Number.isFinite(Number(stored.x)) && Number.isFinite(Number(stored.y))) {
    resting = { x: Number(stored.x), y: Number(stored.y), width, height };
  } else if (savedWidth || savedHeight) {
    resting = { x: 0, y: 0, width, height };
  }
  mode = floating || pinned ? 'visible' : 'hidden';
  const iconPath = path.join(__dirname, '..', 'assets', 'icon.png');
  win = new BrowserWindow({
    width: resting?.width || dock.NOTE_WIDTH,
    height: resting?.height || dock.NOTE_HEIGHT,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    roundedCorners: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    ...(process.platform === 'linux' ? { type: 'utility' } : {}),
    alwaysOnTop: true,
    hasShadow: true,
    title: '今日行程表',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  armTopmost();
  win.setMenu(null);
  win.on('focus', () => {
    publishState();
    // 启动时的 showInactive 在 Linux 上也可能触发 focus，不能因此把便签拉出来。
    if (acceptFocusReveal && !floating && mode !== 'visible') revealFrom(currentDisplay);
  });
  win.on('blur', () => publishState());
  win.once('ready-to-show', () => {
    place(floating || pinned, screen.getPrimaryDisplay());
    win.showInactive();
    emitDock();
    setTimeout(() => {
      acceptFocusReveal = true;
    }, 700);
  });
  win.webContents.on('did-finish-load', () => {
    publishState();
    emitDock();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => {
    const current = win.webContents.getURL().split('?')[0];
    if (event.url.split('?')[0] !== current) event.preventDefault();
  });

  const theme = stored.theme === 'dark' ? 'dark' : 'light';
  win.loadFile(path.join(__dirname, '..', 'index.html'), { query: { theme } });
  pollTimer = setInterval(tick, 16);
  return win;
}

ipcMain.handle('data:load', () => loadData());

ipcMain.handle('data:save', (_event, data) => {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('无法保存');
  }
  const text = JSON.stringify(data);
  if (text.length > 1_500_000) throw new Error('数据过大');
  JSON.parse(text);
  return enqueueWrite(() => `${JSON.stringify({ ...data, ...shellFields(), version: 1 }, null, 2)}\n`);
});

ipcMain.handle('dock:get', () => dockState());

ipcMain.handle('dock:pin', (_event, value) => {
  pinned = Boolean(value);
  rememberDock();
  if (pinned) revealFrom(currentDisplay);
  else tick();
  emitDock();
  return dockState();
});

ipcMain.handle('dock:transparency', (_event, value) => {
  const number = Number(value);
  transparency = Number.isFinite(number) ? Math.min(100, Math.max(0, Math.round(number))) : transparency;
  rememberDock();
  emitDock();
  return dockState();
});

ipcMain.on('dock:drag-start', () => {
  if (!win || win.isDestroyed()) return;
  const cursor = screen.getCursorScreenPoint();
  const bounds = win.getBounds();
  dragging = true;
  cancelHide();
  clearInterval(animTimer);
  animTimer = null;
  dragOffset = { x: cursor.x - bounds.x, y: cursor.y - bounds.y };
  mode = 'visible';
  keepClickable();
});

ipcMain.on('dock:drag-end', () => {
  if (!dragging) return;
  dragging = false;
  settleAfterDrag();
});

ipcMain.on('dock:resize-start', (_event, handle) => {
  if (!win || win.isDestroyed() || typeof handle !== 'string') return;
  const cursor = screen.getCursorScreenPoint();
  resizing = handle;
  cancelHide();
  clearInterval(animTimer);
  animTimer = null;
  resizeOrigin = { cursor, bounds: win.getBounds() };
  mode = 'visible';
  keepClickable();
});

ipcMain.on('dock:resize-end', () => {
  if (!resizing) return;
  resizing = null;
  resizeOrigin = null;
  settleAfterDrag();
});

ipcMain.on('dock:interacting', (_event, value) => {
  interacting = Boolean(value);
  if (interacting) revealFrom(currentDisplay);
  else tick();
});

ipcMain.handle('win:minimize', (event) => {
  windowFrom(event)?.minimize();
});

ipcMain.handle('win:toggle-maximize', () => false);

ipcMain.on('dock:nudge', () => {
  if (!win || win.isDestroyed() || floating || pinned || dragging || resizing || !dock) return;
  if (mode !== 'visible' && dock.hitPeek(screen.getCursorScreenPoint(), win.getBounds())) {
    revealFrom(currentDisplay);
  }
});

ipcMain.handle('win:quit', () => {
  app.quit();
});

ipcMain.handle('win:is-maximized', () => false);

if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    pinned = true;
    rememberDock();
    revealFrom(screen.getDisplayNearestPoint(screen.getCursorScreenPoint()));
    win.show();
    emitDock();
  });

  app.whenReady().then(async () => {
    dock = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'dock.mjs')).href);
    Menu.setApplicationMenu(null);
    createWindow();
    const wake = () => recoverDock();
    powerMonitor.on('resume', wake);
    powerMonitor.on('unlock-screen', wake);
    screen.on('display-metrics-changed', wake);
    screen.on('display-added', wake);
    screen.on('display-removed', wake);
    watchTimer = setInterval(wake, 1000);
  });

  app.on('window-all-closed', () => {
    clearInterval(pollTimer);
    clearInterval(watchTimer);
    clearInterval(animTimer);
    app.quit();
  });
}
