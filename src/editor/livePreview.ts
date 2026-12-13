// SPDX-License-Identifier: MIT
// "Live" formatting for the Markdown editor: headings look like headings,
// **bold** looks bold, [[links]] look like links, and the Markdown symbols are
// hidden except on the line you are editing.
import { syntaxTree } from '@codemirror/language';
import { type EditorState, type Extension, Facet, type Range } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view';

export interface LinkInfo {
  /** Text inside the brackets or parentheses, e.g. "Note#Heading". */
  target: string;
  kind: 'wiki' | 'md' | 'url';
  from: number;
  to: number;
}

export interface LivePreviewConfig {
  hideMarkup: boolean;
  /** True when a [[link]] target exists in the vault. */
  resolves: (target: string) => boolean;
}

export const livePreviewConfig = Facet.define<LivePreviewConfig, LivePreviewConfig>({
  combine: (values) => values[values.length - 1] ?? { hideMarkup: true, resolves: () => true },
});

const hide = Decoration.replace({});
const mark = (cls: string) => Decoration.mark({ class: cls });
const line = (cls: string) => Decoration.line({ class: cls });

class CheckboxWidget extends WidgetType {
  constructor(readonly checked: boolean, readonly pos: number) {
    super();
  }
  override eq(other: CheckboxWidget) {
    return other.checked === this.checked && other.pos === this.pos;
  }
  override toDOM(view: EditorView) {
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.className = 'cm-nl-checkbox';
    box.checked = this.checked;
    box.addEventListener('mousedown', (e) => e.preventDefault());
    box.addEventListener('click', (e) => {
      e.preventDefault();
      view.dispatch({ changes: { from: this.pos + 1, to: this.pos + 2, insert: this.checked ? ' ' : 'x' } });
    });
    return box;
  }
  override ignoreEvent() {
    return false;
  }
}

class BulletWidget extends WidgetType {
  override eq() {
    return true;
  }
  override toDOM() {
    const s = document.createElement('span');
    s.className = 'cm-nl-bullet';
    s.textContent = '•';
    return s;
  }
}
const bullet = Decoration.replace({ widget: new BulletWidget() });

