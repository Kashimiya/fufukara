<script module lang="ts">
  const d: Record<string, string> = {
    search: 'M16.5 16.5 21 21 M18 10.4a7.6 7.6 0 1 1-15.2 0a7.6 7.6 0 1 1 15.2 0',
    settings:
      'M3 7h5m4 0h9M3 17h9m4 0h5M12 7a2.2 2.2 0 1 1-4.4 0a2.2 2.2 0 1 1 4.4 0M16.4 17a2.2 2.2 0 1 1-4.4 0a2.2 2.2 0 1 1 4.4 0',
    play: 'M7 4.5v15l12-7.5z',
    pause: 'M6.5 5H10v14H6.5zM14 5h3.5v14H14z',
    next: 'M18.5 5v14M5 5l10 7-10 7z',
    prev: 'M5.5 5v14M19 5 9 12l10 7z',
    add: 'M12 4v16M4 12h16',
    close: 'M5 5l14 14M5 19 19 5',
    ok: 'm4 12 5.5 5.5L20 6.5',
    back: 'm15 5-7 7 7 7',
    right: 'm9 5 7 7-7 7',
    down: 'm5 9 7 7 7-7',
    up: 'm5 15 7-7 7 7',
    heart: 'M12 20.5 3.7 12C-.8 6.3 6.4.8 11 5.5l1 1 1-1c4.6-4.7 11.8.8 7.3 6.5z',
    more: 'M4 12h.01M12 12h.01M20 12h.01',
    song: 'M9 17V5l11-2v12M9 9l11-2M9 17c0 4-7 5-7 1s7-5 7-1M20 15c0 4-7 5-7 1s7-5 7-1',
    room: 'M6 13a5 5 0 0 1 12 0v2M3 14a9 9 0 0 1 18 0M3 14h3v5H5a2 2 0 0 1-2-2zM21 14h-3v5h1a2 2 0 0 0 2-2z',
    mic: 'm11 6-2 5a3.6 3.6 0 1 0 6.7 2.6l2-5A3.6 3.6 0 0 0 11 6ZM6 10a7 7 0 0 0 13.1 5M10 18 8.5 22M5 21l6 2',
    layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
    queue: 'M3 5h17M3 11h10M3 17h7M16 12v9l6-4.5z',
    list: 'M3 6h13M3 12h9M3 18h8M16 15v-5l5-1v5M16 15c0 3-4 3-4 1s4-2 4-1M21 14c0 3-4 3-4 1s4-2 4-1',
    stage: 'M11.5 2 14 9.5 21.5 12 14 14.5 11.5 22 9 14.5 1.5 12 9 9.5zM19 2v5m-2.5-2.5h5',
    addList: 'M3 5h17M3 11h9M3 17h7M17 12v9M12.5 16.5h9',
    import: 'M12 3v12m-5-5 5 5 5-5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3',
    export: 'M12 15V3l-5 5m5-5 5 5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3',
    flag: 'M5 21V4m0 1c6-5 9 4 15-1v11c-6 5-9-4-15 1',
    trash: 'M3 6h18M9 6V3h6v3M5 7l1 14h12l1-14M10 10v7m4-7v7',
    switch: 'M3 8h17l-4-4M21 16H4l4 4',
    cue: 'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5M9 8l7 4-7 4z',
    loop: 'M4 10V8a2 2 0 0 1 2-2h14L16 2M20 14v2a2 2 0 0 1-2 2H4l4 4',
    lyric: 'M4 5h16M4 12h16M4 19h10',
    eq: 'M4 10v4M8 6v12M12 3v18M16 8v8M20 10v4',
    sort: 'M4 6h10M4 12h7M4 18h4M18 5v14m-3-3 3 3 3-3',
    edit: 'm5 14 10-10 5 5-10 10-6 1zM12 7l5 5',
    info: 'M12 11v6m0-10v.5M21.5 12a9.5 9.5 0 1 1-19 0a9.5 9.5 0 1 1 19 0',
    clock: 'M12 6v6l4 2M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0',
    eye: 'M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
    low: 'M4 12h16',
    reset: 'M4 10a8.5 8.5 0 1 1 1 7M4 4v6h6',
    disk: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M14 12a2 2 0 1 1-4 0a2 2 0 1 1 4 0M7 12q1-4 5-5',
  };
</script>

<script lang="ts">
  let { name, size = 21, solid = false }: { name: string; size?: number; solid?: boolean } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill={solid || ['play', 'pause', 'prev', 'next'].includes(name) ? 'currentColor' : 'none'}
  aria-hidden="true"
  stroke="currentColor"
  stroke-width={name === 'more' ? 3.6 : 1.85}
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d={d[name]} />
</svg>
