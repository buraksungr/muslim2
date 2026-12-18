(function installNurMotion(root) {
  const WIDTH = 1080, HEIGHT = 1920;
  const DEFAULT_MOTION = {
    enabled: true, zoomEnabled: true, zoomAmount: 6, zoomDirection: 'in', zoomCenterMode: 'middle', zoomCenter: { x: .5, y: .5 },
    particlesEnabled: true, particleType: 'dust', particleCount: 40, particleSpeed: .14, particleMinSize: 1.2, particleMaxSize: 3.4,
    particleOpacityMin: .25, particleOpacityMax: .6, particleDirection: 'up', particleSway: .18, particleTwinkle: .32, particleBlur: .25,
    customParticlePaths: [],
  };
  const SHAPES = {
    dust: 'M0 -1 C.5 -.7 .7 -.5 1 0 C.6 .5 .3 .7 0 1 C-.5 .6 -.7 .3 -1 0 C-.7 -.5 -.4 -.7 0 -1Z',
    firefly: 'M0 -1 L.18 -.18 L1 0 L.18 .18 L0 1 L-.18 .18 L-1 0 L-.18 -.18Z',
    leaf: 'M0 -1 C.82 -.7 1 .1 0 1 C-.86 .7 -1 -.2 0 -1Z M-.7 .5 L.72 -.55',
    bird: 'M-1 -.15 Q-.55 -.9 0 -.18 Q.5 -.9 1 -.15 Q.48 -.35 0 .45 Q-.52 -.35 -1 -.15Z',
  };
  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
  function hashSeed(value) { let h = 2166136261; for (const char of String(value)) { h ^= char.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  function randomFactory(seed) {
    let value = hashSeed(seed) || 1;
    return () => { value += 0x6D2B79F5; let t = value; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function easeInOut(progress) { return (1 - Math.cos(Math.PI * clamp(progress, 0, 1))) / 2; }
  function computeZoomTransform(imageWidth, imageHeight, time, duration, motion = {}) {
    const s = { ...DEFAULT_MOTION, ...(motion || {}) };
    const progress = duration > 0 ? clamp(time / duration, 0, 1) : 0;
    const ease = easeInOut(progress);
    const amount = s.enabled && s.zoomEnabled ? clamp(Number(s.zoomAmount) || 0, 0, 15) / 100 : 0;
    const zoom = amount ? (s.zoomDirection === 'out' ? 1 + amount * (1 - ease) : 1 + amount * ease) : 1;
    const cover = Math.max(WIDTH / imageWidth, HEIGHT / imageHeight) * zoom;
    const width = imageWidth * cover, height = imageHeight * cover;
    const center = s.zoomCenterMode === 'custom' ? s.zoomCenter || { x: .5, y: .5 } : { x: .5, y: .5 };
    const centerX = clamp(Number.isFinite(Number(center.x)) ? Number(center.x) : .5, 0, 1);
    const centerY = clamp(Number.isFinite(Number(center.y)) ? Number(center.y) : .5, 0, 1);
    const focusX = centerX * WIDTH;
    const focusY = centerY * HEIGHT;
    return { x: focusX - width * centerX, y: focusY - height * centerY, width, height, zoom, progress, ease };
  }
  function isInTextSafeZone(x, y, layout) {
    if (!layout) return false;
    return ['title', 'subtitle', 'body'].some(key => {
      const box = layout[key]; if (!box) return false;
      const padX = key === 'body' ? 2 : 3, padY = 2;
      return x * 100 >= box.x - padX && x * 100 <= box.x + box.w + padX && y * 100 >= box.y - padY && y * 100 <= box.y + box.h + padY;
    });
  }
  function createParticles(count, seed, layout) {
    const random = randomFactory(seed);
    const items = [];
    for (let i = 0; i < clamp(Math.round(count || 40), 10, 120); i++) {
      let x = random(), y = random();
      for (let retry = 0; retry < 24 && isInTextSafeZone(x, y, layout); retry++) { x = random(); y = random(); }
      items.push({ x, y, phase: random(), size: random(), opacity: random(), sway: random() * Math.PI * 2, cycles: 1 + Math.floor(random() * 3), rotate: random() * Math.PI * 2, rotateSpeed: (random() - .5) * .18 });
    }
    return items;
  }
  function pathConstructor() {
    if (typeof root.Path2D === 'function') return root.Path2D;
    if (typeof require === 'function') { try { return require('@napi-rs/canvas').Path2D; } catch {} }
    return null;
  }
  function drawLightEffects(ctx, time, intensity = .65, width = WIDTH, height = HEIGHT) {
    const scale = width / WIDTH, effect = clamp(Number(intensity) || 0, 0, 1);
    const phase = ((time % 8) + 8) % 8;
    const beamAlpha = .035 + effect * .075;
    ctx.save();
    for (let b = 0; b < 3; b++) {
      const x = width * (.18 + b * .32) + Math.sin(phase * Math.PI / 4 + b * 2.1) * 85 * scale;
      const gradient = ctx.createLinearGradient(x - 65 * scale, 0, x + 85 * scale, height);
      gradient.addColorStop(0, `rgba(250,221,160,${beamAlpha * .05})`); gradient.addColorStop(.48, `rgba(250,221,160,${beamAlpha})`); gradient.addColorStop(1, 'rgba(250,221,160,0)');
      ctx.fillStyle = gradient; ctx.beginPath(); ctx.moveTo(x - 75 * scale, 0); ctx.lineTo(x + 20 * scale, 0); ctx.lineTo(x + 205 * scale, height); ctx.lineTo(x + 37 * scale, height); ctx.closePath(); ctx.fill();
    }
    for (let p = 0; p < 28; p++) {
      const seed = p * 87.19;
      const x = (seed * 1.585 + Math.sin(phase * Math.PI / 4 + seed) * 10) % width;
      const y = ((seed * 2.655 - (phase / 8) * height) % height + height) % height;
      const radius = (1.5 + (p % 4) * .55) * scale;
      ctx.fillStyle = `rgba(255,231,179,${.07 + effect * .12})`; ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
    }
    const vignette = ctx.createRadialGradient(width / 2, height / 2, height * .24, width / 2, height / 2, height * .73);
    vignette.addColorStop(0, 'rgba(0,0,0,0)'); vignette.addColorStop(1, `rgba(0,0,0,${.22 + effect * .16})`);
    ctx.fillStyle = vignette; ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
  function drawParticles(ctx, time, duration, motion = {}, layout, seed = 0, particles) {
    const s = { ...DEFAULT_MOTION, ...(motion || {}) };
    if (!s.enabled || !s.particlesEnabled || Number(s.particleCount) <= 0) return;
    const list = particles || createParticles(s.particleCount, `${seed}:${s.particleType}:${s.particleCount}`, layout);
    const paths = (s.particleType === 'custom' && Array.isArray(s.customParticlePaths) && s.customParticlePaths.length ? s.customParticlePaths : [SHAPES[s.particleType] || SHAPES.dust]).map(str => {
      const Ctor = pathConstructor(); try { return Ctor ? new Ctor(str) : null; } catch { return null; }
    }).filter(Boolean);
    const cycleDuration = Math.max(.1, Number(duration) || 1);
    const speed = clamp(Number(s.particleSpeed) || .14, .02, 1);
    const cycleCount = Math.max(1, Math.round(speed * 8));
    const minSize = clamp(Number(s.particleMinSize) || 1, .5, 18), maxSize = clamp(Number(s.particleMaxSize) || 3.4, minSize, 24);
    const opacityMin = clamp(Number(s.particleOpacityMin ?? .25), 0, 1), opacityMax = clamp(Number(s.particleOpacityMax ?? .6), opacityMin, 1);
    const direction = s.particleDirection || 'up';
    ctx.save();
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const phase = ((time / cycleDuration * p.cycles * cycleCount + p.phase) % 1 + 1) % 1;
      const fade = Math.min(1, phase / .08, (1 - phase) / .08);
      if (fade <= 0) continue;
      const size = minSize + (maxSize - minSize) * p.size;
      let y = direction === 'down' ? phase * (HEIGHT * 1.2) - HEIGHT * .1 : HEIGHT * .9 - phase * (HEIGHT * 1.2);
      let x = p.x * WIDTH + Math.sin(time / cycleDuration * Math.PI * 2 * p.cycles + p.sway) * Number(s.particleSway ?? .18) * 90;
      if (direction === 'diagonal') x += (phase - .5) * 170;
      const nx = x / WIDTH, ny = y / HEIGHT;
      if (isInTextSafeZone(nx, ny, layout)) continue;
      const blink = s.particleTwinkle ? .72 + .28 * Math.sin((time / cycleDuration * p.cycles + p.phase) * Math.PI * 4) ** 2 : 1;
      ctx.save(); ctx.globalAlpha = (opacityMin + (opacityMax - opacityMin) * p.opacity) * fade * blink;
      if (Number(s.particleBlur) > 0) ctx.shadowBlur = size * Number(s.particleBlur) * 1.2;
      ctx.shadowColor = s.particleType === 'firefly' ? '#ffd992' : '#e5d6b6';
      const path = paths[i % Math.max(1, paths.length)];
      ctx.translate(x, y); ctx.rotate(p.rotate + time * p.rotateSpeed); ctx.scale(size, size);
      ctx.fillStyle = s.particleType === 'leaf' ? '#afc69a' : s.particleType === 'bird' ? '#cfd7d0' : s.particleType === 'firefly' ? '#ffe5aa' : '#e8dcc3';
      if (path) ctx.fill(path); else { ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    ctx.restore();
  }
  function drawMotionBackground(ctx, image, time, duration, motion = {}) {
    const s = { ...DEFAULT_MOTION, ...(motion || {}) };
    ctx.save(); ctx.clearRect(0, 0, WIDTH, HEIGHT); ctx.fillStyle = '#101a1c'; ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    if (image) { const tr = computeZoomTransform(image.width || image.naturalWidth, image.height || image.naturalHeight, time, duration, s); ctx.drawImage(image, tr.x, tr.y, tr.width, tr.height); }
    ctx.restore();
  }
  function extractSvgPaths(svgText) {
    const source = String(svgText || '');
    if (source.length > 250000 || /<!DOCTYPE|<!ENTITY/i.test(source)) throw new Error('SVG dosyası çok büyük veya güvenli değil.');
    const paths = [];
    const number = value => Number(value || 0);
    const attrsOf = text => Object.fromEntries([...text.matchAll(/([a-zA-Z]+)\s*=\s*(["'])([\s\S]*?)\2/g)].map(m => [m[1].toLowerCase(), m[3]]));
    const tagRe = /<(path|circle|ellipse|rect|line|polyline|polygon)\b([^>]*)>/gi; let match;
    while ((match = tagRe.exec(source)) && paths.length < 16) {
      const [, tag, rawAttrs] = match; const a = attrsOf(rawAttrs); let d = '';
      if (tag.toLowerCase() === 'path') d = a.d || '';
      else if (tag.toLowerCase() === 'circle') { const x=number(a.cx),y=number(a.cy),r=number(a.r); if(r>0)d=`M ${x-r} ${y} A ${r} ${r} 0 1 0 ${x+r} ${y} A ${r} ${r} 0 1 0 ${x-r} ${y} Z`; }
      else if (tag.toLowerCase() === 'ellipse') { const x=number(a.cx),y=number(a.cy),rx=number(a.rx),ry=number(a.ry); if(rx>0&&ry>0)d=`M ${x-rx} ${y} C ${x-rx} ${y-ry*1.33} ${x+rx} ${y-ry*1.33} ${x+rx} ${y} C ${x+rx} ${y+ry*1.33} ${x-rx} ${y+ry*1.33} ${x-rx} ${y} Z`; }
      else if (tag.toLowerCase() === 'rect') { const x=number(a.x),y=number(a.y),w=number(a.width),h=number(a.height); if(w>0&&h>0)d=`M ${x} ${y} H ${x+w} V ${y+h} H ${x} Z`; }
      else if (tag.toLowerCase() === 'line') d=`M ${number(a.x1)} ${number(a.y1)} L ${number(a.x2)} ${number(a.y2)}`;
      else if (tag.toLowerCase() === 'polyline' || tag.toLowerCase() === 'polygon') {
        const points = String(a.points || '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
        if(points.length>=4&&points.length%2===0&&points.every(Number.isFinite)){d=`M ${points[0]} ${points[1]}`;for(let i=2;i<points.length;i+=2)d+=` L ${points[i]} ${points[i+1]}`;if(tag.toLowerCase()==='polygon')d+=' Z';}
      }
      if (d && d.length <= 20000 && /^[\s\dMmZzLlHhVvCcSsQqTtAaEe+.,-]+$/.test(d)) paths.push(d);
    }
    if (!paths.length) throw new Error('SVG içinde güvenli ve desteklenen path/şekil bulunamadı.');
    return paths;
  }
  const api = { WIDTH, HEIGHT, DEFAULT_MOTION, SHAPES, hashSeed, randomFactory, easeInOut, computeZoomTransform, createParticles, drawLightEffects, drawParticles, drawMotionBackground, extractSvgPaths, isInTextSafeZone };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.nurMotion = api;
})(typeof window !== 'undefined' ? window : globalThis);
