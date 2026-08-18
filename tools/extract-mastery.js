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
const OBJECT_CTOR = 0x1803e4ca0n;
const DICT_ADDS = new Set([0x180004d90n, 0x181a5e850n]);

const pe = dll.readUInt32LE(0x3C);
const numSections = dll.readUInt16LE(pe + 6);
const sizeOpt = dll.readUInt16LE(pe + 20);
const sectionStart = pe + 24 + sizeOpt;
const imageBase = dll.readBigUInt64LE(pe + 24 + 24);
const sections = [];
for (let i = 0; i < numSections; i++) {
  const o = sectionStart + i * 40;
  sections.push({
    va: dll.readUInt32LE(o + 12),
    vsize: dll.readUInt32LE(o + 8),
    rawSize: dll.readUInt32LE(o + 16),
    rawPtr: dll.readUInt32LE(o + 20),
  });
}
function vaOff(va) {
  const rva = Number(va - imageBase);
  for (const s of sections) {
    if (rva >= s.va && rva < s.va + Math.max(s.vsize, s.rawSize)) {
      return s.rawPtr + (rva - s.va);
    }
  }
  return -1;
}
function readPtr(va) {
  const off = vaOff(va);
  if (off < 0) return 0n;
  return dll.readBigUInt64LE(off);
}

const stringByRva = new Map(script.ScriptString.map((s) => [s.Address, s.Value]));
const resolveStr = require('./meta-string').makeResolver(dll, script);
const initHelper = require('./meta-init').makeInitHelper(dll, meta);
const slOff = meta.readInt32LE(8);
const slSize = meta.readInt32LE(12);
const slDataOff = meta.readInt32LE(16);
const slCount = slSize / 8;
function readLiteral(index) {
  if (index < 0 || index >= slCount) return null;
  const rec = slOff + index * 8;
  const length = meta.readUInt32LE(rec);
  const dataIndex = meta.readUInt32LE(rec + 4);
  if (length > 200) return null;
  return meta.slice(slDataOff + dataIndex, slDataOff + dataIndex + length).toString('utf8');
}
function stringFromTokenSlot(va) {
  const tok = Number(readPtr(va) & 0xffffffffn);
  if (!tok) return null;
  const usage = (tok >>> 29) & 7;
  const idx = (tok & 0x1fffffff) >>> 1;
  if (usage === 5) return readLiteral(idx);
  return readLiteral(tok & 0x1fffffff) || readLiteral(idx);
}

