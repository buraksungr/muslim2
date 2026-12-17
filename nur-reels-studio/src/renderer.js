const $ = id => document.getElementById(id);
const state = { rows: [], filePath: '', selected: -1, settings: {}, audioPath: '', audioDuration: 0, lastWallpaper: '', lastMusic: '', wallpapersByIndex: new Map(), musicByIndex: new Map(), previewWarnings: [], previewToken: 0, imageToken: 0, busy: false, captions: null };
const captionFields = { instagram: 'captionInstagram', tiktok: 'captionTiktok', youtube: 'captionYoutube' };
let toastTimer;
function toast(message) { const el = $('toast'); el.textContent = message; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }
function setStatus(text, kind) { $('statusText').textContent = text; $('statusText').className = kind ? `status-${kind}` : ''; }
function updateButtons() { const has = state.selected >= 0; const toolsUnavailable = Boolean(state.settings.mediaToolsError); $('renderOne').disabled = !has || state.busy || toolsUnavailable; $('renderAll').disabled = !state.rows.length || state.busy || toolsUnavailable; $('makeCaptions').disabled = !has || state.busy; }
function activeItem() { return state.rows[state.selected]; }
function formatTime(s) { if (!Number.isFinite(s)) return '—:—'; const m = Math.floor(s / 60); return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`; }
function estimateWordTiming(text, duration) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  const total = words.reduce((sum, word) => sum + Math.max(1, word.length), 0);
  let start = 0;
  return words.map(word => { const span = duration * Math.max(1, word.length) / Math.max(1, total); const entry = { text: word, start, duration: span, type: 'EstimatedWordBoundary' }; start += span; return entry; });
}
function escapeHtml(text) { return String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function fileUrl(filePath) { let normalized = String(filePath).split('\\').join('/'); if (/^[a-zA-Z]:\//.test(normalized)) normalized = `/${normalized}`; return `file://${encodeURI(normalized).replace(/#/g, '%23').replace(/\?/g, '%3F')}`; }
function updatePreviewStyle() {
  const preview = $('previewText');
  const frameWidth = $('previewFrame').clientWidth || 270;
  const fontSize = Math.max(32, Math.min(100, Number($('fontSize').value) || 68));
  preview.style.fontSize = `${fontSize * frameWidth / 1080}px`;
  preview.style.fontFamily = `"${$('fontSelect').value}", Georgia, serif`;
  preview.style.color = $('fontColor').value || '#fff4dc';
  preview.style.lineHeight = '1.48';
}
function displayPreviewWarnings(warnings) {
  state.previewWarnings = warnings;
  const button = $('wallpaperWarning');
  button.textContent = warnings.map(warning => warning.message).join(' · ');
  button.classList.toggle('hidden', warnings.length === 0);
}
async function setWallpaperPreview(filePath) {
  const image = $('previewWallpaper');
  const token = ++state.imageToken;
  if (!filePath) {
    image.removeAttribute('src');
    image.dataset.filePath = '';
    state.previewWallpaper = '';
    return;
  }
  state.previewWallpaper = filePath;
  image.dataset.filePath = filePath;
  try {
    const previewData = await window.nur.previewImage(filePath);
    if (token !== state.imageToken) return;
    image.src = previewData;
  } catch (error) {
    if (token !== state.imageToken) return;
    image.removeAttribute('src');
    throw error;
  }
}
function renderList() {
  $('itemCount').textContent = state.rows.length;
  $('contentHint').classList.toggle('hidden', state.rows.length > 0);
  $('itemList').innerHTML = state.rows.map((item, i) => `<div class="item-card ${i === state.selected ? 'active' : ''}" data-index="${i}"><div class="item-top"><span class="tag">${escapeHtml(item.tur)}</span><span class="item-number">${String(i + 1).padStart(3, '0')}</span></div><div class="item-text">${escapeHtml(item.metin_tr)}</div><div class="item-source">${escapeHtml(item.kaynak)}</div></div>`).join('');
  $('itemList').querySelectorAll('.item-card').forEach(el => el.addEventListener('click', () => selectItem(Number(el.dataset.index))));
  updateButtons();
}
function resetCaptions() {
  for (const id of Object.values(captionFields)) { $(id).value = ''; $(id).disabled = true; }
  document.querySelectorAll('[data-copy]').forEach(el => el.disabled = true);
  $('captionNotice').classList.add('hidden'); state.captions = null;
}
async function resolveAsset(name, folder, kind, previous) {
  if (name) {
    const fsPath = name.includes('/') || name.includes('\\') ? name : `${folder || ''}/${name}`;
    if (await window.nur.exists(fsPath)) return fsPath;
    if (folder) {
      const extensions = kind === 'Duvar kâğıdı' ? ['.jpg', '.jpeg', '.png', '.webp'] : ['.mp3', '.wav', '.m4a', '.aac', '.ogg'];
      const anyAsset = await window.nur.randomAsset({ folder, previous, ext: extensions });
      if (!anyAsset) return null;
      throw new Error(`${kind} dosyası bulunamadı: ${name}`);
    }
  }
  return await window.nur.randomAsset({ folder, previous, ext: kind === 'Duvar kâğıdı' ? ['.jpg', '.jpeg', '.png', '.webp'] : ['.mp3', '.wav', '.m4a', '.aac', '.ogg'] });
}
async function resolveItemMedia(index) {
  const item = state.rows[index];
  const wallpaperFolder = state.settings.wallpaperFolder || state.settings.defaultWallpaperFolder;
  const musicFolder = state.settings.musicFolder || state.settings.defaultMusicFolder;
  const warnings = [];
  async function resolveOne({ name, folder, kind, previous, cache, field, emptyMessage, missingLabel }) {
    let file = cache.get(index);
    if (file && !(await window.nur.exists(file))) file = null;
    try { if (!file) file = await resolveAsset(name, folder, kind, previous); }
    catch (error) {
      warnings.push({ field, message: error.message || `${missingLabel} dosyası bulunamadı, bir klasör seç` });
      cache.delete(index);
      return null;
    }
    if (!file) {
      warnings.push({ field, message: emptyMessage });
      cache.delete(index);
      return null;
    }
    cache.set(index, file);
    return file;
  }
  const wallpaper = await resolveOne({
    name: item.wallpaper, folder: wallpaperFolder, kind: 'Duvar kâğıdı', previous: state.lastWallpaper,
    cache: state.wallpapersByIndex, field: 'wallpaperFolder', emptyMessage: 'Wallpaper klasörü boş, bir klasör seç', missingLabel: 'Wallpaper',
  });
  if (wallpaper) state.lastWallpaper = wallpaper;
  const music = await resolveOne({
    name: item.muzik, folder: musicFolder, kind: 'Müzik', previous: state.lastMusic,
    cache: state.musicByIndex, field: 'musicFolder', emptyMessage: 'Müzik klasörü boş, bir klasör seç', missingLabel: 'Müzik',
  });
  if (music) state.lastMusic = music;
  return { wallpaper, music, warnings };
}
async function selectItem(index) {
  state.selected = index; renderList(); resetCaptions();
  const token = ++state.previewToken;
  const item = activeItem(); if (!item) return;
  $('previewText').textContent = item.metin_tr;
  $('previewSource').textContent = item.kaynak;
  updatePreviewStyle();
  let media;
  try { media = await resolveItemMedia(index); }
  catch (error) { media = { wallpaper: null, music: null, warnings: [{ field: 'wallpaperFolder', message: error.message }] }; }
  if (token !== state.previewToken) return;
  try { await setWallpaperPreview(media.wallpaper || ''); }
  catch (error) { media.warnings.push({ field: 'wallpaperFolder', message: `Wallpaper önizlemesi oluşturulamadı: ${error.message}` }); }
  if (token !== state.previewToken) return;
  displayPreviewWarnings(media.warnings);
  $('durationText').textContent = state.audioDuration ? formatTime(state.audioDuration + 3) : 'ses seçilince';
  const warning = media.warnings[0]?.message;
  setStatus(warning || `${item.tur.toLocaleUpperCase('tr')} · ${item.kaynak}`, warning ? 'warn' : '');
}
async function chooseContent() {
  const file = await window.nur.pickFile({ filters: [{ name: 'İçerik tablosu', extensions: ['csv', 'xlsx', 'tsv'] }] });
  if (!file) return;
  try {
    const result = await window.nur.loadContent(file);
    state.rows = result.rows; state.filePath = result.filePath; state.selected = state.rows.length ? 0 : -1;
    $('contentHint').classList.toggle('hidden', state.rows.length > 0);
    renderList(); if (state.selected >= 0) await selectItem(state.selected);
    toast(`${state.rows.length} içerik satırı yüklendi.`);
  } catch (e) { toast(e.message); }
}
function updateSettingsDisplay() {
  const s = state.settings;
  $('wallpaperPath').textContent = s.wallpaperFolder || s.defaultWallpaperFolder || 'Henüz seçilmedi';
  $('musicPath').textContent = s.musicFolder || s.defaultMusicFolder || 'Henüz seçilmedi';
  $('outputPath').textContent = s.outputFolder || s.defaultOutputFolder || 'Henüz seçilmedi';
  $('modelName').value = s.model || 'gemini-3.8-flash';
  $('echoRange').value = Math.round(Number(s.echo ?? .42) * 100); $('echoValue').textContent = `${$('echoRange').value}%`;
  $('musicRange').value = Math.round(Number(s.musicVolume ?? .22) * 100); $('musicValue').textContent = `${$('musicRange').value}%`;
  $('effectRange').value = Math.round(Number(s.effectIntensity ?? .65) * 100); $('effectValue').textContent = `${$('effectRange').value}%`;
  if (s.style) { $('fontSelect').value = s.style.fontFamily || 'Georgia'; $('fontSize').value = s.style.fontSize || 68; $('fontColor').value = s.style.color || '#fff4dc'; }
  updatePreviewStyle();
  if (s.defaultFoldersError) toast(s.defaultFoldersError);
  $('toolWarning').textContent = s.mediaToolsError || '';
  $('toolWarning').classList.toggle('hidden', !s.mediaToolsError);
  if (s.mediaToolsError) { setStatus(s.mediaToolsError, 'error'); toast(s.mediaToolsError); }
  $('deleteKey').disabled = !s.hasGeminiKey;
  updateButtons();
  $('keyStatus').textContent = s.hasGeminiKey ? 'Gemini anahtarı şifreli olarak saklanıyor.' : 'Anahtar cihazında şifreli saklanır; loglara yazılmaz.';
  $('geminiKey').placeholder = s.hasGeminiKey ? '•••••••••••• · kayıtlı' : 'Kendi anahtarınızı girin';
}
function styleSettings() { return { fontFamily: $('fontSelect').value, fontSize: Number($('fontSize').value) || 68, color: $('fontColor').value }; }
async function saveSettings() {
  try {
    const fields = {
      model: $('modelName').value.trim() || 'gemini-3.8-flash',
      echo: Number($('echoRange').value) / 100, musicVolume: Number($('musicRange').value) / 100, effectIntensity: Number($('effectRange').value) / 100,
      style: styleSettings(), wallpaperFolder: state.settings.wallpaperFolder, musicFolder: state.settings.musicFolder, outputFolder: state.settings.outputFolder,
      voiceId: $('voiceSelect').value,
    };
    const entered = $('geminiKey').value.trim(); if (entered) fields.geminiKey = entered;
    state.settings = await window.nur.saveSettings(fields); $('geminiKey').value = ''; updateSettingsDisplay(); toast('Ayarlar güvenle kaydedildi.');
  } catch (e) { toast(`Ayarlar kaydedilemedi: ${e.message}`); }
}
async function changeDirectory(field, display) {
  const selected = await window.nur.pickDirectory(); if (!selected) return;
  state.settings[field] = selected;
  if (field === 'wallpaperFolder') { state.wallpapersByIndex.clear(); state.lastWallpaper = ''; }
  if (field === 'musicFolder') { state.musicByIndex.clear(); state.lastMusic = ''; }
  $(display).textContent = selected;
  await saveSettings();
  if (['wallpaperFolder', 'musicFolder'].includes(field) && state.selected >= 0) await selectItem(state.selected);
}
async function loadVoices() {
  try {
    const voices = await window.nur.getVoices();
    $('voiceSelect').innerHTML = voices.map(v => `<option value="${escapeHtml(v.id)}">${escapeHtml(v.name)}</option>`).join('');
    if (state.settings.voiceId) $('voiceSelect').value = state.settings.voiceId;
  } catch { $('voiceSelect').innerHTML = '<option value="tr-TR-AhmetNeural">Ahmet (erkek)</option>'; }
}
function enableCaptions(caps, notice) {
  state.captions = caps;
  for (const [key, id] of Object.entries(captionFields)) { $(id).value = caps[key] || ''; $(id).disabled = false; }
  document.querySelectorAll('[data-copy]').forEach(el => el.disabled = false);
  if (notice) { $('captionNotice').textContent = notice; $('captionNotice').classList.remove('hidden'); }
  else $('captionNotice').classList.add('hidden');
}
async function makeCaptionsFor(item) {
  const caps = await window.nur.generateCaptions({ item, model: $('modelName').value.trim() });
  return caps;
}
async function generateCurrentCaptions() {
  const item = activeItem(); if (!item) return;
  $('makeCaptions').disabled = true; $('makeCaptions').textContent = 'Yazılıyor…';
  try { const caps = await makeCaptionsFor(item); enableCaptions(caps, caps.reason || 'Açıklamalar hazır. Metinleri düzenleyebilir ve kopyalayabilirsin.'); }
  catch (e) { toast(`Açıklama üretilemedi: ${e.message}`); }
  finally { $('makeCaptions').textContent = '✧ Açıklama yaz'; updateButtons(); }
}
async function ensureOutputFolder() {
  let folder = state.settings.outputFolder || state.settings.defaultOutputFolder;
  if (!folder) { folder = await window.nur.pickDirectory(); if (!folder) throw new Error('Çıktı klasörü seçilmedi.'); state.settings.outputFolder = folder; await saveSettings(); }
  return folder;
}
function itemFilename(i) { return String(i + 1).padStart(3, '0'); }
function buildRenderStyle() { return styleSettings(); }
async function produceItem(index) {
  const item = state.rows[index];
  const media = await resolveItemMedia(index);
  if (state.selected === index) {
    displayPreviewWarnings(media.warnings);
    if (!media.wallpaper) await setWallpaperPreview('');
  }
  if (media.warnings.length) throw new Error(media.warnings[0].message);
  const wallpaper = media.wallpaper;
  const music = media.music;
  const folder = await ensureOutputFolder();
  const baseName = itemFilename(index);
  const workFolder = `${folder}/.nur-reels-temp`;
  let speech;
  if (state.audioPath) {
    speech = { audioPath: state.audioPath, duration: state.audioDuration || (await window.nur.measureAudio(state.audioPath)).duration, boundaries: [], timingMode: 'tahmini' };
  } else {
    speech = await window.nur.createSpeech({ text: item.metin_tr, voiceId: $('voiceSelect').value, outputDir: workFolder });
  }
  if (!speech.audioPath || !speech.duration) throw new Error('Seslendirme dosyası oluşturulamadı veya süresi okunamadı.');
  const boundaries = speech.boundaries?.length ? speech.boundaries : estimateWordTiming(item.metin_tr, speech.duration);
  const timingMode = speech.timingMode === 'kelime' ? 'kelime zamanlaması' : speech.timingMode === 'cümle' ? 'cümle zamanlaması' : 'karakter oranı tahmini';
  await window.nur.writeFile({ filePath: `${folder}/${baseName}_kelime-zamanlari.json`, content: JSON.stringify({ duration: speech.duration, timingMode, boundaries }, null, 2) });
  const outputPath = `${folder}/${baseName}.mp4`;
  const report = await window.nur.renderVideo({
    audioPath: speech.audioPath, wallpaperPath: wallpaper, musicPath: music, outputPath, text: item.metin_tr, source: item.kaynak,
    boundaries, timingMode, echo: Number($('echoRange').value) / 100, musicVolume: Number($('musicRange').value) / 100,
    effectIntensity: Number($('effectRange').value) / 100, style: buildRenderStyle(),
  });
  const caps = await makeCaptionsFor(item);
  const captionContent = `Instagram\n${caps.instagram}\n\nTikTok\n${caps.tiktok}\n\nYouTube Shorts\n${caps.youtube}\n`;
  await window.nur.writeFile({ filePath: `${folder}/${baseName}_aciklama.txt`, content: captionContent });
  return { ...report, captionFallback: Boolean(caps.fallback), reason: caps.reason, index, item };
}
function setBusy(busy) {
  state.busy = busy; updateButtons();
  $('cancelRender').classList.toggle('hidden', !busy); $('renderOne').classList.toggle('hidden', busy);
  if (!busy) { $('progressBar').style.width = '0%'; $('progressPercent').textContent = '0%'; }
}
window.nur.onProgress(({ percent, message }) => { $('progressBar').style.width = `${percent}%`; $('progressPercent').textContent = `${percent}%`; $('renderStatus').textContent = message; });
async function renderOne() {
  if (state.selected < 0) return;
  setBusy(true); $('renderStatus').textContent = 'Ses hazırlanıyor…';
  try {
    const report = await produceItem(state.selected);
    $('progressBar').style.width = '100%'; $('progressPercent').textContent = '100%';
    $('renderStatus').textContent = `${report.videoDuration.toFixed(2)} sn · ${report.timingMode} · süre eşleşmesi doğrulandı`;
    $('durationText').textContent = formatTime(report.videoDuration);
    setStatus(`Hazır: ${report.outputPath.split(/[\\/]/).pop()}`, '');
    toast(`Video üretildi · ${report.videoDuration.toFixed(2)} sn`);
  } catch (e) { setStatus(e.message, 'error'); toast(e.message); $('renderStatus').textContent = 'İşlem tamamlanamadı'; }
  finally { setBusy(false); }
}
function showReport(results, failures) {
  const body = $('reportBody');
  body.innerHTML = `<p>Başarılı: <b>${results.length}</b> · Başarısız: <b>${failures.length}</b></p>` + results.map(r => `<div class="report-row success">✓ ${String(r.index + 1).padStart(3, '0')}.mp4 · ${r.videoDuration.toFixed(2)} sn · ${escapeHtml(r.timingMode)} ${r.captionFallback ? '<span class="status-warn">· yedek açıklama</span>' : ''}</div>`).join('') + failures.map(f => `<div class="report-row failure">✕ ${String(f.index + 1).padStart(3, '0')}.mp4 · ${escapeHtml(f.message)}</div>`).join('');
  $('reportModal').classList.remove('hidden');
}
async function renderAll() {
  if (!state.rows.length) return;
  setBusy(true); const results = []; const failures = [];
  for (let i = 0; i < state.rows.length; i++) {
    await selectItem(i);
    $('renderStatus').textContent = `${i + 1}/${state.rows.length} · ses hazırlanıyor…`;

    try {
      const result = await produceItem(i); results.push(result);
      if (result.captionFallback) toast(`${itemFilename(i)}: ${result.reason || 'Şablon açıklamaları kullanıldı.'}`);
    } catch (e) { failures.push({ index: i, message: e.message }); }
    if (i < state.rows.length - 1) await new Promise(resolve => setTimeout(resolve, 900));
  }
  setBusy(false); $('renderStatus').textContent = 'Toplu işlem tamamlandı';
  showReport(results, failures);
}

$('loadContent').addEventListener('click', chooseContent); $('loadContentAlt').addEventListener('click', chooseContent);
$('renderOne').addEventListener('click', renderOne); $('renderAll').addEventListener('click', renderAll); $('makeCaptions').addEventListener('click', generateCurrentCaptions);
$('openOutput').addEventListener('click', () => window.nur.openFolder(state.settings.outputFolder || state.settings.defaultOutputFolder));
$('chooseWallpaper').addEventListener('click', () => changeDirectory('wallpaperFolder', 'wallpaperPath'));
$('wallpaperWarning').addEventListener('click', () => {
  const field = state.previewWarnings[0]?.field || 'wallpaperFolder';
  const display = field === 'musicFolder' ? 'musicPath' : 'wallpaperPath';
  changeDirectory(field, display);
});

$('chooseMusic').addEventListener('click', () => changeDirectory('musicFolder', 'musicPath'));
$('chooseOutput').addEventListener('click', () => changeDirectory('outputFolder', 'outputPath'));
$('saveSettings').addEventListener('click', saveSettings);
$('deleteKey').addEventListener('click', async () => { state.settings = await window.nur.clearKey(); updateSettingsDisplay(); toast('Gemini anahtarı silindi.'); });
$('toggleKey').addEventListener('click', () => { $('geminiKey').type = $('geminiKey').type === 'password' ? 'text' : 'password'; });
$('audioFile').addEventListener('change', async e => {
  const file = e.target.files?.[0]; if (!file) return;
  try { const path = window.nur.pathForFile(file); const result = await window.nur.measureAudio(path); state.audioPath = path; state.audioDuration = result.duration; $('audioInfo').textContent = `${file.name} · ${result.duration.toFixed(2)} sn`; $('clearAudio').disabled = false; $('durationText').textContent = formatTime(result.duration + 3); toast('Ses dosyası yüklendi; TTS adımı atlanacak.'); }
  catch (err) { toast(`Ses dosyası okunamadı: ${err.message}`); }
});
$('clearAudio').addEventListener('click', () => { state.audioPath = ''; state.audioDuration = 0; $('audioFile').value = ''; $('audioInfo').textContent = 'Metin Edge-TTS ile üretilecek'; $('clearAudio').disabled = true; $('durationText').textContent = 'ses seçilince'; });
$('cancelRender').addEventListener('click', () => window.nur.cancelRender());
$('closeReport').addEventListener('click', () => $('reportModal').classList.add('hidden'));
$('reportOpen').addEventListener('click', () => window.nur.openFolder(state.settings.outputFolder || state.settings.defaultOutputFolder));
document.querySelectorAll('[data-copy]').forEach(button => button.addEventListener('click', async () => { await navigator.clipboard.writeText($(button.dataset.copy).value); toast('Açıklama panoya kopyalandı.'); }));
document.querySelectorAll('[data-url]').forEach(button => button.addEventListener('click', () => window.nur.openUrl(button.dataset.url)));
$('echoRange').addEventListener('input', () => $('echoValue').textContent = `${$('echoRange').value}%`);
$('musicRange').addEventListener('input', () => $('musicValue').textContent = `${$('musicRange').value}%`);
$('effectRange').addEventListener('input', () => $('effectValue').textContent = `${$('effectRange').value}%`);
$('fontSize').addEventListener('input', updatePreviewStyle);
$('fontColor').addEventListener('input', updatePreviewStyle);
$('fontSelect').addEventListener('change', updatePreviewStyle);
window.addEventListener('resize', updatePreviewStyle);

(async () => {
  try { state.settings = await window.nur.getSettings(); updateSettingsDisplay(); await loadVoices(); }
  catch (e) { toast(`Ayarlar yüklenemedi: ${e.message}`); }
})();
