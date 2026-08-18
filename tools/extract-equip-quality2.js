const fs = require('fs');
const path = require('path');
const {
  Decoder, DecoderOptions, Mnemonic, OpKind, Register, Formatter, FormatterSyntax,
} = require('iced-x86');

const ROOT = 'D:/Steam/steamapps/common/PathOfIdle';
const dll = fs.readFileSync(path.join(ROOT, 'GameAssembly.dll'));
const dumpCs = fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/dump.cs'), 'utf8');
const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/script.json'), 'utf8'));
const IMAGE_BASE = 0x180000000n;
const IL2CPP_DELTA = 0x1600;
const CTOR = 0x1803facd0n;

const stringByRva = new Map(script.ScriptString.map((s) => [s.Address, s.Value]));
const methods = script.ScriptMethod;
const addrs = methods.map((m) => m.Address).sort((a, b) => a - b);
const m = methods.find((x) => x.Name === 'TEquipQuality$$create');
const rva = m.Address;
const size = addrs[addrs.indexOf(rva) + 1] - rva;
const bytes = Uint8Array.from(dll.slice(rva - IL2CPP_DELTA, rva - IL2CPP_DELTA + size));

// parse setters
const body = dumpCs.match(/public class TEquipQuality \/\/([\s\S]*?)\n\/\/ Namespace:/)[1];
const setters = new Map();
const setRe = /\/\/ RVA: (0x[0-9A-Fa-f]+)[^\n]*\n\s*public void set_([^(]+)\(/g;
let sm;
while ((sm = setRe.exec(body))) {
  setters.set(IMAGE_BASE + BigInt(parseInt(sm[1], 16)), sm[2]);
}

const decoder = new Decoder(64, bytes, DecoderOptions.None);
decoder.ip = IMAGE_BASE + BigInt(rva);

// Track: address -> string when we see lea reg, [rip+str] OR when static string slot is written
// Il2cpp pattern: lea rcx, [str]; call il2cpp_string_new / or ldstr into static
// Then later: mov rdx, [staticSlot] where staticSlot was initialized with that string

// Simpler: build map of absolute VA of string literal data to value already have via script.json Address=RVA
// When we see: mov rdx, [rip+disp] and the RIP-rel target's *content* is a pointer... hard.

// Even simpler approach: collect all lea rcx,[str] in order for each row, and also track setter calls with
// the most recent string loaded into rdx via mov rdx, [addr] where we previously saw lea rcx,[str] targeting same? 

// Best pragmatic approach for this small table:
// Walk instructions; maintain lastStringByReg for RCX/RDX when lea/mov loads a known string RVA.
// For mov rdx, [imm] where imm is an absolute address in .data that holds a string pointer initialized
// earlier in the same function via lea + store — track stores.

const memString = new Map(); // absolute VA -> string value when we store a string pointer there
let lastStr = null;
let lastEdx = 0;
let current = null;
const rows = [];

function resolveStringFromMemOperand(instr, opIndex) {
  // iced: check opKind
  const kind = opIndex === 0 ? instr.op0Kind : instr.op1Kind;
  if (kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
    const rel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
    if (stringByRva.has(rel)) return stringByRva.get(rel);
    // maybe it's a slot we filled
    const abs = instr.ipRelMemoryAddress;
    if (memString.has(abs)) return memString.get(abs);
  }
  return null;
}

while (decoder.canDecode && decoder.ip < IMAGE_BASE + BigInt(rva + size)) {
  const instr = decoder.decode();
  if (instr.isInvalid) continue;
  const mnem = instr.mnemonic;

  if (mnem === Mnemonic.Lea && instr.op0Kind === OpKind.Register && instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
    const rel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
    if (stringByRva.has(rel)) {
      lastStr = stringByRva.get(rel);
      // also if this lea is loading string and next stores to static, we don't know yet
    }
  }

  // mov [rip+slot], rax/rcx  after string create — common for caching interned strings
  if (mnem === Mnemonic.Mov && instr.op0Kind === OpKind.Memory && instr.isIpRelMemoryOperand && lastStr) {
    memString.set(instr.ipRelMemoryAddress, lastStr);
  }

  if ((mnem === Mnemonic.Mov || mnem === Mnemonic.Xor) && instr.op0Kind === OpKind.Register) {
    const dest = instr.op0Register;
    if (dest === Register.EDX || dest === Register.RDX) {
      if (mnem === Mnemonic.Xor && instr.op1Kind === OpKind.Register) {
        lastEdx = 0;
      } else if (instr.op1Kind >= OpKind.Immediate8 && instr.op1Kind <= OpKind.Immediate32to64) {
        lastEdx = instr.op1Kind === OpKind.Immediate8 || instr.op1Kind === OpKind.Immediate8to32 || instr.op1Kind === OpKind.Immediate8to64
          ? instr.immediate8
          : (instr.immediate32 | 0);
        lastStr = null;
      } else if (instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
        const s = resolveStringFromMemOperand(instr, 1);
        if (s != null) lastStr = s;
      }
    }
  }

  if (mnem === Mnemonic.Call && instr.op0Kind === OpKind.NearBranch64) {
    const t = instr.nearBranchTarget;
    if (t === CTOR) {
      if (current && Object.keys(current).length) rows.push(current);
      current = {};
    } else if (setters.has(t)) {
      if (!current) current = {};
      const name = setters.get(t);
      // string setters use rdx
      if (['id', 'fineAffixCount', 'rareAffixCount', 'corruptPriceRate', 'trashWeight', 'codexOrder', 'awarValue'].includes(name)) {
        current[name] = lastEdx | 0;
      } else if (['markTip', 'isCodex', 'codexOpen', 'isStore'].includes(name)) {
        current[name] = !!lastEdx;
      } else {
        // string-ish
        current[name] = lastStr;
      }
    }
  }
}
if (current && Object.keys(current).length) rows.push(current);

// Print summary
for (const r of rows) {
  console.log(JSON.stringify({
    id: r.id,
    _name: r._name,
    equipNameColor: r.equipNameColor,
    equipRectColor: r.equipRectColor,
    equipBackColor: r.equipBackColor,
    tipImg: r.tipImg,
    equipTitle: r.equipTitle,
  }));
}
console.log('count', rows.length);
fs.writeFileSync(path.join(ROOT, 'AffixDB/extracted/TEquipQuality.json'), JSON.stringify(rows, null, 2));
