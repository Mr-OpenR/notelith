<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { app } from '../state.svelte';
  import { t } from '../../i18n/index.svelte';
  import { stem } from '../../core/path';
  import Icon from '../Icon.svelte';

  let showUnlinked = $state(false);

  const path = $derived(app.activePath);
  const linked = $derived.by(() => {
    void app.indexVersion;
    if (!path || !app.vault) return [];
    return app.vault.backlinks(path).map((b) => {
      const text = app.vault!.getCachedText(b.source) ?? '';
      const lines = text.split('\n');
      return { ...b, lines: [...new Set(b.links.map((l) => l.pos.line))].map((n) => ({ n, text: lines[n]?.trim() ?? '' })) };
    });
  });
  const unlinked = $derived.by(() => {
    void app.indexVersion;
    return showUnlinked && path && app.vault ? app.vault.unlinkedMentions(path) : [];
  });

  /** Turn a plain-text mention into a [[link]]. */
  async function linkMention(source: string, line: number) {
    if (!app.vault || !path) return;
    const text = await app.vault.read(source);
    const lines = text.split('\n');
    const name = stem(path);
    const re = new RegExp(`(^|[^\\p{L}\\p{N}_\\[])(${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?=$|[^\\p{L}\\p{N}_\\]])`, 'iu');
    lines[line] = lines[line].replace(re, (_m, pre, word) => `${pre}[[${app.vault!.linkTextFor(path, source)}${word === name ? '' : '|' + word}]]`);
    await app.vault.write(source, lines.join('\n'));
  }
</script>

{#if !path}
  <div class="empty-hint">{t('backlinks.noNote')}</div>
{:else}
  <div class="section-title">{t('backlinks.linked')} · {linked.length}</div>
  {#if linked.length === 0}<div class="empty-hint" style="padding-top:4px">{t('backlinks.none')}</div>{/if}
  {#each linked as b (b.source)}
    <div class="result-group">
      <button class="list-item" onclick={(e) => app.openFile(b.source, { where: e.ctrlKey || e.metaKey ? 'tab' : 'same' })}>
        <Icon name="note" size={14} /><span class="label">{stem(b.source)}</span><span class="count">{b.links.length}</span>
      </button>
      {#each b.lines as l (l.n)}
        <button class="snippet" style="display:block;width:100%;border:0;background:none;text-align:start;cursor:pointer" onclick={() => app.openFile(b.source, { line: l.n })}>{l.text}</button>
      {/each}
    </div>
  {/each}

  <button class="section-title" style="border:0;background:none;width:100%;text-align:start;cursor:pointer;margin-top:12px" onclick={() => (showUnlinked = !showUnlinked)}>
    {showUnlinked ? '▾' : '▸'} {t('backlinks.unlinked')}{showUnlinked ? ` · ${unlinked.length}` : ''}
  </button>
  {#if showUnlinked}
    {#if unlinked.length === 0}<div class="empty-hint" style="padding-top:4px">{t('backlinks.noneUnlinked')}</div>{/if}
    {#each unlinked as m, i (m.source + ':' + m.line + ':' + i)}
      <div class="result-group">
        <div style="display:flex;align-items:center">
          <button class="list-item" onclick={() => app.openFile(m.source, { line: m.line })}><Icon name="unlinked" size={14} /><span class="label">{stem(m.source)}</span></button>
          <button class="btn" style="padding:1px 8px;font-size:11px;margin-inline-end:6px" onclick={() => linkMention(m.source, m.line)}>{t('backlinks.link')}</button>
        </div>
        <div class="snippet">{m.text}</div>
      </div>
    {/each}
  {/if}
{/if}
