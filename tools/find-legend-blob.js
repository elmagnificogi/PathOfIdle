const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  Decoder, DecoderOptions, Mnemonic, OpKind, Register,
} = require('iced-x86');

const ROOT = 'D:/Steam/steamapps/common/PathOfIdle';
const OUT = path.join(ROOT, 'AffixDB/extracted');
const dll = fs.readFileSync(path.join(ROOT, 'GameAssembly.dll'));
const dumpCs = fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/dump.cs'), 'utf8');
const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/script.json'), 'utf8'));

const IMAGE_BASE = 0x180000000n;
const IL2CPP_DELTA = 0x1600;
const ARRAY_NEW = 0x180382d50n;
const ARRAY_CREATE = 0x180382cc0n; // Array.CreateInstance(Type, int[])
const STELEM = 0x180003630n;
const CTOR = 0x1803facd0n;
const INIT_ARRAY = 0x18229d8d0n;
const DICT_ADD = 0x180004d90n;

const stringByRva = new Map(script.ScriptString.map((s) => [s.Address, s.Value]));
const fieldByAddr = new Map();
for (const m of script.ScriptMetadata || []) {
  if (m.Name && m.Name.startsWith('Field$<PrivateImplementationDetails>')) {
    // Name ends with .HASH
    const hash = m.Name.split('.').pop().toLowerCase();
    fieldByAddr.set(m.Address, { ...m, hash });
  }
}

// Build map: sha256hex -> file offsets of matching blobs (lazy: search when needed)
const hashCache = new Map(); // hash -> Buffer

function findBlobByHash(hash, byteLen) {
  hash = hash.toLowerCase();
  const key = hash + ':' + byteLen;
  if (hashCache.has(key)) return hashCache.get(key);
  // Search PE sections that look like rdata/data
  const pe = dll.readUInt32LE(0x3c);
  const coff = pe + 4;
  const opt = coff + 20;
  const numSec = dll.readUInt16LE(coff + 2);
  const sizeOpt = dll.readUInt16LE(coff + 16);
  const secOff = opt + sizeOpt;
  const target = hash.toLowerCase();
  for (let si = 0; si < numSec; si++) {
    const o = secOff + si * 40;
    const rawSize = dll.readUInt32LE(o + 16);
    const rawPtr = dll.readUInt32LE(o + 20);
    if (!rawSize || rawPtr + rawSize > dll.length) continue;
    const end = rawPtr + rawSize - byteLen;
    for (let i = rawPtr; i <= end; i += 4) {
      // quick reject: first 4 bytes hash check via rolling would be better; use sha on window
      const slice = dll.subarray(i, i + byteLen);
      const h = crypto.createHash('sha256').update(slice).digest('hex');
      if (h === target) {
        hashCache.set(key, Buffer.from(slice));
        return hashCache.get(key);
      }
    }
  }
  hashCache.set(key, null);
  return null;
}

function peFileOff(rva) {
  const pe = dll.readUInt32LE(0x3c);
  const coff = pe + 4;
  const opt = coff + 20;
  const numSec = dll.readUInt16LE(coff + 2);
  const sizeOpt = dll.readUInt16LE(coff + 16);
  const secOff = opt + sizeOpt;
  for (let i = 0; i < numSec; i++) {
    const o = secOff + i * 40;
    const vsize = dll.readUInt32LE(o + 8);
    const va = dll.readUInt32LE(o + 12);
    const rawSize = dll.readUInt32LE(o + 16);
    const rawPtr = dll.readUInt32LE(o + 20);
    if (rva >= va && rva < va + Math.max(vsize, rawSize)) return rawPtr + (rva - va);
  }
  return null;
}

/** Decode IL2CPP tagged field RVA 0x8xxxxxxx from .data slot to file offset of blob */
function resolveFieldDataOffset(fieldRva) {
  const fileOff = peFileOff(fieldRva);
  if (fileOff == null) return null;
  const tagged = dll.readUInt32LE(fileOff);
  if ((tagged & 0x80000000) === 0) {
    // maybe already a real RVA
    return peFileOff(tagged);
  }
  const idx = tagged & 0x7fffffff;
  // idx often indexes into a FieldRVA table embedded after metadata registration — try as direct offset in metadata
  const meta = fs.readFileSync(
    path.join(ROOT, 'PathOfIdle_Data/il2cpp_data/Metadata/global-metadata.dat'),
  );
  // Also try: idx is offset into GameAssembly field data section
  // Common: field RVAs stored in a table; for now return {tagged, idx}
  return { tagged, idx, fileOff, meta };
}

const methods = script.ScriptMethod;
const addrs = methods.map((m) => m.Address).sort((a, b) => a - b);
function methodSize(addr) {
  const i = addrs.indexOf(addr);
  return i >= 0 && i < addrs.length - 1 ? addrs[i + 1] - addr : 0;
}

function parseClass(className) {
  const body = dumpCs.match(new RegExp(`public class ${className} //([\\s\\S]*?)\\n// Namespace:`))[1];
  const fields = [];
  const fieldRe = /private ([^;]+?) <([^>]+)>k__BackingField; \/\/ (0x[0-9A-Fa-f]+)/g;
  let fm;
  while ((fm = fieldRe.exec(body))) {
    fields.push({ type: fm[1].trim(), name: fm[2], offset: parseInt(fm[3], 16) });
  }
  const setters = new Map();
  const setRe = /\/\/ RVA: (0x[0-9A-Fa-f]+)[^\n]*\n\s*public void set_([^(]+)\(/g;
  let sm;
  while ((sm = setRe.exec(body))) {
    const name = sm[2];
    const field = fields.find((f) => f.name === name || f.name === '_' + name);
    setters.set(IMAGE_BASE + BigInt(parseInt(sm[1], 16)), { name, field });
  }
  return { setters };
}

function isImm(kind) {
  return kind >= OpKind.Immediate8 && kind <= OpKind.Immediate32to64;
}
function imm32(instr) {
  if (
    instr.op1Kind === OpKind.Immediate8 ||
    instr.op1Kind === OpKind.Immediate8to32 ||
    instr.op1Kind === OpKind.Immediate8to64
  ) {
    return instr.immediate8;
  }
  return instr.immediate32 | 0;
}

// Quick test: resolve known hashes for 11401
const testHash = '0BE793CC7BD30965CD0F32DECE5CC922CD44B0AE38865E61156AD6BFCFB208EF';
console.log('searching 16-byte blob for legendAffixArr...');
const t0 = Date.now();
const blob = findBlobByHash(testHash, 16);
console.log('found', blob && [...blob], 'ms', Date.now() - t0);
if (blob) {
  const ints = [];
  for (let i = 0; i < 4; i++) ints.push(blob.readInt32LE(i * 4));
  console.log('ints', ints);
}

const mainHash = '4AFEFDF9E8CC30C69FA31CCF633B08AD546131AC95D7544FF6E891CF98838ADC';
const blob2 = findBlobByHash(mainHash, 16);
console.log('mainAttr', blob2 && [...blob2], blob2 && [0, 1, 2, 3].map((i) => blob2.readInt32LE(i * 4)));
