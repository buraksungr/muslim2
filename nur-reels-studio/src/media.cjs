const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
function resolveUnpackedBinary(filePath) {
  if (!filePath) return filePath;
  return filePath.replace(/\.asar([\\/])/i, '.asar.unpacked$1');
}
const ffmpeg = resolveUnpackedBinary(require('ffmpeg-static'));
const ffprobe = resolveUnpackedBinary(process.env.FFPROBE_BIN || require('ffprobe-static').path);
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { inspectMediaFile } = require('./media-formats.cjs');
const { buildAudioFilterGraph } = require('./audio-filters.cjs');

class MediaToolError extends Error {
  constructor(message) { super(message); this.name = 'MediaToolError'; this.code = 'MEDIA_TOOL_ERROR'; }
}
function getMediaToolStatus(paths = { ffmpegPath: ffmpeg, ffprobePath: ffprobe }) {
  const describe = (name, executable) => {
    let exists = false;
    try { exists = Boolean(executable && fs.statSync(executable).isFile()); } catch {}
    return { name, path: executable || '', exists };
  };
  return { ffmpeg: describe('ffmpeg', paths.ffmpegPath), ffprobe: describe('ffprobe', paths.ffprobePath) };
}
function assertMediaTools(paths) {
  const status = getMediaToolStatus(paths);
  const missing = Object.values(status).filter(tool => !tool.exists);
  if (missing.length) {
    const details = missing.map(tool => `${tool.name}: ${tool.path || 'yol belirtilmedi'}`).join('; ');
    throw new MediaToolError(`Gerekli medya aracı bulunamadı: ${details}. Kurulum paketi eksik veya bozuk; uygulamayı yeniden kurun.`);
  }
  return status;
}
const { makeTextLayer, makeEffectFrame } = require('./canvas-render.cjs');

async function probeDuration(file) {
  if (!file || !fs.existsSync(file)) throw new Error('Ses/video dosyası bulunamadı.');
  if (!getMediaToolStatus().ffprobe.exists) {
    throw new MediaToolError(`ffprobe bulunamadı: ${ffprobe || 'yol belirtilmedi'}. ffprobe-static/bin ikilisi kurulum paketinde eksik; uygulamayı yeniden kurun.`);
  }
  return new Promise((resolve, reject) => {
    const child = spawn(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file], { windowsHide: true });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', b => stdout += b.toString());
    child.stderr.on('data', b => stderr += b.toString());
    child.on('error', error => reject(new MediaToolError(`ffprobe çalıştırılamadı (${ffprobe}): ${error.message}`)));
    child.on('close', code => {
      const duration = Number(stdout.trim());
      if (code !== 0 || !Number.isFinite(duration) || duration <= 0) return reject(new Error(`ffprobe süreyi okuyamadı (kod ${code}): ${stderr.slice(-500)}`));
      resolve(duration);
    });
  });
}

async function makePreview(payload) {
  return { wallpaper: payload.wallpaper || '', text: payload.text || '', source: payload.source || '', duration: payload.duration || 0 };
}

async function makePreviewImage(filePath) {
  if (!filePath || !fs.existsSync(filePath)) throw new Error('Wallpaper dosyası bulunamadı.');
  const media = inspectMediaFile(filePath, 'image');
  if (!media.supported) throw new Error(media.reason || 'Wallpaper dosyası bulunamadı veya biçimi desteklenmiyor.');
  try {
    const image = await loadImage(filePath);
    const scale = Math.min(720 / image.width, 1280 / image.height, 1);
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const canvas = createCanvas(width, height);
    canvas.getContext('2d').drawImage(image, 0, 0, width, height);
    return `data:image/jpeg;base64,${canvas.toBuffer('image/jpeg', 82).toString('base64')}`;
  } catch (error) {
    throw new Error(`Wallpaper önizlemesi oluşturulamadı: ${error.message}`);
  }
}


