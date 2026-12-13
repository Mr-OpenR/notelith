<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { app } from '../state.svelte';
  import { t } from '../../i18n/index.svelte';
  import { basename, dirname, isImage, isInside, isMarkdown, join, stem } from '../../core/path';
  import type { FileEntry } from '../../core/types';
  import Icon from '../Icon.svelte';

  const storageKey = $derived(`notelith.expanded.${app.vault?.store.location || app.vault?.name}`);
  let expanded = $state<Set<string>>(new Set());
  let dropTarget = $state<string | null>(null);
  let root: HTMLDivElement;

  $effect(() => {
    try {
      expanded = new Set(JSON.parse(localStorage.getItem(storageKey) ?? '[]'));
    } catch {
      expanded = new Set();
    }
  });

  function persist() {
    localStorage.setItem(storageKey, JSON.stringify([...expanded]));
  }

  function toggle(path: string) {
    const next = new Set(expanded);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    expanded = next;
    persist();
  }

  const children = (folder: string): FileEntry[] => {
    void app.indexVersion;
    return app.vault?.children(folder) ?? [];
  };

  // Show the revealed file: open its folders and scroll to it.
  $effect(() => {
    const r = app.revealPath;
    if (!r) return;
    untrack(() => {
      const next = new Set(expanded);
      for (let d = dirname(r.path); d; d = dirname(d)) next.add(d);
      expanded = next;
      persist();
    });
    tick().then(() => root?.querySelector(`[data-path="${CSS.escape(r.path)}"]`)?.scrollIntoView({ block: 'nearest' }));
  });

  function open(e: MouseEvent, f: FileEntry) {
    if (f.isFolder) return toggle(f.path);
    app.openFile(f.path, { where: e.ctrlKey || e.metaKey ? 'tab' : 'same' });
  }

  function menu(e: MouseEvent, f: FileEntry | null) {
    e.preventDefault();
    const folder = f ? (f.isFolder ? f.path : dirname(f.path)) : '';
    const items = [];
    if (f && !f.isFolder) {
      items.push({ label: t('files.openNewTab'), icon: 'plus', action: () => app.openFile(f.path, { where: 'tab' }) });
      items.push({ label: t('files.openRight'), icon: 'split', action: () => app.openFile(f.path, { where: 'right' }) });
      if (isMarkdown(f.path)) {
        items.push({ label: t('files.copyLink'), icon: 'link', action: () => app.copyLink(f.path) });
        items.push({ label: t('files.copyUri'), icon: 'appLink', action: () => app.copyNoteUri(f.path) });
        items.push({ label: t('files.copyRich'), icon: 'copyRich', action: () => app.copyRichText(f.path) });
        items.push({ label: t('files.exportHtml'), icon: 'exportFile', action: () => app.exportHtml(f.path) });
        items.push({ label: t('files.print'), icon: 'print', action: () => app.printNote(f.path) });
      }
    }
    items.push({ label: t('files.newNoteHere'), icon: 'newNote', action: () => app.createNote(folder) });
    items.push({ label: t('files.newFolderHere'), icon: 'newFolder', action: () => app.createFolderPrompt(folder) });
    if (f) {
      items.push({ label: t('files.rename'), icon: 'edit', action: () => app.renamePrompt(f.path) });
      items.push({ label: t('files.moveTo'), icon: 'move', action: () => app.movePrompt(f.path) });
      if (app.desktop && !f.isFolder) items.push({ label: t('note.openExternal'), icon: 'external', action: () => app.openFileExternally(f.path) });
      if (app.desktop) items.push({ label: t('files.revealSystem'), icon: 'revealSystem', action: () => app.revealInSystem(f.path) });
      items.push({ label: t('files.delete'), icon: 'trash', danger: true, action: () => app.deletePath(f.path) });
    }
    app.menu = { x: e.clientX, y: e.clientY, items };
  }

  function dragStart(e: DragEvent, f: FileEntry) {
    e.dataTransfer!.setData('application/x-notelith-path', f.path);
    e.dataTransfer!.setData('text/plain', f.path);
    e.dataTransfer!.effectAllowed = 'copyMove';
  }

  function dragOver(e: DragEvent, folder: string) {
    if (!e.dataTransfer?.types.includes('application/x-notelith-path')) return;
    e.preventDefault();
    e.stopPropagation();
    dropTarget = folder;
  }

  async function drop(e: DragEvent, folder: string) {
    const path = e.dataTransfer?.getData('application/x-notelith-path');
    dropTarget = null;
    if (!path) return;
    e.preventDefault();
    e.stopPropagation();
    if (dirname(path) === folder || isInside(folder, path)) return;
    await app.moveTo(path, join(folder, basename(path)));
  }

  function label(f: FileEntry) {
    return f.isFolder || !isMarkdown(f.path) ? basename(f.path) : stem(f.path);
  }
  function icon(f: FileEntry) {
    if (f.isFolder) return expanded.has(f.path) ? 'folderOpen' : 'folder';
    if (isMarkdown(f.path)) return 'note';
    return isImage(f.path) ? 'image' : 'file';
  }
