import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  statSync,
  mkdtempSync,
  rmSync,
  linkSync,
  unlinkSync,
  readdirSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { configureFolder, extractFolder } from './folder.js';
import { receive } from './inbox.js';
import { findSongs } from './find.js';
import { story } from './story.js';
import { phrasing } from './phrasing.js';
import { applyTiming } from './apply-timing.js';
import { tmpdir, homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { extname, resolve, dirname, basename, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { check, displayError, MAX_ARCHIVE, type Language, type Media } from '../shared/model.js';
import { loadArchive, decodeArchive, digest, parseJson } from '../shared/pack.js';
import { parseFeedback, type Feedback } from '../shared/changes.js';
import { audit, compileSong, makeLines, type Assets, type Draft } from './compiler.js';
import { alternatives, dictionary, readings, resolveUnits, type Entry } from './lexicon.js';
import {
  assetsFor,
  probe,
  compareTracks,
  audioFile,
  coverFile,
  run,
  ffmpeg,
  extractVideo,
} from './media.js';
import { scaffold, v1Draft } from './source.js';

const bundled = import.meta.url.endsWith('/cli.mjs');
const localConfig = fileURLToPath(new URL('./machine.json', import.meta.url));
const machine = bundled && existsSync(localConfig) ? JSON.parse(readFileSync(localConfig, 'utf8')) : {};
for (const k of ['FFMPEG', 'FFPROBE', 'FUFUKARA_PYTHON', 'FUFUKARA_MUSIC_DIRS', 'FUFUKARA_INBOX', 'ADB'])
  if (!process.env[k] && machine[k]) process.env[k] = machine[k];
const baseUrl = new URL(
  import.meta.url.endsWith('/cli.mjs') ? './base.jsonl' : '../lexicon/base.jsonl',
  import.meta.url,
);
const personalFolder = resolve(process.env.FUFUKARA_HOME || join(homedir(), '.fufukara'), 'lexicon');
function personalPath() {
  if (!existsSync(personalFolder)) return;
  const latest = readdirSync(personalFolder)
    .filter((file) => /^v[0-9]{9}\.jsonl$/.test(file))
    .sort()
    .pop();
  return latest ? join(personalFolder, latest) : undefined;
}
function nextPath() {
  const prev = personalPath();
  const next = prev ? Number(basename(prev, '.jsonl').slice(1)) + 1 : 1;
  return join(personalFolder, 'v' + String(next).padStart(9, '0') + '.jsonl');
}
const base = dictionary(readFileSync(fileURLToPath(baseUrl), 'utf8'));
const help = `fufukara · Node 22+
  doctor                                local audio engines
  profile                               active local lexicon, no song data
  separate MIX OUTPUT_DIR                local HDemucs accompaniment and vocals
  align VOCALS DRAFT.json PROPOSAL.json  local MMS_FA timing proposal
  apply DRAFT.json TIMED.json --alignment PROPOSAL.json [--reviewed lineID,...]
  folder [DIR] [--reset]                 show, remember or clear the private local source folder
  extract-dir [DIR]                      batch MP3 export from local videos, leaving sources intact
  find SONGS.json [--root MUSIC] [--root MORE] [--phone SERIAL] [--catalog] [--report NEW.json]
  inbox DRIVE_LINK                       identify a personal Drive item for the connected Skill
  inbox FILE [FILE ...] [--name ORIGINAL_NAME] [--bytes SIZE]  store local media without duplicates
  probe FILE [FILE ...]                 inspect local media and audio tracks
  extract VIDEO NEW.mp3 [--track N]     extract a local audio track (first = 1)
  compare ORIGINAL INSTRUMENTAL         check alignment in three windows
  read ja|ko TEXT [--lex MY.jsonl]      kana / hangul → ready units
  lookup ja|ko SYLLABLE                 inspect built-in alternatives
  init LYRICS.lrc DRAFT.json [--audio ORIGINAL] [--lang ja|ko]
  phrasing DRAFT.json [--bpm 120]        suggest reading breaks from measured ends
  story DRAFT.json|SONG.ktvpkg [--detail]  read lyrics without title / review cues in context
  units DRAFT.json [--lex MY.jsonl]      list resolved syllables and candidates
  build DRAFT.json SONG.ktvpkg [--lex MY.jsonl] [--patch EDITS.fufupatch]
  verify SONG.ktvpkg [--detail]         validate every byte against the manifest
  upgrade V1.ktvpkg V2.ktvpkg [--revision 2]   import a previous export
  feedback EDITS.fufupatch              read local corrections and marks
  learn EDITS.fufupatch [NEW.jsonl] [--lex CURRENT.jsonl]
Omit NEW.jsonl to version the personal lexicon. --base-only ignores personal defaults.
Media outputs are new files. Only --catalog requests public release metadata, never audio.`;
const textFile = (p: string) => readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
function jsonFile(path: string) {
  return JSON.parse(textFile(path));
}
function safeWrite(dest: string, contents: Uint8Array | string) {
  const full = resolve(dest),
    folder = dirname(full);
  mkdirSync(folder, { recursive: true });
  check(!existsSync(full), '目标文件已存在，请换一个输出名 · ' + basename(dest));
  const tmp = join(folder, '.' + randomUUID() + '.tmp');
  try {
    writeFileSync(tmp, contents, { flag: 'wx' });
    try {
      linkSync(tmp, full);
    } catch (e: any) {
      if (!['EACCES', 'ENOTSUP', 'EPERM', 'EXDEV', 'EINVAL'].includes(e.code)) throw e;
      writeFileSync(full, contents, { flag: 'wx' });
    }
  } finally {
    if (existsSync(tmp)) unlinkSync(tmp);
  }
}
function readPackages(f: string) {
  check(statSync(f).size <= MAX_ARCHIVE, '包太大');
  return readFileSync(f);
}
function readFeedback(path: string) {
  check(statSync(path).size <= 12 * 1024 * 1024, '修正文件过大');
  const contents = jsonFile(path);
  const data = contents?.format === 'fufukara-backup' && contents.version === 1 ? contents.songs : contents;
  const records: Feedback[] = Array.isArray(data) ? data.map(parseFeedback) : [parseFeedback(data)];
  check(new Set(records.map((p) => p.songId)).size === records.length, '修正文件有重复录音');
  return records;
}
export function learn(records: Feedback[], existing: Entry[]) {
  const lines = [...existing];
  let added = 0;
  const seen = new Map<string, string>();
  for (const p of records)
    for (const c of p.corrections) {
      if (!c.remember) continue;
      const k = c.lang + ':' + c.read.normalize('NFC').toLowerCase();
      check(!seen.has(k) || seen.get(k) === c.cue, '同一读音出现不同的长期偏好，未写入 · ' + c.read);
      if (seen.has(k)) continue;
      seen.set(k, c.cue);
      const entry: Entry = {
        lang: c.lang,
        reading: [c.read],
        cue: [c.cue],
        scope: 'personal',
        source: 'confirmed',
      };
      const prev = lines.findIndex(
        (e) =>
          e.lang === c.lang &&
          !e.artist &&
          !e.song &&
          !e.contains &&
          e.reading.length === 1 &&
          e.reading[0].toLowerCase() === c.read.toLowerCase(),
      );
      if (prev >= 0) lines[prev] = entry;
      else lines.push(entry);
      added++;
    }
  return { lines, added };
}
async function upgrade(src: string, out: string, revision = 1) {
  const archive = readPackages(src);
  const files = decodeArchive(archive, true);
  const meta = parseJson(files['manifest.json'], 'manifest');
  check(files['lyric.json'], '旧包没有 lyric.json');
  const lyrics = parseJson(files['lyric.json'], 'lyric');
  const identity =
    files[meta.entries?.audio ?? 'audio.mp3'] ??
    new TextEncoder().encode(JSON.stringify([meta.track?.title, meta.track?.artist, lyrics.timeline]));
  const id = 'v1-' + (await digest(identity)).slice(0, 24);
  const draft = v1Draft(meta, lyrics, id);
  draft.song.revision = revision;
  const folder = mkdtempSync(join(tmpdir(), 'fufukara-'));
  const assets: Assets = {};
  try {
    for (const kind of ['audio', 'cover'] as const) {
      const name =
        meta.entries?.[kind] ??
        (meta.includes?.[kind] ? (kind === 'audio' ? 'audio.mp3' : 'cover.jpg') : undefined);
      if (name === undefined) continue;
      const valid =
        kind === 'audio' ? /\.(mp3|flac|m4a|ogg|wav|mp4|aac|oga|opus|webm)$/i : /\.(jpe?g|png|webp)$/i;
      check(
        typeof name === 'string' && valid.test(name) && Object.hasOwn(files, name),
        '旧包附件找不到或路径不支持',
      );
      // Old exports may use a local track UUID as their basename. Never use it as an output path.
      const ext = extname(name).toLowerCase();
      let path = join(folder, kind + ext);
      writeFileSync(path, files[name], { flag: 'wx' });
      if (kind === 'audio') {
        if (!['.mp3', '.flac', '.m4a', '.ogg', '.wav'].includes(ext)) {
          const converted = join(folder, 'original.mp3');
          run(ffmpeg(), [
            '-loglevel',
            'error',
            '-nostdin',
            '-n',
            '-protocol_whitelist',
            'file,pipe',
            '-i',
            path,
            '-map',
            '0:a:0',
            '-codec:a',
            'libmp3lame',
            '-q:a',
            '2',
            converted,
          ]);
          path = converted;
        }
        assets.original = audioFile(path, 'original', { path });
      } else assets.cover = coverFile(path);
    }
    const result = await compileSong(draft, assets, []);
    safeWrite(out, result.bytes);
    return {
      file: out,
      ...result.report,
      archiveNotice: '仅转换活动分组与播放所需资源，原始来源文件和其他分组留在 v1，保留旧包。',
    };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
async function main() {
  const { positionals, values: v } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      root: { type: 'string', multiple: true },
      reset: { type: 'boolean' },
      track: { type: 'string' },
      name: { type: 'string' },
      bytes: { type: 'string' },
      phone: { type: 'string' },
      catalog: { type: 'boolean' },
      report: { type: 'string' },
      revision: { type: 'string' },
      'base-only': { type: 'boolean' },
      bpm: { type: 'string' },
      alignment: { type: 'string' },
      reviewed: { type: 'string' },
      device: { type: 'string' },
      lex: { type: 'string' },
      patch: { type: 'string' },
      lang: { type: 'string' },
      audio: { type: 'string' },
      detail: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  });
  const [command, input, out] = positionals;
  if (v.help || !command || command === 'help') {
    console.log(help);
    return;
  }
  check(!v.reset || command === 'folder', '--reset 只适用于 folder');
  if (command === 'folder' || command === 'extract-dir') {
    check(
      positionals.length <= 2 && !v.root && !v.track,
      '请提供单个本地目录。多音轨视频用 extract 单独处理',
    );
    if (command === 'folder') return configureFolder(input, v.reset);
    const result = extractFolder(input, safeWrite);
    if (result.failed) process.exitCode = 1;
    return result;
  }
  if (['doctor', 'separate', 'align'].includes(command)) {
    const python = process.env.FUFUKARA_PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3');
    const script = fileURLToPath(
      new URL(bundled ? '../scripts/studio.py' : '../skills/fufukara/scripts/studio.py', import.meta.url),
    );
    const args = ['-I', script, '--device', v.device ?? 'auto', command, ...positionals.slice(1)];
    const child = spawnSync(python, args, { windowsHide: true, stdio: 'inherit', timeout: 1200000 });
    if (child.error) throw child.error;
    process.exitCode = child.status ?? 1;
    return;
  }
  check(
    v.track === undefined || command === 'extract',
    '--track 只用于 extract，制包请在草稿中写 audioTrack',
  );
  check(!v.lex || !v['base-only'], '--base-only 和 --lex 只能选择一个');
  const userFile = v['base-only'] ? undefined : (v.lex ?? personalPath());
  const usesLex = ['profile', 'learn', 'read', 'lookup', 'build', 'units', 'phrasing', 'apply'].includes(
    command,
  );
  const privateLex = usesLex && userFile ? dictionary(textFile(userFile), true) : [];
  const lex = base.concat(privateLex);
  if (command === 'profile')
    return { active: userFile ?? null, personal: privateLex.length, base: base.length };
  check(input, '请提供输入，使用 --help 查看用法');
  if (command === 'inbox') {
    const result = await receive(positionals.slice(1), v);
    if ('failed' in result && result.failed) process.exitCode = 1;
    return result;
  }
  if (command === 'story') {
    const data =
      extname(input).toLowerCase() === '.ktvpkg'
        ? (await loadArchive(readPackages(input))).pack
        : jsonFile(input);
    return story(data, v.detail);
  }
  if (command === 'find') {
    const report = await findSongs(jsonFile(input), v);
    if (v.report) {
      safeWrite(v.report, JSON.stringify(report, null, 2) + '\n');
      return {
        file: v.report,
        checked: report.checked,
        warnings: report.warnings,
        tracks: report.results.map((r) => ({
          id: r.id,
          status: r.status,
          local: r.files.length,
          originals: r.catalog.original.length,
          accompaniments: r.catalog.instrumental.length,
        })),
      };
    }
    return report;
  }
  if (command === 'learn') {
    check(out || (!v.lex && !v['base-only']), '使用显式词库时请明确提供新输出路径');
    const { lines, added } = learn(readFeedback(input), privateLex);
    check(added, '没有勾选「以后这样念」的修正，未写文件');
    if (!out && JSON.stringify(lines) === JSON.stringify(privateLex))
      return { file: userFile, unchanged: true, entries: lines.length };
    const dest = out ?? nextPath();
    safeWrite(dest, lines.map((e) => JSON.stringify(e)).join('\n') + '\n');
    return { file: dest, confirmed: added, entries: lines.length, active: !out };
  }
  if (command === 'probe')
    return positionals.slice(1).map((path) => ({ file: basename(path), ...probe(path) }));
  if (command === 'feedback') return readFeedback(input);
  if (command === 'verify') {
    const { pack, key } = await loadArchive(readPackages(input));
    return { key, ...audit(pack), ...(v.detail ? { pack } : {}) };
  }
  if (command === 'units') return makeLines(jsonFile(input), lex);
  if (command === 'phrasing')
    return phrasing(jsonFile(input), lex, v.bpm === undefined ? undefined : Number(v.bpm));
  check(out, '请提供第二个参数，使用 --help 查看用法');
  if (command === 'extract') {
    check(extname(out).toLowerCase() === '.mp3', '输出请使用 .mp3 后缀');
    check(!/^(?:[\\/]{2}|[a-z][a-z0-9+.-]+:)/i.test(out.trim()), '仅支持本机输出路径');
    check(!existsSync(out), '目标文件已存在，请使用新的输出路径');
    check(v.track === undefined || /^[1-9]\d*$/.test(v.track), '音轨序号从 1 开始');
    const { asset, ...source } = extractVideo(input, 'original', {
      path: input,
      audioTrack: v.track === undefined ? undefined : Number(v.track),
    });
    safeWrite(out, asset.bytes);
    return { file: out, ...source, duration: asset.duration, bytes: asset.bytes.byteLength };
  }
  if (command === 'compare') return compareTracks(input, out);
  if (command === 'read' || command === 'lookup') {
    check(['ja', 'ko', 'en', 'mixed'].includes(input), '语种为 ja、ko、en 或 mixed');
    const lang = input as Language;
    if (command === 'lookup') {
      const [match] = resolveUnits(
        [{ read: out, lang }],
        { lang, artists: [], id: 'lookup', title: 'lookup', revision: 1, duration: 1, timing: 'manual' },
        '',
        lex,
      );
      return { reading: out, preferred: match.cue, candidates: alternatives(out, lang) };
    }
    return resolveUnits(
      readings(out, lang),
      { lang, artists: [], id: 'lookup', title: 'lookup', revision: 1, duration: 1, timing: 'manual' },
      out,
      lex,
    );
  }
  if (command === 'apply') {
    check(v.alignment, '请指定 --alignment 对齐文件');
    const timed = applyTiming(jsonFile(input), jsonFile(v.alignment), v.reviewed?.split(',') ?? [], lex);
    safeWrite(out, JSON.stringify(timed, null, 2) + '\n');
    return { file: out, lines: timed.lines.length, precision: timed.song.timing };
  }
  if (command === 'init') {
    check(v.lang === undefined || ['ja', 'ko', 'en', 'mixed'].includes(v.lang), '语种设置无效');
    const { draft, anchors } = scaffold(
      input,
      v.audio ? resolve(v.audio) : undefined,
      v.lang as Language | undefined,
    );
    safeWrite(out, JSON.stringify(draft, null, 2) + '\n');
    return {
      file: out,
      lines: draft.lines.length,
      timing: draft.song.timing,
      ...(anchors.length ? { sourceWordTimes: anchors } : {}),
      todo: '核对歌手、版次、读音、翻译与演出。源词时间须按实际发音逐一确认。',
    };
  }
  check(['upgrade', 'build'].includes(command), '未知操作 · ' + command);
  check(extname(out).toLowerCase() === '.ktvpkg', '输出名使用 .ktvpkg 后缀');
  if (command === 'upgrade') return upgrade(input, out, Number(v.revision ?? 1));
  const d = jsonFile(input) as Draft;
  check(
    d?.song?.title && d.song.artists?.length && !d.song.artists.includes('待填歌手'),
    '请先补全曲名和歌手',
  );
  const f = v.patch ? readFeedback(v.patch).find((p) => p.songId === d.song.id) : undefined;
  check(!v.patch || f, '修正文件中没有对应的录音');
  const media = assetsFor(d, input);
  const compiled = await compileSong(d, media, lex, f);
  safeWrite(out, compiled.bytes);
  return {
    file: out,
    key: compiled.key,
    bytes: compiled.bytes.length,
    ...compiled.report,
    protected: f?.corrections.length ?? 0,
    marks: f?.marks.length ?? 0,
  };
}
main()
  .then((result) => {
    if (result !== undefined) console.log(JSON.stringify(result, null, 2));
  })
  .catch((e) => {
    console.error('fufukara · ' + displayError(e));
    process.exitCode = 1;
  });
