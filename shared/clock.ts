import { indexAt, type Line, type Media, type Pack } from './model.js';
export type Mode = 'room' | 'manual' | Media;
export function mediaMode(mode: Mode): mode is Media {
  return mode === 'original' || mode === 'instrumental';
}
export const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
export function mediaToCue(pack: Pack, role: Media, time: number, userOffset: number) {
  return time - (pack.manifest.files[role]?.offset ?? 0) + userOffset;
}
export function cueToMedia(pack: Pack, role: Media, time: number, userOffset: number) {
  const f = pack.manifest.files[role];
  return clamp(
    time + (f?.offset ?? 0) - userOffset,
    0,
    Math.max(0, (f?.duration ?? pack.manifest.song.duration) - 1),
  );
}
export function chooseMode(pack: Pack, room: boolean, manual: boolean, preferred?: Media): Mode {
  if (pack.manifest.song.timing === 'manual' || (room && manual)) return 'manual';
  if (room) return 'room';
  const f = pack.manifest.files;
  return preferred && f[preferred]
    ? preferred
    : f.original
      ? 'original'
      : f.instrumental
        ? 'instrumental'
        : 'room';
}
export function currentLine(pack: Pack, ms: number) {
  const index = indexAt(pack.lines, ms);
  const row = pack.lines[index],
    next = pack.lines[index + 1];
  // Offer the incoming line in a long break while leaving the clock and effects untouched.
  if (next && ms >= row.end && next.at - row.end >= 1400 && next.at - ms < 3000) return index + 1;
  return index;
}
export function unitsText(l: Line) {
  return l.units
    .map((u, i) => (i > 0 ? (u.gap === 'breath' ? ' ǀ ' : u.gap === 'space' ? ' ' : '') : '') + u.cue)
    .join('');
}
export function highlight(l: Line, ms: number, layer: 'cue' | 'roman' | 'original' = 'cue') {
  const visible = (i: number) =>
    layer === 'roman' || (layer === 'original' ? l.writing?.[i] : l.units[i].cue);
  if (ms < l.at) return { idx: -1, amount: 0 };
  if (l.units[0]?.at == null) return { idx: -1, amount: 1 };
  const i = indexAt(l.units as { at: number }[], ms);
  let begin = i;
  while (begin > 0 && !visible(begin)) begin--;
  let end = i + 1;
  while (end < l.units.length && !visible(end)) end++;
  const from = l.units[begin].at!,
    to = l.units[end]?.at ?? l.end;
  return { idx: begin, amount: clamp((ms - from) / (to - from || 1), 0, 1) };
}
export function effectPhase(at: number, duration: number, ms: number) {
  return clamp((ms - at) / duration, 0, 1);
}
