<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { app } from '../state.svelte';
  import { t } from '../../i18n/index.svelte';

  interface TagNode {
    name: string;
    full: string;
    count: number;
    children: TagNode[];
  }

  let open = $state<Set<string>>(new Set());

  const tree = $derived.by(() => {
    void app.indexVersion;
    const counts = app.vault?.tagCounts() ?? new Map();
    const rootNodes: TagNode[] = [];
    const byFull = new Map<string, TagNode>();
    for (const [tag] of [...counts].sort((a, b) => a[0].localeCompare(b[0]))) {
      const parts = tag.split('/');
      let level = rootNodes;
      let full = '';
      for (const part of parts) {
        full = full ? `${full}/${part}` : part;
        let node = byFull.get(full);
        if (!node) {
          node = { name: part, full, count: 0, children: [] };
          byFull.set(full, node);
          level.push(node);
        }
        level = node.children;
      }
    }
    // Count each tag together with everything nested under it.
    for (const node of byFull.values()) node.count = app.vault?.notesWithTag(node.full).length ?? 0;
    return rootNodes.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  });

  function search(tag: string) {
    app.searchQuery = `tag:#${tag}`;
    app.leftTab = 'search';
  }
</script>

{#snippet nodes(list: TagNode[], depth: number)}
  {#each list as n (n.full)}
    <div class="list-item" style:padding-inline-start="{10 + depth * 14}px">
      {#if n.children.length}
        <button class="icon-btn" style="width:16px;height:16px" aria-label="Expand" onclick={() => {
          const s = new Set(open);
          if (s.has(n.full)) s.delete(n.full); else s.add(n.full);
          open = s;
        }}>{open.has(n.full) ? '▾' : '▸'}</button>
      {:else}
        <span style="width:16px"></span>
      {/if}
      <button class="tag-pill" style="border:0;cursor:pointer" onclick={() => search(n.full)}>#{n.name}</button>
      <span class="label"></span>
      <span class="count">{n.count}</span>
    </div>
    {#if n.children.length && open.has(n.full)}
      {@render nodes(n.children, depth + 1)}
    {/if}
  {/each}
{/snippet}

<div style="padding:6px 4px">
  {#if tree.length === 0}
    <div class="empty-hint">{t('tags.none')}</div>
  {:else}
    {@render nodes(tree, 0)}
  {/if}
</div>
