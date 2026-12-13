<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { app, type Pane } from './state.svelte';
  import { t } from '../i18n/index.svelte';
  import { basename, isMarkdown, stem } from '../core/path';
  import { displayHotkey } from './commands';
  import Icon from './Icon.svelte';
  import NoteView from './views/NoteView.svelte';
  import { loadGraph } from './views/lazy';

  let { pane, index }: { pane: Pane; index: number } = $props();

  function title(tab: Pane['tabs'][number]) {
    if (tab.kind === 'graph') return t('tab.graph');
    if (tab.kind === 'empty' || !tab.path) return t('tab.empty');
    return isMarkdown(tab.path) ? stem(tab.path) : basename(tab.path);
  }

  function tabMenu(e: MouseEvent, i: number) {
    e.preventDefault();
    const tab = pane.tabs[i];
    const items = [
      { label: t('tab.close'), icon: 'close', action: () => app.closeTab(index, i) },
      { label: t('tab.closeOthers'), icon: 'close', action: () => app.closeOtherTabs(index, i) },
    ];
    if (tab.kind === 'note' && tab.path) {
      items.push({ label: t('files.openRight'), icon: 'split', action: () => app.openFile(tab.path, { where: 'right' }) });
      items.push({ label: t('files.rename'), icon: 'edit', action: () => app.renamePrompt(tab.path) });
    }
    app.menu = { x: e.clientX, y: e.clientY, items };
  }
</script>

<section class="pane" class:focused={app.activePane === index && app.panes.length > 1} onpointerdowncapture={() => app.focusPane(index)}>
  <div class="tabbar" role="tablist">
    {#each pane.tabs as tab, i (tab.id)}
      <div
        class="tab"
        class:active={pane.active === i}
        role="tab"
        tabindex="0"
        aria-selected={pane.active === i}
        title={tab.path || title(tab)}
        onclick={() => app.selectTab(index, i)}
        onkeydown={(e) => e.key === 'Enter' && app.selectTab(index, i)}
        onauxclick={(e) => e.button === 1 && app.closeTab(index, i)}
        oncontextmenu={(e) => tabMenu(e, i)}
      >
        <Icon name={tab.kind === 'graph' ? 'graph' : tab.kind === 'note' ? (isMarkdown(tab.path) ? 'note' : 'file') : 'file'} size={14} />
        <span class="title">{title(tab)}</span>
        <button class="icon-btn close" aria-label={t('tab.close')} onclick={(e) => { e.stopPropagation(); app.closeTab(index, i); }}>
          <Icon name="close" size={13} />
        </button>
      </div>
    {/each}
    <button class="icon-btn new-tab" aria-label="New tab" onclick={() => app.newTab(index)}><Icon name="plus" size={15} /></button>
  </div>
  <div class="tab-body">
    {#each pane.tabs as tab, i (tab.id)}
      <div class="tab-content" class:hidden={pane.active !== i}>
        {#if tab.kind === 'note' && tab.path}
          {#key tab.path}
            <NoteView {tab} visible={pane.active === i} paneIndex={index} />
          {/key}
        {:else if tab.kind === 'graph'}
          {#await loadGraph() then { default: GraphView }}
            <GraphView visible={pane.active === i} />
          {/await}
        {:else}
          <div class="loading">
            <Icon name="note" size={40} stroke={1.2} />
            <div style="font-size:16px">{t('tab.empty')}</div>
            <div class="faint">{t('tab.emptyHint', { key: displayHotkey('Mod+O') })}</div>
            <div style="display:flex;gap:8px;margin-top:8px">
              <button class="btn" onclick={() => app.createNote()}><Icon name="newNote" size={15} />{t('files.newNote')}</button>
              <button class="btn" onclick={() => (app.modal = { kind: 'palette', mode: 'files' })}><Icon name="search" size={15} />{t('cmd.quickSwitcher')}</button>
            </div>
          </div>
        {/if}
      </div>
    {/each}
  </div>
</section>
