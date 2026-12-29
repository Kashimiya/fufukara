<script lang="ts">
  import { type Session, itemId, people, langName, themeNames } from './session.svelte.js';
  import type { Item } from './storage.js';
  import Icon from './Icon.svelte';
  import Brand from './Brand.svelte';
  import Cover from './Cover.svelte';
  let { s }: { s: Session } = $props();
  const visible = $derived(s.visible);
  const currentList = $derived(s.prefs.lists.find((v) => v.id === s.prefs.tab));
  const ordered = $derived(!!currentList || s.prefs.tab === 'tonight');
  const recent = $derived([...visible].sort((a, b) => b.last - a.last)[0]);
  const lead = $derived(ordered ? visible[0] : recent);
  const hero = $derived(!!lead && !s.search && !s.playlistView);
  const categories = [
    ['all', '曲库'],
    ['tonight', '今晚'],
    ['loved', '收藏'],
    ['recent', '最近'],
  ];
  function clickSong(item: Item) {
    const queue = ordered ? visible.map(itemId).slice(visible.indexOf(item)) : [itemId(item)];
    void s.show(itemId(item), queue);
  }
  let holding: ReturnType<typeof setTimeout>;
  let menuShown = false;
  let touch = { x: 0, y: 0 };
  function hold(e: PointerEvent, item: Item) {
    clearTimeout(holding);
    menuShown = false;
    touch = { x: e.clientX, y: e.clientY };
    holding = setTimeout(() => {
      s.menu(item);
      menuShown = true;
    }, 490);
  }
  function move(e: PointerEvent) {
    if (Math.abs(e.clientX - touch.x) + Math.abs(e.clientY - touch.y) > 12) clearTimeout(holding);
  }
  function end() {
    clearTimeout(holding);
  }
  let searchInput = $state<HTMLInputElement>();
  $effect(() => {
    if (s.search) searchInput?.focus();
  });
  let wrap: HTMLElement;
  $effect(() => {
    void s.prefs.tab;
    void s.playlistView;
    void s.search;
    if (wrap) wrap.scrollTop = 0;
  });
  const tabNames: Record<string, string> = { all: '曲库', loved: '收藏', tonight: '今晚', recent: '最近' };
  const visibleTitle = $derived(currentList?.name || tabNames[s.prefs.tab] || '曲库');
</script>

