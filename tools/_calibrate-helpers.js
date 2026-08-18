const fs = require('fs');
const { Decoder, DecoderOptions, Mnemonic, OpKind } = require('iced-x86');

const dll = fs.readFileSync('D:/Steam/steamapps/common/PathOfIdle/GameAssembly.dll');
const script = JSON.parse(fs.readFileSync('D:/Steam/steamapps/common/PathOfIdle/AffixDB/raw/il2cpp-dump/script.json', 'utf8'));
const IMAGE_BASE = 0x180000000n;
const IL2CPP_DELTA = 0x1600;
const methods = script.ScriptMethod;
const addrs = methods.map((m) => m.Address).sort((a, b) => a - b);
function methodSize(addr) {
  const i = addrs.indexOf(addr);
  return i >= 0 && i < addrs.length - 1 ? addrs[i + 1] - addr : 0x1000;
}
function methodAddr(name) {
  const m = methods.find((x) => x.Name === name);
  if (!m) throw new Error('missing ' + name);
  return m.Address;
}
const nameByAddr = new Map();
for (const m of methods) {
  if (!nameByAddr.has(m.Address)) nameByAddr.set(m.Address, m.Name);
}

function topCalls(typeName, n = 18) {
  const rva = methodAddr(typeName);
  const size = Math.min(methodSize(rva), 2_000_000);
  const off = rva - IL2CPP_DELTA;
  const bytes = Uint8Array.from(dll.slice(off, off + size));
  const decoder = new Decoder(64, bytes, DecoderOptions.None);
  decoder.ip = IMAGE_BASE + BigInt(rva);
  const freq = new Map();
  let count = 0;
  while (decoder.canDecode && decoder.ip < IMAGE_BASE + BigInt(rva + size)) {
    const ins = decoder.decode();
    if (ins.isInvalid) continue;
    if (ins.mnemonic === Mnemonic.Call && ins.op0Kind === OpKind.NearBranch64) {
      const t = ins.nearBranchTarget;
      freq.set(t, (freq.get(t) || 0) + 1);
      count++;
    }
  }
  const top = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
  console.log('\n==', typeName, 'size', size, 'calls', count, 'unique', freq.size);
  for (const [t, c] of top) {
    const r = Number(t - IMAGE_BASE);
    const nm = nameByAddr.get(r) || '';
    console.log(' ', c, 'va=0x' + t.toString(16), 'rva=0x' + r.toString(16), nm);
  }
}

for (const n of [
  'TAffix$$create',
  'TEquip$$create',
  'TMastery$$create',
  'TAbility$$create',
  'TSkillLevel$$create',
  'TEquipQuality$$create',
  'TEquipSets$$create',
  'TEquipSetsEffect$$create',
  'TVersion$$create',
  'TTalent$$create',
]) {
  topCalls(n, 12);
}

console.log('\nctors:');
for (const n of [
  'TAffix$$.ctor',
  'TEquip$$.ctor',
  'TMastery$$.ctor',
  'TAbility$$.ctor',
  'TTalent$$.ctor',
  'System.Object$$.ctor',
]) {
  const m = methods.find((x) => x.Name === n);
  console.log(n, m ? '0x' + m.Address.toString(16) : 'MISSING');
}
