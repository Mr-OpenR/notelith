<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { EditorSelection } from '@codemirror/state';
  import { EditorView } from '@codemirror/view';
  import { app } from '../state.svelte';
  import { createEditor, toggleTaskAtCursor, type NoteEditor } from '../../editor/setup';
  import { extname } from '../../core/path';
  import { formatDate } from '../../core/dates';

  let { path, initial, onChange, onReady }: { path: string; initial: string; onChange: (doc: string) => void; onReady?: () => void } = $props();

  let host: HTMLDivElement;
  let ed: NoteEditor | null = null;

  onMount(() => {
    const vault = app.vault!;
    ed = createEditor(host, {
      doc: initial,
      hideMarkup: app.settings.livePreview,
      lineNumbers: app.settings.lineNumbers,
      spellcheck: app.settings.spellcheck,
      placeholder: '…',
      completion: {
        files: () => vault.allFiles().filter((f) => !f.isFolder).map((f) => f.path),
        linkText: (p) => vault.linkTextFor(p, path),
        headings: (target) => {
          const p = vault.resolveLink(target, path);
          return p ? (vault.getMeta(p)?.headings.map((h) => h.text) ?? []) : [];
        },
        tags: () => [...vault.tagCounts()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count),
      },
      resolves: (target) => !!vault.resolveLink(target, path),
      onChange,
      onOpenLink: (link, newTab) => {
        if (link.kind === 'url') return void app.openExternal(link.target);
        void app.openLink(link.target, path, newTab ? 'tab' : 'same');
      },
      onOpenTag: (tag) => {
        app.searchQuery = `tag:#${tag}`;
        app.leftOpen = true;
        app.leftTab = 'search';
      },
      onImage: async (file) => {
        const ext = (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg');
        const base = file.name && file.name !== 'image.png' ? file.name : `Pasted image ${formatDate(new Date(), 'YYYYMMDDHHmmss')}.${ext}`;
        const saved = await app.saveAttachment(extname(base) ? base : `${base}.${ext}`, new Uint8Array(await file.arrayBuffer()));
        return saved ? `![[${vault.linkTextFor(saved, path)}]]` : null;
      },
    });
    onReady?.();
  });

  // Re-colour links when notes are created/deleted, and apply settings live.
  $effect(() => {
    void app.indexVersion;
    ed?.refresh();
  });
  $effect(() => ed?.setHideMarkup(app.settings.livePreview));
  $effect(() => ed?.setLineNumbers(app.settings.lineNumbers));
  $effect(() => ed?.setSpellcheck(app.settings.spellcheck));

  onDestroy(() => ed?.destroy());

  export function replaceDoc(text: string) {
    if (ed && ed.view.state.doc.toString() !== text) ed.replaceDoc(text);
  }
  export function insert(text: string) {
    if (!ed) return;
    const v = ed.view;
    v.dispatch(v.state.replaceSelection(text));
    v.focus();
  }
  export function wrap(before: string, after: string) {
    if (!ed) return;
    const v = ed.view;
    v.dispatch(
      v.state.changeByRange((r) => ({
        changes: [{ from: r.from, insert: before }, { from: r.to, insert: after }],
        range: EditorSelection.range(r.from + before.length, r.to + before.length),
      })),
    );
    v.focus();
  }
  export function toggleTask() {
    if (ed) toggleTaskAtCursor(ed.view);
  }
  export function focus() {
    ed?.view.focus();
  }
  export function scrollToLine(line: number) {
    if (!ed) return;
    const v = ed.view;
    const n = Math.max(1, Math.min(line + 1, v.state.doc.lines));
    const pos = v.state.doc.line(n).from;
    v.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'start', yMargin: 80 }) });
    v.focus();
  }

</script>

<div bind:this={host} class="editor-host"></div>
