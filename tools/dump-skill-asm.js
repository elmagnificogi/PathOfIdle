const fs = require('fs');
const { Decoder, DecoderOptions } = require('iced-x86');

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
function dump(name, max) {
  const m = methods.find((x) => x.Name === name);
  if (!m) {
    console.log('missing', name);
    return;
  }
  const rva = m.Address;
  const sz = Math.min(size(rva), 500);
  console.log('\n====', name, 'addr', rva.toString(16), 'size', size(rva));
  const bytes = Uint8Array.from(dll.slice(rva - DELTA, rva - DELTA + sz));
  const d = new Decoder(64, bytes, DecoderOptions.None);
  d.ip = IMAGE_BASE + BigInt(rva);
  let n = 0;
  while (d.canDecode && n < max) {
    const ins = d.decode();
    n++;
    if (ins.isInvalid) continue;
    console.log(ins.toString());
  }
}
function dumpHits(name, maxHits) {
  const m = methods.find((x) => x.Name === name);
  const rva = m.Address;
  const sz = size(rva);
  console.log('\n====', name, 'size', sz);
  const bytes = Uint8Array.from(dll.slice(rva - DELTA, rva - DELTA + sz));
  const d = new Decoder(64, bytes, DecoderOptions.None);
  d.ip = IMAGE_BASE + BigInt(rva);
  let hits = 0;
  while (d.canDecode && hits < maxHits) {
    const ins = d.decode();
    if (ins.isInvalid) continue;
    const s = ins.toString();
    if (
      /dword ptr \[.*\+10h\]/.test(s) ||
      /mov edx,/.test(s) ||
      s.includes('181A5A8B0') ||
      s.includes('180004D90') ||
      s.includes('1803F0840') ||
      s.includes('call') && /1803F0840|181A5A8B0|180004D90/.test(s.toUpperCase())
    ) {
      console.log(s);
      hits++;
    }
  }
}
dumpHits('TSkillTag$$create', 40);
dumpHits('TSkillExplain$$create', 40);
dumpHits('TSkillInfo$$create', 40);
dumpHits('TSkill$$create', 40);

