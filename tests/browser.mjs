import { preview } from 'vite';
import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { createHash } from 'node:crypto';

const out = resolve('test-results');
mkdirSync(out, { recursive: true });
const source = unzipSync(readFileSync('out/bay.ktvpkg'));
function fixture(name, revision, mutate = () => {}) {
  const files = { ...source };
  const meta = JSON.parse(strFromU8(source['manifest.json']));
  const lines = JSON.parse(strFromU8(source['lyrics.json']));
  const stage = JSON.parse(strFromU8(source['stage.json']));
  Object.assign(meta.song, { id: 'take-Y', title: '练声信号', artists: ['Fufu Test'], revision });
  mutate(meta, lines, stage, files);
  for (const [role, data] of [
    ['lyrics', lines],
    ['stage', stage],
  ]) {
    const file = meta.files[role];
    if (!file) {
      delete files[role + '.json'];
      continue;
    }
    const bytes = strToU8(JSON.stringify(data));
    files[file.name] = bytes;
    file.size = bytes.length;
    file.sha256 = createHash('sha256').update(bytes).digest('hex');
  }
  files['manifest.json'] = strToU8(JSON.stringify(meta));
  const path = resolve(out, name + '.ktvpkg');
  writeFileSync(path, zipSync(files, { level: 0 }));
  return path;
}
const rev1 = fixture('first', 1);
const rev2 = fixture('new', 2, (meta, lines) => {
  lines[0].translation = '修订后的译句';
  lines[0].units[0].cue = '新';
});
const conflict = fixture('conflict', 3, (meta, lines) => {
  lines[0].text = '新录音的完全不同的句子';
  delete lines[0].writing;
});
const corrupt = fixture('bad', 3, (meta, lines, stage, files) => {
  files['cover.webp'] = strToU8('broken');
});
const strip = (meta, lines, stage, files) => {
  for (const role of ['cover', 'stage', 'original', 'instrumental']) {
    delete files[meta.files[role].name];
    delete meta.files[role];
  }
  lines.forEach((l) => l.units.forEach((u) => delete u.at));
};
const cameos = ['verdict', 'breeze', 'hearts', 'disco'];
const hand = fixture('manual', 1, (m, lines, stage, files) => {
  const stageInfo = m.files.stage;
  strip(m, lines, stage, files);
  m.files.stage = stageInfo;
  stage.splice(
    0,
    stage.length,
    ...cameos.map((effect, i) => ({
      line: lines[i + 1].id,
      at: lines[i + 1].at,
      effect,
      power: 1,
      duration: 3000,
    })),
  );
  Object.assign(m.song, { id: 'hand', timing: 'manual', title: '手翻测试', theme: 'press' });
});
const plain = fixture('line', 1, (m, ...args) => {
  strip(m, ...args);
  Object.assign(m.song, { id: 'plain', timing: 'line', title: '逐行测试' });
});
const long = fixture('long', 1, (m, lines) => {
  Object.assign(m.song, {
    id: 'wide',
    title: '长句压力测试',
    artists: ['很长很长的名字和混合语种 테스트 Japanese ABC '],
  });
  const line = lines[0];
  delete line.writing;
  line.text = '空の色が変わる · 도시에 빛나는 파도 Tonight';
  line.translation = '测试长句的换行与复唱，避免主行和下面的内容叠在一起。';
  line.units.forEach((u, i) => {
    u.cue = ['一二三', 'Long', '这次', '하늘', '123', '混唱', 'Tokyo', '特别', 'Final', '组'][i];
    u.read = 'standard';
  });
});
const useFile = process.argv.includes('--offline');
const server = useFile
  ? null
  : await preview({
      configFile: 'vite.config.ts',
      preview: { host: '127.0.0.1', port: 4893, open: false },
    });
