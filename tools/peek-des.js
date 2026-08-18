const fs = require('fs');
const { Decoder, DecoderOptions, Formatter, FormatterSyntax, Mnemonic, OpKind } = require('iced-x86');
const dll = fs.readFileSync('D:/Steam/steamapps/common/PathOfIdle/GameAssembly.dll');
const IMAGE_BASE = 0x180000000n;
const formatter = new Formatter(FormatterSyntax.Nasm);
formatter.hexPrefix = '0x';

function disasm(rva, size) {
  const bytes = Uint8Array.from(dll.slice(rva - 0x1600, rva - 0x1600 + size));
  const decoder = new Decoder(64, bytes, DecoderOptions.None);
  decoder.ip = IMAGE_BASE + BigInt(rva);
  const lines = [];
  while (decoder.canDecode && decoder.ip < IMAGE_BASE + BigInt(rva + size)) {
    const instr = decoder.decode();
    lines.push(formatter.format(instr));
    if (instr.mnemonic === Mnemonic.Ret) break;
  }
  return lines;
}
console.log('=== get_des ===');
console.log(disasm(0x56E720, 400).join('\n'));

function vaToOff(rva) {
  return 0x3c89400 + (rva - 0x3c8c000);
}
const rva = 0x3D21E38;
const off = 0x32eb200 + (rva - 0x32ed000); // try rdata
console.log('\ntry rdata off', off.toString(16));
console.log('bytes', dll.slice(off, off+32).toString('hex'));
const off2 = 0x3c89400 + (rva - 0x3c8c000);
console.log('data off', off2.toString(16), dll.slice(off2, off2+16).toString('hex'));
const v = dll.readBigUInt64LE(off2);
console.log('ptr', v.toString(16));