</script>

{#snippet branch(folder: string, depth: number)}
  {#each children(folder) as f (f.path)}
    <div
      class="list-item tree-item"
      class:active={!f.isFolder && app.activePath === f.path}
      class:drop={f.isFolder && dropTarget === f.path}
      style:padding-inline-start="{10 + depth * 16}px"
      data-path={f.path}
      role="treeitem"
      aria-selected={!f.isFolder && app.activePath === f.path}
      aria-expanded={f.isFolder ? expanded.has(f.path) : undefined}
      tabindex="0"
      draggable="true"
      onclick={(e) => open(e, f)}
      onkeydown={(e) => {
        if (e.key === 'Enter') open(e as unknown as MouseEvent, f);
        else if (e.key === 'F2') app.renamePrompt(f.path);
        else if (e.key === 'Delete') app.deletePath(f.path);
      }}
      oncontextmenu={(e) => menu(e, f)}
      ondragstart={(e) => dragStart(e, f)}
      ondragover={(e) => dragOver(e, f.isFolder ? f.path : dirname(f.path))}
      ondragleave={() => (dropTarget = null)}
      ondrop={(e) => drop(e, f.isFolder ? f.path : dirname(f.path))}
    >
      {#if f.isFolder}
        <span class="chev" class:open={expanded.has(f.path)}><Icon name="chevronRight" size={13} /></span>
      {:else}
        <span class="chev"></span>
      {/if}
      <Icon name={icon(f)} size={15} />
      <span class="label">{label(f)}</span>
      {#if !f.isFolder && !isMarkdown(f.path)}<span class="count">{f.path.split('.').pop()}</span>{/if}
    </div>
    {#if f.isFolder && expanded.has(f.path)}
      {@render branch(f.path, depth + 1)}
    {/if}
  {/each}
{/snippet}

<div
  class="tree"
  bind:this={root}
  role="tree"
  tabindex="-1"
  oncontextmenu={(e) => menu(e, null)}
  ondragover={(e) => dragOver(e, '')}
  ondrop={(e) => drop(e, '')}
  class:drop-root={dropTarget === ''}
>
  {#if children('').length === 0}
    <div class="empty-hint">{t('files.empty')}</div>
  {/if}
  {@render branch('', 0)}
</div>

<style>
  .tree { padding: 4px 4px 40px; min-height: 100%; outline: none; }
  .tree.drop-root { background: var(--accent-soft); }
  .tree-item { cursor: pointer; user-select: none; }
  .tree-item.drop { background: var(--accent-soft); outline: 1px dashed var(--accent); }
  .chev { width: 14px; display: inline-flex; justify-content: center; color: var(--text-faint); transition: transform 0.12s; flex: none; }
  .chev.open { transform: rotate(90deg); }
  :global([dir='rtl']) .chev:not(.open) { transform: scaleX(-1); }
</style>
