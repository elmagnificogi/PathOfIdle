const fs = require('fs');
const path = require('path');

const ROOT = 'D:/Steam/steamapps/common/PathOfIdle';
const dll = fs.readFileSync(path.join(ROOT, 'GameAssembly.dll'));
const meta = fs.readFileSync(path.join(ROOT, 'PathOfIdle_Data/il2cpp_data/Metadata/global-metadata.dat'));

function peFileOff(rva) {
  const pe = dll.readUInt32LE(0x3c);
  const coff = pe + 4;
  const opt = coff + 20;
  const numSec = dll.readUInt16LE(coff + 2);
  const sizeOpt = dll.readUInt16LE(coff + 16);
  const secOff = opt + sizeOpt;
  for (let i = 0; i < numSec; i++) {
    const o = secOff + i * 40;
    const vsize = dll.readUInt32LE(o + 8);
    const va = dll.readUInt32LE(o + 12);
    const rawSize = dll.readUInt32LE(o + 16);
    const rawPtr = dll.readUInt32LE(o + 20);
    if (rva >= va && rva < va + Math.max(vsize, rawSize)) return rawPtr + (rva - va);
  }
  return null;
}

function looksLikeAffixInts(buf) {
  const ints = [];
  for (let i = 0; i + 4 <= buf.length; i += 4) ints.push(buf.readInt32LE(i));
  const ok = ints.filter((v) => (v >= 10000 && v <= 70000) || v === 0 || (v >= 1 && v <= 20));
  return { ints, score: ok.length };
}

// Candidate: fieldDefaultValues data blob at header pair 24
const dataOff = 14819276; // pair 25? recount
// From inspect: 24 off 13972764 size 846512 — likely default value data
const defDataOff = 13972764;
const defDataSize = 846512;

const indices = [0xff, 0x665];
console.log('--- try as offset into default value data ---');
for (const idx of indices) {
  for (const base of [defDataOff, 14819276, 15136492, 0]) {
    const off = base + idx;
    if (off + 16 > meta.length) continue;
    const slice = meta.subarray(off, off + 16);
    console.log('meta', base, '+', idx, looksLikeAffixInts(Buffer.from(slice)));
  }
  // try idx*4, idx*8
  for (const mul of [1, 4, 8, 16]) {
    const off = defDataOff + idx * mul;
    if (off + 16 > meta.length) continue;
    const r = looksLikeAffixInts(Buffer.from(meta.subarray(off, off + 16)));
    if (r.score >= 2) console.log('hit mul', mul, 'idx', idx, r);
  }
}

// Try idx as index into an RVA table in dll .rdata
console.log('--- scan for RVA tables ---');
// Read CodeRegistration-like: search for pointer to known method
// Simpler: for idx 0xFF, look at field refs table size 10965 at pair 26
const fieldRefsOff = 15136492;
const fieldRefsSize = 43860;
console.log('fieldRefs count guess', fieldRefsSize / 4, fieldRefsSize / 8);

function readTable(off, size, stride) {
  const n = Math.floor(size / stride);
  return { n, get: (i) => {
    const o = off + i * stride;
    if (stride === 4) return meta.readInt32LE(o);
    return { a: meta.readInt32LE(o), b: meta.readInt32LE(o + 4) };
  } };
}

for (const stride of [4, 8]) {
  const t = readTable(fieldRefsOff, fieldRefsSize, stride);
  for (const idx of indices) {
    if (idx >= t.n) continue;
    const v = t.get(idx);
    console.log('fieldRefs stride', stride, 'idx', idx, v);
    if (typeof v === 'number' && v > 0) {
      const fo = peFileOff(v);
      if (fo != null) console.log('  dll ints', looksLikeAffixInts(dll.subarray(fo, fo + 16)));
      // also as meta offset
      if (v + 16 < meta.length) console.log('  meta ints', looksLikeAffixInts(Buffer.from(meta.subarray(v, v + 16))));
    }
  }
}

// Pair 13 size 14564 — fieldDefaultValues? 14564/12≈1213.6, /16=910.25
// Pair 14: 62544/12=5212
const fdvCandidates = [
  [11817396, 14564],
  [11831960, 62544],
  [11894504, 18244],
];
for (const [off, size] of fdvCandidates) {
  for (const stride of [12, 16, 8]) {
    const n = Math.floor(size / stride);
    if (0xff >= n) continue;
    const o = off + 0xff * stride;
    const vals = [];
    for (let i = 0; i < stride; i += 4) vals.push(meta.readInt32LE(o + i));
    console.log('fdv', off, 'stride', stride, 'entry255', vals);
    // if last is dataIndex into defData
    const dataIndex = vals[vals.length - 1];
    if (dataIndex >= 0 && dataIndex + 16 < defDataSize) {
      const r = looksLikeAffixInts(Buffer.from(meta.subarray(defDataOff + dataIndex, defDataOff + dataIndex + 16)));
      if (r.score >= 2) console.log('  DATA', r);
    }
  }
}