const url = useFile
  ? pathToFileURL(resolve('out/fufukara.html')).href
  : 'http://127.0.0.1:' + server.httpServer.address().port;
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome', headless: true });
const errors = [];
const m = (name) => console.log('✓ ' + name);
const until = async (fn, name, timeout = 4000) => {
  const t = Date.now();
  while (Date.now() - t < timeout) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 45));
  }
  throw new Error('Timed out waiting for ' + name);
};
let p;
try {
  p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
    locale: 'zh-CN',
    acceptDownloads: true,
  });
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text().slice(0, 200));
  });
  p.on('request', (r) => {
    if (/^https?:/.test(r.url()) && !r.url().startsWith('http://127.0.0.1:'))
      errors.push('External request');
  });
  p.setDefaultTimeout(4000);
  const q = (selector) => p.locator(selector);
  const text = async (selector) => (await q(selector).innerText()).trim();
  const btn = (name) => p.getByRole('button', { name, exact: true });
  const tap = async (name) => btn(name).click();
  const click = async (sel) => q(sel).first().click();
  const settle = (n = 190) => p.waitForTimeout(n);
  const screen = async (name) => {
    await settle();
    await p.screenshot({ path: resolve(out, name + '.png') });
  };
  const resize = async (width, height) => {
    await p.setViewportSize({ width, height });
    await settle(260);
  };
  const close = () => tap('关闭面板');
  const picker = async (files, button = '导入歌曲包') => {
    const pending = p.waitForEvent('filechooser');
    await tap(button);
    await (await pending).setFiles(files);
    await settle(200);
    await q('.busy').waitFor({ state: 'hidden' });
  };
  const checkFit = async (extra = '') => {
    const fail = await p.evaluate(() => {
      const $ = (s) => document.querySelector(s);
      const r = (s) => $(s)?.getBoundingClientRect();
      const bad = [];
      if (document.body.scrollWidth > innerWidth) bad.push('body');
      for (const sel of [
        '.stage-head',
        '.instant',
        '.start',
        '.now',
        '.verse .main-text',
        '.verse .next-line',
        '.adjust',
        '.part',
        '.tokens',
        '.dock',
        '.drawer-head',
        '.spotlight',
      ]) {
        const b = r(sel);
        if (
          b &&
          b.width &&
          (b.left < -2 || b.right > innerWidth + 2 || b.top < -2 || b.bottom > innerHeight + 2)
        )
          bad.push(sel + ' ' + JSON.stringify(b));
      }
      if ($('.verse') && !$('.drawer')) {
        const l = r('.active-line'),
          next = r('.next-line'),
          rail = r('.rail'),
          tag = r('.part'),
          h = r('.stage-head');
        if (next.bottom > rail.y + 1) bad.push('next/rail ' + (next.bottom - rail.y));
        if (l.top < h.bottom - 1) bad.push('text/head');
        if ($('.shell[data-theme=deck]') && l.left < tag.right && tag.bottom > l.top + 2)
          bad.push('deck label/lyric ' + (tag.bottom - l.top));
        if (tag.top < h.bottom - 1) bad.push('part/header ' + (h.bottom - tag.top));
        if (l.bottom > next.top + 1 && !$('.shell[data-theme=press]')) bad.push('main/next');
      }
      return bad;
    });
    if (fail.length) throw new Error(extra + ' ' + JSON.stringify(fail));
  };
  await p.goto(url);
  await q('.spotlight').waitFor();
  await until(
    () =>
      p.evaluate(
        () => document.images.length === 4 && Array.from(document.images).every((i) => i.naturalWidth > 0),
      ),
    'covers',
  );
  assert.equal(await q('.track').count(), 2);
  await screen('home');
  await checkFit();
  m('曲库、封面和离线启动');
  await tap('搜索');
  await q('input[type=search]').fill('padong');
  assert.equal(await q('.track').count(), 1);
  await tap('取消');
  await tap('加入今晚 湾岸の天使');
  await tap('加入今晚 파동 (PULSE)');
  await q('.tabs button').nth(1).click();
  assert.equal(await q('.track').count(), 2);
  await tap('上移 파동 (PULSE)');
  assert.match(await q('.open-row').first().innerText(), /PULSE/);
  await tap('曲库');
  await tap('更多 湾岸の天使');
  await click('.menu-action button:nth-child(2)');
  await tap('加入歌单');
  await tap('新建歌单');
  await q('form input').fill('试唱清单');
  await tap('创建歌单');
  await p.keyboard.press('Escape');
  await p.keyboard.press('Escape');
  await tap('歌单');
  await click('.open-row');
  assert.equal(await q('.track').count(), 1);
  await tap('曲库');
  await p.reload();
  await q('.spotlight').waitFor();
  await tap('收藏');
  assert.equal(await q('.track').count(), 1);
  await tap('曲库');
  m('搜索、收藏、歌单、今晚重排及持久化');
  await picker([rev1, plain, hand]);
  await q('.drawer').waitFor();
  assert.equal(await q('.drawer .danger').count(), 0);
  await close();
  assert.equal(await q('.track').count(), 5);
  await picker([rev1]);
  assert.equal(await q('.track').count(), 5);
  await tap('唱 手翻测试');
  await resize(752, 360);
  assert.equal(await q('.run').count(), 0);
  assert.equal(await q('.shell').getAttribute('data-theme'), 'press');
  assert.ok((await q('.main-text > .phrase').count()) > 1);
  for (const [i, effect] of cameos.entries()) {
    await tap('翻下一句');
    await until(async () => (await q('.stage').getAttribute('data-scene')) === effect, effect);
    await settle(250);
    assert.ok((await text('.part')).includes(i + 2 + ' / 8'));
    assert.ok(
      await q('canvas.effects').evaluate((canvas) => {
        const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        for (let n = 3; n < data.length; n += 64) if (data[n] > 60) return true;
        return false;
      }),
      effect + ' painted',
    );
    await checkFit('manual ' + effect);
  }
  await tap('上一句');
  await until(
    async () => (await q('.stage').getAttribute('data-scene')) === 'hearts',
    'replay manual hearts',
  );
  m('按词组换行、四种新卡点和回翻重播');
  await tap('退出演唱');
  await tap('唱 逐行测试');
  await click('.instant');
  await settle(240);
  assert.equal(await q('.active-unit').count(), 0);
  await tap('退出演唱');
  m('批量导入、去重、无时轴手翻和行级显示');
  await tap('唱 练声信号');
  await click('.instant');
  await settle(860);
  await tap('暂停');
  assert.equal(await q('[data-scene=wings]').count(), 1);
  await screen('wings');
  await tap('选择段落');
  await q('.songline').nth(4).click();
  await settle(2610);
  await tap('暂停');
  assert.equal(await q('[data-scene=fallen]').count(), 1);
  await screen('fallen');
  await tap('选择段落');
  await q('.songline').first().click();
  await tap('暂停');
  m('同一关键词的两种卡点、跳段及暂停');
  const choose = async (i) => {
    await tap('切换舞台');
    await q('.theme').nth(i).click();
    await tap('就用这一套');
    await settle(80);
  };
  const themes = ['bay', 'press', 'deck', 'aqua', 'midnight'];
  for (const [i, name] of themes.entries()) {
    await choose(i);
    for (const [w, h] of [
      [752, 360],
      [640, 320],
      [844, 390],
      [320, 640],
      [390, 844],
    ]) {
      await resize(w, h);
      await checkFit(name + ' ' + w);
    }
    await resize(752, 360);
    await screen('theme-' + name);
  }
  await choose(0);
  await tap('微调当前句');
  await q('.tokens button').first().click();
  await q('[aria-label=自定义谐音]').fill('钿');
  await tap('取消');
  assert.match(await text('.drawer'), /放弃/);
  await tap('继续编辑');
  await q('.editor [role=switch]').click();
  await tap('保存这句');
  await q('.drawer').waitFor({ state: 'hidden' });
  await tap('标记这句');
  await until(() => q('.flag.marked').count(), 'saved mark');
  await tap('退出演唱');
  await resize(390, 844);
  m('五套舞台、多尺寸、微调防误退和标记');
  await tap('设置');
  const download = p.waitForEvent('download');
  await click('.choice:has-text("导出修正")');
  const backup = resolve(out, 'feedback.fufupatch');
  await (await download).saveAs(backup);
  const packet = JSON.parse(readFileSync(backup, 'utf8'));
  assert.equal(packet.songs[0].corrections[0].cue, '钿');
  assert.equal(packet.songs[0].corrections[0].remember, true);
  assert.equal(packet.songs[0].marks.length, 1);
  await close();
  await picker([rev2]);
  await tap('唱 练声信号');
  assert.match(await text('.main-text'), /^钿/);
  await tap('退出演唱');
  await picker([conflict]);
  await q('.drawer').waitFor();
  assert.match(await text('.drawer'), /保留原曲/);
  await close();
  await picker([corrupt]);
  await q('.drawer').waitFor();
  assert.match(await text('.drawer'), /校验失败/);
  await close();
  await tap('更多 练声信号');
  await tap('从本机移除');
  await tap('确认移除');
  await q('.drawer').waitFor({ state: 'hidden' });
  assert.equal(await q('.track').count(), 4);
  await picker([rev2]);
  await tap('设置');
  await picker([backup], '恢复修正备份');
  await tap('确认合并');
  await q('.drawer').waitFor({ state: 'hidden' });
  await tap('唱 练声信号');
  assert.match(await text('.main-text'), /^钿/);
  await tap('退出演唱');
  m('修正导出、包更新、冲突、坏包、移除、备份合并');
  await tap('切换包房或练习');
  await q('.choice').last().click();
  await tap('唱 练声信号');
  await resize(752, 360);
  await tap('播放');
  const audioTime = async () =>
    q('.rail-fill').evaluate((el) => Number(el.style.transform.slice(7, -1)) * 36);
  await until(async () => (await audioTime()) >= 1, 'the media clock reached one second', 5000);
  const beforeSwap = await audioTime();
  assert.match(await text('.route'), /引导/);
  await tap('切伴奏');
  await until(async () => (await btn('暂停').count()) > 0, 'accompaniment playing', 5000);
  const afterSwap = await audioTime();
  assert.ok(
    afterSwap >= beforeSwap - 0.13 && afterSwap < beforeSwap + 0.9,
    'switch kept the song position',
  );
  await until(async () => (await audioTime()) > afterSwap + 0.9, 'the backing track advances the clock');
  assert.match(await text('.route'), /伴奏/);
  await tap('单句循环');
  await settle(430);
  assert.equal(await q('.repeat').getAttribute('aria-pressed'), 'true');
  await tap('暂停');
  await tap('退出演唱');
  m('真实 HTMLAudioElement 时钟、引导切伴奏和单句复听');
  if (!useFile) {
    await picker([long]);
    await tap('唱 长句压力测试');
    await tap('歌词显示');
    await q('[role=switch]').nth(1).click();
    await q('[role=switch]').nth(2).click();
    await close();
    for (const [i, name] of themes.entries()) {
      await choose(i);
      await resize(640, 320);
      await checkFit('长句 ' + name);
      await screen('long-' + name);
    }
  }
  assert.deepEqual(errors, []);
  m('未发生外部请求和页面错误');
} catch (error) {
  if (p) await p.screenshot({ path: resolve(out, 'failure.png') }).catch(() => {});
  console.error(errors);
  throw error;
} finally {
  await browser.close();
  if (server) {
    server.httpServer.closeAllConnections();
    server.httpServer.close();
  }
}
