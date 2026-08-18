const fs = require('fs');
const { Decoder, DecoderOptions, Formatter, FormatterSyntax, Mnemonic } = require('iced-x86');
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
    lines.push(`${instr.ip.toString(16)}  ${formatter.format(instr)}`);
    if (instr.mnemonic === Mnemonic.Ret && lines.length > 20) break;
  }
  return lines;
}
const lines = disasm(0x45B5A0, 0x700);
fs.writeFileSync('D:/Steam/steamapps/common/PathOfIdle/AffixDB/raw/GetDesc.asm', lines.join('\n'));
console.log(lines.slice(0, 80).join('\n'));
console.log('--- total', lines.length);
