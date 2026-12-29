import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unzipSync, zipSync } from 'fflate';
import { parseManifest, parseScore, indexAt, liveEffects, SCENES } from '../shared/model.js';
import { loadArchive } from '../shared/pack.js';
import { compileSong, type Draft, makeLines } from '../tools/compiler.js';
import { cueToMedia, mediaToCue, currentLine, highlight, chooseMode } from '../shared/clock.js';
import { emptyChanges, mark } from '../shared/changes.js';
import { decide, type Item } from '../mobile/storage.js';

const source: Draft = {
  song: {
    id: 'take',
    revision: 1,
    title: '天空',
    lang: 'ja',
    artists: ['A', 'B'],
    timing: 'word',
    duration: 12000,
  },
  lines: [
    { id: 'first', at: 500, end: 1400, text: 'そら', times: [500, 800] },
    { id: 'second', at: 7200, end: 8600, text: 'はる', times: [7200, 7500] },
  ],
  events: [
    { line: 'first', effect: 'wings', duration: 2500, meaning: '白羽' },
    { line: 'second', effect: 'fallen', duration: 2200 },
  ],
};
const candidate = await compileSong(source, {}, []);
const pack = candidate.pack,
  m = pack.manifest;
test('纯提词包完全确定，读回含多歌手和演出语境', async () => {
  assert.deepEqual((await compileSong(source, {}, [])).bytes, candidate.bytes);
  assert.deepEqual((await loadArchive(candidate.bytes)).pack, pack);
  assert.equal(pack.events[0].meaning, '白羽');
  assert.deepEqual(m.song.artists, ['A', 'B']);
  assert.equal(chooseMode(pack, false, false), 'room');
});
test('完整性、路径、未知附件和漏文件的校验都在入库前', async () => {
  const entries = unzipSync(candidate.bytes);
  const bad = entries['lyrics.json'].slice();
  bad[1] ^= 1;
  await assert.rejects(loadArchive(zipSync({ ...entries, 'lyrics.json': bad })), /校验失败/);
  for (const name of [
    '../hello.png',
    'cover.svg',
    'code.js',
    '/lyrics.json',
    'audio\\original.mp3',
    'unexpected/manifest.json',
  ]) {
    await assert.rejects(loadArchive(zipSync({ ...entries, [name]: new Uint8Array([1]) })), /未识别/);
  }
  delete entries['stage.json'];
  await assert.rejects(loadArchive(zipSync(entries)), /清单/);
  await assert.rejects(loadArchive(new Uint8Array()), /为空/);
});
test('同录音更新不会自动抹掉本地改词和标记', () => {
  const existing = { key: candidate.key, manifest: m } as Item;
  assert.equal(decide(undefined, emptyChanges(), candidate), 'add');
  assert.equal(decide(existing, emptyChanges(), candidate), 'same');
  const c = structuredClone(candidate);
  c.key = 'other';
  assert.throws(() => decide(existing, emptyChanges(), c), /同号/);
  c.pack.manifest.song.revision++;
  assert.equal(decide(existing, emptyChanges(), c), 'update');
  c.pack.lines[0].text = '异文';
  assert.throws(() => decide(existing, mark(emptyChanges(), pack.lines[0]), c), /修正未能/);
});
test('双音轨时间基准可逆，校时不改变音频位置', () => {
  const p = structuredClone(pack);
  p.manifest.files.instrumental = {
    name: 'audio/instrumental.mp3',
    duration: 12600,
    offset: 600,
    size: 1,
    sha256: '0'.repeat(64),
  };
  for (const user of [-1200, -100, 0, 500]) {
    const a = cueToMedia(p, 'instrumental', 3700, user);
    assert.equal(mediaToCue(p, 'instrumental', a, user), 3700);
    assert.equal(mediaToCue(p, 'instrumental', a, user + 100), 3800);
  }
  assert.equal(chooseMode(p, true, false), 'room');
  assert.equal(chooseMode(p, false, false), 'instrumental');
  assert.equal(chooseMode(p, true, true), 'manual');
});
test('主歌、长间奏预读、跳句、倒带、暂停都由同一个时间点决定', () => {
  assert.equal(indexAt(pack.lines, 799), 0);
  assert.equal(currentLine(pack, 6200), 1);
  assert.equal(currentLine(pack, 4000), 0);
  assert.equal(liveEffects(pack.events, 499).length, 0);
  assert.equal(liveEffects(pack.events, 500)[0].effect, 'wings');
  assert.equal(liveEffects(pack.events, 3000).length, 0);
  assert.equal(liveEffects(pack.events, 8500)[0].effect, 'fallen');
  assert.deepEqual(liveEffects(pack.events, 899), liveEffects(pack.events, 899));
  assert.equal(highlight(pack.lines[0], 650).amount, 0.5);
  assert.equal(highlight(pack.lines[0], 1400).amount, 1);
  assert.equal(highlight(pack.lines[0], 450).amount, 0);
});
test('所有舞台效果仅允许声明式数据，并限制同时叠加', () => {
  for (const effect of SCENES)
    assert.doesNotThrow(() => parseScore(m, pack.lines, [{ ...pack.events[0], effect }]));
  for (const prop of [
    { at: 1400 },
    { line: 'other' },
    { duration: -1 },
    { power: 1.1 },
    { effect: 'javascript:alert()' },
    { tint: 'url(https://bad/)' },
  ]) {
    assert.throws(() => parseScore(m, pack.lines, [{ ...pack.events[0], ...prop }]), /舞台/);
  }
  assert.throws(() => parseScore(m, pack.lines, Array(3).fill(pack.events[0])), /叠加/);
});
test('字段错位或时值错误无法混进播放路径', () => {
  for (const broken of [
    { id: 'constructor' },
    { revision: 0 },
    { artists: [] },
    { theme: 'remote' },
    { duration: 0 },
    { color: 'red' },
    { lang: '??' },
  ]) {
    assert.throws(() => parseManifest({ ...m, song: { ...m.song, ...broken } }));
  }
  for (const patch of [{ end: 300 }, { at: -1 }, { id: 'second' }, { text: ' ' }, { units: [] }]) {
    assert.throws(() => parseScore(m, [{ ...pack.lines[0], ...patch }, pack.lines[1]], pack.events));
  }
  assert.throws(
    () => makeLines({ ...source, lines: [{ ...source.lines[0], times: [500] }] }, []),
    /一一对应/,
  );
  assert.throws(
    () => parseScore({ ...m, song: { ...m.song, timing: 'line' } }, pack.lines, pack.events),
    /不能伪造/,
  );
});
for (const sample of ['bay', 'pulse'])
  test('完整双轨与封面 · ' + sample, async () => {
    const b = readFileSync('out/' + sample + '.ktvpkg');
    const loaded = await loadArchive(b);
    assert.equal(loaded.pack.events.length, 6);
    assert.ok(loaded.media.original && loaded.media.instrumental && loaded.media.cover);
    assert.equal(Buffer.from(loaded.media.cover).readUInt32LE(4), loaded.media.cover.length - 8);
    assert.equal(chooseMode(loaded.pack, false, false), 'original');
    assert.ok(loaded.pack.lines.every((x) => x.translation && x.units.length));
  });
