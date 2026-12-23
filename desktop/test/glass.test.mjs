import assert from 'node:assert/strict';
import test from 'node:test';
import { clampTransparency, panelAlpha } from '../src/glass.mjs';

test('transparency clamps into 0 to 100 and falls back when blank', () => {
  assert.equal(clampTransparency(72), 72);
  assert.equal(clampTransparency(-20), 0);
  assert.equal(clampTransparency(140), 100);
  assert.equal(clampTransparency('nope'), 72);
});

test('panel alpha runs from nearly solid frost to very thin glass', () => {
  assert.equal(panelAlpha(0), 0.88);
  assert.equal(panelAlpha(100), 0.12);
  const glassy = panelAlpha(72);
  assert.ok(glassy < 0.4);
  assert.ok(glassy > panelAlpha(100));
  assert.ok(panelAlpha(0) - panelAlpha(100) > 0.7);
});
