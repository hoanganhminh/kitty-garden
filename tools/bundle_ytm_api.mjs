import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';

await mkdir('api/ytm', { recursive: true });
await build({
  entryPoints: ['src/server/vercelSearch.ts'],
  outfile: 'api/ytm/search.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  legalComments: 'none',
});
