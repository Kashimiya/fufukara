/** Deterministic bridge integration checks. Native decoding is covered separately by PackInstrumentation. */
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { unzipSync, strToU8, strFromU8 } from 'fflate';
import { preview } from 'vite';
import { chromium } from 'playwright';
const server = await preview({
  configFile: 'vite.config.ts',
  preview: { host: '127.0.0.1', port: 4893, open: false },
});
const base = 'http://127.0.0.1:' + server.httpServer.address().port;
const browser = await chromium.launch({ headless: true, channel: process.env.PW_CHANNEL || 'chrome' });
const entries = unzipSync(readFileSync('out/bay.ktvpkg'));
const meta = JSON.parse(strFromU8(entries['manifest.json']));
meta.song.title = '端侧导入';
meta.song.id = 'device-import';
meta.files.instrumental.offset = 320;
entries['manifest.json'] = strToU8(JSON.stringify(meta));
const key = createHash('sha256').update(entries['manifest.json']).digest('hex');
const errors = [];
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    locale: 'zh-CN',
  });
  page.setDefaultTimeout(4500);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/pool/*/*', (route) => {
    const part = new URL(route.request().url()).pathname.split('/').pop();
    assert.ok(route.request().url().includes(key));
    return route.fulfill({
      status: 200,
      body: Buffer.from(entries[part]),
      contentType: part.endsWith('json') ? 'application/json' : 'image/webp',
    });
  });
  await page.addInitScript(
    ({ key }) => {
      window.calls = [];
      let media = 0,
        base = 0,
        running = false;
      const now = () => media + (running ? performance.now() - base : 0);
      window.Fufu = {
        invoke(id, name, args) {
          const p = JSON.parse(args);
          window.calls.push({ name, ...p });
          let reply = null;
          if (name === 'pick') reply = JSON.stringify([key]);
          if (name === 'play') {
            media = p.ms;
            base = performance.now();
            running = p.play;
            reply = String(media);
          }
          if (name === 'pause') {
            media = now();
            running = false;
            reply = String(media);
          }
          if (name === 'time') reply = String(now());
          if (name === 'close') {
            running = false;
            media = 0;
          }
          setTimeout(() => window.fufuReply(id, true, reply), 15);
        },
      };
    },
    { key },
  );
  await page.goto(base);
  const btn = (name) => page.getByRole('button', { name, exact: true });
  const tap = async (name) => btn(name).click();
  const calls = () => page.evaluate(() => window.calls);
  const click = (sel) => page.locator(sel).click();
  const state = () => page.locator('.route').innerText();
  await tap('导入歌曲包');
  await btn('唱 端侧导入').waitFor();
  assert.equal(await page.locator('.track').count(), 3);
  await tap('唱 端侧导入');
  await page.setViewportSize({ width: 792, height: 360 });
  await page.evaluate(() => window.fufuReply('cutout', true, [40 * devicePixelRatio, 0, 0, 0].join(',')));
  assert.equal((await page.locator('.stage').boundingBox()).width, 792);
  const box = await page.locator('.safe-stage').boundingBox();
  assert.equal(box.x, 40);
  assert.equal(box.width, 752);
  await tap('微调当前句');
  const field = page.locator('input[aria-label="自定义谐音"]');
  await field.focus();
  await page.setViewportSize({ width: 792, height: 166 });
  await page.waitForTimeout(300);
  for (const item of [field, btn('保存这句')]) {
    const bounds = await item.boundingBox();
    assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= 166, JSON.stringify(bounds));
  }
  await page.setViewportSize({ width: 752, height: 360 });
  await page.evaluate(() => window.fufuReply('cutout', true, '0,0,0,0'));
  await tap('取消');
  await tap('这句起唱');
  await tap('暂停');
  assert.ok((await calls()).some((c) => c.name === 'stage' && c.active && c.awake));
  assert.ok(!(await calls()).some((c) => c.name === 'play'));
  await page.evaluate(() => window.fufuReply('back', true, null));
  await page.locator('.home').waitFor();
  assert.ok((await calls()).some((c) => c.name === 'stage' && !c.active));
  await page.setViewportSize({ width: 390, height: 844 });
  await tap('切换包房或练习');
  await page.locator('.choice').last().click();
  await tap('今晚');
  await tap('去曲库');
  await tap('加入今晚 端侧导入');
  await tap('加入今晚 湾岸の天使');
  await page.locator('.tabs button').nth(1).click();
  await tap('唱 端侧导入');
  await page.setViewportSize({ width: 752, height: 360 });
  await tap('播放');
  await btn('暂停').waitFor();
  await page.waitForTimeout(500);
  await tap('切伴奏');
  await btn('暂停').waitFor();
  const playback = (await calls()).filter((c) => c.name === 'play');
  assert.ok(playback[0].file.includes('original') && playback[0].ms === 0);
  const backing = playback.at(-1);
  assert.ok(backing.key === key && backing.file.includes('instrumental'));
  assert.ok(backing.ms >= 750 && backing.ms < 2000, 'alignment offset plus elapsed time');
  await page.evaluate(() => window.fufuReply('interrupted', true, null));
  await btn('播放').waitFor();
  await click('.route');
  await page.locator('.choice').first().click();
  await page.locator('.drawer').waitFor({ state: 'hidden' });
  await tap('本轮歌单');
  await page.locator('.choice').last().click();
  await page.locator('.drawer').waitFor({ state: 'hidden' });
  assert.match(await state(), /包房/);
  assert.equal((await calls()).filter((c) => c.name === 'play').length, playback.length);
  await tap('退出演唱');
  await page.reload();
  await btn('唱 端侧导入').waitFor();
  assert.deepEqual(errors, []);
  console.log('✓ 通过模拟桥复测返回、导入刷新、常亮、双轨偏移、中断、排队与包房静音');
} finally {
  await browser.close();
  server.httpServer.closeAllConnections();
  server.httpServer.close();
}
