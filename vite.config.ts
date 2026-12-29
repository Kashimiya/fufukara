import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';

export default defineConfig({
  root: 'mobile',
  publicDir: 'public',
  plugins: [
    svelte({ configFile: resolve('svelte.config.js') }),
    {
      name: 'explicit-template-flags',
      // Some x86 Android 11 software emulators coerce undefined & 1 to 1.
      // Supply the normal zero default before the framework reads this optional mask.
      transform(code, id) {
        if (!id.replaceAll('\\', '/').endsWith('/svelte/src/internal/client/dom/template.js')) return;
        const next = code.replace(/(function from_(?:html|namespace|tree)\(\w+, flags)(?=[,)])/g, '$1 = 0');
        if (next === code) this.warn('Check optional template flags after updating Svelte');
        return { code: next, map: null };
      },
    },
    {
      name: 'no-authoring-in-player',
      generateBundle() {
        for (const name of ['LICENSE', 'THIRD_PARTY.md']) {
          this.emitFile({
            type: 'asset',
            fileName: 'notices/' + name.replace('.md', '') + '.txt',
            source: readFileSync(name, 'utf8'),
          });
        }
        const libraries = new Set<string>();
        for (const id of this.getModuleIds()) {
          const path = id.replaceAll('\\', '/');
          const lib = path.match(/\/node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1];
          if (lib) libraries.add(lib);
          if (path.startsWith(resolve('tools').replaceAll('\\', '/') + '/') || path.includes('/lexicon/')) {
            this.error('Authoring code in Android player: ' + id);
          }
        }
        const other = [...libraries].filter(
          (x) =>
            !['fflate', 'esm-env', 'svelte', 'vite', 'devalue', '@sveltejs/vite-plugin-svelte'].includes(x),
        );
        if (other.length) this.warn('Review runtime notices: ' + other.join(', '));
      },
    },
  ],
  build: { outDir: '../dist', emptyOutDir: true, target: 'chrome83', assetsInlineLimit: 2048 },
  server: { fs: { allow: [resolve('.')] } },
});
