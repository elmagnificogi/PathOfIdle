const fs = require('fs');
const path = require('path');
const {
  Decoder, DecoderOptions, Mnemonic, OpKind, Register,
} = require('iced-x86');

const ROOT = 'D:/Steam/steamapps/common/PathOfIdle';
const OUT = path.join(ROOT, 'AffixDB/extracted');
const dll = fs.readFileSync(path.join(ROOT, 'GameAssembly.dll'));
const affixes = JSON.parse(fs.readFileSync(path.join(OUT, 'TAffix.json'), 'utf8'));
const affixById = new Map(affixes.map((a) => [a.id, a]));
const legendAffixIds = new Set(affixes.filter((a) => a.quality === 4).map((a) => a.id));
const dumpCs = fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/dump.cs'), 'utf8');
const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/script.json'), 'utf8'));

const IMAGE_BASE = 0x180000000n;
const IL2CPP_DELTA = 0x1600;
const INIT_ARRAY = 0x18229d8d0n;
const ARRAY_CREATE = 0x180382cc0n;
const ARRAY2_SET = 0x1800051f0n;
const ARRAY_NEW = 0x180382d50n;
const STELEM = 0x180003630n;
const CTOR = 0x1803facd0n;
const DICT_ADD = 0x180004d90n;

const stringByRva = new Map(script.ScriptString.map((s) => [s.Address, s.Value]));
const fieldByAddr = new Map(
  (script.ScriptMetadata || [])
    .filter((x) => x.Name && x.Name.startsWith('Field$<PrivateImplementationDetails>'))
    .map((x) => [x.Address, x]),
);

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

function peSections() {
  const pe = dll.readUInt32LE(0x3c);
  const coff = pe + 4;
  const opt = coff + 20;
  const numSec = dll.readUInt16LE(coff + 2);
  const sizeOpt = dll.readUInt16LE(coff + 16);
  const secOff = opt + sizeOpt;
  const out = [];
  for (let i = 0; i < numSec; i++) {
    const o = secOff + i * 40;
    out.push({
      name: dll.slice(o, o + 8).toString('ascii').replace(/\0/g, ''),
      rawSize: dll.readUInt32LE(o + 16),
      rawPtr: dll.readUInt32LE(o + 20),
    });
  }
  return out;
}

function scoreLegendBlob(ints) {
  if (ints.length < 2 || ints.length % 2 !== 0) return -1;
  let score = 0;
  for (let i = 0; i < ints.length; i += 2) {
    const id = ints[i];
    const param = ints[i + 1];
    if (!affixById.has(id)) return -1;
    if (param < 0 || param > 100000) return -1;
    if (legendAffixIds.has(id)) score += 5;
    else score += 1;
    if (param === 0 || param === 100 || (param >= 1 && param <= 500)) score += 1;
  }
  return score;
}

