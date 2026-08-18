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
const OBJECT_NEW = 0x1802efcc0n;
const ARRAY_NEW = 0x180382d80n;
const STELEM = 0x180003630n;
const CTOR = 0x1803facd0n;
const INIT_ARRAY = 0x1822a1870n;

const stringByRva = new Map(script.ScriptString.map((s) => [s.Address, s.Value]));
const resolveStr = require('./meta-string').makeResolver(dll, script);
const methods = script.ScriptMethod;
const addrs = methods.map((m) => m.Address).sort((a, b) => a - b);
function methodSize(addr) {
  const i = addrs.indexOf(addr);
  return i >= 0 && i < addrs.length - 1 ? addrs[i + 1] - addr : 0;
}
function methodAddr(name) {
  const m = methods.find((x) => x.Name === name);
  if (!m) throw new Error('missing ' + name);
  return m.Address;
}

function parseClass(className) {
  const re = new RegExp(`public class ${className} //([\\s\\S]*?)\\n// Namespace:`);
  const m = dumpCs.match(re);
  if (!m) throw new Error('class not found ' + className);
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
    const va = IMAGE_BASE + BigInt(rva);
    const name = sm[2];
    const field = fields.find((f) => f.name === name || f.name === '_' + name);
    setters.set(va, { name, field });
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

function extract(typeName) {
  const meta = parseClass(typeName);
  const rva = methodAddr(typeName + '$$create');
  const size = methodSize(rva);
  const bytes = Uint8Array.from(dll.slice(rva - IL2CPP_DELTA, rva - IL2CPP_DELTA + size));
  const decoder = new Decoder(64, bytes, DecoderOptions.None);
  decoder.ip = IMAGE_BASE + BigInt(rva);

  const rows = [];
  let current = null;
  let lastEdx = 0;
  let lastR8 = 0;
  let lastRdxRel = null;
  let liveArray = null;
  let pendingNew = false;
  let rowDepth = 0;

  function pushRow() {
    if (current && Object.keys(current).length) rows.push(current);
    current = null;
  }

  function applySetter(info) {
    if (!current) current = {};
    const fname = info.field ? info.field.name : info.name;
    const ftype = info.field ? info.field.type : '';
    if (ftype.includes('[') ) {
      current[fname] = liveArray ? liveArray.values.slice() : [];
      liveArray = null;
      return;
    }
    if (ftype === 'string') {
      current[fname] = lastRdxRel != null ? resolveStr(lastRdxRel) : null;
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

    if (mnem === Mnemonic.Mov || mnem === Mnemonic.Xor) {
      if (instr.op0Kind === OpKind.Register) {
        const dest = instr.op0Register;
        if (dest === Register.EDX || dest === Register.RDX || dest === Register.DX || dest === Register.DL) {
          if (mnem === Mnemonic.Xor && instr.op1Kind === OpKind.Register && instr.op1Register === dest) {
            lastEdx = 0; lastRdxRel = null;
          } else if (isImm(instr.op1Kind)) {
            lastEdx = imm32(instr); lastRdxRel = null;
          } else if (instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
            lastRdxRel = Number(instr.ipRelMemoryAddress - IMAGE_BASE); lastEdx = 0;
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
      if (t === OBJECT_NEW) {
        pendingNew = true;
      } else if (t === CTOR) {
        // Only treat as row ctor when we just allocated and pendingNew was consumed into a "row" path.
        // Heuristic: if we have a live current with fields and we see another ctor, flush first.
        // Actual pattern: Dictionary ctor uses different address; T* uses CTOR.
        if (pendingNew) {
          // ctor right after new without mov to rbx - still a new object
          pendingNew = false;
          pushRow();
          current = {};
          rowDepth++;
        } else if (!current) {
          current = {};
        }
      } else if (t === ARRAY_NEW) {
        liveArray = { length: lastEdx, values: [] };
        pendingNew = false;
      } else if (t === STELEM) {
        if (liveArray) liveArray.values[lastEdx] = lastR8 | 0;
      } else if (meta.setters.has(t)) {
        if (!current) current = {};
        applySetter(meta.setters.get(t));
        pendingNew = false;
      } else if (t === INIT_ARRAY && liveArray && lastRdxRel != null) {
        // leave empty; handled poorly without field RVA
      }
    }

    // Dictionary.Add pattern: mov edx, key / mov r8, obj / call Add — flush happens on next ctor
  }
  pushRow();
  return rows.filter((r) => Object.keys(r).length);
}

// Better extract: flush on Dictionary.Add by watching call targets after setters
function extractV3(typeName) {
  const meta = parseClass(typeName);
  const rva = methodAddr(typeName + '$$create');
  const size = methodSize(rva);
  const bytes = Uint8Array.from(dll.slice(rva - IL2CPP_DELTA, rva - IL2CPP_DELTA + size));
  const decoder = new Decoder(64, bytes, DecoderOptions.None);
  decoder.ip = IMAGE_BASE + BigInt(rva);

  // discover Dict.Add by frequency among calls that aren't known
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
  const known = new Set([OBJECT_NEW, ARRAY_NEW, STELEM, CTOR, INIT_ARRAY, ...meta.setters.keys()]);
  // also skip class_init 0x180383950 and nullcheck 0x180003610
  known.add(0x180383980n);
  known.add(0x180003610n);
  known.add(0x180382d00n);
  known.add(0x180382d80n);
  const candidates = [...callFreq.entries()]
    .filter(([t, c]) => c >= 10 && !known.has(t))
    .sort((a, b) => b[1] - a[1]);
  const DICT_ADD = candidates[0] ? candidates[0][0] : 0n;
  console.log(typeName, 'DICT_ADD?', DICT_ADD.toString(16), 'freq', candidates[0] && candidates[0][1], 'top', candidates.slice(0, 3).map(([t, c]) => t.toString(16) + ':' + c));

  const rows = [];
  let current = null;
  let lastEdx = 0;
  let lastR8 = 0;
  let lastRdxRel = null;
  let liveArray = null;

  function applySetter(info) {
    if (!current) current = {};
    const fname = info.field ? info.field.name : info.name;
    const ftype = info.field ? info.field.type : '';
    if (ftype.includes('[')) {
      current[fname] = liveArray ? liveArray.values.slice() : [];
      liveArray = null;
      return;
    }
    if (ftype === 'string') {
      current[fname] = lastRdxRel != null ? resolveStr(lastRdxRel) : null;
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

    if (mnem === Mnemonic.Mov || mnem === Mnemonic.Xor) {
      if (instr.op0Kind === OpKind.Register) {
        const dest = instr.op0Register;
        if (dest === Register.EDX || dest === Register.RDX || dest === Register.DX || dest === Register.DL) {
          if (mnem === Mnemonic.Xor && instr.op1Kind === OpKind.Register && instr.op1Register === dest) {
            lastEdx = 0; lastRdxRel = null;
          } else if (isImm(instr.op1Kind)) {
            lastEdx = imm32(instr); lastRdxRel = null;
          } else if (instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
            lastRdxRel = Number(instr.ipRelMemoryAddress - IMAGE_BASE); lastEdx = 0;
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
      } else if (t === ARRAY_NEW) {
        liveArray = { length: lastEdx, values: [] };
      } else if (t === STELEM) {
        if (liveArray) liveArray.values[lastEdx] = lastR8 | 0;
      } else if (meta.setters.has(t)) {
        applySetter(meta.setters.get(t));
      } else if (DICT_ADD && t === DICT_ADD) {
        if (current && Object.keys(current).length) rows.push(current);
        current = null;
        liveArray = null;
      }
    }
  }
  if (current && Object.keys(current).length) rows.push(current);
  return rows;
}

const targets = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ['TSkillExplain', 'TSkillInfo', 'TSkill', 'TAbility', 'TKeyword'];
for (const t of targets) {
  console.log('extracting', t);
  const rows = extractV3(t);
  fs.writeFileSync(path.join(OUT, t + '.json'), JSON.stringify(rows));
  console.log(' ->', rows.length, 'sample', JSON.stringify(rows[0]));
  console.log('    sample2', JSON.stringify(rows[1]));
  console.log('    with id', rows.filter((r) => r.id != null).length);
}
