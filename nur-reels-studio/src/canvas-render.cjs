const { createCanvas } = require('@napi-rs/canvas');
const { FONT_DEFINITIONS, registerStudioFonts } = require('./fonts.cjs');
const { WIDTH, HEIGHT, DEFAULT_LAYOUT, normalizeLayout, toPixelRect } = require('./layout.cjs');

registerStudioFonts();
const FONT_FAMILIES = ['Georgia', 'Arial', 'Trebuchet MS', ...FONT_DEFINITIONS.map(font => font.family)];
function makeFont(family, size, weight = 500) {
  return `${weight} ${size}px "${family || 'Georgia'}", serif`;
}
function makeLines(ctx, text, maxWidth, font) {
  ctx.font = font;
  const lines = [];
  for (const paragraph of String(text || '').split(/\r?\n/)) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > maxWidth) { lines.push(line); line = word; }
      else line = next;
    }
    lines.push(line);
  }
  return lines;
}
function verticalStart(rect, totalHeight, valign) {
  if (valign === 'top') return rect.y;
  if (valign === 'bottom') return rect.y + rect.h - totalHeight;
  return rect.y + (rect.h - totalHeight) / 2;
}
function textX(ctx, rect, align) {
  if (align === 'left' || align === 'justify') { ctx.textAlign = 'left'; return rect.x; }
  if (align === 'right') { ctx.textAlign = 'right'; return rect.x + rect.w; }
  ctx.textAlign = 'center'; return rect.x + rect.w / 2;
}
function drawBlockText(ctx, { text, rect, family, size, lineHeight, align, valign, color, maxLines }) {
  let fontSize = Math.max(18, Number(size) || 50);
  let font = makeFont(family, fontSize, 500);
  let lines = makeLines(ctx, text, rect.w, font);
  let spacing = fontSize * (Number(lineHeight) || 1.4);
  while (maxLines && lines.length > maxLines && fontSize > 18) {
    fontSize -= 1;
    font = makeFont(family, fontSize, 500);
    lines = makeLines(ctx, text, rect.w, font);
    spacing = fontSize * (Number(lineHeight) || 1.4);
  }
  const total = lines.length * spacing;
  let y = verticalStart(rect, total, valign) + spacing / 2;
  const x = textX(ctx, rect, align);
  ctx.font = font; ctx.textBaseline = 'middle'; ctx.fillStyle = color || '#fff4dc';
  ctx.shadowColor = 'rgba(0,0,0,.72)'; ctx.shadowBlur = 15; ctx.shadowOffsetY = 2;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (align === 'justify' && index < lines.length - 1 && line.includes(' ')) {
      const words = line.split(' '); const wordWidth = words.reduce((sum, word) => sum + ctx.measureText(word).width, 0);
      const gap = (rect.w - wordWidth) / Math.max(1, words.length - 1);
      let cursor = rect.x;
      for (const word of words) { ctx.fillText(word, cursor, y); cursor += ctx.measureText(word).width + gap; }
    } else ctx.fillText(line, x, y);
    y += spacing;
  }
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  return { lines, fontSize, lineHeight: spacing };
}
function makeTextLayer({ title = '', subtitle = '', text = '', source = '', style = {} }) {
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');
  const layout = normalizeLayout(style.layout || DEFAULT_LAYOUT);
  const titleBox = toPixelRect(layout.title);
  const bodyBox = toPixelRect(layout.body);
  const titleFamily = style.titleFontFamily || 'Nur Cormorant Garamond';
  const bodyFamily = style.bodyFontFamily || style.fontFamily || 'Georgia';
  const titleSize = Math.max(24, Math.min(150, Number(style.titleFontSize) || 72));
  const subtitleSize = Math.max(14, Math.min(72, Number(style.subtitleFontSize) || 30));
  const bodySize = Math.max(18, Math.min(120, Number(style.bodyFontSize || style.fontSize) || 60));
  const titleAlign = layout.title.align;
  const subtitleText = String(subtitle || source || '');
  const titleFont = makeFont(titleFamily, titleSize, 600);
  const subtitleFont = makeFont(titleFamily, subtitleSize, 500);
  const titleLines = makeLines(ctx, title, titleBox.w, titleFont);
  const ruleHeight = style.titleRule === false ? 0 : Math.max(1, WIDTH / 540);
  const titleHeight = titleLines.length * titleSize * 1.12;
  const subtitleLines = makeLines(ctx, subtitleText, titleBox.w * .92, subtitleFont);
  const groupGap = subtitleLines.length ? titleSize * .16 + ruleHeight + subtitleSize * .2 : 0;
  const subtitleHeight = subtitleLines.length * subtitleSize * 1.25;
  const groupHeight = titleHeight + groupGap + subtitleHeight;
  let cursorY = verticalStart(titleBox, groupHeight, layout.title.valign);
  const titleX = textX(ctx, titleBox, titleAlign);
  ctx.font = titleFont; ctx.textBaseline = 'middle'; ctx.fillStyle = style.titleColor || style.color || '#fff4dc';
  ctx.shadowColor = 'rgba(0,0,0,.78)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 3;
  for (const line of titleLines) {
    ctx.lineWidth = Math.max(2, titleSize * .045); ctx.strokeStyle = 'rgba(3,10,13,.72)'; ctx.strokeText(line, titleX, cursorY + titleSize * .56);
    ctx.fillText(line, titleX, cursorY + titleSize * .56); cursorY += titleSize * 1.12;
  }
  if (subtitleLines.length) {
    if (style.titleRule !== false) {
      const ruleW = titleBox.w * .42;
      const ruleX = titleAlign === 'left' ? titleBox.x : titleAlign === 'right' ? titleBox.x + titleBox.w - ruleW : titleBox.x + (titleBox.w - ruleW) / 2;
      cursorY += titleSize * .16;
      ctx.shadowBlur = 0; ctx.fillStyle = style.titleRuleColor || '#d4b477'; ctx.fillRect(ruleX, cursorY, ruleW, ruleHeight);
      cursorY += ruleHeight + subtitleSize * .2;
    } else cursorY += titleSize * .16;
    ctx.font = subtitleFont; ctx.fillStyle = style.subtitleColor || '#f1e6cd';
    const subtitleRect = { x: titleBox.x, y: cursorY, w: titleBox.w, h: subtitleHeight };
    let subY = cursorY + subtitleSize * .625;
    const subX = textX(ctx, subtitleRect, titleAlign);
    for (const line of subtitleLines) { ctx.fillText(line, subX, subY); subY += subtitleSize * 1.25; }
  }
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  drawBlockText(ctx, {
    text, rect: bodyBox, family: bodyFamily, size: bodySize, lineHeight: 1.42,
    align: layout.body.align, valign: layout.body.valign, color: style.bodyColor || style.color || '#fff4dc', maxLines: 0,
  });
  return canvas.toBuffer('image/png', { compressionLevel: 1 });
}

