const fs = require('fs');
const path = require('path');
const {
  Decoder, DecoderOptions, Mnemonic, OpKind, Register, Formatter, FormatterSyntax,
} = require('iced-x86');

const ROOT = 'D:/Steam/steamapps/common/PathOfIdle';
const dll = fs.readFileSync(path.join(ROOT, 'GameAssembly.dll'));
const dumpCs = fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/dump.cs'), 'utf8');
const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/script.json'), 'utf8'));
const IMAGE_BASE = 0x180000000n;
const IL2CPP_DELTA = 0x1600;
const INIT_ARRAY = 0x18229d8d0n;
const ARRAY_NEW = 0x180382d50n;
const OBJECT_NEW = 0x1802efc90n;
const CTOR = 0x1803facd0n;
const DICT_SET = 0x181a5a8b0n; // may vary

const methods = script.ScriptMethod;
const addrs = methods.map((m) => m.Address).sort((a, b) => a - b);
const m = methods.find((x) => x.Name === 'TEquip' + '$$create');
const rva = m.Address;
const size = addrs[addrs.indexOf(rva) + 1] - rva;
const bytes = Uint8Array.from(dll.slice(rva - IL2CPP_DELTA, rva - IL2CPP_DELTA + size));

const body = dumpCs.match(/public class TEquip \/\/([\s\S]*?)\n\/\/ Namespace:/)[1];
const setters = new Map();
const setRe = /\/\/ RVA: (0x[0-9A-Fa-f]+)[^\n]*\n\s*public void set_([^(]+)\(/g;
let sm;
while ((sm = setRe.exec(body))) {
  setters.set(IMAGE_BASE + BigInt(parseInt(sm[1], 16)), sm[2]);
}
console.log(
  [...setters.entries()]
    .filter(([, n]) => /legend|baseAffix|unique|mainAttr|needAttr|Part/.test(n))
    .map(([a, n]) => n + ' ' + a.toString(16)),
);

// Also check metadata for PrivateImplementationDetails field RVAs used by InitializeArray
const meta = script.ScriptMetadata || [];
const fieldMeta = (script.ScriptMetadataMethod || []).slice(0, 0);
const fields = script.ScriptMetadata ? null : null;

// ScriptMetadata in newer Il2CppDumper might be under different key
console.log('script keys', Object.keys(script));
const smethods = script.ScriptMetadata || script.Addresses || [];
console.log('ScriptMetadata len', Array.isArray(script.ScriptMetadata) ? script.ScriptMetadata.length : typeof script.ScriptMetadata);

// Dump first 80 calls involving setters of interest or InitializeArray for equip 11401 area
const decoder = new Decoder(64, bytes, DecoderOptions.None);
decoder.ip = IMAGE_BASE + BigInt(rva);
const fmt = new Formatter(FormatterSyntax.Intel);
let count = 0;
const lines = [];
while (decoder.canDecode && decoder.ip < IMAGE_BASE + BigInt(rva + Math.min(size, 50000)) && count < 200) {
  const ip = decoder.ip;
  const ins = decoder.decode();
  if (ins.mnemonic !== Mnemonic.Call || ins.op0Kind !== OpKind.NearBranch64) continue;
  const t = ins.nearBranchTarget;
  if (setters.has(t)) {
    const name = setters.get(t);
    if (/legend|baseAffix|unique|mainAttr|needAttr|name|id|part|quality/.test(name)) {
      lines.push(Number(ip - IMAGE_BASE).toString(16) + ' set_' + name);
      count++;
    }
  } else if (t === INIT_ARRAY) {
    lines.push(Number(ip - IMAGE_BASE).toString(16) + ' InitializeArray');
    count++;
  } else if (t === ARRAY_NEW) {
    lines.push(Number(ip - IMAGE_BASE).toString(16) + ' ARRAY_NEW');
    count++;
  }
}
console.log(lines.join('\n'));
console.log('--- size', size, 'method', rva.toString(16));

// Check how many equips have legendAffixCount > 0 in current json
const eq = JSON.parse(fs.readFileSync(path.join(ROOT, 'AffixDB/extracted/TEquip.json'), 'utf8'));
const withCount = eq.filter((e) => e.legendAffixCount > 0);
console.log('legendAffixCount>0', withCount.length, 'sample', withCount.slice(0, 5).map((e) => ({
  id: e.id, name: e._name, q: e.baseQuality, c: e.legendAffixCount, arr: e.legendAffixArr,
})));
