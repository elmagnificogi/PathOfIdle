const fs = require('fs');
const path = require('path');
const {
  Decoder, DecoderOptions, Mnemonic, OpKind, Register, Formatter, FormatterSyntax,
} = require('iced-x86');

const ROOT = 'D:/Steam/steamapps/common/PathOfIdle';
const dll = fs.readFileSync(path.join(ROOT, 'GameAssembly.dll'));
const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/script.json'), 'utf8'));
const dumpCs = fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/dump.cs'), 'utf8');
const IMAGE_BASE = 0x180000000n;
const IL2CPP_DELTA = 0x1600;
const INIT_ARRAY = 0x18229d8d0n;
const ARRAY_NEW = 0x180382d50n;
const ARRAY_CREATE = 0x180382cc0n;
const STELEM = 0x180003630n;

const TARGET_ID = Number(process.argv[2] || 61402);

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

const stringByRva = new Map(script.ScriptString.map((s) => [s.Address, s.Value]));
const fieldByRva = new Map(
  (script.ScriptMetadata || [])
    .filter((x) => x.Name && x.Name.startsWith('Field$'))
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
const fmt = new Formatter(FormatterSyntax.Intel);

let lastEdx = 0;
let lastR8 = 0;
let capturing = false;
const events = [];
const asm = [];
let dims = [];
let pendingField = null;

while (decoder.canDecode && decoder.ip < IMAGE_BASE + BigInt(rva + size)) {
  const ip = decoder.ip;
  const ins = decoder.decode();
  const text = fmt.format(ins);

  if (ins.mnemonic === Mnemonic.Mov || ins.mnemonic === Mnemonic.Xor) {
    if (ins.op0Kind === OpKind.Register) {
      const dest = ins.op0Register;
      if (dest === Register.EDX || dest === Register.RDX || dest === Register.DX || dest === Register.DL) {
        if (ins.mnemonic === Mnemonic.Xor && ins.op1Kind === OpKind.Register && ins.op1Register === dest) {
          lastEdx = 0;
        } else if (isImm(ins.op1Kind)) {
          lastEdx = imm32(ins);
        }
      }
      if (dest === Register.R8D || dest === Register.R8) {
        if (ins.mnemonic === Mnemonic.Xor && ins.op1Kind === OpKind.Register) lastR8 = 0;
        else if (isImm(ins.op1Kind)) lastR8 = imm32(ins);
        else if (
          ins.op1Kind === OpKind.Register &&
          (ins.op1Register === Register.EDX || ins.op1Register === Register.RDX)
        ) {
          lastR8 = lastEdx;
        }
      }
    }
    // capture dimension stores: mov qword ptr [rsp+..], imm
    if (
      capturing &&
      ins.op0Kind === OpKind.Memory &&
      isImm(ins.op1Kind) &&
      /qword ptr \[rsp\+/.test(text)
    ) {
      const v = imm32(ins);
      if (v >= 1 && v <= 16) dims.push(v);
    }
  }

  let extra = '';
  if (ins.mnemonic === Mnemonic.Mov && ins.op0Kind === OpKind.Register && ins.op1Kind === OpKind.Memory && ins.isIpRelMemoryOperand) {
    const rel = Number(ins.ipRelMemoryAddress - IMAGE_BASE);
    if (fieldByRva.has(rel)) {
      pendingField = fieldByRva.get(rel);
      extra = ' ;FIELD ' + pendingField.Name;
      if (capturing) {
        const fo = peFileOff(rel);
        const tagged = fo != null ? dll.readUInt32LE(fo) : null;
        events.push({
          field: pendingField.Name,
          hash: pendingField.Name.split('.').pop(),
          addr: rel,
          tagged: tagged != null ? '0x' + (tagged >>> 0).toString(16) : null,
        });
      }
    }
  }

  if (ins.mnemonic === Mnemonic.Call && ins.op0Kind === OpKind.NearBranch64) {
    const t = ins.nearBranchTarget;
    if (setters.has(t)) {
      const name = setters.get(t);
      extra = ' ;set_' + name + ' edx=' + lastEdx;
      if (name === 'id' && lastEdx === TARGET_ID) {
        capturing = true;
        dims = [];
      }
      if (capturing) {
        events.push({ set: name, edx: lastEdx, ip: Number(ip - IMAGE_BASE).toString(16), dims: dims.slice() });
        if (name === 'legendAffixArr') {
          events.push({ legendDims: dims.slice(-4), pendingField });
        }
        if (name === 'id' && lastEdx !== TARGET_ID) {
          capturing = false;
          break;
        }
      }
    } else if (t === INIT_ARRAY) {
      extra = ' ;InitializeArray';
      if (capturing) events.push({ initArray: true, field: pendingField && pendingField.Name, dims: dims.slice() });
    } else if (t === ARRAY_NEW) {
      extra = ' ;ARRAY_NEW len=' + lastEdx;
      if (capturing) events.push({ arrayNew: lastEdx });
    } else if (t === ARRAY_CREATE) {
      extra = ' ;ARRAY_CREATE';
      if (capturing) events.push({ arrayCreate: true, dims: dims.slice(-4) });
    } else if (t === STELEM) {
      if (capturing) events.push({ stelem: [lastEdx, lastR8] });
    }
  }

  if (capturing) asm.push(Number(ip - IMAGE_BASE).toString(16) + ' ' + text + extra);
}

fs.writeFileSync(path.join(ROOT, 'AffixDB/raw/equip_' + TARGET_ID + '_events.json'), JSON.stringify(events, null, 2));
fs.writeFileSync(path.join(ROOT, 'AffixDB/raw/equip_' + TARGET_ID + '_block.asm.txt'), asm.join('\n'));
console.log(JSON.stringify(events, null, 2));
