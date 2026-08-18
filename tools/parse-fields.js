const fs=require('fs');
const buf=fs.readFileSync('D:/Steam/steamapps/common/PathOfIdle/PathOfIdle_Data/il2cpp_data/Metadata/global-metadata.dat');
const stringOffset=buf.readUInt32LE(6*4);
const stringSize=buf.readInt32LE(7*4);
function getStr(idx){
  if(idx<0||idx>=stringSize) return '?';
  let i=stringOffset+idx, out=[];
  while(i<buf.length && buf[i]!==0){ out.push(buf[i]); i++; }
  return Buffer.from(out).toString('utf8');
}
const fieldsOffset=10925356;
const fieldsSize=791400;
const fieldCount=fieldsSize/12;
const fields=[];
for(let i=0;i<fieldCount;i++){
  const o=fieldsOffset+i*12;
  fields.push({name:getStr(buf.readInt32LE(o)), typeIndex:buf.readInt32LE(o+4), token:buf.readUInt32LE(o+8)});
}
const typeDefinitionsOffset=12658216;
const typeDefinitionsSize=1275208;
const typeSize=88;
const typeCount=typeDefinitionsSize/typeSize;
const types=[];
for(let i=0;i<typeCount;i++){
  const o=typeDefinitionsOffset+i*typeSize;
  const nameIndex=buf.readInt32LE(o);
  const namespaceIndex=buf.readInt32LE(o+4);
  const fieldStart=buf.readInt32LE(o+32);
  const field_count=buf.readUInt16LE(o+68);
  const name=getStr(nameIndex);
  const ns=getStr(namespaceIndex);
  types.push({i,name,ns,fieldStart,field_count});
}
const want=types.filter(t=>/^T(Affix|Skill|Equip|Language|Attr|Rune|Talent|Item)/.test(t.name) && !t.name.includes('Dict') && !t.name.includes('Cell') && !t.name.includes('View'));
const lines=[];
for(const t of want){
  lines.push(`\n=== ${t.ns}.${t.name} fields=${t.field_count} ===`);
  for(let k=0;k<t.field_count;k++){
    const f=fields[t.fieldStart+k];
    lines.push(`  ${f.name}  typeIndex=${f.typeIndex}`);
  }
}
fs.writeFileSync('D:/Steam/steamapps/common/PathOfIdle/AffixDB/raw/table-fields.txt', lines.join('\n'), 'utf8');
console.log(lines.join('\n'));
console.log('\nparsed types', typeCount, 'fields', fieldCount, 'matched', want.length);
