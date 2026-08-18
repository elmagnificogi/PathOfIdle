const fs = require('fs');
const path = require('path');
const {
  Decoder,
  DecoderOptions,
  Mnemonic,
  OpKind,
  Register,
} = require('iced-x86');

const ROOT = 'D:/Steam/steamapps/common/PathOfIdle';
const OUT = path.join(ROOT, 'AffixDB/extracted');
fs.mkdirSync(OUT, { recursive: true });

const dll = fs.readFileSync(path.join(ROOT, 'GameAssembly.dll'));
const dumpCs = fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/dump.cs'), 'utf8');
const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/script.json'), 'utf8'));
const IMAGE_BASE = 0x180000000n;
const IL2CPP_DELTA = 0x1600;
const OBJECT_NEW = 0x1802efcc0n;
const ARRAY_NEW = 0x180382d80n;
const STELEM = 0x180003630n;
const CTOR = 0x1803facd0n;

const stringByRva = new Map();
for (const s of script.ScriptString) stringByRva.set(s.Address, s.Value);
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

function parseClass(dump, className) {
  const re = new RegExp(`public class ${className} //([\\s\\S]*?)\\n// Namespace:`);
  const m = dump.match(re);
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

function bitsToFloat(n) {
  const buf = Buffer.alloc(4);
  buf.writeInt32LE(n | 0, 0);
  return +buf.readFloatLE(0).toFixed(6);
}

function vaToOff(va) {
  const rva = Number(va - IMAGE_BASE);
  const sections = [
    { va: 0x1000, raw: 0x400, size: 0x3e0600 },
    { va: 0x3e2000, raw: 0x3e0a00, size: 0x2f0e800 },
    { va: 0x32f1000, raw: 0x32ef200, size: 0x99ea00 },
    { va: 0x3c90000, raw: 0x3c8dc00, size: 0x30c200 },
  ];
  for (const s of sections) {
    if (rva >= s.va && rva < s.va + s.size) return s.raw + (rva - s.va);
  }
  return -1;
}

function readFloats(rva, count) {
  const off = vaToOff(IMAGE_BASE + BigInt(rva));
  if (off < 0) return [];
  const out = [];
  for (let i = 0; i < count; i++) out.push(+dll.readFloatLE(off + i * 4).toFixed(6));
  return out;
}

function readInts(rva, count) {
  const off = vaToOff(IMAGE_BASE + BigInt(rva));
  if (off < 0) return [];
  const out = [];
  for (let i = 0; i < count; i++) out.push(dll.readInt32LE(off + i * 4));
  return out;
}

function extract(typeName) {
  const meta = parseClass(dumpCs, typeName);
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
  let lastRdxStack = false;
  let pendingArrayLen = 0;
  let liveArray = null;
  let lastCall = 0n;

  function emit() {
    if (current && Object.keys(current).length) rows.push(current);
    current = {};
    liveArray = null;
  }

  function applySetter(info) {
    if (!current) current = {};
    const fname = info.field ? info.field.name : info.name;
    const ftype = info.field ? info.field.type : '';
    if (ftype.includes('[]') || ftype.includes('[,]') || ftype.includes('[,]')) {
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
    if (ftype === 'float') {
      current[fname] = bitsToFloat(lastEdx);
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
            lastEdx = 0;
            lastRdxRel = null;
          } else if (isImm(instr.op1Kind)) {
            lastEdx = imm32(instr);
            lastRdxRel = null;
          } else if (instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
            lastRdxRel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
            lastEdx = 0;
          } else if (instr.op1Kind === OpKind.Memory) {
            lastRdxStack = true;
          }
        }
        if (dest === Register.R8D || dest === Register.R8) {
          if (mnem === Mnemonic.Xor && instr.op1Kind === OpKind.Register) lastR8 = 0;
          else if (isImm(instr.op1Kind)) lastR8 = imm32(instr);
        }
      }
    }

    if (mnem === Mnemonic.Lea && instr.op0Kind === OpKind.Register && instr.isIpRelMemoryOperand) {
      if (instr.op0Register === Register.RDX) lastRdxRel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
    }

    if (mnem === Mnemonic.Call && instr.op0Kind === OpKind.NearBranch64) {
      const t = instr.nearBranchTarget;
      lastCall = t;
      if (t === OBJECT_NEW) {
        // next ctor decides if this is a row
      } else if (t === CTOR) {
        emit();
      } else if (t === ARRAY_NEW) {
        liveArray = { length: lastEdx, values: [] };
        pendingArrayLen = lastEdx;
      } else if (t === STELEM) {
        if (liveArray) liveArray.values[lastEdx] = lastR8 | 0;
      } else if (meta.setters.has(t)) {
        applySetter(meta.setters.get(t));
      } else if (liveArray && lastRdxRel != null) {
        const f32 = readFloats(lastRdxRel, Math.max(liveArray.length || 4, 4));
        if (f32.length && Number.isFinite(f32[0])) liveArray.values = f32.slice(0, liveArray.length || f32.length);
      }
    }
  }
  emit();
  if (rows.length && Object.keys(rows[0]).length === 0) rows.shift();
  return { typeName, rva, size, count: rows.length, rows, setterCount: meta.setters.size };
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

const targets = process.argv.slice(2).length
  ? process.argv.slice(2)
  : [
  'TAffixQuality',
  'TEquipPart',
  'TSkillTag',
  'TSkillType',
  'TKeyword',
  'TAffix',
  'TAttr',
  'TSkill',
  'TSkillExplain',
  'TSkillInfo',
  'TSkillLevel',
  'TEquipQuality',
  'TEquipSets',
  'TEquipSetsEffect',
  'TRuneAffix',
  'TTalent',
  'THeroJob',
  'TEquip',
  'TLanguage_MultiLang',
];

const summary = {};
for (const t of targets) {
  console.log('extracting', t);
  const started = Date.now();
  try {
    const result = extract(t);
    fs.writeFileSync(path.join(OUT, t + '.json'), JSON.stringify(result.rows));
    summary[t] = { count: result.count, setters: result.setterCount, ms: Date.now() - started };
    console.log('  ->', result.count, 'setters', result.setterCount, 'ms', Date.now() - started, 'sample', JSON.stringify(result.rows[0]));
  } catch (e) {
    console.log('  FAIL', e.message);
    summary[t] = { error: e.message };
  }
}
fs.writeFileSync(path.join(OUT, '_summary.json'), JSON.stringify(summary, null, 2));
console.log('done');
