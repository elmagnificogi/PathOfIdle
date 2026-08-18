const fs = require('fs');
const { Decoder, DecoderOptions, Mnemonic, OpKind, Register, Formatter, FormatterSyntax } = require('iced-x86');
const dll = fs.readFileSync('D:/Steam/steamapps/common/PathOfIdle/GameAssembly.dll');
const IMAGE_BASE = 0x180000000n;
const formatter = new Formatter(FormatterSyntax.Nasm);
formatter.hexPrefix = '0x';
formatter.hexSuffix = '';

const rva = 0x4792b0;
const size = 20000;
const bytes = Uint8Array.from(dll.slice(rva - 0x1600, rva - 0x1600 + 40000));
const decoder = new Decoder(64, bytes, DecoderOptions.None);
decoder.ip = IMAGE_BASE + BigInt(rva);
const OBJECT_NEW = 0x1802efc90n;
let seen = 0;
const lines = [];
while (decoder.canDecode && lines.length < 120) {
  const instr = decoder.decode();
  if (instr.mnemonic === Mnemonic.Call && instr.op0Kind === OpKind.NearBranch64 && instr.nearBranchTarget === OBJECT_NEW) {
    seen++;
    if (seen === 2) {
      lines.push(formatter.format(instr));
      while (decoder.canDecode && lines.length < 120) {
        const i2 = decoder.decode();
        lines.push(formatter.format(i2));
      }
      break;
    }
  }
}
console.log(lines.join('\n'));
