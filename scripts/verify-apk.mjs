import { unzipSync } from 'fflate';
import { readFileSync, readdirSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
const apk = readFileSync(
  process.argv[2]?.endsWith('.apk') ? process.argv[2] : 'android/app/build/outputs/apk/debug/app-debug.apk',
);
const entries = unzipSync(apk);
const dist = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => (f.parentPath + '/' + f.name).replaceAll('\\', '/').slice(5));
const names = Object.keys(entries)
  .filter((k) => k.startsWith('assets/'))
  .map((k) => k.slice(7));
assert.deepEqual(names.sort(), dist.sort(), 'Android and web versions differ');
for (const name of names) {
  const src = readFileSync('dist/' + name);
  assert.ok(src.equals(entries['assets/' + name]), 'Content mismatch: ' + name);
  if (name.endsWith('.js'))
    assert.ok(
      !/JA_ROMAJI_TABLE|KO_SYLLABLE_TABLE|koreanPhonology|hdemucs_high_trained|MMS_FA|[A-Z]:\\Users\\/.test(
        src.toString(),
      ),
      'Unexpected authoring data in ' + name,
    );
}
console.log({
  files: names.length,
  bytes: apk.length,
  sha256: createHash('sha256').update(apk).digest('hex'),
});