function extractRows() {
  const meta = parseClass('TEquip');
  const rva = methods.find((x) => x.Name === 'TEquip' + '$$create').Address;
  const size = methodSize(rva);
  const bytes = Uint8Array.from(dll.slice(rva - IL2CPP_DELTA, rva - IL2CPP_DELTA + size));
  const decoder = new Decoder(64, bytes, DecoderOptions.None);
  decoder.ip = IMAGE_BASE + BigInt(rva);

  const rows = [];
  let current = null;
  let lastEdx = 0;
  let lastR8 = 0;
  let lastR9 = 0;
  let lastStr = null;
  let liveArray = null;
  let live2d = null;
  let pendingDims = [];
  let lastFieldAddr = null;
  let expectLegend = false;

  function applySetter(info) {
    if (!current) current = {};
    const fname = info.field ? info.field.name : info.name;
    const ftype = info.field ? info.field.type : '';
    if (ftype === 'int[,]' || fname === 'legendAffixArr' || fname === 'mainAttrRateArr' || fname === 'needAttrArr') {
      let flat = [];
      if (live2d && live2d.values.size) {
        const [d0, d1] = live2d.dims;
        for (let i = 0; i < d0; i++) {
          for (let j = 0; j < d1; j++) {
            flat.push(live2d.values.has(i + ',' + j) ? live2d.values.get(i + ',' + j) : 0);
          }
        }
      }
      current[fname] = flat;
      current['_' + fname + 'Dims'] = live2d ? live2d.dims.slice() : null;
      if (fname === 'legendAffixArr' && live2d && !live2d.values.size && live2d.pendingInit) {
        current._legendNeedInit = live2d.pendingInit;
      }
      live2d = null;
      liveArray = null;
      expectLegend = false;
      return;
    }
    if (ftype.includes('[')) {
      current[fname] = liveArray ? liveArray.values.filter((v) => v != null) : [];
      liveArray = null;
      return;
    }
    if (ftype === 'string') {
      current[fname] = lastStr;
      return;
    }
    current[fname] = lastEdx | 0;
    if (fname === 'legendAffixCount') expectLegend = true;
  }

  while (decoder.canDecode && decoder.ip < IMAGE_BASE + BigInt(rva + size)) {
    const instr = decoder.decode();
    if (instr.isInvalid) continue;
    const mnem = instr.mnemonic;

    if (mnem === Mnemonic.Mov && instr.op0Kind === OpKind.Memory && isImm(instr.op1Kind)) {
      const v = imm32(instr);
      if (v >= 1 && v <= 32) {
        pendingDims.push(v);
        if (pendingDims.length > 8) pendingDims.shift();
      }
    }

    if (mnem === Mnemonic.Mov || mnem === Mnemonic.Xor) {
      if (instr.op0Kind === OpKind.Register) {
        const dest = instr.op0Register;
        if (dest === Register.EDX || dest === Register.RDX || dest === Register.DX || dest === Register.DL) {
          if (mnem === Mnemonic.Xor && instr.op1Kind === OpKind.Register && instr.op1Register === dest) {
            lastEdx = 0;
            lastStr = null;
          } else if (isImm(instr.op1Kind)) {
            lastEdx = imm32(instr);
            lastStr = null;
          } else if (instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
            const rel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
            lastStr = stringByRva.get(rel) ?? null;
            lastEdx = 0;
          }
        }
        if (dest === Register.R8D || dest === Register.R8) {
          if (mnem === Mnemonic.Xor && instr.op1Kind === OpKind.Register) lastR8 = 0;
          else if (isImm(instr.op1Kind)) lastR8 = imm32(instr);
          else if (
            instr.op1Kind === OpKind.Register &&
            (instr.op1Register === Register.EDX || instr.op1Register === Register.RDX)
          ) {
            lastR8 = lastEdx;
          }
        }
        if (dest === Register.R9D || dest === Register.R9) {
          if (mnem === Mnemonic.Xor && instr.op1Kind === OpKind.Register) lastR9 = 0;
          else if (isImm(instr.op1Kind)) lastR9 = imm32(instr);
          else if (
            instr.op1Kind === OpKind.Register &&
            (instr.op1Register === Register.EDX || instr.op1Register === Register.RDX)
          ) {
            lastR9 = lastEdx;
          }
        }
        if (
          (dest === Register.RAX || dest === Register.EAX) &&
          instr.op1Kind === OpKind.Memory &&
          instr.isIpRelMemoryOperand
        ) {
          const rel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
          if (fieldByAddr.has(rel)) lastFieldAddr = rel;
        }
      }
    }

    if (mnem === Mnemonic.Call && instr.op0Kind === OpKind.NearBranch64) {
      const t = instr.nearBranchTarget;
      if (t === CTOR) {
        current = {};
        liveArray = null;
        live2d = null;
        expectLegend = false;
      } else if (t === ARRAY_NEW) {
        liveArray = { length: lastEdx, values: [] };
        live2d = null;
      } else if (t === ARRAY_CREATE) {
        live2d = { dims: pendingDims.slice(-2), values: new Map(), pendingInit: null };
        liveArray = null;
      } else if (t === STELEM) {
        if (liveArray) liveArray.values[lastEdx] = lastR8 | 0;
      } else if (t === ARRAY2_SET) {
        if (live2d) live2d.values.set(lastEdx + ',' + lastR8, lastR9 | 0);
      } else if (t === INIT_ARRAY) {
        if (live2d && expectLegend && lastFieldAddr != null) {
          live2d.pendingInit = {
            field: lastFieldAddr,
            dims: live2d.dims.slice(),
          };
        }
      } else if (meta.setters.has(t)) {
        applySetter(meta.setters.get(t));
      } else if (t === DICT_ADD) {
        if (current && current.id != null) rows.push(current);
        current = null;
        live2d = null;
        liveArray = null;
      }
    }
  }
  return rows;
}

console.log('extract...');
const t0 = Date.now();
const rows = extractRows();
console.log('rows', rows.length, 'ms', Date.now() - t0);

