import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { story } from '../tools/story.js';
const lines = [
  { id: 'ticket-a', text: 'あの切符', section: '第一印象', translation: '那张车票' },
  { id: 'ticket-b', text: '渡せなかった', translation: '没能递出去' },
  { id: 'ticket-c', text: '雨がやんだ', translation: '雨停了' },
  { id: 'ticket-d', text: 'あの切符', translation: '还是那张车票' },
  { id: 'ticket-e', text: '今なら渡せる', translation: '现在能给你了' },
];
const draft = {
  song: { title: '空港', artists: ['Illustrative Artist'] },
  files: { cover: 'folder/secret.jpg' },
  lines,
  events: [
    { line: 'ticket-d', effect: 'breeze', meaning: '同一张车票终于能交给对方' },
    { line: 'ticket-a', effect: 'rain', meaning: '等待时的失落' },
  ],
};
test('首遍读词不带曲名、歌手、段落、行 ID、媒体或已有演出，重复句按出现顺序标出', () => {
  const pass = story(draft);
  assert.deepEqual(pass, {
    lines: lines.map(({ text, translation }, i) => ({ number: i + 1, text, translation })),
    repetitions: [[1, 4]],
  });
  assert.deepEqual(
    pass,
    story({
      ...draft,
      events: [],
      song: { title: '换个歌名' },
      lines: lines.map((l) => ({ text: l.text, translation: l.translation })),
    }),
  );
  assert.deepEqual(story({ lines: [{ text: '雨' }] }), {
    lines: [{ number: 1, text: '雨' }],
    repetitions: [],
  });
});
test('同一句前后两次出现时分别展示各自的上下文、动机与留白', () => {
  const pass = story(draft, true);
  assert.ok(pass.cues);
  assert.deepEqual(pass.quietLines, [2, 3, 5]);
  assert.deepEqual(pass.sections, [{ number: 1, label: '第一印象' }]);
  const [first, second] = pass.cues;
  assert.equal(first.current.number, 1);
  assert.equal(first.before.length, 0);
  assert.deepEqual(
    first.after.map((l) => l.number),
    [2, 3],
  );
  assert.deepEqual(
    second.before.map((l) => l.number),
    [2, 3],
  );
  assert.equal(second.current.number, 4);
  assert.equal(second.after[0].translation, lines[4].translation);
  assert.equal(second.meaning, draft.events[0].meaning);
  assert.ok(second.prompts.length);
  assert.equal(draft.events[0].line, 'ticket-d');
});
test('没有动机的具象动作给复核提示，不根据关键词替换动效；拒绝错位数据', () => {
  const p = story({ lines, events: [{ line: 'ticket-e', effect: 'verdict' }] }, true);
  assert.ok(p.cues);
  assert.equal(p.cues[0].effect, 'verdict');
  assert.equal(p.cues[0].prompts.length, 2);
  assert.deepEqual(p.cues[0].after, []);
  assert.throws(() => story({ lines, events: [{ line: 'elsewhere', effect: 'rain' }] }, true), /未对应/);
  assert.throws(() => story({ lines: [lines[0], lines[0]] }, true), /唯一行/);
  assert.throws(
    () => story({ lines, events: [{ line: lines[0].id, effect: 'unknown' }] }, true),
    /未知动效/,
  );
  assert.throws(() => story({ lines: [] }), /1 到 5000/);
});
