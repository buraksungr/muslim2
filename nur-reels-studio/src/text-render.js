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
  function font(ctx, family, size, weight = 500) { ctx.font = `${weight} ${size}px "${family || 'Georgia'}", Georgia, serif`; }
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
  function drawLines(ctx, { text, box, family, size, color, align = 'center', valign = 'middle', lineHeight = 1.42, highlightWord = '', highlightColor = '#D9B26A', weight = 500, maxLines = 0 }) {
    if (!text) return;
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
          ctx.fillStyle = isHighlighted(word, highlightWord) ? highlightColor : color;
          ctx.fillText(word, cursor, y); cursor += widths[index] + gap;
        });
      } else {
        const line = words.join(' ');
        if (!words.some(word => isHighlighted(word, highlightWord))) {
          ctx.fillStyle = color; ctx.textAlign = anchor; ctx.fillText(line, x, y);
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
            ctx.fillStyle = run.highlight ? highlightColor : color;
            ctx.fillText(run.text, cursor, y); cursor += widths[index] + (index < runs.length - 1 ? ctx.measureText(' ').width : 0);
          });
        }
      }
      y += lineStep;
    }
    return { lines, fontSize: actualSize, lineHeight: lineStep };
  }
  function drawTextFrame(ctx, { title = '', subtitle = '', text = '', style = {}, layout: providedLayout } = {}) {
    const options = { ...DEFAULTS, ...(style || {}) };
    const layout = root.nurLayout?.normalizeLayout(providedLayout || options.layout || {}) || (providedLayout || options.layout || {});
    const box = key => {
      const p = layout[key];
      return { x: p.x * WIDTH / 100, y: p.y * HEIGHT / 100, w: p.w * WIDTH / 100, h: p.h * HEIGHT / 100, align: p.align, valign: p.valign };
    };
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.68)'; ctx.shadowBlur = 15; ctx.shadowOffsetY = 2;
    const titleBox = box('title');
    if (options.titleVisible && title) {
      const titleTextBox = { ...titleBox, h: Math.max(10, titleBox.h - (options.titleRule && options.subtitleVisible && subtitle ? 5 : 0)) };
      drawLines(ctx, { text: title, box: titleTextBox, family: options.titleFontFamily, size: options.titleFontSize, color: options.titleColor, align: titleBox.align, valign: titleBox.valign, lineHeight: 1.12, weight: 600 });
    }
    if (options.titleRule && options.titleVisible && options.subtitleVisible && title && subtitle) {
      ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; ctx.fillStyle = options.titleRuleColor || '#D9B26A';
      const width = titleBox.w * .42;
      const x = titleBox.align === 'left' ? titleBox.x : titleBox.align === 'right' ? titleBox.x + titleBox.w - width : titleBox.x + (titleBox.w - width) / 2;
      ctx.fillRect(x, titleBox.y + titleBox.h - 2, width, 2);
    }
    if (options.subtitleVisible && subtitle) {
      const subtitleBox = box('subtitle');
      drawLines(ctx, { text: subtitle, box: subtitleBox, family: options.subtitleFontFamily, size: options.subtitleFontSize, color: options.subtitleColor, align: subtitleBox.align, valign: subtitleBox.valign, lineHeight: 1.25, weight: 500 });
    }
    if (options.bodyVisible && text) {
      const bodyBox = box('body');
      drawLines(ctx, { text, box: bodyBox, family: options.bodyFontFamily, size: options.bodyFontSize, color: options.bodyColor, align: bodyBox.align, valign: bodyBox.valign, lineHeight: 1.42, highlightWord: options.highlightWord, highlightColor: options.highlightColor, weight: 500 });
    }
    ctx.restore();
    return { width: WIDTH, height: HEIGHT };
  }
  const api = { WIDTH, HEIGHT, DEFAULTS, drawLines, drawTextFrame };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.nurTextRenderer = api;
})(typeof window !== 'undefined' ? window : globalThis);
