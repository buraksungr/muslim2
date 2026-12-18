(function installNurTextRenderer(root) {
  const WIDTH = 1080;
  const HEIGHT = 1920;
  const DEFAULTS = {
    titleFontFamily: 'Nur Cormorant Garamond', subtitleFontFamily: 'Nur Lora', bodyFontFamily: 'Nur Lora',
    titleFontSize: 72, subtitleFontSize: 30, bodyFontSize: 60,
    titleColor: '#D9B26A', subtitleColor: '#F1E6CD', bodyColor: '#FFFFFF',
    titleVisible: true, subtitleVisible: true, bodyVisible: true, titleRule: true, titleRulePosition: 'title', titleRuleLength: 0.42, titleRuleThickness: 2,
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
  function bounded(value, min, max, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
  }
  function paintText(ctx, text, x, y, align, color, readability = {}) {
    const stroke = readability.stroke || {};
    const halo = readability.halo || {};
    ctx.textAlign = align;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.miterLimit = 2;
    const blur = bounded(halo.blur, 0, 60);
    const haloOpacity = bounded(halo.opacity, 0, 100);
    if (blur > 0 && haloOpacity > 0) {
      // Stack three soft passes to keep the halo legible without depending on a
      // single renderer-specific shadow kernel.
      for (const [blurScale, alphaScale] of [[1, .34], [.72, .38], [.46, .42]]) {
        ctx.save();
        ctx.shadowColor = rgba(halo.color || '#000000', haloOpacity * alphaScale);
        ctx.shadowBlur = blur * blurScale;
        ctx.shadowOffsetX = bounded(halo.offsetX, -60, 60);
        ctx.shadowOffsetY = bounded(halo.offsetY, -60, 60);
        ctx.fillStyle = color;
        ctx.fillText(text, x, y);
        ctx.restore();
      }
    }
    const strokeWidth = bounded(stroke.width, 0, 24);
    if (stroke.enabled !== false && strokeWidth > 0 && bounded(stroke.opacity ?? 70, 0, 100) > 0) {
      ctx.save();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.miterLimit = 2;
      // Canvas strokes are centered. Doubling the path width then painting the
      // fill over its inner half leaves the requested width entirely outside.
      ctx.lineWidth = strokeWidth * 2;
      ctx.strokeStyle = rgba(stroke.color || '#000000', bounded(stroke.opacity ?? 70, 0, 100));
      ctx.strokeText(text, x, y);
      ctx.restore();
    }
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }
  function drawLines(ctx, { text, box, family, size, color, align = 'center', valign = 'middle', lineHeight = 1.42, highlightWord = '', highlightColor = '#D9B26A', weight = 500, maxLines = 0, readability = {} }) {
    if (!text) return null;
    let actualSize = Math.max(10, Number(size) || 40);
    const safeWidth = Math.max(1, box.w - bounded(readability.stroke?.width, 0, 24) * 2 - 8);
    let lines = wrap(ctx, text, safeWidth, family, actualSize, weight);
    while (maxLines && lines.length > maxLines && actualSize > 12) {
      actualSize -= 1; lines = wrap(ctx, text, safeWidth, family, actualSize, weight);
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
        const gap = Math.max(0, (safeWidth - widths.reduce((sum, value) => sum + value, 0)) / (words.length - 1));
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
    if (existing?.signature === signature) { ctx.drawImage(existing.canvas, 0, 0, WIDTH, HEIGHT); return; }
    const scratch = makeCanvasLike(ctx);
    if (!scratch) return draw(ctx);
    scratch.width = WIDTH; scratch.height = HEIGHT;
    const scratchCtx = scratch.getContext('2d');
    draw(scratchCtx);
    cache.set(key.layer, { signature, canvas: scratch });
    ctx.drawImage(scratch, 0, 0, WIDTH, HEIGHT);
  }
  function drawBackdrop(ctx, _textMetrics, box, readability) {
    const effect = readability.backdrop || {};
    const opacity = bounded(effect.opacity, 0, 80);
    if (!(opacity > 0)) return;
    const padding = bounded(effect.padding, 0, 120);
    const blur = bounded(effect.blur, 0, 120);
    const x = Math.max(0, box.x - padding), y = Math.max(0, box.y - padding);
    const right = Math.min(WIDTH, box.x + box.w + padding), bottom = Math.min(HEIGHT, box.y + box.h + padding);
    const width = Math.max(1, right - x), height = Math.max(1, bottom - y);
    ctx.save();
    // A radial field gives the backdrop feathered edges even when blur is zero;
    // the shadow extends the fade without creating a sharp rounded rectangle.
    const cx = x + width / 2, cy = y + height / 2;
    const radius = Math.max(width, height) * .72 + blur;
    const gradient = ctx.createRadialGradient(cx, cy, Math.min(width, height) * .08, cx, cy, Math.max(1, radius));
    gradient.addColorStop(0, `rgba(0,0,0,${opacity / 100 * .62})`);
    gradient.addColorStop(.56, `rgba(0,0,0,${opacity / 100 * .38})`);
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    if (blur > 0) { ctx.shadowColor = `rgba(0,0,0,${opacity / 100 * .32})`; ctx.shadowBlur = blur; }
    ctx.fillStyle = gradient;
    ctx.fillRect(x, y, width, height);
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
        const metrics = drawLines(layerCtx, { text: layer.content, box: layerBox, family: layer.font, size: layer.size, color: layer.color, align: layerBox.align, valign: layerBox.valign, lineHeight: layer.lineHeight, highlightWord: layer.highlightWord || '', highlightColor: layer.highlightColor || '#D9B26A', weight: layer.weight, maxLines: layer.maxLines, readability });
        return metrics;
      });
    }
    const ruleTarget = options.titleRulePosition === 'subtitle' ? 'subtitle' : 'title';
    const targetLayer = layers.find(layer => layer.name === ruleTarget);
    const targetBox = box(ruleTarget);
    const content = targetLayer?.content;
    if (options.titleRule && content) {
      const readability = options[`${ruleTarget}Readability`] || presetReadability('readable');
      const safeWidth = Math.max(1, targetBox.w - bounded(readability.stroke?.width, 0, 24) * 2 - 8);
      const ruleLines = wrap(ctx, content, safeWidth, targetLayer.font, targetLayer.size, targetLayer.weight);
      const totalHeight = ruleLines.length * targetLayer.size * targetLayer.lineHeight;
      const top = targetBox.valign === 'top' ? targetBox.y : targetBox.valign === 'bottom' ? targetBox.y + targetBox.h - totalHeight : targetBox.y + (targetBox.h - totalHeight) / 2;
      const ruleY = Math.min(HEIGHT - 1, top + totalHeight + 10);
      const width = targetBox.w * bounded(options.titleRuleLength, .05, 1, .42);
      const thickness = bounded(options.titleRuleThickness, 1, 24, 2);
      const x = targetBox.align === 'left' ? targetBox.x : targetBox.align === 'right' ? targetBox.x + targetBox.w - width : targetBox.x + (targetBox.w - width) / 2;
      ctx.save(); ctx.fillStyle = options.titleColor || '#D9B26A';
      roundedRect(ctx, x, ruleY, width, thickness, thickness / 2); ctx.fill(); ctx.restore();
    }
    ctx.restore();
    return { width: WIDTH, height: HEIGHT };
  }
  function presetReadability(preset) {
    const base = { stroke: { enabled: false, width: 0, color: '#000000', opacity: 70 }, halo: { blur: 0, color: '#000000', offsetX: 0, offsetY: 0, opacity: 0 }, backdrop: { opacity: 0, padding: 60, blur: 30 } };
    if (preset === 'light') return { stroke: { ...base.stroke, enabled: true, width: 3 }, halo: { blur: 12, color: '#000000', offsetX: 0, offsetY: 1, opacity: 55 }, backdrop: { ...base.backdrop, opacity: 15 } };
    if (preset === 'strong') return { stroke: { ...base.stroke, enabled: true, width: 10 }, halo: { blur: 40, color: '#000000', offsetX: 0, offsetY: 2, opacity: 90 }, backdrop: { ...base.backdrop, opacity: 60 } };
    if (preset === 'off') return base;
    return { stroke: { ...base.stroke, enabled: true, width: 6 }, halo: { blur: 24, color: '#000000', offsetX: 0, offsetY: 2, opacity: 75 }, backdrop: { ...base.backdrop, opacity: 40 } };
  }
  const api = { WIDTH, HEIGHT, DEFAULTS, drawLines, drawTextFrame, presetReadability };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.nurTextRenderer = api;
})(typeof window !== 'undefined' ? window : globalThis);
