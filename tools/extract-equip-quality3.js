const fs = require('fs');
const path = require('path');
const {
  Decoder, DecoderOptions, Mnemonic, OpKind, Register, Formatter, FormatterSyntax,
} = require('iced-x86');

const ROOT = 'D:/Steam/steamapps/common/PathOfIdle';
const dll = fs.readFileSync(path.join(ROOT, 'GameAssembly.dll'));
const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/script.json'), 'utf8'));
const IMAGE_BASE = 0x180000000n;
const IL2CPP_DELTA = 0x1600;
const OBJECT_NEW = 0x1802efc90n;
const CTOR = 0x1803facd0n;

const stringByRva = new Map(script.ScriptString.map((s) => [s.Address, s.Value]));
const methods = script.ScriptMethod;
const addrs = methods.map((m) => m.Address).sort((a, b) => a - b);
const m = methods.find((x) => x.Name === 'TEquipQuality' + '$$create');
const rva = m.Address;
const size = addrs[addrs.indexOf(rva) + 1] - rva;
const bytes = Uint8Array.from(dll.slice(rva - IL2CPP_DELTA, rva - IL2CPP_DELTA + size));
const decoder = new Decoder(64, bytes, DecoderOptions.None);
decoder.ip = IMAGE_BASE + BigInt(rva);
const formatter = new Formatter(FormatterSyntax.Intel);

// Field offsets from dump:
// id 0x10, _name 0x18, tipImg 0x20, infoRect 0x28, storeQualityImg 0x30,
// equipTitle 0x38, equipRectColor 0x40, equipBackColor 0x48, equipNameColor 0x50
const FIELD = {
  0x10: 'id',
  0x18: '_name',
  0x20: 'tipImg',
  0x28: 'infoRect',
  0x30: 'storeQualityImg',
  0x38: 'equipTitle',
  0x40: 'equipRectColor',
  0x48: 'equipBackColor',
  0x50: 'equipNameColor',
  0x58: 'markTip',
  0x5c: 'fineAffixCount',
  0x60: 'rareAffixCount',
};

let lastStr = null;
let lastImm = 0;
let lastRegStr = { rax: null, rcx: null, rdx: null, r8: null };
let objReg = null; // which register holds current object
let current = null;
const rows = [];
const DICT_SET = 0x181a5a8b0n;

function regName(r) {
  if (r === Register.RAX || r === Register.EAX) return 'rax';
  if (r === Register.RCX || r === Register.ECX) return 'rcx';
  if (r === Register.RDX || r === Register.EDX) return 'rdx';
  if (r === Register.R8 || r === Register.R8D) return 'r8';
  if (r === Register.RBX || r === Register.EBX) return 'rbx';
  if (r === Register.RSI || r === Register.ESI) return 'rsi';
  if (r === Register.RDI || r === Register.EDI) return 'rdi';
  return null;
}

while (decoder.canDecode && decoder.ip < IMAGE_BASE + BigInt(rva + size)) {
  const instr = decoder.decode();
  if (instr.isInvalid) continue;
  const mnem = instr.mnemonic;
  const text = formatter.format(instr);

  if (mnem === Mnemonic.Lea && instr.op0Kind === OpKind.Register && instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
    const rel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
    if (stringByRva.has(rel)) {
      lastStr = stringByRva.get(rel);
      const rn = regName(instr.op0Register);
      if (rn) lastRegStr[rn] = lastStr;
    }
  }

  if (mnem === Mnemonic.Mov) {
    // mov rdx, [rip+str]
    if (instr.op0Kind === OpKind.Register && instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
      const rel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
      const rn = regName(instr.op0Register);
      if (stringByRva.has(rel)) {
        lastStr = stringByRva.get(rel);
        if (rn) lastRegStr[rn] = lastStr;
      }
    }
    // mov edx, imm
    if (instr.op0Kind === OpKind.Register && (instr.op0Register === Register.EDX || instr.op0Register === Register.RDX)) {
      if (instr.op1Kind >= OpKind.Immediate8 && instr.op1Kind <= OpKind.Immediate32to64) {
        lastImm = (instr.op1Kind === OpKind.Immediate8 || instr.op1Kind === OpKind.Immediate8to32 || instr.op1Kind === OpKind.Immediate8to64)
          ? instr.immediate8
          : (instr.immediate32 | 0);
      }
    }
    // mov [reg+disp], reg/imm  — field store
    if (instr.op0Kind === OpKind.Memory && instr.memoryBase !== Register.None) {
      const disp = instr.memoryDisplacement;
      const field = FIELD[disp];
      if (field && current) {
        // value from op1
        if (instr.op1Kind === OpKind.Register) {
          const src = regName(instr.op1Register);
          if (['id', 'fineAffixCount', 'rareAffixCount'].includes(field)) {
            current[field] = lastImm;
          } else if (src && lastRegStr[src] != null) {
            current[field] = lastRegStr[src];
          } else if (lastStr != null && !['id', 'fineAffixCount', 'rareAffixCount', 'markTip'].includes(field)) {
            current[field] = lastStr;
          }
        } else if (instr.op1Kind >= OpKind.Immediate8 && instr.op1Kind <= OpKind.Immediate32to64) {
          const v = (instr.op1Kind === OpKind.Immediate8 || instr.op1Kind === OpKind.Immediate8to32)
            ? instr.immediate8
            : (instr.immediate32 | 0);
          current[field] = v;
        }
      }
    }
  }

  if (mnem === Mnemonic.Call && instr.op0Kind === OpKind.NearBranch64) {
    const t = instr.nearBranchTarget;
    if (t === OBJECT_NEW || t === CTOR) {
      // new row starting
    }
    if (t === CTOR) {
      current = {};
    }
    if (t === DICT_SET) {
      if (current) {
        if (current.id == null) current.id = lastImm;
        rows.push(current);
      }
      current = null;
    }
  }
}

console.log(JSON.stringify(rows, null, 2));
fs.writeFileSync(path.join(ROOT, 'AffixDB/extracted/TEquipQuality.json'), JSON.stringify(rows, null, 2));
