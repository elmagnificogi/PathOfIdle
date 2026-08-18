const fs = require('fs');
const path = require('path');

const ROOT = 'D:/Steam/steamapps/common/PathOfIdle';
const meta = fs.readFileSync(path.join(ROOT, 'PathOfIdle_Data/il2cpp_data/Metadata/global-metadata.dat'));
const affixes = JSON.parse(fs.readFileSync(path.join(ROOT, 'AffixDB/extracted/TAffix.json'), 'utf8'));
const affixIds = new Set(affixes.map((a) => a.id));
const E = JSON.parse(fs.readFileSync(path.join(ROOT, 'AffixDB/extracted/TEquip.json'), 'utf8'));

// From working parse-fields.js + header pairs
const fieldsOff = 10925356; // pair 11, stride 12
const fieldsSize = 791400;
const typeDefsOff = 12658216; // pair 19
// v31 type def size - parse-fields used 88
const typeDefSize = 88;
const fieldDefaultValuesOff = 11831960; // pair 14, stride 12
const fieldDefaultValuesSize = 62544;
const defaultDataOff = 13972764; // pair 24
const fieldRefsOff = 13942992; // pair 22, stride 8 → 3460
const fieldRefsSize = 27680;

const stringOff = 1663144; // pair 2
const stringSize = 2106276;

function getStr(idx) {
  if (idx < 0 || idx >= stringSize) return '?';
  let i = stringOff + idx;
  const out = [];
  while (i < meta.length && meta[i] !== 0) {
    out.push(meta[i]);
    i++;
  }
  return Buffer.from(out).toString('utf8');
}

function decodeTagged(tagged) {
  const usage = (tagged & 0xe0000000) >>> 29;
  const idx = (tagged & 0x1ffffffe) >>> 1;
  return { usage, idx };
}

function getFieldRef(i) {
  const o = fieldRefsOff + i * 8;
  return { typeIndex: meta.readInt32LE(o), fieldIndex: meta.readInt32LE(o + 4) };
}

function getTypeDef(i) {
  const o = typeDefsOff + i * typeDefSize;
  // layout from parse-fields: nameIndex@0, namespaceIndex@4, fieldStart@32, field_count@68 (uint16)
  return {
    name: getStr(meta.readInt32LE(o)),
    ns: getStr(meta.readInt32LE(o + 4)),
    fieldStart: meta.readInt32LE(o + 32),
    fieldCount: meta.readUInt16LE(o + 68),
  };
}

function getFieldDef(absIndex) {
  const o = fieldsOff + absIndex * 12;
  return {
    name: getStr(meta.readInt32LE(o)),
    typeIndex: meta.readInt32LE(o + 4),
    token: meta.readUInt32LE(o + 8),
  };
}

const fdvByField = new Map();
for (let i = 0; i < fieldDefaultValuesSize / 12; i++) {
  const o = fieldDefaultValuesOff + i * 12;
  const fieldIndex = meta.readInt32LE(o);
  const typeIndex = meta.readInt32LE(o + 4);
  const dataIndex = meta.readInt32LE(o + 8);
  fdvByField.set(fieldIndex, { typeIndex, dataIndex });
}

function readData(dataIndex, byteLen) {
  const out = [];
  for (let i = 0; i < byteLen / 4; i++) {
    out.push(meta.readInt32LE(defaultDataOff + dataIndex + i * 4));
  }
  return out;
}

// Test with 11401's tagged 0x800000ff → idx 127
const t = decodeTagged(0x800000ff);
console.log('decode', t);
const ref = getFieldRef(t.idx);
console.log('fieldRef', ref);
const td = getTypeDef(ref.typeIndex);
console.log('type', td.ns + '.' + td.name, 'fieldStart', td.fieldStart, 'count', td.fieldCount);
const abs = td.fieldStart + ref.fieldIndex;
const fd = getFieldDef(abs);
console.log('field', fd.name, 'abs', abs);
const fdv = fdvByField.get(abs);
console.log('fdv', fdv);
if (fdv) {
  console.log('data16', readData(fdv.dataIndex, 16));
  console.log('data32', readData(fdv.dataIndex, 32));
}

// Also try wrong typeDefSize variants if needed
console.log('fieldRefs count', fieldRefsSize / 8);
console.log('fdv count', fieldDefaultValuesSize / 12);
console.log('has fdv for abs?', fdvByField.has(abs));
// show nearby fdv keys around abs
const keys = [...fdvByField.keys()].filter((k) => Math.abs(k - abs) < 5);
console.log('nearby fdv keys', keys);
