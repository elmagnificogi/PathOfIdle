import fs from 'fs';
import path from 'path';
import { PNG } from 'pngjs';
import { load } from 'unityfs-js';

/**
 * 抽出 equip_* 精灵图。
 * unityfs-js rgbaArray 已经是浏览器正向，不要再垂直翻转（flip-icons 已废弃）。
 */
const BUNDLE =
  'D:/Steam/steamapps/common/PathOfIdle/PathOfIdle_Data/StreamingAssets/aa/StandaloneWindows64/sprite_assets_all_eb3dcb071ba5bfd21dfcb747a0a68538.bundle';
const OUT = 'D:/Steam/steamapps/common/PathOfIdle/AffixDB/icons/equip';

fs.mkdirSync(OUT, { recursive: true });

function writePng(name, width, height, rgba) {
  const png = new PNG({ width, height });
  png.data = Buffer.from(rgba);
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
    writePng(info.name, d.width, d.height, rgba);
    saved++;
  } catch (e) {
    failed++;
    console.log('fail', info.name, e.message);
  }
}

console.log({ saved, failed, files: fs.readdirSync(OUT).filter((f) => f.endsWith('.png')).length });
am.dispose();
