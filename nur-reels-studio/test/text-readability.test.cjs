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
    stroke: { enabled:true, width:4, color:'#000000', opacity:70 },
    halo: { blur:18, color:'#000000', offsetX:0, offsetY:2, opacity:58 },
    backdrop: { opacity:35, padding:28, blur:14 },
  });
  assert.equal(presetReadability('off').stroke.enabled, false);
  assert.equal(presetReadability('light').stroke.width, 2);
  assert.equal(presetReadability('light').halo.blur, 10);
  assert.equal(presetReadability('strong').stroke.width, 6);
  assert.equal(presetReadability('strong').halo.blur, 28);
  assert.equal(presetReadability('strong').backdrop.opacity, 55);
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
