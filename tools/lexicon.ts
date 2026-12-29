import { check, cleanString, ID, isObject, type Language, type Song, type Unit } from '../shared/model.js';
import { koreanToRomaji, isHangulSyllable } from './language/korean.js';
import { splitKanaMoras } from './language/kana.js';
import { lookupJaSyllable, isSokuonToken, POLYPHONIC_BLOCKLIST } from './language/table.js';
import { lookupKoSyllable } from './language/koreanTable.js';

export interface Entry {
  lang: Language;
  reading: string[];
  cue: string[];
  /** Optional orthographic restriction, e.g. two words with the same reading. */
  contains?: string;
  artist?: string;
  song?: string;
  scope?: 'personal' | 'base';
  source?: string;
}
export function dictionary(jsonl: string, personal = false): Entry[] {
  const result: Entry[] = [];
  for (const [i, line] of jsonl
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .entries()) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    let e: unknown;
    try {
      e = JSON.parse(line);
    } catch {
      throw new Error('词库 JSONL 第 ' + (i + 1) + ' 行无法解析');
    }
    check(
      isObject(e) &&
        ['ja', 'ko', 'en', 'mixed'].includes(e.lang as string) &&
        Array.isArray(e.reading) &&
        e.reading.length > 0 &&
        e.reading.length < 80 &&
        e.reading.every((x) => cleanString(x, 80)) &&
        Array.isArray(e.cue) &&
        e.cue.length === e.reading.length &&
        e.cue.every((x) => cleanString(x, 80, true)) &&
        (e.contains === undefined || cleanString(e.contains, 160)) &&
        (e.song === undefined || (typeof e.song === 'string' && ID.test(e.song))) &&
        (e.artist === undefined || cleanString(e.artist, 100)),
      '词库第 ' + (i + 1) + ' 行无效，读音与提示需要等长',
    );
    result.push({ ...(e as unknown as Entry), scope: personal ? 'personal' : 'base' });
  }
  return result;
}
export interface RawUnit {
  read: string;
  id?: string;
  cue?: string;
  options?: string[];
  at?: number;
  lang?: Language;
  gap?: 'space' | 'join' | 'breath';
}
/** Preflight only. Never silently guess a reading for kanji. */
export function readings(raw: string, lang: Language): RawUnit[] {
  const pieces =
    raw
      .normalize('NFC')
      .match(
        /\p{Script=Hangul}+|[\p{Script=Katakana}\p{Script=Hiragana}ー]+|[\p{Script=Latin}\d]+(?:['’\-][\p{Script=Latin}\d]+)*|\p{Script=Han}+|\s+|./gu,
      ) ?? [];
  const result: RawUnit[] = [];
  let space = false;
  for (const part of pieces) {
    if (/^\s+$/.test(part)) {
      space = true;
      continue;
    }
    check(!/\p{Script=Han}/u.test(part), '请先补充假名读音 · ' + part);
    const code: Language = isHangulSyllable(part[0])
      ? 'ko'
      : /[\p{Script=Katakana}\p{Script=Hiragana}ー]/u.test(part)
        ? 'ja'
        : 'en';
    const values =
      code === 'ko'
        ? koreanToRomaji(part)
        : code === 'ja'
          ? splitKanaMoras(part).map((m) => m.romaji)
          : /^[\p{Script=Latin}\d]/u.test(part)
            ? [part]
            : [];
    for (const read of values) {
      if (!read.trim()) continue;
      result.push({ read, lang: code, ...(space && result.length ? { gap: 'space' as const } : {}) });
      space = false;
    }
  }
  check(result.length > 0, '读音为空 · ' + lang);
  return result;
}
export function alternatives(read: string, lang: Language) {
  if (lang === 'en' || lang === 'mixed') return [read];
  if (isSokuonToken(read)) return [''];
  const table = lang === 'ko' ? lookupKoSyllable(read) : lookupJaSyllable(read);
  const safe = (table?.candidates ?? []).filter((c) => !POLYPHONIC_BLOCKLIST.has(c));
  return [...new Set([...safe, read, ...(table?.alts ?? [])])].slice(0, 7);
}
export function resolveUnits(raw: RawUnit[], song: Song, text: string, entries: Entry[]): Unit[] {
  const normal = (s: string) => s.toLowerCase().normalize('NFC');
  const rank = (e: Entry) =>
    (e.song ? 32 : 0) + (e.artist ? 16 : 0) + (e.scope === 'personal' ? 8 : 0) + (e.contains ? 4 : 0);
  const candidates = entries
    .filter(
      (e) =>
        (!e.song || e.song === song.id) &&
        (!e.artist || song.artists.includes(e.artist)) &&
        (!e.contains || text.includes(e.contains)),
    )
    .reverse()
    .sort((a, b) => rank(b) - rank(a) || b.reading.length - a.reading.length);
  const coords = raw.map((u) => normal(u.read));
  const result: Unit[] = raw.map((u, i) => {
    const language = u.lang ?? song.lang;
    const choices = alternatives(u.read, language);
    return {
      id: u.id ?? 'u' + (i + 1),
      read: u.read,
      cue: u.cue ?? choices[0],
      options: [...new Set([...(u.options ?? []), ...choices])].filter(Boolean).slice(0, 10),
      lang: language,
      ...(u.at !== undefined ? { at: u.at } : {}),
      ...(u.gap ? { gap: u.gap } : {}),
    };
  });
  // Claim strongest matches first, so a short personal exception can sit inside a longer base phrase.
  const taken = new Set<number>();
  for (const e of candidates) {
    const seq = e.reading.map(normal);
    for (let i = 0; i <= raw.length - seq.length; i++) {
      if (!seq.every((v, j) => coords[i + j] === v && result[i + j].lang === e.lang && !taken.has(i + j)))
        continue;
      for (let j = 0; j < seq.length; j++) {
        const k = i + j,
          unit = result[k];
        if (raw[k].cue === undefined || rank(e) >= 8) unit.cue = e.cue[j];
        taken.add(k);
      }
    }
  }
  return result;
}
