import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { check, displayError } from '../shared/model.js';
import { assertLocal, extractVideo, probe, videoContainer } from './media.js';

export const extractionDirectory = 'fufukara-MP3';
function preferences() {
  return resolve(process.env.FUFUKARA_HOME || join(homedir(), '.fufukara'), 'source-folder.json');
}
function directory(input: string) {
  assertLocal(input);
  const folder = resolve(input);
  check(
    existsSync(folder) && lstatSync(folder).isDirectory(),
    '本地素材目录不存在或不是普通目录，请核对路径',
  );
  const root = realpathSync(folder);
  assertLocal(root);
  return root;
}
export function sourceFolder() {
  const file = preferences();
  if (!existsSync(file)) return null;
  check(lstatSync(file).isFile(), '本地目录配置无效');
  const config = JSON.parse(readFileSync(file, 'utf8'));
  check(
    config?.version === 1 && (config.directory === null || typeof config.directory === 'string'),
    '本地目录配置无效',
  );
  if (config.directory === null) return null;
  return directory(config.directory);
}
/** Private, atomic preference. A temporary --root never changes this setting. */
export function configureFolder(input?: string, reset = false) {
  check(!input || !reset, '不能同时选择和重置目录');
  if (input === undefined && !reset) return { directory: sourceFolder() };
  const target = reset ? null : directory(input!);
  const file = preferences();
  if (existsSync(file)) {
    check(
      lstatSync(file).isFile() && JSON.parse(readFileSync(file, 'utf8'))?.version === 1,
      '请先检查本地目录配置',
    );
  }
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const temp = join(dirname(file), '.source-' + randomUUID() + '.tmp');
  try {
    writeFileSync(temp, JSON.stringify({ version: 1, directory: target }, null, 2) + '\n', {
      flag: 'wx',
      mode: 0o600,
    });
    renameSync(temp, file);
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
  return { directory: target };
}
type WriteNew = (path: string, data: Uint8Array) => void;
function outputFolder(root: string, parts: string[]) {
  let folder = root;
  for (const part of [extractionDirectory, ...parts]) {
    folder = join(folder, part);
    if (!existsSync(folder)) mkdirSync(folder);
    check(lstatSync(folder).isDirectory(), '输出目录冲突或指向链接，未写入');
  }
  return folder;
}
function storeMP3(root: string, parts: string[], source: string, bytes: Buffer, write: WriteNew) {
  const folder = outputFolder(root, parts);
  const stem = basename(source, extname(source));
  let dest = join(folder, stem + '.mp3');
  // A revised video or two containers with the same base name must not clobber
  // an earlier take or an owner's edits. Compare actual generated audio bytes.
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!existsSync(dest)) {
      write(dest, bytes);
      return { output: dest, status: 'created' as const };
    }
    const existing = lstatSync(dest);
    check(existing.isFile(), '输出位置不是普通文件');
    if (existing.size === bytes.length && readFileSync(dest).equals(bytes))
      return { output: dest, status: 'existing' as const };
    const suffix = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
    dest = join(folder, stem + ' (' + suffix + ').mp3');
  }
  throw new Error('文件名冲突，保留现有文件');
}
/** Convert only the videos in the explicitly selected personal media folder. */
export function extractFolder(input: string | undefined, write: WriteNew) {
  const root = input !== undefined ? directory(input) : sourceFolder();
  check(root, '请先指定本地目录，或用 folder 保存常用路径');
  const results: {
    source: string;
    status: 'created' | 'existing' | 'review' | 'failed';
    output?: string;
    duration?: number;
    tracks?: ReturnType<typeof probe>['audioTracks'];
    reason?: string;
  }[] = [];
  const visit = (parts: string[]) => {
    const folder = join(root, ...parts);
    let entries;
    try {
      entries = readdirSync(folder, { withFileTypes: true });
    } catch {
      results.push({ source: folder, status: 'failed', reason: '无法读取子目录' });
      return;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isSymbolicLink() || entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      if (entry.isDirectory()) {
        if (entry.name.toLowerCase() !== extractionDirectory.toLowerCase()) visit([...parts, entry.name]);
        continue;
      }
      if (!entry.isFile() || !videoContainer.test(entry.name)) continue;
      const source = join(folder, entry.name);
      try {
        const { audioTracks } = probe(source);
        if (audioTracks.length !== 1) {
          results.push({
            source,
            status: 'review',
            tracks: audioTracks,
            reason: audioTracks.length ? '请按实际内容选轨' : '视频无音轨',
          });
          continue;
        }
        const { asset } = extractVideo(source, 'original', { path: source });
        results.push({
          source,
          ...storeMP3(root, parts, source, asset.bytes, write),
          duration: asset.duration,
        });
      } catch (e) {
        results.push({ source, status: 'failed', reason: displayError(e) });
      }
    }
  };
  visit([]);
  return {
    directory: root,
    created: results.filter((r) => r.status === 'created').length,
    existing: results.filter((r) => r.status === 'existing').length,
    review: results.filter((r) => r.status === 'review').length,
    failed: results.filter((r) => r.status === 'failed').length,
    results,
  };
}
