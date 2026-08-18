const fs = require('fs');
const j = JSON.parse(fs.readFileSync('D:/Steam/steamapps/common/PathOfIdle/AffixDB/raw/il2cpp-dump/script.json', 'utf8'));

function findByAddr(arr, addr, key = 'Address') {
  return arr.filter((x) => x[key] === addr);
}

const targets = [
  0x3d56560, // RVA of first name string global
  0x183d56560,
  64370016,
  0x3d56560 + 0x180000000,
  64056456,
];

for (const t of targets) {
  const ss = findByAddr(j.ScriptString, t);
  const sm = findByAddr(j.ScriptMetadata, t);
  console.log('addr', t, '0x' + t.toString(16), 'stringHits', ss.length, ss[0], 'metaHits', sm.length, sm[0] && sm[0].Name);
}

// Also search ScriptString by value we expect: quality names
const want = ['普通', '精良', '稀有', '传说', '套装', '神话', 'Normal', 'Fine', 'Rare'];
for (const v of want) {
  const hits = j.ScriptString.filter((s) => s.Value === v);
  console.log('value', JSON.stringify(v), 'hits', hits.length, hits.slice(0, 3));
}

console.log('ScriptString addr min/max', Math.min(...j.ScriptString.map((s) => s.Address)), Math.max(...j.ScriptString.map((s) => s.Address)));
console.log('ScriptMetadata addr min/max', Math.min(...j.ScriptMetadata.map((s) => s.Address)), Math.max(...j.ScriptMetadata.map((s) => s.Address)));
