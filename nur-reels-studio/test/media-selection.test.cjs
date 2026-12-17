const test = require('node:test');
const assert = require('node:assert/strict');
const { chooseMediaPath } = require('../src/media-selection.js');

const files = ['C:/Belgeler/duvar.jpg', 'C:/Belgeler/İstanbul.jfif'];

test('sabit mod aynı seçilen medya yolunu her satırda kullanır', () => {
  const first = chooseMediaPath({ mode: 'fixed', fixedPath: files[1], files });
  const second = chooseMediaPath({ mode: 'fixed', fixedPath: files[1], files });
  assert.equal(first.path, files[1]);
  assert.equal(second.path, files[1]);
  assert.equal(first.source, 'fixed');
});

test('rastgele mod klasördeki dosyalardan birini seçer ve önceki dosyadan kaçınır', () => {
  const result = chooseMediaPath({ mode: 'random', files, previous: files[0], random: () => 0 });
  assert.equal(result.path, files[1]);
  assert.equal(result.source, 'random');
});

test('CSV satırındaki yol genel modu geçersiz kılar', () => {
  const result = chooseMediaPath({ mode: 'random', rowPath: files[1], files, random: () => 0 });
  assert.equal(result.path, files[1]);
  assert.equal(result.source, 'csv');
});

test('müziksiz modu yalnız CSV satırı boş olduğunda sesi kapatır', () => {
  assert.deepEqual(chooseMediaPath({ kind: 'audio', mode: 'none', files }), { path: null, source: 'none' });
  assert.equal(chooseMediaPath({ kind: 'audio', mode: 'none', rowPath: files[0], files }).path, files[0]);
});
