const test = require('node:test');
const assert = require('node:assert/strict');
const { makeTextLayer, makeEffectFrame } = require('../src/canvas-render.cjs');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { makePreviewImage } = require('../src/media.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('Türkçe ve uzun metin 1080x1920 şeffaf Canvas katmanına sığdırılır', () => {
  const png = makeTextLayer({
    text: 'İçeriğin Türkçe karakterleri eksiksiz çalışır: ğ, ü, ş, ö, ç, İ. Uzun metin otomatik olarak satırlara bölünür.',
    source: 'Örnek kaynak bilgisi',
    style: { fontFamily: 'Georgia', fontSize: 68, color: '#fff4dc' },
  });
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), 1080);
  assert.equal(png.readUInt32BE(20), 1920);
});

test('Efekt kareleri döngü sonunda aynı görüntüye ulaşır', () => {
  const first = makeEffectFrame(0, .65);
  const looped = makeEffectFrame(8, .65);
  assert.equal(looped.equals(first), true);
});

test('render punto ayarı değişince metin katmanının görünür ölçüsü değişir', async () => {
  async function visibleBounds(size) {
    const image = await loadImage(makeTextLayer({ text: 'Örnek metin', source: '', style: { fontFamily: 'Georgia', fontSize: size, color: '#ffffff' } }));
    const canvas = createCanvas(1080, 1920);
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const { data, width, height } = context.getImageData(0, 0, 1080, 1920);
    let top = height, bottom = 0, left = width, right = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3]) {
      top = Math.min(top, y); bottom = Math.max(bottom, y); left = Math.min(left, x); right = Math.max(right, x);
    }
    return { width: right - left, height: bottom - top };
  }
  const small = await visibleBounds(36);
  const large = await visibleBounds(54);
  assert.ok(large.width > small.width);
  assert.ok(large.height > small.height);
});

test('wallpaper önizlemesi seçilen dosyadan güvenli veri görseli üretir', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'nur-preview-'));
  const file = path.join(folder, 'wallpaper.png');
  const canvas = createCanvas(32, 48);
  canvas.getContext('2d').fillRect(0, 0, 32, 48);
  fs.writeFileSync(file, canvas.toBuffer('image/png'));
  try {
    const result = await makePreviewImage(file);
    assert.match(result, /^data:image\/jpeg;base64,/);
    await assert.rejects(makePreviewImage(path.join(folder, 'missing.png')), /bulunamadı/);
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});
