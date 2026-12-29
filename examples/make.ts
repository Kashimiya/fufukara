/** Compile the two original practice arrangements with the same entry points as a personal song. */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { dictionary } from '../tools/lexicon.js';
import { assetsFor, ffmpeg, compareTracks } from '../tools/media.js';
import { compileSong, type Draft } from '../tools/compiler.js';

const out = resolve('out');
const pub = 'mobile/public/demo';
mkdirSync(out + '/guide', { recursive: true });
mkdirSync(pub, { recursive: true });
const lex = dictionary(readFileSync('lexicon/base.jsonl', 'utf8'));
const catalog = [];
for (const name of ['bay', 'pulse']) {
  const src = resolve('examples/' + name + '.json');
  const d = JSON.parse(readFileSync(src, 'utf8')) as Draft;
  const base = resolve('examples/assets/' + name + '.mp3');
  const guide = resolve(out, 'guide', name + '.mp3');
  // Non-pitched, very short click at each authored cue. There are no vocals in these examples.
  const clicks = Buffer.alloc(d.song.duration * 48 * 2);
  let seed = 4518;
  for (const row of d.lines)
    for (const at of row.times!) {
      const start = at * 48;
      for (let i = 0; i < 1850; i++) {
        seed = (seed * 16807) % 2147483647;
        const impulse = (seed / 2147483647 - 0.5) * Math.exp(-i / 315) * (at === row.at ? 15000 : 9600);
        clicks.writeInt16LE(Math.round(impulse), 2 * (start + i));
      }
    }
  execFileSync(
    ffmpeg(),
    [
      '-loglevel',
      'error',
      '-nostdin',
      '-y',
      '-i',
      base,
      '-f',
      's16le',
      '-ar',
      '48000',
      '-ac',
      '1',
      '-i',
      'pipe:0',
      '-filter_complex',
      '[1:a]highpass=f=800,lowpass=f=5900[cue];[0:a][cue]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.94:level=0:latency=1',
      '-map_metadata',
      '-1',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '160k',
      guide,
    ],
    { input: clicks, windowsHide: true },
  );
  const media = assetsFor(d, src);
  const r = await compileSong(d, media, lex);
  const folder = pub + '/' + d.song.id;
  mkdirSync(folder, { recursive: true });
  writeFileSync(out + '/' + name + '.ktvpkg', r.bytes);
  writeFileSync(folder + '/score.json', JSON.stringify(r.pack));
  for (const f of Object.values(media)) {
    const target = folder + '/' + f.name;
    mkdirSync(resolve(target, '..'), { recursive: true });
    writeFileSync(target, f.bytes);
  }
  catalog.push({ manifest: r.pack.manifest, key: r.key });
  console.log(r.report, compareTracks(guide, base));
}
writeFileSync(pub + '/catalog.json', JSON.stringify(catalog));
