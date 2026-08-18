const fs = require('fs');
const dll = fs.readFileSync('D:/Steam/steamapps/common/PathOfIdle/GameAssembly.dll');

function u16(off) { return dll.readUInt16LE(off); }
function u32(off) { return dll.readUInt32LE(off); }
function u64(off) { return dll.readBigUInt64LE(off); }

const pe = u32(0x3C);
const magic = u16(pe + 24); // 0x20b PE32+
const numSections = u16(pe + 6);
const sizeOpt = u16(pe + 20);
const sectionStart = pe + 24 + sizeOpt;
const imageBase = u64(pe + 24 + 24);
console.log('PE', pe.toString(16), 'magic', magic.toString(16), 'sections', numSections, 'imageBase', '0x' + imageBase.toString(16));

const sections = [];
for (let i = 0; i < numSections; i++) {
  const o = sectionStart + i * 40;
  const name = dll.slice(o, o + 8).toString('ascii').replace(/\0/g, '');
  const vsize = u32(o + 8);
  const va = u32(o + 12);
  const rawSize = u32(o + 16);
  const rawPtr = u32(o + 20);
  sections.push({ name, vsize, va, rawSize, rawPtr });
  console.log(name, 'VA', va.toString(16), 'vsize', vsize.toString(16), 'raw', rawPtr.toString(16), 'rawSize', rawSize.toString(16));
}

function vaToOff(va) {
  const rva = Number(va - imageBase);
  for (const s of sections) {
    if (rva >= s.va && rva < s.va + Math.max(s.vsize, s.rawSize)) {
      return s.rawPtr + (rva - s.va);
    }
  }
  return -1;
}

function readIl2CppString(va) {
  const off = vaToOff(va);
  if (off < 0) return null;
  const length = dll.readInt32LE(off + 0x10);
  if (length < 0 || length > 10000) return { off, length, err: true };
  const chars = [];
  for (let i = 0; i < length; i++) {
    chars.push(dll.readUInt16LE(off + 0x14 + i * 2));
  }
  return { off, length, str: Buffer.from(Uint16Array.from(chars).buffer).toString('utf16le') };
}

const samples = [0x183D56560n, 0x183DA2678n, 0x183D8BD80n, 0x183D32218n];
for (const va of samples) {
  console.log('0x' + va.toString(16), readIl2CppString(va));
}

fs.writeFileSync('D:/Steam/steamapps/common/PathOfIdle/AffixDB/tools/pe-map.json', JSON.stringify({ imageBase: '0x' + imageBase.toString(16), sections }, null, 2));
