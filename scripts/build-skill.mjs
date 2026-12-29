import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';
const root = 'skills/fufukara/runtime';
mkdirSync(root, { recursive: true });
await build({
  entryPoints: ['tools/cli.ts'],
  outfile: root + '/cli.mjs',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  legalComments: 'eof',
  banner: { js: '// fufukara. GPL-3.0-only. See LICENSE and THIRD_PARTY.md alongside this file.' },
});
for (const path of ['lexicon/base.jsonl', 'LICENSE', 'THIRD_PARTY.md']) {
  copyFileSync(path, root + '/' + path.split('/').at(-1));
}
