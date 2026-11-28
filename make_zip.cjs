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
  'make_zip.cjs',
  '.git',
  '.vscode',
  'dev.log',
  'README.md',
]);

if (fs.existsSync(OUT)) fs.unlinkSync(OUT);

const entries = [];
const zlib = require('zlib');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = (c >>> 8) ^ crc32Table[(c ^ buf[i]) & 0xff];
  }
  return (c ^ 0xffffffff) >>> 0;
}
const crc32Table = ((() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c;
  }
  return t;
})());

function walk(dir, rel = '') {
  const stats = fs.statSync(dir);
  if (stats.isDirectory()) {
    const parts = rel ? rel.split(path.sep).filter(Boolean) : [];
    for (const x of EXCLUDES) {
      if (parts.includes(x)) return;
    }
    for (const name of fs.readdirSync(dir).sort()) {
      walk(path.join(dir, name), path.join(rel, name));
    }
    return;
  }
  if (stats.isFile()) {
    const relPath = rel || path.basename(dir);
    if (EXCLUDES.has(relPath)) return;
    let data = fs.readFileSync(dir);
    if (data.length > 1024) data = zlib.deflateSync(data, { level: 9 });
    entries.push({ name: relPath, data });
  }
}

walk(ROOT);

const centralDir = [];
let offset = 0;
const buffers = [];

const uint32 = v => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(v, 0);
  return b;
};
const uint16 = v => {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(v, 0);
  return b;
};
const uint8 = v => {
  const b = Buffer.alloc(1);
  b.writeUInt8(v, 0);
  return b;
};

for (const e of entries) {
  const nameBytes = Buffer.from(e.name, 'utf-8');
  const header = Buffer.concat([
    uint32(0x04034b50),
    uint16(20),
    uint16(0),
    uint16(0),
    uint16(0),
    uint16(0),
    uint32(crc32(e.data)),
    uint32(e.data.length),
    uint32(e.data.length),
    uint16(nameBytes.length),
    uint16(0),
    nameBytes,
    e.data,
  ]);
  buffers.push(header);
  offset += header.length;
}
const cdBuffers = [];
for (const e of entries) {
  const nameBytes = Buffer.from(e.name, 'utf-8');
  const header = Buffer.concat([
    uint32(0x02014b50),
    uint16(20),
    uint16(20),
    uint16(0),
    uint16(0),
    uint16(0),
    uint16(0),
    uint32(crc32(e.data)),
    uint32(e.data.length),
    uint32(e.data.length),
    uint16(nameBytes.length),
    uint16(0),
    uint16(0),
    uint16(0),
    uint32(0),
    uint32(offset),
    nameBytes,
  ]);
  cdBuffers.push(header);
  offset += header.length;
}
buffers.push(Buffer.concat(cdBuffers));

const endOfCentralDir = Buffer.concat([
  uint32(0x06054b50),
  uint16(0),
  uint16(0),
  uint16(entries.length),
  uint16(entries.length),
  uint32(offset),
  uint16(0),
]);
buffers.push(endOfCentralDir);

const result = Buffer.concat(buffers);
fs.writeFileSync(OUT, result);

console.log('size: ' + result.length.toLocaleString() + ' bytes');
console.log('--- top-level entries ---');
const topLevel = new Set();
for (const e of entries) {
  const parts = e.name.split(path.sep).filter(Boolean);
  if (parts.length === 1) topLevel.add(e.name);
  else topLevel.add(parts[0] + path.sep);
}
const sizes = {};
for (const e of entries) {
  sizes[e.name] = (sizes[e.name] || 0) + e.data.length;
}
for (const n of [...topLevel].sort()) {
  let total = 0;
  for (const k of Object.keys(sizes)) {
    if (k === n || k.startsWith(n)) total += sizes[k];
  }
  console.log((n + '   ').padEnd(42) + '  ' + total.toLocaleString() + ' bytes');
}
