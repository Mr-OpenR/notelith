// SPDX-License-Identifier: MIT
// Suggestions while typing: note names after "[[", headings after "[[Note#",
// and existing tags after "#".
import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import { fuzzyMatch } from '../core/search';

export interface CompletionSourceData {
  /** All files in the vault (vault-relative paths). */
  files(): string[];
  /** Link text to insert for a path, e.g. "Note" or "Folder/Note". */
  linkText(path: string): string;
  /** Headings of the note a link target points to. */
  headings(target: string): string[];
  tags(): { tag: string; count: number }[];
}

export function noteCompletions(data: CompletionSourceData) {
  return (ctx: CompletionContext): CompletionResult | null => {
    const line = ctx.state.doc.lineAt(ctx.pos);
    const before = line.text.slice(0, ctx.pos - line.from);

    // [[Note#Heading
    const head = /\[\[([^\[\]|#\n]*)#([^\[\]|#\n]*)$/.exec(before);
    if (head) {
      const from = ctx.pos - head[2].length;
      const options: Completion[] = data.headings(head[1]).map((h) => ({ label: h, type: 'heading', apply: closeLink(ctx, h) }));
      return options.length ? { from, options, filter: true } : null;
    }

    // [[Note
    const link = /\[\[([^\[\]|#\n]*)$/.exec(before);
    if (link) {
      const query = link[1];
      const from = ctx.pos - query.length;
      const scored: { path: string; score: number }[] = [];
      for (const path of data.files()) {
        const display = path.replace(/\.md$/i, '');
        const m = fuzzyMatch(query, display);
        if (m) scored.push({ path, score: m.score + (path.toLowerCase().endsWith('.md') ? 5 : 0) });
      }
      scored.sort((a, b) => b.score - a.score);
      const options: Completion[] = scored.slice(0, 60).map(({ path }) => {
        const text = data.linkText(path);
        const name = text.split('/').pop()!;
        return {
          label: name,
          detail: text.includes('/') ? text.slice(0, text.length - name.length - 1) : undefined,
          type: /\.md$/i.test(path) ? 'text' : 'variable',
          apply: closeLink(ctx, text),
        };
      });
      if (query.trim() && !options.some((o) => o.label.toLowerCase() === query.trim().toLowerCase())) {
        options.push({ label: query.trim(), detail: '+ new', type: 'keyword', apply: closeLink(ctx, query.trim()), boost: -99 });
      }
      return { from, options, filter: false };
    }

    // #tag (not a heading "# ", not inside a word)
    const tag = /(^|[\s(,;，。、；：（])#([\p{L}\p{N}_\-/]*)$/u.exec(before);
    if (tag && (tag[2].length > 0 || ctx.explicit)) {
      const from = ctx.pos - tag[2].length;
      const options: Completion[] = data.tags().map((t) => ({ label: t.tag, detail: String(t.count), type: 'constant' }));
      return options.length ? { from, options, filter: true } : null;
    }
    return null;
  };
}

/** Insert the text and make sure the link ends with "]]", placing the cursor after it. */
function closeLink(ctx: CompletionContext, text: string) {
  return (view: import('@codemirror/view').EditorView, _c: Completion, from: number, to: number) => {
    const after = view.state.doc.sliceString(to, to + 2);
    const insert = after === ']]' ? text : text + ']]';
    view.dispatch({
      changes: { from, to, insert },
      selection: { anchor: from + text.length + 2 },
    });
    void ctx;
  };
}
