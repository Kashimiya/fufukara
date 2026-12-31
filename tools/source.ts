import { check, int, cleanString, type Language, type Song, type Unit } from '../shared/model.js';
import type { Draft, DraftLine } from './compiler.js';
import { createHash } from 'node:crypto';
import { readFileSync, openSync, closeSync, readSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { probe } from './media.js';

const field = /^\s*\[([a-z]+):([^\]]*)\]\s*$/i;
const time = /\[(\d{1,3}):([0-5]?\d)(?:[.:](\d{1,3}))?\]/g;
function ms(m: string, s: string, f: string | undefined) {
  return Number(m) * 60000 + Number(s) * 1000 + Number((f ?? '').padEnd(3, '0'));
}
export function fromText(
  source: string,
  opts: { songId: string; title: string; artist: string; duration?: number; lang?: Language },
) {
  const rows: { at: number; text: string; stamps: number[] }[] = [];
  const tags = new Map<string, string>();
  const plain: string[] = [];
  const unwrapped = source.replace(/^\uFEFF/, '').split(/\r?\n/);
  for (const raw of unwrapped) {
    const line = raw.trim();
    if (!line) continue;
    const tag = line.match(field);
    if (tag) {
      tags.set(tag[1].toLowerCase(), tag[2].trim());
      continue;
    }
    const starts = [...line.matchAll(time)];
    const stamps: number[] = [];
    const text = line
      .replace(time, '')
      .replace(/<(\d{1,3}):([0-5]?\d)(?:[.:](\d{1,3}))?>/g, (_, m, s, f) => {
        stamps.push(ms(m, s, f));
        return '';
      })
      .trim();
    if (!text) continue;
    if (starts.length === 0) {
      plain.push(text);
      continue;
    }
    for (const m of starts) rows.push({ at: ms(m[1], m[2], m[3]), text, stamps });
  }
  check(rows.length || plain.length, '没有可用的歌词');
  check(!(rows.length && plain.length), '发现有时间和没有时间的混合行，请分别检查，未忽略任何歌词');
  const offset = Number(tags.get('offset') ?? 0);
  check(Number.isFinite(offset) && Number.isInteger(offset), 'LRC offset 必须是毫秒整数');
  const manual = rows.length === 0;
  if (manual) plain.forEach((text, i) => rows.push({ at: i * 4000, text, stamps: [] }));
  rows.sort((a, b) => a.at - b.at);
  // Positive LRC offset shows a line earlier.
  for (const r of rows) r.at = Math.max(0, r.at - offset);
  const duration = manual ? Math.max(1, rows.length * 4000) : (opts.duration ?? rows.at(-1)!.at + 5000);
  const lines: DraftLine[] = rows.map((r, i) => {
    const next = rows[i + 1]?.at ?? duration;
    check(next > r.at, 'LRC 中存在同时起唱的行或时间超出音频，请先区分译文、和声及版本');
    return { id: 'l' + (i + 1), at: r.at, end: next, text: r.text };
  });
  const lang = opts.lang ?? (rows.some((r) => /\p{Script=Hangul}/u.test(r.text)) ? 'ko' : 'ja');
  const title = tags.get('ti') || opts.title;
  const song: Song = {
    id: opts.songId,
    revision: 1,
    title,
    artists: [tags.get('ar') || opts.artist],
    ...(tags.get('al') ? { album: tags.get('al') } : {}),
    lang,
    duration,
    timing: manual ? 'manual' : 'line',
  };
  const draft: Draft = { song, lines, events: [] };
  const anchors = rows.flatMap((r, i) =>
    r.stamps.length ? [{ id: lines[i].id, times: r.stamps.map((t) => Math.max(0, t - offset)) }] : [],
  );
  return { draft, anchors };
}
export function scaffold(input: string, media?: string, lang?: Language) {
  const raw = readFileSync(input, 'utf8');
  const info = media ? probe(media) : undefined;
  // Videos may be much larger than a song pack. Preserve the existing ID algorithm
  // while only reading one chunk into memory at a time.
  const hash = createHash('sha256');
  if (media) {
    const chunk = Buffer.allocUnsafe(1024 * 1024);
    const fd = openSync(media, 'r');
    try {
      let n;
      while ((n = readSync(fd, chunk, 0, chunk.length, null)) > 0) hash.update(chunk.subarray(0, n));
    } finally {
      closeSync(fd);
    }
  } else hash.update(raw);
  const songId = 'take-' + hash.digest('hex').slice(0, 20);
  const result = fromText(raw, {
    songId,
    title: info?.title || basename(input, extname(input)),
    artist: info?.artist || '待填歌手',
    duration:
      info?.audioTracks.length === 1 ? (info.audioTracks[0].duration ?? info.duration) : info?.duration,
    lang,
  });
  if (info?.album) result.draft.song.album = info.album;
  if (media) result.draft.files = { original: { path: media } };
  return result;
}

