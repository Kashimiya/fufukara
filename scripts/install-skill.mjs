import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync, lstatSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const project = fileURLToPath(new URL('../', import.meta.url));
const source = join(project, 'skills', 'fufukara');
const target = resolve(process.env.CODEX_HOME || join(homedir(), '.codex'), 'skills', 'fufukara');
const marker = join(target, '.installed-by-fufukara');
if (existsSync(target) && (!existsSync(marker) || lstatSync(target).isSymbolicLink())) {
  throw new Error('An existing skill was found. Its files were left intact: ' + target);
}
execFileSync(process.execPath, ['scripts/build-skill.mjs'], { cwd: project, stdio: 'inherit' });
mkdirSync(target, { recursive: true });
for (const n of ['SKILL.md', 'agents', 'references', 'scripts', 'assets', 'runtime']) {
  cpSync(join(source, n), join(target, n), {
    recursive: true,
    filter: (path) => !path.includes('__pycache__') && !path.endsWith('machine.json'),
  });
}
const local = join(target, 'runtime', 'machine.json');
const settings = existsSync(local) ? JSON.parse(readFileSync(local, 'utf8')) : {};
for (const k of ['FFMPEG', 'FFPROBE', 'FUFUKARA_PYTHON'])
  if (process.env[k]) {
    const path = resolve(process.env[k]);
    if (!existsSync(path)) throw new Error('Missing executable for ' + k);
    settings[k] = path;
  }
if (Object.keys(settings).length) writeFileSync(local, JSON.stringify(settings, null, 2));
writeFileSync(
  marker,
  'This directory was installed from fufukara. Keep personal dictionaries in a separate directory.\n',
);
execFileSync(process.execPath, [join(target, 'runtime', 'cli.mjs'), '--help'], { windowsHide: true });
console.log('Installed ' + target);
