const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

test('the Electron renderer wires measured stage sizing, canvas redraw, and logical pointer scaling', () => {
  const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'src/renderer.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'src/chrome.css'), 'utf8');
  assert.match(html, /id="previewWrap"/);
  assert.match(html, /src="preview-stage\.js"/);
  assert.match(renderer, /new ResizeObserver\(/);
  assert.match(renderer, /previewStageObserver\.observe\(wrap\)/);
  assert.match(renderer, /canvas\.width !== resolution\.width/);
  assert.match(renderer, /drawPreviewText\(\); drawPreviewMotion\(\)/);
  assert.match(renderer, /screenDeltaToLogical\(/);
  assert.match(css, /\.preview-wrap\{min-width:0;min-height:0\}/);
  assert.match(css, /\.preview-frame\{width:var\(--stage-w,0px\);height:var\(--stage-h,0px\);[^}]*aspect-ratio:auto/);
});

test('Windows UI smoke covers requested window sizes, maximize, interactions, and screenshots', () => {
  const main = fs.readFileSync(path.join(root, 'src/main.cjs'), 'utf8');
  assert.match(main, /\[\[1100, 700\], \[1343, 895\], \[1920, 1080\]\]/);
  assert.match(main, /win\.maximize\(\)/);
  assert.match(main, /drawerKeepsStage/);
  assert.match(main, /accordionCollapseKeepsStage/);
  assert.match(main, /canvasBackingStoresMatchStage/);
  assert.match(main, /preview\.width > 200 && preview\.height > 200/);
  assert.match(main, /ratioError <= 1/);
});
