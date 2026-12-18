const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { readQuotaDetails, quotaMessage, countdown } = require('./gemini-quota.cjs');
function buildTtsRequest({ text, model, voice, style }) {
  return {
    contents: [{
      role: 'user',
      parts: [{ text: `## Transcript:\n${String(text || '')}`, speechMetadata: { style: `Style: ${String(style || '')}` } }],
    }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: String(voice || 'Neno') } } },
    },
  };
}
function wavBytes(buffer) { return buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WAVE'; }
function pcmDescription(mimeType) {
  const mime = String(mimeType || '').toLowerCase();
  if (!mime.startsWith('audio/')) throw new Error('Gemini ses biçimi tanınmadı; sesi yeniden üretin.');
  const rate = Number(mime.match(/(?:rate|sample-rate)\s*=\s*(\d+)/)?.[1] || 24000);
  const channels = Number(mime.match(/channels?\s*=\s*(\d+)/)?.[1] || 1);
  if (!Number.isInteger(rate) || rate < 8000 || rate > 192000 || !Number.isInteger(channels) || channels < 1 || channels > 2) {
    throw new Error('Gemini ses örnekleme bilgisi desteklenmiyor.');
  }
  if (mime.includes('pcm') || mime.includes('l16') || mime.includes('linear16')) return { format: mime.includes('l16') ? 's16be' : 's16le', rate, channels };
  throw new Error(`Gemini ses biçimi desteklenmiyor (${mimeType}). WAV veya 16-bit PCM bekleniyordu.`);
}
function runFfmpeg(ffmpegPath, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', data => { stderr += data.toString(); if (stderr.length > 6000) stderr = stderr.slice(-4000); });
    child.once('error', error => reject(new Error(`FFmpeg ile WAV dönüştürülemedi: ${error.message}`)));
    child.once('close', code => code === 0 ? resolve() : reject(new Error(`FFmpeg WAV dönüşümü başarısız oldu (kod ${code}): ${stderr.slice(-1200)}`)));
  });
}
async function convertAudioResponse({ audioBuffer, mimeType, outputPath, ffmpegPath, tempRoot = os.tmpdir() }) {
  if (!audioBuffer?.length) throw new Error('Gemini boş ses döndürdü; yeniden deneyin.');
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  if (wavBytes(audioBuffer)) {
    fs.writeFileSync(outputPath, audioBuffer);
    return outputPath;
  }
  const raw = pcmDescription(mimeType);
  if (audioBuffer.length < 2 || audioBuffer.length % 2 !== 0) throw new Error('Gemini PCM verisi 16-bit örnek boyutuyla eşleşmedi.');
  const tempDir = fs.mkdtempSync(path.join(tempRoot, 'nur-gemini-pcm-'));
  const rawPath = path.join(tempDir, 'ses.pcm');
  try {
    fs.writeFileSync(rawPath, audioBuffer);
    await runFfmpeg(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-y', '-f', raw.format, '-ar', String(raw.rate), '-ac', String(raw.channels), '-i', rawPath, '-c:a', 'pcm_s16le', outputPath]);
    return outputPath;
  } finally { fs.rmSync(tempDir, { recursive: true, force: true }); }
}
function extractAudio(response) {
  const parts = response?.candidates?.flatMap(candidate => candidate.content?.parts || []) || [];
  const audio = parts.find(part => part.inlineData?.data && String(part.inlineData.mimeType || '').startsWith('audio/'))?.inlineData;
  if (!audio) throw new Error('Gemini TTS ses üretmedi. Modeli, sesi ve API erişimini kontrol edin.');
  return { audioBuffer: Buffer.from(audio.data, 'base64'), mimeType: audio.mimeType };
}
function cacheFilename({ text, model, voice, style }) {
  return `${crypto.createHash('sha256').update(JSON.stringify([String(text), String(model), String(voice), String(style)])).digest('hex')}.wav`;
}
async function generateGeminiSpeech({ text, model, voice, style, apiKey, cacheDirectory, ffmpegPath, fetchImpl = fetch, wait = ms => new Promise(resolve => setTimeout(resolve, ms)), onProgress = () => {}, signalFactory = () => AbortSignal.timeout(120000) }) {
  const transcript = String(text || '');
  if (!transcript.trim()) throw new Error('Seslendirilecek metin boş.');
  if (!apiKey) throw new Error('Gemini API anahtarı girilmemiş. Açıklama botuyla ortak anahtarı Ayarlar bölümüne girin.');
  const cachePath = path.join(cacheDirectory, cacheFilename({ text: transcript, model, voice, style }));
  if (fs.existsSync(cachePath) && fs.statSync(cachePath).size > 44) return { audioPath: cachePath, cacheHit: true };
  fs.mkdirSync(cacheDirectory, { recursive: true });
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  let delay = 900;
  let lastNetworkError;
  for (let attempt = 0; attempt < 4; attempt++) {
    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(buildTtsRequest({ text: transcript, model, voice, style })),
        signal: signalFactory(),
      });
    } catch {
      lastNetworkError = true;
      if (attempt < 3) { await wait(delay); delay *= 2; continue; }
      throw new Error('Gemini TTS ağına bağlanılamadı. İnternet bağlantısını kontrol edip yeniden deneyin.');
    }
    if (response.status === 429) {
      let body = {}; try { body = await response.json(); } catch {}
      const details = readQuotaDetails(body, response.headers?.get?.('retry-after'));
      const message = quotaMessage({ model, details, apiKey });
      if (details.daily || attempt >= 3) throw new Error(details.daily ? message : message.replace('; otomatik yeniden denenecek.', '; yeniden deneyin.'));
      await countdown(details.retryDelaySeconds || [5, 15, 30][attempt] || 30, { wait, onProgress, message });
      continue;
    }
    if (response.status >= 500) {
      if (attempt < 3) { await wait(delay); delay *= 2; continue; }
      throw new Error(`Gemini TTS geçici sunucu hatası (${response.status}). Biraz bekleyip yeniden deneyin.`);
    }
    if (!response.ok) {
      if (response.status === 400 || response.status === 404) throw new Error('Gemini TTS isteği reddedildi. Model adı, v1beta desteği ve ses adını kontrol edin.');
      if (response.status === 401 || response.status === 403) throw new Error('Gemini API anahtarı geçersiz veya TTS erişimi kapalı. Anahtar ve Google AI Studio erişimini kontrol edin.');
      throw new Error(`Gemini TTS isteği başarısız oldu (HTTP ${response.status}).`);
    }
    let json;
    try { json = await response.json(); }
    catch { throw new Error('Gemini yanıtı okunamadı. Biraz bekleyip yeniden deneyin.'); }
    const audio = extractAudio(json);
    await convertAudioResponse({ ...audio, outputPath: cachePath, ffmpegPath });
    return { audioPath: cachePath, cacheHit: false };
  }
  if (lastNetworkError) throw new Error('Gemini TTS ağına bağlanılamadı. İnternet bağlantısını kontrol edip yeniden deneyin.');
  throw new Error('Gemini TTS isteği tamamlanamadı. Biraz bekleyip yeniden deneyin.');
}
module.exports = { buildTtsRequest, wavBytes, pcmDescription, convertAudioResponse, extractAudio, cacheFilename, generateGeminiSpeech };
