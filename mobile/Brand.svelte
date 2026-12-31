<script lang="ts">
  import { bundled } from './port.js';
</script>

<span class="brand">
  <img src={bundled('/singer.webp')} width="46" height="46" alt="" draggable="false" />
  <span class="name">fufu<span>kara</span></span>
</span>

<style>
  @font-face {
    font-family: 'Nunito Karaoke';
    src: url('/nunito.woff2') format('woff2');
    font-weight: 900;
    font-display: swap;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    color: var(--fg);
    user-select: none;
    font:
      900 26px/1.1 'Nunito Karaoke',
      system-ui,
      sans-serif;
    letter-spacing: -0.058em;
  }
  .brand img {
    display: block;
    flex: none;
    width: 1.8em;
    height: 1.8em;
    object-fit: contain;
    margin-right: 0.25em;
  }
  .brand .name {
    display: block;
    transform: translateY(0.03em);
  }
  .name span {
    color: var(--accent);
  }
</style>
