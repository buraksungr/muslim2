const fs = require('node:fs');
const path = require('node:path');
const { inspectMediaFile } = require('./media-formats.cjs');

async function scanMediaFolder(folder, kind) {
  if (!['image', 'audio'].includes(kind)) throw new Error('Medya türü desteklenmiyor.');
  if (!folder || !fs.existsSync(folder)) return { folder: folder || '', kind, files: [], rejected: [], acceptedCount: 0, rejectedCount: 0, error: 'Klasör bulunamadı.' };
  let entries;
  try { entries = fs.readdirSync(folder, { withFileTypes: true }).filter(entry => entry.isFile()); }
  catch (error) { return { folder, kind, files: [], rejected: [], acceptedCount: 0, rejectedCount: 0, error: `Klasör okunamadı: ${error.message}` }; }
  entries.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const inspected = entries.map(entry => inspectMediaFile(path.join(folder, entry.name), kind));
  const files = inspected.filter(item => item.supported);
  const rejected = inspected.filter(item => !item.supported);
  if (kind === 'audio') {
    const { probeDuration } = require('./media.cjs');
    await Promise.all(files.map(async item => {
      try { item.duration = await probeDuration(item.path); }
      catch (error) { item.duration = null; item.durationError = `Süre okunamadı: ${error.message}`; }
    }));
  }
  return { folder, kind, files, rejected, acceptedCount: files.length, rejectedCount: rejected.length, error: '' };
}
function resolveMediaPath(name, folder) {
  if (!name) return '';
  const value = String(name).trim();
  if (path.isAbsolute(value) || /^[a-zA-Z]:[\\/]/.test(value) || value.startsWith('\\\\')) return value;
  return folder ? path.resolve(folder, value) : path.resolve(value);
}

module.exports = { scanMediaFolder, resolveMediaPath };
