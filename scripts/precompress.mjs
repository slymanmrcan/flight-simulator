import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

// Compress once at the highest level for nginx.conf, instead of quickly on every request.
for (const file of readdirSync('dist', { recursive: true })) {
  if (!/\.(html|m?js|css|wasm)$/.test(file)) continue;
  const path = 'dist/' + file;
  const data = readFileSync(path);
  const brotli = brotliCompressSync(data, {
    params: { [constants.BROTLI_PARAM_SIZE_HINT]: data.length },
  });
  const gzip = gzipSync(data, { level: 9 });
  if (brotli.length < data.length) writeFileSync(path + '.br', brotli);
  if (gzip.length < data.length) writeFileSync(path + '.gz', gzip);
}
