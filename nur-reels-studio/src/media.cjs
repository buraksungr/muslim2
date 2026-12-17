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
      const voiceDuration = await probeDuration(audioPath);
      const head = 1;
      const tail = 2;
      const duration = head + voiceDuration + tail;
      const frameCount = Math.ceil(duration * 30);
      const loopSeconds = 8;
      const effectFps = 15;
      const effectFrameCount = loopSeconds * effectFps;
      const effectIntensity = Number(payload.effectIntensity ?? .65);

      renderer.progress(2, 'Yazı katmanı hazırlanıyor…');
      fs.writeFileSync(path.join(tempDir, 'caption.png'), makeTextLayer({ text: payload.text, source: payload.source, style: payload.style || {} }));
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
        '-i', audioPath,
      ];
      if (musicPath && fs.existsSync(musicPath)) args.push('-stream_loop', '-1', '-i', musicPath);
      else args.push('-f', 'lavfi', '-t', String(duration), '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');

      const zoom = Math.max(1.03, Math.min(1.05, effectIntensity * .02 + 1.03));
      const zoomStep = ((zoom - 1) / Math.max(frameCount, 1)).toFixed(8);
      const textFadeOut = Math.max(head + .8, duration - .4);
      const videoFilters = `[0:v]zoompan=z='min(zoom+${zoomStep},${zoom.toFixed(3)})':d=1:s=1080x1920:fps=30,format=rgba[bg];[1:v]scale=1080:1920:flags=bilinear,fps=30,format=rgba[fx];[bg][fx]overlay=shortest=1:format=auto[scene];[2:v]format=rgba,fade=t=in:st=${head}:d=0.72:alpha=1,fade=t=out:st=${textFadeOut.toFixed(3)}:d=0.4:alpha=1[caption];[scene][caption]overlay=shortest=1:format=auto,format=yuv420p[v]`;
      const echo = Math.max(0, Math.min(.85, Number(payload.echo ?? .42)));
      const musicVolume = Math.max(0, Math.min(1, Number(payload.musicVolume ?? .22)));
      const echoFilter = `aecho=0.82:${echo.toFixed(2)}:75|145:0.15|${(echo * .45).toFixed(2)}`;
      const audioFilters = `[3:a]adelay=${head * 1000}|${head * 1000},asplit=2[dry][side];[dry]${echoFilter}[voice];[4:a]volume=${musicVolume.toFixed(2)},afade=t=out:st=${Math.max(0, duration - 2).toFixed(3)}:d=2[music];[music][side]sidechaincompress=threshold=0.01:ratio=8:attack=30:release=700[duck];[voice][duck]amix=inputs=2:duration=longest:dropout_transition=0,atrim=0:${duration.toFixed(3)},asetpts=N/SR/TB[a]`;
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
      return { outputPath, voiceDuration, videoDuration: measured, expectedDuration: duration, syncDifference: Math.abs(measured - duration), frameCount, effectFrameCount, loopSeconds, effectFps, framesPerSecond: 30, width: 1080, height: 1920, audio: 'AAC', video: 'H.264', timingMode: payload.timingMode || ((payload.boundaries || []).some(x => /WordBoundary/i.test(x.type)) ? 'kelime zamanlaması' : (payload.boundaries || []).length ? 'cümle zamanlaması' : 'karakter oranı tahmini') };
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

module.exports = { probeDuration, createVideo, makePreview, makePreviewImage, MediaToolError, getMediaToolStatus, assertMediaTools, resolveUnpackedBinary };
