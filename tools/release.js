/**
 * 打包可分发的百科页面（html + 图标）。
 * 用法（在 AffixDB/tools 下）：
 *   node release.js
 *   node release.js --skip-build
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const skipBuild = process.argv.includes('--skip-build');

function readGameVersion() {
  const src = fs.readFileSync(path.join(__dirname, 'build-page.js'), 'utf8');
  const m = src.match(/const GAME_VERSION = ['"]([^'"]+)['"]/);
  if (!m) throw new Error('无法从 build-page.js 读取 GAME_VERSION');
  return m[1];
}

function mustExist(p, label) {
  if (!fs.existsSync(p)) throw new Error('缺少 ' + label + '：' + p);
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    const from = path.join(src, name);
    const to = path.join(dest, name);
    if (fs.statSync(from).isDirectory()) copyDir(from, to);
    else fs.copyFileSync(from, to);
  }
}

function walkFiles(dir, base) {
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const rel = path.join(base, name);
    if (fs.statSync(full).isDirectory()) out.push(...walkFiles(full, rel));
    else out.push({ full, rel: rel.split(path.sep).join('/') });
  }
  return out;
}

function crc32(buf) {
  let c = ~0 >>> 0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let j = 0; j < 8; j++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (~c) >>> 0;
}

function dosDateTime(d) {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (Math.floor(d.getSeconds() / 2)),
    date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

function u16(n) {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n, 0);
  return b;
}
function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n >>> 0, 0);
  return b;
}

function writeZip(folderPath, zipPath, zipRootName) {
  const files = walkFiles(folderPath, zipRootName);
  const { time, date } = dosDateTime(new Date());
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const f of files) {
    const raw = fs.readFileSync(f.full);
    const compressed = zlib.deflateRawSync(raw, { level: 9 });
    const nameBuf = Buffer.from(f.rel, 'utf8');
    const crc = crc32(raw);
    const gp = 0x0800; // UTF-8 filenames
    const method = 8;
    const local = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      u16(20),
      u16(gp),
      u16(method),
      u16(time),
      u16(date),
      u32(crc),
      u32(compressed.length),
      u32(raw.length),
      u16(nameBuf.length),
      u16(0),
      nameBuf,
      compressed,
    ]);
    const central = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x01, 0x02]),
      u16(20),
      u16(20),
      u16(gp),
      u16(method),
      u16(time),
      u16(date),
      u32(crc),
      u32(compressed.length),
      u32(raw.length),
      u16(nameBuf.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      nameBuf,
    ]);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }

  const centralBuf = Buffer.concat(centrals);
  const eocd = Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x05, 0x06]),
    u16(0),
    u16(0),
    u16(files.length),
    u16(files.length),
    u32(centralBuf.length),
    u32(offset),
    u16(0),
  ]);
  fs.writeFileSync(zipPath, Buffer.concat([...locals, centralBuf, eocd]));
}

function main() {
  const version = readGameVersion();
  const packName = '放置之路百科_' + version;
  const stage = path.join(DIST, packName);
  const zipPath = path.join(DIST, packName + '.zip');
  const latestZip = path.join(DIST, '放置之路百科.zip');

  if (!skipBuild) {
    console.log('1/3 重建页面 …');
    const r = spawnSync(process.execPath, [path.join(__dirname, 'build-page.js')], {
      cwd: __dirname,
      stdio: 'inherit',
    });
    if (r.status !== 0) process.exit(r.status || 1);
  } else {
    console.log('跳过重建（--skip-build）');
  }

  const html = path.join(ROOT, 'index.html');
  const basicsPage = path.join(ROOT, 'basics.html');
  const iconDirs = ['equip', 'talent', 'ability'];
  mustExist(html, 'index.html');
  mustExist(basicsPage, 'basics.html');
  for (const d of iconDirs) mustExist(path.join(ROOT, 'icons', d), 'icons/' + d);

  console.log('2/3 收集发布文件 …');
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(path.join(stage, 'icons'), { recursive: true });
  fs.copyFileSync(html, path.join(stage, 'index.html'));
  fs.copyFileSync(basicsPage, path.join(stage, 'basics.html'));
  for (const d of iconDirs) copyDir(path.join(ROOT, 'icons', d), path.join(stage, 'icons', d));

  fs.writeFileSync(
    path.join(stage, '打开百科.bat'),
    '@echo off\r\ncd /d "%~dp0"\r\nstart "" "index.html"\r\n',
    'ascii',
  );
  const readme =
    '放置之路 · 百科  数据版本 ' + version + '\r\n\r\n' +
    '用法：\r\n' +
    '1. 解压整个文件夹（不要只抽出 html）\r\n' +
    '2. 双击「打开百科.bat」，或直接双击 index.html\r\n' +
    '3. 用浏览器打开即可，不需要安装、不需要联网\r\n\r\n' +
    '注意：index.html、basics.html 和 icons 文件夹必须放在同一目录。常识手册从百科页头或「常识手册」入口打开。\r\n';
  fs.writeFileSync(path.join(stage, '使用说明.txt'), '\uFEFF' + readme, 'utf8');

  console.log('3/3 打包 zip …');
  writeZip(stage, zipPath, packName);
  fs.copyFileSync(zipPath, latestZip);

  const zipMb = (fs.statSync(zipPath).size / 1024 / 1024).toFixed(2);
  const files = walkFiles(stage, packName).length;
  console.log('完成');
  console.log('  解压目录  ' + stage);
  console.log('  版本 zip  ' + zipPath + '  (' + zipMb + ' MB, ' + files + ' 个文件)');
  console.log('  最新 zip  ' + latestZip);
}

main();
