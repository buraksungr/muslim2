const test = require('node:test');
const assert = require('node:assert/strict');
const { makeTextLayer, makeEffectFrame } = require('../src/canvas-render.cjs');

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
