import {
  check,
  cleanString,
  ID,
  int,
  isObject,
  type Gap,
  type Language,
  type Line,
  type Pack,
} from './model.js';
export interface Correction {
  line: string;
  original: string;
  unit: string;
  read: string;
  lang: Language;
  cue: string;
  gap: Gap;
  remember: boolean;
}
export interface Mark {
  line: string;
  original: string;
  note: string;
}
export interface Changes {
  corrections: Correction[];
  marks: Mark[];
}
export interface Feedback extends Changes {
  format: 'fufukara-edits';
  version: 1;
  songId: string;
  revision: number;
  title: string;
  artists: string[];
}
export const emptyChanges = (): Changes => ({ corrections: [], marks: [] });
export function feedback(p: Pack, changes: Changes): Feedback {
  const { id, revision, title, artists } = p.manifest.song;
  return { format: 'fufukara-edits', version: 1, songId: id, revision, title, artists, ...changes };
}
export function parseFeedback(input: unknown): Feedback {
  check(
    isObject(input) &&
      input.format === 'fufukara-edits' &&
      input.version === 1 &&
      typeof input.songId === 'string' &&
      ID.test(input.songId) &&
      int(input.revision, 1, 2147483647) &&
      Array.isArray(input.corrections) &&
      input.corrections.length <= 70000 &&
      Array.isArray(input.marks) &&
      input.marks.length <= 5000,
    '修正文件无效',
  );
  const keys = new Set<string>();
  for (const c of input.corrections) {
    check(
      isObject(c) &&
        typeof c.line === 'string' &&
        ID.test(c.line) &&
        typeof c.unit === 'string' &&
        ID.test(c.unit) &&
        cleanString(c.original, 600) &&
        cleanString(c.read, 80) &&
        cleanString(c.cue, 80, true) &&
        ['ja', 'ko', 'mixed', 'en'].includes(c.lang as string) &&
        ['join', 'space', 'breath'].includes(c.gap as string) &&
        typeof c.remember === 'boolean',
      '修正内容无效',
    );
    const key = c.line + ':' + c.unit;
    check(!keys.has(key), '修正位置重复');
    keys.add(key);
  }
  for (const m of input.marks)
    check(
      isObject(m) &&
        typeof m.line === 'string' &&
        ID.test(m.line) &&
        cleanString(m.original, 600) &&
        cleanString(m.note, 300, true),
      '标记内容无效',
    );
  return input as unknown as Feedback;
}
export function correctedLine(line: Line, changes: Changes): Line {
  const records = changes.corrections.filter((x) => x.line === line.id && x.original === line.text);
  if (!records.length) return line;
  return {
    ...line,
    units: line.units.map((u) => {
      const c = records.find((x) => x.unit === u.id && x.read === u.read);
      return c ? { ...u, cue: c.cue, gap: c.gap } : u;
    }),
  };
}
export function conflicts(lines: Line[], edits: Changes): string[] {
  const byId = new Map(lines.map((row) => [row.id, row]));
  const mismatch = new Set<string>();
  for (const p of [...edits.corrections, ...edits.marks]) {
    const row = byId.get(p.line);
    if (
      !row ||
      row.text !== p.original ||
      ('unit' in p && !row.units.some((u) => u.id === p.unit && u.read === p.read))
    )
      mismatch.add(p.line);
  }
  return [...mismatch];
}
export function amend(changes: Changes, correction: Correction): Changes {
  const remaining = changes.corrections.filter(
    (c) => c.line !== correction.line || c.unit !== correction.unit,
  );
  return { ...changes, corrections: [...remaining, correction] };
}
export function mark(changes: Changes, line: Line, note = ''): Changes {
  const keep = changes.marks.filter((m) => m.line !== line.id);
  if (keep.length === changes.marks.length || note) keep.push({ line: line.id, original: line.text, note });
  return { ...changes, marks: keep };
}
