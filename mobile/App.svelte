<script lang="ts">
  import { onMount } from 'svelte';
  import { Session } from './session.svelte.js';
  import Library from './Library.svelte';
  import Stage from './Stage.svelte';
  import Drawer from './Drawer.svelte';
  import Brand from './Brand.svelte';
  const s = new Session();
  onMount(() => {
    void s.boot();
    return () => s.dispose();
  });
</script>

<div class="shell" data-theme={s.theme}>
  <div class="main-space" inert={!!s.panel || !!s.busy}>
    {#if s.failure}
      <div class="waiting">
        <Brand />
        <p>曲库暂时没有打开</p>
        <small>{s.failure}</small><button class="primary" onclick={() => location.reload()}>
          重新加载
        </button>
      </div>
    {:else if !s.ready}
      <div class="waiting">
        <Brand />
        <div class="loader"></div>
      </div>
    {:else if s.active && s.current}
      {#key s.active}<Stage {s} player={s.active} />{/key}
    {:else}
      <Library {s} />
    {/if}
  </div>
  {#if s.panel}
    {#key s.generation}<Drawer {s} panel={s.panel} />{/key}
  {/if}
  {#if s.message && !s.busy}<div class="toast" role="status">{s.message}</div>{/if}
  {#if s.busy}<div class="busy" role="status">
      <div class="loader"></div>
      {s.busy}
    </div>{/if}
</div>
