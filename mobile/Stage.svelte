<script lang="ts">
  import { onMount, tick } from 'svelte';
  import Icon from './Icon.svelte';
  import { type Player } from './player.svelte.js';
  import { type Session } from './session.svelte.js';
  import { stamp, liveEffects, type Line } from '../shared/model.js';
  import { clamp, highlight, currentLine, unitsText } from '../shared/clock.js';
  import { mark, correctedLine } from '../shared/changes.js';
  import Backdrop from './Backdrop.svelte';
  let { s, player: a }: { s: Session; player: Player } = $props();
  const song = $derived(a.pack.manifest.song);
  const files = $derived(a.pack.manifest.files);
  const double = $derived(!!(files.original && files.instrumental));
  const original = $derived(files.original?.origin === 'guide' ? '引导' : '原唱');
  const label = $derived(
    a.mode === 'manual' ? '手翻' : a.mode === 'room' ? '包房' : a.mode === 'original' ? original : '伴奏',
  );
  const index = $derived(a.index);
  const lines = $derived(a.pack.lines);
  const line = $derived(correctedLine(lines[index], s.edits));
  const next = $derived(lines[index + 1] ? correctedLine(lines[index + 1], s.edits) : null);
  const marked = $derived(s.edits.marks.some((m) => m.line === line.id));
  const part = $derived(
    lines
      .slice(0, index + 1)
      .reverse()
      .find((l) => l.section)?.section ?? '跟唱',
  );
  const sectionIds = $derived(lines.flatMap((l, i) => (l.section || i === 0 ? [{ i, at: l.at }] : [])));
  const fraction = $derived(a.manual ? (index + 1) / lines.length : a.time / a.duration);
  const selection = $derived(s.display);
  // Keep the singer's word and breath groups together on narrow stages.
  // Rebuild only on a line or display change, never on the sweep animation.
  const phrases = $derived.by(() => {
    const groups: { i: number; u: Line['units'][number] }[][] = [];
    const showWords = selection.main !== 'original';
    for (const [i, u] of line.units.entries()) {
      if (!i || (showWords && (u.gap === 'space' || u.gap === 'breath'))) groups.push([]);
      groups[groups.length - 1].push({ i, u });
    }
    return groups;
  });
  const secondary = $derived(
    [
      ...(selection.source && selection.main !== 'original' ? [line.text] : []),
      ...(selection.roman && selection.main !== 'roman' ? [roman(line)] : []),
      ...(selection.meaning && line.translation ? [line.translation] : []),
    ].filter(Boolean),
  );
  const repeated = $derived(a.replay !== null);
  const progress = $derived(
    !a.manual && song.timing === 'word' ? highlight(line, a.time, selection.main) : null,
  );
  const role = $derived(s.theme);
  const toNext = $derived(s.lineup[s.lineup.indexOf(song.id) + 1]);
  const eta = $derived(
    !a.manual && a.running && a.time < line.at ? Math.ceil((line.at - a.time) / 1000) : 0,
  );
  const subtitle = $derived(secondary.length);
  const effects = $derived(a.manual ? a.pack.events.filter((e) => e.line === line.id) : a.pack.events);
  const scene = $derived(s.prefs.power ? liveEffects(effects, a.visualTime)[0]?.effect : undefined);
  let controls = $state(true);
  let timeout: number, holding: number;
  let drag: { x: number; y: number; i: number; shift: boolean; ms: number } | null = null;
  let preventTap = false;
  let seeking = $state<number | null>(null);
  let root: HTMLDivElement;
  function roman(l: Line) {
    return l.units.map((u) => u.read).join(' ');
  }
  function wording(l: Line) {
    return selection.main === 'original' ? l.text : selection.main === 'roman' ? roman(l) : unitsText(l);
  }
  function reveal() {
    controls = true;
    clearTimeout(timeout);
    if (a.running)
      timeout = window.setTimeout(() => {
        if (!s.panel && a.running) controls = false;
      }, 4100);
  }
  $effect(() => {
    void a.running;
    void s.generation;
    reveal();
    return () => clearTimeout(timeout);
  });
  $effect(() => {
    if (a.manual && s.finale) s.count();
  });
  onMount(() => {
    function awaken(e: KeyboardEvent) {
      if (e.key === 'Tab') reveal();
    }
    window.addEventListener('keydown', awaken);
    return () => {
      clearTimeout(holding);
      clearTimeout(flagHold);
      clearTimeout(timeout);
      window.removeEventListener('keydown', awaken);
    };
  });
  function press(e: PointerEvent) {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, i: index, shift: false, ms: a.time };
    preventTap = false;
    clearTimeout(holding);
    holding = window.setTimeout(() => {
      if (!drag || drag.shift) return;
      preventTap = true;
      const i = drag.i;
      drag = null;
      s.edit(i);
    }, 470);
  }
  function move(e: PointerEvent) {
    if (!drag) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 13) {
      clearTimeout(holding);
      drag.shift = true;
      preventTap = true;
    }
    if (drag.shift && Math.abs(dx) > Math.abs(dy) && !a.manual)
      seeking = clamp(drag.ms + (dx / root.clientWidth) * Math.min(a.duration, 90000), 0, a.duration - 1);
  }
  function release(e: PointerEvent) {
    clearTimeout(holding);
    if (!drag) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (drag.shift) {
      if (seeking !== null) {
        void a.position(seeking);
        seeking = null;
      } else if (Math.abs(dx) > 27 || Math.abs(dy) > 27)
        void a.jump(drag.i + (Math.abs(dy) > Math.abs(dx) ? (dy < 0 ? 1 : -1) : dx < 0 ? 1 : -1));
    }
    drag = null;
  }
  function cancel() {
    clearTimeout(holding);
    seeking = null;
    drag = null;
    preventTap = true;
  }
  function sing() {
    if (!preventTap) {
      if (a.audio) void a.toggle();
      else a.cue();
      reveal();
    }
    preventTap = false;
  }
  async function flag() {
    if (await s.save(mark(s.edits, line)))
      s.tell(s.edits.marks.some((m) => m.line === line.id) ? '已标记 · 长按旗子回看' : '已取消标记', 1350);
    reveal();
  }
  let flagHold: number,
    skipFlag = false;
  let mainArea = $state<HTMLDivElement>();
  function fit(node: HTMLElement) {
    let raf = 0,
      live = true;
    const refresh = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (!live || node.clientHeight < 1) return;
        // Only measure at line/layout changes. No forced reflow on the animation path.
        const inside = node.querySelector<HTMLElement>('.verse')!;
        const basis = Math.min(root.clientWidth * 0.069, root.clientHeight * 0.157, 86);
        let lo = 13,
          hi = Math.max(25, Math.round((basis * selection.size) / 100)),
          size = hi;
        function fits(n: number) {
          node.style.setProperty('--lyric', n + 'px');
          return inside.scrollHeight <= node.clientHeight - 3 && inside.scrollWidth <= node.clientWidth + 1;
        }
        if (!fits(hi)) {
          while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (fits(mid)) {
              size = mid;
              lo = mid + 1;
            } else hi = mid - 1;
          }
          size = Math.min(size, Math.max(13, hi));
          fits(size);
        }
      });
    };
    const resize = new ResizeObserver(refresh);
    resize.observe(node);
    const mutation = new MutationObserver(refresh);
    mutation.observe(node, { childList: true, subtree: true, characterData: true });
    (node as any).fitNow = refresh;
    refresh();
    return () => {
      live = false;
      resize.disconnect();
      mutation.disconnect();
      cancelAnimationFrame(raf);
    };
  }
  $effect(() => {
    void role;
    void selection.size;
    void line;
    void subtitle;
    if (mainArea)
      void tick().then(() => {
        (mainArea as any)?.fitNow?.();
      });
  });
  function controlTap() {
    if (controls && a.running) controls = false;
    else reveal();
  }
