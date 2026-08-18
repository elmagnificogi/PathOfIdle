const fs = require('fs');
const path = require('path');
const { Decoder, DecoderOptions, Mnemonic, OpKind, Register, Formatter, FormatterSyntax } = require('iced-x86');

const ROOT = 'D:/Steam/steamapps/common/PathOfIdle';
const dll = fs.readFileSync(path.join(ROOT, 'GameAssembly.dll'));
const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/script.json'), 'utf8'));
const IMAGE_BASE = 0x180000000n;
const IL2CPP_DELTA = 0x1600;

const stringByRva = new Map(script.ScriptString.map((s) => [s.Address, s.Value]));
const methods = script.ScriptMethod;
const addrs = methods.map((m) => m.Address).sort((a, b) => a - b);
const m = methods.find((x) => x.Name === 'TEquipQuality$$create');
const rva = m.Address;
const i = addrs.indexOf(rva);
const size = addrs[i + 1] - rva;
const bytes = Uint8Array.from(dll.slice(rva - IL2CPP_DELTA, rva - IL2CPP_DELTA + size));
const decoder = new Decoder(64, bytes, DecoderOptions.None);
decoder.ip = IMAGE_BASE + BigInt(rva);
const formatter = new Formatter(FormatterSyntax.Intel);

const lines = [];
let n = 0;
while (decoder.canDecode && decoder.ip < IMAGE_BASE + BigInt(rva + size) && n < 400) {
  const instr = decoder.decode();
  const text = formatter.format(instr);
  let extra = '';
  if (instr.op0Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
    const rel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
    if (stringByRva.has(rel)) extra = ' ; str=' + JSON.stringify(stringByRva.get(rel));
  }
  if (instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
    const rel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
    if (stringByRva.has(rel)) extra = ' ; str=' + JSON.stringify(stringByRva.get(rel));
  }
  lines.push(text + extra);
  n++;
}
fs.writeFileSync(path.join(ROOT, 'AffixDB/raw/TEquipQuality_create.asm.txt'), lines.join('\n'));
console.log('wrote', lines.length, 'lines, size', size);

// also scan all script strings that look like colors
const colors = script.ScriptString.filter((s) => /^#?[0-9A-Fa-f]{6}$/.test(s.Value) || /^#[0-9A-Fa-f]{8}$/.test(s.Value) || /Color/.test(s.Value));
console.log('hex-like', colors.slice(0, 40).map((x) => x.Value));
const near = script.ScriptString.filter((s) => /普通|精良|稀有|传说|神话|套装|独特|#[0-9A-F]{6}/i.test(s.Value));
console.log('near quality', near.map((x) => x.Value).slice(0, 80));
