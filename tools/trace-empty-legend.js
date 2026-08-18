const fs = require('fs');
const path = require('path');
const {
  Decoder, DecoderOptions, Mnemonic, OpKind, Register,
} = require('iced-x86');

const ROOT = 'D:/Steam/steamapps/common/PathOfIdle';
const dll = fs.readFileSync(path.join(ROOT, 'GameAssembly.dll'));
const dumpCs = fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/dump.cs'), 'utf8');
const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/script.json'), 'utf8'));
const IMAGE_BASE = 0x180000000n;
const IL2CPP_DELTA = 0x1600;
const INIT_ARRAY = 0x18229d8d0n;
const ARRAY_CREATE = 0x180382cc0n;
const ARRAY2_SET = 0x1800051f0n;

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
    .filter((x) => x.Name && x.Name.startsWith('Field$<PrivateImplementationDetails>'))
    .map((x) => [x.Address, x]),
);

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
function peFileOff(rvaNum) {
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
    if (rvaNum >= va && rvaNum < va + Math.max(vsize, rawSize)) return rawPtr + (rvaNum - va);
  }
  return null;
}

const decoder = new Decoder(64, bytes, DecoderOptions.None);
decoder.ip = IMAGE_BASE + BigInt(rva);
let lastEdx = 0;
let pendingDims = [];
let lastField = null;
let currentId = null;
let mode = null; // after ARRAY_CREATE for legend section
const perEquip = new Map();

function ensure(id) {
  if (!perEquip.has(id)) perEquip.set(id, { id, sets: 0, inits: [], dims: null });
  return perEquip.get(id);
}

while (decoder.canDecode && decoder.ip < IMAGE_BASE + BigInt(rva + size)) {
  const ins = decoder.decode();
  if (ins.mnemonic === Mnemonic.Mov && ins.op0Kind === OpKind.Memory && isImm(ins.op1Kind)) {
    const v = imm32(ins);
    if (v >= 1 && v <= 32) {
      pendingDims.push(v);
      if (pendingDims.length > 8) pendingDims.shift();
    }
  }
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
    const setName = setters.get(t);
    if (setName === 'id') currentId = lastEdx;
    if (setName === 'legendAffixCount' && currentId != null) {
      mode = 'expect_legend_arr';
    }
    if (t === ARRAY_CREATE && mode === 'expect_legend_arr' && currentId != null) {
      ensure(currentId).dims = pendingDims.slice(-2);
    }
    if (t === ARRAY2_SET && mode === 'expect_legend_arr' && currentId != null) {
      ensure(currentId).sets++;
    }
    if (t === INIT_ARRAY && mode === 'expect_legend_arr' && currentId != null && lastField != null) {
      const fo = peFileOff(lastField);
      const tagged = fo != null ? dll.readUInt32LE(fo) >>> 0 : 0;
      ensure(currentId).inits.push({
        field: lastField,
        tagged,
        idx: tagged & 0x1fffffff,
        dims: pendingDims.slice(-2),
        hash: fieldByAddr.get(lastField).Name.split('.').pop(),
      });
    }
    if (setName === 'legendAffixArr') {
      mode = null;
    }
  }
}

const E = JSON.parse(fs.readFileSync(path.join(ROOT, 'AffixDB/extracted/TEquip.json'), 'utf8'));
const empty = E.filter((e) => e.legendAffixCount > 0 && !(e.legendAffixArr || []).some((x) => x));
console.log('empty equips', empty.length);
let initCount = 0;
let setCount = 0;
for (const e of empty) {
  const info = perEquip.get(e.id);
  if (!info) {
    console.log('no trace', e.id, e._name);
    continue;
  }
  if (info.inits.length) initCount++;
  if (info.sets) setCount++;
  if (info.inits.length) {
    console.log(e.id, e._name, 'dims', info.dims, 'init', info.inits[0]);
  } else {
    console.log(e.id, e._name, 'dims', info.dims, 'sets', info.sets, 'NO INIT');
  }
}
console.log({ initCount, setCount });

// unique tagged indices for empty equips
const idxs = new Set();
for (const e of empty) {
  const info = perEquip.get(e.id);
  if (info && info.inits[0]) idxs.add(info.inits[0].idx);
}
console.log('unique metadata idxs', [...idxs].slice(0, 30), 'count', idxs.size);
