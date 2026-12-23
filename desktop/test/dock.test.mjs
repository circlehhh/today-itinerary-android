import assert from 'node:assert/strict';
import test from 'node:test';
import {
  displayAtRightEdge,
  displayContaining,
  dockedEdge,
  dockedFrames,
  easeOutCubic,
  hitDockEdge,
  hitRightEdge,
  interpolateFrame,
  nearestEdge,
  noteFrame,
  peekPixels,
  hitPeek,
  pointInRect,
  resizeBounds,
  resizeHandleAt,
} from '../src/dock.mjs';

const primary = {
  id: 1,
  bounds: { x: 0, y: 0, width: 1920, height: 1080 },
  workArea: { x: 0, y: 0, width: 1920, height: 1040 },
};

test('easeOutCubic stays in range', () => {
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.ok(easeOutCubic(0.5) > 0.5);
  assert.equal(easeOutCubic(-1), 0);
  assert.equal(easeOutCubic(2), 1);
});

test('the right screen edge is the only trigger', () => {
  assert.equal(hitRightEdge({ x: 1918, y: 400 }, primary), true);
  assert.equal(hitRightEdge({ x: 1900, y: 400 }, primary), false);
  assert.equal(hitRightEdge({ x: 1919, y: -1 }, primary), false);
  assert.equal(hitRightEdge({ x: 10, y: 10 }, primary), false);
});

test('a right-side taskbar still counts as the screen edge', () => {
  const display = {
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    workArea: { x: 0, y: 0, width: 1860, height: 1080 },
  };
  assert.equal(hitRightEdge({ x: 1856, y: 200 }, display), true);
  assert.equal(hitRightEdge({ x: 1910, y: 200 }, display), true);
  assert.equal(hitRightEdge({ x: 1700, y: 200 }, display), false);
});

test('edge detection can pick a secondary display', () => {
  const second = {
    id: 2,
    bounds: { x: 1920, y: 0, width: 1440, height: 900 },
    workArea: { x: 1920, y: 0, width: 1440, height: 860 },
  };
  assert.equal(displayAtRightEdge({ x: 3356, y: 100 }, [primary, second])?.id, 2);
  assert.equal(displayAtRightEdge({ x: 400, y: 100 }, [primary, second]), null);
});

test('shown and hidden frames sit on the work-area edge', () => {
  const shown = noteFrame(primary.workArea, { width: 320, height: 520 }, { visible: true });
  const hidden = noteFrame(primary.workArea, { width: 320, height: 520 }, { visible: false, peek: 4 });
  assert.equal(shown.width, 320);
  assert.equal(shown.x, 1920 - 320);
  assert.equal(hidden.x, 1920 - 4);
  assert.equal(shown.y, hidden.y);
  assert.ok(shown.y >= primary.workArea.y);
  assert.ok(shown.y + shown.height <= primary.workArea.y + primary.workArea.height);
});

test('a short display shrinks the note instead of running off screen', () => {
  const frame = noteFrame({ x: 0, y: 0, width: 800, height: 300 }, { width: 320, height: 520 }, { visible: true });
  assert.equal(frame.height, 284);
  assert.equal(frame.y, 8);
});

test('the slide eases from the hidden x to the shown x', () => {
  const from = { x: 1916, y: 200, width: 320, height: 520 };
  const to = { x: 1600, y: 260, width: 320, height: 520 };
  assert.deepEqual(interpolateFrame(from, to, 0), { x: 1916, y: 200, width: 320, height: 520 });
  assert.deepEqual(interpolateFrame(from, to, 1), { x: 1600, y: 260, width: 320, height: 520 });
  const mid = interpolateFrame(from, to, 0.5);
  assert.ok(mid.x < 1916 && mid.x > 1600);
  assert.ok(mid.x < (1916 + 1600) / 2);
});

test('only a note sitting on a screen edge is docked', () => {
  const size = { width: 320, height: 520 };
  assert.equal(dockedEdge({ ...size, x: 0, y: 200 }, primary), 'left');
  assert.equal(dockedEdge({ ...size, x: 1920 - 320, y: 200 }, primary), 'right');
  assert.equal(dockedEdge({ ...size, x: 20, y: 200 }, primary), 'left');
  assert.equal(dockedEdge({ ...size, x: 400, y: 200 }, primary), null);
  assert.equal(dockedEdge({ x: 700, y: 0, width: 320, height: 200 }, primary), 'top');
  assert.equal(dockedEdge({ x: 700, y: 1040 - 200, width: 320, height: 200 }, primary), 'bottom');
});

test('the nearest screen edge follows where the note sits', () => {
  const size = { x: 0, y: 400, width: 320, height: 520 };
  assert.equal(nearestEdge({ ...size, x: 20 }, primary), 'left');
  assert.equal(nearestEdge({ ...size, x: 1580 }, primary), 'right');
  assert.equal(nearestEdge({ x: 800, y: 8, width: 320, height: 200 }, primary), 'top');
  assert.equal(nearestEdge({ x: 800, y: 820, width: 320, height: 200 }, primary), 'bottom');
});

