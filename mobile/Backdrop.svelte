<script lang="ts">
  import { onMount } from 'svelte';
  import type { EventCue, Theme } from '../shared/model.js';
  import { bundled } from './port.js';
  import { Painter } from './effects.js';
  let {
    theme,
    events,
    time,
    power,
    running,
  }: { theme: Theme; events: EventCue[]; time: number; power: number; running: boolean } = $props();
  let canvas: HTMLCanvasElement;
  let art = $state.raw<Painter>();
  let decor: HTMLDivElement;
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  let calm = $state(media.matches);
  onMount(() => {
    const change = () => (calm = media.matches);
    media.addEventListener('change', change);
    const painter = new Painter(canvas);
    art = painter;
    return () => {
      media.removeEventListener('change', change);
      painter.dispose();
    };
  });
  $effect(() => {
    const strength = calm ? 0 : power;
    if (art && decor) {
      art.draw(theme, events, time, strength, running);
      if ((theme === 'deck' || theme === 'press' || theme === 'aqua') && strength) {
        decor.style.setProperty('--gear', String(time / 15000) + 'turn');
        if (theme === 'aqua') decor.style.setProperty('--drift', -time / 1000 + 's');
      }
    }
  });
</script>

<div class="backdrop" aria-hidden="true" bind:this={decor}>
  {#if theme === 'bay'}
    <div class="coast"></div>
  {:else if theme === 'press'}
    <div class="halftone"></div>
    <div class="ink">CUE!</div>
    <div class="record">
      <div class="cd">
        <div class="cd-type">FUFUKARA　 ★　 STAGE CUT　 /　 02</div>
        <div class="cd-hole"></div>
      </div>
    </div>
    <img class="metal-star" src={bundled('/chrome.svg')} alt="" />
    <span class="air">ON AIR</span>
  {:else if theme === 'deck'}
    <div class="spools">
      <div class="reel"></div>
      <div class="tape-rule"></div>
      <div class="reel"></div>
    </div>
    <i class="fcscrew"></i><i class="fcscrew"></i><i class="fcscrew"></i><i class="fcscrew"></i>
  {:else if theme === 'aqua'}
    <div class="ocean">
      <div class="beam"></div>
      <svg class="aqua-ribbon" viewBox="0 0 1000 480" preserveAspectRatio="none">
        <defs>
          <linearGradient id="glass-wave" x2="0" y2="1">
            <stop stop-color="#eeffff" stop-opacity=".86" /><stop
              offset=".14"
              stop-color="#4cdcf3"
              stop-opacity=".56"
            />
            <stop offset=".31" stop-color="#7af2ff" stop-opacity=".11" /><stop
              offset=".84"
              stop-color="#ffe1fb"
              stop-opacity=".4"
            /><stop offset="1" stop-color="#c7ffe4" stop-opacity=".1" />
          </linearGradient>
          <linearGradient id="glass-leaf" x2=".4" y2="1">
            <stop stop-color="#efff80" /><stop offset=".45" stop-color="#6bf726" /><stop
              offset="1"
              stop-color="#0d9a85"
            />
          </linearGradient>
        </defs>
        <path d="M0 202Q300 550 603 300Q846 86 1000 116V480H0Z" fill="url(#glass-wave)" />
        <path d="M0 313C449 582 706 103 1000 394V480H0Z" fill="url(#glass-wave)" />
        <path
          d="M703 444Q788 287 926 266Q865 392 703 444M727 448Q865 348 1031 369Q908 473 727 448"
          fill="url(#glass-leaf)"
        />
        <path
          d="M703 444Q766 376 908 281M727 448Q863 393 1000 378"
          stroke="#faffd69c"
          stroke-width="3"
          fill="none"
        />
      </svg>
      {#each Array(12) as _, i}
        <div
          class="sphere"
          style:left={74 + ((i * 18) % 29) + '%'}
          style:top={4 + ((i * 37) % 81) + '%'}
          style:width={(i === 0 ? 22 : 1.8 + ((i * 13) % 7)) + 'vw'}
          style:--i={i}
        ></div>
      {/each}
      <div class="fish">
        <svg viewBox="0 0 220 130">
          <defs>
            <linearGradient id="koi-g" x2=".15" y2="1">
              <stop stop-color="#ffe294" /><stop offset=".42" stop-color="#ff9f37" /><stop
                offset=".72"
                stop-color="#ff5c23"
              /><stop offset="1" stop-color="#ef333e" />
            </linearGradient>
          </defs>
          <path
            fill="#ffbf6685"
            stroke="#ffe8c4"
            d="M126 51Q183 21 197 9Q223 47 181 61Q209 71 217 98Q181 114 132 75Z"
          />
          <path fill="#ffcc688c" d="M48 47Q69 18 132 19L107 55 M87 79Q90 124 154 105L128 73Z" />
          <path fill="url(#koi-g)" d="M9 68Q33 14 112 42Q149 62 176 58Q148 72 113 84Q32 115 9 68Z" />
          <path fill="#fff5dc" d="M64 33q15 26-9 64l19-1q30-34 16-61 M117 44l17 8 2 23-19 7q10-24 0-38" />
          <path fill="#fff2d3" opacity=".68" d="M17 53Q50 23 113 45Q54 35 17 53" />
          <path fill="#ffad347a" d="M59 64Q85 56 111 84Q85 118 59 64" />
          <circle cx="32" cy="62" r="10" fill="#ffc441" /><circle
            cx="32"
            cy="62"
            r="7"
            fill="#272c4e"
          /><circle cx="29" cy="60" r="3" fill="white" />
        </svg>
      </div>
    </div>
  {:else}
    <div class="window"></div>
  {/if}
</div>
<canvas class="effects" bind:this={canvas} aria-hidden="true"></canvas>
