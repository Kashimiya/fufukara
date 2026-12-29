import { createHash } from 'node:crypto';
import { check, int, parseScore } from '../shared/model.js';
import { makeLines, makeEvents, type Draft } from './compiler.js';
import type { Entry } from './lexicon.js';

export function alignmentKey(d: Draft, lex: Entry[]) {
  const order = makeLines(d, lex).map((l) => [l.id, l.text, l.units.map((u) => u.read)]);
  return createHash('sha256').update(JSON.stringify(order)).digest('hex');
}
/** Only accept proposals that were produced for this exact lyric revision. */
export function applyTiming(d: Draft, proposal: any, reviewed: string[], lex: Entry[]): Draft {
  const current = makeLines(d, lex);
  check(d.song.timing !== 'word', '保留已有逐字时间，请使用原始草稿');
  check(
    proposal?.format === 'fufukara-alignment-proposal' &&
      proposal.version === 1 &&
      proposal.songId === d.song.id &&
      proposal.key === alignmentKey(d, lex) &&
      proposal.revision === d.song.revision &&
      Array.isArray(proposal.lines) &&
      proposal.lines.length === current.length &&
      int(proposal.duration, 1, 7200000),
    '对齐结果和原文、读音或修订不符',
  );
  const warnings: string[] = [];
  const next = structuredClone(d);
  for (const [i, l] of next.lines.entries()) {
    const row = proposal.lines[i];
    check(
      row?.id === l.id &&
        Array.isArray(row.times) &&
        row.times.length === current[i].units.length &&
        row.times.every((v: unknown, n: number) =>
          int(v, n ? row.times[n - 1] + 1 : 0, proposal.duration - 1),
        ) &&
        int(row.end, row.times.at(-1) + 1, proposal.duration + 35),
      '不完整的时间轴 · ' + l.id,
    );
    if (row.review !== false && !reviewed.includes(row.id)) warnings.push(row.id);
    l.at = row.times[0];
    l.times = row.times;
    if (
      Array.isArray(row.ends) &&
      row.ends.length === row.times.length &&
      row.ends.every((x: unknown, j: number) => int(x, row.times[j], proposal.duration + 35))
    ) {
      l.ends = row.ends.map((v: number) => Math.min(v, proposal.duration));
    } else delete l.ends;
    if (l.units) for (const unit of l.units) delete unit.at;
    const limit = proposal.lines[i + 1]?.times?.[0] ?? proposal.duration;
    l.end = Math.min(limit, Math.max(row.end + 160, row.times.at(-1) + 100));
  }
  check(!warnings.length, '这些句子需要回听或重对，未改草稿 · ' + warnings.join(', '));
  next.song.timing = 'word';
  next.song.duration = proposal.duration;
  const lines = makeLines(next, lex);
  const events = makeEvents(lines, next.events ?? []);
  // No raw bytes at this stage, only check structural and timeline invariants.
  const temp = { name: 'lyrics.json', sha256: '', size: 0 };
  parseScore(
    {
      format: 'ktvpkg',
      version: 2,
      song: next.song,
      files: { lyrics: temp, ...(events.length ? { stage: temp } : {}) },
    },
    lines,
    events,
  );
  return next;
}
