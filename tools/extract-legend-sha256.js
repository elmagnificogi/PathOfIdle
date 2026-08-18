const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  Decoder, DecoderOptions, Mnemonic, OpKind, Register,
} = require('iced-x86');

const ROOT = 'D:/Steam/steamapps/common/PathOfIdle';
const OUT = path.join(ROOT, 'AffixDB/extracted');
const dll = fs.readFileSync(path.join(ROOT, 'GameAssembly.dll'));
const meta = fs.readFileSync(path.join(ROOT, 'PathOfIdle_Data/il2cpp_data/Metadata/global-metadata.dat'));
const dumpCs = fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/dump.cs'), 'utf8');
const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/script.json'), 'utf8'));
const affixes = JSON.parse(fs.readFileSync(path.join(OUT, 'TAffix.json'), 'utf8'));
const affixIds = new Set(affixes.map((a) => a.id));
const initHelper = require('./meta-init').makeInitHelper(dll, meta);

// Field RVA / default value data blob region (metadata header pair 8)
const DATA_OFF = 8678224;
const DATA_SIZE = 623292;

const IMAGE_BASE = 0x180000000n;
const IL2CPP_DELTA = 0x1600;
const INIT_ARRAY = 0x1822a1870n;
const ARRAY_CREATE = 0x180382cf0n;
const ARRAY2_SET = 0x1800051f0n;
const ARRAY_NEW = 0x180382d80n;
const STELEM = 0x180003630n;
const CTOR = 0x1803facd0n;
const DICT_ADD = 0x180004d90n;

const fieldByAddr = new Map(
  (script.ScriptMetadata || [])
    .filter((x) => x.Name && x.Name.startsWith('Field$<PrivateImplementationDetails>'))
    .map((x) => {
      const hash = x.Name.split('.').pop().toLowerCase();
      return [x.Address, { ...x, hash }];
    }),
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

/** Build map: sha256hex -> { off, ints } for needed byte lengths in metadata data region */
function buildHashIndex(neededLens) {
  const lens = [...neededLens];
  const map = new Map(); // hash -> {off, ints}
  const end = DATA_OFF + DATA_SIZE;
  console.log('indexing metadata blobs lens', lens, 'region', DATA_OFF, DATA_SIZE);
  const t0 = Date.now();
  for (let p = DATA_OFF; p < end; p += 4) {
    for (const len of lens) {
      if (p + len > end) continue;
      const slice = meta.subarray(p, p + len);
      const h = crypto.createHash('sha256').update(slice).digest('hex');
      if (!map.has(h)) {
        const ints = [];
        for (let i = 0; i < len / 4; i++) ints.push(meta.readInt32LE(p + i * 4));
        map.set(h, { off: p, ints });
      }
    }
  }
  console.log('index entries', map.size, 'ms', Date.now() - t0);
  return map;
}

function extract() {
  const metaCls = parseClass('TEquip');
  const rva = methods.find((x) => x.Name === 'TEquip' + '$$create').Address;
  const size = methodSize(rva);
  const bytes = Uint8Array.from(dll.slice(rva - IL2CPP_DELTA, rva - IL2CPP_DELTA + size));
  const decoder = new Decoder(64, bytes, DecoderOptions.None);
  decoder.ip = IMAGE_BASE + BigInt(rva);

  const stringByRva = new Map(script.ScriptString.map((s) => [s.Address, s.Value]));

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
  let lastFieldToken = 0;
  let expectLegend = false;
  const neededLens = new Set();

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
      if (fname === 'legendAffixArr') {
        if (live2d && live2d.pendingInit) {
          current._legendNeedInit = live2d.pendingInit;
          neededLens.add(live2d.pendingInit.byteLen);
        } else if (live2d && !live2d.values.size) {
          current._waitLegendInit = live2d;
        }
      }
      live2d = null;
      liveArray = null;
      expectLegend = fname === 'legendAffixArr' ? false : expectLegend;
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

    if (mnem === Mnemonic.Mov || mnem === Mnemonic.Xor || mnem === Mnemonic.Lea) {
      if (instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
        const rel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
        if (fieldByAddr.has(rel)) lastFieldAddr = rel;
        const tok = initHelper.tokenFromVa(instr.ipRelMemoryAddress);
        if (tok) lastFieldToken = tok;
      }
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
        const tok = lastFieldToken;
        const hash = tok ? initHelper.tokenHash(tok) : (lastFieldAddr != null && fieldByAddr.has(lastFieldAddr) ? fieldByAddr.get(lastFieldAddr).hash : null);
        const target = live2d || (current && current._waitLegendInit);
        if (target && (tok || hash) && target.dims && target.dims[0] && target.dims[1]) {
          const [d0, d1] = target.dims;
          const pending = { token: tok, hash, dims: [d0, d1], byteLen: d0 * d1 * 4 };
          target.pendingInit = pending;
          if (current && current._waitLegendInit === target) {
            current._legendNeedInit = pending;
            neededLens.add(pending.byteLen);
            delete current._waitLegendInit;
          }
        }
      } else if (metaCls.setters.has(t)) {
        applySetter(metaCls.setters.get(t));
      } else if (t === DICT_ADD) {
        if (current && current.id != null) rows.push(current);
        current = null;
        live2d = null;
        liveArray = null;
      }
    }
  }
  return { rows, neededLens };
}

