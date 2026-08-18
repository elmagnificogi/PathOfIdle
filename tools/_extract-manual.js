const fs = require('fs');
const path = require('path');
const {
  Decoder, DecoderOptions, Mnemonic, OpKind, Register,
} = require('iced-x86');
const { makeResolver } = require('./meta-string');

const ROOT = 'D:/Steam/steamapps/common/PathOfIdle';
const OUT = path.join(ROOT, 'AffixDB/extracted');
const dll = fs.readFileSync(path.join(ROOT, 'GameAssembly.dll'));
const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/script.json'), 'utf8'));
const IMAGE_BASE = 0x180000000n;
const IL2CPP_DELTA = 0x1600;
const OBJECT_NEW = 0x1802efcc0n;
const resolveStr = makeResolver(dll, script);

function isImm(k) { return k >= OpKind.Immediate8 && k <= OpKind.Immediate32to64; }
function imm32(instr) {
  if (instr.op1Kind === OpKind.Immediate8 || instr.op1Kind === OpKind.Immediate8to32 || instr.op1Kind === OpKind.Immediate8to64) return instr.immediate8;
  return instr.immediate32 | 0;
}

function extractManual(rva, size) {
  const bytes = Uint8Array.from(dll.slice(rva - IL2CPP_DELTA, rva - IL2CPP_DELTA + size));
  const d = new Decoder(64, bytes, DecoderOptions.None);
  d.ip = IMAGE_BASE + BigInt(rva);
  const rows = [];
  let cur = {};
  let lastImm = 0;
  let lastRdxStr = null;
  while (d.canDecode && d.ip < IMAGE_BASE + BigInt(rva + size)) {
    const i = d.decode();
    if (i.isInvalid) continue;
    if (i.mnemonic === Mnemonic.Call && i.op0Kind === OpKind.NearBranch64 && i.nearBranchTarget === OBJECT_NEW) {
      if (cur.id != null) rows.push(cur);
      if (rows.length >= 25 && rows[24] && rows[24].id === 25) break;
      cur = {};
      lastRdxStr = null;
    }
    if (i.mnemonic === Mnemonic.Mov && i.op0Kind === OpKind.Register && (i.op0Register === Register.RDX || i.op0Register === Register.EDX)) {
      if (i.op1Kind === OpKind.Memory && i.isIpRelMemoryOperand) {
        lastRdxStr = resolveStr(Number(i.ipRelMemoryAddress - IMAGE_BASE));
      } else if (isImm(i.op1Kind)) {
        lastImm = imm32(i);
      }
    }
    if (i.mnemonic === Mnemonic.Mov && i.op0Kind === OpKind.Memory) {
      const disp = Number(i.memoryDisplacement);
      if (disp === 0x10) cur.id = isImm(i.op1Kind) ? imm32(i) : lastImm;
      else if (disp === 0x20) cur.group = isImm(i.op1Kind) ? imm32(i) : lastImm;
      else if (disp === 0x18 && lastRdxStr) cur._name = lastRdxStr;
      else if (disp === 0x28 && lastRdxStr) cur._des = lastRdxStr;
      else if (disp === 0x30 && lastRdxStr) cur._explain = lastRdxStr;
    }
  }
  if (cur.id != null) rows.push(cur);
  return rows;
}

const FALLBACK_NAMES = [
  '战技', '法术', '基础', '精通', '辅助',
  '支援', '增益', '削弱', '强化', '异常',
  '光环', '战意', '迅捷', '坚毅', '碎甲',
  '缓速', '重伤', '驱散', '净化', '健康',
  '贫血', '充盈', '枯竭', '伙伴', '仆从',
];
function isHan(s) {
  return /[\u4e00-\u9fff]/.test(s || '');
}

let rows = extractManual(0xC61450, 0x8000).filter((r) => r && r.group === 1 && r.id >= 1 && r.id <= 25);
const seen = new Set();
rows = rows.filter((r) => {
  if (seen.has(r.id)) return false;
  seen.add(r.id);
  return true;
});
for (const r of rows) {
  const expect = FALLBACK_NAMES[r.id - 1];
  if (expect && (!isHan(r._name) || (r._name || '').length > 6)) r._name = expect;
  if (!isHan(r._explain) || /Graph data|Callstack|Camera /.test(r._explain || '')) r._explain = '';
}

fs.writeFileSync(path.join(OUT, 'TManualKey.json'), JSON.stringify(rows, null, 2));
console.log('count', rows.length);
for (const r of rows) {
  console.log(JSON.stringify({
    id: r.id,
    name: r._name,
    group: r.group,
    des: r._des,
    explain: r._explain,
  }));
}
