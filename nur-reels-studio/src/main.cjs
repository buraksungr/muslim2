const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { parse } = require('csv-parse/sync');
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');
const { createCanvas } = require('@napi-rs/canvas');
const { probeDuration, createVideo, makePreview, makePreviewImage, assertMediaTools, MediaToolError } = require('./media.cjs');
const { inspectMediaFile } = require('./media-formats.cjs');
const { scanMediaFolder } = require('./media-catalog.cjs');
const { chooseMediaPath } = require('./media-selection.js');

let win;
let storedSettings = {};
let currentCancel;
let defaultFoldersError = '';
let mediaToolsError = '';

const voices = [
  { id: 'tr-TR-AhmetNeural', name: 'Ahmet (erkek)' },
  { id: 'tr-TR-EmelNeural', name: 'Emel (kadın)' },
];

function settingsPath() { return path.join(app.getPath('userData'), 'ayarlar.json'); }
function readSettings() {
  try {
    const data = JSON.parse(fs.readFileSync(settingsPath(), 'utf8'));
    const { encryptedKey, ...plainSettings } = data;
    storedSettings = { ...plainSettings, geminiKey: encryptedKey && safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(encryptedKey, 'base64')) : '' };
    if (storedSettings.wallpaperFolder && path.resolve(storedSettings.wallpaperFolder).toLowerCase() === path.resolve(assetDirectory('wallpapers')).toLowerCase()) delete storedSettings.wallpaperFolder;
  } catch { storedSettings = {}; }
}
function assetDirectory(name) {
  const root = app.isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked') : app.getAppPath();
  return path.join(root, 'assets', name);
}
function documentsDirectory(name) { return path.join(app.getPath('documents'), 'Nur Reels Studio', name); }
function ensureDefaultFolders() {
  for (const folder of ['wallpapers', 'music', 'output']) fs.mkdirSync(documentsDirectory(folder), { recursive: true });
  const seedMarker = path.join(app.getPath('userData'), 'varsayilan-medya-kopyalandi.json');
  if (fs.existsSync(seedMarker)) return;
  const assetTypes = {
    wallpapers: ['.jpg', '.jpeg', '.jfif', '.png', '.webp', '.avif'],
    music: ['.mp3', '.wav', '.m4a', '.ogg', '.flac'],
  };
  for (const [folder, extensions] of Object.entries(assetTypes)) {
    const bundled = assetDirectory(folder);
    if (!fs.existsSync(bundled)) continue;
    const destinationFolder = documentsDirectory(folder);
    for (const name of fs.readdirSync(bundled).filter(file => extensions.includes(path.extname(file).toLowerCase()))) {
      const destination = path.join(destinationFolder, name);
      if (!fs.existsSync(destination)) fs.copyFileSync(path.join(bundled, name), destination);
    }
  }
  fs.mkdirSync(path.dirname(seedMarker), { recursive: true });
  fs.writeFileSync(seedMarker, JSON.stringify({ version: '0.1.2', copiedAt: new Date().toISOString() }), 'utf8');
}
function publicSettings() {
  const { geminiKey, ...safe } = storedSettings;
  return {
    ...safe,
    defaultWallpaperFolder: documentsDirectory('wallpapers'),
    defaultMusicFolder: documentsDirectory('music'),
    defaultOutputFolder: documentsDirectory('output'),
    defaultFoldersError,
    mediaToolsError,
    hasGeminiKey: Boolean(geminiKey), geminiMask: geminiKey ? '••••••••••••' : '',
  };
}
function saveSettings(next) {
  const { geminiKey, ...plain } = next;
  const oldKey = storedSettings.geminiKey || '';
  const key = typeof geminiKey === 'string' ? geminiKey : oldKey;
  const encryptedKey = key && safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(key).toString('base64') : '';
  if (key && !encryptedKey) throw new Error('Bu sistem güvenli anahtar saklamayı desteklemiyor.');
  storedSettings = { ...storedSettings, ...plain, geminiKey: key };
  const { geminiKey: _removed, ...values } = storedSettings;
  fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
  fs.writeFileSync(settingsPath(), JSON.stringify({ ...values, encryptedKey }, null, 2), { mode: 0o600 });
  return publicSettings();
}

