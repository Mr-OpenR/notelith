<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { app } from '../state.svelte';
  import { t } from '../../i18n/index.svelte';
  import { isMarkdown, stem, basename } from '../../core/path';
  import Icon from '../Icon.svelte';

  const path = $derived(app.activePath);
  const items = $derived.by(() => {
    void app.indexVersion;
    if (!path || !app.vault) return { resolved: [] as string[], missing: [] as string[] };
    const resolved = new Set<string>();
    const missing = new Set<string>();
    for (const o of app.vault.outgoing(path)) {
      if (o.resolved) resolved.add(o.resolved);
      else if (o.link.target) missing.add(o.link.target);
    }
    return { resolved: [...resolved].sort(), missing: [...missing].sort() };
  });
</script>

{#if !path}
  <div class="empty-hint">{t('backlinks.noNote')}</div>
{:else}
  <div class="section-title">{t('side.outgoing')} · {items.resolved.length}</div>
  {#if !items.resolved.length && !items.missing.length}<div class="empty-hint" style="padding-top:4px">{t('outgoing.none')}</div>{/if}
  <div style="padding:0 6px">
    {#each items.resolved as p (p)}
      <button class="list-item" onclick={(e) => app.openFile(p, { where: e.ctrlKey || e.metaKey ? 'tab' : 'same' })}>
        <Icon name={isMarkdown(p) ? 'note' : 'file'} size={14} /><span class="label">{isMarkdown(p) ? stem(p) : basename(p)}</span>
      </button>
    {/each}
  </div>
  {#if items.missing.length}
    <div class="section-title" style="margin-top:8px">{t('outgoing.unresolved')} · {items.missing.length}</div>
    <div style="padding:0 6px">
      {#each items.missing as target (target)}
        <button class="list-item" style="color:var(--link-unresolved)" onclick={() => app.openLink(target, path!)}>
          <Icon name="plus" size={14} /><span class="label">{target}</span>
        </button>
      {/each}
    </div>
  {/if}
{/if}
