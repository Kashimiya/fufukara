<script lang="ts">
  import { onMount } from 'svelte';
  import { notices } from './port.js';
  import { itemId, people, langName, themeNames, type Session, type Panel } from './session.svelte.js';
  import { THEMES, stamp, type Theme } from '../shared/model.js';
  import { unitsText, type Mode } from '../shared/clock.js';
  import { correctedLine } from '../shared/changes.js';
  import Icon from './Icon.svelte';
  import Cover from './Cover.svelte';
  import Editor from './Editor.svelte';
  import Display from './Display.svelte';
  let { s, panel }: { s: Session; panel: Panel } = $props();
  const p = $derived(s.prefs),
    sel = $derived(s.selection),
    a = $derived(s.active);
  const titles: Record<Panel, string> = {
    themes: '选择舞台',
    settings: '设置',
    song: '歌曲',
    list: '加入歌单',
    newlist: '新建歌单',
    delete: '移除歌曲',
    imported: '导入结果',
    mode: '演唱模式',
    lyrics: '跳到歌词',
    queue: '本轮歌单',
    display: '歌词显示',
    edit: '微调这句',
    restore: '合并修正备份',
    marks: '已标记',
    removeList: '移除歌单',
    info: '关于 fufukara',
  };
  const descriptions: Record<Theme, string> = {
    bay: '电车 · 暮色 · 海湾',
    press: '霓虹印刷 · 镭射唱片',
    deck: '金属按键 · 荧光屏',
    aqua: '浮光 · 气泡 · 深蓝',
    midnight: '霓虹雨巷 · 午夜橱窗',
  };
  const modes: [Mode, string, string, string][] = [
    ['room', '包房跟唱', '手机静音，唱到哪句就从哪句开始', 'mic'],
    ['manual', '手动翻句', '不跟时钟，点一下换到下一句', 'lyric'],
    ['original', '原唱', '跟随设备上的原唱音轨', 'room'],
    ['instrumental', '伴奏', '只播放伴奏音轨', 'eq'],
  ];
  const label = $derived(a?.pack.manifest.files.original?.origin === 'guide' ? '节拍引导' : '原唱');
  const lineOptions = $derived(
    a?.pack.lines.map((v, i) => ({ ...v, index: i })).filter((l) => l.section) || [],
  );
  let license = $state('');
  let sheet: HTMLElement;
  let field = $state<HTMLInputElement>();
  const activeMode = $derived(a?.mode ?? (p.room ? (p.manual ? 'manual' : 'room') : 'original'));
  function lineJump(i: number) {
    s.clear();
    if (a) void a.jump(i, !a.manual);
  }
  async function switchMode(m: Mode) {
    if (!a) {
      if (await s.pref({ room: m === 'manual' || m === 'room', manual: m === 'manual' })) s.pop();
      return;
    }
    if (m === 'original' || m === 'instrumental') await s.changeAudio(m);
    else await a.setMode(m);
    if (!a.problem) s.pop();
  }
  async function theme(value: Theme) {
    if (s.current) await s.update(s.current, { theme: value });
    else await s.pref({ theme: value, follow: false });
  }
  onMount(() => {
    const active = document.activeElement;
    if (field) field.focus();
    else sheet.focus({ preventScroll: true });
    if (panel === 'lyrics' || panel === 'queue')
      sheet.querySelector('.playing')?.scrollIntoView({ block: 'center' });
    return () => {
      if (active instanceof HTMLElement && active.isConnected) active.focus({ preventScroll: true });
    };
  });
  function trap(e: KeyboardEvent) {
    if (e.key !== 'Tab') return;
    const all = Array.from(sheet.querySelectorAll<HTMLElement>('button:not(:disabled),input'));
    if (!all.length) return;
    const n = all.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey && n <= 0) {
      e.preventDefault();
      all[all.length - 1]?.focus();
    } else if (!e.shiftKey && (n === all.length - 1 || n < 0)) {
      e.preventDefault();
      all[0].focus();
    }
  }
</script>