// Index: file offset where a legend-quality affix id appears
console.log('index legend id positions in .rdata...');
const secs = peSections().filter((s) => /rdata/i.test(s.name));
const idPositions = new Map(); // affixId -> [offsets]
for (const sec of secs) {
  for (let p = sec.rawPtr; p + 4 <= sec.rawPtr + sec.rawSize; p += 4) {
    const v = dll.readInt32LE(p);
    if (!legendAffixIds.has(v)) continue;
    if (!idPositions.has(v)) idPositions.set(v, []);
    idPositions.get(v).push(p);
  }
}
console.log('legend id hits', [...idPositions.values()].reduce((a, b) => a + b.length, 0));

function findBlobForDims(dims) {
  const n = dims[0] * dims[1];
  if (n % 2 !== 0) return null;
  const pairs = n / 2;
  let best = null;
  // try each known legend affix id as start of first pair
  for (const [id, offs] of idPositions) {
    for (const off of offs) {
      const ints = [];
      let ok = true;
      for (let i = 0; i < n; i++) {
        if (off + i * 4 + 4 > dll.length) {
          ok = false;
          break;
        }
        ints.push(dll.readInt32LE(off + i * 4));
      }
      if (!ok) continue;
      const score = scoreLegendBlob(ints);
      if (score < pairs * 5) continue; // require all legend quality
      if (!best || score > best.score) best = { off, ints, score };
    }
  }
  return best;
}

// Also accept blobs where first of each pair is any affix id (not only quality 4), for robustness
function findBlobRelaxed(dims) {
  const n = dims[0] * dims[1];
  if (n % 2 !== 0) return null;
  let best = null;
  for (const offs of idPositions.values()) {
    for (const off of offs) {
      const ints = [];
      for (let i = 0; i < n; i++) ints.push(dll.readInt32LE(off + i * 4));
      const score = scoreLegendBlob(ints);
      if (score < 0) continue;
      if (!best || score > best.score) best = { off, ints, score };
    }
  }
  return best;
}

let resolved = 0;
const used = new Set();
for (const r of rows) {
  if (r.legendAffixArr && r.legendAffixArr.some((x) => x)) continue;
  if (!r._legendNeedInit) continue;
  const dims = r._legendNeedInit.dims;
  let blob = findBlobForDims(dims);
  if (!blob) blob = findBlobRelaxed(dims);
  if (!blob) continue;
  // prefer unused
  if (used.has(blob.off)) {
    // try find another with same dims/score band
    const n = dims[0] * dims[1];
    let alt = null;
    for (const offs of idPositions.values()) {
      for (const off of offs) {
        if (used.has(off)) continue;
        const ints = [];
        for (let i = 0; i < n; i++) ints.push(dll.readInt32LE(off + i * 4));
        const score = scoreLegendBlob(ints);
        if (score < 0) continue;
        if (!alt || score > alt.score) alt = { off, ints, score };
      }
    }
    if (alt) blob = alt;
  }
  used.add(blob.off);
  r.legendAffixArr = blob.ints;
  r._legendAffixArrDims = dims;
  r._legendBlobScore = blob.score;
  resolved++;
}
console.log('resolved', resolved);

const prev = JSON.parse(fs.readFileSync(path.join(OUT, 'TEquip.json'), 'utf8'));
const byId = new Map(rows.map((r) => [r.id, r]));
let updated = 0;
for (const e of prev) {
  const n = byId.get(e.id);
  if (!n) continue;
  if (n.legendAffixArr && n.legendAffixArr.some((x) => x)) {
    e.legendAffixArr = n.legendAffixArr;
    e._legendAffixArrDims = n._legendAffixArrDims;
    updated++;
  }
}
fs.writeFileSync(path.join(OUT, 'TEquip.json'), JSON.stringify(prev));
const need = prev.filter((e) => e.legendAffixCount > 0);
const filled = need.filter((e) => (e.legendAffixArr || []).some((x) => x));
console.log({
  updated,
  filled: filled.length,
  need: need.length,
  sample: filled.filter((e) => e.id === 11401 || e.id === 61402 || e.id === 11402).map((e) => ({
    id: e.id,
    name: e._name,
    arr: e.legendAffixArr,
  })),
});
// show affix text for 11401
for (const id of [11401, 11402, 61402]) {
  const e = prev.find((x) => x.id === id);
  if (!e) continue;
  const arr = e.legendAffixArr || [];
  const lines = [];
  for (let i = 0; i + 1 < arr.length; i += 2) {
    const a = affixById.get(arr[i]);
    lines.push(arr[i] + ':' + (a ? a._des : '?') + ' p=' + arr[i + 1]);
  }
  console.log(e._name, lines);
}
