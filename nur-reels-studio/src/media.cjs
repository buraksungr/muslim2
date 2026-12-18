const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
function resolveUnpackedBinary(filePath) {
  if (!filePath) return filePath;
  return filePath.replace(/\.asar([\\/])/i, '.asar.unpacked$1');
}
const ffmpeg = resolveUnpackedBinary(require('ffmpeg-static'));
const ffprobe = resolveUnpackedBinary(process.env.FFPROBE_BIN || require('ffprobe-static').path);
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { inspectMediaFile } = require('./media-formats.cjs');
const { buildAudioFilterGraph, buildCrossfadeLoopFilter, clampIntroSeconds, clampMusicIntroSeconds, clampMusicTailSeconds, clampMusicFadeOutSeconds, calculateRenderDuration } = require('./audio-filters.cjs');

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
const { makeTextLayer, makeEffectFrame, drawTextFrame } = require('./canvas-render.cjs');
const { drawMotionBackground, drawParticles, createParticles, DEFAULT_MOTION } = require('./motion.js');
const { normalizeLayout, WIDTH, HEIGHT } = require('./layout.cjs');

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
function runFfmpegFile(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', chunk => { stderr += chunk.toString(); if (stderr.length > 6000) stderr = stderr.slice(-4000); });
    child.once('error', error => reject(new MediaToolError(`ffmpeg çalıştırılamadı (${ffmpeg}): ${error.message}`)));
    child.once('close', code => code === 0 ? resolve() : reject(new Error(`FFmpeg ses dosyası oluşturamadı (kod ${code}): ${stderr.slice(-1400)}`)));
  });
}
async function makeLoopingMusic(musicPath, musicStart, duration, destination) {
  if (!musicPath || !fs.existsSync(musicPath)) return null;
  const sourceDuration = await probeDuration(musicPath);
  const plan = buildCrossfadeLoopFilter({ sourceDuration, startAt: musicStart, targetDuration: duration });
  const start = ((Number(musicStart) || 0) % sourceDuration + sourceDuration) % sourceDuration;
  const firstDuration = sourceDuration - start;
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  if (duration <= firstDuration + .001) {
    await runFfmpegFile(['-hide_banner','-loglevel','error','-y','-ss',start.toFixed(3),'-i',musicPath,'-t',Number(duration).toFixed(3),'-vn','-c:a','pcm_s16le','-ar','44100','-ac','2',destination]);
    return { path: destination, sourceDuration, segments: 1, crossfade: 0 };
  }
  const crossfade = Math.min(plan.crossfade || .12, Math.max(.01, firstDuration * .4), Math.max(.01, sourceDuration * .4));
  let currentPath = path.join(path.dirname(destination), 'music-loop-0.wav');
  await runFfmpegFile(['-hide_banner','-loglevel','error','-y','-ss',start.toFixed(3),'-i',musicPath,'-vn','-c:a','pcm_s16le','-ar','44100','-ac','2',currentPath]);
  let currentDuration = firstDuration;
  let segments = 1;
  while (currentDuration + .001 < duration) {
    const nextDuration = Math.min(Number(duration), currentDuration + sourceDuration - crossfade);
    const nextPath = path.join(path.dirname(destination), `music-loop-${segments}.wav`);
    const filter = `[0:a][1:a]acrossfade=d=${crossfade.toFixed(3)}:c1=tri:c2=tri[musicLoop]`;
    await runFfmpegFile(['-hide_banner','-loglevel','error','-y','-i',currentPath,'-i',musicPath,'-filter_complex',filter,'-map','[musicLoop]','-t',nextDuration.toFixed(3),'-vn','-c:a','pcm_s16le','-ar','44100','-ac','2',nextPath]);
    currentPath = nextPath; currentDuration = nextDuration; segments++;
  }
  if (Math.abs(currentDuration - duration) > .001) {
    await runFfmpegFile(['-hide_banner','-loglevel','error','-y','-i',currentPath,'-t',Number(duration).toFixed(3),'-vn','-c:a','pcm_s16le','-ar','44100','-ac','2',destination]);
  } else fs.copyFileSync(currentPath, destination);
  return { path: destination, sourceDuration, segments, crossfade };
}

