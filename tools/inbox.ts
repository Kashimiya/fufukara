/** The connected file library is handled by the Skill. This module never makes
 * network requests, handles credentials or opens a user-supplied URL. */
import { createHash } from 'node:crypto';
import {
  constants,
  copyFileSync,
  createReadStream,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  readdirSync,
  renameSync,
  rmdirSync,
  unlinkSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, extname, join, resolve } from 'node:path';
import { check, cleanString, displayError } from '../shared/model.js';
import { assertLocal, probe, videoContainer } from './media.js';

export function inboxRoot() {
  return resolve(
    process.env.FUFUKARA_INBOX || join(process.env.FUFUKARA_HOME || join(homedir(), '.fufukara'), 'inbox'),
  );
}

/** Parse the item ID only. Do not follow redirects or propagate query strings. */
export function driveItem(input: string) {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new Error('无法识别 Google Drive 链接');
  }
  check(
    url.origin === 'https://drive.google.com' && !url.username && !url.password,
    '只识别个人 Google Drive 的文件或文件夹链接',
  );
  const file = url.pathname.match(/^\/file\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]+)(?:\/(?:view|preview))?\/?$/);
  const folder = url.pathname.match(/^\/drive\/(?:u\/\d+\/)?folders\/([A-Za-z0-9_-]+)\/?$/);
  const id =
    file?.[1] ??
    folder?.[1] ??
    (url.pathname === '/open' && url.searchParams.getAll('id').length === 1
      ? url.searchParams.get('id')
      : null);
  check(id && /^[A-Za-z0-9_-]{10,200}$/.test(id), '需要具体的 Drive 文件或文件夹链接');
  return {
    status: 'needs-connector',
    provider: 'google-drive',
    kind: file ? 'file' : folder ? 'folder' : 'unknown',
    id,
  };
}

const audio = /\.(?:mp3|flac|wav|m4a|ogg|opus|aac|aiff|ape|wma|alac|oga)$/i;
function safeName(name: string) {
  check(cleanString(name, 240) && !/[\\/\u0000-\u001f]/u.test(name), '原文件名无效');
  const ext = extname(name);
  check(audio.test(ext) || videoContainer.test(ext), '仅接收本地音视频文件');
  let stem = name
    .slice(0, -ext.length)
    .normalize('NFC')
    .replace(/[<>:"|?*]/g, '_')
    .replace(/^[ .]+|[ .]+$/gu, '');
  check(stem, '文件名缺少正文');
  if (/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(stem)) stem = '_' + stem;
  while (Buffer.byteLength(stem) > 140) stem = Array.from(stem).slice(0, -1).join('');
  return stem + ext.toLowerCase();
}
async function fingerprint(path: string) {
  const hash = createHash('sha256');
  for await (const block of createReadStream(path)) hash.update(block);
  return hash.digest('hex');
}
async function saveOne(root: string, source: string, name?: string, size?: number) {
  assertLocal(source);
  check(lstatSync(source).isFile(), '只接收普通文件');
  const path = realpathSync(source);
  assertLocal(path);
  const bytes = lstatSync(path).size;
  check(bytes > 0 && (size === undefined || bytes === size), '源文件为空或与登记的字节数不符');
  const filename = safeName(name ?? basename(path));
  const stage = mkdtempSync(join(root, '.incoming-'));
  const copy = join(stage, filename);
  try {
    copyFileSync(path, copy, constants.COPYFILE_EXCL);
    check(lstatSync(copy).size === bytes, '复制时文件发生变化');
    const media = probe(copy, true);
    check(media.audioTracks.length && media.codec && media.duration > 0, '没有可读取的音轨或时长');
    const hash = await fingerprint(copy);
    // Keep the original name for the file matcher. A directory per distinct
    // recording keeps same-name versions separate without permanent sidecars.
    const destination = join(root, hash);
    const existing = async () => {
      check(lstatSync(destination).isDirectory(), '素材目录冲突');
      const files = readdirSync(destination).filter((f) => audio.test(f) || videoContainer.test(f));
      check(files.length === 1, '归档目录不完整，请检查原文件');
      const prior = join(destination, files[0]);
      check(lstatSync(prior).isFile() && (await fingerprint(prior)) === hash, '已有素材被改动，未覆盖');
      return { status: 'existing', file: prior };
    };
    const result = { bytes, duration: media.duration, audioTracks: media.audioTracks.length };
    if (existsSync(destination)) return { ...result, ...(await existing()) };
    try {
      renameSync(stage, destination);
    } catch (err) {
      if (existsSync(destination)) return { ...result, ...(await existing()) };
      throw err;
    }
    return { ...result, status: 'stored', file: join(destination, filename) };
  } finally {
    if (existsSync(copy)) unlinkSync(copy);
    if (existsSync(stage)) rmdirSync(stage);
  }
}

export async function receive(inputs: string[], opts: { name?: string; bytes?: string } = {}) {
  check(inputs.length > 0 && inputs.length <= 200, '一次接收 1 到 200 个文件');
  if (inputs.length === 1 && /^https?:/i.test(inputs[0])) {
    check(opts.name === undefined && opts.bytes === undefined, '先由连接器读取原件，再提供文件名和字节数');
    return driveItem(inputs[0]);
  }
  check(
    inputs.length === 1 || (opts.name === undefined && opts.bytes === undefined),
    '文件名与字节数只能指定给单个文件',
  );
  const bytes = opts.bytes === undefined ? undefined : Number(opts.bytes);
  check(bytes === undefined || (Number.isSafeInteger(bytes) && bytes > 0), '字节数必须为正整数');
  const target = inboxRoot();
  assertLocal(target);
  mkdirSync(target, { recursive: true });
  check(lstatSync(target).isDirectory(), '素材目录不能是符号链接');
  const root = realpathSync(target);
  assertLocal(root);
  const files = [];
  for (const [i, source] of inputs.entries()) {
    try {
      files.push({ number: i + 1, ...(await saveOne(root, source, opts.name, bytes)) });
    } catch (e) {
      files.push({ number: i + 1, status: 'failed', error: displayError(e) });
    }
  }
  return { files, failed: files.filter((row) => row.status === 'failed').length };
}
