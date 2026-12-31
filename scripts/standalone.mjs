import { build } from 'vite';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { extname } from 'node:path';
import './demo-assets.mjs';

const result = await build({
  configFile: 'vite.config.ts',
  build: { write: false, rollupOptions: { output: { inlineDynamicImports: true } }, modulePreload: false },
});
const { output } = Array.isArray(result) ? result[0] : result;
const js = output.filter((x) => x.type === 'chunk');
if (js.length !== 1) throw new Error('The offline build needs exactly one JS bundle');
const publicDir = 'mobile/public';
const source = (file) => readFileSync(publicDir + '/' + file);
const uri = (key) =>
  'data:' +
  { '.woff2': 'font/woff2', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' }[
    extname(key)
  ] +
  ';base64,' +
  source(key).toString('base64');
const table = { '/chrome.svg': uri('chrome.svg'), '/singer.webp': uri('singer.webp') };
table['/notices/LICENSE.txt'] = readFileSync('LICENSE', 'utf8');
table['/notices/THIRD_PARTY.txt'] = readFileSync('THIRD_PARTY.md', 'utf8');
for (const key of readdirSync(publicDir + '/demo', { recursive: true, withFileTypes: false })) {
  const name = 'demo/' + key.replaceAll('\\', '/');
  const ext = extname(name);
  if (ext === '.json') table['/' + name] = source(name).toString('utf8');
  else if (ext === '.mp3' || ext === '.webp') table['/' + name] = uri(name);
}
const script = ('window.fufuStatic=' + JSON.stringify(table) + ';\n' + js[0].code)
  .replace(/<\/script/gi, '<\\/script')
  .replaceAll('\r\n', '\n');
const digest = createHash('sha256').update(script).digest('base64');
let css = output
  .filter((o) => o.fileName.endsWith('.css'))
  .map((a) => String(a.source))
  .join('\n');
for (const name of ['bay.svg', 'night.webp', 'nunito.woff2']) css = css.replaceAll('/' + name, uri(name));
const page = `<!doctype html>
<html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${digest}'; style-src 'unsafe-inline'; img-src data: blob:; media-src blob: data:; font-src data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
<link rel="icon" href="${uri('singer.webp')}"><title>fufukara</title>
<style>${css}</style></head>
<body style="margin:0;background:#090b18;color:white"><main id="app"></main>
<script type="module">${script}</script>
</body></html>`;
mkdirSync('out', { recursive: true });
writeFileSync('out/fufukara.html', page);
console.log('out/fufukara.html', Buffer.byteLength(page), 'bytes');
