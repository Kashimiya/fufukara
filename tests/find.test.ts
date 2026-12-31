import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { choose, findSongs, parseAndroidLine, rank, requests, type Source } from '../tools/find.js';
import { ffmpeg } from '../tools/media.js';

const clock = {
  id: 'clock',
  title: '透明時計',
  artists: ['雨音', 'Rain Bell'],
  aliases: ['Clear Clock'],
  duration: 36000,
};
const original: Source = {
  provider: 'file',
  file: '01 - Clear Clock.mp3',
  title: '透明時計',
  artist: '雨音',
  duration: 36000,
};
const inst: Source = { ...original, file: '02 - Clear Clock_off_vocal.mp3' };
test('仅选一个可用同版候选，提示重名、错歌手和版本差异', () => {
  assert.equal(choose(clock, [original, inst]).status, 'compare-pair');
  assert.equal(choose(clock, [inst]).status, 'instrumental-only');
  assert.equal(choose(clock, [original]).status, 'separate');
  assert.equal(choose(clock, [{ ...original, artist: '雨音 & Guest' }]).status, 'review');
  assert.equal(choose(clock, [{ ...original, artist: 'Rain Bell Orchestra' }]).status, 'review');
  assert.equal(
    choose(clock, [{ ...original, artist: 'Rain Bell', title: '透明時計 ～オルゴール～' }]).status,
    'review',
  );
  assert.equal(choose(clock, [{ ...original, title: '透明時計 (PINK MIX)' }]).status, 'review');
  assert.equal(choose(clock, [{ ...original, title: '別の曲' }]).status, 'review');
  assert.equal(choose(clock, [{ ...original, duration: 87000 }]).status, 'review');
  const duplicates = choose(clock, [original, inst, { ...inst, file: 'Clear Clock 伴奏.flac' }]);
  assert.deepEqual(duplicates.ambiguous, ['instrumental']);
  assert.equal(duplicates.local.instrumental, null);
  assert.equal(duplicates.status, 'review');
  assert.equal(
    choose({ ...clock, duration: undefined }, [original, { ...inst, duration: 52000 }]).status,
    'check-mix',
  );
  assert.equal(choose(clock, [{ ...original, file: 'Clear Clock vocals only.wav' }]).status, 'review');
});
test('指定版次不可遗漏，允许全角字符与跨语言别名', () => {
  const live = { ...clock, edition: 'Live Mix' };
  assert.equal(choose(live, [original]).status, 'review');
  const a = { ...original, title: 'Ｃｌｅａｒ　Ｃｌｏｃｋ - Live Mix', artist: 'RainBell' };
  assert.equal(choose(live, [a]).status, 'separate');
  const b = { ...a, title: 'Clear Clock - Live Mix [반주]' };
  assert.equal(rank(live, b)?.role, 'instrumental');
  assert.equal(choose(live, [a, b]).status, 'compare-pair');
  assert.equal(choose(live, [{ ...a, title: 'Clear Clock - Live Mix (Remix)' }]).status, 'review');
  assert.equal(rank(clock, { provider: 'file', file: 'X:/雨音 - 透明時計/cover.png' })?.role, 'cover');
  assert.equal(rank(clock, { provider: 'file', file: 'X:/透明時計/lyrics.lrc' })?.role, 'lyrics');
  assert.equal(rank(clock, { provider: 'file', file: 'X:/song/cover.png' }), null);
  assert.throws(() => requests([clock, clock]));
  assert.throws(() => requests({ ...clock, artists: [] }));
  assert.throws(() => requests({ ...clock, region: '../jp' }));
});
test('短歌名要有完整边界，曲目目录中的 cover.jpg 可以选用', () => {
  const short = { ...clock, title: '파도', aliases: [], artists: ['바다'], edition: 'Live Mix' };
  const mp3 = {
    ...original,
    file: '바다 - 파도 (Live Mix) Inst.mp3',
    title: '파도 (Live Mix) Inst',
    artist: '바다',
  };
  const jpg = { provider: 'file' as const, file: 'D:/Music/바다 - 파도/cover.jpg' };
  const r = choose(short, [mp3, jpg]);
  assert.equal(r.local.instrumental, mp3.file);
  assert.equal(r.local.cover, jpg.file);
  assert.equal(rank(short, { ...mp3, file: 'xyz.mp3', title: '파도타기 (Live Mix)' }), null);
});
test('Android 共享媒体库保留本地路径、空格和逗号，不访问应用缓存', () => {
  const row = 'Row: 5 _id=431, title=透明時計, artist=雨音, album=雨, とき, duration=35900, _data=';
  const path = '/storage/emulated/0/Music/透明時計 (カラオケ).mp3';
  const m = parseAndroidLine(row + path)!;
  assert.equal(m.album, '雨, とき');
  assert.equal(choose(clock, [m]).local.instrumental, path);
  assert.equal(parseAndroidLine(row + '/data/data/demo/透明時計.mp3'), null);
  assert.equal(parseAndroidLine(row + '/storage/emulated/0/Android/data/demo/透明時計.mp3'), null);
  assert.equal(parseAndroidLine(row + '/storage/emulated/0/Music/../隐藏.mp3'), null);
});
test('成对发现无关文件名下的标签，保留坏文件提示，CLI 报告不覆盖', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'kara discovery '));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const sub = join(folder, '另一曲库');
  mkdirSync(sub);
  for (const [path, name, which] of [
    [folder, 'A', 'original'],
    [sub, 'B', 'instrumental'],
  ]) {
    const r = spawnSync(
      ffmpeg(),
      [
        '-loglevel',
        'error',
        '-i',
        resolve('mobile/public/demo/demo-bay/audio/' + which + '.mp3'),
        '-c',
        'copy',
        '-metadata',
        'title=透明時計' + (which === 'instrumental' ? '（伴奏）' : ''),
        '-metadata',
        'artist=雨音',
        join(path, name + '.mp3'),
      ],
      { windowsHide: true },
    );
    assert.equal(r.status, 0, r.stderr?.toString());
  }
  writeFileSync(join(sub, '透明時計.mp3'), 'bad');
  writeFileSync(join(folder, '透明時計.lrc'), '');
  writeFileSync(join(folder, 'ignored.bin'), '');
  const r = await findSongs([clock], { root: [folder, sub] });
  assert.equal(r.checked.files, 4);
  assert.equal(r.results[0].status, 'compare-pair');
  assert.ok(r.results[0].files.some((c) => c.review.includes('未能解码')));
  const input = join(folder, 'targets.json');
  writeFileSync(input, JSON.stringify(clock));
  const args = [
    resolve('skills/fufukara/runtime/cli.mjs'),
    'find',
    input,
    '--root',
    folder,
    '--root',
    sub,
    '--report',
    join(folder, 'report.json'),
  ];
  const cli = () => spawnSync(process.execPath, args, { encoding: 'utf8', windowsHide: true });
  const call = cli();
  assert.equal(call.status, 0, call.stderr);
  assert.equal(JSON.parse(call.stdout).tracks[0].status, 'compare-pair');
  assert.equal(cli().status, 1);
});
test('按厂牌编号和曲序找回无标题的录音，冲突或缺少身份时只列入复核', () => {
  const req = requests({ ...clock, release: { code: 'FFK-2123', original: 1, instrumental: 3 } })[0];
  const rip: Source = {
    provider: 'file',
    file: 'D:/Music/[FFK-2123] Single/Track03.flac',
    duration: 36000,
  };
  const a = rank(req, rip)!;
  assert.equal(a.role, 'instrumental');
  assert.deepEqual(a.releaseMatch, { code: 'FFK-2123', track: 3 });
  assert.equal(choose(req, [rip]).status, 'review');
  assert.equal(choose(req, [rip]).local.instrumental, null);
  assert.equal(rank(req, { ...rip, file: 'D:/Music/FFK-21230/Track03.mp3' }), null);
  assert.equal(rank(req, { ...rip, file: 'D:/Music/FFK-2123/Track02.wav' }), null);
  assert.equal(rank(req, { ...rip, file: 'D:/Music/FFK-2123/01.wav' })?.role, 'original');
  const known = {
    ...original,
    track: '03/04',
    catalogNumber: 'ffk2123',
    file: '03.mp3',
    title: '透明時計 Off Vocals',
  };
  assert.equal(choose(req, [known]).status, 'instrumental-only');
  assert.equal(choose(req, [{ ...known, catalogNumber: 'FFK-2124' }]).status, 'review');
  assert.equal(choose(req, [{ ...known, track: '01/04' }]).status, 'review');
  assert.equal(choose(req, [{ ...known, title: '透明時計' }]).status, 'review');
  assert.equal(choose(req, [{ ...known, track: '04/04' }]).status, 'review');
  assert.equal(
    choose(req, [{ ...known, file: 'D:/Music/FFK-2123/03.mp3', catalogNumber: 'x-other' }]).status,
    'review',
  );
  assert.throws(() => requests({ ...req, release: { code: 'FFK-2123', original: 1, instrumental: 1 } }));
  assert.throws(() => requests({ ...req, release: { code: 'https://example.invalid/123', original: 1 } }));
});
test('真实 FLAC 的大写唱片标签可检索，报告不携带无关标签', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'rip review '));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const r = spawnSync(
    ffmpeg(),
    [
      '-loglevel',
      'error',
      '-i',
      resolve('mobile/public/demo/demo-bay/audio/instrumental.mp3'),
      '-t',
      '10',
      '-map_metadata',
      '-1',
      '-metadata',
      'CATALOGNUMBER=CAT-6600',
      '-metadata',
      'TRACKNUMBER=03/04',
      '-metadata',
      'COMMENT=omit-this-private-note',
      join(folder, 'no-title.flac'),
    ],
    { windowsHide: true },
  );
  assert.equal(r.status, 0, r.stderr?.toString());
  const report = await findSongs(
    { ...clock, duration: 10000, release: { code: 'CAT-6600', original: 1, instrumental: 3 } },
    { root: [folder] },
  );
  assert.equal(report.results[0].files[0]?.role, 'instrumental', JSON.stringify(report));
  assert.deepEqual(report.results[0].files[0]?.releaseMatch, { code: 'CAT-6600', track: 3 });
  assert.doesNotMatch(JSON.stringify(report), /omit-this-private-note/);
});
test('目录只作线索，不返回试听地址，网络失败不丢失本地候选', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      results: [
        {
          artistName: '雨音',
          trackName: '透明時計',
          trackTimeMillis: 36000,
          previewUrl: 'https://invalid.invalid/irrelevant.mp3',
          trackViewUrl: 'https://music.apple.com/jp/album/sample',
        },
        { artistName: '雨音', trackName: '透明時計 (Instrumental)', trackTimeMillis: 36000 },
      ],
    }),
  );
  const folder = mkdtempSync(join(tmpdir(), 'song library '));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const r = await findSongs(clock, { root: [folder], catalog: true });
  assert.equal(mock.mock.callCount(), 1);
  assert.equal(r.results[0].status, 'missing');
  assert.equal(r.results[0].catalog.instrumental.length, 1);
  assert.doesNotMatch(JSON.stringify(r), /previewUrl|irrelevant/);
  mock.mock.mockImplementation(async () => {
    throw new TypeError('offline');
  });
  writeFileSync(join(folder, '透明時計.lrc'), 'lyrics');
  const second = await findSongs(clock, { root: [folder], catalog: true });
  assert.match(second.warnings.join(''), /offline/);
  assert.ok(second.results[0].local.lyrics);
});