test('hiding slides off the chosen edge and keeps the resting spot', () => {
  const bounds = { x: 40, y: 180, width: 320, height: 520 };
  const left = dockedFrames(primary.workArea, bounds, 'left');
  assert.equal(left.shown.x, 40);
  assert.equal(left.shown.y, 180);
  assert.equal(left.hidden.x, 4 - 320);
  assert.equal(left.hidden.y, 180);

  const top = dockedFrames(primary.workArea, { x: 400, y: 12, width: 320, height: 520 }, 'top');
  assert.equal(top.hidden.y, 4 - 520);
  assert.equal(top.shown.x, 400);
});

test('a note belongs to the display under its center', () => {
  const second = {
    id: 2,
    bounds: { x: 1920, y: 0, width: 1440, height: 900 },
    workArea: { x: 1920, y: 0, width: 1440, height: 860 },
  };
  assert.equal(displayContaining({ x: 2000, y: 100, width: 320, height: 520 }, [primary, second])?.id, 2);
  assert.equal(hitDockEdge({ x: 1922, y: 200 }, second, 'left'), true);
  assert.equal(hitDockEdge({ x: 2100, y: 200 }, second, 'left'), false);
});

test('edges and corners pick a resize handle, the interior does not', () => {
  assert.equal(resizeHandleAt(4, 200, 320, 560), 'w');
  assert.equal(resizeHandleAt(310, 200, 320, 560), 'e');
  assert.equal(resizeHandleAt(160, 4, 320, 560), 'n');
  assert.equal(resizeHandleAt(160, 554, 320, 560), 's');
  assert.equal(resizeHandleAt(4, 4, 320, 560), 'nw');
  assert.equal(resizeHandleAt(312, 552, 320, 560), 'se');
  assert.equal(resizeHandleAt(160, 200, 320, 560), null);
});

test('resize keeps the opposite edge fixed and honors min size and the work area', () => {
  const start = { x: 100, y: 80, width: 320, height: 560 };
  const limits = {
    minWidth: 320,
    minHeight: 560,
    workArea: { x: 0, y: 0, width: 800, height: 900 },
  };
  const wider = resizeBounds(start, 'e', 80, 0, limits);
  assert.equal(wider.x, 100);
  assert.equal(wider.width, 400);
  assert.equal(wider.height, 560);
  const fromWest = resizeBounds(start, 'w', -40, 0, limits);
  assert.equal(fromWest.x, 60);
  assert.equal(fromWest.width, 360);
  assert.equal(fromWest.x + fromWest.width, start.x + start.width);
  const tooSmall = resizeBounds(start, 'e', -200, 0, limits);
  assert.equal(tooSmall.width, 320);
  const capped = resizeBounds({ x: 400, y: 80, width: 320, height: 560 }, 'e', 400, 0, limits);
  assert.equal(capped.x, 400);
  assert.equal(capped.x + capped.width, 800);
  const taller = resizeBounds(start, 'se', 40, 30, limits);
  assert.equal(taller.width, 360);
  assert.equal(taller.height, 590);
});

test('only this note’s own hidden strip counts as a hit', () => {
  const hidden = noteFrame(primary.workArea, { width: 320, height: 520 }, { visible: false, edge: 'right' });
  const onStrip = { x: primary.workArea.x + primary.workArea.width - 1, y: hidden.y + 40 };
  const sameEdgeAbove = { x: onStrip.x, y: hidden.y - 24 };
  const sameEdgeBelow = { x: onStrip.x, y: hidden.y + hidden.height + 24 };
  const otherEdge = { x: primary.workArea.x + 2, y: hidden.y + 40 };
  assert.equal(hitPeek(onStrip, hidden), true);
  assert.equal(hitPeek(sameEdgeAbove, hidden), false);
  assert.equal(hitPeek(sameEdgeBelow, hidden), false);
  assert.equal(hitPeek(otherEdge, hidden), false);
});

test('a hidden note keeps a strip on the work-area edge', () => {
  const hidden = noteFrame(primary.workArea, { width: 320, height: 520 }, { visible: false, edge: 'right' });
  const visibleStrip = primary.workArea.x + primary.workArea.width - hidden.x;
  assert.equal(visibleStrip, 4);
});

test('the hidden strip is 0.1 centimeter in DIP, not a fraction of the window', () => {
  assert.equal(peekPixels(1), Math.round((0.1 / 2.54) * 96));
  assert.equal(peekPixels(1.5), Math.round((0.1 / 2.54) * 96));
  assert.equal(peekPixels(2), 4);
  const wide = noteFrame(primary.workArea, { width: 480, height: 640 }, { visible: false, edge: 'left' });
  const tall = noteFrame(primary.workArea, { width: 360, height: 700 }, { visible: false, edge: 'bottom' });
  assert.equal(wide.x, 4 - 480);
  assert.equal(tall.y, primary.workArea.y + primary.workArea.height - 4);
});

test('a wider docked note hides by its new width', () => {
  const hidden = noteFrame(primary.workArea, { width: 480, height: 640 }, { visible: false, edge: 'left', peek: 4 });
  assert.equal(hidden.width, 480);
  assert.equal(hidden.height, 640);
  assert.equal(hidden.x, 4 - 480);
});

test('pointer padding keeps the open note from closing on the border', () => {
  const rect = { x: 1600, y: 200, width: 320, height: 520 };
  assert.equal(pointInRect({ x: 1590, y: 300 }, rect, 12), true);
  assert.equal(pointInRect({ x: 1500, y: 300 }, rect, 12), false);
});
