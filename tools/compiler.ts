import {
  check,
  cleanString,
  int,
  isObject,
  MAX_ARCHIVE,
  LIMITS,
  ROLES,
  parseManifest,
  parseScore,
  type Manifest,
  type Line,
  type Song,
  type Pack,
  type EventCue,
  type Role,
  type Language,
  type Attachment,
} from '../shared/model.js';
import { digest, loadArchive, type Bytes } from '../shared/pack.js';
import { conflicts, correctedLine, type Feedback } from '../shared/changes.js';
import { readings, resolveUnits, type Entry, type RawUnit } from './lexicon.js';
import { zipSync, type Zippable } from 'fflate';

export interface MediaInput {
  path: string;
  /** One-based audio stream inside a local video. Never serialized in the pack. */
  audioTrack?: number;
  offset?: number;
  origin?: Attachment['origin'];
}
export interface DraftLine {
  id: string;
  at: number;
  end: number;
  text: string;
  section?: string;
  translation?: string;
  /** Kana/Hangul + spaces. For presegmented English and romanization use explicit units instead. */
  reading?: string;
  lang?: Language;
  writing?: string[];
  units?: RawUnit[];
  times?: number[];
  /** Optional acoustic ends used only for phrase suggestions. */
  ends?: number[];
  breathBefore?: number[];
}
export interface DraftEvent extends Partial<Omit<EventCue, 'effect' | 'line'>> {
  effect: EventCue['effect'];
  line: string;
  unit?: string;
  delay?: number;
}
export interface Draft {
  song: Song;
  files?: { cover?: string; original?: MediaInput; instrumental?: MediaInput };
  lines: DraftLine[];
  events?: DraftEvent[];
}
export interface InputFile {
  bytes: Bytes;
  name: string;
  offset?: number;
  duration?: number;
  origin?: Attachment['origin'];
}
export type Assets = Partial<Record<'cover' | 'original' | 'instrumental', InputFile>>;
const encode = (obj: unknown) => new TextEncoder().encode(JSON.stringify(obj));

