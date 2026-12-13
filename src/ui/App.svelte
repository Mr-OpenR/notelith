<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from './state.svelte';
  import { handleGlobalKey } from './commands';
  import { i18n, setLanguage, t } from '../i18n/index.svelte';
  import Welcome from './Welcome.svelte';
  import Workspace from './Workspace.svelte';
  import Palette from './modals/Palette.svelte';
  import Prompt from './modals/Prompt.svelte';
  import Confirm from './modals/Confirm.svelte';
  import Settings from './modals/Settings.svelte';
  import ContextMenu from './ContextMenu.svelte';
  import { invoke } from '@tauri-apps/api/core';
  import { listen } from '@tauri-apps/api/event';
  import { preloadViews } from './views/lazy';

  $effect(() => {
    document.documentElement.dataset.theme = app.dark ? 'dark' : 'light';
  });
  $effect(() => {
    document.documentElement.style.setProperty('--text-size', `${app.settings.fontSize}px`);
  });
  $effect(() => {
    if (i18n.lang !== app.settings.lang) setLanguage(app.settings.lang);
  });
  $effect(() => {
    document.title = app.vault ? `${app.activePath ? app.activePath.replace(/\.md$/i, '') + ' — ' : ''}${app.vault.name} — Notelith` : 'Notelith';
  });

  onMount(() => {
    preloadViews();
    const save = () => app.scheduleWorkspaceSave();
    window.addEventListener('beforeunload', save);
    let stopListening: (() => void) | null = null;
    let closed = false;
    if (app.desktop) {
      void (async () => {
        // Files, folders and notelith:// links handed over by the system or other apps.
        const take = () => invoke<string[]>('take_launch_args').catch(() => [] as string[]);
        const first = await take();
        // Reopen the last vault on start, unless something else was asked for.
        const last = app.settings.lastVault;
        const opensVault = first.some((x) => !/^notelith:/i.test(x) || /[?&](vault|path)=/i.test(x));
        if (last && !opensVault) await app.openPath(last).catch(() => app.forgetRecent(last));
        await app.handleLaunch(first);
        const stop = await listen('notelith://launch', async () => app.handleLaunch(await take()));
        if (closed) stop();
        else stopListening = stop;
      })();
    }
    return () => {
      closed = true;
      stopListening?.();
      window.removeEventListener('beforeunload', save);
    };
  });

  // Stop the browser's own handling of dropped files outside the editor.
  function preventDrop(e: DragEvent) {
    if (!(e.target as HTMLElement)?.closest?.('.cm-editor, .tree')) e.preventDefault();
  }
</script>

<svelte:window onkeydown={handleGlobalKey} ondragover={preventDrop} ondrop={preventDrop} />

{#if app.loading}
  <div class="loading">
    <div>{t('loading.vault', { name: app.loading.name })}</div>
    <div class="progress"><div style:width="{app.loading.total ? (app.loading.done / app.loading.total) * 100 : 5}%"></div></div>
    {#if app.loading.total}<div class="faint">{t('loading.progress', { done: app.loading.done, total: app.loading.total })}</div>{/if}
  </div>
{:else if app.vault}
  <Workspace />
{:else}
  <Welcome />
{/if}

{#if app.modal?.kind === 'palette'}
  <Palette modal={app.modal} />
{:else if app.modal?.kind === 'prompt'}
  <Prompt modal={app.modal} />
{:else if app.modal?.kind === 'confirm'}
  <Confirm modal={app.modal} />
{:else if app.modal?.kind === 'settings'}
  <Settings />
{/if}

{#if app.menu}
  <ContextMenu menu={app.menu} />
{/if}

<div class="notices" aria-live="polite">
  {#each app.notices as n (n.id)}
    <div class="notice">{n.text}</div>
  {/each}
</div>