const fieldByAddr = new Map(
  (script.ScriptMetadata || [])
    .filter((x) => x.Name && x.Name.startsWith('Field$<PrivateImplementationDetails>'))
    .map((x) => [x.Address, { ...x, hash: x.Name.split('.').pop().toLowerCase() }]),
);
const methods = script.ScriptMethod;
const addrs = methods.map((m) => m.Address).sort((a, b) => a - b);
const dumpRvas = [];
{
  const re = /\/\/ RVA: (0x[0-9A-Fa-f]+) Offset:/g;
  let dm;
  while ((dm = re.exec(dumpCs))) dumpRvas.push(parseInt(dm[1], 16));
  dumpRvas.sort((a, b) => a - b);
}
function methodSize(addr) {
  const nextDump = dumpRvas.find((a) => a > addr);
  return nextDump ? nextDump - addr : 0x10000;
}
function methodAddr(name) {
  const className = name.replace(/\$\$.*$/, '');
  const bodyMatch = dumpCs.match(new RegExp(`public class ${className} //([\\s\\S]*?)\\n// Namespace:`));
  let dumpRva = 0;
  if (bodyMatch) {
    const found = [...bodyMatch[1].matchAll(/\/\/ RVA: (0x[0-9A-Fa-f]+)[^\n]*\n\s*public static Dictionary[^)]* create\(/g)];
    if (found.length) dumpRva = parseInt(found[found.length - 1][1], 16);
  }
  const m = methods.find((x) => x.Name === name);
  const scriptRva = m ? m.Address : 0;
  if (dumpRva && (!scriptRva || Math.abs(dumpRva - scriptRva) < 0x20000)) {
    return dumpRva;
  }
  if (dumpRva && !scriptRva) return dumpRva;
  if (!scriptRva) throw new Error('missing ' + name);
  return scriptRva;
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
  return { fields, setters };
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

function extract(typeName) {
  const metaCls = parseClass(typeName);
  const rva = methodAddr(typeName + '$$create');
  const size = methodSize(rva);
  const bytes = Uint8Array.from(dll.slice(rva - IL2CPP_DELTA, rva - IL2CPP_DELTA + size));
  const decoder = new Decoder(64, bytes, DecoderOptions.None);
  decoder.ip = IMAGE_BASE + BigInt(rva);
  const fieldByOff = new Map(metaCls.fields.map((f) => [f.offset, f]));
  const rows = [];
  const needed = [];
  let current = null;
  let lastEdx = 0;
  let lastR8 = 0;
  let lastR9 = 0;
  let lastRdxVa = 0n;
  let liveArray = null;
  let live2d = null;
  let pendingDims = [];
  let lastFieldAddr = null;
  let lastFieldToken = 0;

  function isObjMem(instr) {
    if (instr.op0Kind !== OpKind.Memory || instr.isIpRelMemoryOperand) return false;
    const b = instr.memoryBase;
    return b !== Register.RSP && b !== Register.ESP && b !== Register.RBP && b !== Register.EBP;
  }
  function applyArrayField(offset) {
    const field = fieldByOff.get(offset);
    if (!field || !field.type.includes('[')) return false;
    applySetter({ name: field.name, field });
    return true;
  }

  function push() {
    if (current && Object.keys(current).length) rows.push(current);
    current = null;
    liveArray = null;
    live2d = null;
  }
  function applySetter(info) {
    if (!current) current = {};
    const fname = info.field ? info.field.name : info.name;
    const ftype = info.field ? info.field.type : '';
    if (ftype === 'int[,]' || ftype === 'float[,]') {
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
      if (live2d && !live2d.values.size && live2d.pendingInit) {
        current['_' + fname + 'Init'] = live2d.pendingInit;
        needed.push(live2d.pendingInit);
      }
      live2d = null;
      liveArray = null;
      return;
    }
    if (ftype.includes('[')) {
      current[fname] = liveArray ? liveArray.values.filter((v) => v != null) : [];
      liveArray = null;
      return;
    }
    if (ftype === 'string') {
      const rel = lastRdxVa ? Number(lastRdxVa - IMAGE_BASE) : null;
      const tok = lastRdxVa ? stringFromTokenSlot(lastRdxVa) : null;
      current[fname] = tok || (rel != null ? resolveStr(rel) : null);
      return;
    }
    current[fname] = lastEdx | 0;
  }
  function applyDirect(offset, value, isPtrVa) {
    const field = fieldByOff.get(offset);
    if (!field) return false;
    if (!current) current = {};
    if (field.name === 'id' && current.id != null && current.id !== value && !isPtrVa) {
      push();
      current = {};
    }
    if (field.type === 'string') {
      if (isPtrVa) current[field.name] = stringFromTokenSlot(isPtrVa) || resolveStr(Number(isPtrVa - IMAGE_BASE)) || current[field.name];
      return true;
    }
    if (field.type.includes('[')) return false;
    if (field.type === 'float') {
      const buf = Buffer.alloc(4);
      buf.writeUInt32LE(value >>> 0, 0);
      current[field.name] = buf.readFloatLE(0);
      return true;
    }
    current[field.name] = value | 0;
    return true;
  }

  while (decoder.canDecode && decoder.ip < IMAGE_BASE + BigInt(rva + size)) {
    const instr = decoder.decode();
    if (instr.isInvalid) continue;
    const mnem = instr.mnemonic;

    if (mnem === Mnemonic.Mov && instr.op0Kind === OpKind.Memory && isImm(instr.op1Kind)) {
      const v = imm32(instr);
      const disp = Number(instr.memoryDisplacement);
      if (isObjMem(instr)) {
        applyDirect(disp, v, 0n);
      } else if (v >= 1 && v <= 64) {
        pendingDims.push(v);
        if (pendingDims.length > 8) pendingDims.shift();
      }
    }
    if (mnem === Mnemonic.Mov && instr.op0Kind === OpKind.Memory && instr.op1Kind === OpKind.Register) {
      if (isObjMem(instr)) {
        const disp = Number(instr.memoryDisplacement);
        const src = instr.op1Register;
        const field = fieldByOff.get(disp);
        if (field && field.type.includes('[')) {
          applyArrayField(disp);
        } else if (src === Register.RDX || src === Register.EDX) {
          applyDirect(disp, lastEdx, lastRdxVa);
        }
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
            lastRdxVa = 0n;
          } else if (isImm(instr.op1Kind)) {
            lastEdx = imm32(instr);
            lastRdxVa = 0n;
          } else if (instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
            lastRdxVa = instr.ipRelMemoryAddress;
            lastEdx = 0;
            const rel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
            if (fieldByAddr.has(rel)) lastFieldAddr = rel;
          }
        }
        if (dest === Register.R8D || dest === Register.R8) {
          if (isImm(instr.op1Kind)) lastR8 = imm32(instr);
          else if (instr.op1Kind === OpKind.Register && (instr.op1Register === Register.EDX || instr.op1Register === Register.RDX)) {
            lastR8 = lastEdx;
          }
        }
        if (dest === Register.R9D || dest === Register.R9) {
          if (isImm(instr.op1Kind)) lastR9 = imm32(instr);
          else if (instr.op1Kind === OpKind.Register && (instr.op1Register === Register.EDX || instr.op1Register === Register.RDX)) {
            lastR9 = lastEdx;
          }
        }
        if ((dest === Register.RAX || dest === Register.EAX) && instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
          const rel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
          if (fieldByAddr.has(rel)) lastFieldAddr = rel;
        }
      }
    }

    if (mnem === Mnemonic.Call && instr.op0Kind === OpKind.NearBranch64) {
      const t = instr.nearBranchTarget;
      if (t === CTOR) {
        push();
        current = {};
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
        if (tok || hash) {
          if (current) {
            const dimKeys = Object.keys(current).filter((k) => k.endsWith('Dims') && Array.isArray(current[k]) && current[k][0] && current[k][1]);
            const k = dimKeys[dimKeys.length - 1];
            if (k) {
              const d0 = current[k][0] | 0;
              const d1 = current[k][1] | 0;
              const base = k.replace(/^_/, '').replace(/Dims$/, '');
              const pending = { token: tok, hash, dims: [d0, d1], byteLen: d0 * d1 * 4 };
              current['_' + base + 'Init'] = pending;
              needed.push(pending);
            }
          }
          if (live2d) {
            const [d0, d1] = live2d.dims;
            live2d.pendingInit = {
              token: tok,
              hash,
              dims: [d0, d1],
              byteLen: d0 * d1 * 4,
            };
          }
        }
      } else if (metaCls.setters.has(t)) {
        applySetter(metaCls.setters.get(t));
      } else if (DICT_ADDS.has(t)) {
        if (current && current.id == null) current.id = lastEdx | 0;
        push();
      }
    }
  }
  push();
  return { rows, needed };
}

