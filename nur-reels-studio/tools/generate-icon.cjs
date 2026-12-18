const fs = require('node:fs');
const path = require('node:path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');

const root = path.resolve(__dirname, '..');
const svgPath = path.join(root, 'assets', 'nur-reels-icon.svg');
const outputDir = path.join(root, 'build');
const svg = fs.readFileSync(svgPath);
const sizes = [16, 24, 32, 48, 64, 128, 256];

async function main() {
  fs.mkdirSync(outputDir, { recursive: true });
  const image = await loadImage(svg);
  const pngs = new Map();
  for (const size of sizes) {
    const canvas = createCanvas(size, size);
    canvas.getContext('2d').drawImage(image, 0, 0, size, size);
    pngs.set(size, canvas.toBuffer('image/png'));
    if ([16, 32, 256].includes(size)) fs.writeFileSync(path.join(outputDir, `icon-${size}.png`), pngs.get(size));
  }
  fs.writeFileSync(path.join(root, 'assets', 'app-icon.png'), pngs.get(256));

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
  const directory = Buffer.alloc(16 * sizes.length);
  let offset = 6 + directory.length;
  sizes.forEach((size, index) => {
    const entry = index * 16;
    directory.writeUInt8(size === 256 ? 0 : size, entry);
    directory.writeUInt8(size === 256 ? 0 : size, entry + 1);
    directory.writeUInt8(0, entry + 2);
    directory.writeUInt8(0, entry + 3);
    directory.writeUInt16LE(1, entry + 4);
    directory.writeUInt16LE(32, entry + 6);
    directory.writeUInt32LE(pngs.get(size).length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += pngs.get(size).length;
  });
  fs.writeFileSync(path.join(outputDir, 'icon.ico'), Buffer.concat([header, directory, ...sizes.map(size => pngs.get(size))]));
  console.log(`Generated multi-resolution ICO (${sizes.join(', ')} px) and PNG previews.`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
