<script lang="ts">
  import { onMount } from 'svelte';
  import type { Item, Library } from './storage.js';
  let { item, db, big = false }: { item: Item; db: Library; big?: boolean } = $props();
  let uri = $state('');
  let failed = $state(false);
  let box: HTMLSpanElement;
  let visible = $state(false);
  onMount(() => {
    if (big || !('IntersectionObserver' in window)) {
      visible = true;
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        visible = !!entries[0]?.isIntersecting;
      },
      { rootMargin: '240px 0px' },
    );
    observer.observe(box);
    return () => observer.disconnect();
  });
  $effect(() => {
    const track = item;
    let disposed = false;
    let src = '';
    uri = '';
    failed = false;
    if (visible && track.manifest.files.cover) {
      db.url(track, 'cover')
        .then((u) => {
          if (disposed) {
            if (u.startsWith('blob:')) URL.revokeObjectURL(u);
            return;
          }
          uri = src = u;
        })
        .catch(() => {
          if (!disposed) failed = true;
        });
    }
    return () => {
      disposed = true;
      if (src.startsWith('blob:')) URL.revokeObjectURL(src);
    };
  });
</script>

<span bind:this={box} class={['album', { big }]} style:--photo={item.manifest.song.color ?? 'var(--cover)'}>
  {#if uri && !failed}<img
      src={uri}
      alt=""
      decoding="async"
      loading={big ? 'eager' : 'lazy'}
      onerror={() => (failed = true)}
    />
  {:else}<strong>{[...item.manifest.song.title][0]}</strong>{/if}
</span>

<style>
  .album {
    position: relative;
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    flex: none;
    overflow: hidden;
    background:
      radial-gradient(at 85% 5%, #fbdc9ea6, transparent 47%), linear-gradient(143deg, var(--photo), #180d32);
    isolation: isolate;
    color: white;
  }
  .album:before {
    content: '';
    position: absolute;
    top: -45%;
    right: -45%;
    bottom: -45%;
    left: -45%;
    border-radius: 50%;
    background: repeating-radial-gradient(circle, #ffffff20 0 1px, transparent 1px 6px);
    transform: translate(34%, -12%);
    z-index: -1;
  }
  strong {
    font: italic 900 24px/1 system-ui;
    letter-spacing: -0.06em;
    transform: rotate(-8deg);
  }
  .big strong {
    font-size: 7rem;
  }
  img {
    display: block;
    width: 100%;
    height: 100%;
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    left: 0;
    object-fit: cover;
  }
</style>