async function createAudioPreview(payload) {
  const audioPath = payload.audioPath;
  if (!audioPath || !fs.existsSync(audioPath)) throw new Error('Önizleme için ses dosyası bulunamadı.');
  const fullDuration = await probeDuration(audioPath);
  const trimStart = Math.max(0, Math.min(fullDuration, Number(payload.trimStart) || 0));
  const requestedEnd = Number(payload.trimEnd);
  const trimEnd = Number.isFinite(requestedEnd) && requestedEnd > trimStart ? Math.min(fullDuration, requestedEnd) : fullDuration;
  const voiceDuration = trimEnd - trimStart;
  if (voiceDuration <= 0) throw new Error('Dinleme aralığı boş. Başlangıç ve bitiş saniyelerini kontrol edin.');
  const head = clampIntroSeconds(payload.introSeconds);
  const musicIntroSeconds = payload.withMusic ? clampMusicIntroSeconds(payload.musicIntroSeconds) : clampMusicIntroSeconds(payload.musicIntroSeconds);
  const musicTailSeconds = clampMusicTailSeconds(payload.musicTailSeconds);
  const duration = calculateRenderDuration({ voiceDuration, head, musicIntroSeconds, musicTailSeconds });
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nur-reels-eko-onizleme-'));
  const outputPath = path.join(tempDir, 'onizleme.wav');
  try {
    const args = ['-hide_banner', '-loglevel', 'error', '-y'];
    if (trimStart > 0) args.push('-ss', trimStart.toFixed(3));
    args.push('-i', audioPath);
    const loopedMusic = payload.withMusic && payload.musicPath && fs.existsSync(payload.musicPath)
      ? await makeLoopingMusic(payload.musicPath, payload.musicStart, duration, path.join(tempDir, 'music-loop.wav')) : null;
    if (loopedMusic) args.push('-i', loopedMusic.path);
    else args.push('-f', 'lavfi', '-t', duration.toFixed(3), '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
    const filter = buildAudioFilterGraph({
      voiceInput: 0, musicInput: 1, voiceDuration, duration, head, musicIntroSeconds,
      echo: payload.echoEnabled ? payload.echo : 0, musicVolume: loopedMusic ? payload.musicVolume : 0,
      musicFadeOutSeconds: payload.musicFadeOutSeconds, fadeSeconds: .04,
    });
    args.push('-filter_complex', filter, '-map', '[a]', '-t', duration.toFixed(3), '-vn', '-c:a', 'pcm_s16le', '-ar', '44100', '-ac', '2', outputPath);
    await runFfmpegFile(args);
    return { filePath: outputPath, duration, tempDirectory: tempDir, loop: loopedMusic };
  } catch (error) {
    fs.rmSync(tempDir, { recursive: true, force: true });
    throw error;
  }
}

async function probeMediaStreams(filePath) {
  return new Promise((resolve, reject) => {
    const args = ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,duration,sample_rate:format=duration', '-of', 'json', filePath];
    const child = spawn(ffprobe, args, { windowsHide: true });
    let stdout = '', stderr = '';
    child.stdout.on('data', data => { stdout += data.toString(); });
    child.stderr.on('data', data => { stderr += data.toString(); });
    child.once('error', error => reject(new MediaToolError(`ffprobe akış süresini okuyamadı: ${error.message}`)));
    child.once('close', code => {
      if (code !== 0) return reject(new Error(`ffprobe akış sorgusu başarısız (kod ${code}): ${stderr.slice(-700)}`));
      try { resolve(JSON.parse(stdout)); } catch (error) { reject(new Error(`ffprobe JSON okunamadı: ${error.message}`)); }
    });
  });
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
  const startedAt = process.hrtime.bigint();
  const cpuStarted = process.cpuUsage();
  try {
    for (const [name, file] of [['Ses', audioPath], ['Duvar kâğıdı', wallpaperPath]]) {
      if (!file || !fs.existsSync(file)) throw new Error(`${name} dosyası bulunamadı. Dosya seçimini kontrol edin.`);
    }
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    const sourceVoiceDuration = await probeDuration(audioPath);
    const sourceStreams = await probeMediaStreams(audioPath);
    const voiceSampleRate = Number((sourceStreams.streams || []).find(stream => stream.codec_type === 'audio')?.sample_rate) || 44100;
    const trimStart = Math.max(0, Math.min(sourceVoiceDuration, Number(payload.trimStart) || 0));
    const requestedEnd = Number(payload.trimEnd);
    const trimEnd = Number.isFinite(requestedEnd) && requestedEnd > trimStart ? Math.min(sourceVoiceDuration, requestedEnd) : sourceVoiceDuration;
    const voiceDuration = trimEnd - trimStart;
    if (voiceDuration <= 0) throw new Error('Ses kırpma aralığı boş. Başlangıç ve bitiş saniyelerini kontrol edin.');
    const head = clampIntroSeconds(payload.introSeconds);
    const musicIntroSeconds = clampMusicIntroSeconds(payload.musicIntroSeconds);
    const musicTailSeconds = clampMusicTailSeconds(payload.musicTailSeconds);
    const musicFadeOutSeconds = clampMusicFadeOutSeconds(payload.musicFadeOutSeconds);
    const duration = calculateRenderDuration({ voiceDuration, head, musicIntroSeconds, musicTailSeconds });
    const framesPerSecond = 30;
    const frameCount = Math.ceil(duration * framesPerSecond);
    const loopSeconds = 8;
    const effectFps = 15;
    const effectFrameCount = loopSeconds * effectFps;
    const effectIntensity = Number(payload.effectIntensity ?? .65);
    const motion = { ...DEFAULT_MOTION, ...(payload.motion || {}) };
    const style = { ...(payload.style || {}), layout: normalizeLayout(payload.style?.layout) };
    const layout = style.layout;
    const motionSeed = `${payload.motionSeed ?? payload.rowNumber ?? 0}:${payload.motionSeedExtra || ''}`;
    renderer.progress(2, 'Metin katmanı ve hareket ayarları hazırlanıyor…');
    const image = await loadImage(wallpaperPath);
    const scene = createCanvas(WIDTH, HEIGHT);
    const ctx = scene.getContext('2d');
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    const particles = motion.enabled && motion.particlesEnabled
      ? createParticles(motion.particleCount, `${motionSeed}:${motion.particleType}:${motion.particleCount}`, layout)
      : [];
    const effectFrames = [];
    for (let i = 0; i < effectFrameCount; i++) {
      effectFrames.push(await loadImage(makeEffectFrame(i / effectFps, effectIntensity, 540, 960)));
      if ((i + 1) % 30 === 0) renderer.progress(2 + Math.round((i + 1) / effectFrameCount * 5), `Işık döngüsü: ${i + 1}/${effectFrameCount}`);
    }
    const args = [
      '-hide_banner', '-loglevel', 'error', '-nostats', '-progress', 'pipe:2', '-y',
      '-f', 'rawvideo', '-pixel_format', 'rgba', '-video_size', `${WIDTH}x${HEIGHT}`, '-framerate', String(framesPerSecond), '-i', 'pipe:0',
    ];
    if (trimStart > 0) args.push('-ss', trimStart.toFixed(3));
    args.push('-i', audioPath);
    const loopedMusic = musicPath && fs.existsSync(musicPath)
      ? await makeLoopingMusic(musicPath, payload.musicStart, duration, path.join(tempDir, 'music-loop.wav')) : null;
    if (loopedMusic) args.push('-i', loopedMusic.path);
    else args.push('-f', 'lavfi', '-t', duration.toFixed(3), '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
    const audioFilters = buildAudioFilterGraph({ voiceInput: 1, musicInput: 2, voiceDuration, duration, head, musicIntroSeconds, echo: payload.echo ?? .42, musicVolume: loopedMusic ? (payload.musicVolume ?? .22) : 0, musicFadeOutSeconds, fadeSeconds: .04, sampleRate: voiceSampleRate });
    const filters = `[0:v]format=yuv420p[v];${audioFilters}`;
    args.push('-filter_complex', filters, '-map', '[v]', '-map', '[a]', '-t', duration.toFixed(3), '-r', String(framesPerSecond), '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '24', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', outputPath);
    child = spawn(ffmpeg, args, { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '', progressText = '', cancelRequested = false;
    const onStderr = chunk => {
      const text = chunk.toString(); stderr += text;
      if (stderr.length > 18000) stderr = stderr.slice(-11000);
      progressText += text;
      const matches = progressText.match(/out_time_ms=(\d+)/g) || [];
      const latest = matches.length ? Number(matches[matches.length - 1].split('=')[1]) / 1e6 : 0;
      if (latest > 0) renderer.progress(Math.min(96, 15 + Math.floor(latest / duration * 80)), `FFmpeg kodluyor: ${Math.min(100, Math.floor(latest / duration * 100))}%`);
      if (progressText.length > 3000) progressText = progressText.slice(-1500);
    };
    child.stderr.on('data', onStderr);
    const done = new Promise((resolve, reject) => {
      child.once('error', error => reject(new MediaToolError(`ffmpeg çalıştırılamadı (${ffmpeg}): ${error.message}`)));
      child.once('close', code => code === 0 ? resolve() : reject(new Error(`FFmpeg video oluşturamadı (kod ${code}). ${stderr.slice(-1400)}`)));
    });
    child.stdin.on('error', error => { if (!cancelRequested) stderr += `\nstdin: ${error.message}`; });
    cancelPromise.then(() => { cancelRequested = true; if (child && child.exitCode === null) child.kill('SIGTERM'); });
    let lastFrameProgress = -1;
    for (let frame = 0; frame < frameCount; frame++) {
      if (cancelRequested) throw new Error('İşlem kullanıcı tarafından durduruldu.');
      const time = frame / framesPerSecond;
      drawMotionBackground(ctx, image, time, duration, motion);
      const effectPosition = ((time % loopSeconds) * effectFps) % effectFrameCount;
      const effectIndex = Math.floor(effectPosition);
      const effectBlend = effectPosition - effectIndex;
      ctx.save(); ctx.globalAlpha = 1 - effectBlend; ctx.drawImage(effectFrames[effectIndex], 0, 0, WIDTH, HEIGHT);
      if (effectBlend > 0) { ctx.globalAlpha = effectBlend; ctx.drawImage(effectFrames[(effectIndex + 1) % effectFrameCount], 0, 0, WIDTH, HEIGHT); }
      ctx.restore();
      drawParticles(ctx, time, duration, motion, layout, motionSeed, particles);
      const textTime = time - head - musicIntroSeconds;
      const fadeIn = Math.min(1, Math.max(0, textTime / .15));
      const fadeOut = Math.min(1, Math.max(0, (duration - time) / .25));
      ctx.save(); ctx.globalAlpha = Math.min(fadeIn, fadeOut);
      drawTextFrame(ctx, { title: payload.title || '', subtitle: payload.subtitle || payload.source || '', text: payload.text || '', style });
      ctx.restore();
      const pixels = ctx.getImageData(0, 0, WIDTH, HEIGHT).data;
      const buffer = Buffer.from(pixels.buffer, pixels.byteOffset, pixels.byteLength);
      if (!child.stdin.write(buffer)) await once(child.stdin, 'drain');
      const pct = Math.floor((frame + 1) / frameCount * 78);
      if (pct >= lastFrameProgress + 5) { lastFrameProgress = pct; renderer.progress(10 + pct, `Canvas hareketli kareleri çiziyor: ${frame + 1}/${frameCount}`); }
    }
    child.stdin.end();
    await done;
    renderer.progress(97, 'MP4 ve ses akışları ffprobe ile doğrulanıyor…');
    const measured = await probeDuration(outputPath);
    const probed = await probeMediaStreams(outputPath);
    const audioStream = (probed.streams || []).find(stream => stream.codec_type === 'audio');
    const audioDuration = Number(audioStream?.duration || probed.format?.duration || 0);
    if (Math.abs(measured - duration) > .12) throw new Error(`Süre doğrulaması başarısız: hedef ${duration.toFixed(2)} sn, çıktı ${measured.toFixed(2)} sn.`);
    const audioDurationDifference = Math.abs(audioDuration - duration);
    const renderMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const cpu = process.cpuUsage(cpuStarted);
    return {
      outputPath, voiceDuration, trimStart, trimEnd, musicIntroSeconds, musicTailSeconds, musicFadeOutSeconds, audioDuration, audioDurationDifference,
      audioDurationWarning: audioDurationDifference > .3 ? `ffprobe ses süresi ${audioDuration.toFixed(2)} sn; hedef ${duration.toFixed(2)} sn ile fark ${audioDurationDifference.toFixed(2)} sn.` : '',
      videoDuration: measured, expectedDuration: duration, syncDifference: Math.abs(measured - duration), frameCount,
      effectFrameCount, loopSeconds, effectFps, framesPerSecond, width: WIDTH, height: HEIGHT, audio: 'AAC', video: 'H.264',
      renderMs, cpuUserMs: cpu.user / 1000, cpuSystemMs: cpu.system / 1000,
      sourceResolution: { width: image.width, height: image.height }, motionSeed: String(motionSeed),
      timingMode: payload.timingMode || ((payload.boundaries || []).some(x => /WordBoundary/i.test(x.type)) ? 'kelime zamanlaması' : (payload.boundaries || []).length ? 'cümle zamanlaması' : 'karakter oranı tahmini'),
    };
  } catch (error) {
    if (child && child.exitCode === null) { child.kill('SIGTERM'); await new Promise(resolveClose => child.once('close', resolveClose)); }
    throw error;
  } finally { fs.rmSync(tempDir, { recursive: true, force: true }); }
}
module.exports = { probeDuration, probeMediaStreams, createVideo, makePreview, makePreviewImage, readAudioWaveform, createAudioPreview, makeLoopingMusic, removePreviewDirectory, MediaToolError, getMediaToolStatus, assertMediaTools, resolveUnpackedBinary };
