const fs = require('fs');
const path = require('path');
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
const ARRAY_CREATE = 0x180382cc0n;
const STELEM = 0x180003630n;
const CTOR = 0x1803facd0n;
const INIT_ARRAY = 0x18229d8d0n;
const DICT_ADD = 0x180004d90n;
const ARRAY2_SET = 0x1800051f0n; // int[,].Set(i0, i1, value) style

const stringByRva = new Map(script.ScriptString.map((s) => [s.Address, s.Value]));
const fieldByAddr = new Map();
for (const m of script.ScriptMetadata || []) {
  if (m.Name && m.Name.startsWith('Field$<PrivateImplementationDetails>')) {
    fieldByAddr.set(m.Address, m);
  }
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

/** Try read InitializeArray blob via tagged Field RVA index into known tables — fallback empty */
function readInitBlob(fieldAddr, byteLen) {
  const fo = peFileOff(fieldAddr);
  if (fo == null) return null;
  const tagged = dll.readUInt32LE(fo) >>> 0;
  if ((tagged & 0x80000000) === 0) {
    const dataOff = peFileOff(tagged);
    if (dataOff != null) return dll.subarray(dataOff, dataOff + byteLen);
  }
  return null;
}

function extract() {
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
  let liveArray = null; // 1D stelem
  let live2d = null; // { dims:[d0,d1], values: Map "i,j" -> v }
  let pendingDims = [];
  let initFieldAddr = null;
  let lastFieldAddr = null;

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
      } else if (liveArray) {
        flat = liveArray.values.filter((v) => v != null);
      }
      current[fname] = flat;
      current['_' + fname + 'Dims'] = live2d ? live2d.dims.slice() : null;
      live2d = null;
      liveArray = null;
      initFieldAddr = null;
      return;
    }
    if (ftype.includes('[')) {
      let vals = liveArray ? liveArray.values.filter((v) => v != null) : [];
      current[fname] = vals;
      liveArray = null;
      return;
    }
    if (ftype === 'string') {
      current[fname] = lastStr;
      return;
    }
    if (ftype === 'bool') {
      current[fname] = !!lastEdx;
      return;
    }
    current[fname] = lastEdx | 0;
  }

  while (decoder.canDecode && decoder.ip < IMAGE_BASE + BigInt(rva + size)) {
    const instr = decoder.decode();
    if (instr.isInvalid) continue;
    const mnem = instr.mnemonic;

    // track dim immediates written to stack before ARRAY_CREATE
    if (
      mnem === Mnemonic.Mov &&
      instr.op0Kind === OpKind.Memory &&
      isImm(instr.op1Kind)
    ) {
      const v = imm32(instr);
      if (v >= 1 && v <= 32) {
        pendingDims.push(v);
        if (pendingDims.length > 8) pendingDims.shift();
      }
    }

    if (mnem === Mnemonic.Lea && instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
      const rel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
      if (stringByRva.has(rel)) lastStr = stringByRva.get(rel);
      if (fieldByAddr.has(rel)) {
        initFieldAddr = rel;
        lastFieldAddr = rel;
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
            if (fieldByAddr.has(rel)) {
              lastFieldAddr = rel;
              initFieldAddr = rel;
            }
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
        // mov rax, [rip+field]
        if (
          (dest === Register.RAX || dest === Register.EAX) &&
          instr.op1Kind === OpKind.Memory &&
          instr.isIpRelMemoryOperand
        ) {
          const rel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
          if (fieldByAddr.has(rel)) {
            lastFieldAddr = rel;
            initFieldAddr = rel;
          }
        }
      }
    }

    if (mnem === Mnemonic.Call && instr.op0Kind === OpKind.NearBranch64) {
      const t = instr.nearBranchTarget;
      if (t === CTOR) {
        current = {};
        liveArray = null;
        live2d = null;
        initFieldAddr = null;
      } else if (t === ARRAY_NEW) {
        liveArray = { length: lastEdx, values: [] };
        live2d = null;
      } else if (t === ARRAY_CREATE) {
        const dims = pendingDims.slice(-2);
        live2d = { dims, values: new Map(), field: lastFieldAddr };
        liveArray = null;
      } else if (t === STELEM) {
        if (liveArray) liveArray.values[lastEdx] = lastR8 | 0;
      } else if (t === ARRAY2_SET) {
        // (rcx=array, edx=i0, r8=i1, r9=value)
        if (live2d) live2d.values.set(lastEdx + ',' + lastR8, lastR9 | 0);
      } else if (t === INIT_ARRAY) {
        if (live2d && live2d.dims.length === 2) {
          const [d0, d1] = live2d.dims;
          const n = d0 * d1;
          const blob = lastFieldAddr != null ? readInitBlob(lastFieldAddr, n * 4) : null;
          if (blob && blob.length >= n * 4) {
            for (let i = 0; i < d0; i++) {
              for (let j = 0; j < d1; j++) {
                const v = blob.readInt32LE((i * d1 + j) * 4);
                live2d.values.set(i + ',' + j, v);
              }
            }
          }
        } else if (liveArray && initFieldAddr != null) {
          // leave as-is; 1D init rarely used here
        }
      } else if (meta.setters.has(t)) {
        applySetter(meta.setters.get(t));
      } else if (t === DICT_ADD) {
        if (current && current.id != null) rows.push(current);
        current = null;
        liveArray = null;
        live2d = null;
      }
    }
  }
  return rows;
}

const rows = extract();
const withLeg = rows.filter((r) => (r.legendAffixArr || []).some((x) => x));
const sample = rows.find((r) => r.id === 61402);
const sample2 = rows.find((r) => r.id === 11401);
console.log({
  total: rows.length,
  withLeg: withLeg.length,
  sample61402: sample && {
    name: sample._name,
    legendAffixArr: sample.legendAffixArr,
    dims: sample._legendAffixArrDims,
    baseAffix: sample.baseAffix,
  },
  sample11401: sample2 && {
    name: sample2._name,
    legendAffixArr: sample2.legendAffixArr,
    dims: sample2._legendAffixArrDims,
  },
  samples: withLeg.slice(0, 8).map((r) => ({
    id: r.id,
    name: r._name,
    arr: r.legendAffixArr,
    dims: r._legendAffixArrDims,
  })),
});

// merge into existing TEquip.json preserving other fields if needed
const prevPath = path.join(OUT, 'TEquip.json');
const prev = JSON.parse(fs.readFileSync(prevPath, 'utf8'));
const byId = new Map(rows.map((r) => [r.id, r]));
let updated = 0;
for (const e of prev) {
  const n = byId.get(e.id);
  if (!n) continue;
  if (n.legendAffixArr && n.legendAffixArr.length) {
    e.legendAffixArr = n.legendAffixArr;
    e._legendAffixArrDims = n._legendAffixArrDims;
    updated++;
  }
  if (n.mainAttrRateArr && n.mainAttrRateArr.length) e.mainAttrRateArr = n.mainAttrRateArr;
  if (n.needAttrArr && n.needAttrArr.length) e.needAttrArr = n.needAttrArr;
}
fs.writeFileSync(prevPath, JSON.stringify(prev));
console.log('updated legendAffixArr on', updated, 'equips');
fs.writeFileSync(path.join(OUT, 'TEquip.legend-extract.json'), JSON.stringify(rows.filter((r) => (r.legendAffixArr || []).length)));
