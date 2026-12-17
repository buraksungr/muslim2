const $ = id => document.getElementById(id);
const state = { rows: [], filePath: '', selected: -1, settings: {}, audioPath: '', audioDuration: 0, lastWallpaper: '', lastMusic: '', wallpapersByIndex: new Map(), musicByIndex: new Map(), wallpaperCatalog: { files: [], rejected: [] }, musicCatalog: { files: [], rejected: [] }, previewWarnings: [], previewToken: 0, imageToken: 0, busy: false, captions: null };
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
    image.classList.add('preview-image-loading');
    image.dataset.filePath = '';
    state.previewWallpaper = '';
    return;
  }
  state.previewWallpaper = filePath;
  image.dataset.filePath = filePath;
  image.classList.add('preview-image-loading');
  image.removeAttribute('src');
  try {
    let preview;
    try { preview = await window.nur.previewImage(filePath); }
    catch { preview = fileUrl(filePath); }
    if (token !== state.imageToken) return;
    image.src = preview;
  } catch (error) {
    if (token !== state.imageToken) return;
    image.removeAttribute('src');
    image.classList.add('preview-image-loading');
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
function mediaPathFromName(name, folder) {
  const value = String(name || '').trim();
  if (!value) return '';
  if (/^(?:[a-zA-Z]:[\\/]|\\\\|\/)/.test(value)) return value;
  return `${String(folder || '').replace(/[\\/]+$/, '')}/${value.replace(/\\/g, '/')}`;
}
async function inspectNamedMedia(name, folder, kind) {
  const filePath = mediaPathFromName(name, folder);
  if (!filePath || !(await window.nur.exists(filePath))) throw new Error(`${kind === 'image' ? 'CSV wallpaper' : 'CSV müzik'} dosyası bulunamadı: ${name}`);
  const media = await window.nur.classifyMedia({ filePath, kind });
  if (!media.supported) throw new Error(media.reason || 'Dosya biçimi desteklenmiyor.');
  return filePath;
}
async function resolveItemMedia(index) {
  const item = state.rows[index];
  const wallpaperFolder = state.settings.wallpaperFolder || state.settings.defaultWallpaperFolder;
  const musicFolder = state.settings.musicFolder || state.settings.defaultMusicFolder;
  const warnings = [];
  async function resolveOne({ name, folder, kind, mode, fixedPath, previous, cache, field, emptyMessage, missingLabel, catalog }) {
    try {
      if (name?.trim()) {
        const file = await inspectNamedMedia(name, folder, kind);
        cache.set(index, file);
        return file;
      }
      let file = cache.get(index);
      if (file && !(await window.nur.exists(file))) file = null;
      if (!file) {
        const selection = window.nurMediaSelection.chooseMediaPath({ kind, mode, fixedPath, files: catalog.files || [], previous });
        file = selection.path;
        if (selection.source === 'none') { cache.delete(index); return null; }
      }
      if (!file) {
        warnings.push({ field, message: catalog.error || emptyMessage });
        cache.delete(index);
        return null;
      }
      cache.set(index, file);
      return file;
    } catch (error) {
      warnings.push({ field, message: error.message || `${missingLabel} dosyası bulunamadı, bir klasör seç` });
      cache.delete(index);
      return null;
    }
  }
  const wallpaper = await resolveOne({
    name: item.wallpaper, folder: wallpaperFolder, kind: 'image', mode: state.settings.wallpaperMode || 'fixed',
    fixedPath: state.settings.wallpaperAsset, previous: state.lastWallpaper, cache: state.wallpapersByIndex,
    field: 'wallpaperFolder', emptyMessage: 'Wallpaper klasörü boş, bir klasör seç', missingLabel: 'Wallpaper', catalog: state.wallpaperCatalog,
  });
  if (wallpaper) state.lastWallpaper = wallpaper;
  const music = await resolveOne({
    name: item.muzik, folder: musicFolder, kind: 'audio', mode: state.settings.musicMode || 'fixed',
    fixedPath: state.settings.musicAsset, previous: state.lastMusic, cache: state.musicByIndex,
    field: 'musicFolder', emptyMessage: 'Müzik klasörü boş, bir klasör seç', missingLabel: 'Müzik', catalog: state.musicCatalog,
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
    state.wallpapersByIndex.clear(); state.musicByIndex.clear(); state.lastWallpaper = ''; state.lastMusic = '';
    $('contentHint').classList.toggle('hidden', state.rows.length > 0);
    renderList();
    if (state.selected >= 0) await selectItem(state.selected);
    else { await setWallpaperPreview(''); displayPreviewWarnings([]); $('previewText').textContent = 'İçeriği seçtiğinde metin burada görünür'; }
    toast(`${state.rows.length} içerik satırı yüklendi.`);
  } catch (e) { toast(e.message); }
}
function renderRejectedFiles(summaryId, listId, catalog, label) {
  const rejected = catalog.rejected || [];
  $(summaryId).textContent = `Elenen ${label} (${rejected.length})`;
  $(listId).innerHTML = rejected.length ? rejected.map(file => `<li><b>${escapeHtml(file.name)}</b>: ${escapeHtml(file.reason || 'Desteklenmeyen biçim.')}</li>`).join('') : '<li>Elenen dosya yok.</li>';
}
function renderMediaCatalogs() {
  const wallpapers = state.wallpaperCatalog;
  const music = state.musicCatalog;
  $('wallpaperCatalogSummary').textContent = wallpapers.error || `${wallpapers.acceptedCount ?? wallpapers.files.length} görsel bulundu · ${wallpapers.rejectedCount ?? wallpapers.rejected.length} dosya elendi.`;
  $('wallpaperGallery').innerHTML = wallpapers.files.length ? wallpapers.files.map((file, index) => `<button type="button" class="wallpaper-tile ${file.path === state.settings.wallpaperAsset ? 'selected' : ''}" data-wallpaper-index="${index}" title="${escapeHtml(file.name)}${file.note ? ` · ${escapeHtml(file.note)}` : ''}"><img class="gallery-image-loading" src="${escapeHtml(fileUrl(file.path))}" alt=""><span>${escapeHtml(file.name)}</span></button>`).join('') : '<div class="catalog-empty">Bu klasörde desteklenen görsel yok.</div>';
  $('wallpaperGallery').querySelectorAll('[data-wallpaper-index]').forEach(button => button.addEventListener('click', () => selectFixedWallpaper(Number(button.dataset.wallpaperIndex))));
  $('wallpaperGallery').querySelectorAll('img').forEach(image => {
    image.addEventListener('load', () => image.classList.remove('gallery-image-loading'));
    image.addEventListener('error', () => image.classList.add('gallery-image-loading'));
  });
  $('musicCatalogSummary').textContent = music.error || `${music.acceptedCount ?? music.files.length} müzik bulundu · ${music.rejectedCount ?? music.rejected.length} dosya elendi.`;
  $('musicGallery').innerHTML = music.files.length ? music.files.map((file, index) => `<div class="music-tile ${file.path === state.settings.musicAsset ? 'selected' : ''}"><button type="button" class="music-select" data-music-index="${index}" title="${escapeHtml(file.name)}${file.note ? ` · ${escapeHtml(file.note)}` : ''}${file.durationError ? ` · ${escapeHtml(file.durationError)}` : ''}">${escapeHtml(file.name)}</button><span class="music-duration">${Number.isFinite(file.duration) ? formatTime(file.duration) : '—:—'}</span><button type="button" class="music-listen" data-listen-index="${index}" aria-label="${escapeHtml(file.name)} önizlemesini dinle">▶ Dinle</button></div>`).join('') : '<div class="catalog-empty">Bu klasörde desteklenen müzik yok.</div>';
  $('musicGallery').querySelectorAll('[data-music-index]').forEach(button => button.addEventListener('click', () => selectFixedMusic(Number(button.dataset.musicIndex))));
  $('musicGallery').querySelectorAll('[data-listen-index]').forEach(button => button.addEventListener('click', () => previewMusic(Number(button.dataset.listenIndex), button)));
  renderRejectedFiles('wallpaperRejectedSummary', 'wallpaperRejected', wallpapers, 'görsel');
  renderRejectedFiles('musicRejectedSummary', 'musicRejected', music, 'müzik');
}
async function persistMediaPreferences() {
  state.settings = await window.nur.saveSettings({
    wallpaperMode: $('wallpaperMode').value, wallpaperAsset: state.settings.wallpaperAsset || '',
    musicMode: $('musicMode').value, musicAsset: state.settings.musicAsset || '',
  });
  updateButtons();
}
async function previewGeneralWallpaper() {
  const selection = window.nurMediaSelection.chooseMediaPath({
    kind: 'image', mode: state.settings.wallpaperMode || 'fixed', fixedPath: state.settings.wallpaperAsset,
    files: state.wallpaperCatalog.files || [], previous: state.lastWallpaper,
  });
  state.lastWallpaper = selection.path || '';
  try { await setWallpaperPreview(selection.path || ''); }
  catch (error) {
    displayPreviewWarnings([{ field: 'wallpaperFolder', message: `Wallpaper önizlemesi oluşturulamadı: ${error.message}` }]);
  }
}
async function loadMediaCatalogs({ refreshPreview = false } = {}) {
  const wallpaperFolder = state.settings.wallpaperFolder || state.settings.defaultWallpaperFolder;
  const musicFolder = state.settings.musicFolder || state.settings.defaultMusicFolder;
  const [wallpapers, music] = await Promise.all([
    window.nur.scanMedia({ folder: wallpaperFolder, kind: 'image' }),
    window.nur.scanMedia({ folder: musicFolder, kind: 'audio' }),
  ]);
  state.wallpaperCatalog = wallpapers;
  state.musicCatalog = music;
  let changed = false;
  if (!wallpapers.files.some(file => file.path === state.settings.wallpaperAsset)) {
    state.settings.wallpaperAsset = wallpapers.files[0]?.path || '';
    changed = true;
  }
  if (!music.files.some(file => file.path === state.settings.musicAsset)) {
    state.settings.musicAsset = music.files[0]?.path || '';
    changed = true;
  }
  $('wallpaperMode').value = state.settings.wallpaperMode || 'fixed';
  $('musicMode').value = state.settings.musicMode || 'fixed';
  renderMediaCatalogs();
  if (changed) await persistMediaPreferences();
  if (state.selected >= 0 && refreshPreview) await selectItem(state.selected);
  else if (state.selected < 0) await previewGeneralWallpaper();
}
async function selectFixedWallpaper(index) {
  const file = state.wallpaperCatalog.files[index]; if (!file) return;
  state.settings.wallpaperAsset = file.path; $('wallpaperMode').value = 'fixed';
  state.wallpapersByIndex.clear(); state.lastWallpaper = '';
  renderMediaCatalogs(); await persistMediaPreferences();
  if (state.selected >= 0) await selectItem(state.selected);
  else await setWallpaperPreview(file.path);
}
async function selectFixedMusic(index) {
  const file = state.musicCatalog.files[index]; if (!file) return;
  state.settings.musicAsset = file.path; $('musicMode').value = 'fixed';
  state.musicByIndex.clear(); state.lastMusic = '';
  renderMediaCatalogs(); await persistMediaPreferences();
  if (state.selected >= 0) await selectItem(state.selected);
}
async function previewMusic(index, button) {
  const file = state.musicCatalog.files[index]; if (!file) return;
  const audio = $('musicPreviewAudio');
  const target = fileUrl(file.path);
  if (audio.src === target && !audio.paused) { audio.pause(); button.textContent = '▶ Dinle'; return; }
  $('musicGallery').querySelectorAll('.music-listen').forEach(el => { el.textContent = '▶ Dinle'; });
  audio.pause(); audio.src = target; audio.currentTime = 0;
  try { await audio.play(); button.textContent = '❚❚ Durdur'; }
  catch (error) { toast(`Müzik önizlemesi çalınamadı: ${error.message}`); }
}
async function updateMediaMode(kind) {
  if (kind === 'wallpaper') { state.wallpapersByIndex.clear(); state.lastWallpaper = ''; }
  else { state.musicByIndex.clear(); state.lastMusic = ''; $('musicPreviewAudio').pause(); }
  await persistMediaPreferences(); renderMediaCatalogs();
  if (state.selected >= 0) await selectItem(state.selected);
  else if (kind === 'wallpaper') await previewGeneralWallpaper();
}
function updateSettingsDisplay() {
  const s = state.settings;
  $('wallpaperMode').value = s.wallpaperMode || 'fixed';
  $('musicMode').value = s.musicMode || 'fixed';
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
      wallpaperMode: $('wallpaperMode').value, wallpaperAsset: state.settings.wallpaperAsset || '',
      musicMode: $('musicMode').value, musicAsset: state.settings.musicAsset || '', voiceId: $('voiceSelect').value,
    };
    const entered = $('geminiKey').value.trim(); if (entered) fields.geminiKey = entered;
    state.settings = await window.nur.saveSettings(fields); $('geminiKey').value = ''; updateSettingsDisplay(); toast('Ayarlar güvenle kaydedildi.');
  } catch (e) { toast(`Ayarlar kaydedilemedi: ${e.message}`); }
}
async function changeDirectory(field, display) {
  const selected = await window.nur.pickDirectory(); if (!selected) return;
  state.settings[field] = selected;
  if (field === 'wallpaperFolder') { state.wallpapersByIndex.clear(); state.lastWallpaper = ''; state.settings.wallpaperAsset = ''; }
  if (field === 'musicFolder') { state.musicByIndex.clear(); state.lastMusic = ''; state.settings.musicAsset = ''; }
  $(display).textContent = selected;
  await saveSettings();
  if (['wallpaperFolder', 'musicFolder'].includes(field)) await loadMediaCatalogs({ refreshPreview: true });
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
  if ((state.settings.wallpaperMode || 'fixed') === 'random') { state.wallpapersByIndex.clear(); state.lastWallpaper = ''; }
  if ((state.settings.musicMode || 'fixed') === 'random') { state.musicByIndex.clear(); state.lastMusic = ''; }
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
$('previewWallpaper').addEventListener('load', () => $('previewWallpaper').classList.remove('preview-image-loading'));
$('previewWallpaper').addEventListener('error', () => {
  const image = $('previewWallpaper');
  if (!state.previewWallpaper || image.dataset.filePath !== state.previewWallpaper) return;
  image.removeAttribute('src');
  image.classList.add('preview-image-loading');
  state.wallpapersByIndex.delete(state.selected);
  const warnings = state.previewWarnings.filter(warning => warning.field !== 'wallpaperFolder');
  warnings.unshift({ field: 'wallpaperFolder', message: 'Wallpaper önizlemesi açılamadı; görsel biçimini veya klasörü kontrol edin.' });
  displayPreviewWarnings(warnings);
  setStatus(warnings[0].message, 'warn');
});
$('wallpaperWarning').addEventListener('click', () => {
  const field = state.previewWarnings[0]?.field || 'wallpaperFolder';
  const display = field === 'musicFolder' ? 'musicPath' : 'wallpaperPath';
  changeDirectory(field, display);
});

$('chooseMusic').addEventListener('click', () => changeDirectory('musicFolder', 'musicPath'));
$('chooseOutput').addEventListener('click', () => changeDirectory('outputFolder', 'outputPath'));
$('saveSettings').addEventListener('click', saveSettings);
$('wallpaperMode').addEventListener('change', () => updateMediaMode('wallpaper'));
$('musicMode').addEventListener('change', () => updateMediaMode('music'));
$('musicPreviewAudio').addEventListener('ended', () => $('musicGallery').querySelectorAll('.music-listen').forEach(el => { el.textContent = '▶ Dinle'; }));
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
  try { state.settings = await window.nur.getSettings(); updateSettingsDisplay(); await loadVoices(); await loadMediaCatalogs(); }
  catch (e) { toast(`Ayarlar yüklenemedi: ${e.message}`); }
})();
