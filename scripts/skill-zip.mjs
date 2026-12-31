import { readdirSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { zipSync, unzipSync } from 'fflate';
import assert from 'node:assert/strict';
const root = 'skills/fufukara';
const files = {};
for (const item of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (!item.isFile()) continue;
  const p = join(item.parentPath, item.name);
  const name = relative(root, p).replaceAll('\\', '/');
  const ok =
    /^(SKILL\.md|agents\/openai\.yaml|references\/[a-z-]+\.md|assets\/(mini|scene-study)\.json|scripts\/(studio|setup_models)\.py|runtime\/(cli\.mjs|LICENSE|THIRD_PARTY\.md|base\.jsonl))$/.test(
      name,
    );
  if (!ok) continue;
  files['fufukara/' + name] = readFileSync(p);
}
for (const required of [
  'SKILL.md',
  'references/finding.md',
  'references/inbox.md',
  'assets/scene-study.json',
  'scripts/studio.py',
  'scripts/setup_models.py',
  'runtime/cli.mjs',
  'runtime/base.jsonl',
  'runtime/LICENSE',
  'agents/openai.yaml',
]) {
  assert.ok(files['fufukara/' + required], required);
}
const bytes = zipSync(files, { level: 8, mtime: new Date(2000, 0, 1) });
const check = unzipSync(bytes);
for (const [name, data] of Object.entries(files)) assert.ok(data.equals(check[name]));
mkdirSync('out', { recursive: true });
writeFileSync('out/fufukara-skill.zip', bytes);
console.log('Skill archive:', Object.keys(check).length, 'files,', bytes.byteLength, 'bytes');
