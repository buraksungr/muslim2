const test = require('node:test');
const assert = require('node:assert/strict');
const { snapLayout } = require('../src/smart-guides.js');
const layout = {
  title: { x: 10, y: 10, w: 30, h: 10 },
  subtitle: { x: 42, y: 10, w: 30, h: 10 },
  body: { x: 35, y: 50, w: 30, h: 20 },
};
test('smart snapping aligns box center to stage center and emits a central guide', () => {
  const result = snapLayout(layout, 'body', { width: 540, height: 960, thresholdPx: 6 });
  assert.equal(result.layout.body.x, 35);
  assert.ok(result.guides.some(guide => guide.axis === 'x' && guide.central));
});
test('Alt temporarily disables snapping and noncentral edges can align between blocks', () => {
  const proposed = { ...layout, body: { ...layout.body, x: 40.5 } };
  const off = snapLayout(proposed, 'body', { width: 540, height: 960, altKey: true });
  assert.equal(off.layout.body.x, 40.5);
  const on = snapLayout(proposed, 'body', { width: 540, height: 960 });
  assert.ok(on.guides.some(guide => !guide.central));
});
test('resize snapping preserves the opposite edge', () => {
  const proposed = { ...layout, body: { ...layout.body, x: 10.5, w: 29.5 } };
  const result = snapLayout(proposed, 'body', { width: 540, height: 960, corner: 'nw' });
  assert.equal(result.layout.body.x, 10);
  assert.equal(result.layout.body.x + result.layout.body.w, 40);
});
