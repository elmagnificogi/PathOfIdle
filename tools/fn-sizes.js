const fs = require('fs');
const j = JSON.parse(fs.readFileSync('D:/Steam/steamapps/common/PathOfIdle/AffixDB/raw/il2cpp-dump/script.json', 'utf8'));
const methods = j.ScriptMethod;
const names = [
  'TAffix$$create',
  'TAffixQuality$$create',
  'TSkill$$create',
  'TSkillExplain$$create',
  'TSkillInfo$$create',
  'TSkillLevel$$create',
  'TLanguage_MultiLang$$create',
  'TableData$$init',
  'TEquip$$create',
  'TAttr$$create',
  'TRuneAffix$$create',
  'TEquipPart$$create',
  'TText$$create',
];
const addrs = methods.map((m) => m.Address).sort((a, b) => a - b);
function sizeOf(addr) {
  const i = addrs.indexOf(addr);
  return i >= 0 && i < addrs.length - 1 ? addrs[i + 1] - addr : -1;
}
for (const n of names) {
  const m = methods.find((x) => x.Name === n);
  if (!m) {
    console.log('MISSING', n);
    continue;
  }
  console.log(n, 'addr', m.Address, '0x' + m.Address.toString(16), 'size', sizeOf(m.Address));
}
