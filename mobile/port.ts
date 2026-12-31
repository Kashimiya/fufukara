import { check, displayError, parseManifest, parseScore, type Pack } from '../shared/model.js';

declare global {
  interface Window {
    fufuStatic?: Record<string, string>;
    Fufu?: { invoke: (id: string, action: string, params: string) => void };
    fufuReply?: (id: string, ok: boolean, body: string | null) => void;
  }
}
export const native = typeof window !== 'undefined' && !!window.Fufu;
export type DeviceNotice = { name: string; ok: boolean; body: string | null };
const waiting = new Map<
  string,
  { resolve: (v: string | null) => void; reject: (e: Error) => void; timeout: number }
>();
let sequence = 0;
const handlers = new Set<(e: DeviceNotice) => void>();
if (native)
  window.fufuReply = (id, ok, body) => {
    if (id === 'cutout' && body) {
      const values = body.split(',').map(Number);
      if (values.length === 4 && values.every((x) => Number.isFinite(x) && x >= 0)) {
        ['left', 'top', 'right', 'bottom'].forEach((side, i) => {
          document.documentElement.style.setProperty(
            '--cut-' + side,
            values[i] / window.devicePixelRatio + 'px',
          );
        });
      }
      return;
    }
    const req = waiting.get(id);
    if (req) {
      waiting.delete(id);
      clearTimeout(req.timeout);
      if (ok) req.resolve(body);
      else req.reject(new Error(body || '设备无法执行'));
      return;
    }
    for (const h of handlers) h({ name: id, ok, body });
  };
export function notice(handler: (e: DeviceNotice) => void) {
  handlers.add(handler);
  return () => {
    handlers.delete(handler);
  };
}
export function invoke(action: string, params: object = {}): Promise<string | null> {
  if (!window.Fufu) return Promise.resolve(null);
  const id = String(++sequence);
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(
      () => {
        waiting.delete(id);
        reject(new Error('设备响应超时，请重试'));
      },
      ['pick', 'restore', 'export'].includes(action) ? 1800000 : action === 'time' ? 2500 : 20000,
    );
    waiting.set(id, { resolve, reject, timeout });
    try {
      window.Fufu!.invoke(id, action, JSON.stringify(params));
    } catch (e) {
      waiting.delete(id);
      clearTimeout(timeout);
      reject(new Error(displayError(e)));
    }
  });
}
export function bundled(path: string) {
  return window.fufuStatic?.[path] ?? path;
}
export async function jsonAt(path: string) {
  const inline = window.fufuStatic?.[path];
  if (inline) return JSON.parse(inline);
  const r = await fetch(path);
  if (!r.ok) throw new Error('找不到本机资源，请重新导入');
  return r.json();
}
export async function readNative(key: string): Promise<Pack> {
  check(/^[0-9a-f]{64}$/.test(key), '歌曲包识别码无效');
  const dir = '/pool/' + key + '/';
  const manifest = parseManifest(await jsonAt(dir + 'manifest.json'));
  const [lines, events] = await Promise.all([
    jsonAt(dir + manifest.files.lyrics.name),
    manifest.files.stage ? jsonAt(dir + manifest.files.stage.name) : Promise.resolve([]),
  ]);
  return parseScore(manifest, lines, events);
}
export async function readBuiltIn(id: string) {
  check(/^demo-(bay|pulse)$/.test(id), '示例编号无效');
  const p = await jsonAt('/demo/' + id + '/score.json');
  return parseScore(parseManifest(p.manifest), p.lines, p.events);
}
export async function downloadChanges(s: string) {
  if (native) return !!(await invoke('export', { text: s }));
  const url = URL.createObjectURL(new Blob([s], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'fufukara-' + new Date().toISOString().slice(0, 10) + '.fufupatch';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
  return true;
}
export function filePicker(accept: string, multiple = false) {
  return new Promise<File[]>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.hidden = true;
    const finish = () => {
      const files = Array.from(input.files ?? []);
      input.remove();
      resolve(files);
    };
    input.onchange = finish;
    input.oncancel = finish;
    document.body.appendChild(input);
    input.click();
  });
}
export async function notices() {
  const names = ['LICENSE', 'THIRD_PARTY'];
  return (
    await Promise.all(
      names.map(async (n) => {
        const path = '/notices/' + n + '.txt';
        if (window.fufuStatic?.[path]) return window.fufuStatic[path];
        const r = await fetch(path);
        if (!r.ok) throw new Error('许可文本未包含在开发预览内');
        return r.text();
      }),
    )
  ).join('\n\n');
}
