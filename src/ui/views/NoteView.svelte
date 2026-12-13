<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { onDestroy, onMount, tick, untrack } from 'svelte';
  import { app, type Tab } from '../state.svelte';
  import { t } from '../../i18n/index.svelte';
  import { basename, dirname, extname, isMarkdown, stem } from '../../core/path';
  import Icon from '../Icon.svelte';
  import Editor from './Editor.svelte';
  import type ReaderView from './Reader.svelte';
  import { loadReader } from './lazy';
  import FileView from './FileView.svelte';

  let { tab, visible, paneIndex }: { tab: Tab; visible: boolean; paneIndex: number } = $props();

  // A NoteView is re-created (via {#key}) whenever the tab shows another file.
  const path = untrack(() => tab.path);
  const markdown = isMarkdown(path);
  let text = $state<string | null>(null);
  let error = $state<string | null>(null);
  let titleValue = $state(stem(path));
  let editor = $state<ReturnType<typeof Editor> | undefined>();
  let reader = $state<ReturnType<typeof ReaderView> | undefined>();
  let scroller: HTMLDivElement;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingSave = false;
  let editorReady = $state(false);

  const mode = $derived(markdown ? tab.mode : 'read');

  onMount(async () => {
    if (!markdown) return;
    try {
      text = await app.vault!.read(path);
    } catch (err) {
      error = String(err);
    }
  });

  async function flush() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    if (!pendingSave || text == null) return;
    pendingSave = false;
    const v = app.vault;
    if (!v || !v.has(path)) return;
    try {
      await v.write(path, text);
    } catch (err) {
      app.fail(err);
    }
  }

  function onChange(doc: string) {
    text = doc;
    pendingSave = true;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 500);
  }

  // Unsaved text must be written before files are renamed or moved.
  onMount(() => {
    app.flushers.add(flush);
    return () => app.flushers.delete(flush);
  });

  // Reload when the file changes outside the app (another editor, sync).
  onMount(() => {
    const v = app.vault;
    if (!v || !markdown) return;
    return v.on('file-changed', async ({ path: p, external }) => {
      if (p !== path || !external || pendingSave) return;
      const fresh = v.getCachedText(path);
      if (fresh == null || fresh === text) return;
      text = fresh;
      editor?.replaceDoc(fresh);
      if (visible) app.notify(t('notice.externalChange', { name: stem(path) }));
    });
  });

  onDestroy(() => {
    void flush();
    if (app.activeEditor && editorHandle === app.activeEditor) app.activeEditor = null;
  });

  // Commands talk to the editor of the visible tab in the focused pane.
  const editorHandle = {
    insert: (s: string) => editor?.insert(s),
    wrap: (a: string, b: string) => editor?.wrap(a, b),
    toggleTask: () => editor?.toggleTask(),
    focus: () => editor?.focus(),
    scrollToLine: (n: number) => editor?.scrollToLine(n),
  };
  $effect(() => {
    if (visible && mode === 'edit' && editorReady && app.activePane === paneIndex) app.activeEditor = editorHandle;
    else if (app.activeEditor === editorHandle) app.activeEditor = null;
  });

  // Jump to a heading, block or line when asked (link with #subpath, search result, outline).
  let lastNonce = -1;
  $effect(() => {
    const nonce = tab.nonce;
    const target = tab.target;
    if (nonce === lastNonce || text == null) return;
    if (mode === 'edit' && !editorReady) return;
    if (mode === 'read' && !reader) return; // the reading view is still loading
    lastNonce = nonce;
    if (!target) {
      if (mode === 'edit' && visible && text === '') tick().then(() => focusTitleOrEditor());
      return;
    }
    const line = target.line ?? (target.subpath ? app.findSubpathLine(path, target.subpath) : null);
    if (line == null) return;
    tick().then(() => {
      if (mode === 'edit') editor?.scrollToLine(line);
      else reader?.scrollToLine(line, target.subpath);
    });
  });

  function focusTitleOrEditor() {
    const input = scroller?.querySelector<HTMLInputElement>('.note-title');
    if (input && titleValue.startsWith(t('note.untitled'))) {
      input.focus();
      input.select();
    } else editor?.focus();
  }

  let committing = false;
  async function commitTitle() {
    const name = titleValue.trim();
    // Already renamed (this view is about to be replaced) or nothing changed.
    if (committing || !app.vault?.has(path)) return;
    if (!name || name === stem(path)) {
      titleValue = stem(path);
      return;
    }
    committing = true;
    try {
      await app.renameTo(path, name, extname(path));
    } finally {
      committing = false;
    }
  }

  function toggleTaskLine(line: number) {
    if (text == null) return;
    const lines = text.split('\n');
    const l = lines[line];
    if (l === undefined) return;
    lines[line] = l.replace(/^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])\]/, (_m, a, c) => `${a}${c === ' ' ? 'x' : ' '}]`);
    const next = lines.join('\n');
    if (next === text) return;
    onChange(next);
    editor?.replaceDoc(next);
  }

  const crumbs = $derived(dirname(path).split('/').filter(Boolean));
</script>

<div class="note-header">
  <button class="icon-btn flip-rtl" title={t('cmd.back')} disabled={!tab.back.length} onclick={() => app.goBack()}><Icon name="back" size={15} /></button>
  <button class="icon-btn flip-rtl" title={t('cmd.forward')} disabled={!tab.forward.length} onclick={() => app.goForward()}><Icon name="forward" size={15} /></button>
  <span class="crumbs">{crumbs.join(' / ')}{crumbs.length ? ' / ' : ''}{markdown ? stem(path) : basename(path)}</span>
  {#if markdown}
    <button class="icon-btn" title={mode === 'edit' ? t('note.switchToRead') : t('note.switchToEdit')} onclick={() => app.toggleMode()}>
      <Icon name={mode === 'edit' ? 'read' : 'edit'} size={15} />
    </button>
  {/if}
  <button class="icon-btn" title={t('files.openRight')} onclick={() => app.openFile(path, { where: 'right' })}><Icon name="split" size={15} /></button>
</div>

<div class="note-scroll" class:readable={app.settings.readableWidth} bind:this={scroller}>
  {#if !markdown}
    <FileView {path} />
  {:else if error}
    <div class="empty-hint">{t('notice.error', { message: error })}</div>
  {:else if text != null}
    <div class="note-inner">
      <input
        class="note-title"
        bind:value={titleValue}
        placeholder={t('note.untitled')}
        dir="auto"
        spellcheck="false"
        onblur={commitTitle}
        onkeydown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void commitTitle().then(() => editor?.focus());
          } else if (e.key === 'Escape') {
            titleValue = stem(path);
            editor?.focus();
          }
        }}
      />
      <div style:display={mode === 'edit' ? 'block' : 'none'}>
        <Editor bind:this={editor} {path} initial={text} {onChange} onReady={() => (editorReady = true)} />
      </div>
      {#if mode === 'read'}
        {#await loadReader() then { default: Reader }}
          <Reader bind:this={reader} {path} {text} onToggleTask={toggleTaskLine} />
        {/await}
      {/if}
    </div>
  {/if}
</div>

