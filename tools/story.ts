import { check, cleanString, ID, isObject, SCENES } from '../shared/model.js';

/** A title-free reading pass. Do not let file names, section labels or previous staging
 * preselect the imagery. Original language, translation and order are the only inputs. */
export function story(input: unknown, detail = false) {
  check(
    isObject(input) && Array.isArray(input.lines) && input.lines.length > 0 && input.lines.length <= 5000,
    '需要 1 到 5000 句原文',
  );
  const occurrences = new Map<string, number[]>();
  const lines = input.lines.map((row, i) => {
    check(
      isObject(row) &&
        cleanString(row.text, 600) &&
        (row.translation === undefined || cleanString(row.translation, 800, true)),
      '第 ' + (i + 1) + ' 句原文或译文无效',
    );
    const key = row.text.normalize('NFC').trim().replace(/\s+/gu, ' ');
    const group = occurrences.get(key) ?? [];
    group.push(i + 1);
    occurrences.set(key, group);
    return { number: i + 1, text: row.text, ...(row.translation ? { translation: row.translation } : {}) };
  });
  const repetitions = [...occurrences.values()].filter((group) => group.length > 1);
  if (!detail) return { lines, repetitions };

  // A second pass exposes staging decisions in context. A flag is a review prompt,
  // never an automatic semantic classification or an instruction to change a cue.
  const index = new Map<string, number>();
  const sections: { number: number; label: string }[] = [];
  for (const [i, row] of input.lines.entries()) {
    check(
      isObject(row) && typeof row.id === 'string' && ID.test(row.id) && !index.has(row.id),
      '第 ' + (i + 1) + ' 句缺少唯一行 ID',
    );
    index.set(row.id, i);
    if (cleanString(row.section, 120)) sections.push({ number: i + 1, label: row.section });
  }
  const raw = input.events ?? [];
  check(Array.isArray(raw) && raw.length <= 600, '动效列表无效');
  const placed = new Set<number>();
  const cues = raw
    .map((cue, i) => {
      check(
        isObject(cue) && typeof cue.line === 'string' && index.has(cue.line),
        '动效 ' + (i + 1) + ' 未对应到歌词',
      );
      check(typeof cue.effect === 'string' && SCENES.some((name) => name === cue.effect), '未知动效');
      check(cue.meaning === undefined || cleanString(cue.meaning, 200, true), '语境说明无效');
      const pos = index.get(cue.line)!;
      placed.add(pos);
      const prompts: string[] = [];
      if (!cue.meaning?.trim()) prompts.push('补写这一句的人物和情绪变化，无法解释时考虑留白');
      if (['verdict', 'wings', 'fallen', 'hearts', 'breeze', 'disco'].includes(cue.effect))
        prompts.push('这个具象画面是否符合人物当下的意思？检查比喻、否定、伪装和反讽');
      return {
        line: cue.line,
        effect: cue.effect,
        meaning: cue.meaning ?? null,
        before: lines.slice(Math.max(0, pos - 2), pos),
        current: lines[pos],
        after: lines.slice(pos + 1, pos + 3),
        prompts,
      };
    })
    .sort((a, b) => a.current.number - b.current.number);
  return {
    lineCount: lines.length,
    sections,
    repetitions,
    cues,
    quietLines: lines.filter((_, i) => !placed.has(i)).map((l) => l.number),
  };
}
