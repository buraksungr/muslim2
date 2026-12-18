const $ = id => document.getElementById(id);
const state = { rows: [], filePath: '', selected: -1, settings: {}, audioPath: '', audioDuration: 0, audioSource: '', uploadedAudioPath: '', uploadedAudioName: '', audioRanges: new Map(), generatedSpeechByItem: new Map(), waveformSamples: null, waveformSampleRate: 100, audioPreviewDirectory: '', echoPreviewEnabled: true, selectedBlock: 'body', drag: null, lastWallpaper: '', lastMusic: '', wallpapersByIndex: new Map(), musicByIndex: new Map(), wallpaperCatalog: { files: [], rejected: [] }, musicCatalog: { files: [], rejected: [] }, previewWarnings: [], previewToken: 0, imageToken: 0, busy: false, captions: null };
const captionFields = { instagram: 'captionInstagram', tiktok: 'captionTiktok', youtube: 'captionYoutube' };
let toastTimer;
function toast(message) { const el = $('toast'); el.textContent = message; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }
function setStatus(text, kind) { $('statusText').textContent = text; $('statusText').className = kind ? `status-${kind}` : ''; }
function updateButtons() { const has = state.selected >= 0; const toolsUnavailable = Boolean(state.settings.mediaToolsError); $('renderOne').disabled = !has || state.busy || toolsUnavailable; $('renderAll').disabled = !state.rows.length || state.busy || toolsUnavailable; $('makeCaptions').disabled = !has || state.busy; $('generateSpeech').disabled = !has || state.busy; }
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
function editorStyleSettings() {
  const settings = state.settings;
  return {
    layout: window.nurLayout.normalizeLayout(settings.layout || window.nurLayout.DEFAULT_LAYOUT),
    titleFontFamily: $('titleFontSelect').value || settings.titleFontFamily || 'Nur Cormorant Garamond',
    bodyFontFamily: $('bodyFontSelect').value || settings.bodyFontFamily || 'Nur Lora',
    titleFontSize: Number($('titleFontSize').value) || 72,
    subtitleFontSize: Number($('subtitleFontSize').value) || 30,
    bodyFontSize: Number($('bodyFontSize').value) || 60,
    bodyColor: $('fontColor').value || '#fff4dc',
    titleRule: $('titleRule').checked,
  };
}
function updatePreviewStyle() {
  const frame = $('previewFrame');
  const scale = (frame.clientWidth || 270) / 1080;
  const style = editorStyleSettings();
  for (const [key, id] of [['title', 'previewTitleBlock'], ['body', 'previewBodyBlock']]) {
    const box = style.layout[key];
    const block = $(id);
    block.style.left = `${box.x}%`; block.style.top = `${box.y}%`;
    block.style.width = `${box.w}%`; block.style.height = `${box.h}%`;
    block.dataset.align = box.align; block.dataset.valign = box.valign;
  }
  $('previewTitleBlock').style.fontFamily = `"${style.titleFontFamily}", Georgia, serif`;
  $('previewTitleBlock').querySelector('.design-title').style.fontSize = `${style.titleFontSize * scale}px`;
  $('previewTitleBlock').querySelector('.design-subtitle').style.fontSize = `${style.subtitleFontSize * scale}px`;
  const titleRule = $('previewTitleBlock').querySelector('.design-title-rule');
  titleRule.classList.toggle('hidden', !style.titleRule || !$('previewTitleBlock').querySelector('.design-subtitle').textContent.trim());
  titleRule.style.marginTop = `${style.titleFontSize * .16 * scale}px`;
  titleRule.style.marginBottom = `${style.subtitleFontSize * .2 * scale}px`;
  $('previewBodyBlock').querySelector('.design-body').style.fontFamily = `"${style.bodyFontFamily}", Georgia, serif`;
  $('previewBodyBlock').querySelector('.design-body').style.fontSize = `${style.bodyFontSize * scale}px`;
  $('previewBodyBlock').querySelector('.design-body').style.color = style.bodyColor;
  document.querySelectorAll('.design-block').forEach(block => block.classList.toggle('is-selected', block.dataset.block === state.selectedBlock));
  updateAlignmentButtons();
}
function updateAlignmentButtons() {
  window.nurDesignEditor.updateAlignmentButtons(state.settings.layout || window.nurLayout.DEFAULT_LAYOUT);
}
function changeLayout(update, persist = true) {
  state.settings.layout = window.nurLayout.normalizeLayout(update(state.settings.layout || window.nurLayout.DEFAULT_LAYOUT));
  updatePreviewStyle();
  if (persist) {
    clearTimeout(state.layoutSaveTimer);
    state.layoutSaveTimer = setTimeout(persistEditorSettings, 280);
  }
}
function selectDesignBlock(block) {
  state.selectedBlock = block;
  document.querySelectorAll('.design-block').forEach(el => el.classList.toggle('is-selected', el.dataset.block === block));
  document.querySelector(`[data-block="${block}"]`)?.focus({ preventScroll: true });
}
function startDesignPointer(event) {
  const block = event.target.closest('.design-block');
  if (!block || event.target.closest('[contenteditable="true"]')) return;
  event.preventDefault();
  const key = block.dataset.block;
  selectDesignBlock(key);
  const rect = $('previewFrame').getBoundingClientRect();
  const corner = event.target.closest('[data-corner]')?.dataset.corner || '';
  state.drag = { key, corner, startX: event.clientX, startY: event.clientY, frameWidth: rect.width, frameHeight: rect.height, initial: window.nurLayout.normalizeLayout(state.settings.layout), pointerId: event.pointerId };
  block.setPointerCapture(event.pointerId);
}
function moveDesignPointer(event) {
  if (!state.drag) return;
  const drag = state.drag;
  const dx = event.clientX - drag.startX; const dy = event.clientY - drag.startY;
  if (Math.abs(dx) + Math.abs(dy) > 2) $('preview' + (drag.key === 'title' ? 'Title' : 'Body') + 'Block').classList.add('is-dragging');
  changeLayout(layout => drag.corner
    ? window.nurLayout.resizeLayoutByPreviewDelta(drag.initial, drag.key, drag.corner, dx, dy, drag.frameWidth, drag.frameHeight)
    : window.nurLayout.moveLayoutByPreviewDelta(drag.initial, drag.key, dx, dy, drag.frameWidth, drag.frameHeight), false);
}
function endDesignPointer(event) {
  if (!state.drag || (event && event.pointerId !== state.drag.pointerId)) return;
  const key = state.drag.key;
  $('preview' + (key === 'title' ? 'Title' : 'Body') + 'Block').classList.remove('is-dragging');
  state.drag = null;
  persistEditorSettings();
}
function handleDesignKey(event) {
  const block = event.currentTarget;
  if (event.target.isContentEditable || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
  event.preventDefault(); selectDesignBlock(block.dataset.block);
  const step = event.shiftKey ? 10 : 1;
  let dx = 0, dy = 0;
  if (event.key === 'ArrowLeft') dx = -step;
  if (event.key === 'ArrowRight') dx = step;
  if (event.key === 'ArrowUp') dy = -step;
  if (event.key === 'ArrowDown') dy = step;
  changeLayout(layout => window.nurLayout.moveLayoutByPixels(layout, block.dataset.block, dx, dy));
}
function beginInlineEdit(event) {
  const field = event.target.closest('[data-editable-field]');
  if (!field) return;
  event.preventDefault();
  field.contentEditable = 'true';
  field.focus();
  const selection = window.getSelection(); const range = document.createRange();
  range.selectNodeContents(field); selection.removeAllRanges(); selection.addRange(range);
  field.addEventListener('blur', () => {
    field.contentEditable = 'false';
    const item = activeItem(); if (!item) return;
    const value = field.textContent.trim();
    if (field.dataset.editableField === 'title') item.title = value;
    else if (field.dataset.editableField === 'subtitle') item.subtitle = value;
    else item.metin_tr = value;
    renderList(); updateButtons();
    void persistEditorSettings();
  }, { once: true });
}
function setBlockAlignment(block, align) {
  changeLayout(layout => { const next = window.nurLayout.normalizeLayout(layout); next[block].align = align; return next; });
}
function setBlockVerticalAlignment(block, valign) {
  changeLayout(layout => { const next = window.nurLayout.normalizeLayout(layout); next[block].valign = valign; return next; });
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
  $('itemList').innerHTML = state.rows.map((item, i) => `<div class="item-card ${i === state.selected ? 'active' : ''}" data-index="${i}"><div class="item-top"><span class="tag">${escapeHtml(item.tur)}</span><span class="item-number">${String(i + 1).padStart(3, '0')}</span></div>${item.title ? `<div class="item-title">${escapeHtml(item.title)}</div>` : ''}<div class="item-text">${escapeHtml(item.metin_tr)}</div><div class="item-source">${escapeHtml(item.subtitle || item.kaynak)}</div></div>`).join('');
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
function renderPreviewItem(item) {
  $('previewTitleBlock').querySelector('[data-editable-field="title"]').textContent = item?.title || '';
  $('previewTitleBlock').querySelector('[data-editable-field="subtitle"]').textContent = item?.subtitle || item?.kaynak || '';
  $('previewText').textContent = item?.metin_tr || '';
  $('previewTitleBlock').querySelector('.design-title-rule').classList.toggle('hidden', !editorStyleSettings().titleRule);
  updatePreviewStyle();
}
function persistTrimRange() {
  if (!state.audioPath) return;
  state.audioRanges.set(state.audioPath, { start: state.trimStart, end: state.trimEnd });
  clearTimeout(state.trimSaveTimer);
  state.trimSaveTimer = setTimeout(persistEditorSettings, 350);
}
function updateTrimControls() {
  $('trimStart').value = state.trimStart.toFixed(2);
  $('trimEnd').value = state.trimEnd.toFixed(2);
  const duration = Math.max(.01, state.audioDuration || .01);
  $('trimStartHandle').style.left = `calc(${Math.max(0, Math.min(100, state.trimStart / duration * 100))}% - 6px)`;
  $('trimEndHandle').style.left = `calc(${Math.max(0, Math.min(100, state.trimEnd / duration * 100))}% - 6px)`;
  drawWaveform();
}
function drawWaveform() {
  const canvas = $('audioWaveform'); if (!canvas) return;
  const ctx = canvas.getContext('2d'); const width = canvas.width; const height = canvas.height;
  ctx.clearRect(0, 0, width, height); ctx.fillStyle = '#091113'; ctx.fillRect(0, 0, width, height);
  if (!state.waveformSamples?.length || !state.audioDuration) return;
  const startX = Math.floor(state.trimStart / state.audioDuration * width);
  const endX = Math.ceil(state.trimEnd / state.audioDuration * width);
  ctx.fillStyle = '#172522'; ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#2c3429'; ctx.fillRect(startX, 0, Math.max(1, endX - startX), height);
  const samples = state.waveformSamples; const middle = height / 2;
  ctx.lineWidth = 1; ctx.strokeStyle = '#d5bd86'; ctx.beginPath();
  for (let x = 0; x < width; x++) {
    const from = Math.floor(x / width * samples.length); const to = Math.max(from + 1, Math.floor((x + 1) / width * samples.length));
    let peak = 0;
    for (let i = from; i < Math.min(to, samples.length); i++) peak = Math.max(peak, Math.abs(samples[i]));
    const amplitude = Math.min(middle - 2, peak / 32768 * middle * 2);
    ctx.moveTo(x + .5, middle - amplitude); ctx.lineTo(x + .5, middle + amplitude);
  }
  ctx.stroke();
  ctx.strokeStyle = '#b49a61'; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(startX, 0); ctx.lineTo(startX, height); ctx.moveTo(endX, 0); ctx.lineTo(endX, height); ctx.stroke(); ctx.setLineDash([]);
}
async function cleanupAudioPreview() {
  const player = $('audioPreviewPlayer'); player.pause(); player.removeAttribute('src');
  if (state.audioPreviewDirectory) { await window.nur.cleanupPreviewAudio(state.audioPreviewDirectory); state.audioPreviewDirectory = ''; }
}
function clearActiveAudio() {
  state.audioToken = (state.audioToken || 0) + 1;
  state.audioPath = ''; state.audioDuration = 0; state.audioSource = ''; state.waveformSamples = null; state.trimStart = 0; state.trimEnd = 0;
  $('audioEditor').classList.add('hidden'); $('clearAudio').disabled = !state.uploadedAudioPath;
  $('audioInfo').textContent = 'Ses dosyası yükle veya seçili satırın metnini Gemini TTS ile üret.';
  $('durationText').textContent = 'ses seçilince';
  cleanupAudioPreview(); updateTrimControls();
}
async function setActiveAudio({ filePath, audioPath, duration, source, label, owner }) {
  filePath = filePath || audioPath;
  void cleanupAudioPreview();
  const token = state.audioToken = (state.audioToken || 0) + 1;
  state.audioPath = filePath; state.audioDuration = duration; state.audioSource = source; state.audioOwner = owner;
  const saved = state.audioRanges.get(filePath);
  state.trimStart = Math.max(0, Math.min(duration, saved?.start || 0));
  state.trimEnd = Math.max(state.trimStart + .01, Math.min(duration, saved?.end || duration));
  $('audioEditor').classList.remove('hidden');
  $('clearAudio').disabled = !state.uploadedAudioPath;
  $('audioInfo').textContent = `${label} · ${duration.toFixed(2)} sn${source === 'gemini-cache' ? ' · önbellekten' : ''}`;
  $('durationText').textContent = formatTime(Math.max(0, state.trimEnd - state.trimStart) + 3);
  updateTrimControls();
  try {
    const result = await window.nur.readWaveform(filePath);
    if (token !== state.audioToken) return;
    const binary = atob(result.samples); const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    state.waveformSamples = new Int16Array(bytes.buffer);
    state.waveformSampleRate = result.sampleRate;
    drawWaveform();
  } catch (error) { toast(`Dalga biçimi okunamadı: ${error.message}`); }
}
async function activateAudioForItem(index) {
  if (state.uploadedAudioPath) {
    const duration = state.uploadedAudioDuration || (await window.nur.measureAudio(state.uploadedAudioPath)).duration;
    await setActiveAudio({ filePath: state.uploadedAudioPath, duration, source: 'upload', label: state.uploadedAudioName || 'Yüklenen ses', owner: 'upload' });
    return;
  }
  const speech = state.generatedSpeechByItem.get(index);
  if (speech) { await setActiveAudio({ ...speech, source: speech.cacheHit ? 'gemini-cache' : 'gemini', label: `Gemini TTS · ${state.settings.ttsVoice || 'Neno'}`, owner: index }); return; }
  const audioPath = state.rows[index]?.audioPath;
  if (audioPath) {
    try { const measurement = await window.nur.measureAudio(audioPath); await setActiveAudio({ filePath: audioPath, duration: measurement.duration, source: 'row-upload', label: 'Satıra bağlı ses', owner: index }); return; }
    catch { /* Row-relative media may not be accessible; permit regeneration. */ }
  }
  clearActiveAudio();
}
function setTrimRange(start, end) {
  if (!state.audioPath) return;
  const duration = Math.max(.05, state.audioDuration);
  const lower = Math.max(0, Math.min(duration - .05, Number(start) || 0));
  const requestedEnd = Number(end);
  const upper = Math.max(lower + .05, Math.min(duration, Number.isFinite(requestedEnd) && requestedEnd > 0 ? requestedEnd : duration));
  state.trimStart = lower; state.trimEnd = upper;
  persistTrimRange(); updateTrimControls();
  $('durationText').textContent = formatTime(state.trimEnd - state.trimStart + 3);
}
async function generateSpeechForItem(index) {
  const item = state.rows[index]; if (!item) throw new Error('Önce içerik satırı seçin.');
  if (state.uploadedAudioPath) return { audioPath: state.uploadedAudioPath, duration: state.uploadedAudioDuration, upload: true };
  let speech = state.generatedSpeechByItem.get(index);
  if (!speech) {
    $('generateSpeech').disabled = true; $('generateSpeech').textContent = 'Gemini TTS hazırlanıyor…';
    try {
      await persistEditorSettings();
      speech = await window.nur.createSpeech({ text: item.metin_tr });
      state.generatedSpeechByItem.set(index, speech);
    } finally { $('generateSpeech').textContent = '♫ Sesi üret'; updateButtons(); }
  }
  if (state.selected === index) await setActiveAudio({ ...speech, source: speech.cacheHit ? 'gemini-cache' : 'gemini', label: `Gemini TTS · ${state.settings.ttsVoice || 'Neno'}`, owner: index });
  return speech;
}
async function previewSelectedAudio(echoEnabled = state.echoPreviewEnabled) {
  if (!state.audioPath) { toast('Önce sesi üretin veya bir ses dosyası yükleyin.'); return; }
  await cleanupAudioPreview();
  let mediaPath = null;
  if ($('previewWithMusic').checked && state.selected >= 0) {
    const media = await resolveItemMedia(state.selected);
    mediaPath = media.music;
    if (!mediaPath) { toast(media.warnings.find(warning => warning.field === 'musicFolder')?.message || 'Müzik dosyası bulunamadı.'); return; }
  }
  try {
    $('listenSelection').disabled = true;
    const preview = await window.nur.previewAudio({
      audioPath: state.audioPath, trimStart: state.trimStart, trimEnd: state.trimEnd,
      echoEnabled, echo: Number($('echoRange').value) / 100,
      withMusic: Boolean(mediaPath), musicPath: mediaPath,
      musicStart: Number($('musicStartTime').value) || 0, musicVolume: Number($('musicRange').value) / 100,
    });
    state.audioPreviewDirectory = preview.tempDirectory;
    const player = $('audioPreviewPlayer'); player.loop = $('loopSelection').checked;
    player.src = fileUrl(preview.filePath); player.currentTime = 0;
    await player.play();
  } catch (error) { toast(`Ses önizlemesi oluşturulamadı: ${error.message}`); }
  finally { $('listenSelection').disabled = false; }
}
function moveWaveHandle(event) {
  if (!state.waveDrag || !state.audioDuration) return;
  const rect = $('audioWaveform').getBoundingClientRect();
  const time = Math.max(0, Math.min(state.audioDuration, (event.clientX - rect.left) / rect.width * state.audioDuration));
  if (state.waveDrag === 'start') setTrimRange(Math.min(time, state.trimEnd - .05), state.trimEnd);
  else setTrimRange(state.trimStart, Math.max(time, state.trimStart + .05));
}
function trimSilentEdges() {
  if (!state.waveformSamples?.length) { toast('Otomatik sessizlik kırpma için dalga biçimi yüklenmemiş.'); return; }
  const threshold = 360; let first = -1, last = -1;
  for (let i = 0; i < state.waveformSamples.length; i++) if (Math.abs(state.waveformSamples[i]) >= threshold) { first = i; break; }
  for (let i = state.waveformSamples.length - 1; i >= 0; i--) if (Math.abs(state.waveformSamples[i]) >= threshold) { last = i; break; }
  if (first < 0 || last < first) { toast('Ses aralığında kırpılacak sessizlik bulunamadı.'); return; }
  const pad = .08;
  setTrimRange(Math.max(0, first / state.waveformSampleRate - pad), Math.min(state.audioDuration, (last + 1) / state.waveformSampleRate + pad));
}
async function selectItem(index) {
  state.selected = index; renderList(); resetCaptions();
  const token = ++state.previewToken;
  const item = activeItem(); if (!item) return;
  renderPreviewItem(item);
  await activateAudioForItem(index);
  let media;
  try { media = await resolveItemMedia(index); }
  catch (error) { media = { wallpaper: null, music: null, warnings: [{ field: 'wallpaperFolder', message: error.message }] }; }
  if (token !== state.previewToken) return;
  try { await setWallpaperPreview(media.wallpaper || ''); }
  catch (error) { media.warnings.push({ field: 'wallpaperFolder', message: `Wallpaper önizlemesi oluşturulamadı: ${error.message}` }); }
  if (token !== state.previewToken) return;
  displayPreviewWarnings(media.warnings);
  $('durationText').textContent = state.audioDuration ? formatTime(Math.max(0, state.trimEnd - state.trimStart) + 3) : 'ses seçilince';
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
    else { await setWallpaperPreview(''); displayPreviewWarnings([]); renderPreviewItem({ title: '', subtitle: '', metin_tr: 'İçeriği seçtiğinde metin burada görünür' }); clearActiveAudio(); }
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
  $('ttsModel').value = s.ttsModel || 'gemini-3.8-flash-tts'; $('ttsVoice').value = s.ttsVoice || 'Neno';
  $('ttsStyle').value = s.ttsStyle || 'Calm, soft and reverent. Slow pace, gentle and warm tone, low pitch, like a quiet prayer. Short natural pauses between sentences. No drama, no emphasis, no raised voice. Read the text exactly as written, in Turkish.';
  state.settings.layout = window.nurLayout.normalizeLayout(s.layout || window.nurLayout.DEFAULT_LAYOUT);
  state.audioRanges = new Map(Object.entries(s.audioTrims || {}));
  $('titleFontSelect').value = s.titleFontFamily || 'Nur Cormorant Garamond';
  $('bodyFontSelect').value = s.bodyFontFamily || 'Nur Lora';
  $('titleFontSize').value = s.titleFontSize || 72; $('subtitleFontSize').value = s.subtitleFontSize || 30;
  $('bodyFontSize').value = s.bodyFontSize || 60; $('titleRule').checked = s.titleRule !== false;
  $('musicStartTime').value = Number(s.musicStart || 0);
  $('echoRange').value = Math.round(Number(s.echo ?? .42) * 100); $('echoValue').textContent = `${$('echoRange').value}%`;
  $('musicRange').value = Math.round(Number(s.musicVolume ?? .22) * 100); $('musicValue').textContent = `${$('musicRange').value}%`;
  $('effectRange').value = Math.round(Number(s.effectIntensity ?? .65) * 100); $('effectValue').textContent = `${$('effectRange').value}%`;
  $('fontColor').value = s.bodyColor || s.style?.color || '#fff4dc';
  updatePreviewStyle();
  renderPreviewItem(activeItem());
  if (s.defaultFoldersError) toast(s.defaultFoldersError);
  $('toolWarning').textContent = s.mediaToolsError || '';
  $('toolWarning').classList.toggle('hidden', !s.mediaToolsError);
  if (s.mediaToolsError) { setStatus(s.mediaToolsError, 'error'); toast(s.mediaToolsError); }
  $('deleteKey').disabled = !s.hasGeminiKey;
  updateButtons();
  $('keyStatus').textContent = s.hasGeminiKey ? 'Gemini anahtarı şifreli olarak saklanıyor.' : 'Anahtar cihazında şifreli saklanır; loglara yazılmaz.';
  $('geminiKey').placeholder = s.hasGeminiKey ? '•••••••••••• · kayıtlı' : 'Kendi anahtarınızı girin';
}
function styleSettings() { return editorStyleSettings(); }
function invalidateGeneratedSpeech() {
  state.generatedSpeechByItem.clear();
  if (Number.isInteger(state.audioOwner)) clearActiveAudio();
}
function editorPreferenceFields() {
  const style = editorStyleSettings();
  state.settings.layout = style.layout;
  return {
    layout: style.layout, titleFontFamily: style.titleFontFamily, bodyFontFamily: style.bodyFontFamily,
    titleFontSize: style.titleFontSize, subtitleFontSize: style.subtitleFontSize, bodyFontSize: style.bodyFontSize,
    bodyColor: style.bodyColor, titleRule: style.titleRule,
    audioTrims: Object.fromEntries(state.audioRanges),
    ttsModel: $('ttsModel').value.trim() || 'gemini-3.8-flash-tts',
    ttsVoice: $('ttsVoice').value.trim() || 'Neno', ttsStyle: $('ttsStyle').value,
    musicStart: Number($('musicStartTime').value) || 0,
  };
}
async function persistEditorSettings() {
  try { state.settings = await window.nur.saveSettings(editorPreferenceFields()); }
  catch (error) { toast(`Görünüm ayarları kaydedilemedi: ${error.message}`); }
}
async function saveSettings() {
  try {
    const fields = {
      model: $('modelName').value.trim() || 'gemini-3.8-flash',
      echo: Number($('echoRange').value) / 100, musicVolume: Number($('musicRange').value) / 100, effectIntensity: Number($('effectRange').value) / 100,
      ...editorPreferenceFields(), wallpaperFolder: state.settings.wallpaperFolder, musicFolder: state.settings.musicFolder, outputFolder: state.settings.outputFolder,
      wallpaperMode: $('wallpaperMode').value, wallpaperAsset: state.settings.wallpaperAsset || '',
      musicMode: $('musicMode').value, musicAsset: state.settings.musicAsset || '', musicStart: Number($('musicStartTime').value) || 0,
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
  if (!media.wallpaper) throw new Error('Wallpaper bulunamadı. Klasör veya sabit görsel seçin.');
  const folder = await ensureOutputFolder();
  const baseName = itemFilename(index);
  const speech = state.uploadedAudioPath
    ? { audioPath: state.uploadedAudioPath, duration: state.uploadedAudioDuration || (await window.nur.measureAudio(state.uploadedAudioPath)).duration, boundaries: [], timingMode: 'tahmini' }
    : await generateSpeechForItem(index);
  if (!speech.audioPath || !speech.duration) throw new Error('Seslendirme dosyası oluşturulamadı veya süresi okunamadı.');
  const trimRange = state.audioRanges.get(speech.audioPath) || { start: 0, end: speech.duration };
  const trimStart = Math.max(0, Math.min(speech.duration, trimRange.start));
  const trimEnd = Math.max(trimStart + .05, Math.min(speech.duration, trimRange.end));
  const selectedDuration = trimEnd - trimStart;
  if (!selectedDuration) throw new Error('Ses kırpma aralığı boş.');
  const boundaries = speech.boundaries?.length
    ? speech.boundaries.filter(boundary => boundary.start + boundary.duration > trimStart && boundary.start < trimEnd).map(boundary => ({ ...boundary, start: Math.max(0, boundary.start - trimStart), duration: Math.min(boundary.start + boundary.duration, trimEnd) - Math.max(boundary.start, trimStart) }))
    : estimateWordTiming(item.metin_tr, selectedDuration);
  const timingMode = speech.timingMode === 'kelime' ? 'kelime zamanlaması' : speech.timingMode === 'cümle' ? 'cümle zamanlaması' : 'karakter oranı tahmini';
  const outputPath = `${folder}/${baseName}.mp4`;
  const style = buildRenderStyle();
  const report = await window.nur.renderVideo({
    audioPath: speech.audioPath, trimStart, trimEnd, wallpaperPath: media.wallpaper, musicPath: media.music, musicStart: Number($('musicStartTime').value) || 0,
    outputPath, title: item.title || '', subtitle: item.subtitle || item.kaynak || '', text: item.metin_tr, source: item.kaynak,
    boundaries, timingMode, echo: Number($('echoRange').value) / 100, musicVolume: Number($('musicRange').value) / 100,
    effectIntensity: Number($('effectRange').value) / 100, style,
  });
  const srt = window.nurLayout.formatSrt(boundaries, 1);
  await window.nur.writeFile({ filePath: `${folder}/${baseName}.srt`, content: srt || '1\n00:00:01,000 --> 00:00:02,000\n\n' });
  return { ...report, index, item };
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
  body.innerHTML = `<p>Başarılı: <b>${results.length}</b> · Başarısız: <b>${failures.length}</b></p>` + results.map(r => `<div class="report-row success">✓ ${String(r.index + 1).padStart(3, '0')}.mp4 + .srt · ${r.videoDuration.toFixed(2)} sn · ${escapeHtml(r.timingMode)}</div>`).join('') + failures.map(f => `<div class="report-row failure">✕ ${String(f.index + 1).padStart(3, '0')}.mp4 · ${escapeHtml(f.message)}</div>`).join('');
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
  try {
    state.uploadedAudioPath = window.nur.pathForFile(file); state.uploadedAudioName = file.name;
    state.uploadedAudioDuration = (await window.nur.measureAudio(state.uploadedAudioPath)).duration;
    if (state.selected >= 0) await activateAudioForItem(state.selected);
    toast('Ses dosyası yüklendi; TTS adımı atlanacak.');
  } catch (error) { toast(`Ses dosyası okunamadı: ${error.message}`); }
});
$('clearAudio').addEventListener('click', async () => {
  state.uploadedAudioPath = ''; state.uploadedAudioName = ''; state.uploadedAudioDuration = 0; $('audioFile').value = '';
  if (state.selected >= 0) await activateAudioForItem(state.selected); else clearActiveAudio();
});
$('generateSpeech').addEventListener('click', async () => {
  try { await generateSpeechForItem(state.selected); }
  catch (error) { toast(error.message); }
});
$('listenSelection').addEventListener('click', () => previewSelectedAudio());
$('previewDry').addEventListener('click', () => previewSelectedAudio(false));
$('previewWet').addEventListener('click', () => previewSelectedAudio(true));
$('audioPreviewPlayer').addEventListener('ended', cleanupAudioPreview);
$('trimStart').addEventListener('change', () => setTrimRange($('trimStart').value, state.trimEnd));
$('trimEnd').addEventListener('change', () => setTrimRange(state.trimStart, $('trimEnd').value));
$('resetTrim').addEventListener('click', () => setTrimRange(0, state.audioDuration));
$('trimSilence').addEventListener('click', trimSilentEdges);
for (const handle of [$('trimStartHandle'), $('trimEndHandle')]) {
  handle.addEventListener('pointerdown', event => { event.preventDefault(); state.waveDrag = handle.classList.contains('start') ? 'start' : 'end'; handle.setPointerCapture(event.pointerId); });
  handle.addEventListener('pointermove', moveWaveHandle);
  handle.addEventListener('pointerup', () => { state.waveDrag = null; });
  handle.addEventListener('pointercancel', () => { state.waveDrag = null; });
}
$('audioWaveform').addEventListener('pointerdown', event => {
  if (!state.audioPath) return;
  const rect = $('audioWaveform').getBoundingClientRect();
  const time = Math.max(0, Math.min(state.audioDuration, (event.clientX - rect.left) / rect.width * state.audioDuration));
  state.waveDrag = Math.abs(time - state.trimStart) < Math.abs(time - state.trimEnd) ? 'start' : 'end';
  moveWaveHandle(event);
});
$('audioWaveform').addEventListener('pointermove', moveWaveHandle);
$('audioWaveform').addEventListener('pointerup', () => { state.waveDrag = null; });
$('audioWaveform').addEventListener('pointercancel', () => { state.waveDrag = null; });
$('cancelRender').addEventListener('click', () => window.nur.cancelRender());
$('closeReport').addEventListener('click', () => $('reportModal').classList.add('hidden'));
$('reportOpen').addEventListener('click', () => window.nur.openFolder(state.settings.outputFolder || state.settings.defaultOutputFolder));
document.querySelectorAll('[data-copy]').forEach(button => button.addEventListener('click', async () => { await navigator.clipboard.writeText($(button.dataset.copy).value); toast('Açıklama panoya kopyalandı.'); }));
document.querySelectorAll('[data-url]').forEach(button => button.addEventListener('click', () => window.nur.openUrl(button.dataset.url)));
$('echoRange').addEventListener('input', () => $('echoValue').textContent = `${$('echoRange').value}%`);
$('musicRange').addEventListener('input', () => $('musicValue').textContent = `${$('musicRange').value}%`);
$('effectRange').addEventListener('input', () => $('effectValue').textContent = `${$('effectRange').value}%`);
for (const id of ['titleFontSelect', 'bodyFontSelect', 'titleFontSize', 'subtitleFontSize', 'bodyFontSize', 'fontColor', 'titleRule', 'ttsModel', 'ttsVoice', 'ttsStyle', 'musicStartTime']) {
  const changed = () => {
    if (['ttsModel', 'ttsVoice', 'ttsStyle'].includes(id)) invalidateGeneratedSpeech();
    updatePreviewStyle(); clearTimeout(state.preferenceSaveTimer); state.preferenceSaveTimer = setTimeout(persistEditorSettings, 350);
  };
  $(id).addEventListener('input', changed);
  $(id).addEventListener('change', () => { changed(); persistEditorSettings(); });
}
$('echoRange').addEventListener('change', () => previewSelectedAudio());
$('musicRange').addEventListener('change', () => { persistEditorSettings(); if ($('previewWithMusic').checked) previewSelectedAudio(); });
$('fontColor').addEventListener('input', updatePreviewStyle);
document.querySelectorAll('[data-align-block]').forEach(button => button.addEventListener('click', () => setBlockAlignment(button.dataset.alignBlock, button.dataset.alignValue)));
document.querySelectorAll('[data-valign-block]').forEach(button => button.addEventListener('click', () => setBlockVerticalAlignment(button.dataset.valignBlock, button.dataset.valignValue)));
for (const block of document.querySelectorAll('.design-block')) {
  block.addEventListener('pointerdown', startDesignPointer);
  block.addEventListener('pointermove', moveDesignPointer);
  block.addEventListener('pointerup', endDesignPointer);
  block.addEventListener('pointercancel', endDesignPointer);
  block.addEventListener('keydown', handleDesignKey);
  block.addEventListener('dblclick', beginInlineEdit);
  block.addEventListener('click', () => selectDesignBlock(block.dataset.block));
}
window.addEventListener('resize', updatePreviewStyle);

(async () => {
  try { state.settings = await window.nur.getSettings(); updateSettingsDisplay(); await loadMediaCatalogs(); }
  catch (e) { toast(`Ayarlar yüklenemedi: ${e.message}`); }
})();
