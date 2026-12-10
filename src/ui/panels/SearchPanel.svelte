<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { app } from '../state.svelte';
  import { t } from '../../i18n/index.svelte';
  import { searchVault } from '../../core/search';
  import { stem } from '../../core/path';
  import Icon from '../Icon.svelte';

  let debounced = $state(app.searchQuery);
  let timer: ReturnType<typeof setTimeout>;
  $effect(() => {
    const q = app.searchQuery;
    clearTimeout(timer);
    timer = setTimeout(() => (debounced = q), 150);
  });

  const hits = $derived.by(() => {
    void app.indexVersion;
    return app.vault && debounced.trim() ? searchVault(app.vault, debounced) : [];
  });

  /** Split a line into plain and highlighted parts. */
  function parts(text: string, ranges: [number, number][]) {
    const out: { s: string; hit: boolean }[] = [];
    let start = 0;
    const max = 160;
    let from = 0;
    if (ranges.length && ranges[0][0] > 60) from = ranges[0][0] - 40;
    for (const [a, b] of ranges) {
      if (a < start) continue;
      if (a > from) out.push({ s: text.slice(Math.max(start, from), a), hit: false });
      out.push({ s: text.slice(a, b), hit: true });
      start = b;
    }
    out.push({ s: text.slice(Math.max(start, from), Math.max(start, from) + max), hit: false });
    if (from > 0) out.unshift({ s: '…', hit: false });
    return out;
  }
</script>

<div class="search-panel">
  <div style="padding:8px 8px 4px">
    <input class="input" type="search" placeholder={t('search.placeholder')} bind:value={app.searchQuery} />
    <div class="faint" style="font-size:11px;margin-top:6px;line-height:1.4">{t('search.help')}</div>
  </div>
  {#if debounced.trim()}
    <div class="section-title">{hits.length ? t('search.results', { count: hits.length }) : t('search.none')}</div>
  {/if}
  {#each hits as hit (hit.path)}
    <div class="result-group">
      <button class="list-item" class:active={app.activePath === hit.path} onclick={(e) => app.openFile(hit.path, { where: e.ctrlKey || e.metaKey ? 'tab' : 'same' })}>
        <Icon name="note" size={14} />
        <span class="label">{stem(hit.path)}</span>
      </button>
      {#each hit.lines as l (l.line)}
        <button class="snippet" style="display:block;width:100%;border:0;background:none;text-align:start;cursor:pointer" onclick={() => app.openFile(hit.path, { line: l.line })}>
          {#each parts(l.text, l.ranges) as p, i (i)}{#if p.hit}<mark>{p.s}</mark>{:else}{p.s}{/if}{/each}
        </button>
      {/each}
    </div>
  {/each}
</div>
