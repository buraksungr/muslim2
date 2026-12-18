const test = require('node:test');
const assert = require('node:assert/strict');
const { fitPreviewStage, canvasResolution, screenDeltaToLogical } = require('../src/preview-stage.js');

test('preview stage fits measured grid bounds as the largest exact 9:16 rectangle', () => {
  for (const [width, height] of [[721, 742], [500, 700], [300, 900], [1000, 500]]) {
    const stage = fitPreviewStage(width, height);
    assert.ok(stage.width > 0 && stage.height > 0);
    assert.ok(stage.width <= width + 1e-8 && stage.height <= height + 1e-8);
    assert.ok(Math.abs(stage.height - stage.width * 16 / 9) < 1e-8);
  }
  assert.deepEqual(fitPreviewStage(0, 900), { width: 0, height: 0 });
  assert.deepEqual(fitPreviewStage(900, Number.NaN), { width: 0, height: 0 });
});

test('preview canvas resolution follows stage size and logical pointer deltas remain scale invariant', () => {
  const small = fitPreviewStage(300, 800);
  const large = fitPreviewStage(900, 1600);
  assert.ok(canvasResolution(small.width, small.height, 1).width < canvasResolution(large.width, large.height, 1).width);
  assert.deepEqual(screenDeltaToLogical(10, 10 * 16 / 9, 300, 300 * 16 / 9), { x: 36, y: 64 });
  assert.deepEqual(screenDeltaToLogical(30, 30 * 16 / 9, 900, 900 * 16 / 9), { x: 36, y: 64 });
  assert.deepEqual(screenDeltaToLogical(10, 10, 0, 0), { x: 0, y: 0 });
});
