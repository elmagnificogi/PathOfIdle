const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const ROOTS = [
  'D:/Steam/steamapps/common/PathOfIdle/AffixDB/icons/equip',
  'D:/Steam/steamapps/common/PathOfIdle/AffixDB/icons/ability',
];

function flipVert(data, w, h) {
  const out = Buffer.alloc(data.length);
  const stride = w * 4;
  for (let y = 0; y < h; y++) {
    data.copy(out, y * stride, (h - 1 - y) * stride, (h - y) * stride);
  }
  return out;
}

let n = 0;
for (const dir of ROOTS) {
  for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.png'))) {
    const file = path.join(dir, name);
    const png = PNG.sync.read(fs.readFileSync(file));
    png.data = flipVert(png.data, png.width, png.height);
    fs.writeFileSync(file, PNG.sync.write(png));
    n++;
  }
}
console.log('flipped', n);