const WIKI = /!?\[\[([^\[\]\n]+?)\]\]/g;
const TAG = /(^|[\s(,;:!?"'，。、；：！？（）「」『』“”‘’])(#[\p{L}\p{N}_\-/]+)/gu;
const HIGHLIGHT = /==([^=\n]+)==/g;
const COMMENT = /%%[\s\S]*?%%/g;
const BLOCK_ID = /(\s)(\^[A-Za-z0-9-]+)[ \t]*$/gm;
const MATH = /\$\$[\s\S]+?\$\$|(?<![\\$])\$(?!\s)[^$\n]+?(?<!\s)\$(?!\d)/g;

/** Line numbers (1-based) that hold a selection or cursor. */
function activeLines(state: EditorState): Set<number> {
  const lines = new Set<number>();
  for (const r of state.selection.ranges) {
    const a = state.doc.lineAt(r.from).number;
    const b = state.doc.lineAt(r.to).number;
    for (let n = a; n <= b; n++) lines.add(n);
  }
  return lines;
}

/** End of the frontmatter block (character offset), or 0 when there is none. */
function frontmatterEnd(state: EditorState): number {
  const doc = state.doc;
  if (doc.lines < 2 || doc.line(1).text.trimEnd() !== '---') return 0;
  for (let n = 2; n <= Math.min(doc.lines, 500); n++) {
    const t = doc.line(n).text.trimEnd();
    if (t === '---' || t === '...') return doc.line(n).to;
  }
  return 0;
}

function build(view: EditorView): DecorationSet {
  const { state } = view;
  const cfg = state.facet(livePreviewConfig);
  const hideOn = cfg.hideMarkup && view.hasFocus !== undefined;
  const active = activeLines(state);
  const onActive = (pos: number) => active.has(state.doc.lineAt(pos).number);
  const decos: Range<Decoration>[] = [];
  const code: [number, number][] = [];
  const fmEnd = frontmatterEnd(state);

  const hideIf = (from: number, to: number) => {
    if (hideOn && from < to && !onActive(from)) decos.push(hide.range(from, to));
    else if (from < to) decos.push(mark('cm-nl-formatting').range(from, to));
  };

  if (fmEnd) {
    for (let p = 0; p <= fmEnd; ) {
      const l = state.doc.lineAt(p);
      decos.push(line('cm-nl-frontmatter').range(l.from));
      p = l.to + 1;
    }
    code.push([0, fmEnd]);
  }

  for (const { from, to } of view.visibleRanges) {
    // Pass 1: where is code? Nothing inside code is a link or tag.
    const codeOnly: [number, number][] = [];
    syntaxTree(state).iterate({
      from,
      to,
      enter: (node) => {
        if (node.name === 'InlineCode' || node.name === 'FencedCode' || node.name === 'CodeBlock') {
          codeOnly.push([node.from, node.to]);
          return false;
        }
      },
    });
    const text = state.doc.sliceString(from, to);
    const overlaps = (list: [number, number][], a: number, b: number) => list.some(([s, e]) => a < e && b > s);
    for (const m of text.matchAll(COMMENT)) codeOnly.push([from + m.index!, from + m.index! + m[0].length]);
    // [[wiki links]] are found before the Markdown grammar, which would read their inner [..] as a normal link.
    const wiki: [number, number][] = [];
    for (const m of text.matchAll(WIKI)) {
      const a = from + m.index!;
      if (!overlaps(codeOnly, a, a + m[0].length)) wiki.push([a, a + m[0].length]);
    }

    syntaxTree(state).iterate({
      from,
      to,
      enter: (node) => {
        const name = node.name;
        if (node.to <= fmEnd) return;
        if ((name === 'Link' || name === 'Image' || name === 'URL' || name === 'LinkMark') && overlaps(wiki, node.from, node.to)) return false;
        const h = /^ATXHeading(\d)$/.exec(name);
        if (h) {
          decos.push(line(`cm-nl-h${h[1]}`).range(state.doc.lineAt(node.from).from));
          return;
        }
        switch (name) {
          case 'HeaderMark': {
            const after = state.doc.sliceString(node.to, node.to + 1) === ' ' ? 1 : 0;
            if (state.doc.lineAt(node.from).from === node.from) hideIf(node.from, node.to + after);
            else hideIf(node.from - (state.doc.sliceString(node.from - 1, node.from) === ' ' ? 1 : 0), node.to);
            break;
          }
          case 'StrongEmphasis':
            decos.push(mark('cm-nl-strong').range(node.from, node.to));
            break;
          case 'Emphasis':
            decos.push(mark('cm-nl-em').range(node.from, node.to));
            break;
          case 'Strikethrough':
            decos.push(mark('cm-nl-strike').range(node.from, node.to));
            break;
          case 'EmphasisMark':
          case 'StrikethroughMark':
            hideIf(node.from, node.to);
            break;
          case 'InlineCode':
            decos.push(mark('cm-nl-code').range(node.from, node.to));
            code.push([node.from, node.to]);
            break;
          case 'CodeMark':
            if (node.node.parent?.name === 'InlineCode') hideIf(node.from, node.to);
            break;
          case 'FencedCode':
          case 'CodeBlock': {
            code.push([node.from, node.to]);
            for (let p = node.from; p <= node.to; ) {
              const l = state.doc.lineAt(p);
              decos.push(line('cm-nl-codeblock').range(l.from));
              p = l.to + 1;
            }
            return false;
          }
          case 'Blockquote':
            for (let p = node.from; p <= node.to; ) {
              const l = state.doc.lineAt(p);
              decos.push(line('cm-nl-quote').range(l.from));
              p = l.to + 1;
            }
            break;
          case 'QuoteMark':
          case 'HorizontalRule':
            decos.push(mark('cm-nl-formatting').range(node.from, node.to));
            break;
          case 'Link': {
            // "> [!note] Title" starts a callout, not a link.
            if (state.doc.sliceString(node.from, node.from + 2) === '[!' && /^\s*>/.test(state.doc.lineAt(node.from).text)) {
              decos.push(mark('cm-nl-formatting').range(node.from, node.to));
              return false;
            }
            const marks = node.node.getChildren('LinkMark');
            const url = node.node.getChild('URL');
            if (marks.length >= 2) {
              const textFrom = marks[0].to;
              const textTo = marks[1].from;
              if (textTo > textFrom) decos.push(mark('cm-nl-link').range(textFrom, textTo));
              hideIf(marks[0].from, marks[0].to);
              hideIf(marks[1].from, node.to);
            } else if (url) {
              decos.push(mark('cm-nl-link').range(url.from, url.to));
            }
            code.push([node.from, node.to]);
            return false;
          }
          case 'URL':
            decos.push(mark('cm-nl-link').range(node.from, node.to));
            break;
          case 'ListMark': {
            const text = state.doc.sliceString(node.from, node.to);
            const isTask = node.node.parent?.getChild('Task');
            if (isTask) {
              if (hideOn && !onActive(node.from)) decos.push(hide.range(node.from, node.to + 1));
              else decos.push(mark('cm-nl-bullet').range(node.from, node.to));
            } else if (/^[-*+]$/.test(text) && hideOn && !onActive(node.from)) {
              decos.push(bullet.range(node.from, node.to));
            } else {
              decos.push(mark('cm-nl-bullet').range(node.from, node.to));
            }
            break;
          }
          case 'TaskMarker': {
            const checked = /x/i.test(state.doc.sliceString(node.from, node.to));
            if (hideOn && !onActive(node.from)) {
              decos.push(Decoration.replace({ widget: new CheckboxWidget(checked, node.from) }).range(node.from, node.to));
            } else {
              decos.push(mark('cm-nl-formatting').range(node.from, node.to));
            }
            break;
          }
        }
      },
    });

    // Things the Markdown grammar does not know: [[links]], #tags, ==marks==, %%comments%%, $math$.
    const inCode = (a: number, b: number) => overlaps(code, a, b);
    for (const m of text.matchAll(COMMENT)) {
      const a = from + m.index!;
      decos.push(mark('cm-nl-comment').range(a, a + m[0].length));
      code.push([a, a + m[0].length]);
    }
    for (const m of text.matchAll(WIKI)) {
      const a = from + m.index!;
      const b = a + m[0].length;
      if (overlaps(codeOnly, a, b)) continue;
      const inner = m[1];
      const bang = m[0].startsWith('!') ? 1 : 0;
      const bar = inner.search(/(?<!\\)\|/);
      const target = (bar === -1 ? inner : inner.slice(0, bar)).split('#')[0];
      const ok = !target || cfg.resolves(target);
      const cls = 'cm-nl-link' + (ok ? '' : ' unresolved');
      const innerFrom = a + bang + 2;
      const innerTo = b - 2;
      if (bar !== -1 && !bang && hideOn && !onActive(a)) {
        decos.push(hide.range(a, innerFrom + bar + 1));
        decos.push(mark(cls).range(innerFrom + bar + 1, innerTo));
        decos.push(hide.range(innerTo, b));
      } else {
        hideIf(a, innerFrom);
        decos.push(mark(cls).range(innerFrom, innerTo));
        hideIf(innerTo, b);
      }
      code.push([a, b]);
    }
    for (const m of text.matchAll(TAG)) {
      const a = from + m.index! + m[1].length;
      const b = a + m[2].length;
      if (inCode(a, b) || /^#[\d/]+$/.test(m[2]) || state.doc.lineAt(a).from === a && /^#\s/.test(state.doc.sliceString(a, a + 2))) continue;
      decos.push(mark('cm-nl-tag').range(a, b));
    }
    for (const m of text.matchAll(BLOCK_ID)) {
      const a = from + m.index! + m[1].length;
      if (!inCode(a, a + m[2].length)) decos.push(mark('cm-nl-formatting').range(a, a + m[2].length));
    }
    for (const m of text.matchAll(HIGHLIGHT)) {
      const a = from + m.index!;
      const b = a + m[0].length;
      if (inCode(a, b)) continue;
      hideIf(a, a + 2);
      decos.push(mark('cm-nl-mark').range(a + 2, b - 2));
      hideIf(b - 2, b);
    }
    for (const m of text.matchAll(MATH)) {
      const a = from + m.index!;
      const b = a + m[0].length;
      if (inCode(a, b)) continue;
      decos.push(mark('cm-nl-math').range(a, b));
    }
  }
  return Decoration.set(decos, true);
}

export const livePreview: Extension = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = build(view);
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged || u.startState.facet(livePreviewConfig) !== u.state.facet(livePreviewConfig) || syntaxTree(u.startState) !== syntaxTree(u.state)) {
        this.decorations = build(u.view);
      }
    }
  },
  { decorations: (v) => v.decorations },
);

