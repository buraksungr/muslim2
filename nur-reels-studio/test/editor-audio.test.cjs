const test = require('node:test');
const assert = require('node:assert/strict');
const layout = require('../src/layout.cjs');
const { buildTtsRequest, pcmDescription, cacheFilename } = require('../src/gemini-tts.cjs');
const { DEFAULT_INTRO_SECONDS, MAX_INTRO_SECONDS, clampIntroSeconds, buildAudioFilterGraph } = require('../src/audio-filters.cjs');

test('tasarım yerleşimi yüzde bazlıdır ve ok tuşu tam 1 render pikseli taşır', () => {
  const moved = layout.moveLayoutByPixels(layout.DEFAULT_LAYOUT, 'body', 1, -1);
  assert.equal(moved.body.x, layout.DEFAULT_LAYOUT.body.x + 100 / 1080);
  assert.equal(moved.body.y, layout.DEFAULT_LAYOUT.body.y - 100 / 1920);
  const rect = layout.toPixelRect(moved.body);
  assert.equal(rect.x, moved.body.x * 10.8);
});

test('varsayılan sakin giriş 0,25 sn ve ayar 0–0,5 sn aralığında sınırlandırılır', () => {
  assert.equal(DEFAULT_INTRO_SECONDS, .25);
  assert.equal(MAX_INTRO_SECONDS, .5);
  assert.equal(clampIntroSeconds(0), 0);
  assert.equal(clampIntroSeconds(.4), .4);
  assert.equal(clampIntroSeconds(2), .5);
  assert.equal(clampIntroSeconds(-1), 0);
  const content = layout.formatSrt([{ text: 'Merhaba.', start: 0, duration: 1 }], DEFAULT_INTRO_SECONDS);
  assert.match(content, /00:00:00,250 --> 00:00:01,250/);
});

test('Gemini isteği Neno, Transcript ve biçimlendirilmiş stil yönergesini korur', () => {
  const request = buildTtsRequest({ text: 'ç ğ ı İ ö ş ü', model: 'gemini-3.8-flash-tts', voice: 'Neno', style: 'Calm and warm.' });
  assert.equal(request.contents[0].parts[0].text, '## Transcript:\nç ğ ı İ ö ş ü');
  assert.equal(request.contents[0].parts[0].speechMetadata.style, 'Style: Calm and warm.');
  assert.equal(request.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Neno');
});

test('ham PCM varsayılanı 24000 Hz mono 16-bit little-endian ve önbellek anahtarı ayarları içerir', () => {
  assert.deepEqual(pcmDescription('audio/pcm'), { format: 's16le', rate: 24000, channels: 1 });
  assert.equal(pcmDescription('audio/pcm;rate=24000').rate, 24000);
  assert.notEqual(cacheFilename({ text: 'A', model: 'M', voice: 'Neno', style: 'Calm' }), cacheFilename({ text: 'A', model: 'M', voice: 'Other', style: 'Calm' }));
});

test('eko ve müzikli önizleme/final render ortak filtre grafiği üretir', () => {
  const filter = buildAudioFilterGraph({ voiceInput: 0, musicInput: 1, duration: 6, voiceDuration: 4, head: .25, echo: .42, musicVolume: .22 });
  assert.match(filter, /aecho=/);
  assert.match(filter, /apad=pad_len=77175/);
  assert.match(filter, /sidechaincompress=/);
  assert.match(filter, /amix=inputs=2/);
  assert.match(filter, /afade=t=in:st=0/);
  assert.match(filter, /adelay=250\\|250/);
});
