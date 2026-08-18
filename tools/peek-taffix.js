const fs = require('fs');
const { Decoder, DecoderOptions, Formatter, FormatterSyntax, Mnemonic, OpKind } = require('iced-x86');
const dll = fs.readFileSync('D:/Steam/steamapps/common/PathOfIdle/GameAssembly.dll');
const IMAGE_BASE = 0x180000000n;

function disasmRange(rva, size, skipUntilMovByte1 = true) {
  const fileOff = rva - 0x1600;
  const bytes = Uint8Array.from(dll.slice(fileOff, fileOff + size));
  const decoder = new Decoder(64, bytes, DecoderOptions.None);
  decoder.ip = IMAGE_BASE + BigInt(rva);
  const formatter = new Formatter(FormatterSyntax.Nasm);
  formatter.hexPrefix = '0x';
  formatter.hexSuffix = '';
  const lines = [];
  let started = !skipUntilMovByte1;
  while (decoder.canDecode && decoder.ip < IMAGE_BASE + BigInt(rva + size) && lines.length < 80) {
    const instr = decoder.decode();
    if (!started) {
      if (instr.mnemonic === Mnemonic.Mov && instr.op0Kind === OpKind.Memory && instr.isIpRelMemoryOperand && instr.op1Kind === OpKind.Immediate8 && instr.immediate8 === 1) {
        started = true;
      } else continue;
    }
    lines.push(formatter.format(instr));
  }
  return lines;
}

const lines = disasmRange(0x4792b0, 8000);
fs.writeFileSync('D:/Steam/steamapps/common/PathOfIdle/AffixDB/raw/TAffix.create.head.asm', lines.join('\n'));
console.log(lines.join('\n'));
