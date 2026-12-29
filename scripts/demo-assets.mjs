import { existsSync, statSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const roots = ['shared', 'tools', 'lexicon', 'examples'];
const inputs = roots.flatMap((root) =>
  readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.parentPath + '/' + entry.name),
);
const outputs = [
  'mobile/public/demo/catalog.json',
  ...['bay', 'pulse'].flatMap((n) => [
    'out/' + n + '.ktvpkg',
    ...['score.json', 'cover.webp', 'audio/instrumental.mp3', 'audio/original.mp3'].map(
      (x) => 'mobile/public/demo/demo-' + n + '/' + x,
    ),
  ]),
];
if (
  outputs.some((path) => !existsSync(path)) ||
  Math.max(...inputs.map((p) => statSync(p).mtimeMs)) > Math.min(...outputs.map((p) => statSync(p).mtimeMs))
) {
  execFileSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'examples/make.ts'], {
    stdio: 'inherit',
    windowsHide: true,
  });
}