</script>

<div
  data-scene={scene}
  class={['stage', { clean: !controls && !s.panel, compact: subtitle >= 2, manual: a.manual }]}
  bind:this={root}
  role="group"
  aria-label="演唱舞台"
>
  <Backdrop theme={role} time={a.visualTime} events={effects} power={s.prefs.power} running={a.running} />
  <div class="fx-veil"></div>
  <button class="tap-bg" aria-label="显示或隐藏工具栏" onclick={controlTap}></button>
  <div class="safe-stage">
    <header class="stage-head" inert={!controls}>
      <button class="icon" aria-label="退出演唱" onclick={() => s.exit()}>
        <Icon name="back" size={23} />
      </button>
      <button class="now" onclick={() => s.push('lyrics')} aria-label="跳到歌词">
        <strong>{song.title}</strong>
        <small>{song.artists.join(' · ')}</small>
      </button>
      <span class="stage-space"></span>
      <button class="icon" aria-label="歌词显示" onclick={() => s.push('display')}>
        <Icon name="layers" />
      </button>
      <button class="icon" aria-label="切换舞台" onclick={() => s.push('themes')}>
        <Icon name="stage" />
      </button>
      <button class="icon" aria-label="本轮歌单" onclick={() => s.push('queue')}>
        <Icon name="queue" />
      </button>
    </header>
    {#if !s.finale}
      <div class="faceplate">
        <div class="verse-wrap" bind:this={mainArea} {@attach fit}>
          <div class="verse">
            <div class="cue-label">
              <button class="part" onclick={() => s.push('lyrics')} aria-label="选择段落">
                <b></b>{part}<span>{index + 1} / {lines.length}</span><Icon name="down" size={13} />
              </button>
              {#if eta}<span class="count-in">{eta > 4 ? stamp(line.at - a.time) : eta + ' · 入唱'}</span>
              {:else if repeated}<span class="count-in">单句循环</span>
              {:else if a.busy}<span class="count-in">加载中</span>{/if}
            </div>
            <button
              class="active-line"
              onpointerdown={press}
              onpointermove={move}
              onpointerup={release}
              onpointercancel={cancel}
              oncontextmenu={(e) => e.preventDefault()}
              onclick={sing}
              aria-label={(a.manual ? '下一句' : a.audio ? '播放或暂停' : '这句起唱') +
                ' · ' +
                wording(line)}
            >
              {#if selection.main === 'original' && !line.writing}
                <span class={['main-text', { spoken: a.manual || a.time >= line.at }]}>{line.text}</span>
              {:else}
                <span class="main-text">
                  {#each phrases as phrase}<span class="phrase">
                      {#each phrase as { u, i }}<span
                          class={{
                            space:
                              selection.main !== 'original' &&
                              i > 0 &&
                              (u.gap === 'space' || selection.main === 'roman'),
                            breath: selection.main !== 'original' && i > 0 && u.gap === 'breath',
                            spoken:
                              a.manual ||
                              (!progress
                                ? a.time >= line.at
                                : i < progress.idx || (i === progress.idx && progress.amount === 1)),
                            'active-unit':
                              progress && i === progress.idx && progress.amount > 0 && progress.amount < 1,
                          }}
                          style:--fill={progress && i === progress.idx ? progress.amount * 100 + '%' : null}
                        >
                          {selection.main === 'roman'
                            ? u.read
                            : selection.main === 'original'
                              ? line.writing?.[i]
                              : u.cue}
                        </span>{/each}
                    </span>{/each}
                </span>
              {/if}
            </button>
            <div class="sub-stack">
              {#each secondary as sub}
                <p class={{ roman: sub === roman(line) }}>{sub}</p>
              {/each}
            </div>
            {#if next}
              <button
                class="next-line"
                onclick={() => a.jump(index + 1, !a.manual)}
                aria-label={'下一句 ' + wording(next)}
              >
                <b>NEXT</b><span>{wording(next)}</span>
              </button>
            {:else}
              <button class="next-line" onclick={() => (a.manual ? a.jump(index + 1) : a.jump(0))}>
                <b>{a.manual ? 'END' : 'REPLAY'}</b><span>{a.manual ? '唱完了' : '回到第一句'}</span>
              </button>
            {/if}
          </div>
        </div>
        <button
          class={['flag', { marked }]}
          aria-label={marked ? '取消标记' : '标记这句'}
          aria-pressed={marked}
          onpointerdown={() => {
            skipFlag = false;
            flagHold = window.setTimeout(() => {
              skipFlag = true;
              s.push('marks');
            }, 510);
          }}
          onpointerup={() => clearTimeout(flagHold)}
          onpointercancel={() => clearTimeout(flagHold)}
          onclick={() => {
            if (!skipFlag) void flag();
            skipFlag = false;
          }}
        >
          <Icon name="flag" solid={marked} size={18} />{#if s.edits.marks.length}<sup>
              {s.edits.marks.length}
            </sup>{/if}
        </button>
      </div>
      {#if seeking !== null}
        {const dst = $derived(lines[currentLine(a.pack, seeking)])}
        <div class="seek-hud"><b>{stamp(seeking)}</b>{unitsText(correctedLine(dst, s.edits))}</div>
      {/if}
      <div class="rail" aria-hidden="true">
        <div class="rail-fill" style:transform={'scaleX(' + fraction + ')'}></div>
        {#each sectionIds.slice(1) as b}<i
            style:left={(a.manual ? b.i / lines.length : b.at / a.duration) * 100 + '%'}
          ></i>{/each}
      </div>
      <footer class="transport" inert={!controls}>
        <button class="route" aria-label="演唱模式与校时" onclick={() => s.push('mode')}>
          <strong>{label}</strong><small>
            {a.manual ? index + 1 + ' / ' + lines.length : stamp(a.time) + ' / ' + stamp(a.duration)}
          </small>
        </button>
        <div class="play-group">
          <button
            class="icon"
            aria-label="上一句"
            disabled={index === 0}
            onclick={() => {
              void a.jump(index - 1);
              reveal();
            }}
          >
            <Icon name="prev" size={23} />
          </button>
          {#if !a.manual}<button
              class="run icon"
              aria-label={a.running ? '暂停' : '播放'}
              disabled={a.busy}
              onclick={() => a.toggle()}
            >
              <Icon name={a.running ? 'pause' : 'play'} size={24} />
            </button>{/if}
          <button
            class="icon"
            aria-label="下一句"
            onclick={() => {
              void a.jump(index + 1);
              reveal();
            }}
          >
            <Icon name="next" size={23} />
          </button>
        </div>
        <div class="right-tools">
          {#if !a.manual}
            <button
              aria-label="单句循环"
              aria-pressed={repeated}
              class="icon repeat"
              onclick={() => a.loop()}
            >
              <Icon name="loop" size={20} />
            </button>
          {/if}
          <button class="adjust" aria-label="微调当前句" onclick={() => s.edit(index)}>
            <Icon name="settings" size={19} /><span>微调</span>
          </button>
          {#if a.audio && double}
            <button
              class="instant"
              disabled={a.busy}
              onclick={() => s.changeAudio(a.mode === 'original' ? 'instrumental' : 'original')}
            >
              <Icon name="switch" size={19} /><span>切{a.mode === 'original' ? '伴奏' : original}</span>
            </button>
          {:else}
            <button
              class="instant"
              onclick={() => {
                if (a.audio) void a.jump(index, true);
                else a.cue();
                reveal();
              }}
            >
              <Icon name="cue" size={19} /><span>
                {a.manual ? '翻下一句' : a.audio ? '本句复听' : '这句起唱'}
              </span>
            </button>
          {/if}
        </div>
      </footer>
      {#if a.problem}<button class="player-error" onclick={() => s.push('mode')}>
          {a.problem}　切换模式
        </button>{/if}
    {:else}
      <div class="finale">
        <p>{toNext ? '下一首' : '这一轮唱完了'}</p>
        <h2>{toNext ? s.lookup([toNext])[0]?.manifest.song.title : song.title}</h2>
        <div class="chips">
          <button class="subtle" onclick={() => s.exit()}>回曲库</button>
          {#if s.edits.marks.length}<button class="subtle" onclick={() => s.push('marks')}>
              回看标记 · {s.edits.marks.length}
            </button>{/if}
          <button
            class="primary"
            onclick={() => s.show(toNext ?? s.lineup[0], s.lineup, a.audio && !s.prefs.room)}
          >
            {toNext ? '下一首' : '再唱一遍'}
          </button>
        </div>
      </div>
    {/if}
  </div>
</div>
