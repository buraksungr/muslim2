const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { detectMediaFormat, inspectMediaFile } = require('../src/media-formats.cjs');
const { scanMediaFolder } = require('../src/media-catalog.cjs');

test('magic bytes dosya uzantısından bağımsız biçim tanır', () => {
  assert.equal(detectMediaFormat(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'jpeg');
  assert.equal(detectMediaFormat(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'png');
  assert.equal(detectMediaFormat(Buffer.from('RIFF0000WEBP', 'ascii')), 'webp');
  assert.equal(detectMediaFormat(Buffer.from('0000ftypavif', 'ascii')), 'avif');
  assert.equal(detectMediaFormat(Buffer.from('ID3\u0004\u0000\u0000', 'binary')), 'mp3');
  assert.equal(detectMediaFormat(Buffer.from('RIFF0000WAVE', 'ascii')), 'wav');
  assert.equal(detectMediaFormat(Buffer.from('OggS0000', 'ascii')), 'ogg');
  assert.equal(detectMediaFormat(Buffer.from('fLaC0000', 'ascii')), 'flac');
  assert.equal(detectMediaFormat(Buffer.from('0000ftypM4A ', 'ascii')), 'm4a');
});

test('Türkçe ad ve JFIF uzantılı görsel magic bytes ile seçilebilir', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'nur-jfif-'));
  const file = path.join(folder, 'Türkçe arka plan.jfif');
  fs.writeFileSync(file, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]));
  try {
    const result = inspectMediaFile(file, 'image');
    assert.equal(result.supported, true);
    assert.equal(result.format, 'jpeg');
    assert.equal(result.extensionMismatch, false);
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});

test('uzantısı yanıltıcı ve bilinmeyen dosyalar elenme nedenleriyle listelenir', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'nur-catalog-'));
  fs.writeFileSync(path.join(folder, 'Türkçe resim.jpg'), Buffer.from('bu bir görsel değil', 'utf8'));
  fs.writeFileSync(path.join(folder, 'gerçek.jpeg'), Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]));
  try {
    const catalog = await scanMediaFolder(folder, 'image');
    assert.equal(catalog.acceptedCount, 1);
    assert.equal(catalog.rejectedCount, 1);
    assert.equal(catalog.rejected[0].name, 'Türkçe resim.jpg');
    assert.match(catalog.rejected[0].reason, /imzası bulunamadı/);
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});

test('örnek sentetik müzik katalogda tanınır ve süresi okunur', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'nur-audio-catalog-'));
  const source = path.join(__dirname, '..', 'assets', 'music', 'generated-ambient.wav');
  fs.copyFileSync(source, path.join(folder, 'Türkçe telifsiz ortam sesi.wav'));
  try {
    const catalog = await scanMediaFolder(folder, 'audio');
    assert.equal(catalog.acceptedCount, 1);
    assert.equal(catalog.rejectedCount, 0);
    assert.equal(catalog.files[0].format, 'wav');
    assert.ok(catalog.files[0].duration > 0);
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});
