import { invoke, native, notice } from './port.js';
import { type Media, type Pack, displayError } from '../shared/model.js';
import {
  chooseMode,
  clamp,
  currentLine,
  mediaMode,
  mediaToCue,
  cueToMedia,
  type Mode,
} from '../shared/clock.js';
import type { Item, Library, Prefs } from './storage.js';

/** The audio clock outlives every background, lyric layer and theme. */
export class Player {
  mode = $state<Mode>('room');
  time = $state(0);
  running = $state(false);
  busy = $state(false);
  ended = $state(false);
  practiceOffset = $state(0);
  manualIdx = $state(0);
  replay = $state<number | null>(null);
  problem = $state('');
  readonly pack: Pack;
  private readonly item: Item;
  private readonly db: Library;
  private web?: HTMLAudioElement;
  private role?: Media;
  private frame = 0;
  private manualFrame = 0;
  private handTime = $state(0);
  get visualTime() {
    return this.manual ? this.handTime : this.time;
  }
  private animateLine() {
    cancelAnimationFrame(this.manualFrame);
    const l = this.active;
    const events = this.pack.events.filter((e) => e.line === l.id);
    const finish = Math.max(l.at, ...events.map((e) => e.at + e.duration));
    const base = performance.now();
    this.handTime = l.at;
    if (!events.length) return;
    const update = () => {
      if (this.disposed || !this.manual || this.active.id !== l.id) return;
      this.handTime = l.at + performance.now() - base;
      if (this.handTime < finish) this.manualFrame = requestAnimationFrame(update);
    };
    this.manualFrame = requestAnimationFrame(update);
  }
  private version = 0;
  private disposed = false;
  private base = 0;
  private wall = 0;
  private lastSample = -1e9;
  private sampling = false;
  private unlisten: () => void;
  private onDone: () => void;
  get duration() {
    return this.pack.manifest.song.duration;
  }
  get index() {
    return this.mode === 'manual' ? this.manualIdx : currentLine(this.pack, this.time);
  }
  get audio() {
    return mediaMode(this.mode);
  }
  get active() {
    return this.pack.lines[this.index];
  }
  get manual() {
    return this.mode === 'manual';
  }
  constructor(db: Library, item: Item, pack: Pack, prefs: Prefs, done: () => void) {
    this.db = db;
    this.item = item;
    this.pack = pack;
    this.onDone = done;
    this.practiceOffset = item.practiceOffset ?? 0;
    this.mode = chooseMode(pack, prefs.room, prefs.manual, item.route);
    this.unlisten = notice((m) => {
      if (m.name === 'ended' && this.audio && !this.busy && this.running) this.finished();
      if (m.name === 'background' || m.name === 'interrupted') this.pause();
      if (m.name === 'mediaError' && this.audio) this.failed(new Error('音轨无法播放，可切换至包房模式'));
    });
  }
  /** Advance only while playing. Updates are scoped to the player view. */
  private tick = () => {
    this.frame = 0;
    if (!this.running || this.disposed) return;
    const now = performance.now();
    if (mediaMode(this.mode) && !native && this.web) {
      this.time = clamp(
        mediaToCue(this.pack, this.mode, this.web.currentTime * 1000, this.practiceOffset),
        0,
        this.duration,
      );
    } else {
      this.time = clamp(this.base + now - this.wall, 0, this.duration);
      if (mediaMode(this.mode) && native && !this.sampling && now - this.lastSample > 160) {
        this.sampling = true;
        this.lastSample = now;
        const version = this.version,
          role = this.mode;
        invoke('time')
          .then((value) => {
            if (this.running && !this.disposed && this.version === version && value !== null) {
              const t = mediaToCue(this.pack, role, Number(value), this.practiceOffset);
              if (Math.abs(t - this.time) > 24) {
                this.base = t;
                this.wall = performance.now();
              }
            }
          })
          .catch(() => {})
          .finally(() => {
            this.sampling = false;
          });
      }
    }
    if (this.replay !== null && this.time >= this.pack.lines[this.replay].end) {
      void this.position(this.pack.lines[this.replay].at, true);
      return;
    }
    if (this.time >= this.duration) {
      this.finished();
      return;
    }
    this.frame = requestAnimationFrame(this.tick);
  };
  private finished() {
    if (this.replay !== null) {
      void this.position(this.pack.lines[this.replay].at, true);
      return;
    }
    if (this.ended || this.disposed) return;
    this.pause();
    this.time = this.duration;
    this.ended = true;
    this.onDone();
  }
  private failed(e: unknown) {
    this.pause();
    this.problem = displayError(e);
  }
  pause() {
    ++this.version;
    this.running = false;
    this.busy = false;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.web?.pause();
    if (native && this.audio) void invoke('pause').catch(() => {});
  }
  private drop() {
    if (this.web) {
      const a = this.web;
      this.web = undefined;
      this.role = undefined;
      a.onended = a.onerror = null;
      a.pause();
      const src = a.src;
      a.removeAttribute('src');
      a.load();
      if (src.startsWith('blob:')) URL.revokeObjectURL(src);
    }
    if (native) void invoke('close').catch(() => {});
  }
  private async htmlAudio(role: Media, version: number) {
    if (this.web && this.role === role) return this.web;
    this.drop();
    const url = await this.db.url(this.item, role);
    if (this.version !== version) {
      if (url.startsWith('blob:')) URL.revokeObjectURL(url);
      return;
    }
    const audio = new Audio();
    this.web = audio;
    this.role = role;
    audio.preload = 'auto';
    audio.src = url;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('音频加载超时')), 12000);
      audio.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve();
      };
      audio.onerror = () => {
        clearTimeout(timer);
        reject(new Error('音频格式无法解码'));
      };
      audio.load();
    });
    audio.onended = () => {
      if (this.web === audio && this.running) this.finished();
    };
    audio.onerror = () => {
      if (this.web === audio) this.failed(new Error('音轨读取中断'));
    };
    return audio;
  }
  async position(ms: number, play = this.running) {
    if (this.disposed) return;
    const version = ++this.version;
    cancelAnimationFrame(this.frame);
    this.busy = false;
    this.running = false;
    this.problem = '';
    this.time = clamp(ms, 0, this.duration);
    this.ended = false;
    const mode = this.mode;
    if (mode === 'manual') {
      this.manualIdx = currentLine(this.pack, this.time);
      this.animateLine();
      return;
    }
    try {
      if (mediaMode(mode)) {
        const to = cueToMedia(this.pack, mode, this.time, this.practiceOffset);
        this.busy = true;
        if (native) {
          const answer = await invoke('play', {
            key: this.item.demo ? this.pack.manifest.song.id : this.item.key,
            file: this.pack.manifest.files[mode]!.name,
            ms: Math.round(to),
            play,
          });
          if (version !== this.version || this.disposed) return;
          if (answer !== null && play)
            this.time = clamp(
              mediaToCue(this.pack, mode, Number(answer), this.practiceOffset),
              0,
              this.duration,
            );
        } else {
          const audio = await this.htmlAudio(mode, version);
          if (version !== this.version || !audio) return;
          audio.pause();
          audio.currentTime = to / 1000;
          if (play) await audio.play();
        }
      }
      if (version !== this.version || this.disposed) return;
      this.busy = false;
      if (play) {
        this.running = true;
        this.base = this.time;
        this.wall = performance.now();
        this.frame = requestAnimationFrame(this.tick);
      }
    } catch (e) {
      if (this.version === version) {
        this.failed(e);
        this.drop();
      }
    }
  }
  async toggle() {
    if (this.running || this.busy) {
      this.pause();
      return;
    }
    return this.position(this.ended ? 0 : this.time, true);
  }
  async setMode(next: Mode) {
    if (this.mode === next || this.disposed) return;
    if (mediaMode(next) && !this.pack.manifest.files[next]) return;
    if (this.pack.manifest.song.timing === 'manual' && next !== 'manual') return;
    const time = this.manual ? this.active.at : this.time;
    const play = this.running;
    this.replay = null;
    this.pause();
    this.drop();
    this.mode = next;
    return this.position(time, play);
  }
  async jump(i: number, start = this.running) {
    this.replay = null;
    const idx = clamp(i, 0, this.pack.lines.length - 1);
    if (this.manual && idx === this.pack.lines.length - 1 && i > idx) {
      this.finished();
      return;
    }
    return this.position(this.pack.lines[idx].at, start);
  }
  /** In room mode this is a virtual time anchor; in practice only move the words, never the audio. */
  cue() {
    if (this.manual) return this.jump(this.index + 1);
    if (!this.audio) return this.jump(this.index, true);
    if (!this.running) return this.jump(this.index, true);
    this.nudge(this.active.at - this.time);
  }
  nudge(delta: number) {
    if (this.manual) return;
    if (this.audio) {
      const before = this.practiceOffset;
      this.practiceOffset = clamp(Math.round(before + delta), -5000, 5000);
      delta = this.practiceOffset - before;
    }
    this.time = clamp(this.time + delta, 0, this.duration);
    this.base = this.time;
    this.wall = performance.now();
  }
  loop() {
    if (this.manual) return;
    if (this.replay !== null) {
      this.replay = null;
      return;
    }
    this.replay = this.index;
    void this.position(this.active.at, true);
  }
  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.manualFrame);
    this.unlisten();
    this.pause();
    this.drop();
  }
}
