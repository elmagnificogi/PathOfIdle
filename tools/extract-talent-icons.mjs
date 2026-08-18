import fs from 'fs';
import path from 'path';
import { PNG } from 'pngjs';
import { load } from 'unityfs-js';

const BUNDLE =
  'D:/Steam/steamapps/common/PathOfIdle/PathOfIdle_Data/StreamingAssets/aa/StandaloneWindows64/sprite_assets_all_eb3dcb071ba5bfd21dfcb747a0a68538.bundle';
const OUT = 'D:/Steam/steamapps/common/PathOfIdle/AffixDB/icons/talent';

fs.mkdirSync(OUT, { recursive: true });

function writePng(name, width, height, rgba) {
  const png = new PNG({ width, height });
  png.data = Buffer.from(rgba);
  fs.writeFileSync(path.join(OUT, name + '.png'), PNG.sync.write(png));
}

const am = await load(new Uint8Array(fs.readFileSync(BUNDLE)), {
  unityRevision: '2022.3.59f1',
});
const all = am.findObjectInfosByName(/./);
const names = [...new Set(all.map((x) => x.name))].sort();
const talentish = names.filter((n) => /talent|mastery|专精|icon_/i.test(n));
console.log('total named', names.length);
console.log('talentish', talentish.length, talentish.slice(0, 40));
const prefixes = {};
for (const n of names) {
  const p = n.split('_')[0];
  prefixes[p] = (prefixes[p] || 0) + 1;
}
console.log('prefixes', Object.entries(prefixes).sort((a, b) => b[1] - a[1]).slice(0, 30));

const sprites = am.findObjectInfosByName(/^talent_/);
console.log('talent sprites', sprites.length);
let saved = 0;
for (const info of sprites) {
  try {
    const exported = await am.exportFile(info, { type: 'rgbaArray' });
    const d = exported.data;
    const rgba = d.raw instanceof Uint8Array ? d.raw : d.data;
    if (!rgba || !d.width) continue;
    writePng(info.name, d.width, d.height, rgba);
    saved++;
  } catch (e) {
    console.log('fail', info.name, e.message);
  }
}
console.log({ saved, files: fs.readdirSync(OUT).length });
am.dispose();
