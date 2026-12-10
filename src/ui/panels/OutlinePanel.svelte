<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { app } from '../state.svelte';
  import { t } from '../../i18n/index.svelte';

  const headings = $derived.by(() => {
    void app.indexVersion;
    const p = app.activePath;
    return p ? (app.vault?.getMeta(p)?.headings ?? []) : [];
  });
  const minLevel = $derived(Math.min(...headings.map((h) => h.level), 6));
</script>

{#if !app.activePath}
  <div class="empty-hint">{t('backlinks.noNote')}</div>
{:else if headings.length === 0}
  <div class="empty-hint">{t('outline.none')}</div>
{:else}
  <div style="padding:6px">
    {#each headings as h, i (i)}
      <button class="list-item" style:padding-inline-start="{10 + (h.level - minLevel) * 14}px" onclick={() => app.openFile(app.activePath!, { line: h.pos.line })}>
        <span class="label" style:font-weight={h.level === minLevel ? 600 : 400}>{h.text}</span>
      </button>
    {/each}
  </div>
{/if}
