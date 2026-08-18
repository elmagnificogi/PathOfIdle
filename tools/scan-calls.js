const fs = require('fs');
const { Decoder, DecoderOptions, Mnemonic, OpKind, Formatter, FormatterSyntax } = require('iced-x86');
const dll = fs.readFileSync('D:/Steam/steamapps/common/PathOfIdle/GameAssembly.dll');
const IMAGE_BASE = 0x180000000n;
const OBJECT_NEW = 0x1802efc90n;
const formatter = new Formatter(FormatterSyntax.Nasm);
formatter.hexPrefix = '0x';

const rva = 0x4792b0;
const size = 688672;
const bytes = Uint8Array.from(dll.slice(rva - 0x1600, rva - 0x1600 + size));
const decoder = new Decoder(64, bytes, DecoderOptions.None);
decoder.ip = IMAGE_BASE + BigInt(rva);
const callCounts = new Map();
let firstNew = null;
let n = 0;
const after = [];
while (decoder.canDecode && decoder.ip < IMAGE_BASE + BigInt(rva + size)) {
  const instr = decoder.decode();
  n++;
  if (instr.mnemonic === Mnemonic.Call && instr.op0Kind === OpKind.NearBranch64) {
    const t = instr.nearBranchTarget;
    callCounts.set(t, (callCounts.get(t) || 0) + 1);
    if (t === OBJECT_NEW && !firstNew) {
      firstNew = { ip: instr.ip, n };
    }
  }
  if (firstNew && after.length < 50 && instr.ip >= firstNew.ip) {
    after.push(formatter.format(instr));
  }
}
console.log('instructions', n, 'unique calls', callCounts.size);
const top = [...callCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
for (const [t, c] of top) console.log(c, '0x' + t.toString(16));
console.log('first object_new', firstNew && firstNew.ip.toString(16), 'at instr', firstNew && firstNew.n);
console.log(after.join('\n'));
