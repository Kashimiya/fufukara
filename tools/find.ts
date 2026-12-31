/** Search authorized files, not streaming previews. No user paths go to a catalogue. */
import { existsSync, lstatSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { delimiter, extname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { check, cleanString, displayError, ID, int, isObject } from '../shared/model.js';
import { sourceFolder, extractionDirectory } from './folder.js';
import { inboxRoot } from './inbox.js';
import { probe, videoContainer } from './media.js';

export interface Request {
  id: string;
  title: string;
  artists: string[];
  aliases?: string[];
  edition?: string;
  duration?: number;
  region?: string;
  /** Optional, verified single-disc label reference. Never a URL or path. */
  release?: { code: string; original: number; instrumental?: number };
}
export type Source = {
  provider: 'file' | 'android' | 'catalog';
  file?: string;
  title?: string;
  artist?: string;
  album?: string;
  track?: string;
  catalogNumber?: string;
  duration?: number;
  reference?: string;
  artwork?: string;
  size?: number;
  audio?: boolean;
  audioTracks?: ReturnType<typeof probe>['audioTracks'];
};
type Role = 'original' | 'instrumental' | 'lyrics' | 'cover';
export interface Candidate extends Source {
  role: Role;
  rank: number;
  review: string[];
  releaseMatch?: { code: string; track: number };
}
const audio = /\.(?:mp3|m4a|mp4|mkv|m4v|mov|avi|ogg|oga|flac|opus|wav|webm|aac|wma|ape|alac|aiff)$/i;
const lyrics = /\.(?:lrc|srt|ttml|vtt|txt)$/i;
const cover = /\.(?:jpg|jpeg|webp|png)$/i;
const accompaniment =
  /(?:伴奏|纯音乐|纯音|オフボーカル|カラオケ|カラオケ音源|歌なし|보컬\s*제거|반주|노래방|\b(?:karaoke|instrumental|instr|inst|minus[\s.-]*one|no[\s.-]*vo(?:x|cals?)|off[\s.-]*vocals?|mr|backing[\s.-]*track)\b)/iu;
const derivative =
  /(?:重制|钢琴|八音盒|翻唱|变速|加速|伴唱版|夜核|リミックス|カバー|ピアノ|オルゴール|ライブ版|リマスタ|アレンジ|アコースティック|리믹스|라이브|\b(?:cover|piano|lullaby|acoustic|orchestra|rework|mix|remix|remaster(?:ed)?|live|edit|extended|short|demo|ver\.?|version|alternate|slowed|sped[\s.-]*up|nightcore|tv[\s.-]*size|intro|reprise|vocal[\s.-]*only)\b)/iu;
const norm = (s = '') =>
  s
    .normalize('NFKC')
    .toLocaleLowerCase('en-US')
    .replace(/[^\p{Letter}\p{Number}]/gu, '');
const clean = (s = '') => s.normalize('NFKC').replaceAll('_', ' ').trim();
const meaningful = (s?: string) => !!s && !/^(?:null|<unknown>|unknown|未知|未知歌手)$/i.test(s);
const maxFile = 512 * 1024 * 1024;
const compatible = /\.(?:mp3|m4a|ogg|flac|wav)$/i;

export function requests(raw: unknown): Request[] {
  const items = Array.isArray(raw) ? raw : [raw];
  const ids = new Set<string>();
  check(items.length > 0 && items.length <= 200, '一次查找 1 到 200 首');
  return items.map((item, i) => {
    const valid = (x: unknown): x is string[] =>
      Array.isArray(x) && x.length <= 32 && x.every((s) => cleanString(s, 140) && norm(s).length > 0);
    check(
      isObject(item) &&
        cleanString(item.title, 180) &&
        norm(item.title).length > 0 &&
        valid(item.artists) &&
        item.artists.length > 0,
      '需要 title 和 artists 数组',
    );
    check(item.aliases === undefined || valid(item.aliases), '别名需为有效字符串数组');
    check(item.edition === undefined || cleanString(item.edition, 80), '版次名称无效');
    check(item.duration === undefined || int(item.duration, 1, 7200000), '参考时长请用毫秒');
    check(
      item.region === undefined || (typeof item.region === 'string' && /^[a-z]{2}$/i.test(item.region)),
      '地区需要两位字母',
    );
    if (item.release !== undefined) {
      const r = item.release;
      check(
        isObject(r) &&
          typeof r.code === 'string' &&
          /^[A-Za-z0-9][A-Za-z0-9._ -]{3,39}$/.test(r.code) &&
          norm(r.code).length >= 5 &&
          /[0-9]/.test(r.code) &&
          /[a-z]/i.test(r.code) &&
          int(r.original, 1, 999) &&
          (r.instrumental === undefined || (int(r.instrumental, 1, 999) && r.original !== r.instrumental)),
        '唱片编号和曲序无效，请使用单碟编号、原唱曲序及可选的伴奏曲序',
      );
    }
    const id = item.id ?? 'track-' + (i + 1);
    check(typeof id === 'string' && ID.test(id) && !ids.has(id), '歌曲标识重复或无效');
    ids.add(id);
    return { ...item, id } as unknown as Request;
  });
}

function removeEdition(text: string, edition?: string) {
  if (!edition) return text;
  const pattern = clean(edition)
    .split(/[\s.\-]+/)
    .filter(Boolean)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('[\\s.\\-]*');
  return pattern ? text.replace(new RegExp(pattern, 'ig'), ' ') : text;
}
/** A verified catalogue number + track is useful for 01.flac or Track03.wav.
 * Treat missing or conflicting identity as a lead, not a confirmed song. */
function releaseEvidence(req: Request, m: Source, stem: string, parent: string) {
  const r = req.release;
  if (!r || m.provider === 'catalog' || !audio.test(m.file ?? '')) return;
  const id = norm(r.code);
  const match = new RegExp('(?:^|[^a-z0-9])' + [...id].join('[._ -]*') + '(?:$|[^a-z0-9])', 'i');
  const tagged = norm(m.catalogNumber);
  if (tagged !== id && ![parent, stem, clean(m.album)].some((v) => match.test(v))) return;
  const number = Number(m.track?.match(/^\s*(\d{1,3})(?:\s*\/\s*\d+)?\s*$/)?.[1]);
  const printed = Number(stem.match(/^(?:track|trk|音轨)?[\s-]*(\d{1,3})(?=[. -]|$)/i)?.[1]);
  const track = number || printed;
  if (!track) return;
  const role = track === r.original ? 'original' : track === r.instrumental ? 'instrumental' : undefined;
  const conflict = !!((number && printed && number !== printed) || (tagged && tagged !== id));
  return { code: r.code, track, role, conflict };
}

export function rank(req: Request, m: Source): Candidate | null {
  const path = (m.file || '').replaceAll('\\', '/');
  const leaf = path.split('/').at(-1) || '';
  const stem = clean(leaf.slice(0, leaf.length - extname(leaf).length));
  const parent = clean(path.split('/').at(-2));
  const title = clean(m.title);
  const singer = clean(m.artist);
  const fromDirectory =
    /^(?:instrumental|vocals?|original|cover|伴奏|原唱|lyrics?|歌詞|封面|folder|front|audio|inst)$/iu.test(
      stem,
    );
  const names = [req.title, ...(req.aliases ?? [])].map(norm).sort((a, b) => b.length - a.length);
  const artists = req.artists.map(norm);
  const by = (v: string) => artists.includes(norm(v));
  const credits = (v: string) =>
    v.split(/(?:\s*[-–—/,&+、:【】()\[\]]\s*|\s+(?:feat\.?|ft\.?|with|x)\s+)/iu).filter(Boolean);
  const mentions = (v: string) => by(v) || credits(v).some(by);
  const taggedArtist = by(singer) || (credits(singer).length > 0 && credits(singer).every(by));
  const fs = norm(stem),
    tag = norm(title);
  const exact = names.includes(tag) || names.includes(fs);
  const match = (s: string) => {
    const flat = norm(s);
    if (names.some((n) => flat === n || (n.length >= 3 && flat.includes(n)))) return true;
    if (!s || !names.some((n) => n.length < 3 && flat.includes(n))) return false;
    // A short title must be a complete field or bounded by artist and version markers.
    const brief = clean(
      removeEdition(s, req.edition)
        .replace(accompaniment, ' ')
        .replace(/^\d{1,2}[.\- ]/, ''),
    );
    return names.some(
      (n) =>
        n.length < 3 &&
        (norm(brief) === n ||
          credits(brief).some((v) => norm(v) === n) ||
          artists.some((a) => norm(brief) === a + n || norm(brief) === n + a)),
    );
  };
  const disc = releaseEvidence(req, m, stem, parent);
  const named = match(title) || match(stem) || (fromDirectory && match(parent));
  if (!named && !disc?.role) return null;
  const marker = clean([title, stem, fromDirectory || accompaniment.test(parent) ? parent : ''].join(' '));
  const role: Role = lyrics.test(leaf)
    ? 'lyrics'
    : cover.test(leaf)
      ? 'cover'
      : accompaniment.test(marker) || disc?.role === 'instrumental'
        ? 'instrumental'
        : 'original';
  const media = role === 'original' || role === 'instrumental';
  const review: string[] = [];
  if (
    media &&
    req.release &&
    meaningful(m.catalogNumber) &&
    norm(m.catalogNumber) !== norm(req.release.code)
  )
    review.push('唱片编号标签与指定单碟不同');
  if (disc) {
    if (!named) review.push('仅按唱片编号和曲序找到，待核录音');
    if (
      disc.conflict ||
      !disc.role ||
      role !== disc.role ||
      (disc.role === 'instrumental' && /(?:原唱|\boriginal\b)/iu.test(stem) && !accompaniment.test(marker))
    )
      review.push('唱片编号、曲序或音轨标记冲突');
    if (disc.role === 'instrumental' && !accompaniment.test(marker))
      review.push('按曲序推测为伴奏，需确认人声');
  }
  const artistMatch = taggedArtist || mentions(stem) || mentions(parent);
  if (meaningful(singer) && !taggedArtist)
    review.push(mentions(singer) ? '另有未确认的歌手' : '歌手标签不匹配');
  else if (media && !artistMatch) review.push('待核对歌手');
  if (meaningful(m.title) && !match(title)) review.push('曲名标签不匹配');
  const requested = [req.title, ...(req.aliases ?? [])].map(clean);
  const different = removeEdition(marker, req.edition);
  if (media && req.edition && !norm(marker).includes(norm(req.edition))) review.push('缺少指定版次');
  const extra = derivative.test(different.replace(new RegExp(accompaniment, 'giu'), ' '));
  if (media && extra && !requested.some((t) => derivative.test(t) && norm(t) === tag))
    review.push('其他版本或改编');
  if (
    req.duration &&
    m.duration &&
    Math.abs(req.duration - m.duration) > Math.max(2000, req.duration * 0.015)
  )
    review.push('与参考时长不符');
  if (m.provider !== 'catalog' && media) {
    if (m.audio === false) review.push('未能解码');
    if (!m.duration) review.push('未知时长');
    if (videoContainer.test(leaf)) {
      if (m.audioTracks?.length !== 1) review.push('先核对视频内的音轨');
    } else {
      if (!compatible.test(leaf)) review.push('需先转码');
      if (m.size !== undefined && m.size > 144 * 1024 * 1024) review.push('超过包内音频限制');
    }
  }
  if (
    /\b(?:vocals?|acapella|a[\s.-]*cappella)[\s.-]*(?:stem|only|isolated)?\b|干声|纯人声/i.test(
      stem.replace(accompaniment, ''),
    )
  )
    review.push('可能只有人声');
  const matches = [stem, title, fromDirectory ? parent : ''].filter(Boolean).map((s) =>
    norm(
      removeEdition(s, req.edition)
        .replace(accompaniment, ' ')
        .replace(/^\d{1,2}[.\- ]/, ''),
    ),
  );
  const strong =
    exact ||
    names.some((n) =>
      matches.some(
        (trimmed) => trimmed === n || artists.some((a) => trimmed === a + n || trimmed === n + a),
      ),
    );
  if (named && !strong) review.push('仅为近似曲名');
  const tagged = norm(removeEdition(title, req.edition).replace(accompaniment, ' '));
  if (
    meaningful(m.title) &&
    match(title) &&
    !names.includes(tagged) &&
    !names.includes(tag) &&
    !names.some((n) => artists.some((a) => tagged === a + n || tagged === n + a))
  )
    review.push('曲名含额外标注');
  const rank =
    (exact ? 54 : strong ? 45 : 30) +
    (artistMatch ? 40 : 0) +
    (taggedArtist ? 5 : 0) +
    (req.edition && norm(marker).includes(norm(req.edition)) ? 28 : 0) +
    (m.duration && req.duration && Math.abs(m.duration - req.duration) < 1500 ? 8 : 0) -
    review.length * 16;
  return {
    ...m,
    role,
    rank,
    review,
    ...(disc?.role ? { releaseMatch: { code: disc.code, track: disc.track } } : {}),
  };
}

export function choose(req: Request, files: Source[], references: Source[] = []) {
  const ordered = (items: Source[]) =>
    items
      .map((s) => rank(req, s))
      .filter((c): c is Candidate => !!c)
      .sort(
        (a, b) =>
          b.rank - a.rank || String(a.file ?? a.reference).localeCompare(String(b.file ?? b.reference)),
      );
  const found = ordered(files);
  const catalog = ordered(references);
  function top(role: Role) {
    const usable = found.filter((s) => s.role === role && !s.review.length);
    return usable.length === 1 ? usable[0] : null;
  }
  const original = top('original'),
    inst = top('instrumental');
  const ambiguous = (['original', 'instrumental'] as Role[]).filter(
    (role) => found.filter((s) => s.role === role && !s.review.length).length > 1,
  );
  const drift = !!(
    original?.duration &&
    inst?.duration &&
    Math.abs(original.duration - inst.duration) > 3500
  );
  const status = ambiguous.length
    ? 'review'
    : drift
      ? 'check-mix'
      : original
        ? inst
          ? 'compare-pair'
          : 'separate'
        : inst
          ? 'instrumental-only'
          : found.some((s) => s.role === 'original' || s.role === 'instrumental')
            ? 'review'
            : 'missing';
  return {
    id: req.id,
    title: req.title,
    edition: req.edition,
    artists: req.artists,
    status,
    ambiguous,
    local: {
      original: original?.file ?? null,
      instrumental: drift ? null : (inst?.file ?? null),
      lyrics: top('lyrics')?.file ?? null,
      cover: top('cover')?.file ?? null,
    },
    files: found.slice(0, 30),
    catalog: {
      original: catalog.filter((c) => c.role === 'original').slice(0, 6),
      instrumental: catalog.filter((c) => c.role === 'instrumental').slice(0, 6),
    },
  };
}
export function scanFiles(roots: string[], songs: Request[], warnings: string[]) {
  const scanned = new Set<string>(),
    files: Source[] = [];
  const walk = (folder: string) => {
    let dir;
    try {
      dir = readdirSync(folder, { withFileTypes: true });
    } catch {
      warnings.push('无法读取目录 · ' + folder);
      return;
    }
    for (const f of dir) {
      if (f.isSymbolicLink() || f.name.startsWith('.') || f.name === 'node_modules') continue;
      const path = join(folder, f.name);
      if (f.isDirectory()) {
        if (f.name.toLowerCase() === extractionDirectory.toLowerCase()) continue;
        walk(path);
        continue;
      }
      if (!f.isFile() || scanned.has(path)) continue;
      const sounds = audio.test(f.name);
      if (!sounds && !lyrics.test(f.name) && !cover.test(f.name)) continue;
      scanned.add(path);
      let size: number;
      try {
        size = statSync(path).size;
      } catch {
        warnings.push('文件在扫描途中不可读 · ' + f.name);
        continue;
      }
      const item: Source = { file: path, provider: 'file', size };
      if (!sounds) {
        if (songs.some((s) => rank(s, item))) files.push(item);
        continue;
      }
      if (size > 0 && (size <= maxFile || videoContainer.test(path))) {
        try {
          const { duration, title, artist, album, codec, track, catalogNumber, audioTracks } = probe(path);
          Object.assign(item, { title, artist, album, duration, track, catalogNumber, audio: !!codec });
          if (videoContainer.test(path)) {
            item.audioTracks = audioTracks;
            if (audioTracks.length === 1 && audioTracks[0].duration)
              item.duration = audioTracks[0].duration;
          }
        } catch {
          item.audio = false;
        }
      } else item.audio = false;
      if (songs.some((s) => rank(s, item))) files.push(item);
    }
  };
  for (const root of new Set(roots)) {
    if (!existsSync(root)) {
      warnings.push('找不到目录 · ' + root);
      continue;
    }
    check(lstatSync(root).isDirectory() && !lstatSync(root).isSymbolicLink(), '请指定实际的曲库目录');
    walk(realpathSync(root));
  }
  return { files, checked: scanned.size };
}
export function parseAndroidLine(line: string): Source | null {
  const m = line.match(
    /^Row:\s*\d+\s+_id=(\d+), title=(.*?), artist=(.*?), album=(.*?), duration=(\d+|NULL), _data=(.+)$/,
  );
  if (
    !m ||
    !m[6].startsWith('/storage/') ||
    /\/(?:\.\.|Android\/(?:data|obb))\//i.test(m[6]) ||
    !audio.test(m[6])
  )
    return null;
  return {
    provider: 'android',
    file: m[6],
    title: m[2],
    artist: m[3],
    album: m[4],
    duration: Number(m[5]) || undefined,
  };
}
function phoneAudio(serial: string, songs: Request[]) {
  check(
    /^[\w.-]+(?::\d+)?$/.test(serial) && !serial.startsWith('-'),
    '需要明确指定已授权的 Android 设备序列号',
  );
  const r = spawnSync(
    process.env.ADB || 'adb',
    [
      '-s',
      serial,
      'shell',
      'content',
      'query',
      '--uri',
      'content://media/external/audio/media',
      '--projection',
      '_id:title:artist:album:duration:_data',
    ],
    { encoding: 'utf8', windowsHide: true, timeout: 60000, maxBuffer: 32 * 1024 * 1024 },
  );
  check(
    !r.error && r.status === 0 && !/Permission Denial|Exception|Error while/i.test(r.stdout),
    '手机媒体库不可读，核对 ADB 及所选设备',
  );
  const found = r.stdout
    .split(/\r?\n/)
    .map(parseAndroidLine)
    .filter((x): x is Source => !!x);
  check(
    found.length > 0 || !r.stdout.trim() || /No result found/i.test(r.stdout),
    '无法识别手机媒体库格式',
  );
  return { files: found.filter((item) => songs.some((s) => rank(s, item))), checked: found.length };
}

/** Caller has to opt in. Only text metadata leaves this module; playback URLs are ignored. */
export async function lookupCatalog(req: Request, term: string, country: string): Promise<Source[]> {
  const url = new URL('https://itunes.apple.com/search');
  url.search = new URLSearchParams({ term, country, entity: 'song', limit: '50' }).toString();
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(11500),
    redirect: 'error',
  });
  check(response.ok, '目录返回 HTTP ' + response.status);
  const j = (await response.json()) as { results?: Record<string, unknown>[] };
  check(Array.isArray(j.results), '没有可读的目录结果');
  const rows: Source[] = [];
  for (const x of j.results) {
    if (!cleanString(x.trackName, 280) || !cleanString(x.artistName, 240)) continue;
    const row: Source = {
      provider: 'catalog',
      title: x.trackName,
      artist: x.artistName,
      album: cleanString(x.collectionName, 240) ? x.collectionName : undefined,
      duration: int(x.trackTimeMillis, 10, 7200000) ? x.trackTimeMillis : undefined,
      reference:
        typeof x.trackViewUrl === 'string' && /^https:\/\/music\.apple\.com\//.test(x.trackViewUrl)
          ? x.trackViewUrl
          : undefined,
      artwork:
        typeof x.artworkUrl100 === 'string' &&
        /^https:\/\/[a-z0-9-]+\.mzstatic\.com\//.test(x.artworkUrl100)
          ? x.artworkUrl100
          : undefined,
    };
    if (rank(req, row)) rows.push(row);
  }
  return rows;
}
export async function findSongs(
  input: unknown,
  opts: { root?: string[]; phone?: string; catalog?: boolean },
) {
  const songs = requests(input);
  const configured = (process.env.FUFUKARA_MUSIC_DIRS ?? '').split(delimiter).filter(Boolean);
  const saved = opts.root?.length ? null : sourceFolder();
  const roots = (
    opts.root?.length
      ? opts.root
      : saved
        ? [saved]
        : configured.length
          ? configured
          : [join(homedir(), 'Music')]
  ).map((r) => resolve(r));
  const inbox = inboxRoot();
  if (!saved && !opts.root?.length && existsSync(inbox) && !roots.includes(inbox)) roots.push(inbox);
  const warnings: string[] = [];
  const local = scanFiles(roots, songs, warnings);
  let mobile = { files: [] as Source[], checked: 0 };
  if (opts.phone)
    try {
      mobile = phoneAudio(opts.phone, songs);
    } catch (e) {
      warnings.push(displayError(e));
    }
  const all = [...local.files, ...mobile.files];
  const results = [];
  let last = 0,
    useCatalog = !!opts.catalog;
  for (const req of songs) {
    const catalog = new Map<string, Source>();
    if (useCatalog) {
      const region = req.region?.toLowerCase() || 'us';
      const term = req.title + ' ' + (req.edition ?? '');
      const queries = [
        [req.artists[0] + ' ' + term, region],
        [term + ' instrumental', region],
      ];
      if (region !== 'us')
        queries.push([req.artists[0] + ' ' + term, 'us'], [term + ' instrumental', 'us']);
      if (req.aliases?.length) queries.push([req.aliases[0], 'us']);
      for (const [q, market] of queries) {
        if (
          catalog.size > 0 &&
          ['original', 'instrumental'].every((role) =>
            Array.from(catalog.values()).some((c) => {
              const r = rank(req, c);
              return r?.role === role && !r.review.length;
            }),
          )
        )
          break;
        if (Date.now() - last < 3300) await delay(3300 - (Date.now() - last));
        last = Date.now();
        try {
          for (const c of await lookupCatalog(req, q, market))
            catalog.set(c.reference ?? [c.title, c.artist, c.album, c.duration].join('|'), c);
        } catch (error) {
          warnings.push(req.id + ' · ' + displayError(error));
          if (String(error).includes('429') || error instanceof TypeError || error instanceof DOMException)
            useCatalog = false;
          break;
        }
      }
    }
    results.push(choose(req, all, [...catalog.values()]));
  }
  return { checked: { files: local.checked, android: mobile.checked }, warnings, results };
}
