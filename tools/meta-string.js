const fs = require('fs');
const path = require('path');

const ROOT = 'D:/Steam/steamapps/common/PathOfIdle';
const IMAGE_BASE = 0x180000000n;
const meta = fs.readFileSync(path.join(ROOT, 'PathOfIdle_Data/il2cpp_data/Metadata/global-metadata.dat'));
const slOff = meta.readInt32LE(8);
const slSize = meta.readInt32LE(12);
const slDataOff = meta.readInt32LE(16);
const slCount = slSize / 8;

function readLiteral(index) {
  if (index < 0 || index >= slCount) return null;
  const rec = slOff + index * 8;
  const length = meta.readUInt32LE(rec);
  const dataIndex = meta.readUInt32LE(rec + 4);
  if (length <= 0 || length > 800) return null;
  return meta.slice(slDataOff + dataIndex, slDataOff + dataIndex + length).toString('utf8');
}

function makeVaOff(dll) {
  const pe = dll.readUInt32LE(0x3C);
  const numSections = dll.readUInt16LE(pe + 6);
  const sizeOpt = dll.readUInt16LE(pe + 20);
  const imageBase = dll.readBigUInt64LE(pe + 24 + 24);
  const sectionStart = pe + 24 + sizeOpt;
  const sections = [];
  for (let i = 0; i < numSections; i++) {
    const o = sectionStart + i * 40;
    sections.push({
      va: dll.readUInt32LE(o + 12),
      vsize: dll.readUInt32LE(o + 8),
      rawSize: dll.readUInt32LE(o + 16),
      rawPtr: dll.readUInt32LE(o + 20),
    });
  }
  return function vaOff(va) {
    const rva = Number(va - imageBase);
    for (const s of sections) {
      if (rva >= s.va && rva < s.va + Math.max(s.vsize, s.rawSize)) {
        return s.rawPtr + (rva - s.va);
      }
    }
    return -1;
  };
}

function makeResolver(dll, script) {
  const vaOff = makeVaOff(dll);
  const stringByRva = new Map((script.ScriptString || []).map((s) => [s.Address, s.Value]));
  function readPtr(va) {
    const off = vaOff(va);
    if (off < 0) return 0n;
    return dll.readBigUInt64LE(off);
  }
  function stringFromTokenSlot(va) {
    const tok = Number(readPtr(va) & 0xffffffffn);
    if (!tok) return null;
    const usage = (tok >>> 29) & 7;
    const idx = (tok & 0x1fffffff) >>> 1;
    if (usage === 5) return readLiteral(idx);
    return readLiteral(tok & 0x1fffffff) || readLiteral(idx);
  }
  return function resolveStr(relRva) {
    if (relRva == null && relRva !== 0) return null;
    const tok = stringFromTokenSlot(IMAGE_BASE + BigInt(relRva));
    if (tok) return tok;
    return stringByRva.get(relRva) || null;
  };
}

module.exports = { IMAGE_BASE, makeResolver, readLiteral };
