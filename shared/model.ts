/** Fufukara song pack 2. All times in integer milliseconds on the same song clock. */
export const THEMES = ['bay', 'press', 'deck', 'aqua', 'midnight'] as const;
export type Theme = (typeof THEMES)[number];
export const SCENES = [
  'wings',
  'fallen',
  'meteor',
  'shatter',
  'bloom',
  'rain',
  'tide',
  'aurora',
  'spark',
  'eclipse',
  'signal',
  'snow',
  'verdict',
  'breeze',
  'hearts',
  'disco',
] as const;
export type Scene = (typeof SCENES)[number];
export type Language = 'ja' | 'ko' | 'en' | 'mixed';
export type Timing = 'word' | 'line' | 'manual';
export type Media = 'original' | 'instrumental';
export type Role = Media | 'cover' | 'lyrics' | 'stage';
export interface Attachment {
  name: string;
  size: number;
  sha256: string;
  /** Positive means the media has additional lead-in. Media time = song time + offset. */
  offset?: number;
  duration?: number;
  origin?: 'supplied' | 'separated' | 'guide' | 'demo';
}
export interface Song {
  id: string;
  revision: number;
  title: string;
  artists: string[];
  album?: string;
  edition?: string;
  aliases?: string[];
  lang: Language;
  duration: number;
  timing: Timing;
  theme?: Theme;
  color?: string;
}
export interface Manifest {
  format: 'ktvpkg';
  version: 2;
  song: Song;
  files: Partial<Record<Role, Attachment>> & { lyrics: Attachment };
}
export type Gap = 'join' | 'space' | 'breath';
/** The editor consumes a ready-to-display cue. No dictionary or romanization is needed. */
export interface Unit {
  id: string;
  read: string;
  cue: string;
  options?: string[];
  gap?: Gap;
  at?: number;
  lang?: Language;
}
export interface Line {
  id: string;
  at: number;
  end: number;
  text: string;
  /** Original script mapped to the reading slots. Empty continuation slots keep a many-to-many span intact. */
  writing?: string[];
  translation?: string;
  section?: string;
  units: Unit[];
}
export interface EventCue {
  line: string;
  at: number;
  duration: number;
  effect: Scene;
  power: number;
  tint?: string;
  /** An optional explanation of this occurrence for the person editing the show. */
  meaning?: string;
}
export interface Score {
  lines: Line[];
  events: EventCue[];
}
export interface Pack extends Score {
  manifest: Manifest;
}
export const MiB = 1024 * 1024;
export const MAX_ARCHIVE = 300 * MiB;
export const MAX_MANIFEST = 64 * 1024;
export const LIMITS: Record<Role, number> = {
  original: 144 * MiB,
  instrumental: 144 * MiB,
  cover: 6 * MiB,
  lyrics: 5 * MiB,
  stage: 256 * 1024,
};
export const PATHS: Record<Role, RegExp> = {
  original: /^audio\/original\.(mp3|m4a|wav|ogg|flac)$/,
  instrumental: /^audio\/instrumental\.(mp3|m4a|wav|ogg|flac)$/,
  cover: /^cover\.(webp|png|jpg)$/,
  lyrics: /^lyrics\.json$/,
  stage: /^stage\.json$/,
};
export const ROLES = Object.keys(LIMITS) as Role[];
export const ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/;
export const COLOR = /^#[0-9a-fA-F]{6}$/;
export const blankScore = (): Score => ({ lines: [], events: [] });
export function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
export function isObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
export function cleanString(v: unknown, max = 240, empty = false): v is string {
  return (
    typeof v === 'string' &&
    v.length <= max &&
    (empty || !!v.trim()) &&
    !/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(v)
  );
}
export function int(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
}
function validID(v: unknown) {
  return typeof v === 'string' && ID.test(v) && !['constructor', 'prototype', '__proto__'].includes(v);
}
function validColor(v: unknown) {
  return typeof v === 'string' && COLOR.test(v);
}
function strings(v: unknown, max: number, length: number): v is string[] {
  return Array.isArray(v) && v.length <= max && v.every((x) => cleanString(x, length));
}
export function parseManifest(raw: unknown): Manifest {
  check(isObject(raw) && raw.format === 'ktvpkg', '请选择 .ktvpkg 歌曲包');
  check(raw.version !== 1, '这是旧版歌曲包。请让 fufukara Skill 升级到 v2，原包可保留。');
  check(raw.version === 2, '这个歌曲包的版本暂未支持');
  const s = raw.song,
    files = raw.files;
  check(isObject(s) && validID(s.id) && int(s.revision, 1, 2147483647), '录音 ID 或修订号无效');
  check(cleanString(s.title, 180) && strings(s.artists, 24, 100) && s.artists.length > 0, '缺少曲名或歌手');
  check(
    (s.album === undefined || cleanString(s.album, 180)) &&
      (s.edition === undefined || cleanString(s.edition, 100)) &&
      (s.aliases === undefined || strings(s.aliases, 24, 180)),
    '专辑、版本或别名无效',
  );
  check(
    ['ja', 'ko', 'mixed', 'en'].includes(s.lang as string) &&
      ['manual', 'word', 'line'].includes(s.timing as string),
    '语言或时间精度无效',
  );
  check(int(s.duration, 1, 7_200_000), '歌曲时长无效');
  check(
    (s.theme === undefined || THEMES.includes(s.theme as Theme)) &&
      (s.color === undefined || validColor(s.color)),
    '主题配置无效',
  );
  check(isObject(files) && isObject(files.lyrics), '缺少歌词清单');
  for (const [key, f] of Object.entries(files)) {
    const role = key as Role;
    check(
      ROLES.includes(role) && isObject(f) && typeof f.name === 'string' && PATHS[role].test(f.name),
      '不支持的附件路径',
    );
    check(
      int(f.size, 1, LIMITS[role]) && typeof f.sha256 === 'string' && /^[0-9a-f]{64}$/.test(f.sha256),
      role + ' 大小或摘要无效',
    );
    if (role === 'original' || role === 'instrumental') {
      check(
        int(f.duration, 1, 7_320_000) && int(f.offset ?? 0, -120_000, 120_000),
        role + ' 缺少音轨时长或偏移无效',
      );
      check(
        f.origin === undefined || ['supplied', 'separated', 'guide', 'demo'].includes(f.origin as string),
        '音轨来源无效',
      );
    }
  }
  return raw as unknown as Manifest;
}
export function parseScore(manifest: Manifest, lines: unknown, events: unknown = []): Pack {
  const { song } = manifest;
  check(Array.isArray(lines) && lines.length > 0 && lines.length <= 5000, '歌曲需要 1 至 5000 句歌词');
  const ids = new Map<string, Line>();
  let end = 0,
    total = 0;
  for (const [i, row] of lines.entries()) {
    const which = `第 ${i + 1} 句`;
    check(isObject(row) && validID(row.id) && !ids.has(row.id as string), which + ' 定位 ID 缺失或重复');
    check(
      int(row.at, end, song.duration - 1) && int(row.end, row.at + 1, song.duration),
      which + ' 时间重叠或超出歌曲',
    );
    check(
      cleanString(row.text, 600) &&
        (row.translation === undefined || cleanString(row.translation, 800, true)) &&
        (row.section === undefined || cleanString(row.section, 60)),
      which + ' 原文、翻译或段落名无效',
    );
    check(
      Array.isArray(row.units) && row.units.length > 0 && row.units.length <= 192,
      which + ' 发音单元数量无效',
    );
    if (row.writing !== undefined) {
      check(
        Array.isArray(row.writing) &&
          row.writing.length === row.units.length &&
          row.writing.every((s) => cleanString(s, 600, true)) &&
          row.writing.join('') === row.text &&
          row.writing[0].length > 0,
        which + ' 原文映射与发音槽或原文不一致',
      );
    }
    const uids = new Set<string>();
    let at = row.at;
    for (const [j, u] of row.units.entries()) {
      const loc = which + `第 ${j + 1} 个音`;
      check(isObject(u) && validID(u.id) && !uids.has(u.id as string), loc + ' ID 无效或重复');
      check(
        cleanString(u.read, 80) &&
          cleanString(u.cue, 80, true) &&
          (u.options === undefined || strings(u.options, 10, 80)),
        loc + ' 读音或提示无效',
      );
      check(
        u.gap === undefined || ['space', 'join', 'breath'].includes(u.gap as string),
        loc + ' 停顿无效',
      );
      check(
        u.lang === undefined || ['ja', 'ko', 'mixed', 'en'].includes(u.lang as string),
        loc + ' 语种无效',
      );
      if (song.timing === 'word') {
        check(int(u.at, at, row.end - 1), loc + ' 时间缺失、逆序或超出此句');
        at = u.at + 1;
      } else check(u.at === undefined, loc + ' 行级或手动模式不能伪造逐字时间');
      uids.add(u.id as string);
      total++;
    }
    check(total <= 70000, '发音单元过多');
    ids.set(row.id as string, row as unknown as Line);
    end = row.end;
  }
  check(Array.isArray(events) && events.length <= 600, '舞台提示过多');
  let last = -1;
  const pending: number[] = [];
  for (const [i, e] of events.entries()) {
    const msg = `第 ${i + 1} 个舞台提示`;
    check(
      isObject(e) && typeof e.line === 'string' && SCENES.includes(e.effect as Scene),
      msg + ' 类型无效',
    );
    const anchor = ids.get(e.line);
    check(
      anchor &&
        int(e.at, Math.max(last, anchor.at), anchor.end - 1) &&
        int(e.duration, 300, 12000) &&
        e.at + e.duration <= song.duration,
      msg + ' 未绑定到对应句或超出歌曲时长',
    );
    check(
      typeof e.power === 'number' &&
        Number.isFinite(e.power) &&
        e.power >= 0 &&
        e.power <= 1 &&
        (e.tint === undefined || validColor(e.tint)) &&
        (e.meaning === undefined || cleanString(e.meaning, 200)),
      msg + ' 强度、颜色或语境无效',
    );
    last = e.at;
    while (pending.length && pending[0] <= last) pending.shift();
    pending.push(e.at + e.duration);
    pending.sort((a, b) => a - b);
    check(pending.length <= 2, '同一时刻最多叠加两个舞台效果');
  }
  check(!!manifest.files.stage === events.length > 0, '舞台文件和清单不一致');
  return { manifest, lines: lines as Line[], events: events as EventCue[] };
}

export function indexAt<T extends { at: number }>(rows: T[], position: number) {
  let lo = 0,
    hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (rows[mid].at <= position) lo = mid + 1;
    else hi = mid;
  }
  return Math.max(0, lo - 1);
}
export function liveEffects(events: EventCue[], ms: number) {
  const live: EventCue[] = [];
  for (let i = indexAt(events, ms); i >= 0; i--) {
    const event = events[i];
    if (!event || ms - event.at > 12000) break;
    if (ms >= event.at && ms < event.at + event.duration) live.unshift(event);
  }
  return live;
}
export function displayError(err: unknown) {
  return err instanceof Error ? err.message : String(err);
}
export function stamp(ms: number) {
  const n = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
}
