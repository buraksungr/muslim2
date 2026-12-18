const test = require('node:test');
const assert = require('node:assert/strict');
const { makeTextLayer, makeEffectFrame, drawTextFrame } = require('../src/canvas-render.cjs');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { DEFAULT_LAYOUT } = require('../src/layout.js');
const { presetReadability } = require('../src/text-render.js');
const noReadability = presetReadability('off');
const { makePreviewImage } = require('../src/media.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('Türkçe ve uzun metin 1080x1920 şeffaf Canvas katmanına sığdırılır', () => {
  const png = makeTextLayer({
    text: 'İçeriğin Türkçe karakterleri eksiksiz çalışır: ğ, ü, ş, ö, ç, İ. Uzun metin otomatik olarak satırlara bölünür.',
    source: 'Örnek kaynak bilgisi',
    style: { fontFamily: 'Georgia', fontSize: 68, color: '#fff4dc' },
  });
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), 1080);
  assert.equal(png.readUInt32BE(20), 1920);
});

test('Efekt kareleri döngü sonunda aynı görüntüye ulaşır', () => {
  const first = makeEffectFrame(0, .65);
  const looped = makeEffectFrame(8, .65);
  assert.equal(looped.equals(first), true);
});

test('render punto ayarı değişince metin katmanının görünür ölçüsü değişir', async () => {
  async function visibleBounds(size) {
    const image = await loadImage(makeTextLayer({ text: 'Örnek metin', source: '', style: { fontFamily: 'Georgia', fontSize: size, color: '#ffffff', bodyReadability: noReadability } }));
    const canvas = createCanvas(1080, 1920);
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const { data, width, height } = context.getImageData(0, 0, 1080, 1920);
    let top = height, bottom = 0, left = width, right = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3]) {
      top = Math.min(top, y); bottom = Math.max(bottom, y); left = Math.min(left, x); right = Math.max(right, x);
    }
    return { width: right - left, height: bottom - top };
  }
  const small = await visibleBounds(36);
  const large = await visibleBounds(54);
  assert.ok(large.width > small.width);
  assert.ok(large.height > small.height);
});

test('ayrı metin renkleri rendera uygulanır ve görünürlük kapatılınca şeffaf kalır', () => {
  function render(color, visible = true) {
    const canvas = createCanvas(1080, 1920); const ctx = canvas.getContext('2d');
    drawTextFrame(ctx, { text: 'Renk kontrolü', style: { layout: DEFAULT_LAYOUT, bodyColor: color, bodyVisible: visible, bodyFontFamily: 'Georgia', bodyFontSize: 64 } });
    return ctx.getImageData(0, 0, 1080, 1920).data;
  }
  const gold = render('#D9B26A'); const white = render('#FFFFFF'); const hidden = render('#FFFFFF', false);
  let changed = false, visiblePixels = 0;
  for (let i = 0; i < gold.length; i += 4) { if (gold[i] !== white[i] || gold[i + 1] !== white[i + 1] || gold[i + 2] !== white[i + 2]) changed = true; if (white[i + 3]) visiblePixels++; }
  assert.ok(changed); assert.ok(visiblePixels > 0);
  assert.equal(hidden.some((value, index) => index % 4 === 3 && value > 0), false);
});

test('başlık, alt başlık ve metin katmanlarının boyutu ve rengi birbirinden bağımsızdır', () => {
  function layerSnapshot(key, size, color) {
    const canvas = createCanvas(1080, 1920); const ctx = canvas.getContext('2d');
    const visible = { title: false, subtitle: false, body: false }; visible[key] = true;
    const style = { layout: DEFAULT_LAYOUT, ...visible, titleFontFamily: 'Georgia', subtitleFontFamily: 'Georgia', bodyFontFamily: 'Georgia', titleFontSize: size, subtitleFontSize: size, bodyFontSize: size, titleColor: color, subtitleColor: color, bodyColor: color, titleRule: false, titleReadability: noReadability, subtitleReadability: noReadability, bodyReadability: noReadability };
    drawTextFrame(ctx, { title: 'Başlık deneme', subtitle: 'Alt başlık', text: 'Gövde metni', style });
    const data = ctx.getImageData(0, 0, 1080, 1920).data; let left=1080,right=-1,top=1920,bottom=-1,match=0;
    for(let y=0;y<1920;y++) for(let x=0;x<1080;x++){const i=(y*1080+x)*4;if(data[i+3]){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);if(data[i]>0)match++;}}
    return {width:right-left,height:bottom-top,nonTransparent:match,data};
  }
  for(const key of ['title','subtitle','body']){
    const small=layerSnapshot(key,30,'#D95A36'),large=layerSnapshot(key,56,'#43A7D6');
    assert.ok(large.width>small.width,`${key}: font size should enlarge the text`);
    assert.ok(large.height>small.height,`${key}: font size should increase text height`);
    let colorDiff=0;for(let i=0;i<large.data.length;i+=4)if(large.data[i+3]&& (large.data[i]!==small.data[i]||large.data[i+1]!==small.data[i+1]||large.data[i+2]!==small.data[i+2]))colorDiff++;
    assert.ok(colorDiff>0,`${key}: layer color should affect rendered pixels`);
  }
});

test('wallpaper önizlemesi seçilen dosyadan güvenli veri görseli üretir', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'nur-preview-'));
  const file = path.join(folder, 'wallpaper.png');
  const canvas = createCanvas(32, 48);
  canvas.getContext('2d').fillRect(0, 0, 32, 48);
  fs.writeFileSync(file, canvas.toBuffer('image/png'));
  try {
    const result = await makePreviewImage(file);
    assert.match(result, /^data:image\/jpeg;base64,/);
    await assert.rejects(makePreviewImage(path.join(folder, 'missing.png')), /bulunamadı/);
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});