console.log('extracting TEquip create...');
const { rows, neededLens } = extract();
const needInit = rows.filter((r) => r._legendNeedInit);
console.log('rows', rows.length, 'needInit', needInit.length, 'lens', [...neededLens]);

let resolved = 0;
let failed = [];
for (const r of needInit) {
  const byteLen = r._legendNeedInit.byteLen;
  const hit = r._legendNeedInit.token
    ? initHelper.resolveToken(r._legendNeedInit.token, byteLen)
    : initHelper.findBlob(r._legendNeedInit.hash, byteLen);
  if (!hit) {
    failed.push({ id: r.id, name: r._name, hash: r._legendNeedInit.hash, dims: r._legendNeedInit.dims });
    continue;
  }
  const ints = hit.ints;
  let ok = ints.length >= 2;
  let known = 0;
  for (let i = 0; i + 1 < ints.length; i += 2) {
    if (affixIds.has(ints[i])) known++;
  }
  if (!ok || (known === 0 && ints.length > 0)) {
    failed.push({ id: r.id, name: r._name, reason: 'not affix ids', ints });
    continue;
  }
  r.legendAffixArr = ints;
  r._legendAffixArrDims = r._legendNeedInit.dims;
  resolved++;
}
console.log('resolved', resolved, 'failed', failed.length);
if (failed.length) console.log('failed sample', failed.slice(0, 5));

// Merge: keep existing SET results, fill Init results, copy to mythic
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
// copy legend -> mythic via upMyth / same name
let copied = 0;
for (const e of prev) {
  if ((e.legendAffixArr || []).some((x) => x)) continue;
  if (!e.legendAffixCount) continue;
  const from =
    prev.find((x) => x.upMyth === e.id && (x.legendAffixArr || []).some((v) => v)) ||
    prev.find((x) => x._name === e._name && x.id !== e.id && x.baseQuality === 4 && (x.legendAffixArr || []).some((v) => v));
  if (from) {
    e.legendAffixArr = from.legendAffixArr.slice();
    e._legendAffixArrDims = from._legendAffixArrDims;
    copied++;
  }
}
fs.writeFileSync(path.join(OUT, 'TEquip.json'), JSON.stringify(prev));
const need = prev.filter((e) => e.legendAffixCount > 0);
const filled = need.filter((e) => (e.legendAffixArr || []).some((x) => x));
console.log({ updated, copied, filled: filled.length, need: need.length });

// verify samples
for (const id of [11401, 11403, 61402, 11402]) {
  const e = prev.find((x) => x.id === id);
  if (!e) continue;
  const arr = e.legendAffixArr || [];
  const lines = [];
  for (let i = 0; i + 1 < arr.length; i += 2) {
    const a = affixes.find((x) => x.id === arr[i]);
    lines.push((a ? a._des.slice(0, 40) : '?') + ' p=' + arr[i + 1]);
  }
  console.log(e._name, lines);
}
