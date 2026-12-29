import {
  check,
  cleanString,
  displayError,
  parseManifest,
  parseScore,
  THEMES,
  MAX_ARCHIVE,
  type Theme,
  type Manifest,
  type Pack,
  type Role,
  type Media,
} from '../shared/model.js';
import {
  emptyChanges,
  conflicts,
  feedback,
  parseFeedback,
  type Changes,
  type Feedback,
} from '../shared/changes.js';
import { native, invoke, jsonAt, bundled, readBuiltIn, readNative } from './port.js';
import type { Parts } from '../shared/pack.js';

export interface Display {
  main: 'cue' | 'original' | 'roman';
  source: boolean;
  roman: boolean;
  meaning: boolean;
  size: number;
}
export interface SongState {
  added: number;
  last: number;
  plays: number;
  favorite: boolean;
  theme?: Theme;
  display?: Display;
  practiceOffset?: number;
  route?: Media;
}
export interface Item extends SongState {
  manifest: Manifest;
  key: string;
  demo: boolean;
  marks: number;
  edits: number;
}
export type Category = 'all' | 'tonight' | 'loved' | 'recent';
export interface List {
  id: string;
  name: string;
  ids: string[];
}
export interface Prefs {
  v: 1;
  tab: Category | string;
  room: boolean;
  theme: Theme;
  follow: boolean;
  power: number;
  awake: boolean;
  order: 'new' | 'title' | 'played';
  display: Display;
  queue: string[];
  lists: List[];
  manual: boolean;
}
export function defaults(): Prefs {
  return {
    v: 1,
    tab: 'all',
    room: true,
    theme: 'bay',
    follow: false,
    power: 1,
    awake: true,
    order: 'new',
    manual: false,
    display: { main: 'cue', source: true, roman: false, meaning: false, size: 100 },
    queue: [],
    lists: [],
  };
}
export const listId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
const id = (s: Item) => s.manifest.song.id;
export const stateOf = (s: Item): SongState => ({
  favorite: s.favorite,
  added: s.added,
  last: s.last,
  plays: s.plays,
  theme: s.theme,
  display: s.display,
  practiceOffset: s.practiceOffset,
  route: s.route,
});
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
function dbOpen(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('fufukara-1', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of ['items', 'scores', 'changes', 'assets', 'prefs']) db.createObjectStore(name);
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('请关闭另一个正在运行的 fufukara'));
  });
}
function result<T>(r: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
function transaction(db: IDBDatabase, names: string[], apply: (tx: IDBTransaction) => void) {
  return new Promise<void>((resolve, reject) => {
    const t = db.transaction(names, 'readwrite');
    t.oncomplete = () => resolve();
    t.onabort = () =>
      reject(
        t.error?.name === 'QuotaExceededError'
          ? new Error('存储空间不足，原有数据还在')
          : (t.error ?? new Error('写入被中断')),
      );
    try {
      apply(t);
    } catch (e) {
      t.abort();
      reject(e);
    }
  });
}
type ImportCandidate = { pack: Pack; key: string; media?: Parts; demo?: boolean };
export function decide(existing: Item | undefined, change: Changes, c: ImportCandidate) {
  if (!existing) return 'add';
  if (existing.key === c.key) return 'same';
  const v = existing.manifest.song.revision;
  const s = c.pack.manifest.song;
  check(s.id === id(existing), '录音 ID 不符');
  check(
    s.revision > v,
    s.revision === v ? '同号修订内容不同，请让 Skill 提升修订号' : '已有更新版本，保留当前歌曲',
  );
  for (const role of ['original', 'instrumental', 'cover'] as const) {
    check(
      !existing.manifest.files[role] || c.pack.manifest.files[role],
      '新版缺少已有' + { original: '音频', instrumental: '伴奏', cover: '封面' }[role] + '，已保留原曲',
    );
  }
  const miss = conflicts(c.pack.lines, change);
  check(!miss.length, '保留原曲，有修正未能对应 · ' + miss.join('、'));
  return 'update';
}
export interface ImportReport {
  name: string;
  ok: boolean;
  status: string;
  id?: string;
}
export class Library {
  private db!: IDBDatabase;
  async open() {
    this.db = await dbOpen();
    let prefs = await this.read<Prefs>('prefs', 'main');
    if (!prefs) {
      const catalog = await jsonAt('/demo/catalog.json');
      const now = Date.now();
      const demos: Item[] = catalog.map((d: any, i: number) => ({
        key: d.key,
        manifest: parseManifest(d.manifest),
        demo: true,
        marks: 0,
        edits: 0,
        added: now - i,
        plays: 0,
        last: 0,
        favorite: false,
      }));
      prefs = defaults();
      await transaction(this.db, ['prefs', 'items'], (t) => {
        for (const item of demos) t.objectStore('items').add(item, id(item));
        t.objectStore('prefs').put(prefs, 'main');
      });
    }
    return { prefs, items: await this.items() };
  }
  async items(): Promise<Item[]> {
    return result(this.db.transaction('items').objectStore('items').getAll());
  }
  private async read<T>(store: string, key: string): Promise<T | undefined> {
    return result(this.db.transaction(store).objectStore(store).get(key));
  }
  async savePrefs(prefs: Prefs) {
    const safe = clone(prefs);
    return transaction(this.db, ['prefs'], (t) => t.objectStore('prefs').put(safe, 'main'));
  }
  async saveItem(s: Item) {
    const safe = clone(s);
    return transaction(this.db, ['items'], (t) => t.objectStore('items').put(safe, id(s)));
  }
  async changes(item: Item) {
    return (await this.read<Changes>('changes', id(item))) ?? emptyChanges();
  }
  async score(item: Item): Promise<Pack> {
    if (item.demo) return readBuiltIn(id(item));
    const p = await this.read<Pack>('scores', id(item));
    check(p, '歌词未找到，重新导入这个包即可');
    return parseScore(parseManifest(p.manifest), p.lines, p.events);
  }
  async url(s: Item, role: Role) {
    const spec = s.manifest.files[role];
    if (!spec) return '';
    if (s.demo) return bundled('/demo/' + id(s) + '/' + spec.name);
    if (native) return '/pool/' + s.key + '/' + spec.name;
    const b = await this.read<Blob>('assets', s.key + ':' + role);
    check(b, '找不到' + (role === 'cover' ? '封面' : '音轨') + '，请重新导入歌曲');
    return URL.createObjectURL(b);
  }
  async saveChanges(s: Item, c: Changes) {
    const safe = clone(c);
    const changed = clone({ ...s, edits: safe.corrections.length, marks: safe.marks.length });
    await transaction(this.db, ['changes', 'items'], (t) => {
      t.objectStore('changes').put(safe, id(s));
      t.objectStore('items').put(changed, id(s));
    });
    return changed;
  }
  private async store(c: ImportCandidate) {
    const { song } = c.pack.manifest;
    const prev = await this.read<Item>('items', song.id);
    const edits = prev ? await this.changes(prev) : emptyChanges();
    const intent = decide(prev, edits, c);
    if (intent === 'same') return '已在曲库';
    const s: Item = {
      ...(prev ? stateOf(prev) : { added: Date.now(), favorite: false, last: 0, plays: 0 }),
      manifest: c.pack.manifest,
      key: c.key,
      demo: !!c.demo,
      marks: edits.marks.length,
      edits: edits.corrections.length,
    };
    const blobs = new Map<string, Blob>();
    if (c.media && !native) {
      const { asBuffer } = await import('../shared/pack.js');
      for (const [role, bytes] of Object.entries(c.media)) {
        const ext = c.pack.manifest.files[role as Role]!.name.split('.').pop()!;
        const type =
          role === 'cover'
            ? 'image/' + (ext === 'jpg' ? 'jpeg' : ext)
            : 'audio/' + (ext === 'mp3' ? 'mpeg' : ext === 'm4a' ? 'mp4' : ext);
        blobs.set(c.key + ':' + role, new Blob([asBuffer(bytes)], { type }));
      }
    }
    await transaction(this.db, ['items', 'scores', 'assets'], (t) => {
      t.objectStore('items').put(s, song.id);
      t.objectStore('scores').put(c.pack, song.id);
      for (const [key, blob] of blobs) t.objectStore('assets').put(blob, key);
      if (prev && !prev.demo && prev.key !== s.key)
        for (const role of ['original', 'instrumental', 'cover'])
          t.objectStore('assets').delete(prev.key + ':' + role);
    });
    if (prev && !prev.demo && prev.key !== s.key && native)
      await invoke('remove', { key: prev.key }).catch(() => null);
    return prev ? '更新成功 · 已保留手改' : '已加入';
  }
  async add(f: string | File): Promise<ImportReport> {
    let name = typeof f === 'string' ? '歌曲包' : f.name;
    try {
      let c: ImportCandidate;
      if (typeof f === 'string') {
        check(!f.startsWith('!'), f.slice(1));
        c = { pack: await readNative(f), key: f };
      } else {
        check(f.size <= MAX_ARCHIVE, '文件超过 300 MiB');
        const { loadArchive } = await import('../shared/pack.js');
        c = await loadArchive(new Uint8Array(await f.arrayBuffer()));
      }
      name = c.pack.manifest.song.title;
      const status = await this.store(c);
      return { name, status, id: c.pack.manifest.song.id, ok: true };
    } catch (e) {
      return { name, ok: false, status: displayError(e) };
    }
  }
  async reinstallDemos() {
    const results: string[] = [];
    for (const d of await jsonAt('/demo/catalog.json')) {
      const m = parseManifest(d.manifest);
      const p = await readBuiltIn(m.song.id);
      results.push(await this.store({ pack: p, key: d.key, demo: true }));
    }
    return results;
  }
  async remove(item: Item, prefs: Prefs) {
    const k = id(item);
    const next: Prefs = clone({
      ...prefs,
      queue: prefs.queue.filter((i) => i !== k),
      lists: prefs.lists.map((l) => ({ ...l, ids: l.ids.filter((i) => i !== k) })),
    });
    await transaction(this.db, ['items', 'changes', 'scores', 'assets', 'prefs'], (t) => {
      for (const v of ['items', 'changes', 'scores']) t.objectStore(v).delete(k);
      for (const r of ['original', 'instrumental', 'cover'])
        t.objectStore('assets').delete(item.key + ':' + r);
      t.objectStore('prefs').put(next, 'main');
    });
    const ok =
      !native ||
      item.demo ||
      (await invoke('remove', { key: item.key }).then(
        () => true,
        () => false,
      ));
    return { next, ok };
  }
  async export(items: Item[], prefs: Prefs) {
    const songs: Feedback[] = [];
    for (const i of items)
      if (i.edits || i.marks) songs.push(feedback(await this.score(i), await this.changes(i)));
    return JSON.stringify(
      {
        format: 'fufukara-backup',
        version: 1,
        songs,
        settings: prefs,
        library: items.map((s) => ({ id: id(s), ...stateOf(s) })),
      },
      null,
      2,
    );
  }
  async restore(raw: string, items: Item[], prefs: Prefs) {
    const b = JSON.parse(raw);
    check(
      b?.format === 'fufukara-backup' &&
        b.version === 1 &&
        Array.isArray(b.songs) &&
        Array.isArray(b.library),
      '请选择 fufukara 导出的修正备份',
    );
    const known = new Map(items.map((s) => [id(s), s]));
    const missing = b.library.filter((i: any) => !known.has(i?.id));
    check(!missing.length, '请先导入备份对应的 ' + missing.length + ' 首歌，再恢复。当前数据未变。');
    const declared = new Set<string>(b.library.map((i: any) => i.id));
    check(declared.size === b.library.length, '备份中有重复曲目');
    const edits = new Map<string, Changes>();
    for (const packet of b.songs) {
      const c = parseFeedback(packet);
      check(!edits.has(c.songId) && declared.has(c.songId), '备份中的修正记录与曲库不匹配');
      const item = known.get(c.songId);
      check(item && item.manifest.song.revision >= c.revision, '请先导入对应版次的歌曲包');
      const { lines } = await this.score(item);
      check(!conflicts(lines, c).length, '手改与当前歌词冲突，已取消恢复 · ' + item.manifest.song.title);
      const old = await this.changes(item);
      const corrections = new Map(c.corrections.map((u) => [u.line + ':' + u.unit, u]));
      const marks = new Map(c.marks.map((m) => [m.line, m]));
      for (const x of old.corrections) corrections.set(x.line + ':' + x.unit, x);
      for (const x of old.marks) marks.set(x.line, x);
      const merged = { marks: [...marks.values()], corrections: [...corrections.values()] };
      edits.set(c.songId, merged);
    }
    const next = clone(prefs);
    const filter = (ids: any): string[] =>
      Array.isArray(ids) ? Array.from(new Set<string>(ids.filter((x) => known.has(x)))) : [];
    next.queue = filter([...next.queue, ...filter(b.settings?.queue)]);
    for (const pl of Array.isArray(b.settings?.lists) ? b.settings.lists : []) {
      if (!cleanString(pl?.name, 48)) continue;
      const current = next.lists.find((p) => p.name === pl.name);
      if (current) current.ids = filter([...current.ids, ...filter(pl.ids)]);
      else next.lists.push({ id: listId(), name: pl.name, ids: filter(pl.ids) });
    }
    const updated: Item[] = [];
    for (const source of b.library) {
      const s = known.get(source.id)!;
      const change = edits.get(source.id);
      const row: Item = {
        ...s,
        favorite: s.favorite || source.favorite === true,
        edits: change?.corrections.length ?? s.edits,
        marks: change?.marks.length ?? s.marks,
      };
      if (Number.isSafeInteger(source.plays)) row.plays = Math.max(row.plays, source.plays);
      if (Number.isSafeInteger(source.last)) row.last = Math.max(row.last, source.last);
      if (!row.theme && THEMES.includes(source.theme)) row.theme = source.theme;
      if (
        !row.route &&
        (source.route === 'original' || source.route === 'instrumental') &&
        row.manifest.files[source.route as Media]
      )
        row.route = source.route;
      const d = source.display;
      if (
        !row.display &&
        d &&
        ['cue', 'original', 'roman'].includes(d.main) &&
        [85, 100, 115, 130].includes(d.size) &&
        [d.source, d.roman, d.meaning].every((x) => typeof x === 'boolean')
      ) {
        row.display = { main: d.main, size: d.size, source: d.source, roman: d.roman, meaning: d.meaning };
      }
      if (
        row.practiceOffset === undefined &&
        Number.isSafeInteger(source.practiceOffset) &&
        Math.abs(source.practiceOffset) <= 5000
      )
        row.practiceOffset = source.practiceOffset;
      updated.push(clone(row));
    }
    await transaction(this.db, ['prefs', 'changes', 'items'], (t) => {
      for (const [k, c] of edits) t.objectStore('changes').put(c, k);
      for (const s of updated) t.objectStore('items').put(s, id(s));
      t.objectStore('prefs').put(next, 'main');
    });
    return next;
  }
}
