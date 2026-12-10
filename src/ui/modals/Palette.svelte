<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { app, type Modal } from '../state.svelte';
  import { t } from '../../i18n/index.svelte';
  import { COMMANDS, displayHotkey } from '../commands';
  import { fuzzyMatch } from '../../core/search';
  import { basename, dirname, isMarkdown, stem } from '../../core/path';
  import Icon from '../Icon.svelte';
  import type { IconName } from '../icons';

  let { modal }: { modal: Extract<Modal, { kind: 'palette' }> } = $props();
  // Keep what we need: the dialog closes (and `modal` becomes null) before the choice runs.
  const { mode, onPick } = untrack(() => ({ mode: modal.mode, onPick: modal.onPick }));

  interface Item {
    id: string;
    label: string;
    sub?: string;
    icon?: IconName;
    positions: number[];
    score: number;
    run: (newTab: boolean) => void;
  }

  let query = $state('');
  let selected = $state(0);
  let input: HTMLInputElement;
  let list: HTMLDivElement;

  const placeholder = $derived(
    mode === 'commands' ? t('palette.commands') : mode === 'templates' ? t('palette.templates') : mode === 'folders' ? t('palette.folders') : t('palette.files'),
  );

  const close = () => (app.modal = null);

  const items = $derived.by((): Item[] => {
    const v = app.vault;
    const q = query;
    const out: Item[] = [];
    const push = (base: Omit<Item, 'positions' | 'score'>, text: string, bonus = 0) => {
      const m = fuzzyMatch(q, text);
      if (m) out.push({ ...base, positions: m.positions, score: m.score + bonus });
    };
    if (mode === 'commands') {
      for (const c of COMMANDS) {
        if (c.when && !c.when()) continue;
        push({ id: c.id, label: t(c.name), sub: c.hotkey ? displayHotkey(c.hotkey) : undefined, icon: c.icon, run: () => c.run() }, t(c.name));
      }
    } else if (mode === 'templates') {
      for (const p of app.templates()) push({ id: p, label: stem(p), icon: 'template', run: () => onPick?.(p) }, stem(p));
    } else if (mode === 'folders') {
      const folders = ['', ...(v?.allFiles().filter((f) => f.isFolder).map((f) => f.path) ?? [])];
      for (const f of folders) push({ id: f || '/', label: f || '/', icon: 'folder', run: () => onPick?.(f) }, f || '/');
    } else if (v) {
      void app.indexVersion;
      for (const f of v.allFiles()) {
        if (f.isFolder) continue;
        const md = isMarkdown(f.path);
        const label = md ? stem(f.path) : basename(f.path);
        const dir = dirname(f.path);
        // Match on the name first; the folder helps when the name alone is not enough.
        const m = fuzzyMatch(q, label) ?? fuzzyMatch(q, (dir ? dir + '/' : '') + label);
        if (!m) continue;
        const onName = !!fuzzyMatch(q, label);
        out.push({
          id: f.path,
          label,
          sub: dir || undefined,
          icon: md ? 'note' : 'file',
          positions: onName ? m.positions : [],
          score: m.score + (md ? 3 : 0) + (onName ? 10 : 0),
          run: (newTab) => app.openFile(f.path, { where: newTab ? 'tab' : 'same' }),
        });
        for (const alias of v.getMeta(f.path)?.aliases ?? []) {
          const am = fuzzyMatch(q, alias);
          if (am && q) out.push({ id: f.path + '#alias:' + alias, label: alias, sub: label, icon: 'link', positions: am.positions, score: am.score, run: (nt) => app.openFile(f.path, { where: nt ? 'tab' : 'same' }) });
        }
      }
      if (q.trim() && !out.some((o) => o.label.toLowerCase() === q.trim().toLowerCase())) {
        out.push({
          id: '__create__',
          label: t('palette.create', { name: q.trim() }),
          icon: 'newNote',
          positions: [],
          score: -1e9,
          run: (newTab) => void app.createNote(undefined, q.trim(), newTab ? 'tab' : 'same'),
        });
      }
    }
    if (!q.trim() && mode === 'files') {
      // Without a query, show recently opened notes first.
      const recent = app.panes.flatMap((p) => p.tabs.flatMap((tb) => [tb.path, ...tb.back.slice(-5)])).filter(Boolean);
      out.sort((a, b) => recent.lastIndexOf(b.id) - recent.lastIndexOf(a.id) || a.label.localeCompare(b.label));
    } else {
      out.sort((a, b) => b.score - a.score);
    }
    return out.slice(0, 200);
  });

  $effect(() => {
    void query;
    selected = 0;
  });

  onMount(() => input.focus());

  function choose(i: number, newTab = false) {
    const item = items[i];
    if (!item) return;
    close();
    item.run(newTab);
  }

  async function key(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      selected = Math.min(items.length - 1, selected + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      selected = Math.max(0, selected - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(selected, e.ctrlKey || e.metaKey);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else return;
    await tick();
    list?.querySelector('.selected')?.scrollIntoView({ block: 'nearest' });
  }

  function highlight(label: string, positions: number[]) {
    const set = new Set(positions);
    return [...label].map((ch, i) => ({ ch, hit: set.has(i) }));
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="overlay" onclick={(e) => e.target === e.currentTarget && close()}>
  <div class="dialog" role="dialog" aria-modal="true" aria-label={placeholder}>
    <input class="palette-input" bind:this={input} bind:value={query} {placeholder} onkeydown={key} dir="auto" />
    <div class="palette-list" bind:this={list} role="listbox">
      {#if mode === 'templates' && !items.length && !query}
        <div class="empty-hint">{t('palette.noTemplates', { folder: app.config.templateFolder })}</div>
      {:else if !items.length}
        <div class="empty-hint">{t('palette.empty')}</div>
      {/if}
      {#each items as item, i (item.id)}
        <button class="palette-item" class:selected={i === selected} role="option" aria-selected={i === selected} onclick={(e) => choose(i, e.ctrlKey || e.metaKey)} onmousemove={() => (selected = i)}>
          {#if item.icon}<Icon name={item.icon} size={15} />{/if}
          <span>{#each highlight(item.label, item.positions) as c, j (j)}{#if c.hit}<span class="hit">{c.ch}</span>{:else}{c.ch}{/if}{/each}</span>
          {#if item.sub}<span class="sub">{#if mode === 'commands'}<kbd>{item.sub}</kbd>{:else}{item.sub}{/if}</span>{/if}
        </button>
      {/each}
    </div>
    <div class="palette-footer">{t('palette.hint')}</div>
  </div>
</div>
