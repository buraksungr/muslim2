const test = require('node:test');
const assert = require('node:assert/strict');
const { assertMediaTools, getMediaToolStatus, MediaToolError, probeDuration, resolveUnpackedBinary } = require('../src/media.cjs');

test('ffprobe üretilmiş ambient örneğinin süresini okur', async () => {
  const sample = require('node:path').join(__dirname, '..', 'assets', 'music', 'generated-ambient.wav');
  assert.equal(await probeDuration(sample), 12);
});

test('app.asar içindeki ikili yolları varsa app.asar.unpacked dosyalarına çözer', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'nur-asar-tools-'));
  const archived = path.join(folder, 'resources', 'app.asar', 'node_modules', 'ffprobe-static', 'bin', 'win32', 'x64', 'ffprobe.exe');
  const unpacked = archived.replace('app.asar', 'app.asar.unpacked');
  fs.mkdirSync(path.dirname(unpacked), { recursive: true });
  fs.writeFileSync(unpacked, 'test');
  try { assert.equal(resolveUnpackedBinary(archived), unpacked); }
  finally { fs.rmSync(folder, { recursive: true, force: true }); }
});

test('medya ikilileri bulunmadığında başlangıç kontrolü açık yol gösterir', () => {
  const status = getMediaToolStatus({ ffmpegPath: '', ffprobePath: '' });
  assert.equal(status.ffmpeg.exists, false);
  assert.equal(status.ffprobe.exists, false);
  assert.throws(() => assertMediaTools({ ffmpegPath: '', ffprobePath: '' }), error => {
    assert.ok(error instanceof MediaToolError);
    assert.match(error.message, /ffmpeg: yol belirtilmedi/);
    assert.match(error.message, /ffprobe: yol belirtilmedi/);
    return true;
  });
});

test('ffmpeg ve ffprobe yolları yalnızca mevcut dosyalarsa geçerlidir', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'nur-media-tools-'));
  const ffmpeg = path.join(folder, 'ffmpeg.exe');
  const ffprobe = path.join(folder, 'ffprobe.exe');
  fs.writeFileSync(ffmpeg, 'test');
  fs.writeFileSync(ffprobe, 'test');
  try {
    assert.deepEqual(assertMediaTools({ ffmpegPath: ffmpeg, ffprobePath: ffprobe }), {
      ffmpeg: { name: 'ffmpeg', path: ffmpeg, exists: true },
      ffprobe: { name: 'ffprobe', path: ffprobe, exists: true },
    });
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});
