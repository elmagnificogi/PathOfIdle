const fs = require('fs');
const path = require('path');
const {
  Decoder, DecoderOptions, Mnemonic, OpKind, Register,
} = require('iced-x86');

const ROOT = 'D:/Steam/steamapps/common/PathOfIdle';
const dll = fs.readFileSync(path.join(ROOT, 'GameAssembly.dll'));
const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/script.json'), 'utf8'));
const dumpCs = fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/dump.cs'), 'utf8');
const IMAGE_BASE = 0x180000000n;
const IL2CPP_DELTA = 0x1600;
const INIT_ARRAY = 0x18229d8d0n;

const methods = script.ScriptMethod;
const addrs = methods.map((m) => m.Address).sort((a, b) => a - b);
const m = methods.find((x) => x.Name === 'TEquip' + '$$create');
const rva = m.Address;
const size = addrs[addrs.indexOf(rva) + 1] - rva;
const bytes = Uint8Array.from(dll.slice(rva - IL2CPP_DELTA, rva - IL2CPP_DELTA + size));

const body = dumpCs.match(/public class TEquip \/\/([\s\S]*?)\n\/\/ Namespace:/)[1];
const setters = new Map();
const setRe = /\/\/ RVA: (0x[0-9A-Fa-f]+)[^\n]*\n\s*public void set_([^(]+)\(/g;
let sm;
while ((sm = setRe.exec(body))) {
  setters.set(IMAGE_BASE + BigInt(parseInt(sm[1], 16)), sm[2]);
}
const fieldByAddr = new Map(
  (script.ScriptMetadata || [])
    .filter((x) => x.Name && x.Name.startsWith('Field$'))
    .map((x) => [x.Address, x]),
);

function peFileOff(rvaNum) {
  const pe = dll.readUInt32LE(0x3c);
  const coff = pe + 4;
  const opt = coff + 20;
  const numSec = dll.readUInt16LE(coff + 2);
  const sizeOpt = dll.readUInt16LE(coff + 16);
  const secOff = opt + sizeOpt;
  for (let i = 0; i < numSec; i++) {
    const o = secOff + i * 40;
    const va = dll.readUInt32LE(o + 12);
    const vs = dll.readUInt32LE(o + 8);
    const rs = dll.readUInt32LE(o + 16);
    const rp = dll.readUInt32LE(o + 20);
    if (rvaNum >= va && rvaNum < va + Math.max(vs, rs)) return rp + (rvaNum - va);
  }
  return null;
}
function isImm(kind) {
  return kind >= OpKind.Immediate8 && kind <= OpKind.Immediate32to64;
}
function imm32(instr) {
  if (
    instr.op1Kind === OpKind.Immediate8 ||
    instr.op1Kind === OpKind.Immediate8to32 ||
    instr.op1Kind === OpKind.Immediate8to64
  ) {
    return instr.immediate8;
  }
  return instr.immediate32 | 0;
}
function decode(t) {
  return { usage: (t & 0xe0000000) >>> 29, idx: (t & 0x1ffffffe) >>> 1 };
}

const decoder = new Decoder(64, bytes, DecoderOptions.None);
decoder.ip = IMAGE_BASE + BigInt(rva);
let lastEdx = 0;
let lastField = null;
let expect = false;
let cur = null;
const idxs = [];

while (decoder.canDecode && decoder.ip < IMAGE_BASE + BigInt(rva + size)) {
  const ins = decoder.decode();
  if (
    (ins.mnemonic === Mnemonic.Mov || ins.mnemonic === Mnemonic.Xor) &&
    ins.op0Kind === OpKind.Register &&
    (ins.op0Register === Register.EDX || ins.op0Register === Register.RDX)
  ) {
    if (ins.mnemonic === Mnemonic.Xor && ins.op1Kind === OpKind.Register) lastEdx = 0;
    else if (isImm(ins.op1Kind)) lastEdx = imm32(ins);
  }
  if (
    ins.mnemonic === Mnemonic.Mov &&
    ins.op0Kind === OpKind.Register &&
    ins.op1Kind === OpKind.Memory &&
    ins.isIpRelMemoryOperand
  ) {
    const rel = Number(ins.ipRelMemoryAddress - IMAGE_BASE);
    if (fieldByAddr.has(rel)) lastField = rel;
  }
  if (ins.mnemonic === Mnemonic.Call && ins.op0Kind === OpKind.NearBranch64) {
    const t = ins.nearBranchTarget;
    const sn = setters.get(t);
    if (sn === 'id') cur = lastEdx;
    if (sn === 'legendAffixCount') expect = true;
    if (t === INIT_ARRAY && expect && lastField != null) {
      const fo = peFileOff(lastField);
      const tagged = dll.readUInt32LE(fo) >>> 0;
      idxs.push({ id: cur, ...decode(tagged), tagged });
    }
    if (sn === 'legendAffixArr') expect = false;
  }
}

const E = JSON.parse(fs.readFileSync(path.join(ROOT, 'AffixDB/extracted/TEquip.json'), 'utf8'));
const empty = new Set(
  E.filter((e) => e.legendAffixCount > 0 && !(e.legendAffixArr || []).some((x) => x)).map((e) => e.id),
);
const emptyIdxs = idxs.filter((x) => empty.has(x.id));
console.log('empty init count', emptyIdxs.length);
console.log('max idx', Math.max(...emptyIdxs.map((x) => x.idx)));
console.log('min idx', Math.min(...emptyIdxs.map((x) => x.idx)));
console.log(emptyIdxs.slice(0, 15));
fs.writeFileSync(path.join(ROOT, 'AffixDB/raw/empty-legend-idxs.json'), JSON.stringify(emptyIdxs, null, 2));
