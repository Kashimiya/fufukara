import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { unzipSync } from 'fflate';
import { findSongs } from '../tools/find.js';
import { ffmpeg, probe } from '../tools/media.js';

const cli = resolve('skills/fufukara/runtime/cli.mjs');
const original = resolve('mobile/public/demo/demo-bay/audio/original.mp3');
const backing = resolve('mobile/public/demo/demo-bay/audio/instrumental.mp3');
function recording(t: test.TestContext, name: string, mode: 'pair' | 'single' | 'silent') {
  const dir = mkdtempSync(join(tmpdir(), 'fufu local video '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  // Original project practice tracks under a plain, five-second color card.
  const options = ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=64x64:r=5:d=5'];
  if (mode !== 'silent') options.push('-i', original);
  if (mode === 'pair') options.push('-i', backing);
  options.push(
    '-map',
    '0:v:0',
    '-c:v',
    'mpeg4',
    '-t',
    '5',
    '-metadata',
    'title=小さな信号',
    '-metadata',
    'artist=キツネ',
    '-metadata',
    'comment=do-not-export',
  );
  if (mode !== 'silent')
    options.push(
      '-map',
      '1:a:0',
      '-c:a',
      mode === 'pair' ? 'copy' : 'aac',
      '-metadata:s:a:0',
      'title=Guide',
      '-metadata:s:a:0',
      'language=jpn',
    );
  if (mode === 'pair') options.push('-map', '2:a:0', '-metadata:s:a:1', 'title=Instrumental');
  const r = spawnSync(ffmpeg(), [...options, join(dir, name)], { encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  function command(args: string[], ok = true) {
    const result = spawnSync(process.execPath, [cli, ...args], {
      cwd: dir,
      windowsHide: true,
      encoding: 'utf8',
      timeout: 30000,
    });
    assert.equal(result.status, ok ? 0 : 1, result.stderr);
    return ok ? JSON.parse(result.stdout) : result.stderr;
  }
  const draft = JSON.parse(readFileSync('skills/fufukara/assets/mini.json', 'utf8'));
  draft.files = { original: { path: name } };
  const save = () => writeFileSync(join(dir, 'draft.json'), JSON.stringify(draft));
  save();
  return { dir, draft, save, command };
}
const search = { title: '小さな信号', artists: ['キツネ'], duration: 5000 };

test('本地单轨视频可以直接制包或另存为 MP3，标签与画面留在原件', async (t) => {
  const name = '自用 演唱.mp4';
  const { dir, command } = recording(t, name, 'single');
  const source = readFileSync(join(dir, name));
  const row = (await findSongs(search, { root: [dir] })).results[0];
  assert.equal(row.local.original, join(dir, name));
  const [meta] = command(['probe', name]);
  assert.equal(meta.audioTracks.length, 1);
  assert.equal(meta.audioTracks[0].number, 1);
  assert.equal(meta.audioTracks[0].codec, 'aac');
  const r = command(['extract', name, 'guide.mp3']);
  assert.equal(r.mode, 'encode');
  assert.ok(Math.abs(r.duration - 5000) < 200);
  assert.equal(probe(join(dir, 'guide.mp3')).codec, 'mp3');
  assert.equal(probe(join(dir, 'guide.mp3')).width, undefined);
  const audio = readFileSync(join(dir, 'guide.mp3'));
  assert.ok(!audio.includes('do-not-export'));
  assert.ok(!audio.includes('小さな信号'));
  assert.match(command(['extract', name, 'guide.mp3'], false), /已存在/);
  assert.deepEqual(readFileSync(join(dir, 'guide.mp3')), audio);
  assert.equal(command(['build', 'draft.json', 'out.ktvpkg']).mode, '单轨');
  const files = unzipSync(readFileSync(join(dir, 'out.ktvpkg')));
  assert.deepEqual(Buffer.from(files['audio/original.mp3']), audio);
  assert.ok(!Object.keys(files).some((f) => f.includes(name) || f.endsWith('.mp4')));
  assert.ok(!Buffer.from(files['manifest.json']).includes(name));
  assert.deepEqual(readFileSync(join(dir, name)), source);
});

test('本地多轨视频要求明确选择，原唱与伴奏可以来自同一容器的不同轨', async (t) => {
  const name = '双轨.mkv';
  const { dir, command, draft, save } = recording(t, name, 'pair');
  const [meta] = command(['probe', name]);
  assert.deepEqual(
    meta.audioTracks.map((s: any) => [s.number, s.title]),
    [
      [1, 'Guide'],
      [2, 'Instrumental'],
    ],
  );
  assert.equal(meta.audioTracks[0].language, 'jpn');
  const report = (await findSongs(search, { root: [dir] })).results[0];
  assert.equal(report.status, 'review');
  assert.equal(report.files[0].audioTracks?.length, 2);
  assert.match(command(['extract', name, 'bad.mp3'], false), /多条音轨/);
  for (const n of ['0', '-2', '1.5', '3', 'NaN'])
    assert.match(command(['extract', name, 'bad.mp3', '--track=' + n], false), /音轨序号/);
  assert.equal(existsSync(join(dir, 'bad.mp3')), false);
  assert.match(command(['build', 'draft.json', 'bad.ktvpkg'], false), /多条音轨/);
  draft.files.original.audioTrack = 1;
  draft.files.instrumental = { path: name, audioTrack: 1 };
  save();
  assert.match(command(['build', 'draft.json', 'bad.ktvpkg'], false), /同一轨/);
  assert.equal(existsSync(join(dir, 'bad.ktvpkg')), false);
  draft.files.instrumental.audioTrack = 2;
  save();
  assert.equal(command(['build', 'draft.json', 'ok.ktvpkg']).mode, '双轨');
  assert.equal(command(['verify', 'ok.ktvpkg']).mode, '双轨');
  const entries = unzipSync(readFileSync(join(dir, 'ok.ktvpkg')));
  assert.notDeepEqual(entries['audio/original.mp3'], entries['audio/instrumental.mp3']);
  for (const [num, role] of [
    ['1', 'original'],
    ['2', 'instrumental'],
  ]) {
    const r = command(['extract', name, role + '.mp3', '--track', num]);
    assert.equal(r.track, Number(num));
    assert.equal(r.mode, 'copy');
    assert.deepEqual(
      Buffer.from(entries['audio/' + role + '.mp3']),
      readFileSync(join(dir, role + '.mp3')),
    );
  }
});
test('无声视频、非本地地址和伪装成视频的播放列表均不生成音轨', (t) => {
  const { dir, command } = recording(t, 'silent.mp4', 'silent');
  assert.match(command(['extract', 'silent.mp4', 'out.mp3'], false), /没有可用音轨/);
  assert.match(command(['extract', 'silent.mp4', 'out.wav'], false), /mp3/);
  for (const source of ['https://example.invalid/track.mp4', '//server/movie.mp4', 'file:///song.mp4']) {
    assert.match(command(['extract', source, 'out.mp3'], false), /本机文件/);
  }
  writeFileSync(join(dir, 'not-video.mp4'), 'ffconcat version 1.0\nfile silent.mp4\n');
  assert.match(command(['extract', 'not-video.mp4', 'out.mp3'], false), /检查失败/);
  assert.ok(!existsSync(join(dir, 'out.mp3')));
});
