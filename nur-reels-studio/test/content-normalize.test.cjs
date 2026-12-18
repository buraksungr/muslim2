const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeContentRows } = require('../src/content-normalize.cjs');

test('CSV başlık alanını kullanır veya yalnızca kaynak metninin ilk virgül öncesi bölümünü başlık yapar', () => {
  const rows = normalizeContentRows([
    { tur: 'ayet', metin_tr: 'CSV metni aynen kalır.', kaynak: 'Bakara, 2:255', baslik: 'CSV başlığı' },
    { tur: 'hadis', metin_tr: 'Başka CSV metni.', kaynak: 'Buhari, İman 1' },
  ]);
  assert.equal(rows[0].title, 'CSV başlığı');
  assert.equal(rows[0].metin_tr, 'CSV metni aynen kalır.');
  assert.equal(rows[0].kaynak, 'Bakara, 2:255');
  assert.equal(rows[1].title, 'Buhari');
  assert.equal(rows[1].subtitle, 'Buhari, İman 1');
});

test('kaynakta ayırıcı yoksa başlık üretmez ve zorunlu metin/kaynak doğrulanır', () => {
  assert.equal(normalizeContentRows([{ tur: 'soz', metin_tr: 'Satır.', kaynak: 'CSV kaynak' }])[0].title, '');
  assert.throws(() => normalizeContentRows([{ tur: 'ayet', metin_tr: '', kaynak: 'Kaynak' }]), /metin\/metin_tr/);
});