export function makeLines(d: Draft, entries: Entry[], feedback?: Feedback): Line[] {
  check(
    isObject(d.song) && Array.isArray(d.song.artists) && Array.isArray(d.lines) && d.lines.length,
    '缺少 song、artists 或 lines',
  );
  const lines = d.lines.map((r, i): Line => {
    check(isObject(r) && cleanString(r.text, 600), '第 ' + (i + 1) + ' 句缺少原文');
    const lang = r.lang ?? d.song.lang;
    const loc = `第 ${i + 1} 句（${r.id}）`;
    check(!r.reading || !r.units, loc + ' 同时提供了 reading 和 units');
    const raw = r.units ?? readings(r.reading ?? r.text, lang);
    check(
      Array.isArray(raw) && raw.length > 0 && raw.every((u) => isObject(u) && cleanString(u.read, 80)),
      loc + ' 请提供有效的发音单元',
    );
    if (r.times !== undefined)
      check(
        r.times.length === raw.length && raw.every((u) => u.at === undefined),
        loc + ' 时间和发音单元必须一一对应，且只写一次',
      );
    if (r.breathBefore !== undefined)
      check(
        r.breathBefore.every((n) => int(n, 1, raw.length - 1)),
        loc + ' 换气位置越界',
      );
    const slotted = raw.map((u, j) => ({
      ...u,
      lang: u.lang ?? lang,
      ...(r.times ? { at: r.times[j] } : {}),
      ...(r.breathBefore?.includes(j) ? { gap: 'breath' as const } : {}),
    }));
    const units = resolveUnits(slotted, d.song, r.text, entries);
    return {
      id: r.id,
      at: r.at,
      end: r.end,
      text: r.text,
      units,
      ...(r.writing ? { writing: r.writing } : {}),
      ...(r.translation ? { translation: r.translation } : {}),
      ...(r.section ? { section: r.section } : {}),
    };
  });
  if (!feedback) return lines;
  check(
    feedback.songId === d.song.id && feedback.revision <= d.song.revision,
    '手改来自不同录音或更新版本',
  );
  const broken = conflicts(lines, feedback);
  check(!broken.length, '有手改或标记无法定位，请核对后再制包 · ' + broken.join(', '));
  return lines.map((l) => correctedLine(l, feedback));
}
export function makeEvents(lines: Line[], events: DraftEvent[]): EventCue[] {
  return events
    .map((e, i) => {
      const row = lines.find((l) => l.id === e.line);
      check(row, '动效 ' + (i + 1) + ' 的歌词行不存在');
      let at = e.at ?? row.at;
      if (e.unit !== undefined) {
        const u = row.units.find((u) => u.id === e.unit);
        check(e.at === undefined && u?.at !== undefined, '动效需要绑定已打点的音节，不能另写 at');
        at = u.at;
      }
      check(int(e.delay ?? 0, -5000, 5000), '卡点微调超出 5 秒');
      return {
        line: row.id,
        at: at + (e.delay ?? 0),
        effect: e.effect,
        duration: e.duration ?? 2300,
        power: e.power ?? 0.78,
        ...(e.tint ? { tint: e.tint } : {}),
        ...(e.meaning ? { meaning: e.meaning } : {}),
      };
    })
    .sort((a, b) => a.at - b.at);
}
export async function compileSong(d: Draft, media: Assets, lex: Entry[], changes?: Feedback) {
  const lines = makeLines(d, lex, changes);
  const events = makeEvents(lines, d.events ?? []);
  const all: Partial<Record<Role, InputFile>> = {
    ...media,
    lyrics: { name: 'lyrics.json', bytes: encode(lines) },
  };
  if (events.length) all.stage = { name: 'stage.json', bytes: encode(events) };
  const files: Partial<Record<Role, Attachment>> = {};
  const zip: Zippable = Object.create(null);
  const mtime = new Date(2000, 0, 1);
  for (const role of ROLES) {
    const part = all[role];
    if (!part) continue;
    const { bytes, name, ...extra } = part;
    check(bytes.length > 0 && bytes.length <= LIMITS[role], role + ' 超出包格式限制');
    files[role] = { name, size: bytes.length, sha256: await digest(bytes), ...extra };
    zip[name] = [bytes, { level: role === 'lyrics' || role === 'stage' ? 6 : 0, mtime }];
  }
  const { id, revision, title, artists, album, edition, aliases, lang, duration, timing, theme, color } =
    d.song;
  const song = {
    id,
    revision,
    title,
    artists,
    album,
    edition,
    aliases,
    lang,
    duration,
    timing,
    theme,
    color,
  };
  const manifest: Manifest = parseManifest(
    JSON.parse(JSON.stringify({ format: 'ktvpkg', version: 2, song, files })),
  );
  const checked = parseScore(manifest, lines, events);
  const report = audit(checked);
  zip['manifest.json'] = [encode(manifest), { level: 6, mtime }];
  const bytes = zipSync(zip);
  check(bytes.length <= MAX_ARCHIVE, '歌曲包超过 300 MiB');
  const reread = await loadArchive(bytes);
  check(JSON.stringify(checked) === JSON.stringify(reread.pack), '重新读包的结果不同，已停止写入');
  return { bytes, pack: reread.pack, key: reread.key, report };
}
export function audit(p: Pack) {
  const { song: s, files: f } = p.manifest;
  const warnings: string[] = [];
  for (const role of ['original', 'instrumental'] as const) {
    const file = f[role];
    if (!file) continue;
    const duration = file.duration! - (file.offset ?? 0);
    const mismatch = duration - s.duration;
    check(
      duration >= p.lines.at(-1)!.end - 600 && p.lines[0].at + (file.offset ?? 0) >= -300,
      role + ' 无法覆盖所有演唱句，请检查录音版本和偏移',
    );
    if (Math.abs(mismatch) > 1800) warnings.push(role + ' 与时间轴相差 ' + mismatch + ' ms，请核对尾奏');
  }
  if (f.original && f.instrumental) {
    const delta = Math.abs(
      f.original.duration! -
        (f.original.offset ?? 0) -
        (f.instrumental.duration! - (f.instrumental.offset ?? 0)),
    );
    check(delta <= 4000, '两条音轨对齐后时长仍相差超过四秒，请检查是否为不同版本');
  }
  let untranslated = 0;
  const long: string[] = [];
  for (const l of p.lines) {
    if (!l.translation) untranslated++;
    const text = l.units.map((u) => u.cue).join('');
    check(text.trim().length > 0, l.id + ' 全句没有可见的演唱提示');
    if ([...text].reduce((a, c) => a + (/[\x00-\x7F]/.test(c) ? 0.56 : 1), 0) > 21) long.push(l.id);
  }
  if (long.length) warnings.push('建议重新断句 · ' + long.slice(0, 6).join('、'));
  if (!f.cover) warnings.push('未提供封面，使用本地排版封面');
  if (s.timing !== 'word')
    warnings.push(s.timing === 'manual' ? '手动翻句，无逐字时间' : '仅有逐行时间，不做逐字高亮');
  return {
    title: s.title,
    revision: s.revision,
    lines: p.lines.length,
    units: p.lines.reduce((a, b) => a + b.units.length, 0),
    events: p.events.length,
    timing: s.timing,
    untranslated,
    mode: f.original && f.instrumental ? '双轨' : f.original || f.instrumental ? '单轨' : '纯提词',
    warnings,
  };
}
