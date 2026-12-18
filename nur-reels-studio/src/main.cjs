const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, Menu, screen } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { parse } = require('csv-parse/sync');
const { createCanvas } = require('@napi-rs/canvas');
const { probeDuration, createVideo, makePreview, makePreviewImage, readAudioWaveform, createAudioPreview, removePreviewDirectory, assertMediaTools, MediaToolError } = require('./media.cjs');
const { generateGeminiSpeech } = require('./gemini-tts.cjs');
const { FONT_DEFINITIONS, registerStudioFonts } = require('./fonts.cjs');
const { DEFAULT_LAYOUT, formatSrt } = require('./layout.cjs');
const { DEFAULT_MOTION, extractSvgPaths } = require('./motion.js');
const { normalizeContentRows } = require('./content-normalize.cjs');
const { inspectMediaFile } = require('./media-formats.cjs');
const { scanMediaFolder } = require('./media-catalog.cjs');
const { chooseMediaPath } = require('./media-selection.js');
const { restoreWindowBounds } = require('./window-state.cjs');
const { requestGeminiCaptions } = require('./gemini-captions.cjs');

let win;
let storedSettings = {};
let currentCancel;
let currentRenderDone = Promise.resolve();
let allowWindowClose = false;
let closePromptOpen = false;
let windowSaveTimer;
let defaultFoldersError = '';
let mediaToolsError = '';
const DEFAULT_TTS_STYLE = 'Calm, soft and reverent. Slow pace, gentle and warm tone, low pitch, like a quiet prayer. Short natural pauses between sentences. No drama, no emphasis, no raised voice. Read the text exactly as written, in Turkish.';

