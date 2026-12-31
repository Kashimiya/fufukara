import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { zipSync, strToU8 } from 'fflate';
import { alignmentKey, applyTiming } from '../tools/apply-timing.js';
import { type Draft, compileSong } from '../tools/compiler.js';
import { loadArchive } from '../shared/pack.js';
import { highlight } from '../shared/clock.js';
import { parseScore } from '../shared/model.js';
import { emptyChanges } from '../shared/changes.js';
import { decide, type Item } from '../mobile/storage.js';

const demo: Draft = JSON.parse(readFileSync('skills/fufukara/assets/mini.json', 'utf8'));
const skill = resolve('skills/fufukara/runtime/cli.mjs');
function temp(t: test.TestContext) {
  const folder = mkdtempSync(join(tmpdir(), 'fufu test '));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}
function invoke(dir: string, argv: string[], ok = true) {
  const r = spawnSync(process.execPath, [skill, ...argv], {
    cwd: dir,
    env: { ...process.env, FUFUKARA_HOME: dir },
    encoding: 'utf8',
    windowsHide: true,
    timeout: 45000,
  });
  assert.equal(r.status, ok ? 0 : 1, r.stderr || String(r.error));
  return ok ? JSON.parse(r.stdout) : r.stderr;
}
test('手翻舞台小样可以随 Skill 携带并离线构建', async (t) => {
  const folder = temp(t);
  const r = invoke(folder, [
    'build',
    resolve('skills/fufukara/assets/scene-study.json'),
    'rooftop.ktvpkg',
    '--base-only',
  ]);
  assert.equal(r.lines, 5);
  assert.equal(r.timing, 'manual');
  assert.equal(r.events, 4);
  const { pack } = await loadArchive(readFileSync(join(folder, 'rooftop.ktvpkg')));
  assert.deepEqual(
    pack.events.map((e) => e.effect),
    ['breeze', 'hearts', 'disco', 'verdict'],
  );
  assert.ok(pack.lines.every((l) => l.units.every((u) => u.at === undefined)));
  assert.deepEqual(Object.keys(pack.manifest.files).sort(), ['lyrics', 'stage']);
  const draft = resolve('skills/fufukara/assets/scene-study.json');
  const raw = invoke(folder, ['story', draft]);
  assert.equal(raw.lines.length, 5);
  assert.ok(!JSON.stringify(raw).includes('rooftop-mail'));
  assert.deepEqual(invoke(folder, ['story', 'rooftop.ktvpkg']), raw);
  const review = invoke(folder, ['story', 'rooftop.ktvpkg', '--detail']);
  assert.deepEqual(review, invoke(folder, ['story', draft, '--detail']));
  assert.equal(review.cues.length, 4);
  assert.deepEqual(review.quietLines, [1]);
  assert.equal(review.cues.at(-1).after.length, 0);
});
test('自包含 Skill，在含空格路径制包，输出已存在时不覆盖', async (t) => {
  const tmp = temp(t),
    input = join(tmp, '原始 草稿.json');
  writeFileSync(input, JSON.stringify(demo));
  const r = invoke(tmp, ['build', input, '试唱.ktvpkg']);
  assert.equal(r.lines, 1);
  assert.equal(r.events, 1);
  assert.equal(invoke(tmp, ['verify', '试唱.ktvpkg']).key, r.key);
  assert.match(invoke(tmp, ['build', input, '试唱.ktvpkg'], false), /已存在/);
  const raw = await loadArchive(readFileSync(join(tmp, '试唱.ktvpkg')));
  const l = raw.pack.lines[0];
  assert.equal(l.writing!.join(''), l.text);
  assert.deepEqual(highlight(l, 1000, 'original'), { idx: 0, amount: 0.5 });
  assert.deepEqual(highlight(l, 1000, 'roman'), { idx: 1, amount: 0 });
  assert.throws(() => parseScore(raw.pack.manifest, [{ ...l, writing: ['错'] }], raw.pack.events), /映射/);
});
test('手改和长期偏好分开，私有字典独立、版本化且可复现', async (t) => {
  const tmp = temp(t);
  const edit = {
    line: 'sky-a',
    unit: 'u1',
    original: '空の色',
    read: 'so',
    lang: 'ja',
    cue: '所',
    remember: true,
    gap: 'join',
  };
  const p = {
    format: 'fufukara-edits',
    version: 1,
    songId: demo.song.id,
    title: demo.song.title,
    artists: demo.song.artists,
    revision: 1,
    marks: [],
    corrections: [edit, { ...edit, read: 'ra', unit: 'u2', cue: '啦', remember: false }],
  };
  writeFileSync(
    join(tmp, 'phone.fufupatch'),
    JSON.stringify({ format: 'fufukara-backup', version: 1, songs: [p] }),
  );
  const profile = invoke(tmp, ['learn', 'phone.fufupatch']);
  assert.equal(profile.confirmed, 1);
  assert.equal(invoke(tmp, ['learn', 'phone.fufupatch']).unchanged, true);
  assert.equal(readdirSync(join(tmp, 'lexicon')).length, 1);
  assert.equal(invoke(tmp, ['profile']).personal, 1);
  assert.equal(invoke(tmp, ['lookup', 'ja', 'so']).preferred, '所');
  assert.equal(invoke(tmp, ['lookup', 'ja', 'ra']).preferred, '拉');
  assert.equal(invoke(tmp, ['lookup', 'ja', 'so', '--base-only']).preferred, '索');
  writeFileSync(join(tmp, 'new.json'), JSON.stringify({ ...demo, song: { ...demo.song, revision: 2 } }));
  const outcome = invoke(tmp, ['build', 'new.json', 'new.ktvpkg', '--patch', 'phone.fufupatch']);
  assert.equal(outcome.protected, 2);
  const { pack } = await loadArchive(readFileSync(join(tmp, 'new.ktvpkg')));
  assert.deepEqual(
    pack.lines[0].units.slice(0, 2).map((u) => u.cue),
    ['所', '啦'],
  );
  const dup = { ...p, corrections: [edit, { ...edit, cue: '锁', unit: 'u3' }] };
  writeFileSync(join(tmp, 'other.json'), JSON.stringify([dup]));
  assert.match(invoke(tmp, ['learn', 'other.json'], false), /不同的长期偏好/);
  assert.equal(readdirSync(join(tmp, 'lexicon')).length, 1);
});
test('候选对齐按版本、原文、读音绑定，需复听的行不能自动应用', () => {
  const d = structuredClone(demo);
  delete d.lines[0].times;
  d.events = [];
  d.song.timing = 'line';
  const proposal = {
    format: 'fufukara-alignment-proposal',
    version: 1,
    songId: d.song.id,
    revision: d.song.revision,
    key: alignmentKey(d, []),
    duration: d.song.duration,
    lines: [{ id: 'sky-a', times: [500, 1000, 1500, 2100, 2650], end: 2900, review: true }],
  };
  assert.throws(() => applyTiming(d, proposal, [], []), /回听/);
  const timed = applyTiming(d, proposal, ['sky-a'], []);
  assert.equal(timed.song.timing, 'word');
  assert.equal(d.song.timing, 'line');
  assert.throws(() => applyTiming(d, { ...proposal, revision: 2 }, ['sky-a'], []), /不符/);
  d.lines[0].reading = 'そらの うた';
  assert.throws(() => applyTiming(d, proposal, ['sky-a'], []), /不符/);
});
test('旧项目真实的随机附件名、N:M 读音和来源归档均可迁移', async (t) => {
  const tmp = temp(t);
  const audio = 'recording-008dd0.mp3',
    cover = 'recording-008dd0.webp';
  const m = {
    format: 'ktvpkg',
    version: 1,
    track: { title: '空', language: 'ja', durationMs: 36000 },
    entries: { audio, cover },
  };
  const lyric = {
    version: 1,
    timeline: {
      hasWordTiming: true,
      words: [{ text: '空', start: 0, dur: 1800 }],
      lines: [{ words: [0] }],
    },
    romajiTimeline: {
      words: [
        { text: 'so', start: 0, dur: 600 },
        { text: 'ra', start: 600, dur: 1200 },
      ],
    },
    romajiMap: { pairs: [{ orig: 0, roma: [0, 1] }] },
    activeGroupingId: 'a',
    groupings: [{ id: 'a', segments: [[0]] }],
    homophones: { entries: [{ char: '所', source: 'user' }, { char: '拉' }] },
  };
  const old = zipSync({
    'manifest.json': strToU8(JSON.stringify(m)),
    'lyric.json': strToU8(JSON.stringify(lyric)),
    [audio]: readFileSync('examples/assets/bay.mp3'),
    [cover]: readFileSync('examples/assets/bay.webp'),
    'source/ignored.txt': strToU8('archive'),
  });
  writeFileSync(join(tmp, 'v1.ktvpkg'), old);
  invoke(tmp, ['upgrade', 'v1.ktvpkg', 'v2.ktvpkg']);
  const upgraded = await loadArchive(readFileSync(join(tmp, 'v2.ktvpkg')));
  assert.ok(upgraded.media.original && upgraded.media.cover);
  assert.deepEqual(upgraded.pack.lines[0].writing, ['空', '']);
  assert.equal(upgraded.pack.lines[0].units[0].cue, '所');
  const current = { manifest: upgraded.pack.manifest, key: upgraded.key } as Item;
  const smaller = await compileSong(
    { ...demo, song: { ...demo.song, id: current.manifest.song.id, revision: 2 } },
    {},
    [],
  );
  assert.throws(() => decide(current, emptyChanges(), smaller), /缺少已有音频/);
});
