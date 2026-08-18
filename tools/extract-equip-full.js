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
const OBJECT_NEW = 0x1802efc90n;
const ARRAY_NEW = 0x180382d50n;
const STELEM_REF = 0x180003630n; // may be stelem.i4 different
const CTOR = 0x1803facd0n;
const INIT_ARRAY = 0x18229d8d0n;

const stringByRva = new Map(script.ScriptString.map((s) => [s.Address, s.Value]));
const fieldByRva = new Map();
for (const m of script.ScriptMetadata) {
  if (m.Name && m.Name.startsWith('Field$<PrivateImplementationDetails>')) {
    fieldByRva.set(m.Address, m);
  }
}

const methods = script.ScriptMethod;
const addrs = methods.map((m) => m.Address).sort((a, b) => a - b);
function methodSize(addr) {
  const i = addrs.indexOf(addr);
  return i >= 0 && i < addrs.length - 1 ? addrs[i + 1] - addr : 0;
}

function parseClass(className) {
  const re = new RegExp(`public class ${className} //([\\s\\S]*?)\\n// Namespace:`);
  const m = dumpCs.match(re);
  const body = m[1];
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
    const rva = parseInt(sm[1], 16);
    const name = sm[2];
    const field = fields.find((f) => f.name === name || f.name === '_' + name);
    setters.set(IMAGE_BASE + BigInt(rva), { name, field });
  }
  return { fields, setters };
}

function isImm(kind) {
  return kind >= OpKind.Immediate8 && kind <= OpKind.Immediate32to64;
}
function imm32(instr) {
  if (instr.op1Kind === OpKind.Immediate8 || instr.op1Kind === OpKind.Immediate8to32 || instr.op1Kind === OpKind.Immediate8to64) {
    return instr.immediate8;
  }
  return instr.immediate32 | 0;
}

function readInt32ArrayFromRva(rva, byteLen) {
  // ScriptMetadata Address appears to be raw file offset or RVA — try both
  const candidates = [rva, rva - IL2CPP_DELTA, rva > 0x180000000 ? Number(BigInt(rva) - IMAGE_BASE) : rva];
  for (const off of candidates) {
    if (off < 0 || off + 4 > dll.length) continue;
    // Heuristic: read up to byteLen/4 ints, or until we have a reasonable list
    const max = Math.min(64, Math.floor((dll.length - off) / 4));
    const vals = [];
    for (let i = 0; i < max; i++) {
      vals.push(dll.readInt32LE(off + i * 4));
    }
    return { off, vals };
  }
  return null;
}

