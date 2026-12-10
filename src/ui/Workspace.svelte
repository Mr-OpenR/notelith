<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { app } from './state.svelte';
  import { t } from '../i18n/index.svelte';
  import { displayHotkey } from './commands';
  import Icon from './Icon.svelte';
  import FileTree from './panels/FileTree.svelte';
  import SearchPanel from './panels/SearchPanel.svelte';
  import TagsPanel from './panels/TagsPanel.svelte';
  import BacklinksPanel from './panels/BacklinksPanel.svelte';
  import OutgoingPanel from './panels/OutgoingPanel.svelte';
  import OutlinePanel from './panels/OutlinePanel.svelte';
  import PaneView from './PaneView.svelte';

  let leftWidth = $state(Number(localStorage.getItem('notelith.leftWidth')) || 270);
  let rightWidth = $state(Number(localStorage.getItem('notelith.rightWidth')) || 290);
  let dragging = $state<'left' | 'right' | null>(null);

  function startResize(side: 'left' | 'right', e: PointerEvent) {
    e.preventDefault();
    dragging = side;
    const startX = e.clientX;
    const start = side === 'left' ? leftWidth : rightWidth;
    const rtl = document.documentElement.dir === 'rtl';
    const move = (ev: PointerEvent) => {
      let dx = ev.clientX - startX;
      if (rtl) dx = -dx;
      const w = Math.max(180, Math.min(window.innerWidth * 0.5, side === 'left' ? start + dx : start - dx));
      if (side === 'left') leftWidth = w;
      else rightWidth = w;
    };
    const up = () => {
      dragging = null;
      localStorage.setItem('notelith.leftWidth', String(leftWidth));
      localStorage.setItem('notelith.rightWidth', String(rightWidth));
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  const meta = $derived.by(() => {
    void app.indexVersion;
    const p = app.activePath;
    return p ? app.vault?.getMeta(p) : null;
  });
  const backlinkCount = $derived.by(() => {
    void app.indexVersion;
    const p = app.activePath;
    return p && app.vault ? app.vault.backlinks(p).reduce((n, b) => n + b.links.length, 0) : 0;
  });
</script>

<div class="workspace">
  <div class="workspace-main">
    <nav class="ribbon" aria-label="Ribbon">
      <button class="icon-btn" class:active={app.leftOpen} title="{t('side.toggleLeft')} ({displayHotkey('Mod+Shift+L')})" onclick={() => (app.leftOpen = !app.leftOpen)}>
        <Icon name="leftPanel" size={18} />
      </button>
      <button class="icon-btn" title="{t('cmd.quickSwitcher')} ({displayHotkey('Mod+O')})" onclick={() => (app.modal = { kind: 'palette', mode: 'files' })}>
        <Icon name="search" size={18} />
      </button>
      <button class="icon-btn" title="{t('cmd.graph')} ({displayHotkey('Mod+G')})" onclick={() => app.openGraph()}>
        <Icon name="graph" size={18} />
      </button>
      <button class="icon-btn" title="{t('cmd.daily')} ({displayHotkey('Mod+Shift+D')})" onclick={() => app.openDaily()}>
        <Icon name="calendar" size={18} />
      </button>
      <button class="icon-btn" title={t('cmd.template')} onclick={() => app.insertTemplatePrompt()} disabled={!app.activeEditor}>
        <Icon name="template" size={18} />
      </button>
      <button class="icon-btn" title="{t('cmd.palette')} ({displayHotkey('Mod+P')})" onclick={() => (app.modal = { kind: 'palette', mode: 'commands' })}>
        <Icon name="command" size={18} />
      </button>
      <button class="icon-btn" title={t('cmd.random')} onclick={() => app.openRandom()}>
        <Icon name="random" size={18} />
      </button>
      <div class="spacer"></div>
      <button class="icon-btn" title={t('cmd.switchVault')} onclick={() => app.closeVault()}>
        <Icon name="vault" size={18} />
      </button>
      <button class="icon-btn" title={t('cmd.theme')} onclick={() => { app.settings.theme = app.dark ? 'light' : 'dark'; app.saveSettings(); }}>
        <Icon name={app.dark ? 'sun' : 'moon'} size={18} />
      </button>
      <button class="icon-btn" title="{t('cmd.settings')} ({displayHotkey('Mod+,')})" onclick={() => (app.modal = { kind: 'settings' })}>
        <Icon name="settings" size={18} />
      </button>
    </nav>

    {#if app.leftOpen}
      <aside class="sidebar left" style:width="{leftWidth}px">
        <div class="sidebar-tabs" role="tablist">
          <button class="icon-btn" class:active={app.leftTab === 'files'} title={t('side.files')} onclick={() => (app.leftTab = 'files')}><Icon name="folder" /></button>
          <button class="icon-btn" class:active={app.leftTab === 'search'} title={t('side.search')} onclick={() => (app.leftTab = 'search')}><Icon name="search" /></button>
          <button class="icon-btn" class:active={app.leftTab === 'tags'} title={t('side.tags')} onclick={() => (app.leftTab = 'tags')}><Icon name="tag" /></button>
          <span class="grow"></span>
          {#if app.leftTab === 'files'}
            <button class="icon-btn" title={t('files.newNote')} onclick={() => app.createNote()}><Icon name="newNote" /></button>
            <button class="icon-btn" title={t('files.newFolder')} onclick={() => app.createFolderPrompt()}><Icon name="newFolder" /></button>
          {/if}
        </div>
        <div class="sidebar-body">
          {#if app.leftTab === 'files'}<FileTree />{:else if app.leftTab === 'search'}<SearchPanel />{:else}<TagsPanel />{/if}
        </div>
        <div class="resizer" class:dragging={dragging === 'left'} role="separator" aria-orientation="vertical" onpointerdown={(e) => startResize('left', e)}></div>
      </aside>
    {/if}

    <main class="panes">
      {#each app.panes as pane, i (pane.id)}
        <PaneView {pane} index={i} />
      {/each}
    </main>

    {#if app.rightOpen}
      <aside class="sidebar right" style:width="{rightWidth}px">
        <div class="resizer" class:dragging={dragging === 'right'} role="separator" aria-orientation="vertical" onpointerdown={(e) => startResize('right', e)}></div>
        <div class="sidebar-tabs" role="tablist">
          <button class="icon-btn" class:active={app.rightTab === 'backlinks'} title={t('side.backlinks')} onclick={() => (app.rightTab = 'backlinks')}><Icon name="link" /></button>
          <button class="icon-btn" class:active={app.rightTab === 'outgoing'} title={t('side.outgoing')} onclick={() => (app.rightTab = 'outgoing')}><Icon name="outgoing" /></button>
          <button class="icon-btn" class:active={app.rightTab === 'outline'} title={t('side.outline')} onclick={() => (app.rightTab = 'outline')}><Icon name="outline" /></button>
          <span class="grow"></span>
          <button class="icon-btn" title={t('side.toggleRight')} onclick={() => (app.rightOpen = false)}><Icon name="rightPanel" /></button>
        </div>
        <div class="sidebar-body">
          {#if app.rightTab === 'backlinks'}<BacklinksPanel />{:else if app.rightTab === 'outgoing'}<OutgoingPanel />{:else}<OutlinePanel />{/if}
        </div>
      </aside>
    {:else}
      <button class="icon-btn" style="position:absolute;top:6px;inset-inline-end:8px;z-index:4" title={t('side.toggleRight')} onclick={() => (app.rightOpen = true)}>
        <Icon name="rightPanel" />
      </button>
    {/if}
  </div>

  <footer class="statusbar">
    <span class="vault-name">{t('status.vault', { name: app.vault?.name ?? '' })}</span>
    {#if meta}
      <span>{t('note.backlinks', { count: backlinkCount })}</span>
      <span>{t('note.words', { count: meta.wordCount })}</span>
    {/if}
  </footer>
</div>