function makeEffectFrame(time, intensity = .65, width = 540, height = 960) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const scale = width / WIDTH;
  const w = width; const h = height;
  const effect = Number(intensity);
  const phase = ((time % 8) + 8) % 8;
  const beamAlpha = .035 + effect * .075;
  for (let b = 0; b < 3; b++) {
    const x = w * (.18 + b * .32) + Math.sin(phase * Math.PI / 4 + b * 2.1) * 85 * scale;
    const gradient = ctx.createLinearGradient(x - 65 * scale, 0, x + 85 * scale, h);
    gradient.addColorStop(0, `rgba(250,221,160,${beamAlpha * .05})`);
    gradient.addColorStop(.48, `rgba(250,221,160,${beamAlpha})`);
    gradient.addColorStop(1, 'rgba(250,221,160,0)');
    ctx.fillStyle = gradient; ctx.beginPath(); ctx.moveTo(x - 75 * scale, 0); ctx.lineTo(x + 20 * scale, 0); ctx.lineTo(x + 205 * scale, h); ctx.lineTo(x + 37 * scale, h); ctx.closePath(); ctx.fill();
  }
  for (let p = 0; p < 28; p++) {
    const seed = p * 87.19;
    const x = (seed * 1.585 + Math.sin(phase * Math.PI / 4 + seed) * 10) % w;
    const y = ((seed * 2.655 - (phase / 8) * h) % h + h) % h;
    const radius = (1.5 + (p % 4) * .55) * scale;
    ctx.fillStyle = `rgba(255,231,179,${.07 + effect * .12})`;
    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
  }
  const vignette = ctx.createRadialGradient(w / 2, h / 2, h * .24, w / 2, h / 2, h * .73);
  vignette.addColorStop(0, 'rgba(0,0,0,0)'); vignette.addColorStop(1, `rgba(0,0,0,${.22 + effect * .16})`);
  ctx.fillStyle = vignette; ctx.fillRect(0, 0, w, h);
  return canvas.toBuffer('image/png', { compressionLevel: 1 });
}

module.exports = { makeTextLayer, makeEffectFrame, WIDTH, HEIGHT, FONT_FAMILIES };
