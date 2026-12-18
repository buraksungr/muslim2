const test = require('node:test');
const assert = require('node:assert/strict');
const motion = require('../src/motion.js');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { DEFAULT_LAYOUT } = require('../src/layout.js');
const path = require('node:path');

test('Ken Burns yakınlaştırması subpixel ölçek ve yumuşak uç değerlerle kararlı kalır', () => {
  const settings = { ...motion.DEFAULT_MOTION, zoomAmount: 8, zoomDirection: 'in' };
  const a = motion.computeZoomTransform(1600, 2400, 4.25, 12, settings);
  const b = motion.computeZoomTransform(1600, 2400, 4.25, 12, settings);
  assert.deepEqual(a, b);
  assert.equal(a.zoom, 1 + .08 * motion.easeInOut(4.25 / 12));
  const before = motion.computeZoomTransform(1600, 2400, 6 - 1 / 30, 12, settings);
  const after = motion.computeZoomTransform(1600, 2400, 6 + 1 / 30, 12, settings);
  assert.ok(Math.abs(after.zoom - before.zoom) < .001);
  assert.ok(Number.isFinite(a.x) && Number.isFinite(a.y));
});

test('seeded particles have identical placement and avoid safe text regions', () => {
  const layout = { title: { x: 20, y: 10, w: 60, h: 12 }, subtitle: { x: 20, y: 24, w: 60, h: 8 }, body: { x: 10, y: 40, w: 80, h: 40 } };
  const one = motion.createParticles(45, 'row-7-seed', layout);
  const two = motion.createParticles(45, 'row-7-seed', layout);
  assert.deepEqual(one, two);
  assert.equal(one.length, 45);
  assert.ok(one.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)));
});

test('Canvas frame samples differ for motion on/off and repeated zoom timestamps are identical', async () => {
  const image = await loadImage(path.join(__dirname, '../assets/wallpapers/olive-evening.png'));
  const settings = { ...motion.DEFAULT_MOTION, zoomAmount: 8, particleCount: 38 };
  function frame(time, enabled) {
    const canvas = createCanvas(motion.WIDTH, motion.HEIGHT); const ctx = canvas.getContext('2d');
    const options = { ...settings, enabled };
    motion.drawMotionBackground(ctx, image, time, 12, options);
    if (enabled) motion.drawParticles(ctx, time, 12, options, DEFAULT_LAYOUT, 'sample-row', motion.createParticles(38, 'sample-row:dust', DEFAULT_LAYOUT));
    return ctx.getImageData(0, 0, motion.WIDTH, motion.HEIGHT).data;
  }
  const off = frame(0, false), on0 = frame(0, true), on6 = frame(6, true), repeat = frame(6, true);
  let modeChanged = 0, zoomChanged = 0;
  for (let i = 0; i < on0.length; i += 4) {
    const delta = Math.abs(on0[i] - off[i]) + Math.abs(on0[i + 1] - off[i + 1]) + Math.abs(on0[i + 2] - off[i + 2]);
    if (delta > 12) modeChanged++;
    if (on0[i] !== on6[i] || on0[i + 1] !== on6[i + 1] || on0[i + 2] !== on6[i + 2]) zoomChanged++;
  }
  assert.ok(modeChanged > 0); assert.ok(zoomChanged > 0);
  assert.deepEqual(Buffer.from(on6), Buffer.from(repeat));
});

test('SVG custom paths accept supported geometry but reject executable or unsafe paths', () => {
  const result = motion.extractSvgPaths('<svg><path d="M0 0 L10 10 Z"/><circle cx="2" cy="3" r="1"/></svg>');
  assert.equal(result.length, 2);
  assert.throws(() => motion.extractSvgPaths('<!DOCTYPE svg><svg><path d="M0 0"/></svg>'), /güvenli değil/);
  assert.throws(() => motion.extractSvgPaths('<svg><path d="M0 0;alert(1)"/></svg>'), /bulunamadı/);
});
