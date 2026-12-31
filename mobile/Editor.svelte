<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import type { Session } from './session.svelte.js';
  import { amend, correctedLine, mark, type Changes } from '../shared/changes.js';
  import type { Gap } from '../shared/model.js';
  import { highlight } from '../shared/clock.js';
  import Icon from './Icon.svelte';
  let { s }: { s: Session } = $props();
  const a = untrack(() => s.active!);
  const line = untrack(() => a.pack.lines[s.editIndex]);
  const prior = untrack(() => s.edits);
  let changes = $state.raw<Changes>(prior);
  let idx = $state(Math.max(0, highlight(line, a.time).idx));
  const shown = $derived(correctedLine(line, changes));
  const orig = $derived(line.units[idx]);
  const cur = $derived(shown.units[idx]);
  const options = $derived([...new Set([orig.cue, ...(orig.options ?? []), orig.read])]);
  const edited = $derived(changes.corrections.find((c) => c.line === line.id && c.unit === orig.id));
  const marked = $derived(changes.marks.find((m) => m.line === line.id));
  let draft = $state(untrack(() => shown.units[idx].cue));
  let note = $state(untrack(() => marked?.note ?? ''));
  let submitting = $state(false);
  let field = $state<'cue' | 'note' | undefined>();
  const gaps: { value: Gap; label: string }[] = [
    { value: 'join', label: '连读' },
    { value: 'space', label: '空格' },
    { value: 'breath', label: '换气' },
  ];
  function set(cue: string, gap: Gap = cur.gap ?? 'join', remember = !!edited?.remember) {
    draft = cue;
    changes = amend(changes, {
      line: line.id,
      original: line.text,
      read: orig.read,
      lang: orig.lang ?? a.pack.manifest.song.lang,
      unit: orig.id,
      cue,
      gap,
      remember,
    });
    s.editDirty = true;
  }
  function reset() {
    changes = {
      ...changes,
      corrections: changes.corrections.filter((c) => c.line !== line.id || c.unit !== orig.id),
    };
    draft = orig.cue;
    s.editDirty = true;
  }
  function select(i: number) {
    idx = i;
    draft = shown.units[i].cue;
  }
  function flag() {
    changes = mark(changes, line);
    note = '';
    s.editDirty = true;
  }
  function syncNote() {
    const without = changes.marks.filter((m) => m.line !== line.id);
    changes = { ...changes, marks: [...without, { line: line.id, original: line.text, note }] };
    s.editDirty = true;
  }
  async function submit() {
    if (submitting) return;
    if (!shown.units.some((unit) => unit.cue.trim())) {
      s.tell('请至少保留一个可见的读音');
      return;
    }
    submitting = true;
    if (await s.save(changes)) {
      s.pop(true);
      s.tell('已保存这一句');
    }
    submitting = false;
  }
  onMount(() => {
    document
      .querySelector('.tokens button[aria-pressed=true]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
</script>

{#if s.guard}
  <div class="stack">
    <h3>放弃刚才的改动？</h3>
    <p class="hint">保存后，下次唱这首歌还能看到这些修改。</p>
    <div class="pair">
      <button class="subtle" onclick={() => s.pop(true)}>放弃修改</button><button
        class="primary"
        onclick={() => (s.guard = false)}
      >
        继续编辑
      </button>
    </div>
  </div>
{:else}
  <div class="editor" data-field={field}>
    <div class="edit-left">
      <div class="row">
        <strong class="original">{line.text}</strong><button
          class={['icon', { on: !!marked }]}
          aria-label={marked ? '移除标记' : '交给 AI 回看'}
          onclick={flag}
        >
          <Icon name="flag" solid={!!marked} size={19} />
        </button>
      </div>
      <div class="tokens">
        {#each shown.units as u, i}
          <button
            class={{ afterGap: u.gap === 'space', afterBreath: u.gap === 'breath' }}
            aria-pressed={i === idx}
            aria-label={'第 ' + (i + 1) + ' 个音 ' + u.read}
            onclick={() => select(i)}
          >
            <b>{u.cue || '·'}</b><small>{u.read}</small>
          </button>
        {/each}
      </div>
      <button
        class="toggle"
        role="switch"
        aria-checked={!!edited?.remember}
        onclick={() => set(draft, cur.gap ?? 'join', !edited?.remember)}
      >
        <span>以后这样念<small>导出后供个人词库使用</small></span><i></i>
      </button>
      {#if marked}
        <label class="input-label">
          留给下次制包的备注
          <input
            type="text"
            maxlength="300"
            onfocus={() => {
              field = 'note';
            }}
            bind:value={note}
            oninput={(e) => {
              note = e.currentTarget.value;
              syncNote();
            }}
            placeholder="例如，副歌第二句连读不顺"
          />
        </label>
      {/if}
    </div>
    <div class="edit-right">
      <div class="row">
        <div class="cap">换字 · {orig.read}</div>
        <button class="minor" onclick={reset} disabled={!edited}>
          <Icon name="reset" size={14} />还原这个音
        </button>
      </div>
      <div class="chips">
        {#each options as option}
          <button class="chip" aria-pressed={cur.cue === option} onclick={() => set(option)}>
            {option || '停顿'}
          </button>
        {/each}
      </div>
      <label class="input-label short">
        <input
          type="text"
          maxlength="40"
          onfocus={() => {
            field = 'cue';
          }}
          bind:value={draft}
          oninput={(e) => set(e.currentTarget.value)}
          placeholder="自定义谐音"
          aria-label="自定义谐音"
        />
      </label>
      <div class="trio">
        {#each gaps as g}<button
            disabled={idx === 0}
            class="chip"
            aria-pressed={(cur.gap ?? 'join') === g.value}
            onclick={() => set(draft, g.value)}
          >
            {g.label}
          </button>{/each}
      </div>
    </div>
  </div>
  <div class="pair sticky-actions">
    <button class="subtle" onclick={() => s.pop()}>取消</button><button
      class="primary"
      disabled={submitting}
      onclick={submit}
    >
      保存这句
    </button>
  </div>
{/if}

<style>
  .row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  .original {
    font-size: 18px;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  .tokens {
    display: flex;
    flex-wrap: wrap;
    margin: 10px 0 15px;
    align-items: center;
    gap: 4px;
  }
  .tokens button {
    position: relative;
    min-width: 44px;
    min-height: 54px;
    padding: 6px 7px 4px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    background: var(--wash);
    border-radius: 10px;
    max-width: 100%;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .tokens button[aria-pressed='true'] {
    background: var(--accent);
    color: var(--ink);
  }
  .tokens b {
    font-size: 19px;
  }
  .tokens small {
    font-weight: 600;
    font-size: 12px;
    opacity: 0.88;
    max-width: 100%;
  }
  .afterGap {
    margin-left: 6px;
  }
  .afterBreath {
    margin-left: 10px;
  }
  .afterBreath:before {
    content: '';
    position: absolute;
    left: -8px;
    top: 25%;
    height: 50%;
    width: 2px;
    background: var(--hot);
  }
  .editor .short {
    margin: 12px 0;
  }
  .editor .toggle {
    margin: 8px 0;
  }
  .editor .tokens button small {
    color: inherit;
  }
  @media (min-width: 600px) and (max-height: 390px) {
    .tokens {
      margin: 3px 0 2px;
    }
    .tokens button {
      min-height: 48px;
      padding: 3px 6px;
    }
    .editor .short {
      margin: 7px 0;
    }
    .editor .toggle {
      margin: 1px 0;
      min-height: 40px;
    }
    .edit-right .minor {
      min-height: 32px;
    }
    .editor .short input {
      min-height: 39px;
      padding: 6px 12px;
    }
    .editor .chip {
      min-height: 41px;
    }
  }
  @media (min-width: 600px) {
    .editor {
      display: grid;
      grid-template-columns: 1.04fr 1fr;
      gap: 22px;
    }
  }
  @media (orientation: landscape) and (max-height: 248px) {
    .editor[data-field] {
      display: block;
    }
    .editor[data-field='cue'] .edit-left,
    .editor[data-field='note'] .edit-right,
    .editor[data-field] .edit-right > :not(.input-label),
    .editor[data-field] .edit-left > :not(.input-label) {
      display: none;
    }
    .editor[data-field] .input-label {
      display: block;
      font-size: 0;
      margin: 0;
    }
    .editor[data-field] input {
      display: block;
      width: 100%;
      height: 43px;
      font-size: 17px;
    }
  }
</style>
