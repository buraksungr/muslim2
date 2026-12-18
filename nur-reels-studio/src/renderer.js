const $ = id => document.getElementById(id);
const state = { rows: [], filePath: '', selected: -1, settings: {}, audioPath: '', audioDuration: 0, audioSource: '', uploadedAudioPath: '', uploadedAudioName: '', audioRanges: new Map(), generatedSpeechByItem: new Map(), waveformSamples: null, waveformSampleRate: 100, audioPreviewDirectory: '', echoPreviewEnabled: true, selectedBlock: null, drag: null, lastWallpaper: '', lastMusic: '', wallpapersByIndex: new Map(), musicByIndex: new Map(), wallpaperCatalog: { files: [], rejected: [] }, musicCatalog: { files: [], rejected: [] }, previewWarnings: [], previewToken: 0, imageToken: 0, busy: false, captions: null, captionByItem: new Map(), motionPaused: true, motionPreviewTime: 0 };
const captionFields = { instagram: 'captionInstagram', tiktok: 'captionTiktok', youtube: 'captionYoutube' };
let toastTimer;
let previewStageObserver = null;
function previewCanvasContext(canvas, clear = false) {
  const stage = state.previewStage;
  if (!canvas || !stage || stage.width <= 0 || stage.height <= 0 || canvas.width <= 0 || canvas.height <= 0) return null;
  const ctx = canvas.getContext('2d');
  if (clear) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); }
  ctx.setTransform(canvas.width / window.nurPreviewStage.LOGICAL_WIDTH, 0, 0, canvas.height / window.nurPreviewStage.LOGICAL_HEIGHT, 0, 0);
  return ctx;
}
function resizePreviewStage(forceRedraw = false) {
  const wrap = $('previewWrap'); const frame = $('previewFrame');
  if (!wrap || !frame || !window.nurPreviewStage) return { width: 0, height: 0 };
  const bounds = wrap.getBoundingClientRect(); const css = getComputedStyle(wrap);
  const availableWidth = bounds.width - parseFloat(css.paddingLeft || 0) - parseFloat(css.paddingRight || 0);
  const availableHeight = bounds.height - parseFloat(css.paddingTop || 0) - parseFloat(css.paddingBottom || 0);
  const size = window.nurPreviewStage.fitPreviewStage(availableWidth, availableHeight);
  const previous = state.previewStage || { width: 0, height: 0 };
  const changed = Math.abs(size.width - previous.width) > .1 || Math.abs(size.height - previous.height) > .1;
  frame.style.setProperty('--stage-w', `${size.width}px`); frame.style.setProperty('--stage-h', `${size.height}px`);
  state.previewStage = size;
  if (!size.width || !size.height) return size;
  const resolution = window.nurPreviewStage.canvasResolution(size.width, size.height, window.devicePixelRatio || 1);
  let canvasChanged = false;
  for (const canvas of [$('previewMotionCanvas'), $('previewTextCanvas')]) {
    if (canvas.width !== resolution.width) { canvas.width = resolution.width; canvasChanged = true; }
    if (canvas.height !== resolution.height) { canvas.height = resolution.height; canvasChanged = true; }
  }
  if (changed || canvasChanged || forceRedraw) requestAnimationFrame(() => {
    if (state.previewStage?.width > 0 && state.previewStage?.height > 0) { drawPreviewText(); drawPreviewMotion(); }
  });
  return size;
}
function initializePreviewStageSizing() {
  const wrap = $('previewWrap'); if (!wrap) return;
  resizePreviewStage(true);
  if (typeof ResizeObserver !== 'undefined') {
    previewStageObserver = new ResizeObserver(() => resizePreviewStage());
    previewStageObserver.observe(wrap);
  }
}
function toast(message) { const el = $('toast'); el.textContent = message; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }
function setStatus(text, kind) { $('statusText').textContent = text; $('statusText').className = kind ? `status-${kind}` : ''; }
function updateButtons() { const has = state.selected >= 0; const toolsUnavailable = Boolean(state.settings.mediaToolsError); $('renderOne').disabled = !has || state.busy || toolsUnavailable; $('renderAll').disabled = !state.rows.length || state.busy || toolsUnavailable; $('makeCaptions').disabled = !has || state.busy; $('generateSpeech').disabled = !has || state.busy; }
function activeItem() { return state.rows[state.selected]; }
function formatTime(s) { if (!Number.isFinite(s)) return '—:—'; const m = Math.floor(s / 60); return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`; }
function getIntroSeconds() { const value = Number($('introSeconds')?.value); return Math.min(.5, Math.max(0, Number.isFinite(value) ? value : .25)); }
function srtTimestamp(seconds) { const ms = Math.max(0, Math.round(seconds * 1000)); return `00:00:${String(Math.floor(ms / 1000)).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; }
function estimateWordTiming(text, duration) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  const total = words.reduce((sum, word) => sum + Math.max(1, word.length), 0);
  let start = 0;
  return words.map(word => { const span = duration * Math.max(1, word.length) / Math.max(1, total); const entry = { text: word, start, duration: span, type: 'EstimatedWordBoundary' }; start += span; return entry; });
}
function escapeHtml(text) { return String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function fileUrl(filePath) { let normalized = String(filePath).split('\\').join('/'); if (/^[a-zA-Z]:\//.test(normalized)) normalized = `/${normalized}`; return `file://${encodeURI(normalized).replace(/#/g, '%23').replace(/\?/g, '%3F')}`; }
function rowKey(index = state.selected) {
  const item = state.rows[index];
  return `${state.filePath || 'session'}::${item?.id ?? index}`;
}
function currentRowText(field, index = state.selected) {
  const row = state.rows[index]; if (!row) return '';
  const override = state.settings.rowOverrides?.[rowKey(index)] || {};
  if (Object.hasOwn(override, field)) return override[field];
  if (field === 'title') return row.title || '';
  if (field === 'subtitle') return row.subtitle || row.kaynak || '';
  return row.metin_tr || '';
}
const READABILITY_PRESETS = { off: 'Kapalı', light: 'Hafif', readable: 'Okunaklı', strong: 'Güçlü', custom: 'Özel' };
function readabilityMarkup(layer) {
  return `<div class="readability-controls" data-readability-layer="${layer}"><label class="field-label">Okunabilirlik hazır ayarı<select data-r-preset><option value="off">Kapalı</option><option value="light">Hafif</option><option value="readable" selected>Okunaklı</option><option value="strong">Güçlü</option><option value="custom">Özel</option></select></label><details><summary>Kontur, halo ve arka plan ayrıntıları</summary><div class="readability-grid"><b class="readability-group-title">Kontur</b><label class="check-label"><input type="checkbox" data-r-setting="stroke.enabled" checked> Konturu aç</label><label>Kalınlık · px<input type="range" min="0" max="24" step="0.5" data-r-setting="stroke.width"></label><label>Renk<input type="color" data-r-setting="stroke.color" value="#000000"></label><label>Yoğunluk · %<input type="range" min="0" max="100" data-r-setting="stroke.opacity"></label><b class="readability-group-title">Gölge / bulanık halo</b><label>Bulanıklık · px<input type="range" min="0" max="60" step="1" data-r-setting="halo.blur"></label><label>Renk<input type="color" data-r-setting="halo.color" value="#000000"></label><label>X kaydırma · px<input type="number" min="-40" max="40" step="1" data-r-setting="halo.offsetX"></label><label>Y kaydırma · px<input type="number" min="-40" max="40" step="1" data-r-setting="halo.offsetY"></label><label>Yoğunluk · %<input type="range" min="0" max="100" data-r-setting="halo.opacity"></label><b class="readability-group-title">Yazı arkası yumuşak karartma</b><label>Opaklık · %<input type="range" min="0" max="80" data-r-setting="backdrop.opacity"></label><label>Genişlik payı · px<input type="number" min="0" max="120" step="2" data-r-setting="backdrop.padding"></label><label>Bulanıklık · px<input type="range" min="0" max="40" data-r-setting="backdrop.blur"></label></div></details></div>`;
}
function setReadabilityControls(layer, value) {
  const container = document.querySelector(`[data-readability-layer="${layer}"]`); if (!container) return;
  const settings = value || window.nurTextRenderer.presetReadability('readable');
  for (const input of container.querySelectorAll('[data-r-setting]')) {
    const [group, property] = input.dataset.rSetting.split('.'); const raw = settings[group]?.[property];
    if (input.type === 'checkbox') input.checked = raw !== false;
    else if (raw !== undefined && raw !== null) input.value = raw;
  }
  const choice = Object.entries({ off: window.nurTextRenderer.presetReadability('off'), light: window.nurTextRenderer.presetReadability('light'), readable: window.nurTextRenderer.presetReadability('readable'), strong: window.nurTextRenderer.presetReadability('strong') }).find(([, preset]) => JSON.stringify(preset) === JSON.stringify(settings));
  container.querySelector('[data-r-preset]').value = choice?.[0] || 'custom';
}
function readabilitySettings(layer) {
  const container = document.querySelector(`[data-readability-layer="${layer}"]`);
  if (!container) return window.nurTextRenderer.presetReadability('readable');
  const result = { stroke: {}, halo: {}, backdrop: {} };
  for (const input of container.querySelectorAll('[data-r-setting]')) {
    const [group, property] = input.dataset.rSetting.split('.');
    result[group][property] = input.type === 'checkbox' ? input.checked : input.type === 'color' ? input.value : Number(input.value);
  }
  return result;
}
function initializeReadabilityControls(settings = {}) {
  for (const layer of ['title', 'subtitle', 'body']) {
    const group = document.querySelector(`.text-control-group:has(#${layer}Visible)`);
    const apply = group?.querySelector('.apply-all'); if (!group || !apply) continue;
    if (!group.querySelector(`[data-readability-layer="${layer}"]`)) apply.insertAdjacentHTML('beforebegin', readabilityMarkup(layer));
    setReadabilityControls(layer, settings[`${layer}Readability`] || window.nurTextRenderer.presetReadability('readable'));
    const container = group.querySelector(`[data-readability-layer="${layer}"]`);
    container.querySelector('[data-r-preset]').addEventListener('change', event => {
      if (event.target.value !== 'custom') setReadabilityControls(layer, window.nurTextRenderer.presetReadability(event.target.value));
      updateReadabilityPreview();
    });
    container.querySelectorAll('[data-r-setting]').forEach(input => {
      const changed = () => { container.querySelector('[data-r-preset]').value = 'custom'; updateReadabilityPreview(); };
      input.addEventListener('input', changed); input.addEventListener('change', changed);
    });
  }
}
function updateReadabilityPreview() {
  for (const layer of ['title', 'subtitle', 'body']) state.settings[`${layer}Readability`] = readabilitySettings(layer);
  updatePreviewStyle(); clearTimeout(state.readabilitySaveTimer); state.readabilitySaveTimer = setTimeout(persistEditorSettings, 350);
}
function activeTextSettings() {
  const s = state.settings;
  return {
    layout: window.nurLayout.normalizeLayout(s.layout || window.nurLayout.DEFAULT_LAYOUT),
    titleFontFamily: $('titleFontSelect').value || s.titleFontFamily || 'Nur Cormorant Garamond',
    subtitleFontFamily: $('subtitleFontSelect').value || s.subtitleFontFamily || 'Nur Lora',
    bodyFontFamily: $('bodyFontSelect').value || s.bodyFontFamily || 'Nur Lora',
    titleFontSize: Number($('titleFontSize').value) || 72,
    subtitleFontSize: Number($('subtitleFontSize').value) || 30,
    bodyFontSize: Number($('bodyFontSize').value) || 60,
    titleColor: $('titleColor').value || s.titleColor || '#D9B26A',
    subtitleColor: $('subtitleColor').value || s.subtitleColor || '#F1E6CD',
    bodyColor: $('bodyColor').value || s.bodyColor || '#FFFFFF',
    titleReadability: readabilitySettings('title'), subtitleReadability: readabilitySettings('subtitle'), bodyReadability: readabilitySettings('body'),
    titleVisible: $('titleVisible').checked, subtitleVisible: $('subtitleVisible').checked, bodyVisible: $('bodyVisible').checked,
    titleRule: $('titleRule').checked, titleRulePosition: $('titleRulePosition').value, titleRuleLength: (Number($('titleRuleLength').value) || 42) / 100, titleRuleThickness: Number($('titleRuleThickness').value) || 2, highlightWord: $('highlightWord').value.trim(), highlightColor: $('highlightColor').value || '#D9B26A',
  };
}
function editorStyleSettings() { return activeTextSettings(); }
function previewMotionSettings() {
  const saved = state.settings.motion || window.nurMotion.DEFAULT_MOTION;
  const number = id => Number($(id).value);
  return {
    ...saved,
    enabled: $('motionEnabled').checked,
    zoomEnabled: $('zoomEnabled').checked, zoomAmount: number('zoomAmount'), zoomDirection: $('zoomDirection').value,
    zoomCenterMode: $('zoomCenterMode').value,
    particlesEnabled: $('particlesEnabled').checked, particleType: $('particleType').value, particleCount: number('particleCount'),
    particleSpeed: number('particleSpeed') / 100, particleMinSize: number('particleMinSize'), particleMaxSize: number('particleMaxSize'),
    particleOpacityMin: number('particleOpacityMin') / 100, particleOpacityMax: number('particleOpacityMax') / 100,
    particleDirection: $('particleDirection').value, particleSway: number('particleSway') / 100,
    particleTwinkle: $('particleTwinkle').checked ? .32 : 0, particleBlur: number('particleBlur') / 100,
  };
}
function previewSceneTime() {
  if (state.motionPaused) return state.motionPreviewTime || 0;
  return ((performance.now() - (state.motionStartedAt || performance.now())) / 1000) % Math.max(1, state.previewDuration || 30);
}
function drawPreviewMotion(time = previewSceneTime()) {
  const canvas = $('previewMotionCanvas'); const ctx = previewCanvasContext(canvas);
  if (!ctx) return;
  const image = $('previewWallpaper');
  const motion = previewMotionSettings(); const style = activeTextSettings();
  const duration = Math.max(1, state.previewDuration || state.audioDuration || 30);
  window.nurMotion.drawMotionBackground(ctx, image.complete && image.naturalWidth ? image : null, time, duration, motion);
  window.nurMotion.drawLightEffects(ctx, time % 8, Number($('effectRange').value) / 100, 1080, 1920);
  const item = activeItem();
  const seed = `${state.selected}:${item?.id ?? 0}:${state.filePath}`;
  if (!state.previewParticles || state.previewParticleSeed !== seed) {
    state.previewParticles = window.nurMotion.createParticles(motion.particleCount, `${seed}:${motion.particleType}:${motion.particleCount}`, style.layout);
    state.previewParticleSeed = seed;
  }
  window.nurMotion.drawParticles(ctx, time, duration, motion, style.layout, seed, state.previewParticles);
  const center = motion.zoomCenterMode === 'custom' ? motion.zoomCenter : { x: .5, y: .5 };
  const marker = $('zoomCenterMarker'); marker.style.left = `${center.x * 100}%`; marker.style.top = `${center.y * 100}%`;
  marker.classList.toggle('hidden', $('zoomCenterMode').value !== 'custom' || !$('zoomEnabled').checked);
}
function drawPreviewText() {
  const canvas = $('previewTextCanvas'); const ctx = previewCanvasContext(canvas, true);
  const item = activeItem();
  if (ctx) window.nurTextRenderer.drawTextFrame(ctx, {
    title: currentRowText('title'), subtitle: currentRowText('subtitle'), text: currentRowText('body'), style: activeTextSettings(),
  });
  const layout = activeTextSettings().layout;
  for (const [key, id] of [['title','previewTitleBlock'],['subtitle','previewSubtitleBlock'],['body','previewBodyBlock']]) {
    const box=layout[key], el=$(id); el.style.left=`${box.x}%`; el.style.top=`${box.y}%`; el.style.width=`${box.w}%`; el.style.height=`${box.h}%`;
    el.dataset.align=box.align; el.dataset.valign=box.valign; el.classList.toggle('is-selected',key===state.selectedBlock);
  }
  updateAlignmentButtons();
  void item;
}
function updatePreviewStyle() { drawPreviewText(); drawPreviewMotion(); }
function updateAlignmentButtons() {
  const layout=window.nurLayout.normalizeLayout(state.settings.layout||window.nurLayout.DEFAULT_LAYOUT);
  const block = $('alignBlockSelect').value || state.selectedBlock || 'body';
  document.querySelectorAll('[data-align-value]').forEach(button=>button.classList.toggle('active',layout[block]?.align===button.dataset.alignValue));
  document.querySelectorAll('[data-valign-value]').forEach(button=>button.classList.toggle('active',layout[block]?.valign===button.dataset.valignValue));
}
function changeLayout(update, persist = true) {
  state.settings.layout = window.nurLayout.normalizeLayout(update(state.settings.layout || window.nurLayout.DEFAULT_LAYOUT));
  drawPreviewText();
  if (persist) { clearTimeout(state.layoutSaveTimer); state.layoutSaveTimer = setTimeout(persistEditorSettings, 280); }
}
function selectDesignBlock(block) {
  state.selectedBlock = block || null;
  document.querySelectorAll('.design-block').forEach(el => el.classList.toggle('is-selected', Boolean(block) && el.dataset.block === block));
  if (block) { $('alignBlockSelect').value = block; blockElement(block)?.focus({ preventScroll: true }); }
  updateAlignmentButtons();
}
function blockElement(block) { return $(`preview${block[0].toUpperCase()}${block.slice(1)}Block`); }
function clearSmartGuides() { const svg = $('smartGuides'); if (svg) { svg.replaceChildren(); svg.classList.add('hidden'); } }
function renderSmartGuides(guides = [], gaps = []) {
  const svg = $('smartGuides'); svg.replaceChildren();
  for (const guide of guides) {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    if (guide.axis === 'x') { line.setAttribute('x1', guide.value); line.setAttribute('x2', guide.value); line.setAttribute('y1', '0'); line.setAttribute('y2', '177.78'); }
    else { line.setAttribute('x1', '0'); line.setAttribute('x2', '100'); line.setAttribute('y1', String(guide.value * 1.7778)); line.setAttribute('y2', String(guide.value * 1.7778)); }
    line.setAttribute('class', guide.central ? 'guide-line central' : 'guide-line'); svg.append(line);
  }
  for (const gap of gaps) {
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', String(gap.axis === 'x' ? gap.at : gap.cross)); text.setAttribute('y', String(gap.axis === 'x' ? gap.cross : gap.at)); text.setAttribute('class', 'guide-gap'); text.textContent = `${gap.value} px`; svg.append(text);
  }
  svg.classList.toggle('hidden', !guides.length && !gaps.length);
}
function startDesignPointer(event) {
  const block = event.target.closest('.design-block');
  if (!block || event.target.closest('[contenteditable="true"]')) return;
  event.preventDefault(); const key = block.dataset.block; selectDesignBlock(key);
  const rect = $('previewFrame').getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const corner = event.target.closest('[data-corner]')?.dataset.corner || '';
  state.drag = { key, corner, lastX: event.clientX, lastY: event.clientY, logicalDeltaX: 0, logicalDeltaY: 0, initial: window.nurLayout.normalizeLayout(state.settings.layout), pointerId: event.pointerId };
  if (block.setPointerCapture && Number.isFinite(event.pointerId)) { try { block.setPointerCapture(event.pointerId); } catch {} }
}
function moveDesignPointer(event) {
  if (!state.drag) return;
  const drag = state.drag; const rect = $('previewFrame').getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const delta = window.nurPreviewStage.screenDeltaToLogical(event.clientX - drag.lastX, event.clientY - drag.lastY, rect.width, rect.height);
  drag.logicalDeltaX += delta.x; drag.logicalDeltaY += delta.y; drag.lastX = event.clientX; drag.lastY = event.clientY;
  if (Math.abs(drag.logicalDeltaX) + Math.abs(drag.logicalDeltaY) > 2) blockElement(drag.key).classList.add('is-dragging');
  const proposed = drag.corner
    ? window.nurLayout.resizeLayoutByPreviewDelta(drag.initial, drag.key, drag.corner, drag.logicalDeltaX, drag.logicalDeltaY, window.nurPreviewStage.LOGICAL_WIDTH, window.nurPreviewStage.LOGICAL_HEIGHT)
    : window.nurLayout.moveLayoutByPreviewDelta(drag.initial, drag.key, drag.logicalDeltaX, drag.logicalDeltaY, window.nurPreviewStage.LOGICAL_WIDTH, window.nurPreviewStage.LOGICAL_HEIGHT);
  const snapped = window.nurSmartGuides.snapLayout(proposed, drag.key, { width: rect.width, height: rect.height, corner: drag.corner, enabled: $('smartGuidesEnabled').checked, altKey: event.altKey });
  renderSmartGuides(snapped.guides, snapped.gaps);
  changeLayout(() => snapped.layout, false);
}
function endDesignPointer(event) {
  if (!state.drag || (event && event.pointerId !== state.drag.pointerId)) return;
  const key=state.drag.key; blockElement(key).classList.remove('is-dragging'); state.drag=null; clearSmartGuides(); void persistEditorSettings();
}
function handleDesignKey(event) {
  if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return;
  event.preventDefault(); const block = event.currentTarget; selectDesignBlock(block.dataset.block); const step=event.shiftKey?10:1;
  const dx=event.key==='ArrowLeft'?-step:event.key==='ArrowRight'?step:0;
  const dy=event.key==='ArrowUp'?-step:event.key==='ArrowDown'?step:0;
  const rect = $('previewFrame').getBoundingClientRect();
  const proposed = window.nurLayout.moveLayoutByPixels(state.settings.layout, block.dataset.block, dx, dy);
  const snapped = window.nurSmartGuides.snapLayout(proposed, block.dataset.block, { width: rect.width, height: rect.height, enabled: $('smartGuidesEnabled').checked, altKey: event.altKey });
  renderSmartGuides(snapped.guides, snapped.gaps); changeLayout(() => snapped.layout);
  clearTimeout(state.guideHideTimer); state.guideHideTimer = setTimeout(clearSmartGuides, 650);
}
function beginInlineEdit(event) {
  const block = event.currentTarget;
  if (block.querySelector('[contenteditable="true"]')) return;
  const layer = block.dataset.block; const field = layer === 'body' ? 'body' : layer;
  const editor = document.createElement('div'); editor.className = 'inline-text-editor'; editor.contentEditable = 'true'; editor.textContent = currentRowText(field);
  editor.setAttribute('aria-label', `${field} metnini düzenle`); block.append(editor); editor.focus();
  const save = () => { if (!editor.isConnected) return; saveActiveRowText(field, editor.innerText); editor.remove(); };
  editor.addEventListener('input', () => { $(`${field}Text`).value = editor.innerText; saveActiveRowText(field, editor.innerText); });
  editor.addEventListener('blur', save, { once: true });
  editor.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); editor.blur(); } if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); editor.blur(); } });
}
function deselectOnBlankPointer(event) {
  if (event.target.closest('.design-block, .settings, button, input, textarea, select, [contenteditable="true"], .top-actions, .window-controls')) return;
  selectDesignBlock(null); clearSmartGuides();
}
function saveActiveRowText(field, value) {
  if (state.selected < 0) return;
  const key=rowKey(); state.settings.rowOverrides ||= {}; state.settings.rowOverrides[key] ||= {};
  state.settings.rowOverrides[key][field]=value;
  if(field==='body'){state.generatedSpeechByItem.delete(state.selected);}
  drawPreviewText(); renderList();
  clearTimeout(state.rowTextSaveTimer); state.rowTextSaveTimer=setTimeout(persistEditorSettings,300);
}
function setBlockAlignment(block, align) { changeLayout(layout=>{const next=window.nurLayout.normalizeLayout(layout);next[block].align=align;return next;}); }
function setBlockVerticalAlignment(block, valign) { changeLayout(layout=>{const next=window.nurLayout.normalizeLayout(layout);next[block].valign=valign;return next;}); }
function setBlockHorizontalAlignment(align) { setBlockAlignment($('alignBlockSelect').value,align); }
function applyTextToAll(field) {
  const value=$(`${field}Text`).value; state.settings.rowOverrides ||= {};
  state.rows.forEach((_row,index)=>{const key=rowKey(index);state.settings.rowOverrides[key] ||= {};state.settings.rowOverrides[key][field]=value;});
  drawPreviewText();renderList();void persistEditorSettings();toast('Metin tüm satırlara uygulandı.');
}
function updateSelectedTextInputs() {
  for(const field of ['title','subtitle','body']) $(`${field}Text`).value=currentRowText(field);
}
function previewTextSettingsFromControls() {
  state.settings.titleFontFamily=$('titleFontSelect').value; state.settings.subtitleFontFamily=$('subtitleFontSelect').value; state.settings.bodyFontFamily=$('bodyFontSelect').value;
  state.settings.titleFontSize=Number($('titleFontSize').value)||72; state.settings.subtitleFontSize=Number($('subtitleFontSize').value)||30; state.settings.bodyFontSize=Number($('bodyFontSize').value)||60;
  state.settings.titleColor=$('titleColor').value;state.settings.subtitleColor=$('subtitleColor').value;state.settings.bodyColor=$('bodyColor').value;
  state.settings.titleVisible=$('titleVisible').checked;state.settings.subtitleVisible=$('subtitleVisible').checked;state.settings.bodyVisible=$('bodyVisible').checked;
  state.settings.titleRule=$('titleRule').checked;state.settings.highlightWord=$('highlightWord').value.trim();state.settings.highlightColor=$('highlightColor').value;
  for (const layer of ['title','subtitle','body']) state.settings[`${layer}Readability`] = readabilitySettings(layer);
}
function syncColourInput(colorId, hexId, source) {
  const color=$(colorId),hex=$(hexId);
  const valid=value=>/^#[0-9a-fA-F]{6}$/.test(value);
  if(source==='color') hex.value=color.value.toUpperCase(); else if(valid(hex.value)){color.value=hex.value;hex.value=hex.value.toUpperCase();} else {hex.setCustomValidity('HEX biçimi #RRGGBB olmalı.');return;}
  hex.setCustomValidity(''); previewTextSettingsFromControls();updatePreviewStyle();void persistEditorSettings();
}
function motionSettingsFromControls() {
  const prior=state.settings.motion||window.nurMotion.DEFAULT_MOTION;
  state.settings.motion={...prior,enabled:$('motionEnabled').checked,zoomEnabled:$('zoomEnabled').checked,zoomAmount:Number($('zoomAmount').value),zoomDirection:$('zoomDirection').value,zoomCenterMode:$('zoomCenterMode').value,
    particlesEnabled:$('particlesEnabled').checked,particleType:$('particleType').value,particleCount:Number($('particleCount').value),particleSpeed:Number($('particleSpeed').value)/100,particleMinSize:Number($('particleMinSize').value),particleMaxSize:Number($('particleMaxSize').value),particleOpacityMin:Number($('particleOpacityMin').value)/100,particleOpacityMax:Number($('particleOpacityMax').value)/100,particleDirection:$('particleDirection').value,particleSway:Number($('particleSway').value)/100,particleTwinkle:$('particleTwinkle').checked ? .32 : 0,particleBlur:Number($('particleBlur').value)/100};
  drawPreviewMotion();clearTimeout(state.motionSaveTimer);state.motionSaveTimer=setTimeout(persistEditorSettings,300);
}
function playMotionPreview() {
  state.motionPaused=false;state.motionStartedAt=performance.now()-(state.motionPreviewTime||0)*1000;$('toggleMotionPreview').textContent='Hareketi durdur';
  if(state.motionFrameRequest)return;
  const tick=now=>{if(state.motionPaused){state.motionFrameRequest=0;return;}if(!state.lastMotionDraw||now-state.lastMotionDraw>32){drawPreviewMotion();state.lastMotionDraw=now;}state.motionFrameRequest=requestAnimationFrame(tick);};
  state.motionFrameRequest=requestAnimationFrame(tick);
}
function stopMotionPreview() { const at=previewSceneTime();state.motionPreviewTime=at;state.motionPaused=true;$('toggleMotionPreview').textContent='Hareketi oynat';drawPreviewMotion(at); }
function setZoomCenter(event) {
  if($('zoomCenterMode').value!=='custom'||!$('zoomEnabled').checked)return;
  if(event.target.closest('.design-block')||event.target.closest('button'))return;
  const rect=$('previewFrame').getBoundingClientRect();const x=(event.clientX-rect.left)/rect.width;const y=(event.clientY-rect.top)/rect.height;
  state.settings.motion ||= {...window.nurMotion.DEFAULT_MOTION};state.settings.motion.zoomCenter={x:Math.max(0,Math.min(1,x)),y:Math.max(0,Math.min(1,y))};drawPreviewMotion();void persistEditorSettings();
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
  const saved = state.selected >= 0 ? state.captionByItem.get(rowKey()) : null;
  if (saved) enableCaptions(saved, saved.reason || 'Bu satırın açıklamaları.');
  else {
    for (const id of Object.values(captionFields)) { $(id).value = ''; $(id).disabled = true; }
    document.querySelectorAll('[data-copy]').forEach(el => el.disabled = true);
    $('captionNotice').classList.add('hidden'); state.captions = null;
  }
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
  updateSelectedTextInputs();
  state.previewParticles = null; state.previewParticleSeed = '';
  drawPreviewText(); drawPreviewMotion();
}
function audioRangeKey(filePath, owner = state.audioOwner ?? state.selected) { return `${owner}::${filePath}`; }
function persistTrimRange() {
  if (!state.audioPath) return;
  state.audioRanges.set(audioRangeKey(state.audioPath), { start: state.trimStart, end: state.trimEnd });
  clearTimeout(state.trimSaveTimer);
  state.trimSaveTimer = setTimeout(persistEditorSettings, 350);
}
function updateTrimControls() {
  $('trimStart').value = state.trimStart.toFixed(2);
  $('trimEnd').value = state.trimEnd.toFixed(2);
  const duration = Math.max(.01, state.audioDuration || .01);
  $('trimStartHandle').style.left = `calc(${Math.max(0, Math.min(100, state.trimStart / duration * 100))}% - 6px)`;
  $('trimEndHandle').style.left = `calc(${Math.max(0, Math.min(100, state.trimEnd / duration * 100))}% - 6px)`;
  updateAudioSelectionSummary(); drawWaveform();
}
function updateAudioSelectionSummary() {
  if (!state.audioDuration) { $('audioSelectionSummary').textContent = 'Seçilen: — · videoya girecek süre ≈ —'; return; }
  const format = (value, digits = 2) => Number(value).toLocaleString('tr-TR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const selected = state.trimEnd - state.trimStart; const musicTail = Number($('musicTailSeconds').value); const musicIntro = Number($('musicIntroSeconds').value); const video = selected + getIntroSeconds() + (Number.isFinite(musicIntro) ? musicIntro : 0) + (Number.isFinite(musicTail) ? musicTail : 3);
  $('audioSelectionSummary').textContent = `Seçilen: ${format(state.trimStart)} – ${format(state.trimEnd)} sn (${format(selected, 1)} sn), videoya girecek süre ≈ ${format(video, 2)} sn`;
}
function drawWaveform() {
  const canvas = $('audioWaveform'); if (!canvas) return;
  const ctx = canvas.getContext('2d'); const width = canvas.width; const height = canvas.height; const ruler = 22; const waveHeight = height - ruler; const middle = waveHeight / 2;
  ctx.clearRect(0, 0, width, height); ctx.fillStyle = '#091113'; ctx.fillRect(0, 0, width, height);
  if (!state.waveformSamples?.length || !state.audioDuration) return;
  const startX = Math.floor(state.trimStart / state.audioDuration * width);
  const endX = Math.ceil(state.trimEnd / state.audioDuration * width);
  const samples = state.waveformSamples;
  let maxPeak = 0; for (const sample of samples) maxPeak = Math.max(maxPeak, Math.abs(sample)); maxPeak = Math.max(1, maxPeak);
  ctx.fillStyle = '#101b1c'; ctx.fillRect(0, 0, width, waveHeight);
  ctx.fillStyle = '#263127'; ctx.fillRect(startX, 0, Math.max(1, endX - startX), waveHeight);
  const drawSamples = () => {
    ctx.beginPath();
    for (let x = 0; x < width; x++) {
      const from = Math.floor(x / width * samples.length); const to = Math.max(from + 1, Math.floor((x + 1) / width * samples.length));
      let peak = 0; for (let i = from; i < Math.min(to, samples.length); i++) peak = Math.max(peak, Math.abs(samples[i]));
      const amplitude = Math.min(middle - 4, peak / maxPeak * (middle - 5));
      ctx.moveTo(x + .5, middle - amplitude); ctx.lineTo(x + .5, middle + amplitude);
    }
    ctx.stroke();
  };
  ctx.lineWidth = 1.2; ctx.strokeStyle = '#8ba49a'; ctx.globalAlpha = .28; drawSamples();
  ctx.save(); ctx.beginPath(); ctx.rect(startX, 0, Math.max(1, endX - startX), waveHeight); ctx.clip();
  ctx.globalAlpha = 1; ctx.strokeStyle = '#e4c987'; drawSamples(); ctx.restore(); ctx.globalAlpha = 1;
  ctx.strokeStyle = '#efd08d'; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(startX, 0); ctx.lineTo(startX, waveHeight); ctx.moveTo(endX, 0); ctx.lineTo(endX, waveHeight); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#142022'; ctx.fillRect(0, waveHeight, width, ruler); ctx.strokeStyle = '#40504b'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, waveHeight + .5); ctx.lineTo(width, waveHeight + .5); ctx.stroke();
  ctx.font = '10px Arial'; ctx.textBaseline = 'top'; ctx.fillStyle = '#9eada6';
  for (let second = 0; second <= state.audioDuration; second += 5) {
    const x = second / state.audioDuration * width; ctx.fillRect(x, waveHeight, 1, 5); ctx.fillText(String(second), Math.min(width - 18, x + 3), waveHeight + 7);
  }
  if (Number.isFinite(state.waveCursorTime) && state.waveCursorTime >= 0) {
    const cursorX = Math.max(0, Math.min(width, state.waveCursorTime / state.audioDuration * width));
    ctx.strokeStyle = '#fff9e8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cursorX, 0); ctx.lineTo(cursorX, waveHeight); ctx.stroke();
  }
}
async function cleanupAudioPreview() {
  const player = $('audioPreviewPlayer'); player.pause(); player.removeAttribute('src');
  if (state.audioPreviewDirectory) { await window.nur.cleanupPreviewAudio(state.audioPreviewDirectory); state.audioPreviewDirectory = ''; }
}
function clearActiveAudio() {
  state.audioToken = (state.audioToken || 0) + 1;
  $('audioSourcePlayer').pause(); $('toggleAudioPlayback').textContent='Oynat';
  state.audioPath = ''; state.audioDuration = 0; state.audioSource = ''; state.audioOwner=null; state.waveformSamples = null; state.trimStart = 0; state.trimEnd = 0; state.waveCursorTime=null;
  $('audioEditingControls').classList.add('hidden'); $('audioEmpty').classList.remove('hidden'); $('clearAudio').disabled = !state.uploadedAudioPath;
  $('audioInfo').textContent = 'Ses dosyası yükle veya seçili satırın metnini Gemini TTS ile üret.';
  $('durationText').textContent = 'ses seçilince';
  cleanupAudioPreview(); updateTrimControls();
}
async function setActiveAudio({ filePath, audioPath, duration, source, label, owner }) {
  filePath = filePath || audioPath;
  void cleanupAudioPreview();
  const token = state.audioToken = (state.audioToken || 0) + 1;
  state.audioPath = filePath; state.audioDuration = duration; state.audioSource = source; state.audioOwner = owner;
  state.waveCursorTime = null;
  const saved = state.audioRanges.get(audioRangeKey(filePath, owner));
  state.trimStart = Math.max(0, Math.min(duration, saved?.start || 0));
  state.trimEnd = Math.max(state.trimStart + .01, Math.min(duration, saved?.end || duration));
  $('audioEditingControls').classList.remove('hidden'); $('audioEmpty').classList.add('hidden');
  $('clearAudio').disabled = !state.uploadedAudioPath;
  const sourcePlayer = $('audioSourcePlayer'); sourcePlayer.pause(); sourcePlayer.src = fileUrl(filePath); sourcePlayer.load(); $('toggleAudioPlayback').textContent = 'Oynat';
  $('audioInfo').textContent = `${label} · ${duration.toFixed(2)} sn${source === 'gemini-cache' ? ' · önbellekten' : ''}`;
  updateDurationSummary();
  updateTrimControls();
  try {
    const result = await window.nur.readWaveform(filePath);
    if (token !== state.audioToken) return;
    const binary = atob(result.samples); const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    state.waveformSamples = new Int16Array(bytes.buffer);
    state.waveformSampleRate = result.sampleRate;
    drawWaveform(); setAccordionOpen('trim', true); $('audioEditor').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } catch (error) { toast(`Dalga biçimi okunamadı: ${error.message}`); }
}
async function activateAudioForItem(index) {
  if (state.uploadedAudioPath) {
    const duration = state.uploadedAudioDuration || (await window.nur.measureAudio(state.uploadedAudioPath)).duration;
    await setActiveAudio({ filePath: state.uploadedAudioPath, duration, source: 'upload', label: state.uploadedAudioName || 'Yüklenen ses', owner: index });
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
  updateDurationSummary();
}
async function toggleAudioPlayback() {
  if (!state.audioPath) return;
  const player=$('audioSourcePlayer');
  if (!player.paused) { player.pause(); $('toggleAudioPlayback').textContent='Oynat'; return; }
  await cleanupAudioPreview();
  if (player.currentTime < state.trimStart || player.currentTime >= state.trimEnd) player.currentTime=state.trimStart;
  player.loop = $('loopSelection').checked;
  try { await player.play(); $('toggleAudioPlayback').textContent='Durdur'; }
  catch(error){toast(`Ses çalınamadı: ${error.message}`);}
}
function updateWaveCursor(time) { state.waveCursorTime=Math.max(0,Math.min(state.audioDuration,time));drawWaveform(); }
function setTrimStartAtCursor() { if (state.audioDuration) setTrimRange(Math.min(state.waveCursorTime ?? state.trimStart, state.trimEnd - .05), state.trimEnd); }
function setTrimEndAtCursor() { if (state.audioDuration) setTrimRange(state.trimStart, Math.max(state.waveCursorTime ?? state.trimEnd, state.trimStart + .05)); }
async function generateSpeechForItem(index) {
  const item = state.rows[index]; if (!item) throw new Error('Önce içerik satırı seçin.');
  if (state.uploadedAudioPath) return { audioPath: state.uploadedAudioPath, duration: state.uploadedAudioDuration, upload: true };
  let speech = state.generatedSpeechByItem.get(index);
  if (!speech) {
    $('generateSpeech').disabled = true; $('generateSpeech').textContent = 'Gemini TTS hazırlanıyor…';
    try {
      await persistEditorSettings();
      speech = await window.nur.createSpeech({ text: currentRowText('body', index) || item.metin_tr });
      state.generatedSpeechByItem.set(index, speech);
    } finally { $('generateSpeech').textContent = '♫ Sesi üret'; updateButtons(); }
  }
  if (state.selected === index) await setActiveAudio({ ...speech, source: speech.cacheHit ? 'gemini-cache' : 'gemini', label: `Gemini TTS · ${state.settings.ttsVoice || 'Neno'}`, owner: index });
  return speech;
}
async function previewSelectedAudio(echoEnabled = state.echoPreviewEnabled) {
  if (!state.audioPath) { toast('Önce sesi üretin veya bir ses dosyası yükleyin.'); return; }
  $('audioSourcePlayer').pause(); $('toggleAudioPlayback').textContent='Oynat';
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
      introSeconds: getIntroSeconds(), musicIntroSeconds: Number($('musicIntroSeconds').value) || 0, musicTailSeconds: Number($('musicTailSeconds').value), musicFadeOutSeconds: Number($('musicFadeOutSeconds').value),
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
  else if (state.waveDrag === 'end') setTrimRange(state.trimStart, Math.max(time, state.trimStart + .05));
  else if (state.waveDrag === 'range') setTrimRange(Math.min(state.waveRangeAnchor, time), Math.max(state.waveRangeAnchor, time));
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
  if (state.audioDuration) updateDurationSummary(); else $('durationText').textContent = 'ses seçilince';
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
  $('smartGuidesEnabled').checked = s.smartGuidesEnabled !== false;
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
  $('subtitleFontSelect').value = s.subtitleFontFamily || 'Nur Lora'; $('bodyFontSelect').value = s.bodyFontFamily || 'Nur Lora';
  $('titleFontSize').value = s.titleFontSize || 72; $('subtitleFontSize').value = s.subtitleFontSize || 30;
  $('bodyFontSize').value = s.bodyFontSize || 60; $('titleRule').checked = s.titleRule !== false; $('titleRulePosition').value = s.titleRulePosition || 'title'; $('titleRuleLength').value = Math.round((s.titleRuleLength ?? .42) * 100); $('titleRuleThickness').value = s.titleRuleThickness ?? 2;
  for (const [id,key,fallback] of [['titleColor','titleColor','#D9B26A'],['subtitleColor','subtitleColor','#F1E6CD'],['bodyColor','bodyColor','#FFFFFF'],['highlightColor','highlightColor','#D9B26A']]) $(id).value=s[key]||fallback;
  for (const [id,key] of [['titleVisible','titleVisible'],['subtitleVisible','subtitleVisible'],['bodyVisible','bodyVisible']]) $(id).checked=s[key]!==false;
  $('titleColorHex').value=$('titleColor').value.toUpperCase(); $('subtitleColorHex').value=$('subtitleColor').value.toUpperCase(); $('bodyColorHex').value=$('bodyColor').value.toUpperCase();
  $('highlightWord').value=s.highlightWord||'';
  $('musicStartTime').value = Number(s.musicStart || 0);
  for (const [id, key, fallback] of [['musicIntroSeconds','musicIntroSeconds',0],['musicTailSeconds','musicTailSeconds',3],['musicFadeOutSeconds','musicFadeOutSeconds',2]]) $(id).value = s[key] ?? fallback;
  for (const layer of ['title','subtitle','body']) setReadabilityControls(layer, s[`${layer}Readability`] || window.nurTextRenderer.presetReadability('readable'));
  $('introSeconds').value = Math.min(.5, Math.max(0, Number.isFinite(Number(s.introSeconds)) ? Number(s.introSeconds) : .25));
  $('echoRange').value = Math.round(Number(s.echo ?? .42) * 100); $('echoValue').textContent = `${$('echoRange').value}%`;
  $('musicRange').value = Math.round(Number(s.musicVolume ?? .22) * 100); $('musicValue').textContent = `${$('musicRange').value}%`;
  $('effectRange').value = Math.round(Number(s.effectIntensity ?? .65) * 100); $('effectValue').textContent = `${$('effectRange').value}%`;
  const motion={...window.nurMotion.DEFAULT_MOTION,...(s.motion||{})}; state.settings.motion=motion;
  $('motionEnabled').checked=motion.enabled!==false; $('zoomEnabled').checked=motion.zoomEnabled!==false; $('zoomAmount').value=motion.zoomAmount??6;
  $('zoomAmountValue').textContent=`${$('zoomAmount').value}%`; $('zoomDirection').value=motion.zoomDirection||'in'; $('zoomCenterMode').value=motion.zoomCenterMode||'middle';
  $('particlesEnabled').checked=motion.particlesEnabled!==false; $('particleType').value=motion.particleType||'dust'; $('particleCount').value=motion.particleCount||40;
  $('particleSpeed').value=Math.round((motion.particleSpeed??.14)*100); $('particleMinSize').value=motion.particleMinSize||1; $('particleMaxSize').value=motion.particleMaxSize||4;
  $('particleOpacityMin').value=Math.round((motion.particleOpacityMin??.25)*100); $('particleOpacityMax').value=Math.round((motion.particleOpacityMax??.6)*100);
  $('particleDirection').value=motion.particleDirection||'up'; $('particleSway').value=Math.round((motion.particleSway??.18)*100); $('particleBlur').value=Math.round((motion.particleBlur??.25)*100); $('particleTwinkle').checked=Boolean(motion.particleTwinkle);
  $('motionPreset').value='medium';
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
    layout: style.layout, titleFontFamily: style.titleFontFamily, subtitleFontFamily: style.subtitleFontFamily, bodyFontFamily: style.bodyFontFamily,
    titleFontSize: style.titleFontSize, subtitleFontSize: style.subtitleFontSize, bodyFontSize: style.bodyFontSize,
    titleColor: style.titleColor, subtitleColor: style.subtitleColor, bodyColor: style.bodyColor,
    titleReadability: style.titleReadability, subtitleReadability: style.subtitleReadability, bodyReadability: style.bodyReadability,
    musicIntroSeconds: Number($('musicIntroSeconds').value) || 0, musicTailSeconds: Number($('musicTailSeconds').value), musicFadeOutSeconds: Number($('musicFadeOutSeconds').value),
    titleVisible: style.titleVisible, subtitleVisible: style.subtitleVisible, bodyVisible: style.bodyVisible,
    highlightWord: style.highlightWord, highlightColor: style.highlightColor, titleRule: style.titleRule, titleRulePosition: style.titleRulePosition, titleRuleLength: style.titleRuleLength, titleRuleThickness: style.titleRuleThickness,
    rowOverrides: state.settings.rowOverrides || {}, motion: state.settings.motion || window.nurMotion.DEFAULT_MOTION,
    audioTrims: Object.fromEntries(state.audioRanges), smartGuidesEnabled: $('smartGuidesEnabled').checked,
    ttsModel: $('ttsModel').value.trim() || 'gemini-3.8-flash-tts',
    ttsVoice: $('ttsVoice').value.trim() || 'Neno', ttsStyle: $('ttsStyle').value,
    musicStart: Number($('musicStartTime').value) || 0, introSeconds: getIntroSeconds(),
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
  if (state.selected >= 0) state.captionByItem.set(rowKey(), { ...caps });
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
  const itemKey = rowKey();
  $('makeCaptions').disabled = true; $('makeCaptions').textContent = 'Yazılıyor…';
  try {
    const caps = await makeCaptionsFor(item); state.captionByItem.set(itemKey, { ...caps });
    if (itemKey === rowKey()) enableCaptions(caps, caps.reason || 'Açıklamalar hazır. Metinleri düzenleyebilir ve kopyalayabilirsin.');
  } catch (e) { toast(`Açıklama üretilemedi: ${e.message}`); }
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
  const trimRange = state.audioRanges.get(audioRangeKey(speech.audioPath, index)) || { start: 0, end: speech.duration };
  const trimStart = Math.max(0, Math.min(speech.duration, trimRange.start));
  const trimEnd = Math.max(trimStart + .05, Math.min(speech.duration, trimRange.end));
  const selectedDuration = trimEnd - trimStart;
  if (!selectedDuration) throw new Error('Ses kırpma aralığı boş.');
  const boundaries = speech.boundaries?.length
    ? speech.boundaries.filter(boundary => boundary.start + boundary.duration > trimStart && boundary.start < trimEnd).map(boundary => ({ ...boundary, start: Math.max(0, boundary.start - trimStart), duration: Math.min(boundary.start + boundary.duration, trimEnd) - Math.max(boundary.start, trimStart) }))
    : estimateWordTiming(currentRowText('body', index) || item.metin_tr, selectedDuration);
  const timingMode = speech.timingMode === 'kelime' ? 'kelime zamanlaması' : speech.timingMode === 'cümle' ? 'cümle zamanlaması' : 'karakter oranı tahmini';
  const outputPath = `${folder}/${baseName}.mp4`;
  const style = buildRenderStyle();
  const introSeconds = getIntroSeconds();
  const report = await window.nur.renderVideo({
    audioPath: speech.audioPath, trimStart, trimEnd, wallpaperPath: media.wallpaper, musicPath: media.music, musicStart: Number($('musicStartTime').value) || 0,
    outputPath, title: currentRowText('title', index), subtitle: currentRowText('subtitle', index), text: currentRowText('body', index), source: item.kaynak,
    boundaries, timingMode, introSeconds, musicIntroSeconds: Number($('musicIntroSeconds').value) || 0, musicTailSeconds: Number($('musicTailSeconds').value), musicFadeOutSeconds: Number($('musicFadeOutSeconds').value), echo: Number($('echoRange').value) / 100, musicVolume: Number($('musicRange').value) / 100,
    effectIntensity: Number($('effectRange').value) / 100, style, motion: state.settings.motion || window.nurMotion.DEFAULT_MOTION, motionSeed: `${index}:${item.id ?? index}`,
  });
  const subtitleOffset = introSeconds + Number($('musicIntroSeconds').value || 0);
  const srt = window.nurLayout.formatSrt(boundaries, subtitleOffset);
  const fallback = `1\n${srtTimestamp(subtitleOffset)} --> ${srtTimestamp(subtitleOffset + selectedDuration)}\n\n`;
  await window.nur.writeFile({ filePath: `${folder}/${baseName}.srt`, content: srt || fallback });
  return { ...report, index, item };
}
function setBusy(busy) {
  state.busy = busy; updateButtons();
  $('cancelRender').classList.toggle('hidden', !busy); $('renderOne').classList.toggle('hidden', busy);
  if (!busy) { $('progressBar').style.width = '0%'; $('progressPercent').textContent = '0%'; }
}
window.nur.onProgress(({ percent, message }) => { $('progressBar').style.width = `${percent}%`; $('progressPercent').textContent = `${percent}%`; $('renderStatus').textContent = message; });
window.nur.onTtsProgress(message => { $('audioInfo').textContent = message; setStatus(message, 'warn'); });
window.nur.onCaptionProgress(message => { $('captionNotice').textContent = message; $('captionNotice').classList.remove('hidden'); });
async function renderOne() {
  if (state.selected < 0) return;
  setBusy(true); $('renderStatus').textContent = 'Ses hazırlanıyor…';
  try {
    const report = await produceItem(state.selected);
    $('progressBar').style.width = '100%'; $('progressPercent').textContent = '100%';
    $('renderStatus').textContent = `${report.videoDuration.toFixed(2)} sn · ses ${report.audioDuration.toFixed(2)} sn · ${report.timingMode} · ${Math.round(report.renderMs)} ms · CPU ${Math.round(report.cpuUserMs + report.cpuSystemMs)} ms`;
    $('durationText').textContent = formatTime(report.videoDuration);
    setStatus(report.audioDurationWarning || `Hazır: ${report.outputPath.split(/[\\/]/).pop()}`, report.audioDurationWarning ? 'warn' : '');
    if (report.audioDurationWarning) toast(report.audioDurationWarning); else toast(`Video üretildi · ${report.videoDuration.toFixed(2)} sn`);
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

function initializeSettingsLayout() {
  const sections = [...document.querySelectorAll('.settings-scroll>.setting-section')];
  const voice = sections[0]; const trim = document.createElement('section'); trim.className = 'setting-section'; trim.dataset.accordionKey = 'trim'; trim.innerHTML = '<h3>Sesi kırp · dalga formu</h3>';
  const editor = $('audioEditor'); if (editor) trim.append(editor);
  voice.after(trim);
  const music = document.querySelector('[data-accordion-key="music"]'); const musicControls = $('musicSettingsControls');
  const musicStartLabel = document.querySelector('label[for="musicStartTime"]'); const musicStart = $('musicStartTime');
  if (musicStartLabel && musicStart) { musicControls.append(musicStartLabel, musicStart); }
  const musicRange = $('musicRange'); const musicRangeLabel = musicRange?.previousElementSibling;
  if (musicRangeLabel?.classList.contains('range-label')) musicControls.append(musicRangeLabel, musicRange);
  const motion = [...document.querySelectorAll('.settings-scroll>.setting-section')].find(section => section.textContent.includes('Hazır ayar') && section.textContent.includes('Uçuşan parçacıklar'));
  if (motion) {
    const bg = document.createElement('section'); bg.className = 'setting-section'; bg.dataset.accordionKey = 'background'; bg.innerHTML = '<h3>Arka plan</h3>';
    const guides = motion.querySelector('.smart-guides-setting'); if (guides) { bg.append(guides); if (guides.nextElementSibling?.classList.contains('subtle')) bg.append(guides.nextElementSibling); }
    for (const picker of [...motion.querySelectorAll('.media-picker')]) bg.append(picker);
    motion.after(bg);
  }
  for (const section of document.querySelectorAll('.settings-scroll>.setting-section')) {
    const heading = section.querySelector(':scope>h3'); if (!heading) continue;
    let key = section.dataset.accordionKey || '';
    const label = heading.textContent.trim();
    if (!key) key = label.includes('Seslendirme') ? 'voice' : label.includes('Görünüm') ? 'text' : label.includes('Hareket') ? 'motion' : label.includes('Medya klasörleri') ? 'folders' : label.includes('Açıklama botu') ? 'captions' : `section-${section.dataset.accordionKey || sections.indexOf(section)}`;
    section.dataset.accordionKey = key;
    const button = document.createElement('button'); button.className = 'accordion-heading'; button.type = 'button'; button.innerHTML = `<span>${label}</span><span class="accordion-chevron" aria-hidden="true">⌄</span>`;
    heading.replaceWith(button);
    const content = document.createElement('div'); content.className = 'accordion-content';
    while (button.nextSibling) content.append(button.nextSibling);
    section.append(content);
    button.addEventListener('click', () => setAccordionOpen(key, !section.classList.contains('is-open')));
  }
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('nur-reels-accordions') || '{}'); } catch {}
  for (const section of document.querySelectorAll('.settings-scroll>.setting-section[data-accordion-key]')) {
    const key = section.dataset.accordionKey; const isOpen = saved[key] ?? ['voice', 'text'].includes(key);
    setAccordionOpen(key, Boolean(isOpen), false);
  }
  for (const section of document.querySelectorAll('.settings-scroll>.setting-section')) {
    const heading = section.querySelector(':scope>.accordion-heading');
    const name = heading?.querySelector('span')?.textContent || '';
    if (name.startsWith('Açıklama botu')) section.dataset.accordionKey = 'captions';
  }
}
function setAccordionOpen(key, isOpen, save = true) {
  const section = document.querySelector(`.settings-scroll>.setting-section[data-accordion-key="${key}"]`); if (!section) return;
  section.classList.toggle('is-open', isOpen);
  const content = section.querySelector(':scope>.accordion-content'); if (content) content.hidden = !isOpen;
  section.querySelector(':scope>.accordion-heading')?.setAttribute('aria-expanded', String(isOpen));
  if (save) { try { const stored = JSON.parse(localStorage.getItem('nur-reels-accordions') || '{}'); stored[key] = isOpen; localStorage.setItem('nur-reels-accordions', JSON.stringify(stored)); } catch {} }
  resizePreviewStage(true);
}
function initializeCaptionDrawer() {
  const drawer = $('captionsDrawer');
  const close = () => { drawer.classList.remove('open'); drawer.setAttribute('aria-hidden', 'true'); $('captionsBackdrop').classList.add('hidden'); resizePreviewStage(true); };
  $('openCaptions').addEventListener('click', () => { drawer.classList.add('open'); drawer.setAttribute('aria-hidden', 'false'); $('captionsBackdrop').classList.remove('hidden'); resizePreviewStage(true); });
  $('closeCaptions').addEventListener('click', close); $('captionsBackdrop').addEventListener('click', close);
  document.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
  for (const id of Object.values(captionFields)) $(id).addEventListener('input', () => {
    if (state.selected < 0) return;
    const saved = state.captionByItem.get(rowKey()) || {};
    const key = Object.entries(captionFields).find(([, fieldId]) => fieldId === id)?.[0];
    saved[key] = $(id).value; state.captionByItem.set(rowKey(), saved); state.captions = saved;
  });
}
function initializeMusicControls() {
  for (const [id,key,fallback] of [['musicIntroSeconds','musicIntroSeconds',0],['musicTailSeconds','musicTailSeconds',3],['musicFadeOutSeconds','musicFadeOutSeconds',2]]) {
    $(id).value = state.settings[key] ?? fallback;
    $(id).addEventListener('input', () => {
      const max = id === 'musicIntroSeconds' ? 4 : id === 'musicTailSeconds' ? 15 : 6;
      $(id).value = Math.max(0, Math.min(max, Number($(id).value) || 0));
      state.settings[key] = Number($(id).value); updateDurationSummary();
      clearTimeout(state.musicPreferenceSaveTimer); state.musicPreferenceSaveTimer = setTimeout(persistEditorSettings, 350);
    });
    $(id).addEventListener('change', persistEditorSettings);
  }
}
function updateDurationSummary() {
  const tail = Math.max(0, Math.min(15, Number($('musicTailSeconds')?.value ?? 3)));
  const intro = Math.max(0, Math.min(4, Number($('musicIntroSeconds')?.value ?? 0)));
  const voiceHead = getIntroSeconds();
  if (state.audioDuration) $('durationText').textContent = formatTime(Math.max(0, state.trimEnd - state.trimStart) + voiceHead + intro + tail);
}
initializeSettingsLayout(); initializeCaptionDrawer(); initializeReadabilityControls(); initializeMusicControls(); initializePreviewStageSizing();
document.body.classList.toggle('windows-titlebar', window.nur.platform === 'win32');
$('appTitlebar').addEventListener('dblclick', event => { if (!event.target.closest('button')) window.nur.toggleMaximizeWindow(); });
document.addEventListener('pointerdown', deselectOnBlankPointer);
document.addEventListener('keydown', event => { if (event.key === 'Escape') { selectDesignBlock(null); clearSmartGuides(); } });
$('toggleFrames').addEventListener('click', () => {
  const hidden = $('previewFrame').classList.toggle('hide-design-frames');
  $('toggleFrames').textContent = hidden ? 'Çerçeveleri göster' : 'Çerçeveleri gizle';
});
$('smartGuidesEnabled').addEventListener('change', () => { if (!$('smartGuidesEnabled').checked) clearSmartGuides(); persistEditorSettings(); });
$('loadContent').addEventListener('click', chooseContent); $('loadContentAlt').addEventListener('click', chooseContent);
$('renderOne').addEventListener('click', renderOne); $('renderAll').addEventListener('click', renderAll); $('makeCaptions').addEventListener('click', generateCurrentCaptions);
$('openOutput').addEventListener('click', () => window.nur.openFolder(state.settings.outputFolder || state.settings.defaultOutputFolder));
$('chooseWallpaper').addEventListener('click', () => changeDirectory('wallpaperFolder', 'wallpaperPath'));
$('previewWallpaper').addEventListener('load', () => { $('previewWallpaper').classList.remove('preview-image-loading'); drawPreviewMotion(); });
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
$('previewEcho').addEventListener('click', () => previewSelectedAudio(true));
$('setTrimStartAtCursor').addEventListener('click', setTrimStartAtCursor);
$('setTrimEndAtCursor').addEventListener('click', setTrimEndAtCursor);
$('loopSelection').addEventListener('change', () => { $('audioPreviewPlayer').loop = $('loopSelection').checked; $('audioSourcePlayer').loop = $('loopSelection').checked; });
$('previewDry').addEventListener('click', () => previewSelectedAudio(false));
$('previewWet').addEventListener('click', () => previewSelectedAudio(true));
  $('audioPreviewPlayer').addEventListener('timeupdate',()=>updateWaveCursor(state.trimStart+$('audioPreviewPlayer').currentTime));
$('audioPreviewPlayer').addEventListener('ended', cleanupAudioPreview);
$('toggleAudioPlayback').addEventListener('click', toggleAudioPlayback);
$('audioSourcePlayer').addEventListener('timeupdate', () => { updateWaveCursor($('audioSourcePlayer').currentTime); if ($('audioSourcePlayer').currentTime >= state.trimEnd) { if ($('loopSelection').checked) $('audioSourcePlayer').currentTime = state.trimStart; else { $('audioSourcePlayer').pause(); $('toggleAudioPlayback').textContent='Oynat'; } } });
$('audioSourcePlayer').addEventListener('ended', () => { $('toggleAudioPlayback').textContent='Oynat'; updateWaveCursor(state.audioDuration); });
$('toggleMotionPreview').addEventListener('click', () => state.motionPaused ? playMotionPreview() : stopMotionPreview());
$('previewFrame').addEventListener('click', setZoomCenter);
document.querySelectorAll('[data-apply-all]').forEach(button=>button.addEventListener('click',()=>applyTextToAll(button.dataset.applyAll)));
for(const field of ['title','subtitle','body']) $(`${field}Text`).addEventListener('input',event=>saveActiveRowText(field,event.target.value));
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
  state.waveDrag='range'; state.waveRangeAnchor=time; state.wavePointerId=event.pointerId;
  $('audioWaveform').setPointerCapture?.(event.pointerId); moveWaveHandle(event);
});
$('audioWaveform').addEventListener('pointermove', moveWaveHandle);
$('audioWaveform').addEventListener('pointerup', () => { state.waveDrag = null; state.wavePointerId=null; });
$('audioWaveform').addEventListener('pointercancel', () => { state.waveDrag = null; state.wavePointerId=null; });
$('cancelRender').addEventListener('click', () => window.nur.cancelRender());
$('closeReport').addEventListener('click', () => $('reportModal').classList.add('hidden'));
$('reportOpen').addEventListener('click', () => window.nur.openFolder(state.settings.outputFolder || state.settings.defaultOutputFolder));
document.querySelectorAll('[data-copy]').forEach(button => button.addEventListener('click', async () => { await navigator.clipboard.writeText($(button.dataset.copy).value); toast('Açıklama panoya kopyalandı.'); }));
document.querySelectorAll('[data-url]').forEach(button => button.addEventListener('click', () => window.nur.openUrl(button.dataset.url)));
$('echoRange').addEventListener('input', () => $('echoValue').textContent = `${$('echoRange').value}%`);
$('zoomAmount').addEventListener('input',()=>{$('zoomAmountValue').textContent=`${$('zoomAmount').value}%`;});
$('motionPreset').addEventListener('change',()=>{const presets={calm:{zoomAmount:4,particleSpeed:.08,particleCount:30,particleSway:.1,particleBlur:.15},medium:{zoomAmount:6,particleSpeed:.14,particleCount:40,particleSway:.18,particleBlur:.25},noticeable:{zoomAmount:10,particleSpeed:.24,particleCount:70,particleSway:.3,particleBlur:.4}};const p=presets[$('motionPreset').value];$('zoomAmount').value=p.zoomAmount;$('particleSpeed').value=p.particleSpeed*100;$('particleCount').value=p.particleCount;$('particleSway').value=p.particleSway*100;$('particleBlur').value=p.particleBlur*100;$('zoomAmountValue').textContent=`${p.zoomAmount}%`;motionSettingsFromControls();});
$('customParticleSvg').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;try{const result=await window.nur.loadParticleSvg(window.nur.pathForFile(file));state.settings.motion ||= {...window.nurMotion.DEFAULT_MOTION};state.settings.motion.customParticlePaths=result.paths; $('particleType').value='custom';motionSettingsFromControls();toast(`Özel parçacık SVG yüklendi (${result.paths.length} yol).`);}catch(error){toast(`SVG yüklenemedi: ${error.message}`);}});
$('musicRange').addEventListener('input', () => $('musicValue').textContent = `${$('musicRange').value}%`);
$('effectRange').addEventListener('input', () => $('effectValue').textContent = `${$('effectRange').value}%`);
for (const id of ['titleFontSelect','subtitleFontSelect','bodyFontSelect','titleFontSize','subtitleFontSize','bodyFontSize','titleColor','subtitleColor','bodyColor','highlightColor','highlightWord','titleVisible','subtitleVisible','bodyVisible','titleRule','titleRulePosition','titleRuleLength','titleRuleThickness','ttsModel','ttsVoice','ttsStyle','musicStartTime','motionEnabled','zoomEnabled','zoomAmount','zoomDirection','zoomCenterMode','particlesEnabled','particleType','particleCount','particleSpeed','particleMinSize','particleMaxSize','particleOpacityMin','particleOpacityMax','particleDirection','particleSway','particleBlur','particleTwinkle']) {
  const changed = () => {
    if (['ttsModel', 'ttsVoice', 'ttsStyle'].includes(id)) invalidateGeneratedSpeech();
    if (id.startsWith('particle') || id.startsWith('zoom') || id==='motionEnabled') motionSettingsFromControls();
    else { previewTextSettingsFromControls(); updatePreviewStyle(); }
    clearTimeout(state.preferenceSaveTimer); state.preferenceSaveTimer = setTimeout(persistEditorSettings, 350);
  };
  $(id).addEventListener('input', changed);
  $(id).addEventListener('change', () => { changed(); persistEditorSettings(); });
}
$('introSeconds').addEventListener('input', () => {
  if (Number($('introSeconds').value) > .5) $('introSeconds').value = .5;
  if (Number($('introSeconds').value) < 0) $('introSeconds').value = 0;
  if (state.audioDuration) updateDurationSummary(); else $('durationText').textContent = 'ses seçilince';
  clearTimeout(state.introSaveTimer); state.introSaveTimer = setTimeout(persistEditorSettings, 350);
});
$('echoRange').addEventListener('change', () => previewSelectedAudio());
$('musicRange').addEventListener('change', () => { persistEditorSettings(); if ($('previewWithMusic').checked) previewSelectedAudio(); });
for(const [color,hex] of [['titleColor','titleColorHex'],['subtitleColor','subtitleColorHex'],['bodyColor','bodyColorHex']]) { $(color).addEventListener('input',()=>syncColourInput(color,hex,'color')); $(hex).addEventListener('input',()=>syncColourInput(color,hex,'hex')); }
for(const id of ['titleFontSize','subtitleFontSize','bodyFontSize','titleFontSelect','subtitleFontSelect','bodyFontSelect','highlightColor','highlightWord','titleVisible','subtitleVisible','bodyVisible','titleRule','titleRulePosition','titleRuleLength','titleRuleThickness']) $(id).addEventListener('input',()=>{previewTextSettingsFromControls();updatePreviewStyle();});
$('alignBlockSelect').addEventListener('change',updateAlignmentButtons);
document.querySelectorAll('[data-align-value]').forEach(button=>button.addEventListener('click',()=>setBlockAlignment($('alignBlockSelect').value,button.dataset.alignValue)));
document.querySelectorAll('[data-valign-value]').forEach(button=>button.addEventListener('click',()=>setBlockVerticalAlignment($('alignBlockSelect').value,button.dataset.valignValue)));
for (const block of document.querySelectorAll('.design-block')) {
  block.addEventListener('pointerdown', startDesignPointer);
  block.addEventListener('pointermove', moveDesignPointer);
  block.addEventListener('pointerup', endDesignPointer);
  block.addEventListener('pointercancel', endDesignPointer);
  block.addEventListener('keydown', handleDesignKey);
  block.addEventListener('keyup', event => { if (event.key.startsWith('Arrow')) clearSmartGuides(); });
  block.addEventListener('dblclick', beginInlineEdit);
  block.addEventListener('click', () => selectDesignBlock(block.dataset.block));
}
window.addEventListener('resize', () => { resizePreviewStage(true); updatePreviewStyle(); });

(async () => {
  try { state.settings = await window.nur.getSettings(); updateSettingsDisplay(); await loadMediaCatalogs(); }
  catch (e) { toast(`Ayarlar yüklenemedi: ${e.message}`); }
})();
