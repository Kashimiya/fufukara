import { resolve, dirname, extname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import {
  readFileSync,
  statSync,
  realpathSync,
  mkdtempSync,
  existsSync,
  unlinkSync,
  rmdirSync,
} from 'node:fs';
import { check, int, LIMITS, type Media } from '../shared/model.js';
import { type Draft, type Assets, type MediaInput } from './compiler.js';

export function run(exe: string, args: string[], cap = 2 * 1024 * 1024) {
  const r = spawnSync(exe, args, { maxBuffer: cap, windowsHide: true, timeout: 240_000 });
  if (r.error)
    throw new Error(
      '无法运行 ' + exe + '，请检查 FFmpeg 的 PATH 或 FFMPEG / FFPROBE 设置。' + r.error.message,
    );
  check(r.status === 0, exe + ' 检查失败 · ' + r.stderr.toString('utf8').slice(-500));
  return r.stdout;
}
export const ffmpeg = () => process.env.FFMPEG || 'ffmpeg';
export const ffprobe = () => process.env.FFPROBE || 'ffprobe';
/** Accept local video containers only. A web address or a playlist is not a media asset. */
export const videoContainer = /\.(?:mp4|mkv|webm|m4v|mov|avi)$/i;
export function assertLocal(path: string) {
  check(
    typeof path === 'string' && path.trim() && !/^(?:[\\/]{2}|[a-z][a-z0-9+.-]+:)/i.test(path.trim()),
    '请提供本机文件，不支持网址或共享路径',
  );
}
function mediaInput(path: string) {
  assertLocal(path);
  return [
    '-protocol_whitelist',
    'file,pipe',
    ...(videoContainer.test(path)
      ? ['-format_whitelist', 'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi']
      : []),
  ];
}
interface StreamInfo {
  codec_type: string;
  codec_name?: string;
  sample_rate?: string;
  channels?: number;
  width?: number;
  height?: number;
  duration?: string;
  start_time?: string;
  tags?: { title?: string; language?: string; handler_name?: string };
}

export function probe(path: string, strictInput = false) {
  const r = run(ffprobe(), [
    '-v',
    'error',
    ...mediaInput(path),
    ...(strictInput && !videoContainer.test(path)
      ? ['-format_whitelist', 'mp3,flac,wav,mov,mp4,m4a,3gp,3g2,mj2,ogg,aac,aiff,ape,asf']
      : []),
    '-of',
    'json',
    '-show_entries',
    'format=duration:format_tags:stream=codec_type,codec_name,width,height,sample_rate,channels,duration,start_time:stream_tags=language,title,handler_name',
    resolve(path),
  ]);
  const { streams, format } = JSON.parse(r.toString('utf8'));
  // Vorbis comments, ID3 frames and CD rips use different casing and separators.
  // Only the few fields relevant to matching a recording leave this function.
  const tags = new Map<string, string>();
  for (const [key, value] of Object.entries(format?.tags ?? {})) {
    if (typeof value === 'string') tags.set(key.toLowerCase().replace(/[ _-]/g, ''), value);
  }
  const all: StreamInfo[] = Array.isArray(streams) ? streams : [];
  const tracks = all.filter((s) => s.codec_type === 'audio');
  const a = tracks[0],
    v = all.find((s) => s.codec_type === 'video');
  const audioTracks = tracks.map((s, i) => ({
    number: i + 1,
    codec: s.codec_name,
    channels: s.channels,
    title: s.tags?.title ?? s.tags?.handler_name,
    language: s.tags?.language,
    start: Number.isFinite(Number(s.start_time)) ? Math.round(Number(s.start_time) * 1000) : undefined,
    duration: Math.round(Number(s.duration) * 1000) || undefined,
  }));
  return {
    duration: Math.round(Number(format?.duration) * 1000) || 0,
    audioTracks,
    codec: a?.codec_name,
    rate: Number(a?.sample_rate) || undefined,
    channels: a?.channels as number | undefined,
    width: v?.width as number | undefined,
    height: v?.height as number | undefined,
    title: tags.get('title'),
    artist: tags.get('artist'),
    album: tags.get('album'),
    catalogNumber: tags.get('catalognumber') ?? tags.get('catalogno'),
    track: tags.get('track') ?? tags.get('tracknumber'),
  };
}
const codecs: Record<string, string[]> = {
  mp3: ['mp3'],
  m4a: ['aac', 'alac'],
  flac: ['flac'],
  wav: ['pcm_s16le', 'pcm_s24le', 'pcm_f32le'],
  ogg: ['vorbis', 'opus'],
};
export function audioFile(path: string, role: Media, decl: MediaInput) {
  const { duration, codec } = probe(path);
  const ext = extname(path).slice(1).toLowerCase();
  check(
    codec && codecs[ext]?.includes(codec) && int(duration, 1, 7_320_000),
    '音频格式、扩展名或时长无效，请用 MP3、FLAC、M4A、OGG 或 PCM WAV',
  );
  check(statSync(path).size <= LIMITS[role], '音频超过 144 MiB');
  run(ffmpeg(), [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostdin',
    '-xerror',
    '-protocol_whitelist',
    'file,pipe',
    '-i',
    path,
    '-map',
    '0:a:0',
    '-f',
    'null',
    '-',
  ]);
  return {
    name: 'audio/' + role + '.' + ext,
    bytes: readFileSync(path),
    duration,
    offset: decl.offset ?? 0,
    origin: decl.origin ?? ('supplied' as const),
  };
}
/** Convert a selected audio stream in an existing personal recording. Only the
 * verified MP3 bytes survive, never the original container or its metadata. */
export function extractVideo(source: string, role: Media, decl: MediaInput) {
  assertLocal(source);
  check(videoContainer.test(source), '需要 MP4、MKV、MOV、M4V、AVI 或 WebM 本地视频');
  const path = realpathSync(source);
  assertLocal(path);
  check(videoContainer.test(path) && statSync(path).isFile(), '视频素材必须是本机普通文件');
  const info = probe(path);
  check(info.audioTracks.length > 0, '视频没有可用音轨');
  check(
    decl.audioTrack !== undefined || info.audioTracks.length === 1,
    '视频包含多条音轨，请先 probe 核对，再用 --track 或 audioTrack 指定音轨序号',
  );
  const n = decl.audioTrack ?? 1;
  check(int(n, 1, info.audioTracks.length), '音轨序号超出范围，第一轨为 1');
  const stream = info.audioTracks[n - 1];
  const expected = stream.duration ?? info.duration;
  check(int(expected, 1, 7320000), '音轨时长未知或超出上限');
  const folder = mkdtempSync(join(tmpdir(), 'fufu-local-'));
  const temp = join(folder, 'selected.mp3');
  try {
    const passthrough = stream.codec === 'mp3';
    const codec = passthrough
      ? ['-c:a', 'copy']
      : [
          '-c:a',
          'libmp3lame',
          '-q:a',
          '2',
          ...(stream.channels && stream.channels > 2 ? ['-ac', '2'] : []),
        ];
    run(ffmpeg(), [
      '-hide_banner',
      '-loglevel',
      'error',
      '-nostdin',
      '-xerror',
      '-n',
      ...mediaInput(path),
      '-i',
      path,
      '-map',
      '0:a:' + (n - 1),
      '-vn',
      '-dn',
      '-sn',
      '-map_metadata',
      '-1',
      '-map_metadata:s:a',
      '-1',
      '-map_chapters',
      '-1',
      ...codec,
      temp,
    ]);
    const asset = audioFile(temp, role, decl);
    if (stream.duration)
      check(Math.abs(stream.duration - asset.duration) < 300, '提取前后音轨时长异常，请核对源文件');
    return {
      asset,
      track: n,
      sourceCodec: stream.codec,
      sourceStart: stream.start,
      mode: passthrough ? 'copy' : 'encode',
    };
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
    rmdirSync(folder);
  }
}

export function coverFile(path: string) {
  const p = probe(path);
  check(!p.codec && p.width && p.height && p.width * p.height <= 64_000_000, '封面应为有效的图片');
  const bytes = run(
    ffmpeg(),
    [
      '-loglevel',
      'error',
      '-nostdin',
      '-protocol_whitelist',
      'file,pipe',
      '-i',
      path,
      '-map_metadata',
      '-1',
      '-frames:v',
      '1',
      '-vf',
      'scale=768:768:force_original_aspect_ratio=decrease',
      '-c:v',
      'libwebp',
      '-quality',
      '85',
      '-f',
      'webp',
      'pipe:1',
    ],
    LIMITS.cover,
  );
  check(
    bytes.subarray(0, 4).toString() === 'RIFF' &&
      bytes.subarray(8, 12).toString() === 'WEBP' &&
      bytes.length > 20,
    '封面转换失败',
  );
  // The WebP muxer cannot seek on stdout to finalize RIFF length.
  if (bytes.readUInt32LE(4) === 0) bytes.writeUInt32LE(bytes.length - 8, 4);
  check(bytes.readUInt32LE(4) === bytes.length - 8, 'WebP 文件头长度错误');
  return { name: 'cover.webp', bytes };
}
export function assetsFor(d: Draft, source: string): Assets {
  const result: Assets = {};
  const locate = (p: string) => {
    assertLocal(p);
    const absolute = realpathSync(resolve(dirname(source), p));
    assertLocal(absolute);
    check(statSync(absolute).isFile(), '素材不是普通文件');
    return absolute;
  };
  if (d.files?.cover) result.cover = coverFile(locate(d.files.cover));
  const used = new Set<string>();
  for (const role of ['original', 'instrumental'] as const) {
    const track = d.files?.[role];
    if (!track) continue;
    const path = locate(track.path);
    if (videoContainer.test(path)) {
      const key = path + '#' + (track.audioTrack ?? 1);
      check(!used.has(key), '同一视频的同一轨不能兼作原唱和伴奏');
      used.add(key);
      result[role] = extractVideo(path, role, track).asset;
    } else {
      check(track.audioTrack === undefined, 'audioTrack 只用于选择视频内的音轨');
      result[role] = audioFile(path, role, track);
    }
  }
  return result;
}
/** Quick, acoustic cross-check. Estimate mediaB - mediaA at three separate windows.
 * Onset envelopes suppress sustained vocal energy. Low-confidence windows never prove alignment. */
export function compareTracks(a: string, b: string) {
  const length = Math.min(probe(a).duration, probe(b).duration);
  check(length >= 8000, '双轨分析需要至少八秒音频');
  const radius = Math.min(1200, Math.floor(length / 60));
  const span = Math.min(1600, Math.floor(length / 30));
  function envelope(file: string, at: number) {
    const pcm = run(ffmpeg(), [
      '-loglevel',
      'error',
      '-nostdin',
      '-ss',
      String(at / 1000),
      '-protocol_whitelist',
      'file,pipe',
      '-i',
      resolve(file),
      '-t',
      String((span + 2 * radius) / 100),
      '-vn',
      '-af',
      'highpass=f=150',
      '-ar',
      '8000',
      '-ac',
      '1',
      '-f',
      's16le',
      '-',
    ]);
    const out: number[] = [];
    let previous = 0;
    for (let k = 0; k + 160 <= pcm.length; k += 160) {
      let sum = 0;
      for (let j = k; j < k + 160; j += 2) sum += pcm.readInt16LE(j) ** 2;
      const mag = Math.log(1 + sum / 80);
      out.push(Math.min(5, Math.max(0, mag - previous)));
      previous = mag;
    }
    return out;
  }
  const windows = [0.18, 0.5, 0.82].map((fraction) => {
    const at = Math.max(
      0,
      Math.min(Math.round(length * fraction - (span + 2 * radius) * 5), length - (span + 2 * radius) * 10),
    );
    const x = envelope(a, at),
      y = envelope(b, at);
    const scores: { offset: number; score: number }[] = [];
    for (let delay = -radius; delay <= radius; delay++) {
      let xy = 0,
        xx = 0,
        yy = 0;
      for (let i = radius + 1; i < radius + span; i++) {
        const u = x[i] ?? 0,
          v = y[i + delay] ?? 0;
        xy += u * v;
        xx += u * u;
        yy += v * v;
      }
      const score = xy / Math.sqrt(xx * yy || 1);
      scores.push({ offset: delay * 10, score });
    }
    scores.sort((p, q) => q.score - p.score);
    const peak = scores[0];
    const second = scores.find((p) => Math.abs(p.offset - peak.offset) > 60)?.score ?? 1;
    return {
      at: at + radius * 10,
      offset: peak.offset,
      match: Number(peak.score.toFixed(3)),
      clear: peak.score > 0.38 && peak.score - second > 0.045,
    };
  });
  const offsets = windows.map((w) => w.offset).sort((a, b) => a - b);
  const aligned = windows.every((w) => w.clear) && offsets[2] - offsets[0] <= 50;
  return {
    windows,
    suggestedOffset: aligned ? offsets[1] : null,
    verdict: aligned ? '三个窗口支持固定偏移，请试听' : '无法确认固定偏移，检查版本、前奏和间奏',
  };
}
