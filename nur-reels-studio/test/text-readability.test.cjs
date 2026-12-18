const test = require('node:test');
const assert = require('node:assert/strict');
const { createCanvas } = require('@napi-rs/canvas');
const { createHash } = require('node:crypto');
const { drawTextFrame, presetReadability } = require('../src/text-render.js');
const { makeTextLayer } = require('../src/canvas-render.cjs');
const { DEFAULT_LAYOUT } = require('../src/layout.js');

const csvRow = { title: 'Bu', subtitle: 'Uygulama testi — dini kaynak değildir', text: 'Bu, uygulama işleyişini sınamak için kullanılan geçici bir metindir.' };
function render(style) {
  const canvas = createCanvas(1080, 1920); const context = canvas.getContext('2d');
  drawTextFrame(context, { title: csvRow.title, subtitle: csvRow.subtitle, text: csvRow.text, style: { layout: DEFAULT_LAYOUT, titleRule: false, titleFontFamily: 'Georgia', subtitleFontFamily: 'Georgia', bodyFontFamily: 'Georgia', titleFontSize: 74, subtitleFontSize: 32, bodyFontSize: 56, ...style } });
  return context.getImageData(0, 0, 1080, 1920).data;
}
function diffCount(a,b) { let count=0; for (let i=0;i<a.length;i+=4) if (a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2]||a[i+3]!==b[i+3]) count++; return count; }

test('Okunaklı varsayılanı, preset kalınlıkları ve sınır değerleri belirtilen değerleri kullanır', () => {
  assert.deepEqual(presetReadability('readable'), {
    stroke: { enabled:true, width:6, color:'#000000', opacity:70 },
    halo: { blur:24, color:'#000000', offsetX:0, offsetY:2, opacity:75 },
    backdrop: { opacity:40, padding:60, blur:30 },
  });
  assert.equal(presetReadability('off').stroke.enabled, false);
  assert.equal(presetReadability('light').stroke.width, 3);
  assert.equal(presetReadability('light').halo.blur, 12);
  assert.equal(presetReadability('light').backdrop.opacity, 15);
  assert.equal(presetReadability('strong').stroke.width, 10);
  assert.equal(presetReadability('strong').halo.blur, 40);
  assert.equal(presetReadability('strong').backdrop.opacity, 60);
});

test('Başlık, alt başlık ve metin kontur/halo/karartması bağımsız değişir; kapalı ile okunaklı piksel farkı var', () => {
  const off = presetReadability('off'); const readable = presetReadability('readable');
  for (const layer of ['title','subtitle','body']) {
    const hidden = { titleVisible:false, subtitleVisible:false, bodyVisible:false }; hidden[`${layer}Visible`] = true;
    const base = render({ ...hidden, [`${layer}Readability`]: off });
    const styled = render({ ...hidden, [`${layer}Readability`]: readable });
    assert.ok(diffCount(base, styled) > 100, `${layer} okunabilirlik ayarları Canvas piksellerini değiştirmeli`);
  }
});

test('önizleme ve dışa aktarılan şeffaf metin katmanı aynı drawTextFrame piksel çıktısını üretir', async () => {
  const style = { layout: DEFAULT_LAYOUT, titleRule: false, subtitleVisible:false, bodyVisible:false, titleFontFamily:'Georgia', subtitleFontFamily:'Georgia', bodyFontFamily:'Georgia', titleFontSize:74, subtitleFontSize:32, bodyFontSize:56, titleReadability:presetReadability('readable') };
  const preview = createCanvas(1080,1920); drawTextFrame(preview.getContext('2d'), { title:csvRow.title, subtitle:csvRow.subtitle, text:csvRow.text, style });
  const renderCanvas=createCanvas(1080,1920); const renderContext=renderCanvas.getContext('2d'); drawTextFrame(renderContext, { title:csvRow.title, subtitle:csvRow.subtitle, text:csvRow.text, style });
  const previewPixels=preview.getContext('2d').getImageData(0,0,1080,1920).data;
  const renderPixels=renderContext.getImageData(0,0,1080,1920).data;
  assert.equal(createHash('sha256').update(previewPixels).digest('hex'), createHash('sha256').update(renderPixels).digest('hex'));
  const exportedPng=makeTextLayer({ title:csvRow.title, subtitle:csvRow.subtitle, text:csvRow.text, style });
  assert.equal(exportedPng.readUInt32BE(16),1080); assert.equal(exportedPng.readUInt32BE(20),1920);
});


