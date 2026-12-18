(function installSmartGuides(root) {
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  function snapLayout(layout, key, options = {}) {
    const next = JSON.parse(JSON.stringify(layout));
    const box = next[key];
    const threshold = Number(options.thresholdPx) || 6;
    const width = Math.max(1, Number(options.width) || 540);
    const height = Math.max(1, Number(options.height) || 960);
    const resize = options.corner || '';
    if (!box || options.enabled === false || options.altKey) return { layout: next, guides: [], gaps: [] };
    const others = Object.entries(next).filter(([name]) => name !== key).map(([name, b]) => ({ name, box: b }));
    const guideList = [];
    const axes = [
      { axis: 'x', scale: width, size: 'w', position: 'x', start: resize.includes('w'), end: resize.includes('e'), center: !resize },
      { axis: 'y', scale: height, size: 'h', position: 'y', start: resize.includes('n'), end: resize.includes('s'), center: !resize },
    ];
    for (const cfg of axes) {
      const feature = (b, kind) => kind === 'start' ? b[cfg.position] : kind === 'end' ? b[cfg.position] + b[cfg.size] : b[cfg.position] + b[cfg.size] / 2;
      const targets = [{ value: 50, central: true, label: 'stage' }];
      for (const item of others) for (const kind of ['start', 'center', 'end']) targets.push({ value: feature(item.box, kind), central: false, label: item.name });
      const activeKinds = resize ? (cfg.start ? ['start'] : cfg.end ? ['end'] : []) : ['start', 'center', 'end'];
      let best = null;
      for (const active of activeKinds) for (const target of targets) {
        const deltaPx = (target.value - feature(box, active)) * cfg.scale / 100;
        if (Math.abs(deltaPx) <= threshold && (!best || Math.abs(deltaPx) < Math.abs(best.deltaPx))) best = { active, target, deltaPx };
      }
      if (!best) continue;
      const delta = best.deltaPx * 100 / cfg.scale;
      if (!resize) box[cfg.position] = clamp(box[cfg.position] + delta, 0, 100 - box[cfg.size]);
      else if (cfg.start) { const end = box[cfg.position] + box[cfg.size]; box[cfg.position] = clamp(box[cfg.position] + delta, 0, end - 5); box[cfg.size] = end - box[cfg.position]; }
      else if (cfg.end) box[cfg.size] = clamp(box[cfg.size] + delta, 5, 100 - box[cfg.position]);
      guideList.push({ axis: cfg.axis, value: best.target.value, central: best.target.central });
    }
    const gaps = [];
    if (!resize) {
      const centerY = box.y + box.h / 2;
      const peers = others.filter(item => Math.abs(item.box.y + item.box.h / 2 - centerY) * height / 100 <= threshold * 2);
      const left = peers.filter(item => item.box.x + item.box.w <= box.x).sort((a, b) => b.box.x + b.box.w - (a.box.x + a.box.w))[0];
      const right = peers.filter(item => item.box.x >= box.x + box.w).sort((a, b) => a.box.x - b.box.x)[0];
      if (left && right) {
        const a = (box.x - left.box.x - left.box.w) * width / 100;
        const b = (right.box.x - box.x - box.w) * width / 100;
        if (a >= 0 && Math.abs(a - b) <= threshold) gaps.push({ axis: 'x', value: Math.round((a + b) / 2), at: box.x + box.w / 2, cross: centerY * 1.7778 });
      }
      const centerX = box.x + box.w / 2;
      const verticalPeers = others.filter(item => Math.abs(item.box.x + item.box.w / 2 - centerX) * width / 100 <= threshold * 2);
      const above = verticalPeers.filter(item => item.box.y + item.box.h <= box.y).sort((a, b) => b.box.y + b.box.h - (a.box.y + a.box.h))[0];
      const below = verticalPeers.filter(item => item.box.y >= box.y + box.h).sort((a, b) => a.box.y - b.box.y)[0];
      if (above && below) {
        const a = (box.y - above.box.y - above.box.h) * height / 100;
        const b = (below.box.y - box.y - box.h) * height / 100;
        if (a >= 0 && Math.abs(a - b) <= threshold) gaps.push({ axis: 'y', value: Math.round((a + b) / 2), at: (box.y + box.h / 2) * 1.7778, cross: centerX });
      }
    }
    return { layout: next, guides: guideList, gaps };
  }
  const api = { snapLayout };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.nurSmartGuides = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
