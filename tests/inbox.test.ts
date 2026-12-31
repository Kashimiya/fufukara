import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { driveItem } from '../tools/inbox.js';
const cli = resolve('skills/fufukara/runtime/cli.mjs');
const first = resolve('mobile/public/demo/demo-bay/audio/original.mp3');
const second = resolve('mobile/public/demo/demo-bay/audio/instrumental.mp3');
function sandbox(t: test.TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'fufu-inbox '));
  const inbox = join(dir, '本地素材');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  function k(args: string[], exit = 0) {
    const r = spawnSync(process.execPath, [cli, ...args], {
      cwd: dir,
      env: {
        ...process.env,
        FUFUKARA_HOME: dir,
        FUFUKARA_MUSIC_DIRS: join(dir, 'empty'),
        FUFUKARA_INBOX: inbox,
      },
      windowsHide: true,
      encoding: 'utf8',
      timeout: 30000,
    });
    assert.equal(r.status, exit, r.stderr + ' ' + r.stdout);
    return r.stdout ? JSON.parse(r.stdout) : r.stderr;
  }
  return { dir, inbox, k };
}
test('个人 Drive 链接只识别项目与类型，未通过连接器获取时不落盘、不声称已下载', (t) => {
  const { inbox, k } = sandbox(t);
  const id = 'abc_def-21456';
  for (const [path, kind] of [
    ['file/d/' + id + '/view?usp=sharing', 'file'],
    ['drive/u/1/folders/' + id + '?resourcekey=example', 'folder'],
    ['open?id=' + id, 'unknown'],
  ]) {
    assert.deepEqual(k(['inbox', 'https://drive.google.com/' + path]), {
      status: 'needs-connector',
      provider: 'google-drive',
      kind,
      id,
    });
  }
  assert.equal(existsSync(inbox), false);
  for (const url of [
    'https://example.invalid/file/d/' + id,
    'https://drive.google.com.malicious.invalid/file/d/' + id,
    'https://name@drive.google.com/file/d/' + id,
    'http://drive.google.com/file/d/' + id,
    'https://drive.google.com/open?id=' + id + '&id=' + id,
    'https://drive.google.com/drive/my-drive',
    'https://drive.google.com/file/d/small',
    'https://drive.google.com/file/d/../..',
  ])
    assert.throws(() => driveItem(url));
  assert.match(k(['inbox', 'https://example.invalid/some-video.mp4'], 1), /只识别/);
  assert.equal(existsSync(inbox), false);
});
test('已授权原件支持独立文件名与大小校验，按内容去重，同名不同版本共存', (t) => {
  const { dir, inbox, k } = sandbox(t);
  const file = join(dir, 'received.bin');
  copyFileSync(first, file);
  const flags = ['--name', '星乃 - 夜の窓.mp3', '--bytes', String(statSync(first).size)];
  const current = k(['inbox', file, ...flags]);
  assert.equal(current.failed, 0);
  assert.equal(current.files[0].status, 'stored');
  const target = current.files[0].file;
  assert.equal(basename(target), '星乃 - 夜の窓.mp3');
  assert.deepEqual(readFileSync(target), readFileSync(file));
  const again = k(['inbox', first]);
  assert.equal(again.files[0].file, target);
  assert.equal(again.files[0].status, 'existing');
  assert.equal(readdirSync(inbox).length, 1);
  writeFileSync(join(dir, 'songs.json'), JSON.stringify({ title: '夜の窓', artists: ['星乃'] }));
  const found = k(['find', 'songs.json']);
  assert.equal(found.results[0].local.original, target);
  const other = k(['inbox', second, '--name', '星乃 - 夜の窓.mp3']);
  assert.equal(other.files[0].status, 'stored');
  assert.notEqual(other.files[0].file, target);
  assert.deepEqual(readFileSync(target), readFileSync(file));
  assert.equal(readdirSync(inbox).length, 2);
  assert.equal(k(['find', 'songs.json']).results[0].status, 'review');
});
test('批量导入隔离无效附件，拒绝逃逸、伪装或截断，不覆盖后来改动的文件', (t) => {
  const { dir, inbox, k } = sandbox(t);
  writeFileSync(join(dir, 'bad.mp3'), 'not audio');
  const r = k(['inbox', first, 'bad.mp3', second], 1);
  assert.equal(r.failed, 1);
  assert.deepEqual(
    r.files.map((x: any) => x.status),
    ['stored', 'failed', 'stored'],
  );
  assert.equal(k(['inbox', first, '--bytes', '7'], 1).failed, 1);
  for (const name of ['../malicious.mp3', 'C:\\outside.mp3', 'other.vbs', 'video.mp4.exe', 'bad\nfile.mp3'])
    assert.equal(k(['inbox', first, '--name', name], 1).failed, 1);
  assert.equal(readdirSync(inbox).length, 2);
  assert.ok(!readdirSync(inbox).some((f) => f.startsWith('.incoming-')));
  const modified = r.files[0].file;
  writeFileSync(modified, 'owner edit');
  assert.equal(k(['inbox', first], 1).failed, 1);
  assert.equal(readFileSync(modified, 'utf8'), 'owner edit');
});