function extractEquip() {
  const meta = parseClass('TEquip');
  const rva = methods.find((x) => x.Name === 'TEquip' + '$$create').Address;
  const size = methodSize(rva);
  const bytes = Uint8Array.from(dll.slice(rva - IL2CPP_DELTA, rva - IL2CPP_DELTA + size));
  const decoder = new Decoder(64, bytes, DecoderOptions.None);
  decoder.ip = IMAGE_BASE + BigInt(rva);

  // discover dict set_Item
  const callFreq = new Map();
  {
    const d2 = new Decoder(64, bytes, DecoderOptions.None);
    d2.ip = IMAGE_BASE + BigInt(rva);
    while (d2.canDecode && d2.ip < IMAGE_BASE + BigInt(rva + size)) {
      const ins = d2.decode();
      if (ins.mnemonic === Mnemonic.Call && ins.op0Kind === OpKind.NearBranch64) {
        const t = ins.nearBranchTarget;
        callFreq.set(t, (callFreq.get(t) || 0) + 1);
      }
    }
  }
  const known = new Set([OBJECT_NEW, ARRAY_NEW, CTOR, INIT_ARRAY, ...meta.setters.keys()]);
  known.add(0x180383950n);
  known.add(0x180003610n);
  known.add(0x180003630n);
  const candidates = [...callFreq.entries()].filter(([t, c]) => c >= 50 && !known.has(t)).sort((a, b) => b[1] - a[1]);
  const DICT_ADD = candidates[0][0];
  console.log('DICT_ADD', DICT_ADD.toString(16), 'freq', candidates[0][1], 'top', candidates.slice(0, 5).map(([t, c]) => t.toString(16) + ':' + c));

  // find stelem helpers
  const stelemAddrs = new Set(
    [...callFreq.entries()]
      .filter(([t, c]) => c >= 100 && !known.has(t) && t !== DICT_ADD)
      .slice(0, 10)
      .map(([t]) => t),
  );
  // also classic stelem
  stelemAddrs.add(0x180003630n);

  const rows = [];
  let current = null;
  let lastEdx = 0;
  let lastR8 = 0;
  let lastRdxRel = null;
  let lastStr = null;
  let liveArray = null;
  let pendingInitField = null;

  function applySetter(info) {
    if (!current) current = {};
    const fname = info.field ? info.field.name : info.name;
    const ftype = info.field ? info.field.type : '';
    if (ftype.includes('[')) {
      if (pendingInitField && pendingInitField.length) {
        current[fname] = pendingInitField.slice();
        pendingInitField = null;
      } else {
        current[fname] = liveArray ? liveArray.values.filter((v) => v != null) : [];
      }
      liveArray = null;
      return;
    }
    if (ftype === 'string') {
      current[fname] = lastStr != null ? lastStr : (lastRdxRel != null ? stringByRva.get(lastRdxRel) ?? null : null);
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

    if (mnem === Mnemonic.Lea && instr.op0Kind === OpKind.Register && instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
      const rel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
      if (stringByRva.has(rel)) {
        lastStr = stringByRva.get(rel);
        lastRdxRel = rel;
      }
      // field handle for InitializeArray often lea rdx, [rip+field]
      if (fieldByRva.has(rel) || fieldByRva.has(Number(instr.ipRelMemoryAddress))) {
        pendingInitField = null;
        const addr = fieldByRva.has(rel) ? rel : Number(instr.ipRelMemoryAddress);
        // read a blob of ints; size unknown — will trim by array length later
        const blob = readInt32ArrayFromRva(addr, 256);
        if (blob) pendingInitField = blob.vals;
      }
    }

    if (mnem === Mnemonic.Mov || mnem === Mnemonic.Xor) {
      if (instr.op0Kind === OpKind.Register) {
        const dest = instr.op0Register;
        if (dest === Register.EDX || dest === Register.RDX || dest === Register.DX || dest === Register.DL) {
          if (mnem === Mnemonic.Xor && instr.op1Kind === OpKind.Register && instr.op1Register === dest) {
            lastEdx = 0; lastRdxRel = null; lastStr = null;
          } else if (isImm(instr.op1Kind)) {
            lastEdx = imm32(instr); lastRdxRel = null; lastStr = null;
          } else if (instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
            lastRdxRel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
            lastStr = stringByRva.get(lastRdxRel) ?? null;
            lastEdx = 0;
          }
        }
        if (dest === Register.R8D || dest === Register.R8) {
          if (mnem === Mnemonic.Xor && instr.op1Kind === OpKind.Register) lastR8 = 0;
          else if (isImm(instr.op1Kind)) lastR8 = imm32(instr);
        }
      }
    }

    if (mnem === Mnemonic.Call && instr.op0Kind === OpKind.NearBranch64) {
      const t = instr.nearBranchTarget;
      if (t === CTOR) {
        current = {};
        liveArray = null;
        pendingInitField = null;
      } else if (t === ARRAY_NEW) {
        liveArray = { length: lastEdx, values: [] };
      } else if (stelemAddrs.has(t)) {
        if (liveArray) liveArray.values[lastEdx] = lastR8 | 0;
      } else if (t === INIT_ARRAY) {
        // RuntimeHelpers.InitializeArray(array, fieldHandle)
        // pendingInitField should have been set by lea to field; trim to liveArray.length if known
        if (liveArray && pendingInitField) {
          liveArray.values = pendingInitField.slice(0, liveArray.length || pendingInitField.length);
        }
      } else if (meta.setters.has(t)) {
        applySetter(meta.setters.get(t));
      } else if (t === DICT_ADD) {
        if (current && Object.keys(current).length) rows.push(current);
        current = null;
        liveArray = null;
        pendingInitField = null;
      }
    }
  }
  if (current && Object.keys(current).length) rows.push(current);
  return rows;
}

const rows = extractEquip();
fs.writeFileSync(path.join(OUT, 'TEquip.json'), JSON.stringify(rows));
const withLeg = rows.filter((r) => (r.legendAffixArr || []).length);
const withBase = rows.filter((r) => (r.baseAffix || []).length);
const withUnique = rows.filter((r) => r.uniqueSkillAffix);
console.log({
  total: rows.length,
  withLeg: withLeg.length,
  withBase: withBase.length,
  withUnique: withUnique.length,
  sampleLeg: withLeg[0],
  sampleUnique: rows.find((r) => r.uniqueSkillAffix === 17091) || rows.find((r) => r._name && r._name.includes('流沙')),
  sample11401: rows.find((r) => r.id === 11401),
});
