const fs = require('fs');
const script = JSON.parse(fs.readFileSync('D:/Steam/steamapps/common/PathOfIdle/AffixDB/raw/il2cpp-dump/script.json', 'utf8'));
const addr = 0x2229d8d0; // RVA of 0x18229D8D0
const m = script.ScriptMethod.find((x) => x.Address === addr || x.Address === 0x229D8D0);
console.log('method', m);
const near = script.ScriptMethod.filter((x) => Math.abs(x.Address - 0x229D8D0) < 0x20);
console.log('near', near.slice(0, 5));

const meta = script.ScriptMetadata.filter((x) => x.Address === 0x3D21E38 || x.Address === 0x3d21e38);
console.log('meta', meta);
const str = script.ScriptString.filter((x) => x.Address === 0x3D21E38);
console.log('str', str);

// search methods named InitializeArray or Copy
const hits = script.ScriptMethod.filter((x) => /InitializeArray|Array\$\$Copy|CopyTo/.test(x.Name)).slice(0, 20);
console.log('copy-like', hits.map((x) => ({ n: x.Name, a: x.Address })));
