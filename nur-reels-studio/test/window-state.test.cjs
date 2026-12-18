const test = require('node:test');
const assert = require('node:assert/strict');
const { restoreWindowBounds } = require('../src/window-state.cjs');

test('window bounds restore size, position and maximized state on a connected display', () => {
  const saved = { x: 120, y: 75, width: 1440, height: 900, isMaximized: true };
  assert.deepEqual(restoreWindowBounds(saved, [{ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }]), saved);
});
test('window bounds fall back when saved monitor is disconnected and enforce minimum dimensions', () => {
  assert.deepEqual(restoreWindowBounds({ x: -4000, y: 20, width: 300, height: 200 }, [{ workArea: { x: 0, y: 0, width: 1280, height: 800 } }]), { x: 80, y: 60, width: 1120, height: 700, isMaximized: false });
});
test('Electron main config hides menus, provides custom frame, and guards active-render close', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '../src/main.cjs'), 'utf8');
  assert.match(source, /Menu\.setApplicationMenu\(null\)/);
  assert.match(source, /titleBarStyle:\s*'hidden'/);
  assert.match(source, /titleBarOverlay:\s*overlay/);
  assert.match(source, /Render sürüyor, kapatılsın mı\?/);
  assert.match(source, /toggleDevTools\(\)/);
  assert.match(source, /webContents\.reload\(\)/);
  const renderer = fs.readFileSync(path.join(__dirname, '../src/renderer.js'), 'utf8');
  assert.match(renderer, /appTitlebar'\)\.addEventListener\('dblclick'/);
  assert.match(renderer, /toggleMaximizeWindow\(\)/);
});