function createWindow() {
  win = new BrowserWindow({
    width: 1520, height: 960, minWidth: 1120, minHeight: 740,
    backgroundColor: '#0b1116', title: 'Nur Reels Studio',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'index.html'));
  win.on('closed', () => { win = null; });
}
function writeSmokeTone(filePath, duration = 1.5, sampleRate = 22050) {
  const samples = Math.floor(duration * sampleRate);
  const data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) {
    const fade = Math.min(1, i / (sampleRate * .05), (samples - i) / (sampleRate * .08));
    const value = Math.round(Math.sin(2 * Math.PI * 440 * i / sampleRate) * .12 * fade * 32767);
    data.writeInt16LE(value, i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + data.length, 4); header.write('WAVE', 8);
  header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22); header.writeUInt32LE(sampleRate, 24); header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(data.length, 40);
  fs.writeFileSync(filePath, Buffer.concat([header, data]));
}
async function runInstalledSmokeTest(outputPath) {
  if (!app.isPackaged) throw new Error('Kurulu paket testi yalnızca paketlenmiş uygulamada çalışır.');
  const tools = assertMediaTools();
  const musicFolder = assetDirectory('music');
  const music = fs.readdirSync(musicFolder).find(file => ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'].includes(path.extname(file).toLowerCase()));
  if (!music) throw new Error('Kurulum paketinde smoke-test için örnek müzik bulunamadı.');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'nur-reels-installed-smoke-'));
  try {
    const wallpaperFolder = path.join(temp, 'Türkçe wallpaper klasörü');
    fs.mkdirSync(wallpaperFolder, { recursive: true });
    for (const [name, color] of [['Türkçe güneş.jpg', '#526f59'], ['İstanbul gecesi.jfif', '#293c67']]) {
      const canvas = createCanvas(720, 1280);
      const context = canvas.getContext('2d');
      context.fillStyle = color; context.fillRect(0, 0, 720, 1280);
      context.fillStyle = '#f5e8c8'; context.font = 'bold 48px Arial'; context.fillText(name, 40, 100);
      fs.writeFileSync(path.join(wallpaperFolder, name), canvas.toBuffer('image/jpeg', 86));
    }
    const catalog = await scanMediaFolder(wallpaperFolder, 'image');
    if (catalog.acceptedCount !== 2) throw new Error(`Türkçe JPG/JFIF örnekleri tanınamadı: ${JSON.stringify(catalog)}`);
    const jpg = catalog.files.find(file => file.name === 'Türkçe güneş.jpg');
    const jfif = catalog.files.find(file => file.name === 'İstanbul gecesi.jfif');
    if (!jpg || !jfif || jpg.format !== 'jpeg' || jfif.format !== 'jpeg') throw new Error('JPG ve JFIF magic-bytes eşleştirmesi başarısız.');
    const fixedJpg = chooseMediaPath({ mode: 'fixed', fixedPath: jpg.path, files: catalog.files }).path;
    const fixedJfif = chooseMediaPath({ mode: 'fixed', fixedPath: jfif.path, files: catalog.files }).path;
    const random = chooseMediaPath({ mode: 'random', files: catalog.files, previous: jpg.path, random: () => 0 }).path;
    const csvValue = chooseMediaPath({ mode: 'csv', rowPath: jfif.path, files: catalog.files }).path;
    const outputVariant = suffix => path.join(path.dirname(outputPath), `${path.parse(outputPath).name}-${suffix}${path.extname(outputPath) || '.mp4'}`);
    const scenarios = [
      { mode: 'fixed', wallpaperPath: fixedJpg, outputPath, wallpaperName: path.basename(fixedJpg) },
      { mode: 'fixed', wallpaperPath: fixedJfif, outputPath: outputVariant('fixed-jfif'), wallpaperName: path.basename(fixedJfif) },
      { mode: 'random', wallpaperPath: random, outputPath: outputVariant('random'), wallpaperName: path.basename(random) },
      { mode: 'csv', wallpaperPath: csvValue, outputPath: outputVariant('csv'), wallpaperName: path.basename(csvValue) },
    ];
    if (scenarios[2].wallpaperPath === jpg.path || scenarios[2].wallpaperPath === jfif.path) {
      if (!catalog.files.some(file => file.path === scenarios[2].wallpaperPath)) throw new Error('Rastgele mod klasör dışı bir dosya seçti.');
    } else throw new Error('Rastgele mod desteklenen görsel seçmedi.');
    if (scenarios[3].wallpaperPath !== jfif.path) throw new Error('CSV modu satırdaki JFIF dosyasını seçmedi.');
    const shortTonePath = path.join(temp, 'test-tone-short.wav');
    const thirtySecondTonePath = path.join(temp, 'test-tone-27s.wav');
    writeSmokeTone(shortTonePath, 1.5);
    writeSmokeTone(thirtySecondTonePath, 27);
    const selectedMusic = path.join(musicFolder, music);
    for (let index = 0; index < scenarios.length; index++) {
      const scenario = scenarios[index];
      const audioPath = index === 0 ? thirtySecondTonePath : shortTonePath;
      const renderStartedAt = Date.now();
      const result = await createVideo({
        audioPath, wallpaperPath: scenario.wallpaperPath, musicPath: selectedMusic,
        outputPath: scenario.outputPath, text: `${scenario.mode} · ${scenario.wallpaperName}`, source: 'Kurulu .exe smoke test',
        style: { fontFamily: 'Georgia', fontSize: 48, color: '#fff4dc' }, musicVolume: .12, effectIntensity: .2, echo: .15,
      }, { progress: () => {} }, new Promise(() => {}));
      scenario.renderMs = Date.now() - renderStartedAt;
      scenario.checkedDuration = await probeDuration(scenario.outputPath);
      scenario.videoDuration = result.videoDuration;
    }
    fs.writeFileSync(`${outputPath}.json`, JSON.stringify({
      scenarios, firstRenderMs: scenarios[0].renderMs, checkedDuration: scenarios[0].checkedDuration, videoDuration: scenarios[0].videoDuration, ffmpeg: tools.ffmpeg.path, ffprobe: tools.ffprobe.path,
      recognizedWallpapers: catalog.files.map(file => ({ name: file.name, format: file.format })),
      rejectedCount: catalog.rejectedCount,
    }, null, 2));
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
app.whenReady().then(async () => {
  readSettings();
  try { ensureDefaultFolders(); } catch (error) { defaultFoldersError = `Belgeler altındaki varsayılan klasörler oluşturulamadı: ${error.message}`; }
  try { assertMediaTools(); } catch (error) { mediaToolsError = error.message; }
  const smokeOutput = process.env.NUR_REELS_SMOKE_OUTPUT;
  if (smokeOutput) {
    try {
      await runInstalledSmokeTest(smokeOutput);
      app.exit(0);
    } catch (error) {
      try { fs.writeFileSync(`${smokeOutput}.error.txt`, error.stack || error.message, 'utf8'); } catch {}
      console.error(error);
      app.exit(1);
    }
    return;
  }
  createWindow();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

ipcMain.handle('settings:get', () => publicSettings());
ipcMain.handle('settings:save', (_e, payload) => saveSettings(payload));
ipcMain.handle('settings:clear-key', () => saveSettings({ ...storedSettings, geminiKey: '' }));
ipcMain.handle('pick:files', async (_e, opts) => {
  const result = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: opts?.filters || [] });
  return result.canceled ? null : result.filePaths[0];
});
ipcMain.handle('pick:directory', async () => {
  const result = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
  return result.canceled ? null : result.filePaths[0];
});
ipcMain.handle('content:load', async (_e, filePath) => {
  try {
    const ext = path.extname(filePath).toLowerCase();
    let rows;
    if (ext === '.xlsx') {
      const { readSheet } = await import('read-excel-file/node');
      const sheet = await readSheet(filePath);
      const headers = (sheet[0] || []).map(value => String(value ?? '').trim().toLocaleLowerCase('tr-TR'));
      rows = sheet.slice(1).filter(row => row.some(value => value !== null && value !== undefined && value !== '')).map(row => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? ''])));
    } else if (ext === '.xls') {
      throw new Error('Eski .xls biçimi desteklenmiyor. Dosyayı .xlsx veya CSV olarak kaydedin.');
    } else {
      rows = parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''), { columns: true, skip_empty_lines: true, bom: true, delimiter: ext === '.tsv' ? '\t' : ',' });
    }
    const normalized = rows.map((r, i) => {
      const tur = String(r.tur || '').trim().toLowerCase();
      if (!['ayet', 'hadis', 'soz', 'söz'].includes(tur)) throw new Error(`${i + 2}. satırdaki tur alanı ayet, hadis veya soz olmalı.`);
      if (!String(r.metin_tr || '').trim() || !String(r.kaynak || '').trim()) throw new Error(`${i + 2}. satırda metin_tr ve kaynak boş olamaz.`);
      return { tur: tur === 'söz' ? 'soz' : tur, metin_tr: String(r.metin_tr), kaynak: String(r.kaynak), wallpaper: String(r.wallpaper || ''), muzik: String(r.muzik || ''), id: i };
    });
    return { rows: normalized, filePath };
  } catch (error) { throw new Error(`İçerik dosyası okunamadı: ${error.message}`); }
});
ipcMain.handle('audio:tts', async (_e, { text, voiceId, outputDir }) => {
  if (!text?.trim()) throw new Error('Seslendirilecek metin boş.');
  const dir = outputDir || fs.mkdtempSync(path.join(os.tmpdir(), 'nur-reels-'));
  fs.mkdirSync(dir, { recursive: true });
  const audioPath = path.join(dir, 'seslendirme.mp3');
  const chunks = [];
  const metadata = [];
  try {
    const tts = new MsEdgeTTS({ connectionTimeoutMs: 12000, synthesisTimeoutMs: 90000 });
    const format = OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3;
    await tts.setMetadata(voiceId || voices[0].id, format, { wordBoundaryEnabled: true, sentenceBoundaryEnabled: true });
    const ssmlSafeText = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const { audioStream, metadataStream } = tts.toStream(ssmlSafeText);
    audioStream.on('data', chunk => chunks.push(chunk));
    if (metadataStream) metadataStream.on('data', data => {
      try { const raw = Buffer.isBuffer(data) ? data.toString('utf8') : data; const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw; metadata.push(...(parsed.Metadata || [parsed])); } catch {}
    });
    await new Promise((resolve, reject) => {
      audioStream.on('end', resolve);
      audioStream.on('error', reject);
      metadataStream?.on('error', () => {});
    });
    fs.writeFileSync(audioPath, Buffer.concat(chunks));
  } catch (error) {
    if (error instanceof MediaToolError) throw error;
    throw new Error(`Edge-TTS ile ses üretilemedi. İnternet bağlantısını ve Edge-TTS hizmetini kontrol edin. Ayrıntı: ${error.message}`);
  }
  const duration = await probeDuration(audioPath);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('Edge-TTS ses dosyasının süresi okunamadı.');
  let boundaries = metadata.flatMap(item => {
    const d = item.Data || item.data || {};
    const type = item.Type || item.type || '';
    const txt = d.text?.Text || d.text || d.Text || '';
    if (!/WordBoundary|SentenceBoundary/i.test(type)) return [];
    return [{ text: String(txt), start: Number(d.Offset || 0) / 1e7, duration: Number(d.Duration || 0) / 1e7, type }];
  });
  const timingMode = boundaries.some(x => /WordBoundary/i.test(x.type)) ? 'kelime' : boundaries.length ? 'cümle' : 'tahmini';
  if (!boundaries.length) {
    const words = text.trim().split(/\s+/).filter(Boolean);
    const totalCharacters = words.reduce((sum, word) => sum + Math.max(1, word.length), 0);
    let cursor = 0;
    boundaries = words.map(word => {
      const span = duration * Math.max(1, word.length) / Math.max(1, totalCharacters);
      const entry = { text: word, start: cursor, duration: span, type: 'EstimatedWordBoundary' };
      cursor += span;
      return entry;
    });
  }
  return { audioPath, duration, boundaries, timingMode };
});
ipcMain.handle('audio:measure', async (_e, audioPath) => ({ duration: await probeDuration(audioPath) }));
ipcMain.handle('preview:make', async (_e, payload) => makePreview(payload));
ipcMain.handle('preview:image', async (_e, filePath) => makePreviewImage(filePath));
ipcMain.handle('media:scan', async (_e, { folder, kind }) => scanMediaFolder(folder, kind));
ipcMain.handle('media:classify', (_e, { filePath, kind }) => inspectMediaFile(filePath, kind));
ipcMain.handle('render:cancel', () => { if (currentCancel) currentCancel(); return true; });
ipcMain.handle('render:video', async (event, payload) => {
  if (currentCancel) throw new Error('Başka bir video zaten işleniyor.');
  const sendProgress = (percent, message) => { if (!event.sender.isDestroyed()) event.sender.send('render:progress', { percent, message }); };
  let cancel;
  const cancelPromise = new Promise(resolve => { cancel = resolve; });
  currentCancel = cancel;
  try {
    const result = await createVideo(payload, { progress: sendProgress }, cancelPromise);
    return result;
  } finally { currentCancel = null; }
});
ipcMain.handle('captions:generate', async (_e, { item, model }) => {
  const fallback = makeFallbackCaptions(item);
  if (!storedSettings.geminiKey) return { ...fallback, fallback: true, reason: 'Gemini anahtarı girilmedi; şablon açıklamaları kullanıldı.' };
  const modelName = String(model || storedSettings.model || 'gemini-3.8-flash').trim();
  const prompt = `Türkçe sosyal medya açıklama editörüsün. Yalnızca aşağıdaki CSV satırındaki bilgileri kullan. Dini metni veya kaynağı ASLA yeniden yazma, düzeltme veya yeni dini hüküm ekleme. Sade, saygılı, abartısız yaz. JSON olarak instagram, tiktok, youtube alanları üret. Instagram kısa duygusal giriş ve 5-8 hashtag; TikTok çok kısa ve 3-5 hashtag; YouTube Shorts başlık, açıklama ve etiket önerisi içersin. CSV içeriği: ${JSON.stringify({ tur: item.tur, metin_tr: item.metin_tr, kaynak: item.kaynak })}`;
  let wait = 900;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': storedSettings.geminiKey }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.65 } }),
      });
      if (response.status === 429 && attempt < 3) { await new Promise(r => setTimeout(r, wait)); wait *= 2; continue; }
      if (!response.ok) throw new Error(response.status === 429 ? 'Ücretsiz katman isteği sınırına ulaşıldı.' : `Gemini HTTP ${response.status}`);
      const json = await response.json();
      const text = json.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
      const caps = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
      return { instagram: String(caps.instagram || fallback.instagram), tiktok: String(caps.tiktok || fallback.tiktok), youtube: String(caps.youtube || fallback.youtube), fallback: false };
    } catch (error) {
      if (attempt < 3 && /fetch failed|network|429/i.test(error.message)) { await new Promise(r => setTimeout(r, wait)); wait *= 2; continue; }
      return { ...fallback, fallback: true, reason: `Açıklama servisi kullanılamadı (${error.message}); şablon açıklamaları kullanıldı.` };
    }
  }
  return { ...fallback, fallback: true, reason: 'İstek sınırı aşıldı; şablon açıklamaları kullanıldı.' };
});
ipcMain.handle('file:open', async (_e, folder) => { if (folder && fs.existsSync(folder)) await shell.openPath(folder); });
ipcMain.handle('url:open', async (_e, url) => { await shell.openExternal(url); });
ipcMain.handle('file:write', async (_e, { filePath, content }) => { fs.writeFileSync(filePath, content, 'utf8'); return true; });
ipcMain.handle('fs:exists', (_e, p) => Boolean(p && fs.existsSync(p)));
ipcMain.handle('fs:random-asset', async (_e, { folder, ext, previous }) => {
  if (!folder || !fs.existsSync(folder)) return null;
  const allowed = ext || ['.jpg', '.jpeg', '.png', '.webp', '.mp3', '.wav', '.m4a', '.aac', '.ogg'];
  const list = fs.readdirSync(folder).filter(f => allowed.includes(path.extname(f).toLowerCase()));
  if (!list.length) return null;
  const options = list.filter(f => f !== previous);
  return path.join(folder, (options.length ? options : list)[Math.floor(Math.random() * (options.length || list.length))]);
});
ipcMain.handle('app:voices', () => voices);

function makeFallbackCaptions(item) {
  const ref = item.kaynak;
  return {
    instagram: `Bazen bir cümle kalbe iyi gelir.\n\n${item.metin_tr}\n\nKaynak: ${ref}\n\n#ayet #hadis #maneviyat #huzur #güzelSöz`,
    tiktok: `${item.metin_tr}\nKaynak: ${ref}\n#maneviyat #huzur #güzelSöz`,
    youtube: `Başlık: Günün güzel sözü | ${ref}\n\nAçıklama: ${item.metin_tr}\nKaynak: ${ref}\n\nEtiket önerisi: ayet, hadis, maneviyat, huzur`,
  };
}
