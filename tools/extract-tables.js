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
const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/script.json'), 'utf8'));
const IMAGE_BASE = 0x180000000n;
const IL2CPP_DELTA = 0x1600;

const stringByRva = new Map();
for (const s of script.ScriptString) stringByRva.set(s.Address, s.Value);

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

const OBJECT_NEW = 0x1802efc90n;
const DICT_ADD = 0x181a5a8b0n;

const LAYOUTS = {
  TAffix: {
    0x10: { name: 'id', type: 'int' },
    0x14: { name: 'type', type: 'int' },
    0x18: { name: 'minType', type: 'int' },
    0x1c: { name: 'index', type: 'int' },
    0x20: { name: 'equipLevel', type: 'int' },
    0x24: { name: 'weight', type: 'int' },
    0x28: { name: 'quality', type: 'int' },
    0x2c: { name: 'effectType', type: 'int' },
    0x30: { name: 'effectParam', type: 'int[]' },
    0x38: { name: 'specialType', type: 'int' },
    0x40: { name: 'levelRate', type: 'float[]' },
    0x48: { name: 'signType', type: 'int' },
    0x4c: { name: 'reverseSign', type: 'bool' },
    0x50: { name: 'desType', type: 'int' },
    0x58: { name: '_des', type: 'string' },
    0x60: { name: 'equipPartParam', type: 'int[,]' },
  },
  TAffixQuality: {
    0x10: { name: 'id', type: 'int' },
    0x18: { name: 'name', type: 'string' },
    0x20: { name: 'minRate', type: 'float' },
    0x24: { name: 'maxRate', type: 'float' },
    0x28: { name: 'affixRectColor', type: 'string' },
    0x30: { name: 'affixLevelColor', type: 'string' },
    0x38: { name: 'affixColor', type: 'string' },
    0x40: { name: 'runeAffixColor', type: 'string' },
    0x48: { name: 'showLevel', type: 'bool' },
  },
  TEquipPart: {
    0x10: { name: 'id', type: 'int' },
    0x18: { name: '_name', type: 'string' },
    0x20: { name: 'mainMinValue', type: 'int' },
    0x24: { name: 'mainMaxValue', type: 'int' },
    0x28: { name: 'price', type: 'int' },
    0x2c: { name: 'weight', type: 'int' },
    0x30: { name: 'skinId', type: 'int' },
    0x38: { name: 'icon', type: 'string' },
  },
  TAttr: {
    0x10: { name: 'id', type: 'int' },
    0x18: { name: '_name', type: 'string' },
    0x20: { name: 'showName', type: 'string' },
    0x28: { name: 'type', type: 'int' },
    0x2c: { name: 'typeParam', type: 'int' },
    0x30: { name: 'ownTypeArr', type: 'int[]' },
    0x38: { name: 'minValue', type: 'float' },
    0x3c: { name: 'maxValue', type: 'float' },
    0x40: { name: 'defaultValue', type: 'float' },
    0x44: { name: 'showType', type: 'int' },
    0x48: { name: 'constShow', type: 'int' },
    0x4c: { name: 'signType', type: 'int' },
    0x50: { name: 'reverseSign', type: 'bool' },
    0x54: { name: 'valueType', type: 'int' },
    0x58: { name: 'inheritType', type: 'int' },
    0x60: { name: 'icon', type: 'string' },
    0x68: { name: '_des', type: 'string' },
  },
  TSkill: {
    0x10: { name: 'id', type: 'int' },
    0x18: { name: '_name', type: 'string' },
    0x20: { name: 'type', type: 'int' },
    0x24: { name: 'job', type: 'int' },
    0x28: { name: 'index', type: 'int' },
    0x2c: { name: 'castDis', type: 'float' },
    0x30: { name: 'weaponArr', type: 'int[]' },
    0x38: { name: 'infoId', type: 'int' },
    0x3c: { name: 'variantlInfoId', type: 'int' },
  },
  TSkillExplain: {
    0x10: { name: 'id', type: 'int' },
    0x14: { name: 'type', type: 'int' },
    0x18: { name: 'index', type: 'int' },
    0x20: { name: 'typeParam', type: 'int[]' },
    0x28: { name: '_des', type: 'string' },
    0x30: { name: '_explain', type: 'string' },
  },
  TSkillInfo: {
    0x10: { name: 'id', type: 'int' },
    0x18: { name: 'name', type: 'string' },
    0x20: { name: 'actionId', type: 'int' },
    0x24: { name: 'levelId', type: 'int' },
    0x28: { name: 'otherParam', type: 'int[]' },
    0x30: { name: 'tagArr', type: 'int[]' },
    0x38: { name: 'castCondition', type: 'string' },
    0x40: { name: 'keywordArr', type: 'int[]' },
    0x48: { name: '_des', type: 'string' },
    0x50: { name: 'infoArr', type: 'int[]' },
  },
  TSkillLevel: {
    0x10: { name: 'id', type: 'int' },
    0x14: { name: 'level', type: 'int' },
    0x18: { name: 'attrArr', type: 'float[,]' },
  },
  TSkillTag: {
    0x10: { name: 'id', type: 'int' },
    0x18: { name: '_name', type: 'string' },
  },
  TSkillType: {
    0x10: { name: 'id', type: 'int' },
    0x18: { name: 'name', type: 'string' },
    0x20: { name: 'prefab', type: 'string' },
    0x28: { name: 'codexPrefab', type: 'string' },
  },
  TLanguage_MultiLang: {
    0x10: { name: 'template', type: 'string' },
    0x18: { name: 'cn', type: 'string' },
    0x20: { name: 'en', type: 'string' },
    0x28: { name: 'tc', type: 'string' },
  },
  TEquip: {
    0x10: { name: 'id', type: 'int' },
    0x18: { name: '_name', type: 'string' },
    0x20: { name: 'part', type: 'int' },
    0x24: { name: 'minType', type: 'int' },
    0x28: { name: 'baseQuality', type: 'int' },
    0x2c: { name: 'index', type: 'int' },
    0x30: { name: 'skinId', type: 'int' },
    0x34: { name: 'boxLevel', type: 'int' },
    0x38: { name: 'specialGet', type: 'int' },
    0x40: { name: 'mainAttrRateArr', type: 'int[,]' },
    0x48: { name: 'baseAffix', type: 'int[]' },
    0x50: { name: 'jobId', type: 'int' },
    0x54: { name: 'chapId', type: 'int' },
    0x58: { name: 'upMyth', type: 'int' },
    0x60: { name: 'upLegendArr', type: 'int[]' },
    0x68: { name: 'legendAffixCount', type: 'int' },
    0x70: { name: 'legendAffixArr', type: 'int[,]' },
    0x78: { name: 'upSetsArr', type: 'int[]' },
    0x80: { name: 'setsId', type: 'int' },
    0x84: { name: 'uniqueSkillAffix', type: 'int' },
    0x88: { name: 'icon', type: 'string' },
    0x90: { name: '_des', type: 'string' },
    0x98: { name: 'hideSlotStr', type: 'string' },
    0xa0: { name: 'needAttrArr', type: 'int[,]' },
  },
  TEquipQuality: {
    0x10: { name: 'id', type: 'int' },
    0x18: { name: '_name', type: 'string' },
    0x20: { name: 'tipImg', type: 'string' },
    0x28: { name: 'infoRect', type: 'string' },
    0x30: { name: 'storeQualityImg', type: 'string' },
    0x38: { name: 'equipTitle', type: 'string' },
    0x40: { name: 'equipRectColor', type: 'string' },
    0x48: { name: 'equipBackColor', type: 'string' },
    0x50: { name: 'equipNameColor', type: 'string' },
    0x58: { name: 'markTip', type: 'bool' },
    0x5c: { name: 'fineAffixCount', type: 'int' },
    0x60: { name: 'rareAffixCount', type: 'int' },
    0x68: { name: 'slotCountArr', type: 'int[,]' },
    0x70: { name: 'forgeSlotCountArr', type: 'int[,]' },
    0x78: { name: 'buyPriceRate', type: 'float' },
    0x7c: { name: 'sellPriceRate', type: 'float' },
    0x80: { name: 'corruptPriceRate', type: 'int' },
    0x84: { name: 'trashWeight', type: 'int' },
    0x88: { name: 'isCodex', type: 'bool' },
    0x8c: { name: 'codexOrder', type: 'int' },
    0x90: { name: 'codexOpen', type: 'bool' },
    0x94: { name: 'awarValue', type: 'int' },
    0x98: { name: 'isStore', type: 'bool' },
    0xa0: { name: 'corrupArr', type: 'int[]' },
    0xa8: { name: 'des', type: 'string' },
  },
  TEquipSets: {
    0x10: { name: 'id', type: 'int' },
    0x14: { name: 'jobId', type: 'int' },
    0x18: { name: 'index', type: 'int' },
    0x20: { name: '_name', type: 'string' },
    0x28: { name: 'affixStr', type: 'string' },
    0x30: { name: 'des', type: 'string' },
  },
  TEquipSetsEffect: {
    0x10: { name: 'id', type: 'int' },
    0x14: { name: 'sesId', type: 'int' },
    0x18: { name: 'index', type: 'int' },
    0x1c: { name: 'abilityId', type: 'int' },
    0x20: { name: 'abilityParam', type: 'int[]' },
    0x28: { name: '_des', type: 'string' },
  },
  TRuneAffix: {
    0x10: { name: 'id', type: 'int' },
    0x14: { name: 'type', type: 'int' },
    0x18: { name: 'typeParam', type: 'int[]' },
    0x20: { name: 'minType', type: 'int' },
    0x24: { name: 'index', type: 'int' },
    0x28: { name: 'quality', type: 'int' },
    0x2c: { name: 'weight', type: 'int' },
    0x30: { name: 'minValue', type: 'int' },
    0x34: { name: 'maxValue', type: 'int' },
    0x38: { name: 'describe', type: 'string' },
  },
  TTalent: {
    0x10: { name: 'id', type: 'int' },
    0x14: { name: 'jobId', type: 'int' },
    0x18: { name: 'advancedId', type: 'int' },
    0x1c: { name: 'type', type: 'int' },
    0x20: { name: 'miniType', type: 'int' },
    0x24: { name: 'index', type: 'int' },
    0x28: { name: 'floor', type: 'int' },
    0x30: { name: 'name', type: 'string' },
    0x38: { name: 'skillId', type: 'int' },
    0x3c: { name: 'masteryId', type: 'int' },
    0x40: { name: 'icon', type: 'string' },
  },
  THeroJob: {
    0x10: { name: 'id', type: 'int' },
    0x18: { name: '_name', type: 'string' },
    0x20: { name: '_toyName', type: 'string' },
    0x28: { name: 'icon', type: 'string' },
    0x30: { name: 'toy', type: 'string' },
    0x38: { name: 'toyHead', type: 'string' },
    0x40: { name: 'baseWeaponTypeArr', type: 'int[]' },
    0x48: { name: 'baseArmorType', type: 'int' },
    0x50: { name: 'mainScopeArr', type: 'int[,]' },
    0x58: { name: 'baseScopeArr', type: 'int[,]' },
    0x60: { name: 'constAttrArr', type: 'float[,]' },
    0x68: { name: 'actionArr', type: 'int[]' },
    0x70: { name: 'des', type: 'string' },
  },
  TKeyword: {
    0x10: { name: 'id', type: 'int' },
    0x18: { name: '_name', type: 'string' },
    0x20: { name: 'type', type: 'int' },
    0x24: { name: 'index', type: 'int' },
    0x28: { name: 'icon', type: 'string' },
    0x30: { name: 'floorId', type: 'int' },
    0x38: { name: 'desIdArr', type: 'int[]' },
    0x40: { name: '_des', type: 'string' },
  },
};

