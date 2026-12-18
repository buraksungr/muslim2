const fs = require('node:fs');
const path = require('node:path');
const { GlobalFonts } = require('@napi-rs/canvas');
const FONT_DEFINITIONS = [
  { family: 'Nur Cormorant Garamond', file: 'CormorantGaramond-Regular.ttf', label: 'Cormorant Garamond' },
  { family: 'Nur Playfair Display', file: 'PlayfairDisplay-Regular.ttf', label: 'Playfair Display' },
  { family: 'Nur EB Garamond', file: 'EBGaramond-Regular.ttf', label: 'EB Garamond' },
  { family: 'Nur Lora', file: 'Lora-Regular.ttf', label: 'Lora' },
  { family: 'Nur Amiri', file: 'Amiri-Regular.ttf', label: 'Amiri' },
  { family: 'Nur Marcellus', file: 'Marcellus-Regular.ttf', label: 'Marcellus' },
];
function fontDirectory() {
  return path.join(__dirname, '..', 'assets', 'fonts').replace(/\.asar([\\/])/i, '.asar.unpacked$1');
}
function registerStudioFonts() {
  const directory = fontDirectory();
  const results = [];
  for (const font of FONT_DEFINITIONS) {
    const filePath = path.join(directory, font.file);
    if (!fs.existsSync(filePath)) throw new Error(`Paketlenmiş yazı tipi bulunamadı: ${font.label}`);
    if (!GlobalFonts.getFamilies().some(item => item.family === font.family)) GlobalFonts.registerFromPath(filePath, font.family);
    results.push({ family: font.family, label: font.label });
  }
  return results;
}
module.exports = { FONT_DEFINITIONS, fontDirectory, registerStudioFonts };
