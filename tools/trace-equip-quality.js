const fs = require('fs');
const path = require('path');
const {
  Decoder, DecoderOptions, Mnemonic, OpKind, Register, Formatter, FormatterSyntax,
} = require('iced-x86');

const ROOT = 'D:/Steam/steamapps/common/PathOfIdle';
const dll = fs.readFileSync(path.join(ROOT, 'GameAssembly.dll'));
const dumpCs = fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/dump.cs'), 'utf8');
const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'AffixDB/raw/il2cpp-dump/script.json'), 'utf8'));
const IMAGE_BASE = 0x180000000n;
const IL2CPP_DELTA = 0x1600;

const stringByRva = new Map(script.ScriptString.map((s) => [s.Address, s.Value]));
const methods = script.ScriptMethod;
const addrs = methods.map((m) => m.Address).sort((a, b) => a - b);
const m = methods.find((x) => x.Name === 'TEquipQuality' + '$$create');
console.log('method', m.Name, m.Address.toString(16));
const rva = m.Address;
const size = addrs[addrs.indexOf(rva) + 1] - rva;
const bytes = Uint8Array.from(dll.slice(rva - IL2CPP_DELTA, rva - IL2CPP_DELTA + size));

const body = dumpCs.match(/public class TEquipQuality \/\/([\s\S]*?)\n\/\/ Namespace:/)[1];
const setters = new Map();
const setRe = /\/\/ RVA: (0x[0-9A-Fa-f]+)[^\n]*\n\s*public void set_([^(]+)\(/g;
let sm;
while ((sm = setRe.exec(body))) {
  setters.set(IMAGE_BASE + BigInt(parseInt(sm[1], 16)), sm[2]);
}
console.log('setters', [...setters.entries()].map(([a, n]) => n + '@' + a.toString(16)));

const decoder = new Decoder(64, bytes, DecoderOptions.None);
decoder.ip = IMAGE_BASE + BigInt(rva);
const formatter = new Formatter(FormatterSyntax.Intel);

let lastStr = null;
let lastEdx = 0;
const events = [];
let n = 0;
while (decoder.canDecode && decoder.ip < IMAGE_BASE + BigInt(rva + size)) {
  const ip = decoder.ip;
  const instr = decoder.decode();
  n++;
  const mnem = instr.mnemonic;
  if (mnem === Mnemonic.Lea && instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
    const rel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
    if (stringByRva.has(rel)) {
      lastStr = stringByRva.get(rel);
      if (events.length < 30 || /#|普通|精良|稀有|传说|神话|套装|独特|魔法/.test(lastStr)) {
        // keep
      }
    }
  }
  if (mnem === Mnemonic.Mov && instr.op0Kind === OpKind.Register && (instr.op0Register === Register.RDX || instr.op0Register === Register.EDX)) {
    if (instr.op1Kind === OpKind.Memory && instr.isIpRelMemoryOperand) {
      const rel = Number(instr.ipRelMemoryAddress - IMAGE_BASE);
      if (stringByRva.has(rel)) {
        lastStr = stringByRva.get(rel);
        events.push({ ip: Number(ip - IMAGE_BASE).toString(16), kind: 'rdx=str', str: lastStr });
      }
    } else if (instr.op1Kind >= OpKind.Immediate8 && instr.op1Kind <= OpKind.Immediate32to64) {
      lastEdx = instr.immediate32 | 0;
      if (instr.op1Kind === OpKind.Immediate8 || instr.op1Kind === OpKind.Immediate8to32) lastEdx = instr.immediate8;
      events.push({ ip: Number(ip - IMAGE_BASE).toString(16), kind: 'edx=imm', v: lastEdx });
    }
  }
  if (mnem === Mnemonic.Call && instr.op0Kind === OpKind.NearBranch64) {
    const t = instr.nearBranchTarget;
    if (setters.has(t)) {
      events.push({ ip: Number(ip - IMAGE_BASE).toString(16), kind: 'set', name: setters.get(t), str: lastStr, edx: lastEdx });
    } else {
      const meth = methods.find((x) => BigInt(x.Address) + IMAGE_BASE === t || x.Address === Number(t - IMAGE_BASE));
      // Address in script is RVA
      const meth2 = methods.find((x) => IMAGE_BASE + BigInt(x.Address) === t);
      events.push({
        ip: Number(ip - IMAGE_BASE).toString(16),
        kind: 'call',
        t: t.toString(16),
        name: meth2 ? meth2.Name : '?',
      });
    }
  }
}
console.log('instr', n, 'events', events.length);
const interesting = events.filter((e) => e.kind === 'set' || (e.kind === 'call' && e.name && !e.name.includes('il2cpp') && e.name !== '?'));
console.log(JSON.stringify(interesting.slice(0, 80), null, 2));
fs.writeFileSync(path.join(ROOT, 'AffixDB/raw/TEquipQuality_events.json'), JSON.stringify(events, null, 2));