function runFfmpegCapture(args, maxBytes = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks = []; let size = 0; let stderr = '';
    child.stdout.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) { child.kill('SIGTERM'); reject(new Error('Ses dalga biçimi beklenenden büyük.')); return; }
      chunks.push(chunk);
    });
    child.stderr.on('data', chunk => { stderr += chunk.toString(); if (stderr.length > 4000) stderr = stderr.slice(-2500); });
    child.once('error', error => reject(new MediaToolError(`ffmpeg çalıştırılamadı (${ffmpeg}): ${error.message}`)));
    child.once('close', code => code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(`FFmpeg ses işlemi başarısız oldu (kod ${code}): ${stderr.slice(-1000)}`)));
  });
}
async function readAudioWaveform(filePath) {
  if (!filePath || !fs.existsSync(filePath)) throw new Error('Dalga biçimi için ses dosyası bulunamadı.');
  const bytes = await runFfmpegCapture(['-hide_banner', '-loglevel', 'error', '-i', filePath, '-vn', '-ac', '1', '-ar', '100', '-f', 's16le', 'pipe:1'], 8 * 1024 * 1024);
  if (bytes.length < 4) throw new Error('Ses dalga biçimi oluşturulamadı.');
  return { samples: bytes.toString('base64'), sampleRate: 100, sampleCount: Math.floor(bytes.length / 2) };
}
async function createAudioPreview(payload) {
  const audioPath = payload.audioPath;
  if (!audioPath || !fs.existsSync(audioPath)) throw new Error('Önizleme için ses dosyası bulunamadı.');
  const fullDuration = await probeDuration(audioPath);
  const trimStart = Math.max(0, Math.min(fullDuration, Number(payload.trimStart) || 0));
  const trimEnd = Math.max(trimStart, Math.min(fullDuration, Number(payload.trimEnd) || fullDuration));
  const voiceDuration = trimEnd - trimStart;
  if (voiceDuration <= 0) throw new Error('Dinleme aralığı boş. Başlangıç ve bitiş saniyelerini kontrol edin.');
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nur-reels-eko-onizleme-'));
  const outputPath = path.join(tempDir, 'onizleme.wav');
  try {
    const args = ['-hide_banner', '-loglevel', 'error', '-y'];
    if (trimStart > 0) args.push('-ss', trimStart.toFixed(3));
    args.push('-i', audioPath);
    if (payload.withMusic && payload.musicPath && fs.existsSync(payload.musicPath)) {
      args.push('-stream_loop', '-1');
      if (Number(payload.musicStart) > 0) args.push('-ss', Math.max(0, Number(payload.musicStart)).toFixed(3));
      args.push('-i', payload.musicPath);
    } else args.push('-f', 'lavfi', '-t', voiceDuration.toFixed(3), '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
    const filter = buildAudioFilterGraph({
      voiceInput: 0, musicInput: 1, voiceDuration, duration: voiceDuration, head: 0,
      echo: payload.echoEnabled ? payload.echo : 0, musicVolume: payload.musicVolume,
    });
    args.push('-filter_complex', filter, '-map', '[a]', '-t', voiceDuration.toFixed(3), '-vn', '-c:a', 'pcm_s16le', '-ar', '24000', '-ac', '1', outputPath);
    await runFfmpegCapture(args, 1);
    return { filePath: outputPath, duration: voiceDuration, tempDirectory: tempDir };
  } catch (error) {
    fs.rmSync(tempDir, { recursive: true, force: true });
    throw error;
  }
}
function removePreviewDirectory(directory) {
  if (!directory || !path.basename(directory).startsWith('nur-reels-eko-onizleme-')) return false;
  fs.rmSync(directory, { recursive: true, force: true });
  return true;
}

async function createVideo(payload, renderer, cancelPromise) {
    assertMediaTools();
    const { audioPath, wallpaperPath, musicPath, outputPath } = payload;
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nur-reels-render-'));
    let child;
    try {
      for (const [name, file] of [['Ses', audioPath], ['Duvar kâğıdı', wallpaperPath]]) {
        if (!file || !fs.existsSync(file)) throw new Error(`${name} dosyası bulunamadı. Dosya seçimini kontrol edin.`);
      }
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      const sourceVoiceDuration = await probeDuration(audioPath);
      const trimStart = Math.max(0, Math.min(sourceVoiceDuration, Number(payload.trimStart) || 0));
      const requestedEnd = Number(payload.trimEnd);
      const trimEnd = Number.isFinite(requestedEnd) && requestedEnd > trimStart ? Math.min(sourceVoiceDuration, requestedEnd) : sourceVoiceDuration;
      const voiceDuration = trimEnd - trimStart;
      if (voiceDuration <= 0) throw new Error('Ses kırpma aralığı boş. Başlangıç ve bitiş saniyelerini kontrol edin.');
      const head = 1;
      const tail = 2;
      const duration = head + voiceDuration + tail;
      const frameCount = Math.ceil(duration * 30);
      const loopSeconds = 8;
      const effectFps = 15;
      const effectFrameCount = loopSeconds * effectFps;
      const effectIntensity = Number(payload.effectIntensity ?? .65);

      renderer.progress(2, 'Yazı katmanı hazırlanıyor…');
      fs.writeFileSync(path.join(tempDir, 'caption.png'), makeTextLayer({ title: payload.title, subtitle: payload.subtitle || payload.source, text: payload.text, style: payload.style || {} }));
      for (let i = 0; i < effectFrameCount; i++) {
        const png = makeEffectFrame(i / effectFps, effectIntensity, 540, 960);
        fs.writeFileSync(path.join(tempDir, `effect-${String(i).padStart(4, '0')}.png`), png);
        if ((i + 1) % 15 === 0 || i + 1 === effectFrameCount) renderer.progress(2 + Math.round(((i + 1) / effectFrameCount) * 8), `Huzurlu efekt döngüsü hazırlanıyor: ${i + 1}/${effectFrameCount}`);
      }

      const args = [
        '-hide_banner', '-loglevel', 'error', '-nostats', '-progress', 'pipe:2', '-y',
        '-loop', '1', '-framerate', '30', '-i', wallpaperPath,
        '-start_number', '0', '-framerate', String(effectFps), '-stream_loop', '-1', '-i', path.join(tempDir, 'effect-%04d.png'),
        '-loop', '1', '-framerate', '30', '-i', path.join(tempDir, 'caption.png'),
      ];
      if (trimStart > 0) args.push('-ss', trimStart.toFixed(3));
      args.push('-i', audioPath);
      if (musicPath && fs.existsSync(musicPath)) {
        args.push('-stream_loop', '-1');
        if (Number(payload.musicStart) > 0) args.push('-ss', Math.max(0, Number(payload.musicStart)).toFixed(3));
        args.push('-i', musicPath);
      } else args.push('-f', 'lavfi', '-t', String(duration), '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');

      const zoom = Math.max(1.03, Math.min(1.05, effectIntensity * .02 + 1.03));
      const zoomStep = ((zoom - 1) / Math.max(frameCount, 1)).toFixed(8);
      const textFadeOut = Math.max(head + .8, duration - .4);
      const videoFilters = `[0:v]zoompan=z='min(zoom+${zoomStep},${zoom.toFixed(3)})':d=1:s=1080x1920:fps=30,format=rgba[bg];[1:v]scale=1080:1920:flags=bilinear,fps=30,format=rgba[fx];[bg][fx]overlay=shortest=1:format=auto[scene];[2:v]format=rgba,fade=t=in:st=${head}:d=0.72:alpha=1,fade=t=out:st=${textFadeOut.toFixed(3)}:d=0.4:alpha=1[caption];[scene][caption]overlay=shortest=1:format=auto,format=yuv420p[v]`;
      const audioFilters = buildAudioFilterGraph({ voiceInput: 3, musicInput: 4, voiceDuration, duration, head, echo: payload.echo ?? .42, musicVolume: payload.musicVolume ?? .22 });
      args.push('-filter_complex', `${videoFilters};${audioFilters}`, '-map', '[v]', '-map', '[a]', '-t', duration.toFixed(3), '-r', '30', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '25', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', outputPath);

      child = spawn(ffmpeg, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      let progressText = '';
      let finalProgress = 0;
      const onStderr = chunk => {
        const text = chunk.toString();
        stderr += text;
        if (stderr.length > 18000) stderr = stderr.slice(-11000);
        progressText += text;
        const matches = progressText.match(/out_time_ms=(\d+)/g) || [];
        const latest = matches.length ? Number(matches[matches.length - 1].split('=')[1]) / 1e6 : 0;
        if (latest > 0) {
          const percent = Math.min(94, 10 + Math.floor(latest / duration * 84));
          if (percent > finalProgress) { finalProgress = percent; renderer.progress(percent, `FFmpeg sahneyi birleştiriyor: ${Math.min(100, Math.floor(latest / duration * 100))}%`); }
        }
        if (progressText.length > 3000) progressText = progressText.slice(-1500);
      };
      child.stderr.on('data', onStderr);
      const done = new Promise((res, rej) => {
        child.once('error', error => rej(new MediaToolError(`ffmpeg çalıştırılamadı (${ffmpeg}): ${error.message}`)));
        child.once('close', code => code === 0 ? res() : rej(new Error(`FFmpeg video oluşturamadı (kod ${code}). ${stderr.slice(-1400)}`)));
      });
      const cancelled = cancelPromise.then(() => 'cancelled');
      const outcome = await Promise.race([done.then(() => 'done'), cancelled]);
      if (outcome === 'cancelled') {
        if (child.exitCode === null) {
          child.kill('SIGTERM');
          await new Promise(resolveClose => child.once('close', resolveClose));
        }
        throw new Error('İşlem kullanıcı tarafından durduruldu.');
      }
      await done;
      renderer.progress(96, 'Çıktı süresi ffprobe ile doğrulanıyor…');
      const measured = await probeDuration(outputPath);
      if (Math.abs(measured - duration) > .12) throw new Error(`Süre doğrulaması başarısız: hedef ${duration.toFixed(2)} sn, çıktı ${measured.toFixed(2)} sn.`);
      return { outputPath, voiceDuration, trimStart, trimEnd, videoDuration: measured, expectedDuration: duration, syncDifference: Math.abs(measured - duration), frameCount, effectFrameCount, loopSeconds, effectFps, framesPerSecond: 30, width: 1080, height: 1920, audio: 'AAC', video: 'H.264', timingMode: payload.timingMode || ((payload.boundaries || []).some(x => /WordBoundary/i.test(x.type)) ? 'kelime zamanlaması' : (payload.boundaries || []).length ? 'cümle zamanlaması' : 'karakter oranı tahmini') };
    } catch (error) {
      if (child && child.exitCode === null) {
        child.kill('SIGTERM');
        await new Promise(resolveClose => child.once('close', resolveClose));
      }
      throw error;
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
}

module.exports = { probeDuration, createVideo, makePreview, makePreviewImage, readAudioWaveform, createAudioPreview, removePreviewDirectory, MediaToolError, getMediaToolStatus, assertMediaTools, resolveUnpackedBinary };
