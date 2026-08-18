const fs = require('fs');
const { Decoder, DecoderOptions, OpKind } = require('iced-x86');

const script = JSON.parse(fs.readFileSync('D:/Steam/steamapps/common/PathOfIdle/AffixDB/raw/il2cpp-dump/script.json', 'utf8'));
const dll = fs.readFileSync('D:/Steam/steamapps/common/PathOfIdle/GameAssembly.dll');
const IMAGE_BASE = 0x180000000n;
const DELTA = 0x1600;
const methods = script.ScriptMethod;
const addrs = methods.map((m) => m.Address).sort((a, b) => a - b);
function size(addr) {
  const i = addrs.indexOf(addr);
  return i >= 0 && i < addrs.length - 1 ? addrs[i + 1] - addr : 0;
}
const m = methods.find((x) => x.Name === 'TSkillTag$$create');
const rva = m.Address;
const bytes = Uint8Array.from(dll.slice(rva - DELTA, rva - DELTA + size(rva)));
const d = new Decoder(64, bytes, DecoderOptions.None);
d.ip = IMAGE_BASE + BigInt(rva);
let started = false;
while (d.canDecode) {
  const ins = d.decode();
  const s = ins.toString();
  if (s.includes('mov byte ptr')) started = true;
  if (!started) continue;
  console.log(s);
}
