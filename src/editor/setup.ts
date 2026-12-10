// SPDX-License-Identifier: MIT
// Builds a CodeMirror editor for one note.
import { Compartment, EditorSelection, EditorState, type Extension } from '@codemirror/state';
import { EditorView, drawSelection, dropCursor, highlightSpecialChars, keymap, lineNumbers, placeholder, rectangularSelection } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { indentUnit, syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { autocompletion, completionKeymap, startCompletion } from '@codemirror/autocomplete';
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import { tags as t } from '@lezer/highlight';
import { livePreview, livePreviewConfig, linkAt, lineIsRevealed, tagAt, type LinkInfo } from './livePreview';
import { noteCompletions, type CompletionSourceData } from './completion';

export interface EditorOptions {
  doc: string;
  hideMarkup: boolean;
  lineNumbers: boolean;
  spellcheck: boolean;
  placeholder: string;
  completion: CompletionSourceData;
  resolves: (target: string) => boolean;
  onChange: (doc: string) => void;
  onFocus?: () => void;
  onOpenLink: (link: LinkInfo, newTab: boolean) => void;
  onOpenTag: (tag: string) => void;
  /** Save a pasted/dropped image; returns the text to insert (e.g. "![[name.png]]"). */
  onImage: (file: File) => Promise<string | null>;
}

// Code inside fenced blocks keeps simple, readable colours.
const codeHighlight = HighlightStyle.define([
  { tag: t.keyword, color: 'var(--cm-keyword, #8250df)' },
  { tag: [t.string, t.special(t.string)], color: 'var(--cm-string, #0a7a4b)' },
  { tag: [t.number, t.bool, t.null], color: 'var(--cm-number, #b35900)' },
  { tag: t.comment, color: 'var(--text-faint)', fontStyle: 'italic' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: 'var(--cm-fn, #0550ae)' },
  { tag: t.typeName, color: 'var(--cm-type, #953800)' },
]);

function toggleWrap(view: EditorView, marker: string): boolean {
  const changes = view.state.changeByRange((range) => {
    const text = view.state.sliceDoc(range.from, range.to);
    const before = view.state.sliceDoc(range.from - marker.length, range.from);
    const after = view.state.sliceDoc(range.to, range.to + marker.length);
    if (before === marker && after === marker) {
      return {
        changes: [{ from: range.from - marker.length, to: range.from }, { from: range.to, to: range.to + marker.length }],
        range: EditorSelection.range(range.from - marker.length, range.to - marker.length),
      };
    }
    return {
      changes: { from: range.from, to: range.to, insert: marker + text + marker },
      range: EditorSelection.range(range.from + marker.length, range.to + marker.length),
    };
  });
  view.dispatch(changes, { userEvent: 'input' });
  return true;
}

export function toggleTaskAtCursor(view: EditorView): boolean {
  const { state } = view;
  const changes = [];
  const seen = new Set<number>();
  for (const r of state.selection.ranges) {
    const line = state.doc.lineAt(r.head);
    if (seen.has(line.number)) continue;
    seen.add(line.number);
    const m = /^(\s*)([-*+]|\d+[.)])(\s+)\[([ xX])\]/.exec(line.text);
    if (m) {
      const pos = line.from + m[1].length + m[2].length + m[3].length + 1;
      changes.push({ from: pos, to: pos + 1, insert: m[4] === ' ' ? 'x' : ' ' });
      continue;
    }
    const list = /^(\s*)([-*+]|\d+[.)])(\s+)/.exec(line.text);
    if (list) changes.push({ from: line.from + list[0].length, insert: '[ ] ' });
    else {
      const indent = /^\s*/.exec(line.text)![0].length;
      changes.push({ from: line.from + indent, insert: '- [ ] ' });
    }
  }
  view.dispatch({ changes });
  return true;
}

function insertLink(view: EditorView): boolean {
  const r = view.state.selection.main;
  const text = view.state.sliceDoc(r.from, r.to);
  if (/^https?:\/\//.test(text)) {
    view.dispatch({ changes: { from: r.from, to: r.to, insert: `[](${text})` }, selection: { anchor: r.from + 1 } });
  } else {
    view.dispatch({ changes: { from: r.from, to: r.to, insert: `[[${text}]]` }, selection: { anchor: r.from + 2, head: r.from + 2 + text.length } });
    if (!text) startCompletion(view);
  }
  return true;
}

