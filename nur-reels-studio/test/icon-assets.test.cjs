const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
function icoSizes(buffer) {
  assert.equal(buffer.readUInt16LE(0), 0); assert.equal(buffer.readUInt16LE(2), 1);
  const count = buffer.readUInt16LE(4); const sizes = [];
  for (let i = 0; i < count; i++) { const n = buffer.readUInt8(6 + i * 16); sizes.push(n || 256); }
  return sizes;
}
test('brand source and multi-resolution Windows ICO include required dimensions', () => {
  const svg = fs.readFileSync(path.join(root, 'assets/nur-reels-icon.svg'), 'utf8');
  assert.match(svg, /<svg[\s\S]*viewBox="0 0 256 256"/);
  assert.doesNotMatch(svg, /[\u0600-\u06ff]/);
  assert.deepEqual(icoSizes(fs.readFileSync(path.join(root, 'build/icon.ico'))), [16, 24, 32, 48, 64, 128, 256]);
});
test('PNG samples have requested raster sizes and all ICO source entries are present', () => {
  for (const size of [16, 32, 256]) {
    const png = fs.readFileSync(path.join(root, `build/icon-${size}.png`));
    assert.equal(png.toString('ascii', 1, 4), 'PNG');
    assert.equal(png.readUInt32BE(16), size); assert.equal(png.readUInt32BE(20), size);
  }
  assert.ok(fs.existsSync(path.join(root, 'assets/app-icon.png')));
});
test('app, installer and shortcut builder settings bind the generated icon', () => {
  const pkg = require('../package.json');
  assert.equal(pkg.version, '0.4.1');
  assert.equal(pkg.build.win.icon, 'build/icon.ico');
  assert.equal(pkg.build.nsis.installerIcon, 'build/icon.ico');
  assert.equal(pkg.build.nsis.uninstallerIcon, 'build/icon.ico');
  assert.equal(pkg.build.nsis.createDesktopShortcut, true);
  assert.equal(pkg.build.nsis.createStartMenuShortcut, true);
});
