/**
 * Adapted from the original gianfans pause-statistics and segment selector (GPL-3.0-only).
 * A long vowel and a silence can have identical onset spacing. Use measured ends only.
 */
import { check, int } from '../shared/model.js';
import { clamp } from '../shared/clock.js';
import { makeLines, type Draft } from './compiler.js';
import type { Entry } from './lexicon.js';

const endings =
  /(は|が|を|に|で|と|も|へ|の|や|か|ね|よ|わ|에서|으로|은|는|이|가|을|를|에|도|만|로|와|과|의|[、。,.!?！？])$/u;

function thresholds(pauses: number[], bpm?: number) {
  const xs = pauses.filter((g) => g > 50).sort((a, b) => a - b);
  const percentile = (p: number) => xs[Math.round((xs.length - 1) * p)];
  if (bpm !== undefined)
    check(Number.isFinite(bpm) && bpm >= 30 && bpm <= 320, '已知 BPM 应在 30 到 320 之间');
  const how = bpm ? 'bpm' : xs.length >= 8 ? 'percentile' : 'fallback';
  const breath = clamp(bpm ? 30000 / bpm : xs.length >= 8 ? percentile(0.5) : 200, 150, 500);
  const split = Math.max(
    breath,
    clamp(bpm ? 60000 / bpm : xs.length >= 8 ? percentile(0.85) : 450, 350, 1500),
  );
  return { how, breath: Math.round(breath), split: Math.round(split), samples: xs.length };
}
export function phrasing(draft: Draft, lex: Entry[], bpm?: number) {
  const lines = makeLines(draft, lex);
  const pauses: number[] = [];
  const candidates = lines.map((row, i) => {
    const ends = draft.lines[i].ends;
    if (ends)
      check(
        ends.length === row.units.length &&
          ends.every((end, j) => {
            const at = row.units[j].at;
            return at !== undefined && int(end, at, row.end);
          }),
        '音节结束点数量或时间不正确 · ' + row.id,
      );
    return row.units.slice(1).map((next, j) => {
      const gap = ends && next.at !== undefined ? Math.max(0, next.at - ends[j]) : null;
      if (gap !== null) pauses.push(gap);
      const text =
        row.writing
          ?.slice(0, j + 1)
          .join('')
          .trimEnd() ?? '';
      const safe = !!next.cue && (!row.writing || !!row.writing[j + 1]);
      return { before: j + 1, unit: next.id, gap, grammatical: endings.test(text), safe };
    });
  });
  const cut = thresholds(pauses, bpm);
  const hints = lines.flatMap((l, i) => {
    let previous = 0;
    return candidates[i].flatMap((c) => {
      if (!c.safe) return [];
      const strong = c.gap !== null && c.gap >= cut.split;
      const weak = c.gap !== null && c.gap >= cut.breath;
      if (!weak && !c.grammatical) return [];
      const split = strong && c.before - previous >= 3 && l.units.length - c.before >= 3;
      if (split) previous = c.before;
      return [
        {
          line: l.id,
          before: c.before,
          unit: c.unit,
          gapMs: c.gap,
          grammar: c.grammatical,
          suggestion: split ? 'split' : weak ? 'breath' : 'space',
          confidence: strong ? 'high' : weak && c.grammatical ? 'medium' : 'low',
        },
      ];
    });
  });
  return { thresholds: cut, gapsMeasured: pauses.length, hints };
}
