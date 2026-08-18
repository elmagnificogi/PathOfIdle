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
const STELEM = 0x180003630n;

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

const decoder = new Decoder(64, bytes, DecoderOptions.None);
decoder.ip = IMAGE_BASE + BigInt(rva);
const fmt = new Formatter(FormatterSyntax.Intel);

let lastEdx = 0;
let lastR8 = 0;
let capturing = false;
const events = [];
const asm = [];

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
  }

  let extra = '';
  if (ins.op1Kind === OpKind.Memory && ins.isIpRelMemoryOperand) {
    const rel = Number(ins.ipRelMemoryAddress - IMAGE_BASE);
    if (stringByRva.has(rel)) extra = ' ;STR ' + stringByRva.get(rel);
    if (fieldByRva.has(rel)) extra = ' ;FIELD ' + fieldByRva.get(rel).Name;
  }
  if (ins.op0Kind === OpKind.Memory && ins.isIpRelMemoryOperand) {
    const rel = Number(ins.ipRelMemoryAddress - IMAGE_BASE);
    if (fieldByRva.has(rel)) extra = ' ;FIELD ' + fieldByRva.get(rel).Name;
  }

  if (ins.mnemonic === Mnemonic.Call && ins.op0Kind === OpKind.NearBranch64) {
    const t = ins.nearBranchTarget;
    if (setters.has(t)) {
      const name = setters.get(t);
      extra = ' ;set_' + name + ' edx=' + lastEdx;
      if (name === 'id' && lastEdx === 11401) capturing = true;
      if (capturing) {
        events.push({ set: name, edx: lastEdx, ip: Number(ip - IMAGE_BASE).toString(16) });
        if (name === 'id' && lastEdx !== 11401) {
          capturing = false;
          break;
        }
      }
    } else if (t === INIT_ARRAY) {
      extra = ' ;InitializeArray';
      if (capturing) events.push({ initArray: true, ip: Number(ip - IMAGE_BASE).toString(16) });
    } else if (t === ARRAY_NEW) {
      extra = ' ;ARRAY_NEW len=' + lastEdx;
      if (capturing) events.push({ arrayNew: lastEdx, ip: Number(ip - IMAGE_BASE).toString(16) });
    } else if (t === STELEM) {
      extra = ' ;STELEM idx=' + lastEdx + ' val=' + lastR8;
      if (capturing) events.push({ stelem: [lastEdx, lastR8] });
    }
  }

  if (capturing) {
    if (ins.mnemonic === Mnemonic.Lea && ins.op1Kind === OpKind.Memory && ins.isIpRelMemoryOperand) {
      const rel = Number(ins.ipRelMemoryAddress - IMAGE_BASE);
      if (fieldByRva.has(rel)) {
        events.push({ field: fieldByRva.get(rel).Name, addr: rel, abs: Number(ins.ipRelMemoryAddress) });
      }
      if (stringByRva.has(rel)) events.push({ str: stringByRva.get(rel) });
    }
    asm.push(Number(ip - IMAGE_BASE).toString(16) + ' ' + text + extra);
  }
}

fs.writeFileSync(path.join(ROOT, 'AffixDB/raw/equip_11401_events.json'), JSON.stringify(events, null, 2));
fs.writeFileSync(path.join(ROOT, 'AffixDB/raw/equip_11401_block.asm.txt'), asm.join('\n'));
console.log('events', events.length, 'asm', asm.length);
console.log(JSON.stringify(events, null, 2).slice(0, 4000));