function resolveInits(rows, fieldName) {
  const inits = rows.map((r) => r['_' + fieldName + 'Init']).filter(Boolean);
  if (!inits.length) return 0;
  let n = 0;
  for (const r of rows) {
    const init = r['_' + fieldName + 'Init'];
    if (!init) continue;
    const hit = init.token
      ? initHelper.resolveToken(init.token, init.byteLen)
      : initHelper.findBlob(init.hash, init.byteLen);
    if (!hit) continue;
    r[fieldName] = hit.ints;
    n++;
  }
  return n;
}

for (const t of ['TMastery', 'TTalent', 'TVersion', 'TEquipSets', 'TEquipSetsEffect']) {
  const rva = methodAddr(t + '$$create');
  console.log('extracting', t, 'rva=0x' + rva.toString(16), 'size', methodSize(rva));
  const { rows, needed } = extract(t);
  let n1 = 0;
  let n2 = 0;
  if (t === 'TMastery') {
    n1 = resolveInits(rows, 'affixArr');
    n2 = resolveInits(rows, 'explainArr');
  }
  const named = rows.filter((r) => r._name || r.name).length;
  fs.writeFileSync(path.join(OUT, t + '.json'), JSON.stringify(rows));
  console.log(' ->', rows.length, 'named', named, 'init', needed.length, 'affix', n1, 'explain', n2);
  console.log('    sample', JSON.stringify(rows.find((r) => r.id) || rows[0]));
}
