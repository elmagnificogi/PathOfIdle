const fs = require('fs');
const { Decoder, DecoderOptions, Formatter, FormatterSyntax } = require('iced-x86');

const dll = fs.readFileSync('D:/Steam/steamapps/common/PathOfIdle/GameAssembly.dll');
const IMAGE_BASE = 0x180000000n;

function disasm(rva, size, outPath) {
  const fileOff = rva - 0x1600;
  const bytes = Uint8Array.from(dll.slice(fileOff, fileOff + size));
  const decoder = new Decoder(64, bytes, DecoderOptions.None);
  decoder.ip = IMAGE_BASE + BigInt(rva);
  const formatter = new Formatter(FormatterSyntax.Nasm);
  formatter.digitSeparator = '';
  formatter.hexPrefix = '0x';
  formatter.hexSuffix = '';
  const lines = [];
  while (decoder.canDecode && decoder.ip < IMAGE_BASE + BigInt(rva + size)) {
    const instr = decoder.decode();
    const ip = instr.ip;
    lines.push(`${ip.toString(16)}  ${formatter.format(instr)}`);
  }
  fs.writeFileSync(outPath, lines.join('\n'), 'utf8');
  console.log('wrote', outPath, 'instructions', lines.length);
}

disasm(0x56df20, 1952, 'D:/Steam/steamapps/common/PathOfIdle/AffixDB/raw/TAffixQuality.create.asm');
disasm(0x70f330, 1264, 'D:/Steam/steamapps/common/PathOfIdle/AffixDB/raw/TEquipPart.create.asm');
