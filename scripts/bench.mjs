// Software Canvas microbenchmark. Includes a readback to drain deferred work.
import { buildSync } from 'esbuild';
import { chromium } from 'playwright';
const js = buildSync({
  entryPoints: ['mobile/effects.ts'],
  bundle: true,
  format: 'iife',
  globalName: 'SceneTest',
  write: false,
}).outputFiles[0].text;
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 752, height: 360 }, deviceScaleFactor: 1.5 });
  await page.setContent('<body style="margin:0"><canvas style="width:752px;height:360px"></canvas></body>');
  await page.addScriptTag({ content: js });
  const metrics = await page.evaluate(async () => {
    const canvas = document.querySelector('canvas');
    canvas.getContext('2d', { willReadFrequently: true });
    const paint = new SceneTest.Painter(canvas);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const scores = {};
    for (const name of [
      'wings',
      'fallen',
      'meteor',
      'spark',
      'aurora',
      'snow',
      'rain',
      'bloom',
      'shatter',
      'signal',
      'tide',
      'eclipse',
    ]) {
      const data = [{ line: '1', at: 0, duration: 2400, power: 1, effect: name }];
      const timings = [];
      for (let frame = 1; frame <= 62; frame++) {
        const begin = performance.now();
        paint.draw('bay', data, 35 * frame, 1, true);
        canvas.getContext('2d').getImageData(0, 0, 1, 1);
        if (frame > 5) timings.push(performance.now() - begin);
      }
      timings.sort((a, b) => a - b);
      scores[name] = { median: +timings[28].toFixed(2), p95: +timings[53].toFixed(2) };
    }
    paint.dispose();
    return { pixels: [canvas.width, canvas.height], scores };
  });
  console.log(JSON.stringify(metrics));
} finally {
  await browser.close();
}
