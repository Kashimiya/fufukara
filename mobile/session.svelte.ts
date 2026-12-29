import { flushSync } from 'svelte';
import { check, displayError, type Media, type Theme } from '../shared/model.js';
import { emptyChanges, type Changes } from '../shared/changes.js';
import {
  Library,
  defaults,
  listId,
  type Display,
  type Item,
  type Prefs,
  type ImportReport,
} from './storage.js';
import { native, notice, invoke, downloadChanges, filePicker } from './port.js';
import { Player } from './player.svelte.js';

export type Panel =
  | 'themes'
  | 'settings'
  | 'song'
  | 'list'
  | 'newlist'
  | 'delete'
  | 'imported'
  | 'mode'
  | 'lyrics'
  | 'queue'
  | 'display'
  | 'edit'
  | 'restore'
  | 'marks'
  | 'removeList'
  | 'info';
export const itemId = (s: Item) => s.manifest.song.id;
export const people = (s: Item) => s.manifest.song.artists.join(' · ');
export const langName = (s: Item) =>
  ({ ja: '日语', ko: '韩语', mixed: '混合', en: '英语' })[s.manifest.song.lang];
export const themeNames: Record<Theme, string> = {
  bay: '湾岸夜行',
  press: '打歌现场',
  deck: '磁带机',
  aqua: '千禧水族馆',
  midnight: '深夜电台',
};
const uniq = (v: string[]) => [...new Set(v)];
export class Session {
  db = new Library();
  ready = $state(false);
  failure = $state('');
  busy = $state('');
  items = $state.raw<Item[]>([]);
  prefs = $state.raw<Prefs>(defaults());
  active = $state.raw<Player | null>(null);
  edits = $state.raw<Changes>(emptyChanges());
  panels = $state.raw<Panel[]>([]);
  target = $state('');
  editIndex = $state(0);
  editDirty = $state(false);
  guard = $state(false);
  search = $state(false);
  query = $state('');
  setName = $state('');
  listTarget = $state('');
  playlistView = $state(false);
  newListForSong = $state(false);
  message = $state('');
  results = $state.raw<ImportReport[]>([]);
  importedBackup = $state('');
  finale = $state(false);
  lineup = $state.raw<string[]>([]);
  private delayed: number | undefined;
  private unlisten = () => {};
  private opening = 0;
  private incoming: string[] = [];
  private detach = () => {};
  private lastCounted = false;
  private importing = false;
  generation = $state(0);
  get panel() {
    return this.panels[this.panels.length - 1];
  }
  get currentId() {
    return this.active?.pack.manifest.song.id ?? '';
  }
  get current() {
    return this.items.find((s) => itemId(s) === this.currentId);
  }
  get selection() {
    return this.items.find((s) => itemId(s) === this.target);
  }
  get theme(): Theme {
    const i = this.current;
    return i?.theme ?? (this.prefs.follow ? i?.manifest.song.theme : undefined) ?? this.prefs.theme;
  }
  get display() {
    return this.current?.display ?? this.prefs.display;
  }
  get ordered() {
    const items = [...this.items];
    if (this.prefs.order === 'title')
      items.sort((a, b) => a.manifest.song.title.localeCompare(b.manifest.song.title));
    else if (this.prefs.order === 'played') items.sort((a, b) => b.plays - a.plays || b.last - a.last);
    else items.sort((a, b) => b.added - a.added);
    return items;
  }
  get visible() {
    const p = this.prefs;
    if (this.search && this.query.trim()) {
      const words = this.query.toLowerCase().trim().split(/\s+/);
      return this.ordered.filter((i) => {
        const t = i.manifest.song;
        const k = [t.title, ...t.artists, ...(t.aliases ?? []), t.album, t.edition]
          .join(' ')
          .normalize('NFKC')
          .toLowerCase();
        return words.every((w) => k.includes(w.normalize('NFKC')));
      });
    }
    if (this.search) return this.ordered;
    if (p.tab === 'tonight') return this.lookup(p.queue);
    if (p.tab === 'loved') return this.ordered.filter((i) => i.favorite);
    if (p.tab === 'recent') return this.ordered.filter((i) => i.last).sort((a, b) => b.last - a.last);
    const list = p.lists.find((l) => l.id === p.tab);
    return list ? this.lookup(list.ids) : this.ordered;
  }
  lookup(ids: string[]) {
    const map = new Map(this.items.map((i) => [itemId(i), i]));
    return ids.map((k) => map.get(k)).filter((x): x is Item => !!x);
  }
  async boot() {
    try {
      const { items, prefs } = await this.db.open();
      this.items = items;
      this.prefs = prefs;
      this.ready = true;
      this.unlisten = notice((n) => {
        if (n.name === 'back') this.back();
        if (n.name === 'progress' && !this.active) this.busy = '正在读取 ' + n.body;
        if (n.name === 'incoming') {
          this.busy = '';
          if (!n.ok) {
            this.tell(n.body ?? '无法导入');
            return;
          }
          const keys = JSON.parse(n.body ?? '[]');
          if (this.active || this.panel || this.importing) {
            this.incoming.push(...keys);
            this.tell('已接收，回到曲库时导入');
            return;
          }
          void this.add(keys);
        }
      });
      const key = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          this.back();
          return;
        }
        const a = this.active;
        if (this.panel || !a || this.finale || e.target instanceof HTMLInputElement) return;
        if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
          e.preventDefault();
          void (a.manual ? a.cue() : a.toggle());
        }
        if (e.key === 'ArrowLeft') void a.jump(a.index - 1);
        if (e.key === 'ArrowRight') void a.jump(a.index + 1);
      };
      const hide = () => {
        if (document.hidden) this.active?.pause();
      };
      window.addEventListener('keydown', key);
      document.addEventListener('visibilitychange', hide);
      this.detach = () => {
        window.removeEventListener('keydown', key);
        document.removeEventListener('visibilitychange', hide);
      };
      if (native) {
        await invoke('ready');
        void invoke('collect', { keys: items.filter((i) => !i.demo).map((i) => i.key) }).catch(() => {});
      }
    } catch (e) {
      this.failure = displayError(e);
    }
  }
  dispose() {
    this.unlisten();
    this.detach();
    this.active?.dispose();
    clearTimeout(this.delayed);
  }
  tell(s: string, ms = 2250) {
    this.message = s;
    clearTimeout(this.delayed);
    this.delayed = window.setTimeout(() => (this.message = ''), ms);
  }
  push(panel: Panel) {
    if (this.panel !== panel) {
      this.panels = [...this.panels, panel];
      this.generation++;
    }
  }
  pop(force = false) {
    if (!force && this.panel === 'edit' && this.editDirty) {
      this.guard = true;
      return;
    }
    this.guard = false;
    this.editDirty = false;
    this.panels = this.panels.slice(0, -1);
    this.generation++;
    this.drain();
  }
  clear() {
    this.guard = false;
    this.editDirty = false;
    this.panels = [];
    this.generation++;
    this.drain();
  }
  private drain() {
    if (this.incoming.length && !this.panel && !this.active && !this.busy) {
      const files = this.incoming.splice(0);
      void this.add(files);
    }
  }
  back() {
    if (this.busy) return;
    if (this.guard) {
      this.guard = false;
      return;
    }
    if (this.panel) {
      this.pop();
      return;
    }
    if (this.active) {
      this.exit();
      return;
    }
    if (this.search) {
      this.search = false;
      this.query = '';
      return;
    }
    if (this.playlistView) {
      this.playlistView = false;
      return;
    }
    if (this.prefs.tab !== 'all') {
      this.tab('all');
      return;
    }
    if (native) void invoke('minimize');
  }
  async pref(update: Partial<Prefs>) {
    const prior = this.prefs;
    const next = { ...prior, ...update };
    this.prefs = next;
    try {
      await this.db.savePrefs(next);
      if (update.awake !== undefined && this.active)
        await invoke('stage', { active: true, awake: next.awake });
      return true;
    } catch (e) {
      if (this.prefs === next) this.prefs = prior;
      this.tell('设置没有保存 · ' + displayError(e));
      return false;
    }
  }
  tab(key: string) {
    this.playlistView = false;
    this.query = '';
    this.search = false;
    void this.pref({ tab: key });
  }
  async update(s: Item, patch: Partial<Item>) {
    const prev = this.items.find((item) => itemId(item) === itemId(s));
    if (!prev) return false;
    const updated = { ...prev, ...patch };
    this.items = this.items.map((i) => (i === prev ? updated : i));
    try {
      await this.db.saveItem(updated);
      return true;
    } catch (e) {
      this.items = this.items.map((i) => (i === updated ? prev : i));
      this.tell('未能保存 · ' + displayError(e));
      return false;
    }
  }
  async setDisplay(value: Display, global = false) {
    if (!global && this.current) return this.update(this.current, { display: value });
    return this.pref({ display: value });
  }
  async pick() {
    if (this.busy || this.active) return;
    try {
      if (native) {
        const raw = await invoke('pick');
        this.busy = '';
        if (raw) await this.add(JSON.parse(raw));
      } else {
        const files = await filePicker('.ktvpkg,application/zip', true);
        await this.add(files);
      }
    } catch (e) {
      this.busy = '';
      this.tell(displayError(e));
    }
  }
  async add(files: (File | string)[]) {
    if (!files.length || this.active) return;
    if (this.importing) return;
    this.importing = true;
    try {
      const report: ImportReport[] = [];
      for (const f of files) {
        this.busy = `导入歌曲包  ${report.length + 1} / ${files.length}`;
        report.push(await this.db.add(f));
      }
      this.items = await this.db.items();
      this.results = report;
      this.tab('all');
      if (report.some((r) => !r.ok) || report.length > 1) this.push('imported');
      else this.tell(report[0].status + ' · ' + report[0].name);
    } catch (e) {
      this.tell(displayError(e));
    } finally {
      this.busy = '';
      this.importing = false;
      if (native) flushSync();
      this.drain();
    }
  }
  async remove(item: Item) {
    this.busy = '正在移除';
    try {
      const { next, ok } = await this.db.remove(item, this.prefs);
      this.prefs = next;
      this.items = this.items.filter((i) => itemId(i) !== itemId(item));
      this.clear();
      this.tell(ok ? '已从本机移除' : '曲目已移除，残留文件尚待清理');
    } catch (e) {
      this.tell(displayError(e));
    } finally {
      this.busy = '';
      this.drain();
    }
  }
  async demos() {
    try {
      await this.db.reinstallDemos();
      this.items = await this.db.items();
      this.tell('示例已在曲库');
    } catch (e) {
      this.tell(displayError(e));
    }
  }
  async export() {
    try {
      const payload = await this.db.export(this.items, this.prefs);
      if (await downloadChanges(payload)) this.tell('已导出修正和歌单');
    } catch (e) {
      this.tell(displayError(e));
    }
  }
  async askRestore() {
    try {
      const s = native ? await invoke('restore') : await (await filePicker('.fufupatch,.json'))[0]?.text();
      if (!s) return;
      check(s.length <= 12 * 1024 * 1024, '文件过大');
      const b = JSON.parse(s);
      check(b?.format === 'fufukara-backup', '请选择导出的修正备份');
      this.importedBackup = s;
      this.push('restore');
    } catch (e) {
      this.tell(displayError(e));
    }
  }
  async restore() {
    try {
      this.prefs = await this.db.restore(this.importedBackup, this.items, this.prefs);
      this.items = await this.db.items();
      this.clear();
      this.tell('已合并手改、标记和歌单');
    } catch (e) {
      this.tell(displayError(e), 4000);
    }
  }
  menu(i: Item) {
    this.target = itemId(i);
    this.push('song');
  }
  edit(index: number) {
    if (!this.active) return;
    this.editIndex = index;
    this.active.pause();
    this.editDirty = false;
    this.push('edit');
  }
  async save(change: Changes) {
    const s = this.current;
    if (!s) return false;
    try {
      const updated = await this.db.saveChanges(s, change);
      this.items = this.items.map((i) => (itemId(i) === itemId(s) ? updated : i));
      this.edits = change;
      return true;
    } catch (e) {
      this.tell('修正未保存 · ' + displayError(e));
      return false;
    }
  }
  async show(id: string, queue?: string[], play = false) {
    const item = this.items.find((i) => itemId(i) === id);
    if (!item || this.busy) return;
    this.message = '';
    this.busy = '载入歌词';
    const v = ++this.opening;
    try {
      const [pack, edits] = await Promise.all([this.db.score(item), this.db.changes(item)]);
      if (v !== this.opening) return;
      const prev = this.active;
      if (prev) prev.dispose();
      this.finale = false;
      this.edits = edits;
      this.lineup = uniq(queue?.length && queue.includes(id) ? queue : [id]);
      // A temporary switch to silent room mode must survive a queue change.
      const settings = prev ? { ...this.prefs, room: !prev.audio, manual: prev.manual } : this.prefs;
      const a = new Player(this.db, item, pack, settings, () => this.done());
      this.active = a;
      this.lastCounted = false;
      this.clear();
      if (!prev)
        void invoke('stage', { active: true, awake: this.prefs.awake }).catch(() =>
          this.tell('请手动转屏'),
        );
      if (play && !a.manual) void a.toggle();
      if (!settings.room && !a.audio) this.tell(a.manual ? '仅支持手动翻句' : '没有音轨，已切到静音跟唱');
      void this.update(item, { last: Date.now() });
    } catch (e) {
      this.tell(displayError(e));
    } finally {
      this.busy = '';
    }
  }
  count() {
    if (this.lastCounted || !this.current) return;
    this.lastCounted = true;
    void this.update(this.current, { plays: this.current.plays + 1 });
  }
  private done() {
    const a = this.active;
    if (!a) return;
    this.count();
    const next = this.lineup[this.lineup.indexOf(this.currentId) + 1];
    if (next && a.audio && !this.panel && !this.prefs.room) void this.show(next, this.lineup, true);
    else this.finale = true;
  }
  exit() {
    ++this.opening;
    this.active?.dispose();
    this.active = null;
    this.lineup = [];
    this.finale = false;
    this.clear();
    this.edits = emptyChanges();
    void invoke('stage', { active: false, awake: false }).catch(() => this.tell('请手动恢复转屏'));
    this.drain();
  }
  async changeAudio(role: Media) {
    if (!this.active || !this.current) return;
    const player = this.active;
    const s = this.current;
    await player.setMode(role);
    if (player === this.active && !player.problem) await this.update(s, { route: role });
  }
  toggleQueue(key: string) {
    const q = this.prefs.queue;
    const has = q.includes(key);
    void this.pref({ queue: has ? q.filter((i) => i !== key) : q.concat(key) }).then((ok) => {
      if (ok) this.tell(has ? '已移出今晚' : '已加入今晚 · ' + (q.length + 1) + ' 首');
    });
  }
  move(key: string, delta: number) {
    const source =
      this.prefs.tab === 'tonight'
        ? this.prefs.queue
        : this.prefs.lists.find((l) => l.id === this.prefs.tab)?.ids;
    if (!source) return;
    const ids = source.slice();
    const i = ids.indexOf(key);
    if (i < 0 || i + delta < 0 || i + delta >= ids.length) return;
    ids.splice(i, 1);
    ids.splice(i + delta, 0, key);
    if (this.prefs.tab === 'tonight') void this.pref({ queue: ids });
    else
      void this.pref({ lists: this.prefs.lists.map((l) => (l.id === this.prefs.tab ? { ...l, ids } : l)) });
  }
  createList(add: boolean) {
    this.setName = '';
    this.newListForSong = add;
    this.push('newlist');
  }
  async saveList() {
    const name = this.setName.trim();
    if (!name || this.prefs.lists.some((l) => l.name === name)) {
      this.tell('请换一个歌单名称');
      return;
    }
    const id = listId();
    if (
      await this.pref({
        lists: [...this.prefs.lists, { name, id, ids: this.newListForSong ? [this.target] : [] }],
      })
    ) {
      this.pop();
      this.tell('已创建「' + name + '」');
    }
  }
  async toggleList(key: string) {
    const song = this.target;
    const lists = this.prefs.lists.map((l) =>
      l.id !== key
        ? l
        : { ...l, ids: l.ids.includes(song) ? l.ids.filter((i) => i !== song) : [...l.ids, song] },
    );
    await this.pref({ lists });
  }
  async deleteList() {
    const list = this.listTarget;
    if (
      await this.pref({
        lists: this.prefs.lists.filter((l) => l.id !== list),
        tab: this.prefs.tab === list ? 'all' : this.prefs.tab,
      })
    ) {
      this.pop();
      this.tell('歌单已移除，歌曲已保留');
    }
  }
}
