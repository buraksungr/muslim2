const fs = require('node:fs');
const path = require('node:path');

const FORMAT_DEFINITIONS = {
  jpeg: { kind: 'image', label: 'JPEG', extensions: ['.jpg', '.jpeg', '.jfif'] },
  png: { kind: 'image', label: 'PNG', extensions: ['.png'] },
  webp: { kind: 'image', label: 'WebP', extensions: ['.webp'] },
  avif: { kind: 'image', label: 'AVIF', extensions: ['.avif'] },
  mp3: { kind: 'audio', label: 'MP3', extensions: ['.mp3'] },
  m4a: { kind: 'audio', label: 'M4A/AAC', extensions: ['.m4a'] },
  wav: { kind: 'audio', label: 'WAV', extensions: ['.wav'] },
  ogg: { kind: 'audio', label: 'OGG', extensions: ['.ogg', '.opus'] },
  flac: { kind: 'audio', label: 'FLAC', extensions: ['.flac'] },
};

function readHeader(filePath, maxBytes = 64) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(maxBytes);
    const bytesRead = fs.readSync(fd, header, 0, maxBytes, 0);
    return header.subarray(0, bytesRead);
  } finally { fs.closeSync(fd); }
}
function hasPrefix(buffer, signature) { return buffer.length >= signature.length && buffer.subarray(0, signature.length).equals(signature); }
function isIsoBmff(buffer) { return buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp'; }
function brandsIn(buffer) {
  if (!isIsoBmff(buffer)) return [];
  const brands = [];
  brands.push(buffer.toString('ascii', 8, 12));
  for (let at = 16; at + 4 <= buffer.length; at += 4) brands.push(buffer.toString('ascii', at, at + 4));
  return brands;
}
function detectMediaFormat(buffer) {
  if (!buffer?.length) return null;
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
  if (hasPrefix(buffer, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (isIsoBmff(buffer)) {
    const brands = brandsIn(buffer);
    if (brands.some(brand => ['avif', 'avis'].includes(brand))) return 'avif';
    if (brands.some(brand => ['M4A ', 'M4B ', 'M4P ', 'F4A ', 'F4B '].includes(brand))) return 'm4a';
  }
  if (hasPrefix(buffer, Buffer.from('fLaC', 'ascii'))) return 'flac';
  if (hasPrefix(buffer, Buffer.from('OggS', 'ascii'))) return 'ogg';
  if (hasPrefix(buffer, Buffer.from('ID3', 'ascii'))) return 'mp3';
  if (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) return 'mp3';
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WAVE') return 'wav';
  return null;
}
function inspectMediaFile(filePath, expectedKind) {
  const name = path.basename(filePath);
  const extension = path.extname(name).toLowerCase();
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return { path: filePath, name, supported: false, reason: 'Klasör girdisi medya dosyası değil.' };
    const format = detectMediaFormat(readHeader(filePath));
    if (!format) {
      const supported = expectedKind === 'image' ? 'JPEG, PNG, WebP veya AVIF' : 'MP3, M4A, WAV, OGG veya FLAC';
      const extensionHint = extension ? ` Uzantı ${extension}; desteklenen ${supported} içerik imzası bulunamadı.` : ` Desteklenen ${supported} içerik imzası bulunamadı.`;
      return { path: filePath, name, extension, supported: false, reason: `Dosya içeriği tanınmadı.${extensionHint}` };
    }
    const definition = FORMAT_DEFINITIONS[format];
    if (definition.kind !== expectedKind) {
      return { path: filePath, name, extension, supported: false, format, reason: `İçerik ${definition.label} biçiminde; bu klasörde ${expectedKind === 'image' ? 'görsel' : 'müzik'} dosyası bekleniyor.` };
    }
    const extensionMismatch = !definition.extensions.includes(extension);
    return {
      path: filePath, name, extension, format, formatLabel: definition.label, kind: definition.kind,
      supported: true, extensionMismatch,
      note: extensionMismatch ? `Uzantı ${extension || '(yok)'} içerikle eşleşmiyor; ${definition.label} içerik imzasıyla tanındı.` : '',
    };
  } catch (error) {
    return { path: filePath, name, extension, supported: false, reason: `Dosya okunamadı: ${error.message}` };
  }
}

module.exports = { FORMAT_DEFINITIONS, readHeader, detectMediaFormat, inspectMediaFile };
