function normalizeContentRows(rows) {
  return rows.map((row, i) => {
    const values = Object.fromEntries(Object.entries(row).map(([key, value]) => [String(key).trim().toLocaleLowerCase('tr-TR'), value]));
    const field = (...names) => {
      for (const name of names) {
        const value = values[name.toLocaleLowerCase('tr-TR')];
        if (value !== null && value !== undefined && String(value).trim() !== '') return String(value);
      }
      return '';
    };
    const tur = field('tur').trim().toLocaleLowerCase('tr-TR');
    const metin = field('metin_tr', 'metin', 'text');
    const kaynak = field('kaynak', 'source');
    if (!['ayet', 'hadis', 'soz', 'söz'].includes(tur)) throw new Error(`${i + 2}. satırdaki tur alanı ayet, hadis veya soz olmalı.`);
    if (!metin.trim() || !kaynak.trim()) throw new Error(`${i + 2}. satırda metin/metin_tr ve kaynak boş olamaz.`);
    const baslik = field('baslik', 'başlık', 'title').trim();
    const derivedTitle = /[，,]/.test(kaynak) ? String(kaynak).split(/[，,]/, 1)[0].trim() : '';
    return {
      tur: tur === 'söz' ? 'soz' : tur, metin_tr: metin, kaynak,
      title: baslik || derivedTitle,
      subtitle: field('alt_baslik', 'alt başlık', 'subtitle') || kaynak,
      wallpaper: field('wallpaper'), muzik: field('muzik'), id: i,
    };
  });
}
module.exports = { normalizeContentRows };
