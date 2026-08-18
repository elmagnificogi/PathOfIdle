const fs = require('fs');
const path = require('path');

const ROOT = 'D:/Steam/steamapps/common/PathOfIdle';
const meta = fs.readFileSync(path.join(ROOT, 'PathOfIdle_Data/il2cpp_data/Metadata/global-metadata.dat'));
const ver = meta.readUInt32LE(4);
console.log('ver', ver, 'size', meta.length);

// Metadata v29+ header (Il2CppDumper)
// After sanity+version, pairs of (offset, size) — count varies by version
const pairs = [];
for (let i = 0; i < 60; i++) {
  const off = meta.readUInt32LE(8 + i * 8);
  const size = meta.readUInt32LE(8 + i * 8 + 4);
  pairs.push({ i, off, size });
}
// Print pairs that look like tables
for (const p of pairs) {
  if (p.size > 0 && p.off > 0 && p.off + p.size <= meta.length) {
    console.log(p.i, 'off', p.off, 'size', p.size, 'elem~', p.size % 8 === 0 ? p.size / 8 : p.size % 4 === 0 ? p.size / 4 : '?');
  }
}

// fieldDefaultValues often has dataIndex into fieldAndParameterDefaultValueData
// Search for approach: read Il2CppDumper Header for v31
