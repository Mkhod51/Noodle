import test from 'node:test';
import assert from 'node:assert/strict';
import { isBold, isMono } from '../app/js/setup/fonts.js';

const named = (is, names) => names.filter((name) => is({ name: `ABCDEF+${name}`, fallbackName: 'sans-serif' }));

test('bold letters are known by their font', () => {
  const bold = ['CMBX12', 'LMRoman12-Bold', 'Arial-BoldMT', 'SFBX1000', 'NimbusSanL-Bold', 'Roboto-Black'];
  assert.deepEqual(named(isBold, [...bold, 'CMR10', 'LMRoman10-Regular', 'ArialMT', 'CMMI10']), bold);
  assert.equal(isBold({ bold: true }), true);
  assert.equal(isBold({}), false);
});

test('letters for code are known by their font, and letters for maths are not taken for them', () => {
  const mono = ['LMMono8-Regular', 'CMTT10', 'SFTT1000', 'CourierNewPSMT', 'Consolas', 'Menlo-Regular', 'LiberationMono', 'CMSLTT10', 'CMITT10'];
  assert.deepEqual(named(isMono, [...mono, 'CMR10', 'MonotypeCorsiva', 'LMMathItalic10-Regular', 'CMMI10']), mono);
  assert.equal(isMono({ name: 'ABCDEF+LMMathItalic10-Regular', fallbackName: 'monospace' }), false);
  assert.equal(isMono({ fallbackName: 'monospace' }), true);
});