<div class="home">
  <header class="top">
    {#if s.search}
      <div class="searchbar">
        <Icon name="search" size={18} /><input
          autocomplete="off"
          type="search"
          placeholder="歌名、歌手、别名或专辑"
          aria-label="搜索歌曲"
          bind:this={searchInput}
          bind:value={s.query}
        />
      </div>
      <button class="cancel" onclick={() => s.back()}>取消</button>
    {:else}
      <Brand />
      <div class="head-actions">
        <button class="icon" aria-label="搜索" onclick={() => (s.search = true)}>
          <Icon name="search" size={22} />
        </button>
        <button class="icon" aria-label="设置" onclick={() => s.push('settings')}>
          <Icon name="settings" size={22} />
        </button>
      </div>
    {/if}
  </header>
  <div class="home-scroll" bind:this={wrap}>
    {#if hero && lead}
      {const track = $derived(lead.manifest.song)}
      <button class="spotlight" aria-label={'开唱 ' + track.title} onclick={() => clickSong(lead)}>
        <span class="artwork"><Cover db={s.db} item={lead} big /></span>
        <span class="fade"></span>
        <span class="bigdisc"></span><span class="shine"></span>
        <span class="hero-copy">
          <span class="overline"><i></i>{ordered ? '下一首' : lead.last ? '接着唱' : '今日首唱'}</span>
          <strong>{track.title}</strong>
          <span class="hero-artist">{people(lead)}</span>
          <span class="start"><Icon name="play" size={15} />开唱</span>
        </span>
        <span class="hero-bits" aria-hidden="true">
          {#each Array(18) as _, i}<i style:height={5 + ((i * 7) % 13) + 'px'}></i>{/each}
        </span>
      </button>
    {/if}
    {#if !s.search}
      <div class="tabs" aria-label="曲库范围" role="group">
        {#each categories as tab}
          <button aria-pressed={!s.playlistView && s.prefs.tab === tab[0]} onclick={() => s.tab(tab[0])}>
            {tab[1]}{#if tab[0] === 'tonight' && s.prefs.queue.length}<sup>{s.prefs.queue.length}</sup>{/if}
          </button>
        {/each}
        <button aria-pressed={s.playlistView || !!currentList} onclick={() => (s.playlistView = true)}>
          歌单
        </button>
      </div>
    {/if}
    {#if s.playlistView && !s.search}
      <div class="library-meta">
        <span>{s.prefs.lists.length} 张歌单</span>
        <button onclick={() => s.createList(false)}><Icon name="add" size={17} />新建歌单</button>
      </div>
      {#each s.prefs.lists as list (list.id)}
        {const first = $derived(s.lookup(list.ids)[0])}
        <div class="track">
          <button class="open-row" onclick={() => s.tab(list.id)}>
            <span class="cover">
              {#if first}<Cover item={first} db={s.db} />{:else}<Icon name="list" />{/if}
            </span>
            <span class="track-copy"><strong>{list.name}</strong><small>{list.ids.length} 首</small></span>
          </button>
          <button
            class="icon faint"
            aria-label={'移除歌单 ' + list.name}
            onclick={() => {
              s.listTarget = list.id;
              s.push('removeList');
            }}
          >
            <Icon name="trash" size={18} />
          </button>
        </div>
      {:else}
        <div class="empty">
          <Icon name="list" size={36} />
          <h2>给喜欢的歌分个组</h2>
          <p>长按曲目，随时加入歌单。</p>
        </div>
      {/each}
    {:else}
      <div class="library-meta">
        {#if currentList && !s.search}<button class="name" onclick={() => (s.playlistView = true)}>
            <Icon name="back" size={16} />{visibleTitle} · {visible.length}
          </button>
        {:else}<span>
            {s.search ? '找到 ' : ''}{visible.length} 首{ordered && !s.search ? ' · 按添加顺序' : ''}
          </span>{/if}
        {#if ordered && !s.search && visible.length}
          <button onclick={() => void s.show(itemId(visible[0]), visible.map(itemId))}>
            <Icon name="play" size={14} />按顺序唱
          </button>
        {:else if !s.search && s.prefs.tab !== 'recent' && visible.length}
          <button
            aria-label="切换排序"
            onclick={() =>
              void s.pref({
                order: ({ new: 'title', title: 'played', played: 'new' } as const)[s.prefs.order],
              })}
          >
            <Icon name="sort" size={16} />{{ new: '最近加入', title: '按歌名', played: '常唱优先' }[
              s.prefs.order
            ]}
          </button>
        {/if}
      </div>
      <div class="tracks">
        {#each visible as item, k (itemId(item))}
          {const t = $derived(item.manifest.song)}
          {const files = $derived(item.manifest.files)}
          <div class="track">
            <button
              class="open-row"
              aria-label={'唱 ' + t.title}
              onpointerdown={(e) => hold(e, item)}
              onpointercancel={end}
              onpointerup={end}
              onpointermove={move}
              oncontextmenu={(e) => {
                e.preventDefault();
                end();
                s.menu(item);
                menuShown = true;
              }}
              onclick={() => {
                if (!menuShown) clickSong(item);
                menuShown = false;
              }}
            >
              <span class="cover"><Cover db={s.db} {item} /></span>
              <span class="track-copy">
                <strong>{t.title}</strong>
                <small>
                  <span>{people(item)}</span><i>·</i>{langName(item)}{#if item.marks}<i class="marker">
                      <Icon name="flag" solid size={12} />{item.marks}
                    </i>{/if}
                </small>
              </span>
            </button>
            {#if ordered && !s.search}
              <button
                class="icon faint"
                disabled={k === 0}
                aria-label={'上移 ' + t.title}
                onclick={() => s.move(t.id, -1)}
              >
                <Icon name="up" size={18} />
              </button>
            {:else}
              <span class="mini-label">
                {files.original && files.instrumental
                  ? '双轨'
                  : files.original || files.instrumental
                    ? '单轨'
                    : '提词'}
              </span>
              <button
                class={['icon faint queue-pick', { chosen: s.prefs.queue.includes(t.id) }]}
                aria-pressed={s.prefs.queue.includes(t.id)}
                aria-label={(s.prefs.queue.includes(t.id) ? '移出今晚 ' : '加入今晚 ') + t.title}
                onclick={() => s.toggleQueue(t.id)}
              >
                <Icon name={s.prefs.queue.includes(t.id) ? 'ok' : 'addList'} size={20} />
              </button>
            {/if}
            <button class="icon more" aria-label={'更多 ' + t.title} onclick={() => s.menu(item)}>
              <Icon name="more" size={19} />
            </button>
          </div>
        {:else}
          <div class="empty">
            <Icon name={s.search ? 'search' : s.prefs.tab === 'loved' ? 'heart' : 'disk'} size={42} />
            <h2>
              {s.search
                ? '没有匹配的歌曲'
                : s.prefs.tab === 'all'
                  ? '给今晚挑一首歌'
                  : s.prefs.tab === 'tonight'
                    ? '今晚先唱哪首？'
                    : s.prefs.tab === 'recent'
                      ? '唱过的歌会出现在这里'
                      : s.prefs.tab === 'loved'
                        ? '还没有收藏'
                        : '这个歌单还空着'}
            </h2>
            <p>
              {s.search
                ? '试试歌手名或另一种拼法。'
                : s.prefs.tab === 'all'
                  ? '从手机选择 .ktvpkg 歌曲包。'
                  : s.prefs.tab === 'tonight'
                    ? '在曲库点歌名旁的加号，排好演唱顺序。'
                    : '回到曲库，长按歌曲查看更多操作。'}
            </p>
            {#if !s.search && s.prefs.tab !== 'all'}<button class="subtle" onclick={() => s.tab('all')}>
                去曲库
              </button>{/if}
          </div>
        {/each}
      </div>
    {/if}
  </div>
  {#if !s.search}
    <footer class="dock">
      <button class="small-action" aria-label="切换包房或练习" onclick={() => s.push('mode')}>
        <Icon name={s.prefs.room ? 'mic' : 'room'} />{s.prefs.room ? '包房' : '练习'}
      </button>
      <button class="primary" onclick={() => s.pick()}><Icon name="import" size={20} />导入歌曲包</button>
      <button
        class="small-action"
        aria-label={'舞台 · ' + themeNames[s.prefs.theme]}
        onclick={() => s.push('themes')}
      >
        <Icon name="stage" />舞台
      </button>
    </footer>
  {/if}
</div>
