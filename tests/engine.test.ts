import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { dictionary, readings, resolveUnits, alternatives, type RawUnit } from '../tools/lexicon.js';
import { fromText, v1Draft } from '../tools/source.js';
import { makeLines, makeEvents, type Draft } from '../tools/compiler.js';
import { parseFeedback, amend, emptyChanges, conflicts, correctedLine, mark } from '../shared/changes.js';
import { applyPhonology, koreanToRomaji } from '../tools/language/korean.js';
import { splitKanaMoras } from '../tools/language/kana.js';
import { JA_ROMAJI_TABLE } from '../tools/language/table.js';
import { KO_SYLLABLE_TABLE } from '../tools/language/koreanTable.js';

const lex = dictionary(readFileSync('lexicon/base.jsonl', 'utf8'));
const sample = JSON.parse(readFileSync('examples/bay.json', 'utf8')) as Draft;
const song = sample.song;
function line(s: string) {
  return resolveUnits(readings(s, 'ja'), song, s, lex)
    .map((u) => u.cue)
    .join('');
}
for (const [kana, expect] of [
  ['きょ', 'kyo'],
  ['はるか', 'ha ru ka'],
  ['まかれ', 'ma ka re'],
  ['ちょっと', "cho 't to"],
  ['コーヒー', 'ko o hi i'],
  ['しゃしん', 'sha shi n'],
]) {
  test('日语拍 · ' + kana, () =>
    assert.equal(
      splitKanaMoras(kana)
        .map((x) => x.romaji)
        .join(' '),
      expect,
    ),
  );
}
for (const [hangul, pron] of [
  ['같이', '가치'],
  ['옷이', '오시'],
  ['학교', '학꾜'],
  ['학문', '항문'],
  ['국물', '궁물'],
  ['신라', '실라'],
]) {
  test('韩语音变 · ' + hangul, () => assert.equal(applyPhonology(hangul), pron));
}
test('混写保留读者习惯与英文，不把未知汉字硬猜成读音', () => {
  assert.equal(line('はるか'), '哈鲁卡');
  assert.equal(line('まかれ'), '马卡re');
  assert.equal(line('はるか Feel-good'), '哈鲁卡Feel-good');
  assert.equal(line('No I Do Tonight'), 'NoIDoTonight');
  assert.throws(() => readings('天使', 'ja'), /补充假名/);
  assert.deepEqual(koreanToRomaji('같이'), ['ga', 'chi']);
  assert.equal(readings('같이 GO', 'ko').at(-1)?.lang, 'en');
});
test('全部内置读音表都能回到罗马音，促音停一拍', () => {
  for (const [lang, set] of [
    ['ja', JA_ROMAJI_TABLE],
    ['ko', KO_SYLLABLE_TABLE],
  ] as const) {
    for (const key of Object.keys(set)) {
      const options = alternatives(key, lang);
      assert.ok(options.length);
      assert.ok(options.every((x) => typeof x === 'string'));
    }
  }
  assert.equal(alternatives("'p", 'ja')[0], '');
});
test('相同短语只在指定歌手、语种和上下文下生效', () => {
  const more = dictionary(
    [
      '{"lang":"ja","reading":["ha"],"cue":["夏"]}',
      '{"lang":"ja","reading":["ha","ru"],"cue":["春",""],"artist":"夜行線","contains":"春"}',
    ].join('\n'),
    true,
  );
  const units: RawUnit[] = [{ read: 'ha', cue: '哈' }, { read: 'ru' }];
  assert.equal(resolveUnits(units, song, '春', more)[0].cue, '春');
  assert.equal(resolveUnits(units, song, '冬', more)[0].cue, '夏');
  assert.notEqual(resolveUnits(units, { ...song, lang: 'ko' }, '春', more)[0].cue, '春');
  assert.equal(resolveUnits(units, { ...song, artists: ['B'] }, '春', more)[0].cue, '夏');
  assert.throws(() => dictionary('{"lang":"ja","reading":["a"],"cue":[]}'), /等长/);
  assert.throws(() => dictionary('{oops'), /JSONL/);
});
test('LRC 多时间头、毫秒、偏移、元数据、增强标记有据可查', () => {
  const { draft, anchors } = fromText(
    '[ti:光]\n[ar:歌手]\n[offset:50]\n[00:01.20][00:04.2]あ\n[00:08.000]<00:08.000>い<00:08.500>ろ',
    { songId: 'song', title: 'x', artist: 'y', duration: 12000 },
  );
  assert.deepEqual(
    draft.lines.map((l) => l.at),
    [1150, 4150, 7950],
  );
  assert.equal(draft.song.title, '光');
  assert.equal(draft.lines[2].text, 'いろ');
  assert.deepEqual(anchors[0].times, [7950, 8450]);
  assert.equal(draft.song.timing, 'line');
});
test('缺时间留给手翻，时间和文本混杂时要求先分清轨道', () => {
  const info = { title: 'one', artist: 'two', songId: 'aa' };
  assert.equal(fromText('いろ\nよる', info).draft.song.timing, 'manual');
  assert.throws(() => fromText('[00:01.00]a\nb', info), /混合行/);
  assert.throws(() => fromText('[00:01.00]a\n[00:01.00]b', info), /同时起唱/);
});
test('两次天使由指定出现位置分别编排，相同词不会触发全局彩蛋', () => {
  const lines = makeLines(sample, lex),
    fx = makeEvents(lines, sample.events!);
  assert.deepEqual(
    fx.filter((x) => ['wings', 'fallen'].includes(x.effect)).map((x) => [x.line, x.effect, x.at]),
    [
      ['station', 'wings', 4000],
      ['fall', 'fallen', 22000],
    ],
  );
  assert.equal(makeEvents(lines, []).length, 0);
  assert.throws(() => makeEvents(lines, [{ line: 'station', unit: 'unknown', effect: 'bloom' }]), /音节/);
  assert.throws(() => makeEvents(lines, [{ line: 'a', effect: 'bloom' }]), /不存在/);
});
test('补录修正只改本句，先检查原文和读音，不能跨副歌', () => {
  const lines = makeLines(sample, lex);
  const orig = lines[0],
    third = { ...orig, id: 'refrain2' };
  const corr = {
    line: third.id,
    original: third.text,
    unit: 'u1',
    lang: 'ja' as const,
    read: 'te',
    cue: '特',
    gap: 'join' as const,
    remember: false,
  };
  const change = amend(mark(emptyChanges(), third, '再听'), corr);
  assert.deepEqual(correctedLine(orig, change), orig);
  assert.equal(correctedLine(third, change).units[0].cue, '特');
  assert.notEqual(third.units[0].cue, '特');
  assert.deepEqual(conflicts([...lines, third], change), []);
  assert.deepEqual(conflicts(lines, change), [third.id]);
  assert.deepEqual(conflicts([{ ...third, text: '异文' }], change), [third.id]);
  assert.deepEqual(conflicts([{ ...third, units: [{ ...third.units[0], read: 'ti' }] }], change), [
    third.id,
  ]);
  const packet = {
    ...change,
    format: 'fufukara-edits',
    version: 1,
    songId: song.id,
    revision: 1,
    title: song.title,
    artists: song.artists,
  };
  assert.throws(() => parseFeedback({ ...packet, corrections: [corr, corr] }), /重复/);
  assert.throws(() => makeLines(sample, lex, parseFeedback(packet)), /无法定位/);
});
test('旧版原文和发音并非一一对应，迁移尊重索引及原字', () => {
  const meta = { format: 'ktvpkg', version: 1, track: { title: '空', language: 'ja' } };
  const old = {
    version: 1,
    activeGroupingId: 'base',
    timeline: {
      words: [{ text: '空', start: 20, dur: 700 }],
      lines: [{ words: [0], translation: '天空' }],
      hasWordTiming: true,
    },
    romajiTimeline: {
      words: [
        { text: 'so', start: 20, dur: 300 },
        { text: 'ra', start: 320, dur: 400 },
      ],
    },
    romajiMap: { pairs: [{ orig: 0, roma: [0, 1] }] },
    homophones: { entries: [{ char: '所', source: 'user' }, { char: '拉' }] },
    groupings: [{ segments: [[0]], id: 'base' }],
  };
  const d = v1Draft(meta, old, 'migrated');
  const l = makeLines(d, [])[0];
  assert.equal(l.units.length, 2);
  assert.equal(l.units[0].cue, '所');
  assert.equal(l.text, '空');
  assert.equal(l.translation, '天空');
  assert.equal(l.units[1].at, 320);
  assert.equal(d.song.timing, 'word');
});
import { phrasing } from '../tools/phrasing.js';
test('换气只依据结束点，不把长音猜作静音，也不在汉字中间断开', () => {
  const d = structuredClone(sample);
  const row = d.lines[0];
  d.lines = [row];
  const raw = phrasing(d, []);
  assert.equal(raw.gapsMeasured, 0);
  assert.ok(raw.hints.every((x) => x.suggestion === 'space'));
  row.times = [4000, 4200, 4400, 4600, 5350, 5500, 5650, 6400, 6600, 7000];
  row.ends = row.times.map((x, i) => x + [180, 190, 170, 110, 150, 140, 125, 170, 380, 500][i]);
  const r = phrasing(d, [], 120);
  assert.deepEqual(
    r.hints.filter((x) => x.suggestion === 'split').map((x) => x.before),
    [4, 7],
  );
  assert.ok(r.hints.every((x) => x.before !== 1 && x.before !== 5));
  assert.throws(() => phrasing(d, [], 0), /BPM/);
});
