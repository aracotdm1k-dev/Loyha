const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '.');
const OUT = path.resolve(__dirname, 'smartmaktab.zip');

const EXCLUDES = new Set([
  'node_modules',
  'dist-standalone',
  'dist',
  'public/sw.js',
  'public/manifest.webmanifest',
  'public/icon.svg',
  '.cloud-attachments',
  'make-zip.ps1',
  'make_zip.js',
  '.git',
  '.vscode',
]);

if (fs.existsSync(OUT)) fs.unlinkSync(OUT);

const zip = require('./zip.js');
const entries = [];

function walk(dir, rel = '') {
  const stats = fs.statSync(dir);
  if (stats.isDirectory()) {
    if (EXCLUDES.has(dir.replace(ROOT + path.sep, '')) || rel === '') {
      return;
    }
    for (const name of fs.readdirSync(dir)) {
      walk(path.join(dir, name), path.join(rel, name));
    }
    return;
  }
  if (stats.isFile()) {
    const relPath = rel || path.basename(dir);
    if (EXCLUDES.has(relPath)) return;
    entries.push({ name: relPath, data: fs.readFileSync(dir) });
  }
}

walk(ROOT);

for (const e of entries) zip.addFile(e.data, e.name, '');

zip.generateBlobAsync({ level: 9 }).then(blob => {
  const arrBuf = blob.stream().getReader().read().then(r => {
    const buf = Buffer.from(r.value);
    fs.writeFileSync(OUT, buf);
    console.log('size: ' + buf.length.toLocaleString() + ' bytes');
    console.log('--- top-level entries ---');
    for (const e of entries) {
      if (!e.name.includes(path.sep)) {
        console.log([e.name.padEnd(40), '   ', e.data.length.toLocaleString(), 'bytes'].join(''));
      }
    }
  });
});
