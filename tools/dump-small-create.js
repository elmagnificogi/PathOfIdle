const fs = require('fs');
const dll = fs.readFileSync('D:/Steam/steamapps/common/PathOfIdle/GameAssembly.dll');
const RVA = 0x56df20;
const FILE = RVA - 0x1600;
const SIZE = 1952;
const buf = dll.slice(FILE, FILE + SIZE);
fs.writeFileSync('D:/Steam/steamapps/common/PathOfIdle/AffixDB/raw/TAffixQuality.create.bin', buf);
let hex = '';
for (let i = 0; i < buf.length; i += 16) {
  const slice = buf.slice(i, i + 16);
  const h = [...slice].map((b) => b.toString(16).padStart(2, '0')).join(' ');
  const a = [...slice].map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('');
  hex += (FILE + i).toString(16).padStart(8, '0') + '  ' + h.padEnd(48) + '  ' + a + '\n';
}
fs.writeFileSync('D:/Steam/steamapps/common/PathOfIdle/AffixDB/raw/TAffixQuality.create.hex', hex);
console.log('file offset', FILE.toString(16), 'len', buf.length);
console.log(hex.slice(0, 2000));