export function createEditor(parent: HTMLElement, opts: EditorOptions) {
  const lp = new Compartment();
  const ln = new Compartment();
  const attrs = new Compartment();

  const lpConfig = (hide: boolean) => livePreviewConfig.of({ hideMarkup: hide, resolves: opts.resolves });

  const extensions: Extension[] = [
    highlightSpecialChars(),
    history(),
    drawSelection(),
    dropCursor(),
    rectangularSelection(),
    highlightSelectionMatches(),
    EditorState.allowMultipleSelections.of(true),
    indentUnit.of('    '),
    EditorView.lineWrapping,
    // Each line picks its own direction, so Arabic and English mix naturally.
    EditorView.perLineTextDirection.of(true),
    markdown({ base: markdownLanguage, codeLanguages: languages, addKeymap: true }),
    syntaxHighlighting(codeHighlight),
    search({ top: true }),
    autocompletion({ override: [noteCompletions(opts.completion)], icons: false, activateOnTyping: true }),
    placeholder(opts.placeholder),
    lp.of(lpConfig(opts.hideMarkup)),
    livePreview,
    ln.of(opts.lineNumbers ? lineNumbers() : []),
    attrs.of(EditorView.contentAttributes.of({ spellcheck: String(opts.spellcheck), autocorrect: 'off', autocapitalize: 'sentences' })),
    keymap.of([
      { key: 'Mod-b', run: (v) => toggleWrap(v, '**') },
      { key: 'Mod-i', run: (v) => toggleWrap(v, '*') },
      { key: 'Mod-Shift-h', run: (v) => toggleWrap(v, '==') },
      { key: 'Mod-k', run: insertLink },
      { key: 'Mod-Enter', run: toggleTaskAtCursor },
      ...completionKeymap,
      ...searchKeymap,
      ...historyKeymap,
      ...defaultKeymap,
      indentWithTab,
    ]),
    // Typing "[[" adds the closing "]]" and opens suggestions.
    EditorView.inputHandler.of((view, from, to, text) => {
      if (text === '[' && view.state.sliceDoc(from - 1, from) === '[' && view.state.sliceDoc(to, to + 2) !== ']]') {
        view.dispatch({ changes: { from, to, insert: '[]]' }, selection: { anchor: from + 1 } });
        startCompletion(view);
        return true;
      }
      return false;
    }),
    EditorView.updateListener.of((u) => {
      if (u.docChanged) opts.onChange(u.state.doc.toString());
      if (u.focusChanged && u.view.hasFocus) opts.onFocus?.();
    }),
    EditorView.domEventHandlers({
      mousedown(e, view) {
        if (e.button !== 0) return false;
        const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
        if (pos == null) return false;
        const mod = e.ctrlKey || e.metaKey;
        const follow = mod || !lineIsRevealed(view.state, pos);
        if (!follow) return false;
        const link = linkAt(view.state, pos);
        if (link) {
          // Only follow when the click is on the visible link text.
          const target = e.target as HTMLElement;
          if (!mod && !target.closest('.cm-nl-link')) return false;
          e.preventDefault();
          opts.onOpenLink(link, mod);
          return true;
        }
        const tag = tagAt(view.state, pos);
        if (tag && (mod || (e.target as HTMLElement).closest('.cm-nl-tag'))) {
          e.preventDefault();
          opts.onOpenTag(tag);
          return true;
        }
        return false;
      },
      paste(e, view) {
        const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
        if (!files.length) return false;
        e.preventDefault();
        void insertImages(view, files, opts.onImage);
        return true;
      },
      drop(e, view) {
        const files = [...(e.dataTransfer?.files ?? [])].filter((f) => f.type.startsWith('image/'));
        if (files.length) {
          e.preventDefault();
          const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
          if (pos != null) view.dispatch({ selection: { anchor: pos } });
          void insertImages(view, files, opts.onImage);
          return true;
        }
        // A note dragged from the file list: insert a link to it.
        const path = e.dataTransfer?.getData('application/x-notelith-path');
        if (path) {
          e.preventDefault();
          const pos = view.posAtCoords({ x: e.clientX, y: e.clientY }) ?? view.state.selection.main.head;
          const text = `[[${opts.completion.linkText(path)}]]`;
          view.dispatch({ changes: { from: pos, insert: text }, selection: { anchor: pos + text.length } });
          view.focus();
          return true;
        }
        return false;
      },
    }),
  ];

  const view = new EditorView({ parent, state: EditorState.create({ doc: opts.doc, extensions }) });

  return {
    view,
    setHideMarkup(hide: boolean) {
      view.dispatch({ effects: lp.reconfigure(lpConfig(hide)) });
    },
    setLineNumbers(on: boolean) {
      view.dispatch({ effects: ln.reconfigure(on ? lineNumbers() : []) });
    },
    setSpellcheck(on: boolean) {
      view.dispatch({ effects: attrs.reconfigure(EditorView.contentAttributes.of({ spellcheck: String(on) })) });
    },
    /** Replace the whole text (after an outside change) while keeping the cursor nearby. */
    replaceDoc(text: string) {
      const head = Math.min(view.state.selection.main.head, text.length);
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, selection: { anchor: head }, annotations: [] });
    },
    /** Re-check which links exist (after notes were created or removed). */
    refresh() {
      view.dispatch({ effects: lp.reconfigure(lpConfig(view.state.facet(livePreviewConfig).hideMarkup)) });
    },
    destroy() {
      view.destroy();
    },
  };
}

async function insertImages(view: EditorView, files: File[], save: (f: File) => Promise<string | null>) {
  const parts: string[] = [];
  for (const f of files) {
    const text = await save(f);
    if (text) parts.push(text);
  }
  if (!parts.length) return;
  const insert = parts.join('\n');
  const pos = view.state.selection.main.head;
  view.dispatch({ changes: { from: pos, insert }, selection: { anchor: pos + insert.length } });
}

export type NoteEditor = ReturnType<typeof createEditor>;