function bitsToFloat(n) {
  const buf = Buffer.alloc(4);
  buf.writeUInt32LE(n >>> 0, 0);
  return buf.readFloatLE(0);
}

function extract(typeName, layout, limit = 0) {
  const fn = typeName + '$$create';
  const rva = methodAddr(fn);
  const size = methodSize(rva);
  const fileOff = rva - IL2CPP_DELTA;
  const bytes = Uint8Array.from(dll.slice(fileOff, fileOff + size));
  const decoder = new Decoder(64, bytes, DecoderOptions.None);
  decoder.ip = IMAGE_BASE + BigInt(rva);

  const rows = [];
  let current = null;
  let lastRel = null;
  let lastImm = null;
  let lastCallTarget = null;
  const arrays = new Map(); // fake-id -> {values, kind}
  let nextArr = 1;
  let liveArray = null;
  let rowReg = null;
  let started = false;
  let pendingNew = false;

  const fieldByOff = layout;

  function ensureRow() {
    if (!current) current = {};
    return current;
  }

  function storeField(off, value, hint) {
    const row = ensureRow();
    const f = fieldByOff[off];
    if (!f) {
      row['unk_0x' + off.toString(16)] = value;
      return;
    }
    if (f.type === 'float' && typeof value === 'number') row[f.name] = bitsToFloat(value);
    else if (f.type === 'bool' && typeof value === 'number') row[f.name] = !!value;
    else row[f.name] = value;
    if (hint) row['_' + f.name + '_hint'] = hint;
  }

  function storeArrayElem(arr, disp, value, isFloat) {
    if (disp < 0x20) {
      if (disp === 0x18) arr.length = value;
      return;
    }
    const idx = (disp - 0x20) / 4;
    if (!Number.isInteger(idx) || idx < 0 || idx > 4096) return;
    if (isFloat) arr.values[idx] = bitsToFloat(value);
    else arr.values[idx] = value;
  }

  while (decoder.canDecode && decoder.ip < IMAGE_BASE + BigInt(rva + size)) {
    const instr = decoder.decode();
    if (instr.isInvalid) continue;
    const mnem = instr.mnemonic;

    if (mnem === Mnemonic.Mov && instr.op0Kind === OpKind.Memory && instr.op1Kind === OpKind.Immediate8 && instr.immediate === 1 && instr.memoryDisplacementU64 > IMAGE_BASE) {
      started = true;
      continue;
    }

    if (mnem === Mnemonic.Call && instr.op0Kind === OpKind.NearBranch64) {
      lastCallTarget = instr.nearBranchTarget;
      if (lastCallTarget === OBJECT_NEW) pendingNew = true;
      continue;
    }

    if (mnem === Mnemonic.Mov && instr.op0Kind === OpKind.Register && instr.op1Kind === OpKind.Register && pendingNew && instr.op1Register === Register.RAX) {
      const dest = instr.op0Register;
      if (dest === Register.RCX || dest === Register.ECX) {
        continue;
      }
      if (dest === Register.RBX || dest === Register.EBX) {
        pendingNew = false;
        if (current && Object.keys(current).length) {
          if (liveArray && liveArray.ownerOff != null) {
            const f = fieldByOff[liveArray.ownerOff];
            if (f) current[f.name] = compactArr(liveArray.values);
          }
          rows.push(current);
          if (limit && rows.length >= limit) break;
        }
        current = {};
        rowReg = Register.RBX;
        liveArray = null;
      } else {
        pendingNew = false;
        liveArray = { id: nextArr++, values: [], ownerOff: null, reg: instr.op0Register };
        arrays.set(liveArray.reg, liveArray);
      }
      continue;
    }

    if (mnem === Mnemonic.Lea && instr.op0Kind === OpKind.Register && instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
      lastRel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
      continue;
    }

    if (mnem === Mnemonic.Mov && instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
      lastRel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
      continue;
    }

    if (mnem === Mnemonic.Mov && instr.op0Kind === OpKind.Memory) {
      const base = instr.memoryBase;
      const disp = Number(instr.memoryDisplacement);
      const destRel = instr.isIpRelMemoryOperand ? Number(instr.ipRelMemoryAddress - IMAGE_BASE) : null;

      let value = null;
      let isFloatStore = false;
      if (isImm(instr.op1Kind)) {
        if (instr.op1Kind === OpKind.Immediate8 || instr.op1Kind === OpKind.Immediate8to32 || instr.op1Kind === OpKind.Immediate8to64) {
          value = instr.immediate8 & 0xff;
        } else {
          value = instr.immediate32 >>> 0;
        }
        if (instr.memorySize && String(instr.memorySize).includes('Float')) isFloatStore = true;
        // dword store of float bits: layout decides
      } else if (instr.op1Kind === OpKind.Register) {
        if (lastRel != null && (instr.op1Register === Register.RDX || instr.op1Register === Register.RAX || instr.op1Register === Register.RCX || instr.op1Register === Register.R8 || instr.op1Register === Register.R9)) {
          const s = stringByRva.get(lastRel);
          value = s != null ? s : null;
        }
      }

      if (base === Register.RBX && destRel == null) {
        const f = fieldByOff[disp];
        if (f && (f.type === 'int[]' || f.type === 'float[]' || f.type === 'int[,]' || f.type === 'float[,]') && liveArray) {
          liveArray.ownerOff = disp;
          liveArray.kind = f.type;
          if (value === null && instr.op1Kind === OpKind.Register) {
            // pointer store of array
            current = ensureRow();
            current[f.name] = compactArr(liveArray.values);
          } else if (isImm(instr.op1Kind) && value === 0) {
            ensureRow()[f.name] = [];
          }
        } else if (value !== null || (f && f.type === 'string')) {
          if (f && f.type === 'string') storeField(disp, value);
          else if (f && f.type === 'float') storeField(disp, value);
          else if (f && f.type === 'bool') storeField(disp, value);
          else storeField(disp, value);
        }
      } else if (liveArray && base === liveArray.reg) {
        const f = liveArray.kind === 'float[]' || liveArray.kind === 'float[,]' || (liveArray.ownerOff && fieldByOff[liveArray.ownerOff] && (fieldByOff[liveArray.ownerOff].type === 'float[]' || fieldByOff[liveArray.ownerOff].type === 'float[,]'));
        if (isImm(instr.op1Kind)) storeArrayElem(liveArray, disp, value, !!f);
      } else if (base !== Register.RSP && base !== Register.RBP && isImm(instr.op1Kind) && disp >= 0x20) {
        // likely array fill using another register before we captured it
        if (!liveArray) {
          liveArray = { id: nextArr++, values: [], ownerOff: null, reg: base };
        }
        if (base === liveArray.reg || liveArray.reg == null) {
          liveArray.reg = base;
          const asFloat = liveArray.kind === 'float[]';
          storeArrayElem(liveArray, disp, value, asFloat);
        }
      }
      continue;
    }

    if (mnem === Mnemonic.Xor && instr.op0Kind === OpKind.Register && instr.op1Kind === OpKind.Register && instr.op0Register === instr.op1Register) {
      lastRel = null;
    }
  }

  if (current && Object.keys(current).length) rows.push(current);
  return { typeName, rva, size, count: rows.length, rows };
}

