const { createCanvas } = require('@napi-rs/canvas');

const WIDTH = 1080;
const HEIGHT = 1920;

function makeTextLayer({ text, source, style = {} }) {
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');
  const fontFamily = style.fontFamily || 'Georgia';
  let fontSize = Math.max(32, Math.min(100, Number(style.fontSize || 68)));
  const wrap = size => {
    ctx.font = `600 ${size}px "${fontFamily}", serif`;
    const output = [];
    for (const paragraph of String(text || '').split(/\r?\n/)) {
      let line = '';
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const candidate = line ? `${line} ${word}` : word;
        if (ctx.measureText(candidate).width > 850 && line) { output.push(line); line = word; }
        else line = candidate;
      }
      output.push(line);
    }
    return output;
  };
  let lines = wrap(fontSize);
  let sourceSize = Math.round(fontSize * .48);
  let lineHeight = Math.round(fontSize * 1.48);
  while (lines.length * lineHeight + sourceSize * 2.5 > HEIGHT - 520 && fontSize > 32) {
    fontSize -= 2; lines = wrap(fontSize); sourceSize = Math.round(fontSize * .48); lineHeight = Math.round(fontSize * 1.42);
  }
  const font = `600 ${fontSize}px "${fontFamily}", serif`;
  ctx.font = font;
  const totalHeight = lines.length * lineHeight + sourceSize * 2.5;
  const top = Math.max(260, Math.min(HEIGHT - totalHeight - 250, (HEIGHT - totalHeight) / 2));
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(245,205,130,.3)'; ctx.shadowBlur = 28; ctx.font = font;
  lines.forEach((content, index) => {
    const y = top + index * lineHeight + fontSize / 2;
    ctx.strokeStyle = 'rgba(3,10,13,.72)'; ctx.lineWidth = 7; ctx.strokeText(content, WIDTH / 2, y, 880);
    ctx.fillStyle = style.color || '#fff4dc'; ctx.fillText(content, WIDTH / 2, y, 880);
  });
  ctx.shadowBlur = 5; ctx.font = `500 ${sourceSize}px Arial, sans-serif`; ctx.fillStyle = 'rgba(255,244,220,.86)';
  ctx.fillText(source || '', WIDTH / 2, top + lines.length * lineHeight + sourceSize * 1.3, 820);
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

module.exports = { makeTextLayer, makeEffectFrame, WIDTH, HEIGHT };
