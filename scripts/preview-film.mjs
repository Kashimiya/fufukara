/**
 * Reproducible walkthrough using the actual mobile UI and its original instrumental demos.
 * Drive the lyric clock frame-by-frame; the resulting video is not a device performance measurement.
 */
import { chromium } from 'playwright';
import { preview } from 'vite';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
const server = await preview({
  configFile: 'vite.config.ts',
  preview: { port: 4918, host: '127.0.0.1', open: false },
});
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome', headless: true });
const base = 'http://127.0.0.1:' + server.httpServer.address().port;
const out = 'out/preview';
mkdirSync(out, { recursive: true });
const poster = process.argv.includes('--posters');
const cases = [
  {
    song: 0,
    id: 'bay',
    themes: [
      [0, 0],
      [12000, 2],
      [16000, 4],
      [27000, 0],
    ],
    seconds: 36,
    stills: [2400, 4920, 9600, 13000, 18840, 22960, 25280, 30080],
  },
  {
    song: 1,
    id: 'pulse',
    themes: [
      [0, 1],
      [11240, 3],
      [18680, 1],
    ],
    seconds: 30,
    stills: [2000, 6320, 13480, 17200, 19560, 25000],
  },
];
const FF = process.env.FFMPEG || 'ffmpeg';
const rate = 25;
async function go(scene) {
  const page = await browser.newPage({
    viewport: { width: 752, height: 376 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto(base);
  page.setDefaultTimeout(5200);
  await page.locator('.open-row').first().waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  const click = async (sel, n = 0) =>
    page
      .locator(sel)
      .nth(n)
      .evaluate((el) => el.click());
  await click('.open-row', scene.song);
  await page.locator('.stage').waitFor();
  const cdp = await page.context().newCDPSession(page);
  const clip = { x: 0, y: 0, width: 752, height: 376, scale: 2 };
  async function choose(idx) {
    await click('.stage-head .icon', 2);
    await page.locator('.theme').first().waitFor();
    await click('.theme', idx);
    await page.locator('.theme').nth(idx).waitFor();
    await click('.themeline .primary');
    await page.locator('.drawer').waitFor({ state: 'hidden' });
  }
  await choose(scene.themes[0][1]);
  await page.clock.runFor(320);
  await page.evaluate(() => document.fonts.ready);
  const limit = scene.seconds * rate;
  let ff;
  if (!poster)
    ff = spawn(
      FF,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-framerate',
        String(rate),
        '-f',
        'image2pipe',
        '-vcodec',
        'mjpeg',
        '-i',
        'pipe:0',
        '-i',
        resolve('examples/assets/' + scene.id + '.mp3'),
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-t',
        String(scene.seconds),
        '-c:v',
        'libx264',
        '-threads',
        '4',
        '-crf',
        '16',
        '-pix_fmt',
        'yuv420p',
        '-preset',
        'fast',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-movflags',
        '+faststart',
        out + '/' + scene.id + '.mp4',
      ],
      { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true },
    );
  let previous = 0;
  const milestones = new Map(scene.themes);
  const sequence = poster
    ? [...new Set([...scene.stills, ...milestones.keys()])].sort((a, b) => a - b)
    : Array.from({ length: limit }, (_, i) => (i * 1000) / rate);
  try {
    await click('.run');
    for (const now of sequence) {
      if (now > 0 && milestones.has(now)) await choose(milestones.get(now));
      if (now > previous) await page.clock.runFor(now - previous);
      previous = now;
      if (poster && !scene.stills.includes(now)) continue;
      if (scene.stills.includes(now)) {
        const state = await page.evaluate(() => [
          document.querySelector('.shell')?.dataset.theme,
          document.querySelector('.stage')?.dataset.scene,
          document.querySelector('.part')?.innerText,
          document.querySelector('.route')?.innerText,
        ]);
        console.log(scene.id, now, state);
        if (scene.id === 'bay' && now === 4920) assert.equal(state[1], 'wings');
        if (scene.id === 'bay' && now === 22960) assert.equal(state[1], 'fallen');
        const png = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, clip });
        writeFileSync(out + '/' + scene.id + '-' + now + '.png', Buffer.from(png.data, 'base64'));
      }
      if (ff) {
        const jpg = await cdp.send('Page.captureScreenshot', {
          format: 'jpeg',
          quality: 95,
          fromSurface: true,
          clip,
        });
        if (!ff.stdin.write(Buffer.from(jpg.data, 'base64'))) await once(ff.stdin, 'drain');
      }
    }
    if (ff) {
      const done = once(ff, 'close');
      ff.stdin.end();
      const [code] = await done;
      assert.equal(code, 0);
    }
    assert.deepEqual(errors, []);
  } finally {
    if (ff && !ff.stdin.writableEnded) ff.stdin.end();
    await page.close();
  }
}
try {
  for (const scene of cases) await go(scene);
  if (!poster) {
    const join = spawn(
      FF,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-i',
        out + '/bay.mp4',
        '-i',
        out + '/pulse.mp4',
        '-filter_complex',
        '[0:v][0:a][1:v][1:a]concat=n=2:v=1:a=1[v][a]',
        '-map',
        '[v]',
        '-map',
        '[a]',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-crf',
        '16',
        '-threads',
        '4',
        '-preset',
        'fast',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-movflags',
        '+faststart',
        'out/fufukara.mp4',
      ],
      { stdio: 'inherit', windowsHide: true },
    );
    assert.equal((await once(join, 'close'))[0], 0);
  }
} finally {
  await browser.close();
  server.httpServer.closeAllConnections();
  server.httpServer.close();
}
