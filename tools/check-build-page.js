const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const file = path.join(root, 'nuyan-slash-build.html');
const html = fs.readFileSync(file, 'utf8');
const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);

for (let i = 0; i < scripts.length; i += 1) {
  try {
    // Parse only. Browser globals are intentionally not executed here.
    new vm.Script(scripts[i], { filename: `inline-script-${i + 1}.js` });
  } catch (error) {
    console.error(`script ${i + 1} syntax error`);
    throw error;
  }
}

const iconRefs = [...html.matchAll(/["'](icons\/[^"']+\.png)["']/g)].map((m) => m[1]);
const missing = [...new Set(iconRefs)].filter((ref) => !fs.existsSync(path.join(root, ref)));
console.log(JSON.stringify({
  file,
  bytes: Buffer.byteLength(html),
  scripts: scripts.length,
  iconRefs: new Set(iconRefs).size,
  missing,
}, null, 2));
if (missing.length) process.exitCode = 1;