/** Find a link at a document position (for Ctrl+click). */
export function linkAt(state: EditorState, pos: number): LinkInfo | null {
  const l = state.doc.lineAt(pos);
  const text = l.text;
  const at = pos - l.from;
  for (const m of text.matchAll(WIKI)) {
    if (at >= m.index! && at <= m.index! + m[0].length) {
      const inner = m[1];
      const bar = inner.search(/(?<!\\)\|/);
      return { target: bar === -1 ? inner : inner.slice(0, bar), kind: 'wiki', from: l.from + m.index!, to: l.from + m.index! + m[0].length };
    }
  }
  for (const m of text.matchAll(/!?\[[^\]\n]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    if (at >= m.index! && at <= m.index! + m[0].length) {
      const url = m[1].replace(/^<|>$/g, '');
      return { target: url, kind: /^[a-z][a-z0-9+.-]*:/i.test(url) ? 'url' : 'md', from: l.from + m.index!, to: l.from + m.index! + m[0].length };
    }
  }
  for (const m of text.matchAll(/https?:\/\/[^\s<>()\]]+/g)) {
    if (at >= m.index! && at <= m.index! + m[0].length) return { target: m[0], kind: 'url', from: l.from + m.index!, to: l.from + m.index! + m[0].length };
  }
  return null;
}

/** Find a #tag at a position. */
export function tagAt(state: EditorState, pos: number): string | null {
  const l = state.doc.lineAt(pos);
  const at = pos - l.from;
  for (const m of l.text.matchAll(TAG)) {
    const a = m.index! + m[1].length;
    if (at >= a && at <= a + m[2].length) return m[2].slice(1);
  }
  return null;
}

/** True when the cursor's line shows its raw Markdown (so clicks should edit, not follow). */
export function lineIsRevealed(state: EditorState, pos: number): boolean {
  return activeLines(state).has(state.doc.lineAt(pos).number);
}