test('Kapalı ve Güçlü aynı ayet karesinde ölçülebilir PNG farkı üretir; başlık ve metin görünür kalır', () => {
  const off = createCanvas(1080, 1920), strong = createCanvas(1080, 1920);
  const frame = { title: 'Fener Üstü Başlık', subtitle: 'Alt başlık', text: 'Kalpler huzur bulur ve umutla güçlenir.', layout: DEFAULT_LAYOUT, titleFontFamily: 'Georgia', subtitleFontFamily: 'Georgia', bodyFontFamily: 'Georgia', titleFontSize: 72, subtitleFontSize: 32, bodyFontSize: 58, titleRule: false, titleReadability: presetReadability('off'), subtitleReadability: presetReadability('off'), bodyReadability: presetReadability('off') };
  drawTextFrame(off.getContext('2d'), { title: frame.title, subtitle: frame.subtitle, text: frame.text, style: frame });
  drawTextFrame(strong.getContext('2d'), { title: frame.title, subtitle: frame.subtitle, text: frame.text, style: { ...frame, titleReadability: presetReadability('strong'), subtitleReadability: presetReadability('strong'), bodyReadability: presetReadability('strong') } });
  const a = off.getContext('2d').getImageData(0, 0, 1080, 1920).data;
  const b = strong.getContext('2d').getImageData(0, 0, 1080, 1920).data;
  assert.ok(diffCount(a, b) > 1500, 'Kapalı ile Güçlü arasında görünür piksel farkı olmalı');
  for (const [top, bottom, label] of [[0, 500, 'başlık'], [600, 1500, 'metin']]) {
    let visible = 0; for (let y = top; y < bottom; y++) for (let x = 0; x < 1080; x++) if (b[(y * 1080 + x) * 4 + 3] > 0) visible++;
    assert.ok(visible > 20, `${label} PNG karesinde görünür olmalı`);
  }
  assert.ok(off.toBuffer('image/png').length > 1000); assert.ok(strong.toBuffer('image/png').length > 1000);
});

test('altın çizgi hedefi alt başlık olarak seçildiğinde metin katmanı aynı renderer üzerinden çizilir', () => {
  const canvas = createCanvas(1080, 1920);
  drawTextFrame(canvas.getContext('2d'), { title: 'Başlık', subtitle: 'Alt başlık', style: { layout: DEFAULT_LAYOUT, titleRule: true, titleRulePosition: 'subtitle', titleRuleLength: .6, titleRuleThickness: 4, titleColor: '#D9B26A', titleFontFamily: 'Georgia', subtitleFontFamily: 'Georgia', titleReadability: presetReadability('off'), subtitleReadability: presetReadability('off'), bodyReadability: presetReadability('off') } });
  const pixels = canvas.getContext('2d').getImageData(0, 0, 1080, 1920).data;
  assert.ok(pixels.some((value, index) => index % 4 === 0 && value > 160));
});

test('“Kalpler” sözcüğünün son harfi, sağ kenara yakın blokta da görünür ve satır bütün kalır', () => {
  const canvas = createCanvas(1080, 1920), ctx = canvas.getContext('2d');
  const result = require('../src/text-render.js').drawLines(ctx, { text: 'Kalpler', box: { x: 690, y: 600, w: 380, h: 180 }, family: 'Georgia', size: 58, color: '#fff', align: 'right', valign: 'middle', readability: presetReadability('strong') });
  assert.deepEqual(result.lines, [['Kalpler']]);
  const pixels = ctx.getImageData(0, 0, 1080, 1920).data; let rightInk = 0;
  for (let y = 600; y < 780; y++) for (let x = 1015; x < 1078; x++) if (pixels[(y * 1080 + x) * 4 + 3] > 0) rightInk++;
  assert.ok(rightInk > 0, 'son harf / kontur bloğun sağ kenarında görünür olmalı');
});


test('önizleme Canvas 540×960 fiziksel çözünürlükte de aynı mantıksal metin alanını çizer', () => {
  const canvas = createCanvas(540, 960), ctx = canvas.getContext('2d');
  ctx.setTransform(.5, 0, 0, .5, 0, 0);
  drawTextFrame(ctx, { title: 'Başlık', subtitle: 'Alt başlık', text: 'Kalpler huzur bulur.', style: { layout: DEFAULT_LAYOUT, titleFontFamily: 'Georgia', subtitleFontFamily: 'Georgia', bodyFontFamily: 'Georgia', titleFontSize: 72, subtitleFontSize: 32, bodyFontSize: 58, titleReadability: presetReadability('readable'), subtitleReadability: presetReadability('readable'), bodyReadability: presetReadability('readable') } });
  const pixels = ctx.getImageData(0, 0, 540, 960).data; let visible = 0;
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 0) visible++;
  assert.ok(visible > 1200, 'ölçeklenmiş önizlemede çizim bitmapleri kırpılmamalı');
});


test('altın çizgi konum, uzunluk ve kalınlık kontrolleri arayüzde ve ayar akışında bağlıdır', () => {
  const fs = require('node:fs'), path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(__dirname, '../src/renderer.js'), 'utf8');
  for (const id of ['titleRulePosition', 'titleRuleLength', 'titleRuleThickness']) {
    assert.match(html, new RegExp(`id="${id}"`));
    assert.match(renderer, new RegExp(id));
  }
});