function isImm(kind) {
  return (
    kind === OpKind.Immediate8 ||
    kind === OpKind.Immediate16 ||
    kind === OpKind.Immediate32 ||
    kind === OpKind.Immediate64 ||
    kind === OpKind.Immediate8to32 ||
    kind === OpKind.Immediate8to64 ||
    kind === OpKind.Immediate32to64
  );
}

function compactArr(values) {
  const out = [];
  for (let i = 0; i < values.length; i++) out.push(values[i] == null ? null : values[i]);
  while (out.length && out[out.length - 1] == null) out.pop();
  return out;
}

const targets = [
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
  if (!LAYOUTS[t]) {
    console.log('skip no layout', t);
    continue;
  }
  console.log('extracting', t);
  const started = Date.now();
  const result = extract(t, LAYOUTS[t]);
  fs.writeFileSync(path.join(OUT, t + '.json'), JSON.stringify(result.rows, null, 0));
  summary[t] = { count: result.count, rva: result.rva, size: result.size, ms: Date.now() - started };
  console.log('  ->', result.count, 'rows in', Date.now() - started, 'ms sample', JSON.stringify(result.rows[0]));
}

fs.writeFileSync(path.join(OUT, '_summary.json'), JSON.stringify(summary, null, 2));
console.log('done', summary);