/** Import plain v1 exports only. Keep original N:M readings and user edits; do not read source archives. */
export function v1Draft(meta: any, old: any, id: string): Draft {
  check(meta?.format === 'ktvpkg' && meta.version === 1 && old?.version === 1, '不是旧版 .ktvpkg 歌曲包');
  const track = meta.track,
    words = old.timeline?.words,
    original = old.timeline?.lines;
  const group = old.groupings?.find((g: any) => g.id === old.activeGroupingId);
  check(
    Array.isArray(words) && Array.isArray(original) && Array.isArray(group?.segments) && words.length,
    '原包缺原文或断句',
  );
  check(Array.isArray(old.homophones?.entries), '原包缺少谐音层');
  const roma = old.romajiTimeline?.words;
  const pron = roma ?? words;
  const map = new Map<number, number[]>((old.romajiMap?.pairs ?? []).map((p: any) => [p.orig, p.roma]));
  const used = new Set<number>();
  const lookup = new Map<number, number>();
  original.forEach((l: any, n: number) => l.words.forEach((i: number) => lookup.set(i, n)));
  let possible = old.timeline.hasWordTiming === true;
  const rows: DraftLine[] = group.segments.map((indices: number[], n: number) => {
    check(
      Array.isArray(indices) && indices.length > 0 && indices.every((j) => words[j]),
      '旧包存在无效段落',
    );
    const text = indices.map((i) => words[i].text).join('');
    const at = words[indices[0]].start;
    const end = group.segments[n + 1]
      ? words[group.segments[n + 1][0]].start
      : Math.max(...indices.map((i) => words[i].start + words[i].dur));
    const sourceLines = [...new Set(indices.map((i) => lookup.get(i)))];
    const translation = sourceLines
      .map((i) => (i === undefined ? '' : (original[i].translation ?? '')))
      .filter(Boolean)
      .join(' ');
    const units: Unit[] = [];
    const writing: string[] = [];
    let unassigned = '';
    let previous: number | undefined;
    for (const i of indices) {
      unassigned += words[i].text;
      const refs = roma ? (map.get(i) ?? []) : [i];
      const same = refs.find((j) => used.has(j));
      if (same !== undefined) {
        const earlier = units.findIndex((u) => u.id === 'v' + same);
        if (earlier >= 0) {
          writing[earlier] += unassigned;
          unassigned = '';
        }
      }
      for (const j of refs) {
        const word = pron[j];
        check(word && typeof word.text === 'string', '旧包发音引用无效');
        if (used.has(j) || !word.text.trim()) continue;
        const src: { char?: string | null; source?: string; alternatives?: string[] } | undefined =
          old.homophones.entries[j];
        const reading = word.text.trim();
        let cue = src?.char ?? reading;
        const loan = old.homophones.loanwords?.find((l: any) => l.enabled && i >= l.from && i <= l.to);
        if (loan && src?.source !== 'user') cue = i === loan.from && j === refs[0] ? loan.text : '';
        const gap =
          previous === undefined || previous === i
            ? 'join'
            : group.breaths?.includes(previous)
              ? 'breath'
              : group.chunks?.includes(previous)
                ? 'space'
                : 'join';
        const start = word.start;
        if (!int(start, units.length ? units.at(-1)!.at! + 1 : at, end - 1)) possible = false;
        writing.push(unassigned);
        unassigned = '';
        units.push({
          id: 'v' + j,
          at: start,
          read: reading,
          cue,
          options: src?.alternatives ?? [],
          gap,
        } as const);
        previous = i;
        used.add(j);
      }
    }
    check(units.length && text.trim(), '旧包有一整行没有可用读音，需先人工确认 · ' + n);
    writing[writing.length - 1] += unassigned;
    return {
      id: 'old' + indices[0],
      at,
      end,
      text,
      units,
      ...(writing.join('') === text && writing[0] ? { writing } : {}),
      ...(translation ? { translation } : {}),
    };
  });
  check(
    pron.every((w: any, j: number) => used.has(j) || !w.text.trim()),
    '有读音无法安全映射，保留旧包等待处理',
  );
  if (!possible) for (const l of rows) for (const u of l.units!) delete u.at;
  const duration = Math.max(rows.at(-1)!.end, track.durationMs ?? 0);
  const lang: Language = ['ja', 'ko', 'en'].includes(track.language) ? track.language : 'mixed';
  check(cleanString(track.title, 180), '旧包的歌曲名无效');
  return {
    song: {
      id,
      title: track.title,
      artists: [track.artist || '未署名'],
      lang,
      revision: 1,
      timing: possible ? 'word' : 'line',
      duration,
      ...(track.album ? { album: track.album } : {}),
    },
    lines: rows,
  };
}
