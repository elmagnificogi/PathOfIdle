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
const INIT_ARRAY = 0x18229d8d0n;
const ARRAY_NEW = 0x180382d50n;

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
const fieldByRva = new Map(script.ScriptMetadata.filter((x) => x.Name && x.Name.startsWith('Field$')).map((x) => [x.Address, x]));

const decoder = new Decoder(64, bytes, DecoderOptions.None);
decoder.ip = IMAGE_BASE + BigInt(rva);
const fmt = new Formatter(FormatterSyntax.Intel);

// Find first set__name with 巨骷髅 then dump until next set_id
let capturing = false;
let lines = [];
let lastImm = 0;
while (decoder.canDecode && decoder.ip < IMAGE_BASE + BigInt(rva + size) && lines.length < 120) {
  const ip = decoder.ip;
  const ins = decoder.decode();
  const text = fmt.format(ins);
  let extra = '';
  if (ins.op1Kind === OpKind.Memory && ins.isIpRelMemoryOperand) {
    const rel = Number(ins.ipRelMemoryAddress - IMAGE_BASE);
    if (stringByRva.has(rel)) extra = ' ;STR ' + stringByRva.get(rel);
    if (fieldByRva.has(rel)) extra = ' ;FIELD ' + fieldByRva.get(rel).Name.slice(0, 60);
  }
  if (ins.op0Kind === OpKind.Memory && ins.isIpRelMemoryOperand) {
    const rel = Number(ins.ipRelMemoryAddress - IMAGE_BASE);
    if (fieldByRva.has(rel)) extra = ' ;FIELD ' + fieldByRva.get(rel).Name.slice(0, 60);
  }
  if (ins.mnemonic === Mnemonic.Call && ins.op0Kind === OpKind.NearBranch64) {
    const t = ins.nearBranchTarget;
    if (setters.has(t)) extra = ' ;set_' + setters.get(t);
    if (t === INIT_ARRAY) extra = ' ;InitializeArray';
    if (t === ARRAY_NEW) extra = ' ;ARRAY_NEW';
  }
  if (ins.mnemonic === Mnemonic.Mov && ins.op0Kind === OpKind.Register && (ins.op0Register === Register.EDX || ins.op0Register === Register.RDX) && ins.op1Kind >= OpKind.Immediate8 && ins.op1Kind <= OpKind.Immediate32to64) {
    lastImm = ins.immediate32 | 0;
  }

  if (!capturing && extra.includes('STR 巨骷髅')) capturing = true;
  if (capturing) {
    lines.push(Number(ip - IMAGE_BASE).toString(16) + ' ' + text + extra);
    if (lines.length > 30 && extra.includes('set_id') && lines.length > 80) break;
    if (lines.length > 5 && /set_id/.test(extra) && lines.filter((l) => l.includes('set_id')).length >= 2) break;
  }
}
fs.writeFileSync(path.join(ROOT, 'AffixDB/raw/equip_11401_asm.txt'), lines.join('\n'));
console.log(lines.join('\n'));
console.log('lines', lines.length);
