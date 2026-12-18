const WIDTH = 1080;
const HEIGHT = 1920;
const DEFAULT_LAYOUT = {
  title: { x: 10, y: 8, w: 80, h: 20, align: 'center', valign: 'middle' },
  body: { x: 8, y: 35, w: 84, h: 42, align: 'center', valign: 'middle' },
};
function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
function normalizeBox(box, fallback) {
  const source = box || {};
  return {
    x: clamp(Number.isFinite(Number(source.x)) ? Number(source.x) : fallback.x, 0, 100),
    y: clamp(Number.isFinite(Number(source.y)) ? Number(source.y) : fallback.y, 0, 100),
    w: clamp(Number.isFinite(Number(source.w)) ? Number(source.w) : fallback.w, 5, 100),
    h: clamp(Number.isFinite(Number(source.h)) ? Number(source.h) : fallback.h, 5, 100),
    align: ['left', 'center', 'right', 'justify'].includes(source.align) ? source.align : fallback.align,
    valign: ['top', 'middle', 'bottom'].includes(source.valign) ? source.valign : fallback.valign,
  };
}
function normalizeLayout(layout = {}) {
  return { title: normalizeBox(layout.title, DEFAULT_LAYOUT.title), body: normalizeBox(layout.body, DEFAULT_LAYOUT.body) };
}
function toPixelRect(box) {
  const normalized = normalizeBox(box, DEFAULT_LAYOUT.body);
  return { x: normalized.x * WIDTH / 100, y: normalized.y * HEIGHT / 100, w: normalized.w * WIDTH / 100, h: normalized.h * HEIGHT / 100 };
}
function moveLayoutByPreviewDelta(layout, block, deltaX, deltaY, frameWidth, frameHeight) {
  const result = normalizeLayout(layout);
  const box = result[block];
  if (!box || !frameWidth || !frameHeight) return result;
  box.x = clamp(box.x + Number(deltaX) / frameWidth * 100, 0, 100 - box.w);
  box.y = clamp(box.y + Number(deltaY) / frameHeight * 100, 0, 100 - box.h);
  return result;
}
function moveLayoutByPixels(layout, block, deltaX, deltaY) {
  const result = normalizeLayout(layout);
  const box = result[block];
  if (!box) return result;
  box.x = clamp(box.x + Number(deltaX) / WIDTH * 100, 0, 100 - box.w);
  box.y = clamp(box.y + Number(deltaY) / HEIGHT * 100, 0, 100 - box.h);
  return result;
}
function resizeLayoutByPreviewDelta(layout, block, corner, deltaX, deltaY, frameWidth, frameHeight) {
  const result = normalizeLayout(layout);
  const box = result[block];
  if (!box || !frameWidth || !frameHeight) return result;
  const dx = Number(deltaX) / frameWidth * 100;
  const dy = Number(deltaY) / frameHeight * 100;
  const left = corner.includes('w');
  const top = corner.includes('n');
  const right = box.x + box.w;
  const bottom = box.y + box.h;
  if (left) { box.x = clamp(box.x + dx, 0, right - 5); box.w = right - box.x; }
  else box.w = clamp(box.w + dx, 5, 100 - box.x);
  if (top) { box.y = clamp(box.y + dy, 0, bottom - 5); box.h = bottom - box.y; }
  else box.h = clamp(box.h + dy, 5, 100 - box.y);
  return result;
}
function formatSrt(boundaries, offset = 0) {
  const items = (boundaries || []).filter(item => item.text?.trim() && Number.isFinite(item.start) && Number.isFinite(item.duration));
  if (!items.length) return '';
  const groups = [];
  let group = [];
  for (const item of items) {
    group.push(item);
    if (/[.!?؟]$/.test(item.text.trim()) || group.length >= 7) { groups.push(group); group = []; }
  }
  if (group.length) groups.push(group);
  const stamp = seconds => {
    const ms = Math.max(0, Math.round(seconds * 1000));
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
  };
  return groups.map((parts, index) => {
    const start = Math.max(0, Number(parts[0].start) + offset);
    const end = Math.max(start + .15, Number(parts.at(-1).start) + Number(parts.at(-1).duration) + offset);
    const text = parts.map(part => String(part.text).trim()).join(' ');
    return `${index + 1}\n${stamp(start)} --> ${stamp(end)}\n${text}`;
  }).join('\n\n') + '\n';
}
const api = { WIDTH, HEIGHT, DEFAULT_LAYOUT, normalizeLayout, toPixelRect, moveLayoutByPreviewDelta, moveLayoutByPixels, resizeLayoutByPreviewDelta, formatSrt };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.nurLayout = api;
