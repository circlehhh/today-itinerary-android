
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  WHITEN_START,
  isLightColor,
  mixHex,
  normalizeHex,
  textColors,
  whitenProgress,
} from '../src/colors.mjs';

test('hex colors are normalized and invalid values rejected', () => {
  assert.equal(normalizeHex('#FFF'), '#ffffff');
  assert.equal(normalizeHex(' #1F7A3A '), '#1f7a3a');
  assert.equal(normalizeHex('red'), null);
  assert.equal(normalizeHex(null), null);
});

test('light and dark theme colors are told apart', () => {
  assert.equal(isLightColor('#ffffff'), true);
  assert.equal(isLightColor('#dcecfb'), true);
  assert.equal(isLightColor('#161618'), false);
  assert.equal(isLightColor('#0b6bcb'), false);
});

test('whitening starts at 60 percent transparency and is continuous', () => {
  assert.equal(WHITEN_START, 60);
  assert.equal(whitenProgress(0, '#ffffff'), 0);
  assert.equal(whitenProgress(60, '#ffffff'), 0);
  assert.ok(Math.abs(whitenProgress(80, '#ffffff') - 0.5) < 1e-9);
  assert.equal(whitenProgress(100, '#ffffff'), 1);
  let last = 0;
  for (let t = 0; t <= 100; t += 1) {
    const p = whitenProgress(t, '#ffffff');
    assert.ok(p >= last);
    last = p;
  }
});

test('light theme text is pure white at 100 percent transparency', () => {
  const before = textColors('#161618', 60, '#ffffff');
  assert.equal(before.color, '#161618');
  const full = textColors('#161618', 100, '#ffffff');
  assert.equal(full.text, 'rgba(255, 255, 255, 1)');
  assert.equal(full.secondary, 'rgba(255, 255, 255, 1)');
  assert.equal(full.tertiary, 'rgba(255, 255, 255, 1)');
  const mid = textColors('#161618', 80, '#ffffff');
  assert.equal(mid.color, mixHex('#161618', '#ffffff', 0.5));
});

test('a chosen text color is the base of the whitening', () => {
  assert.equal(textColors('#0b6bcb', 30, '#ffffff').color, '#0b6bcb');
  assert.equal(textColors('#0b6bcb', 100, '#fbe4ea').color, '#ffffff');
});

test('dark theme colors do not force text to white', () => {
  assert.equal(whitenProgress(100, '#161618'), 0);
  assert.equal(textColors('#ffffff', 100, '#161618').color, '#ffffff');
  assert.equal(textColors('#f6d365', 100, '#3a3a3c').color, '#f6d365');
});