function settingsPath() { return path.join(app.getPath('userData'), 'ayarlar.json'); }
function readSettings() {
  try {
    const data = JSON.parse(fs.readFileSync(settingsPath(), 'utf8'));
    const { encryptedKey, ...plainSettings } = data;
    storedSettings = { ...plainSettings, geminiKey: encryptedKey && safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(encryptedKey, 'base64')) : '' };
    if (storedSettings.wallpaperFolder && path.resolve(storedSettings.wallpaperFolder).toLowerCase() === path.resolve(assetDirectory('wallpapers')).toLowerCase()) delete storedSettings.wallpaperFolder;
    delete storedSettings.voiceId;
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
    layout: { ...DEFAULT_LAYOUT, ...(safe.layout || {}), title: { ...DEFAULT_LAYOUT.title, ...(safe.layout?.title || {}) }, subtitle: { ...DEFAULT_LAYOUT.subtitle, ...(safe.layout?.subtitle || {}) }, body: { ...DEFAULT_LAYOUT.body, ...(safe.layout?.body || {}) } },
    ttsModel: safe.ttsModel || 'gemini-3.8-flash-tts',
    ttsVoice: safe.ttsVoice || 'Neno',
    ttsStyle: safe.ttsStyle || DEFAULT_TTS_STYLE,
    titleFontFamily: safe.titleFontFamily || 'Nur Cormorant Garamond',
    subtitleFontFamily: safe.subtitleFontFamily || 'Nur Lora',
    bodyFontFamily: safe.bodyFontFamily || 'Nur Lora',
    titleFontSize: safe.titleFontSize || 72,
    subtitleFontSize: safe.subtitleFontSize || 30,
    bodyFontSize: safe.bodyFontSize || 60,
    titleColor: safe.titleColor || '#D9B26A',
    subtitleColor: safe.subtitleColor || '#F1E6CD',
    bodyColor: safe.bodyColor || '#FFFFFF',
    titleVisible: safe.titleVisible !== false, subtitleVisible: safe.subtitleVisible !== false, bodyVisible: safe.bodyVisible !== false,
    highlightWord: safe.highlightWord || '', highlightColor: safe.highlightColor || '#D9B26A',
    titleRule: safe.titleRule !== false,
    rowOverrides: safe.rowOverrides || {}, audioTrims: safe.audioTrims || {},
    introSeconds: Math.min(.5, Math.max(0, Number.isFinite(Number(safe.introSeconds)) ? Number(safe.introSeconds) : .25)),
    musicIntroSeconds: Math.min(4, Math.max(0, Number.isFinite(Number(safe.musicIntroSeconds)) ? Number(safe.musicIntroSeconds) : 0)),
    musicTailSeconds: Math.min(15, Math.max(0, Number.isFinite(Number(safe.musicTailSeconds)) ? Number(safe.musicTailSeconds) : 3)),
    musicFadeOutSeconds: Math.min(6, Math.max(0, Number.isFinite(Number(safe.musicFadeOutSeconds)) ? Number(safe.musicFadeOutSeconds) : 2)),
    motion: { ...DEFAULT_MOTION, ...(safe.motion || {}), zoomCenter: { ...DEFAULT_MOTION.zoomCenter, ...(safe.motion?.zoomCenter || {}) } },
    availableFonts: FONT_DEFINITIONS,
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

function windowStatePath() { return path.join(app.getPath('userData'), 'window-state.json'); }
function readWindowState() {
  try { return JSON.parse(fs.readFileSync(windowStatePath(), 'utf8')); } catch { return null; }
}
function persistWindowState() {
  if (!win || win.isDestroyed()) return;
  const bounds = win.getNormalBounds();
  fs.mkdirSync(path.dirname(windowStatePath()), { recursive: true });
  fs.writeFileSync(windowStatePath(), JSON.stringify({ ...bounds, isMaximized: win.isMaximized() }), 'utf8');
}
function scheduleWindowStateSave() {
  clearTimeout(windowSaveTimer);
  windowSaveTimer = setTimeout(persistWindowState, 250);
}
function createWindow() {
  const { isMaximized, ...bounds } = restoreWindowBounds(readWindowState(), screen.getAllDisplays());
  const overlay = process.platform === 'win32'
    ? { color: '#0b1116', symbolColor: '#d4b477', height: 42 }
    : false;
  win = new BrowserWindow({
    ...bounds, minWidth: 1100, minHeight: 700,
    backgroundColor: '#0b1116', title: 'Nur Reels Studio',
    icon: path.join(__dirname, '..', 'assets', 'app-icon.png'),
    ...(overlay ? { titleBarStyle: 'hidden', titleBarOverlay: overlay } : {}),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  if (isMaximized) win.maximize();
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !input.control) return;
    if (input.shift && input.key.toLowerCase() === 'i') { event.preventDefault(); win.webContents.toggleDevTools(); }
    else if (!input.shift && input.key.toLowerCase() === 'r') { event.preventDefault(); win.webContents.reload(); }
  });
  win.on('move', scheduleWindowStateSave); win.on('resize', scheduleWindowStateSave);
  win.on('maximize', scheduleWindowStateSave); win.on('unmaximize', scheduleWindowStateSave);
  win.on('close', event => {
    if (allowWindowClose) { persistWindowState(); return; }
    if (!currentCancel) { persistWindowState(); return; }
    event.preventDefault();
    if (closePromptOpen) return;
    closePromptOpen = true;
    dialog.showMessageBox(win, { type: 'warning', buttons: ['Kapat', 'Devam et'], defaultId: 1, cancelId: 1, message: 'Render sürüyor, kapatılsın mı?' })
      .then(async result => {
        if (result.response === 0) {
          currentCancel?.();
          await currentRenderDone;
          allowWindowClose = true;
          if (win && !win.isDestroyed()) win.close();
        }
      }).finally(() => { closePromptOpen = false; });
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
  const registeredFonts = registerStudioFonts();
  if (registeredFonts.length !== 6) throw new Error(`Kurulumda altı stüdyo yazı tipi bekleniyordu; bulunan: ${registeredFonts.length}`);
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
    const tenSecondTonePath = path.join(temp, 'test-tone-10s.wav');
    const longTonePath = path.join(temp, 'test-tone-37s.wav');
    writeSmokeTone(shortTonePath, 1.5);
    writeSmokeTone(tenSecondTonePath, 10);
    writeSmokeTone(longTonePath, 37);
    const selectedMusic = path.join(musicFolder, music);
    const waveform = await readAudioWaveform(shortTonePath);
    if (Buffer.from(waveform.samples, 'base64').length < 4) throw new Error('Kurulu .exe dalga biçimi örneklerini okuyamadı.');
    const audioPreview = await createAudioPreview({ audioPath: shortTonePath, trimStart: .15, trimEnd: 1.25, echoEnabled: true, echo: .42, withMusic: true, musicPath: selectedMusic, musicStart: .5, musicVolume: .12, introSeconds: .25, musicTailSeconds: 3, musicFadeOutSeconds: 2 });
    const previewDuration = await probeDuration(audioPreview.filePath);
    removePreviewDirectory(audioPreview.tempDirectory);
    if (Math.abs(previewDuration - 4.35) > .15) throw new Error(`Eko önizlemesi 1,1 sn seçime 0,25 sn sakin giriş ve 3 sn müzik kuyruğu eklemedi: ${previewDuration.toFixed(2)} sn`);
    for (let index = 0; index < scenarios.length; index++) {
      const scenario = scenarios[index];
      const audioPath = index === 0 ? longTonePath : index === 1 ? tenSecondTonePath : shortTonePath;
      const renderStartedAt = Date.now();
      const trimStart = index === 0 ? 5 : index === 1 ? 1 : 0;
      const trimEnd = index === 0 ? 12 : index === 1 ? 9 : undefined;
      const style = {
        layout: { ...DEFAULT_LAYOUT, title: { x: 9, y: 7, w: 82, h: 22, align: 'center', valign: 'middle' }, body: { x: 8, y: 34, w: 84, h: 44, align: 'center', valign: 'middle' } },
        titleFontFamily: 'Nur Playfair Display', bodyFontFamily: 'Nur Amiri', titleFontSize: 68, subtitleFontSize: 28, bodyFontSize: 48,
        bodyColor: '#fff4dc', titleRule: true,
      };
      const smokeText = `${scenario.mode} · Türkçe ççğıİöşü`;
      const result = await createVideo({
        audioPath, trimStart, trimEnd, introSeconds: .25, wallpaperPath: scenario.wallpaperPath, musicPath: selectedMusic, musicStart: .5,
        outputPath: scenario.outputPath, title: 'Kurulum testi · Başlık', subtitle: 'Çeviri / kaynak', text: smokeText, source: 'Kurulu .exe smoke test',
        style, musicVolume: .12, effectIntensity: .2, echo: .15,
      }, { progress: () => {} }, new Promise(() => {}));
      scenario.renderMs = Date.now() - renderStartedAt;
      scenario.cpuUserMs = result.cpuUserMs; scenario.cpuSystemMs = result.cpuSystemMs; scenario.frameCount = result.frameCount;
      scenario.checkedDuration = await probeDuration(scenario.outputPath);
      scenario.videoDuration = result.videoDuration;
      scenario.voiceDuration = result.voiceDuration; scenario.audioDuration = result.audioDuration;
      if (index === 0) {
        if (Math.abs(result.voiceDuration - 7) > .02) throw new Error(`37 saniyelik kaynaktan 5–12 saniye trim testi 7 saniye ses seçmedi: ${result.voiceDuration.toFixed(2)} sn`);
        if (Math.abs(result.videoDuration - 10.25) > .12) throw new Error(`7 saniyelik ses + 0,25 sn giriş + 3 sn müzik kuyruğu 10,25 sn olmalıydı: ${result.videoDuration.toFixed(2)} sn`);
        if (Math.abs(result.audioDuration - 10.25) > .15) throw new Error(`7 saniyelik seçimde ses akışı 10,25 saniyeye yakın olmalıydı: ${result.audioDuration.toFixed(2)} sn`);
      }
      if (index === 1) {
        if (Math.abs(result.voiceDuration - 8) > .02) throw new Error(`1–9 saniye seçiminde 8 saniye ses seçilmedi: ${result.voiceDuration.toFixed(2)} sn`);
        if (Math.abs(result.videoDuration - 11.25) > .12) throw new Error(`8 saniyelik kırpılmış ses + sakin giriş + müzik kuyruğu 11,25 saniye olmalıydı: ${result.videoDuration.toFixed(2)} sn`);
      }
      const probed = spawnSync(tools.ffprobe.path, ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,duration:format=duration', '-of', 'json', scenario.outputPath], { encoding: 'utf8', windowsHide: true });
      if (probed.status !== 0) throw new Error(`ffprobe akış sorgusu başarısız: ${probed.stderr || probed.error?.message || probed.status}`);
      scenario.streams = JSON.parse(probed.stdout).streams || [];
      if (!scenario.streams.some(stream => stream.codec_type === 'video') || !scenario.streams.some(stream => stream.codec_type === 'audio')) throw new Error('MP4 içinde hem video hem ses akışı bulunamadı.');
      if (index === 0) {
        const videoStream = scenario.streams.find(stream => stream.codec_type === 'video');
        const audioStream = scenario.streams.find(stream => stream.codec_type === 'audio');
        if (Math.abs(Number(videoStream.duration) - 10.25) > .12 || Math.abs(Number(audioStream.duration) - 10.25) > .15) throw new Error(`ffprobe, 7 sn konuşma + 3 sn kuyruk testinde akışları yaklaşık 10,25 sn doğrulamadı: video=${videoStream.duration}, audio=${audioStream.duration}`);
      }
      if (index === 0 || index === 1) {
        const srtPath = scenario.outputPath.replace(/\.mp4$/i, '.srt');
        const subtitle = formatSrt([{ text: smokeText, start: 0, duration: index === 0 ? 7 : 8 }], .25);
        if (!subtitle.startsWith('1\n00:00:00,250 -->')) throw new Error('SRT başlangıç zamanı 0,25 saniyelik girişle eşleşmiyor.');
        fs.writeFileSync(srtPath, subtitle, 'utf8');
        if (!fs.existsSync(srtPath)) throw new Error('Kurulum smoke testi companion SRT dosyası oluşturamadı.');
      }
    }
    fs.writeFileSync(`${outputPath}.json`, JSON.stringify({
      scenarios, audioPreviewDuration: previewDuration, registeredFonts, firstRenderMs: scenarios[0].renderMs, checkedDuration: scenarios[0].checkedDuration, videoDuration: scenarios[0].videoDuration, ffmpeg: tools.ffmpeg.path, ffprobe: tools.ffprobe.path,
      recognizedWallpapers: catalog.files.map(file => ({ name: file.name, format: file.format })),
      rejectedCount: catalog.rejectedCount,
    }, null, 2));
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  if (process.platform === 'win32') app.setAppUserModelId('tr.nurreels.studio');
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
  const windowSmokeOutput = process.env.NUR_REELS_WINDOW_SMOKE_OUTPUT;
  if (windowSmokeOutput) {
    const reportPath = `${windowSmokeOutput}.json`;
    const windowSmokeWatchdog = setTimeout(() => {
      fs.writeFileSync(reportPath, JSON.stringify({ error: 'Arayüz pencere testi 30 saniyede tamamlanmadı.' }, null, 2)); app.exit(1);
    }, 30000);
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      clearTimeout(windowSmokeWatchdog);
      try {
        const checks = await win.webContents.executeJavaScript(`(() => {
          const has = id => Boolean(document.getElementById(id));
          const icon = document.querySelector('.brand-mark');
          const titlebar = document.getElementById('appTitlebar');
          return {
            nativeOverlayOnly: has('appTitlebar') && has('openCaptions') && !has('windowMinimize') && !has('windowMaximize') && !has('windowClose'),
            brandIconLoaded: Boolean(icon && icon.complete && icon.naturalWidth > 0),
            textLayers: document.querySelectorAll('.text-control-group').length === 3,
            guideOverlayAndSetting: has('smartGuides') && has('smartGuidesEnabled'),
            waveformAndTrimControls: has('audioWaveform') && has('trimStart') && has('trimEnd') && has('setTrimStartAtCursor') && has('setTrimEndAtCursor'),
            movementControls: has('toggleMotionPreview') && has('zoomEnabled') && has('particlesEnabled'),
            captionDrawer: has('captionsDrawer') && has('openCaptions') && has('closeCaptions') && has('captionInstagram') && has('captionTiktok') && has('captionYoutube'),
            readableControls: ['title','subtitle','body'].every(layer => Boolean(document.querySelector('[data-readability-layer="' + layer + '"]'))),
            musicTimingControls: has('musicIntroSeconds') && has('musicTailSeconds') && has('musicFadeOutSeconds') && has('musicStartTime'),
            accordionSections: document.querySelectorAll('.accordion-heading').length >= 7,
            overlayReserved: getComputedStyle(titlebar).paddingRight !== '0px',
          };
        })()`);
        const widthChecks = [];
        const screenshots = [];
        const captureStage = async (label, layoutCheckRequired = false) => {
          await new Promise(resolve => setTimeout(resolve, 240));
          const layout = await win.webContents.executeJavaScript(`(() => {
            const header = document.getElementById('appTitlebar').getBoundingClientRect();
            const brand = document.querySelector('.brand').getBoundingClientRect();
            const actions = document.querySelector('.top-actions').getBoundingClientRect();
            const preview = document.getElementById('previewFrame').getBoundingClientRect();
            const wrap = document.getElementById('previewWrap').getBoundingClientRect();
            const motion = document.getElementById('previewMotionCanvas');
            const text = document.getElementById('previewTextCanvas');
            const ratioError = Math.abs(preview.height - preview.width * 16 / 9);
            const backingScale = Math.max(1, Math.min(2, devicePixelRatio || 1));
            const expectedCanvasWidth = Math.max(1, Math.round(preview.width * backingScale));
            const expectedCanvasHeight = Math.max(1, Math.round(preview.height * backingScale));
            return { width:innerWidth, height:innerHeight, pageFits:document.documentElement.scrollWidth <= innerWidth + 2, headerFits:header.width <= innerWidth, brandActionsDoNotOverlap:brand.right <= actions.left + 1, actionsBeforeOverlay:actions.right <= innerWidth - 132, wrapWidth:wrap.width, wrapHeight:wrap.height, previewWidth:preview.width, previewHeight:preview.height, previewVisible:preview.width > 200 && preview.height > 200, aspectRatio9x16:ratioError <= 1, ratioError, canvasesVisible:motion.getBoundingClientRect().width > 200 && motion.getBoundingClientRect().height > 200 && text.getBoundingClientRect().width > 200 && text.getBoundingClientRect().height > 200, canvasBackingStoresValid:motion.width > 0 && motion.height > 0 && text.width > 0 && text.height > 0, canvasBackingStoresMatchStage:motion.width === expectedCanvasWidth && motion.height === expectedCanvasHeight && text.width === expectedCanvasWidth && text.height === expectedCanvasHeight };
          })()`);
          widthChecks.push({ requested: label, layoutCheckRequired, ...layout });
          const screenshotPath = windowSmokeOutput.replace(/\.png$/i, `-${label}.png`);
          fs.writeFileSync(screenshotPath, (await win.webContents.capturePage()).toPNG()); screenshots.push(screenshotPath);
          return layout;
        };
        for (const [width, height] of [[1100, 700], [1343, 895], [1920, 1080]]) {
          win.setBounds({ ...win.getBounds(), x: 0, y: 0, width, height });
          await captureStage(`w${width}h${height}`, true);
          const actualBounds = win.getBounds();
          widthChecks.at(-1).requestedBoundsHonored = actualBounds.width === width && actualBounds.height === height;
          widthChecks.at(-1).windowBounds = actualBounds;
        }
        win.maximize();
        const fullscreen = await captureStage('fullscreen');
        widthChecks.at(-1).maximized = win.isMaximized();
        await win.webContents.executeJavaScript(`document.getElementById('openCaptions').click()`);
        await new Promise(resolve => setTimeout(resolve, 250));
        const drawerOpened = await win.webContents.executeJavaScript(`document.getElementById('captionsDrawer').classList.contains('open')`);
        const drawerOpenStage = await captureStage('drawer-open');
        await win.webContents.executeJavaScript(`document.getElementById('closeCaptions').click()`);
        await new Promise(resolve => setTimeout(resolve, 250));
        const drawerClosed = await win.webContents.executeJavaScript(`!document.getElementById('captionsDrawer').classList.contains('open')`);
        const drawerClosedStage = await captureStage('drawer-closed');
        const textAccordion = win.webContents.executeJavaScript(`document.querySelector('.setting-section[data-accordion-key="text"] .accordion-heading')?.click(); true`);
        await textAccordion; const collapsedStage = await captureStage('accordion-collapsed');
        await win.webContents.executeJavaScript(`document.querySelector('.setting-section[data-accordion-key="text"] .accordion-heading')?.click()`);
        const expandedStage = await captureStage('accordion-expanded');
        const stageValid = check => check.previewVisible && check.aspectRatio9x16 && check.canvasesVisible && check.canvasBackingStoresValid && check.canvasBackingStoresMatchStage;
        const interactionChecks = { drawerOpened, drawerClosed, drawerKeepsStage: stageValid(drawerOpenStage), drawerCloseKeepsStage: stageValid(drawerClosedStage), accordionCollapseKeepsStage: stageValid(collapsedStage), accordionExpandKeepsStage: stageValid(expandedStage), fullscreenKeepsStage: stageValid(fullscreen) && widthChecks.at(3).maximized };
        const checksPassed = Object.values(checks).every(Boolean) && Menu.getApplicationMenu() === null && widthChecks.every(check => stageValid(check) && (!check.layoutCheckRequired || (check.pageFits && check.headerFits && check.brandActionsDoNotOverlap && check.actionsBeforeOverlay && check.requestedBoundsHonored === true))) && Object.values(interactionChecks).every(Boolean);
        fs.writeFileSync(windowSmokeOutput, fs.readFileSync(screenshots[1]));
        fs.writeFileSync(reportPath, JSON.stringify({ checks, widthChecks, interactionChecks, drawerOpened, drawerClosed, screenshots, bounds: win.getBounds(), menuRemoved: Menu.getApplicationMenu() === null, titleBarOverlay: process.platform === 'win32' }, null, 2));
        app.exit(checksPassed ? 0 : 1);
      } catch (error) {
        fs.writeFileSync(reportPath, JSON.stringify({ error: error.stack || error.message }, null, 2));
        app.exit(1);
      }
    }, 1200));
  }
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

ipcMain.handle('window:minimize', () => { if (win && !win.isDestroyed()) win.minimize(); });
ipcMain.handle('window:toggle-maximize', () => { if (win && !win.isDestroyed()) { if (win.isMaximized()) win.unmaximize(); else win.maximize(); } });
ipcMain.handle('window:close', () => { if (win && !win.isDestroyed()) win.close(); });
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
    const normalized = normalizeContentRows(rows);
    return { rows: normalized, filePath };
  } catch (error) { throw new Error(`İçerik dosyası okunamadı: ${error.message}`); }
});
ipcMain.handle('audio:tts', async (event, { text }) => {
  const model = String(storedSettings.ttsModel || 'gemini-3.8-flash-tts').trim();
  const voice = String(storedSettings.ttsVoice || 'Neno').trim();
  const style = String(storedSettings.ttsStyle || DEFAULT_TTS_STYLE);
  const generated = await generateGeminiSpeech({
    text, model, voice, style, apiKey: storedSettings.geminiKey,
    cacheDirectory: path.join(app.getPath('userData'), 'tts-cache'),
    ffmpegPath: require('./media.cjs').getMediaToolStatus().ffmpeg.path,
    onProgress: message => { if (!event.sender.isDestroyed()) event.sender.send('tts:quota-progress', message); },
  });
  const duration = await probeDuration(generated.audioPath);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('Gemini TTS WAV süresi okunamadı. Ses dosyasını yeniden üretin.');
  return { ...generated, duration, boundaries: [], timingMode: 'tahmini' };
});
ipcMain.handle('audio:measure', async (_e, audioPath) => ({ duration: await probeDuration(audioPath) }));
ipcMain.handle('audio:waveform', async (_e, audioPath) => readAudioWaveform(audioPath));
ipcMain.handle('audio:preview', async (_e, payload) => createAudioPreview(payload));
ipcMain.handle('audio:preview-cleanup', (_e, directory) => removePreviewDirectory(directory));
ipcMain.handle('preview:make', async (_e, payload) => makePreview(payload));
ipcMain.handle('preview:image', async (_e, filePath) => makePreviewImage(filePath));
ipcMain.handle('media:scan', async (_e, { folder, kind }) => scanMediaFolder(folder, kind));
ipcMain.handle('media:classify', (_e, { filePath, kind }) => inspectMediaFile(filePath, kind));
ipcMain.handle('motion:load-svg', (_e, filePath) => {
  if (!filePath || path.extname(filePath).toLowerCase() !== '.svg') throw new Error('Özel parçacık dosyası .svg olmalı.');
  const stats = fs.statSync(filePath);
  if (stats.size > 250000) throw new Error('SVG dosyası en fazla 250 KB olabilir.');
  return { paths: extractSvgPaths(fs.readFileSync(filePath, 'utf8')) };
});
ipcMain.handle('render:cancel', () => { if (currentCancel) currentCancel(); return true; });
ipcMain.handle('render:video', async (event, payload) => {
  if (currentCancel) throw new Error('Başka bir video zaten işleniyor.');
  const sendProgress = (percent, message) => { if (!event.sender.isDestroyed()) event.sender.send('render:progress', { percent, message }); };
  let cancel;
  const cancelPromise = new Promise(resolve => { cancel = resolve; });
  currentCancel = cancel;
  let finishRender;
  currentRenderDone = new Promise(resolve => { finishRender = resolve; });
  try {
    const result = await createVideo(payload, { progress: sendProgress }, cancelPromise);
    return result;
  } finally { currentCancel = null; finishRender(); currentRenderDone = Promise.resolve(); }
});
ipcMain.handle('captions:generate', async (event, { item, model }) => {
  const fallback = makeFallbackCaptions(item);
  if (!storedSettings.geminiKey) return { ...fallback, fallback: true, reason: 'Gemini anahtarı girilmedi; şablon açıklamaları kullanıldı.' };
  try {
    const captions = await requestGeminiCaptions({
      item, model: String(model || storedSettings.model || 'gemini-3.8-flash').trim(), apiKey: storedSettings.geminiKey,
      onProgress: message => { if (!event.sender.isDestroyed()) event.sender.send('captions:progress', message); },
    });
    return { instagram: String(captions.instagram || fallback.instagram), tiktok: String(captions.tiktok || fallback.tiktok), youtube: String(captions.youtube || fallback.youtube), fallback: false };
  } catch (error) {
    return { ...fallback, fallback: true, reason: `${error.message}; şablon açıklamaları kullanıldı.` };
  }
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

function makeFallbackCaptions(item) {
  const ref = item.kaynak;
  return {
    instagram: `Bazen bir cümle kalbe iyi gelir.\n\n${item.metin_tr}\n\nKaynak: ${ref}\n\n#ayet #hadis #maneviyat #huzur #güzelSöz`,
    tiktok: `${item.metin_tr}\nKaynak: ${ref}\n#maneviyat #huzur #güzelSöz`,
    youtube: `Başlık: Günün güzel sözü | ${ref}\n\nAçıklama: ${item.metin_tr}\nKaynak: ${ref}\n\nEtiket önerisi: ayet, hadis, maneviyat, huzur`,
  };
}
