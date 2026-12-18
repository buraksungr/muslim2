const test = require('node:test');
const assert = require('node:assert/strict');
const layout = require('../src/layout.cjs');
const { buildTtsRequest, pcmDescription, cacheFilename } = require('../src/gemini-tts.cjs');
const { DEFAULT_INTRO_SECONDS, MAX_INTRO_SECONDS, clampIntroSeconds, calculateRenderDuration, buildCrossfadeLoopFilter, buildAudioFilterGraph } = require('../src/audio-filters.cjs');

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

test('video hedefi ayrı müzik girişi + sakin giriş + ses + ayarlı kuyruktur', () => {
  assert.equal(calculateRenderDuration({ voiceDuration: 7, head: .25, musicIntroSeconds: 0, musicTailSeconds: 3 }), 10.25);
  assert.equal(calculateRenderDuration({ voiceDuration: 7, head: .25, musicIntroSeconds: 2, musicTailSeconds: 3 }), 12.25);
});

test('kısa müzik akışlarını seçilen başlangıca ve örtüşmeli çapraz geçişlere göre döndürür', () => {
  const loop = buildCrossfadeLoopFilter({ sourceDuration: 2, startAt: .5, targetDuration: 11 });
  assert.ok(loop.segments > 2);
  assert.ok(loop.crossfade > 0);
  assert.match(loop.filter, /atrim=start=0\.500:end=2\.000/);
  assert.match(loop.filter, /acrossfade=d=0\.120:c1=tri:c2=tri/);
  assert.match(loop.filter, /atrim=duration=11\.000/);
});

test('eko ve müzikli önizleme/final render aynı zincirde 800 ms sidechain dönüşü ve ayrı müzik girişini kullanır', () => {
  const filter = buildAudioFilterGraph({ voiceInput: 0, musicInput: 1, duration: 8, voiceDuration: 4, head: .25, musicIntroSeconds: .8, musicFadeOutSeconds: 2, echo: .42, musicVolume: .22 });
  assert.match(filter, /aecho=/);
  assert.match(filter, /apad=whole_dur=8\.000/);
  assert.match(filter, /sidechaincompress=.*release=800/);
  assert.match(filter, /amix=inputs=2/);
  assert.match(filter, /afade=t=out:st=6\.000:d=2\.000/);
  assert.ok(filter.includes('adelay=1050|1050'));
});
