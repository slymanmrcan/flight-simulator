import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

// Cache only the static game, including both workers and the JSBSim runtime.
const files = [
  'index.html',
  'manifest.webmanifest',
  'altitude.svg',
  'altitude-192.png',
  'altitude-512.png',
  'THIRD_PARTY_LICENSES.txt',
  ...readdirSync('dist/assets/aircraft')
    .filter((file) => file.endsWith('.webp'))
    .sort()
    .map((file) => 'assets/aircraft/' + file),
  ...readdirSync('dist/assets')
    .filter((file) => /\.(m?js|css|wasm|webp)$/.test(file))
    .sort()
    .map((file) => 'assets/' + file),
];
const worker = readFileSync('scripts/offline-worker.js', 'utf8');
const hash = createHash('sha256').update(worker);
let bytes = 0;
let gzip = 0;
for (const path of files) {
  const data = readFileSync('dist/' + path);
  hash.update(path).update(data);
  bytes += data.length;
  gzip += gzipSync(data).length;
}
const version = hash.digest('hex').slice(0, 16);
writeFileSync(
  'dist/sw.js',
  worker.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(files)),
);
console.log('Çevrimdışı paket', files.length, 'dosya,', bytes, 'bayt, gzip', gzip, 'bayt');