<svelte:window onkeydown={trap} />
<div class="scrim">
  <button class="dimmer" aria-label="返回上一层" onclick={() => s.pop()}></button>
  <div
    class={['drawer', { wide: panel === 'edit' || panel === 'themes' || panel === 'lyrics' }]}
    role="dialog"
    aria-modal="true"
    aria-label={titles[panel]}
    tabindex="-1"
    data-panel={panel}
    bind:this={sheet}
  >
    <div class="drawer-head">
      {#if s.panels.length > 1}<button class="icon" aria-label="返回" onclick={() => s.pop()}>
          <Icon name="back" />
        </button>{/if}
      <h2>{titles[panel]}</h2>
      <button class="icon" aria-label="关闭面板" onclick={() => s.pop()}>
        <Icon name="close" size={19} />
      </button>
    </div>
    <div class="drawer-scroll">
      {#if panel === 'song' && sel}
        {const song = $derived(sel.manifest.song)}
        <div class="meta-card">
          <span class="cover"><Cover item={sel} db={s.db} /></span>
          <div>
            <h3>{song.title}</h3>
            <p>{people(sel)}</p>
            <small>
              {[
                song.edition,
                langName(sel),
                song.timing === 'word' ? '逐字' : song.timing === 'line' ? '逐行' : '手翻',
                song.timing === 'manual' ? '' : stamp(song.duration),
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
          </div>
        </div>
        <div class="trio menu-action">
          <button class="subtle" onclick={() => void s.show(song.id)}>
            <Icon name="play" size={17} />开唱
          </button>
          <button
            class="subtle"
            aria-pressed={sel.favorite}
            onclick={() => sel && s.update(sel, { favorite: !sel.favorite })}
          >
            <Icon name="heart" solid={sel.favorite} size={17} />{sel.favorite ? '已收藏' : '收藏'}
          </button>
          <button
            class="subtle"
            aria-pressed={p.queue.includes(song.id)}
            onclick={() => s.toggleQueue(song.id)}
          >
            <Icon name="addList" size={17} />{p.queue.includes(song.id) ? '移出今晚' : '加入今晚'}
          </button>
        </div>
        <button class="choice" onclick={() => s.push('list')}>
          <Icon name="list" /><span>加入歌单</span><Icon name="right" size={16} />
        </button>
        <button
          class="choice"
          onclick={() => {
            s.query = song.artists[0];
            s.search = true;
            s.clear();
          }}
        >
          <Icon name="search" /><span>找这位歌手的歌</span>
        </button>
        {#if sel.marks}
          <button
            class="choice"
            onclick={async () => {
              await s.show(song.id);
              if (s.active) s.push('marks');
            }}
          >
            <Icon name="flag" /><span>回看标记 · {sel.marks}</span>
          </button>
        {/if}
        <div class="song-stats">
          {#if song.album}<span>{song.album}</span>{/if}
          <span>修订 {song.revision} · 唱完 {sel.plays} 次 · 已修改 {sel.edits} 处</span>
          <span>
            {[
              sel.manifest.files.original
                ? sel.manifest.files.original.origin === 'guide'
                  ? '节拍引导'
                  : '原唱'
                : '',
              sel.manifest.files.instrumental
                ? sel.manifest.files.instrumental.origin === 'separated'
                  ? '分离伴奏'
                  : '伴奏'
                : '',
              sel.manifest.files.stage ? '语境动效' : '',
            ]
              .filter(Boolean)
              .join(' / ') || '纯提词'}
          </span>
        </div>
        <button class="choice danger" onclick={() => s.push('delete')}>
          <Icon name="trash" size={19} /><span>从本机移除</span>
        </button>
      {:else if panel === 'delete' && sel}
        <div class="stack">
          <p>移除《{sel.manifest.song.title}》及本机保存的歌词、音频、标记和手改？原始歌曲包保留。</p>
          <div class="pair">
            <button class="subtle" onclick={() => s.pop()}>取消</button><button
              class="critical"
              onclick={() => sel && s.remove(sel)}
            >
              确认移除
            </button>
          </div>
        </div>
      {:else if panel === 'list' && sel}
        {#each p.lists as l (l.id)}
          {const included = $derived(l.ids.includes(itemId(sel)))}
          <button class="choice" aria-pressed={included} onclick={() => s.toggleList(l.id)}>
            <Icon name="list" /><span>{l.name}<small>{l.ids.length} 首</small></span><Icon
              name={included ? 'ok' : 'add'}
            />
          </button>
        {/each}
        <button class="choice" onclick={() => s.createList(true)}>
          <Icon name="add" /><span>新建歌单</span>
        </button>
      {:else if panel === 'newlist'}
        <form
          class="stack"
          onsubmit={(e) => {
            e.preventDefault();
            void s.saveList();
          }}
        >
          <label class="input-label">
            歌单名称<input
              bind:this={field}
              bind:value={s.setName}
              maxlength="48"
              placeholder="例如，东京末班车"
            />
          </label>
          <button class="primary" type="submit" disabled={!s.setName.trim()}>创建歌单</button>
        </form>
      {:else if panel === 'removeList'}
        <div class="stack">
          <p>移除歌单「{p.lists.find((l) => l.id === s.listTarget)?.name}」？曲库里的歌曲会保留。</p>
          <div class="pair">
            <button class="subtle" onclick={() => s.pop()}>取消</button><button
              class="critical"
              onclick={() => s.deleteList()}
            >
              移除歌单
            </button>
          </div>
        </div>
      {:else if panel === 'themes'}
        <div class="themes">
          {#each THEMES as name}
            <button class="theme" aria-pressed={s.theme === name} onclick={() => theme(name)}>
              <span class={'swatch sw-' + name}><i></i><b></b></span>
              <span>{themeNames[name]}<small>{descriptions[name]}</small></span>
              {#if s.theme === name}<Icon name="ok" size={18} />{/if}
            </button>
          {/each}
        </div>
        {#if s.current}
          <div class="pair themeline">
            <button class="subtle" onclick={() => s.current && s.update(s.current, { theme: undefined })}>
              跟随全局
            </button><button class="primary" onclick={() => s.pop()}>就用这一套</button>
          </div>
        {:else}
          <button
            class="toggle"
            role="switch"
            aria-checked={p.follow}
            onclick={() => s.pref({ follow: !p.follow })}
          >
            <span>采用歌曲推荐舞台<small>手动选过的单曲舞台优先</small></span><i></i>
          </button>
        {/if}
        <div class="row-between fx-options">
          <span>演唱动效</span>
          <div class="chips">
            {#each [[0, '关闭'], [0.45, '轻柔'], [1, '全开']] as v}
              <button
                class="chip"
                aria-pressed={p.power === v[0]}
                onclick={() => s.pref({ power: Number(v[0]) })}
              >
                {v[1]}
              </button>
            {/each}
          </div>
        </div>
      {:else if panel === 'settings'}
        <div class="cap">演唱</div>
        <button class="choice" onclick={() => s.push('mode')}>
          <Icon name="mic" /><span>默认模式</span><small>
            {p.room ? (p.manual ? '手动' : '包房') : '练习'}
          </small><Icon name="right" size={17} />
        </button>
        <button class="choice" onclick={() => s.push('display')}>
          <Icon name="layers" /><span>歌词显示</span><Icon name="right" size={17} />
        </button>
        <button class="choice" onclick={() => s.push('themes')}>
          <Icon name="stage" /><span>舞台和动效</span><small>{themeNames[s.theme]}</small><Icon
            name="right"
            size={17}
          />
        </button>
        <button
          class="toggle"
          role="switch"
          aria-checked={p.awake}
          onclick={() => s.pref({ awake: !p.awake })}
        >
          <span>演唱时屏幕常亮</span><i></i>
        </button>
        <div class="cap group">我的数据</div>
        <button class="choice" onclick={() => s.export()}>
          <Icon name="export" /><span>
            导出修正和歌单<small>交给 Skill 或备份，不含媒体和整首歌词</small>
          </span>
        </button>
        <button class="choice" onclick={() => s.askRestore()}>
          <Icon name="import" /><span>恢复修正备份</span>
        </button>
        <button class="choice" onclick={() => s.demos()}>
          <Icon name="reset" /><span>恢复内置示例</span>
        </button>
        <button class="choice" onclick={() => s.push('info')}>
          <Icon name="info" /><span>关于 fufukara</span><small>0.2.0</small>
        </button>
      {:else if panel === 'info'}
        <div class="stack">
          <h3>fufukara</h3>
          <p class="hint">
            个人日韩语演唱助手 · 0.2.0<br />歌曲、标记和修正保存在此设备。换机前请保留原始歌曲包并导出修正。
          </p>
          <p class="hint">
            两个内置作品是原创节拍练习，曲目与艺名为示例。引导轨在每个入音处加了节拍提示，伴奏轨为纯器乐。封面与器乐由
            OpenAI ImageGen 和 Sound 生成。
          </p>
          <p class="hint">GPL-3.0-only · Svelte / fflate / esm-env 等开源组件的许可随源码及安装包提供。</p>
          <button
            class="subtle"
            onclick={async () => {
              try {
                license = license ? '' : await notices();
              } catch {
                s.tell('请查看源码包中的 LICENSE');
              }
            }}
          >
            {license ? '收起许可文本' : '查看开源许可'}
          </button>
          {#if license}<pre
              style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;user-select:text">{license}</pre>{/if}
        </div>
      {:else if panel === 'mode'}
        {#each modes as opt}
          {const media = $derived(opt[0] === 'original' || opt[0] === 'instrumental')}
          {#if a ? !media || a.pack.manifest.files[opt[0] as 'original' | 'instrumental'] : opt[0] !== 'instrumental'}
            <button
              class={['choice', { chosen: activeMode === opt[0] }]}
              aria-pressed={activeMode === opt[0]}
              disabled={!!a && a.pack.manifest.song.timing === 'manual' && opt[0] !== 'manual'}
              onclick={() => switchMode(opt[0])}
            >
              <Icon name={opt[3]} /><span>
                {opt[0] === 'original' ? (a ? label : '在家练习') : opt[1]}
                <small>
                  {opt[0] === 'original'
                    ? a
                      ? label === '节拍引导'
                        ? '每个入音处附带节拍提示'
                        : opt[2]
                      : '播放本地音轨，可随时切换原唱与伴奏'
                    : opt[2]}
                </small>
              </span>
              {#if activeMode === opt[0]}<Icon name="ok" />{/if}
            </button>
          {/if}
        {/each}
        {#if a}
          {#if !a.manual}
            <div class="cap group">歌词校时 {a.audio ? '· 练习' : '· 仅本次包房'}</div>
            <div class="adjustment">
              <button class="subtle" onclick={() => a?.nudge(-100)}>晚 0.1 秒</button>
              <b>{a.audio ? (a.practiceOffset / 1000).toFixed(1) + ' s' : stamp(a.time)}</b><button
                class="subtle"
                onclick={() => a?.nudge(100)}
              >
                早 0.1 秒
              </button>
            </div>
            {#if a.audio}
              <div class="pair">
                <button class="subtle" onclick={() => a && a.nudge(-a.practiceOffset)}>归零</button>
                <button
                  class="primary"
                  onclick={async () => {
                    if (s.current && a && (await s.update(s.current, { practiceOffset: a.practiceOffset })))
                      s.tell('已保存本曲偏移');
                  }}
                >
                  记住偏移
                </button>
              </div>
            {/if}
          {/if}
          <button
            class="toggle"
            role="switch"
            aria-checked={p.awake}
            onclick={() => s.pref({ awake: !p.awake })}
          >
            <span>演唱时常亮</span><i></i>
          </button>
          {#if a.problem}<p class="hint danger">{a.problem}</p>{/if}
        {/if}
      {:else if panel === 'lyrics' && a}
        {#if lineOptions.length}
          <div class="chips chapters">
            {#each lineOptions as line}<button class="chip" onclick={() => lineJump(line.index)}>
                {line.section}
              </button>{/each}
          </div>
        {/if}
        {#each a.pack.lines as line, i}
          <button class={['choice songline', { playing: i === a.index }]} onclick={() => lineJump(i)}>
            <small>{a.manual ? i + 1 : stamp(line.at)}</small><span>
              {unitsText(correctedLine(line, s.edits))}<small>{line.text}</small>
            </span>
            {#if s.edits.marks.some((m) => m.line === line.id)}<Icon name="flag" solid size={16} />{/if}
          </button>
        {/each}
      {:else if panel === 'queue' && a}
        {#each s.lookup(s.lineup) as item}
          <button
            class={['choice', { playing: itemId(item) === s.currentId }]}
            onclick={() =>
              itemId(item) === s.currentId ? s.pop() : s.show(itemId(item), s.lineup, a?.running)}
          >
            <span class="thumb"><Cover {item} db={s.db} /></span><span>
              {item.manifest.song.title}<small>{people(item)}</small>
            </span>
            {#if itemId(item) === s.currentId}<Icon name="eq" />{/if}
          </button>
        {/each}
      {:else if panel === 'marks' && a}
        {#each s.edits.marks as m}
          {const idx = $derived(a.pack.lines.findIndex((l) => l.id === m.line))}
          <button class="choice" disabled={idx < 0} onclick={() => s.edit(idx)}>
            <Icon name="flag" size={17} /><span>
              {m.original}<small>{m.note || '点此修改'}</small>
            </span><Icon name="edit" size={16} />
          </button>
        {:else}<p class="hint">唱到不顺的地方，点旗子留个记号。</p>{/each}
      {:else if panel === 'display'}
        <Display {s} />
      {:else if panel === 'edit' && a}
        <Editor {s} />
      {:else if panel === 'restore'}
        <div class="stack">
          <p>合并手改、标记、收藏、今晚队列和歌单。同一位置以当前设备的修改为准。先前导入的音轨会保留。</p>
          <div class="pair">
            <button class="subtle" onclick={() => s.pop()}>取消</button><button
              class="primary"
              onclick={() => s.restore()}
            >
              确认合并
            </button>
          </div>
        </div>
      {:else if panel === 'imported'}
        {#each s.results as r}
          <div class={['choice', { danger: !r.ok }]}>
            <Icon name={r.ok ? 'ok' : 'info'} /><span>{r.name}<small>{r.status}</small></span>
          </div>
        {/each}
        <button class="primary full" onclick={() => s.pop()}>回到曲库</button>
      {/if}
    </div>
  </div>
</div>
