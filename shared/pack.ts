import { unzipSync } from 'fflate';
import {
  check,
  LIMITS,
  MAX_ARCHIVE,
  MAX_MANIFEST,
  parseManifest,
  parseScore,
  PATHS,
  ROLES,
  type Pack,
  type Role,
} from './model.js';

export type Bytes = Uint8Array<ArrayBufferLike>;
export type Parts = Partial<Record<Role, Bytes>>;
export interface Loaded {
  pack: Pack;
  media: Parts;
  key: string;
}
export function asBuffer(bytes: Bytes): ArrayBuffer {
  if (
    bytes.buffer instanceof ArrayBuffer &&
    bytes.byteOffset === 0 &&
    bytes.buffer.byteLength === bytes.byteLength
  )
    return bytes.buffer;
  return new Uint8Array(bytes).buffer;
}
export async function digest(bytes: Bytes) {
  const raw = await crypto.subtle.digest('SHA-256', asBuffer(bytes));
  return Array.from(new Uint8Array(raw), (x) => x.toString(16).padStart(2, '0')).join('');
}
export function parseJson(bytes: Bytes, what: string) {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new Error(what + ' 不是有效的 UTF-8 JSON');
  }
}
export function decodeArchive(bytes: Bytes, legacy = false) {
  check(bytes.length > 0 && bytes.length <= MAX_ARCHIVE, '包体为空或超过 300 MiB');
  const seen = new Set<string>();
  let total = 0;
  const entries = unzipSync(bytes, {
    filter: (entry) => {
      const { name, originalSize, size, compression } = entry;
      check(!seen.has(name) && seen.size < (legacy ? 48 : 6), '包内文件重复或过多');
      seen.add(name);
      if (legacy && name.startsWith('source/')) return false;
      const role = ROLES.find((r) => PATHS[r].test(name));
      const legacyMedia =
        legacy &&
        /^[^/\\:\x00-\x1f]{1,220}\.(?:mp3|m4a|mp4|flac|aac|ogg|oga|opus|webm|wav|jpe?g|png|webp)$/i.test(
          name,
        );
      const v1 = legacy && (legacyMedia || name === 'lyric.json');
      check(name === 'manifest.json' || role || v1, '包中含未识别的文件');
      const bound =
        name === 'manifest.json'
          ? MAX_MANIFEST
          : role
            ? LIMITS[role]
            : name === 'lyric.json'
              ? 12 * 1024 * 1024
              : /\.(?:jpe?g|png|webp)$/i.test(name)
                ? LIMITS.cover
                : LIMITS.original;
      total += originalSize;
      check(
        Number.isSafeInteger(originalSize) &&
          originalSize > 0 &&
          originalSize <= bound &&
          total <= MAX_ARCHIVE,
        '包内文件过大或为空',
      );
      check(compression === 0 || compression === 8, '不支持的压缩方式');
      check(compression !== 0 || size === originalSize, '未压缩条目长度不一致');
      return true;
    },
  });
  check(entries['manifest.json'], '缺少 manifest.json');
  return entries;
}
export async function loadArchive(bytes: Bytes): Promise<Loaded> {
  const entries = decodeArchive(bytes);
  const meta = entries['manifest.json'];
  const manifest = parseManifest(parseJson(meta, '清单'));
  const media: Parts = {};
  check(Object.keys(entries).length === Object.keys(manifest.files).length + 1, '清单与附件数量不一致');
  for (const role of ROLES) {
    const file = manifest.files[role];
    if (!file) continue;
    const input = entries[file.name];
    check(
      input && input.length === file.size && (await digest(input)) === file.sha256,
      '附件丢失或校验失败 · ' + file.name,
    );
    if (role !== 'lyrics' && role !== 'stage') media[role] = input;
  }
  const lines = parseJson(entries[manifest.files.lyrics.name], '歌词');
  const stage = manifest.files.stage;
  const events = stage ? parseJson(entries[stage.name], '演出时间轴') : [];
  return { pack: parseScore(manifest, lines, events), media, key: await digest(meta) };
}
