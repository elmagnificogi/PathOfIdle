const fs = require('fs');
const path = require('path');

const ROOT = 'D:/Steam/steamapps/common/PathOfIdle';
const meta = fs.readFileSync(path.join(ROOT, 'PathOfIdle_Data/il2cpp_data/Metadata/global-metadata.dat'));

// Correct string heap from pair 2
const stringOff = 1663144;
const stringSize = 2106276;
function getStr(idx) {
  if (idx < 0 || idx >= stringSize) return '';
  let i = stringOff + idx;
  const out = [];
  while (i < meta.length && meta[i] !== 0) {
    out.push(meta[i]);
    i++;
  }
  return Buffer.from(out).toString('utf8');
}

const fieldsOff = 10925356;
const fieldCount = 791400 / 12;
const typeDefsOff = 12658216;
const typeDefsSize = 1275208;

// Find PrivateImplementationDetails types by scanning all type defs with various sizes
for (const typeSize of [68, 72, 76, 80, 84, 88, 92, 96, 100, 104]) {
  if (typeDefsSize % typeSize !== 0) continue;
  const typeCount = typeDefsSize / typeSize;
  let hits = [];
  for (let i = 0; i < typeCount; i++) {
    const o = typeDefsOff + i * typeSize;
    const name = getStr(meta.readInt32LE(o));
    if (name.includes('PrivateImplementationDetails') || name === '<PrivateImplementationDetails>') {
      hits.push({ i, name, ns: getStr(meta.readInt32LE(o + 4)) });
    }
  }
  if (hits.length) {
    console.log('typeSize', typeSize, 'count', typeCount, 'hits', hits.length, hits.slice(0, 3));
  }
}

// Also search string heap for the exact type name index
const needle = Buffer.from('<PrivateImplementationDetails>\0');
let p = 0;
const nameIdxs = [];
while ((p = meta.indexOf(needle, p)) !== -1) {
  if (p >= stringOff && p < stringOff + stringSize) nameIdxs.push(p - stringOff);
  p += 1;
}
console.log('name string idxs', nameIdxs.slice(0, 5));
