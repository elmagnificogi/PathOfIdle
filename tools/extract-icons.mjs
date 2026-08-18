import fs from 'fs';
import path from 'path';
import { PNG } from 'pngjs';
import { load } from 'unityfs-js';

const BUNDLE =
  'D:/Steam/steamapps/common/PathOfIdle/PathOfIdle_Data/StreamingAssets/aa/StandaloneWindows64/sprite_assets_all_ebc9cdc973d415c216be94a60bd07fb5.bundle';
const OUT = 'D:/Steam/steamapps/common/PathOfIdle/AffixDB/icons/equip';

fs.mkdirSync(OUT, { recursive: true });

function flipVert(rgba, w, h) {
  const out = Buffer.alloc(rgba.length);
  const stride = w * 4;
  for (let y = 0; y < h; y++) {
    const src = (h - 1 - y) * stride;
    rgba.copy(out, y * stride, src, src + stride);
  }
  return out;
}

function writePng(name, width, height, rgba, flip = true) {
  const png = new PNG({ width, height });
  const buf = Buffer.from(rgba);
  png.data = flip ? flipVert(buf, width, height) : buf;
  fs.writeFileSync(path.join(OUT, name + '.png'), PNG.sync.write(png));
}

const am = await load(new Uint8Array(fs.readFileSync(BUNDLE)), {
  unityRevision: '2022.3.59f1',
});
console.log('stats', am.getStats());

const equipSprites = am.findObjectInfosByName(/^equip_/);
console.log('equip sprites', equipSprites.length);

let saved = 0;
let failed = 0;
for (const info of equipSprites) {
  try {
    const exported = await am.exportFile(info, { type: 'rgbaArray' });
    const d = exported.data;
    const rgba = d.raw instanceof Uint8Array ? d.raw : d.data;
    if (!rgba || !d.width || !d.height) {
      failed++;
      continue;
    }
    writePng(info.name, d.width, d.height, rgba, false);
    saved++;
  } catch (e) {
    failed++;
    console.log('fail', info.name, e.message);
  }
}

console.log({ saved, failed, files: fs.readdirSync(OUT).filter((f) => f.endsWith('.png')).length });
am.dispose();
