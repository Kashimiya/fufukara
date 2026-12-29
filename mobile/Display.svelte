<script lang="ts">
  import { type Session } from './session.svelte.js';
  import type { Display } from './storage.js';
  let { s }: { s: Session } = $props();
  const layers = [
    ['cue', '中文谐音'],
    ['original', '原文'],
    ['roman', '罗马音'],
  ] as const;
  const rows = [
    ['source', '原文', 'original'],
    ['roman', '罗马音', 'roman'],
    ['meaning', '翻译', 'none'],
  ] as const;
  function set(v: Partial<Display>) {
    void s.setDisplay({ ...s.display, ...v });
  }
</script>

<div class="stack">
  <div class="cap">主行</div>
  <div class="trio">
    {#each layers as l}<button
        class="chip"
        aria-pressed={s.display.main === l[0]}
        onclick={() => set({ main: l[0] })}
      >
        {l[1]}
      </button>{/each}
  </div>
  <div class="row-between">
    <span>字号</span>
    <div class="chips">
      {#each [85, 100, 115, 130] as n}<button
          class="chip"
          aria-pressed={s.display.size === n}
          onclick={() => set({ size: n })}
        >
          {n}%
        </button>{/each}
    </div>
  </div>
  <div>
    {#each rows as row}
      {#if s.display.main !== row[2]}
        <button
          role="switch"
          class="toggle"
          aria-checked={s.display[row[0]]}
          onclick={() => set({ [row[0]]: !s.display[row[0]] })}
        >
          <span>同时显示{row[1]}</span><i></i>
        </button>
      {/if}
    {/each}
  </div>
  {#if s.current}
    <div class="pair">
      <button
        class="subtle"
        onclick={async () => {
          if (s.current) await s.update(s.current, { display: undefined });
        }}
      >
        恢复默认
      </button>
      <button
        class="primary"
        onclick={async () => {
          if (await s.setDisplay(s.display, true)) s.tell('已设为默认显示');
        }}
      >
        设为全局默认
      </button>
    </div>
  {/if}
</div>
