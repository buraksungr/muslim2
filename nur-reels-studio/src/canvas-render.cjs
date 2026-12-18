const { createCanvas } = require('@napi-rs/canvas');
const { FONT_DEFINITIONS, registerStudioFonts } = require('./fonts.cjs');
const { WIDTH, HEIGHT, DEFAULT_LAYOUT, normalizeLayout } = require('./layout.cjs');
const { drawTextFrame } = require('./text-render.js');

registerStudioFonts();
const FONT_FAMILIES = ['Georgia', 'Arial', 'Trebuchet MS', ...FONT_DEFINITIONS.map(font => font.family)];
function makeTextLayer({ title = '', subtitle = '', text = '', source = '', style = {} }) {
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');
  const legacy = { fontFamily: style.fontFamily, fontSize: style.fontSize, color: style.color };
  const compatibleStyle = {
    ...style,
    titleFontFamily: style.titleFontFamily || legacy.fontFamily,
    subtitleFontFamily: style.subtitleFontFamily || legacy.fontFamily,
    bodyFontFamily: style.bodyFontFamily || legacy.fontFamily,
    titleFontSize: style.titleFontSize || legacy.fontSize,
    subtitleFontSize: style.subtitleFontSize || legacy.fontSize,
    bodyFontSize: style.bodyFontSize || legacy.fontSize,
    titleColor: style.titleColor || legacy.color,
    subtitleColor: style.subtitleColor || legacy.color,
    bodyColor: style.bodyColor || legacy.color,
    layout: normalizeLayout(style.layout || DEFAULT_LAYOUT),
  };
  drawTextFrame(ctx, { title, subtitle: subtitle || source, text, style: compatibleStyle });
  return canvas.toBuffer('image/png', { compressionLevel: 1 });
}

function makeEffectFrame(time, intensity = .65, width = 540, height = 960) {
  const canvas = createCanvas(width, height);
  const { drawLightEffects } = require('./motion.js');
  drawLightEffects(canvas.getContext('2d'), time, intensity, width, height);
  return canvas.toBuffer('image/png', { compressionLevel: 1 });
}

module.exports = { makeTextLayer, makeEffectFrame, WIDTH, HEIGHT, FONT_FAMILIES, drawTextFrame };
