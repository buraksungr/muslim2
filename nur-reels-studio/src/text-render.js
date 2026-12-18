(function installNurTextRenderer(root) {
  const WIDTH = 1080;
  const HEIGHT = 1920;
  const DEFAULTS = {
    titleFontFamily: 'Nur Cormorant Garamond', subtitleFontFamily: 'Nur Lora', bodyFontFamily: 'Nur Lora',
    titleFontSize: 72, subtitleFontSize: 30, bodyFontSize: 60,
    titleColor: '#D9B26A', subtitleColor: '#F1E6CD', bodyColor: '#FFFFFF',
    titleVisible: true, subtitleVisible: true, bodyVisible: true, titleRule: true,
    highlightWord: '', highlightColor: '#D9B26A',
  };
  const cacheByCanvas = new WeakMap();
  function font(ctx, family, size, weight = 500) { ctx.font = `${weight} ${size}px "${family || 'Georgia'}", Georgia, serif`; }
  function rgba(hex, opacity = 100) {
    const match = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    const value = match ? Number.parseInt(match[1], 16) : 0;
    return `rgba(${(value >> 16) & 255},${(value >> 8) & 255},${value & 255},${Math.max(0, Math.min(100, Number(opacity) || 0)) / 100})`;
  }
  function wrap(ctx, text, maxWidth, family, size, weight = 500) {
    font(ctx, family, size, weight);
    const lines = [];
    for (const paragraph of String(text || '').split(/\r?\n/)) {
      const words = paragraph.trim().split(/\s+/).filter(Boolean);
      if (!words.length) { lines.push([]); continue; }
      let line = [];
      for (const word of words) {
        const next = line.concat(word);
        if (line.length && ctx.measureText(next.join(' ')).width > maxWidth) { lines.push(line); line = [word]; }
        else line = next;
      }
      lines.push(line);
    }
    return lines;
  }
  function textAnchor(box, align) {
    if (align === 'left' || align === 'justify') return { x: box.x, anchor: 'left' };
    if (align === 'right') return { x: box.x + box.w, anchor: 'right' };
    return { x: box.x + box.w / 2, anchor: 'center' };
  }
  function isHighlighted(word, target) {
    if (!target) return false;
    const norm = value => String(value).toLocaleLowerCase('tr-TR').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    return norm(word) === norm(target);
  }
  function paintText(ctx, text, x, y, align, color, readability = {}) {
    const stroke = readability.stroke || {};
    const halo = readability.halo || {};
    ctx.textAlign = align;
    ctx.lineJoin = 'round';
    if (Number(halo.blur) > 0 && Number(halo.opacity) > 0) {
      ctx.save();
      ctx.shadowColor = rgba(halo.color || '#000000', halo.opacity);
      ctx.shadowBlur = Math.max(0, Number(halo.blur) || 0);
      ctx.shadowOffsetX = Number(halo.offsetX) || 0;
      ctx.shadowOffsetY = Number(halo.offsetY) || 0;
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
      ctx.restore();
    }
    if (stroke.enabled !== false && Number(stroke.width) > 0 && Number(stroke.opacity ?? 70) > 0) {
      ctx.save();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(0, Number(stroke.width) || 0);
      ctx.strokeStyle = rgba(stroke.color || '#000000', stroke.opacity ?? 70);
      ctx.strokeText(text, x, y);
      ctx.restore();
    }
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }
  function drawLines(ctx, { text, box, family, size, color, align = 'center', valign = 'middle', lineHeight = 1.42, highlightWord = '', highlightColor = '#D9B26A', weight = 500, maxLines = 0, readability = {} }) {
    if (!text) return null;
    let actualSize = Math.max(10, Number(size) || 40);
    let lines = wrap(ctx, text, box.w, family, actualSize, weight);
    while (maxLines && lines.length > maxLines && actualSize > 12) {
      actualSize -= 1; lines = wrap(ctx, text, box.w, family, actualSize, weight);
    }
    const lineStep = actualSize * lineHeight;
    const total = lines.length * lineStep;
    let y = valign === 'top' ? box.y + lineStep / 2 : valign === 'bottom' ? box.y + box.h - total + lineStep / 2 : box.y + (box.h - total) / 2 + lineStep / 2;
    const { x, anchor } = textAnchor(box, align);
    ctx.textBaseline = 'middle';
    for (let row = 0; row < lines.length; row++) {
      const words = lines[row];
      if (!words.length) { y += lineStep; continue; }
      font(ctx, family, actualSize, weight);
      if (align === 'justify' && row < lines.length - 1 && words.length > 1) {
        const widths = words.map(word => ctx.measureText(word).width);
        const gap = Math.max(0, (box.w - widths.reduce((sum, value) => sum + value, 0)) / (words.length - 1));
        let cursor = box.x;
        words.forEach((word, index) => {
          paintText(ctx, word, cursor, y, 'left', isHighlighted(word, highlightWord) ? highlightColor : color, readability);
          cursor += widths[index] + gap;
        });
      } else {
        const line = words.join(' ');
        if (!words.some(word => isHighlighted(word, highlightWord))) {
          paintText(ctx, line, x, y, anchor, color, readability);
        } else {
          const runs = [];
          for (const word of words) {
            const highlight = isHighlighted(word, highlightWord);
            const previous = runs.at(-1);
            if (previous && previous.highlight === highlight) previous.text += ` ${word}`;
            else runs.push({ text: word, highlight });
          }
          const widths = runs.map(run => ctx.measureText(run.text).width);
          const totalWidth = widths.reduce((sum, value) => sum + value, 0) + Math.max(0, runs.length - 1) * ctx.measureText(' ').width;
          let cursor = anchor === 'left' ? box.x : anchor === 'right' ? box.x + box.w - totalWidth : box.x + (box.w - totalWidth) / 2;
          ctx.textAlign = 'left';
          runs.forEach((run, index) => {
            paintText(ctx, run.text, cursor, y, 'left', run.highlight ? highlightColor : color, readability);
            cursor += widths[index] + (index < runs.length - 1 ? ctx.measureText(' ').width : 0);
          });
        }
      }
      y += lineStep;
    }
    return { lines, fontSize: actualSize, lineHeight: lineStep };
  }
  function roundedRect(ctx, x, y, width, height, radius) {
    const r = Math.max(0, Math.min(radius, width / 2, height / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r); ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r); ctx.closePath();
  }
  function makeCanvasLike(ctx) {
    const canvas = ctx.canvas;
    if (canvas?.ownerDocument?.createElement) return canvas.ownerDocument.createElement('canvas');
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(canvas?.width || WIDTH, canvas?.height || HEIGHT);
    if (typeof require === 'function') return require('@napi-rs/canvas').createCanvas(canvas?.width || WIDTH, canvas?.height || HEIGHT);
    return null;
  }
  function drawLayer(ctx, key, draw) {
    const canvas = ctx.canvas;
    if (!canvas) return draw(ctx);
    let cache = cacheByCanvas.get(canvas);
    if (!cache) { cache = new Map(); cacheByCanvas.set(canvas, cache); }
    const signature = JSON.stringify(key);
    const existing = cache.get(key.layer);
    if (existing?.signature === signature) { ctx.drawImage(existing.canvas, 0, 0); return; }
    const scratch = makeCanvasLike(ctx);
    if (!scratch) return draw(ctx);
    scratch.width = canvas.width || WIDTH; scratch.height = canvas.height || HEIGHT;
    const scratchCtx = scratch.getContext('2d');
    draw(scratchCtx);
    cache.set(key.layer, { signature, canvas: scratch });
    ctx.drawImage(scratch, 0, 0);
  }
  function drawBackdrop(ctx, textMetrics, box, readability) {
    const effect = readability.backdrop || {};
    if (!(Number(effect.opacity) > 0)) return;
    const padding = Math.max(0, Number(effect.padding) || 0);
    const x = Math.max(0, box.x - padding); const y = Math.max(0, box.y - padding);
    const right = Math.min(WIDTH, box.x + box.w + padding); const bottom = Math.min(HEIGHT, box.y + box.h + padding);
    const opacity = Math.max(0, Math.min(70, Number(effect.opacity) || 0));
    ctx.save();
    const blur = Math.max(0, Number(effect.blur) || 0);
    if (blur > 0) { ctx.shadowColor = `rgba(0,0,0,${opacity / 100})`; ctx.shadowBlur = blur; }
    ctx.fillStyle = `rgba(0,0,0,${opacity / 100 * .32})`;
    roundedRect(ctx, x, y, Math.max(1, right - x), Math.max(1, bottom - y), Math.min(32, padding));
    ctx.fill();
    if (blur > 0) {
      ctx.shadowBlur = 0;
      ctx.fillStyle = `rgba(0,0,0,${opacity / 100 * .12})`;
      roundedRect(ctx, x + blur * .18, y + blur * .18, Math.max(1, right - x - blur * .36), Math.max(1, bottom - y - blur * .36), Math.min(28, padding));
      ctx.fill();
    }
    ctx.restore();
  }
  function drawTextFrame(ctx, { title = '', subtitle = '', text = '', style = {}, layout: providedLayout } = {}) {
    const options = { ...DEFAULTS, ...(style || {}) };
    const layout = root.nurLayout?.normalizeLayout(providedLayout || options.layout || {}) || (providedLayout || options.layout || {});
    const box = key => {
      const p = layout[key];
      return { x: p.x * WIDTH / 100, y: p.y * HEIGHT / 100, w: p.w * WIDTH / 100, h: p.h * HEIGHT / 100, align: p.align, valign: p.valign };
    };
    const layers = [
      { name: 'title', content: options.titleVisible && title ? title : '', font: options.titleFontFamily, size: options.titleFontSize, color: options.titleColor, lineHeight: 1.12, weight: 600, maxLines: 0 },
      { name: 'subtitle', content: options.subtitleVisible && subtitle ? subtitle : '', font: options.subtitleFontFamily, size: options.subtitleFontSize, color: options.subtitleColor, lineHeight: 1.25, weight: 500, maxLines: 0 },
      { name: 'body', content: options.bodyVisible && text ? text : '', font: options.bodyFontFamily, size: options.bodyFontSize, color: options.bodyColor, lineHeight: 1.42, weight: 500, maxLines: 0, highlightWord: options.highlightWord, highlightColor: options.highlightColor },
    ];
    ctx.save();
    for (const layer of layers) {
      if (!layer.content) continue;
      const layerBox = box(layer.name);
      const readability = options[`${layer.name}Readability`] || presetReadability('readable');
      const key = { ...layer, box: layerBox, readability, layout: options.layout, rule: layer.name === 'title' ? options.titleRule : false, ruleColor: options.titleRuleColor };
      drawLayer(ctx, { layer: layer.name, ...key }, layerCtx => {
        drawBackdrop(layerCtx, null, layerBox, readability);
        drawLines(layerCtx, { text: layer.content, box: layerBox, family: layer.font, size: layer.size, color: layer.color, align: layerBox.align, valign: layerBox.valign, lineHeight: layer.lineHeight, highlightWord: layer.highlightWord || '', highlightColor: layer.highlightColor || '#D9B26A', weight: layer.weight, maxLines: layer.maxLines, readability });
      });
    }
    const titleBox = box('title');
    if (options.titleRule && options.titleVisible && options.subtitleVisible && title && subtitle) {
      ctx.save(); ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0; ctx.fillStyle = options.titleRuleColor || '#D9B26A';
      const width = titleBox.w * .42;
      const x = titleBox.align === 'left' ? titleBox.x : titleBox.align === 'right' ? titleBox.x + titleBox.w - width : titleBox.x + (titleBox.w - width) / 2;
      ctx.fillRect(x, titleBox.y + titleBox.h - 2, width, 2); ctx.restore();
    }
    ctx.restore();
    return { width: WIDTH, height: HEIGHT };
  }
  function presetReadability(preset) {
    const base = { stroke: { enabled: false, width: 0, color: '#000000', opacity: 70 }, halo: { blur: 0, color: '#000000', offsetX: 0, offsetY: 0, opacity: 0 }, backdrop: { opacity: 0, padding: 28, blur: 14 } };
    if (preset === 'light') return { stroke: { ...base.stroke, enabled: true, width: 2 }, halo: { blur: 10, color: '#000000', offsetX: 0, offsetY: 1, opacity: 42 }, backdrop: { ...base.backdrop, opacity: 12 } };
    if (preset === 'strong') return { stroke: { ...base.stroke, enabled: true, width: 6 }, halo: { blur: 28, color: '#000000', offsetX: 0, offsetY: 2, opacity: 72 }, backdrop: { ...base.backdrop, opacity: 55 } };
    if (preset === 'off') return base;
    return { stroke: { ...base.stroke, enabled: true, width: 4 }, halo: { blur: 18, color: '#000000', offsetX: 0, offsetY: 2, opacity: 58 }, backdrop: { ...base.backdrop, opacity: 35 } };
  }
  const api = { WIDTH, HEIGHT, DEFAULTS, drawLines, drawTextFrame, presetReadability };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.nurTextRenderer = api;
})(typeof window !== 'undefined' ? window : globalThis);
