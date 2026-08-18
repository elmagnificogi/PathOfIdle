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
const ARRAY_NEW = 0x180382d80n;
const STELEM = 0x180003630n;
const CTOR = 0x1803facd0n;
const INIT_ARRAY = 0x1822a1870n;
const DICT_ADD = 0x180004d90n; // Dictionary.set_Item frequency == row count

const stringByRva = new Map(script.ScriptString.map((s) => [s.Address, s.Value]));
const resolveStr = require('./meta-string').makeResolver(dll, script);
const initHelper = require('./meta-init').makeInitHelper(dll, fs.readFileSync(path.join(ROOT, 'PathOfIdle_Data/il2cpp_data/Metadata/global-metadata.dat')));
const fieldByAddr = new Map();
for (const m of script.ScriptMetadata) {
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
  if (instr.op1Kind === OpKind.Immediate8 || instr.op1Kind === OpKind.Immediate8to32 || instr.op1Kind === OpKind.Immediate8to64) {
    return instr.immediate8;
  }
  return instr.immediate32 | 0;
}

function readIntsAt(metaAddr, count) {
  // try as file offset and as RVA
  const tries = [metaAddr, metaAddr - IL2CPP_DELTA];
  for (const off of tries) {
    if (off < 0 || off + count * 4 > dll.length) continue;
    const out = [];
    for (let i = 0; i < count; i++) out.push(dll.readInt32LE(off + i * 4));
    // sanity: affix ids are usually 5-digit-ish, or small multipliers
    return out;
  }
  return [];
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
  let lastStr = null;
  let liveArray = null;
  let initFieldAddr = null;
  let lastFieldToken = 0;

  function applySetter(info) {
    if (!current) current = {};
    const fname = info.field ? info.field.name : info.name;
    const ftype = info.field ? info.field.type : '';
    if (ftype.includes('[')) {
      let vals = liveArray ? liveArray.values.filter((v) => v != null) : [];
      if ((!vals.length || vals.every((v) => v === 0)) && initFieldAddr != null && liveArray && liveArray.length) {
        vals = readIntsAt(initFieldAddr, liveArray.length);
      }
      // int[,] sometimes stored as flattened [a,b,c,...]
      current[fname] = vals;
      liveArray = null;
      initFieldAddr = null;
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

    if (mnem === Mnemonic.Lea && instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
      const rel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
      if (stringByRva.has(rel)) lastStr = resolveStr(rel);
      if (fieldByAddr.has(rel)) initFieldAddr = rel;
      if (fieldByAddr.has(Number(instr.ipRelMemoryAddress))) initFieldAddr = Number(instr.ipRelMemoryAddress);
      const tok = initHelper.tokenFromVa(instr.ipRelMemoryAddress);
      if (tok) lastFieldToken = tok;
    }
    if (mnem === Mnemonic.Mov && instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
      const tok = initHelper.tokenFromVa(instr.ipRelMemoryAddress);
      if (tok) lastFieldToken = tok;
    }

    if (mnem === Mnemonic.Mov || mnem === Mnemonic.Xor) {
      if (instr.op0Kind === OpKind.Register) {
        const dest = instr.op0Register;
        if (dest === Register.EDX || dest === Register.RDX || dest === Register.DX || dest === Register.DL) {
          if (mnem === Mnemonic.Xor && instr.op1Kind === OpKind.Register && instr.op1Register === dest) {
            lastEdx = 0; lastStr = null;
          } else if (isImm(instr.op1Kind)) {
            lastEdx = imm32(instr); lastStr = null;
          } else if (instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
            const rel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
            lastStr = resolveStr(rel);
            lastEdx = 0;
          }
        }
        if (dest === Register.R8D || dest === Register.R8) {
          if (mnem === Mnemonic.Xor && instr.op1Kind === OpKind.Register) lastR8 = 0;
          else if (isImm(instr.op1Kind)) lastR8 = imm32(instr);
          else if (instr.op1Kind === OpKind.Register && (instr.op1Register === Register.EDX || instr.op1Register === Register.RDX)) {
            lastR8 = lastEdx;
          }
        }
      }
    }

    if (mnem === Mnemonic.Call && instr.op0Kind === OpKind.NearBranch64) {
      const t = instr.nearBranchTarget;
      if (t === CTOR) {
        current = {};
        liveArray = null;
        initFieldAddr = null;
      } else if (t === ARRAY_NEW) {
        liveArray = { length: lastEdx, values: [] };
      } else if (t === STELEM) {
        if (liveArray) liveArray.values[lastEdx] = lastR8 | 0;
      } else if (t === INIT_ARRAY) {
        if (liveArray) {
          const n = liveArray.length || 32;
          if (lastFieldToken) {
            const hit = initHelper.resolveToken(lastFieldToken, n * 4);
            if (hit) liveArray.values = hit.ints.slice();
          } else if (initFieldAddr != null) {
            liveArray.values = readIntsAt(initFieldAddr, n);
          }
        }
      } else if (meta.setters.has(t)) {
        applySetter(meta.setters.get(t));
      } else if (t === DICT_ADD) {
        if (current && current.id != null) rows.push(current);
        current = null;
        liveArray = null;
        initFieldAddr = null;
      }
    }
  }
  return rows;
}

const rows = extract();
fs.writeFileSync(path.join(OUT, 'TEquip.json'), JSON.stringify(rows));
const withLeg = rows.filter((r) => (r.legendAffixArr || []).length);
console.log({
  total: rows.length,
  withName: rows.filter((r) => r._name).length,
  withLeg: withLeg.length,
  withBase: rows.filter((r) => (r.baseAffix || []).length).length,
  withUnique: rows.filter((r) => r.uniqueSkillAffix).length,
  sampleUnique: rows.find((r) => r.uniqueSkillAffix === 17091),
  sampleLeg: withLeg[0] || rows.find((r) => r.id === 11401),
  legNonEmpty: withLeg.slice(0, 3),
});
