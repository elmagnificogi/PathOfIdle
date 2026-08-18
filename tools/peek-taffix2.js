const fs = require('fs');
const { Decoder, DecoderOptions, Formatter, FormatterSyntax, Mnemonic, OpKind } = require('iced-x86');
const dll = fs.readFileSync('D:/Steam/steamapps/common/PathOfIdle/GameAssembly.dll');
const IMAGE_BASE = 0x180000000n;
const formatter = new Formatter(FormatterSyntax.Nasm);
formatter.hexPrefix = '0x';
formatter.hexSuffix = '';

function disasm(rva, size) {
  const fileOff = rva - 0x1600;
  const bytes = Uint8Array.from(dll.slice(fileOff, fileOff + size));
  const decoder = new Decoder(64, bytes, DecoderOptions.None);
  decoder.ip = IMAGE_BASE + BigInt(rva);
  const lines = [];
  while (decoder.canDecode && decoder.ip < IMAGE_BASE + BigInt(rva + size)) {
    const instr = decoder.decode();
    lines.push({ ip: instr.ip, text: formatter.format(instr), mnem: instr.mnemonic, call: instr.op0Kind === OpKind.NearBranch64 ? instr.nearBranchTarget : null });
  }
  return lines;
}

const lines = disasm(0x4792b0, 12000);
const calls = lines.filter((l) => l.mnem === 59 /* Call */).slice(0, 40);
console.log('first calls:');
for (const c of calls) console.log(c.ip.toString(16), c.text);

const withRbx = lines.filter((l) => l.text.includes('rbx+') || l.text.includes('[rbx')).slice(0, 30);
console.log('\nrbx stores:');
for (const c of withRbx) console.log(c.ip.toString(16), c.text);

const idx = lines.findIndex((l) => l.text.includes('il2cpp') || l.text.includes('0x1802EFC90') || l.text.includes('0x1802efc90'));
console.log('\nobject_new idx', lines.findIndex((l) => l.call === 0x1802efc90n));
console.log('sample around 400', lines.slice(400, 430).map((l) => l.text).join('\n'));
