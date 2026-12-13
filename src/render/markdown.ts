// SPDX-License-Identifier: MIT
// Turns a note into safe HTML for the reading view.
import markdownit, { type MarkdownIt, type StateInline, type StateBlock, type StateCore, type Token, type RendererRule } from 'markdown-it';
import footnote from 'markdown-it-footnote';
import katex from 'katex';
import hljs from 'highlight.js/lib/common';
import DOMPurify from 'dompurify';
import { splitWikiInner, headingSlug } from '../core/parse';
import { readFrontmatter } from '../core/frontmatter';

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const escapeAttr = escapeHtml;

const CALLOUT_ICONS: Record<string, string> = {
  note: '✎', info: 'ℹ', tip: '✦', hint: '✦', important: '!', success: '✓', check: '✓', done: '✓',
  question: '?', help: '?', faq: '?', warning: '⚠', caution: '⚠', attention: '⚠', failure: '✕', fail: '✕',
  missing: '✕', danger: '⚡', error: '⚡', bug: '🐞', example: '❖', quote: '❝', cite: '❝', abstract: '☰', summary: '☰', todo: '☐',
};

// ---------------------------------------------------------------- inline rules

function wikilinkRule(state: StateInline, silent: boolean): boolean {
  const src = state.src;
  let pos = state.pos;
  const embed = src.charCodeAt(pos) === 0x21; /* ! */
  if (embed) pos++;
  if (src.charCodeAt(pos) !== 0x5b || src.charCodeAt(pos + 1) !== 0x5b) return false;
  const end = src.indexOf(']]', pos + 2);
  if (end === -1) return false;
  const inner = src.slice(pos + 2, end);
  if (!inner || inner.includes('\n') || inner.includes('[')) return false;
  if (!silent) {
    const token = state.push(embed ? 'wiki_embed' : 'wiki_link', '', 0);
    token.meta = splitWikiInner(inner);
    token.content = inner;
  }
  state.pos = end + 2;
  return true;
}

function tagRule(state: StateInline, silent: boolean): boolean {
  const src = state.src;
  const pos = state.pos;
  if (src.charCodeAt(pos) !== 0x23 /* # */) return false;
  const prev = pos === 0 ? ' ' : src[pos - 1];
  if (!/[\s(,;:!?"'，。、；：！？（）「」『』“”‘’]/.test(prev)) return false;
  const m = /^#([\p{L}\p{N}_\-/]+)/u.exec(src.slice(pos));
  if (!m || /^[\d/]+$/.test(m[1])) return false;
  if (!silent) {
    const token = state.push('tag', '', 0);
    token.content = m[1].replace(/\/+$/, '');
  }
  state.pos += m[0].length;
  return true;
}

function highlightRule(state: StateInline, silent: boolean): boolean {
  const src = state.src;
  const start = state.pos;
  if (src.charCodeAt(start) !== 0x3d || src.charCodeAt(start + 1) !== 0x3d) return false;
  const end = src.indexOf('==', start + 2);
  if (end === -1 || end === start + 2 || src.slice(start + 2, end).includes('\n')) return false;
  if (!silent) {
    state.push('mark_open', 'mark', 1);
    const oldMax = state.posMax;
    state.pos = start + 2;
    state.posMax = end;
    state.md.inline.tokenize(state);
    state.posMax = oldMax;
    state.push('mark_close', 'mark', -1);
  }
  state.pos = end + 2;
  return true;
}

function mathInlineRule(state: StateInline, silent: boolean): boolean {
  const src = state.src;
  const start = state.pos;
  if (src.charCodeAt(start) !== 0x24 /* $ */ || src.charCodeAt(start + 1) === 0x24) return false;
  if (/\s/.test(src[start + 1] ?? ' ')) return false;
  let end = start + 1;
  while ((end = src.indexOf('$', end)) !== -1) {
    if (src[end - 1] === '\\') {
      end++;
      continue;
    }
    break;
  }
  if (end === -1 || /\s/.test(src[end - 1]) || /\d/.test(src[end + 1] ?? '')) return false;
  const body = src.slice(start + 1, end);
  if (!body || body.includes('\n\n')) return false;
  if (!silent) {
    const token = state.push('math_inline', '', 0);
    token.content = body;
  }
  state.pos = end + 1;
  return true;
}

function blockIdRule(state: StateInline, silent: boolean): boolean {
  const src = state.src;
  const pos = state.pos;
  if (src.charCodeAt(pos) !== 0x5e /* ^ */) return false;
  if (pos > 0 && !/\s/.test(src[pos - 1])) return false;
  const m = /^\^([A-Za-z0-9-]+)[ \t]*(?=\n|$)/.exec(src.slice(pos));
  if (!m) return false;
  if (!silent) {
    const token = state.push('block_id', '', 0);
    token.content = m[1];
  }
  state.pos += m[0].length;
  return true;
}

// ---------------------------------------------------------------- block rules

function mathBlockRule(state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean {
  const start = state.bMarks[startLine] + state.tShift[startLine];
  const max = state.eMarks[startLine];
  const first = state.src.slice(start, max);
  if (!first.startsWith('$$')) return false;
  if (silent) return true;
  let content = first.slice(2);
  let line = startLine;
  let closed = false;
  if (content.trimEnd().endsWith('$$') && content.trim().length >= 2) {
    content = content.trimEnd().slice(0, -2);
    closed = true;
  }
  while (!closed && ++line < endLine) {
    const s = state.bMarks[line] + state.tShift[line];
    const text = state.src.slice(s, state.eMarks[line]);
    if (text.trimEnd().endsWith('$$')) {
      content += '\n' + text.trimEnd().slice(0, -2);
      closed = true;
      break;
    }
    content += '\n' + text;
  }
  state.line = line + 1;
  const token = state.push('math_block', 'div', 0);
  token.content = content.trim();
  token.map = [startLine, state.line];
  return true;
}

// ---------------------------------------------------------------- core rules

function calloutRule(state: StateCore) {
  const tokens = state.tokens;
  for (let i = 0; i < tokens.length - 2; i++) {
    if (tokens[i].type !== 'blockquote_open' || tokens[i + 1].type !== 'paragraph_open' || tokens[i + 2].type !== 'inline') continue;
    const inline = tokens[i + 2];
    const m = /^\[!([\w-]+)\]([+-]?)[ \t]*([^\n]*)\n?/.exec(inline.content);
    if (!m) continue;
    const type = m[1].toLowerCase();
    const title = m[3].trim() || type.charAt(0).toUpperCase() + type.slice(1);
    tokens[i].attrJoin('class', `callout callout-${type}`);
    tokens[i].attrSet('data-callout', type);
    if (m[2] === '-') tokens[i].attrSet('data-folded', 'true');
    inline.content = inline.content.slice(m[0].length);
    const titleToken = new state.Token('html_block', '', 0);
    titleToken.content = `<div class="callout-title"><span class="callout-icon">${CALLOUT_ICONS[type] ?? '✎'}</span><span>${escapeHtml(title)}</span></div>\n`;
    if (!inline.content.trim()) {
      // Title only: drop the empty paragraph.
      tokens.splice(i + 1, 3, titleToken);
    } else {
      tokens.splice(i + 1, 0, titleToken);
    }
  }
}

function taskRule(state: StateCore) {
  const tokens = state.tokens;
  for (let i = 2; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type !== 'inline' || tokens[i - 1].type !== 'paragraph_open' || tokens[i - 2].type !== 'list_item_open') continue;
    const first = tok.children?.[0];
    if (!first || first.type !== 'text') continue;
    const m = /^\[([ xX])\][ \t]+/.exec(first.content);
    if (!m) continue;
    first.content = first.content.slice(m[0].length);
    const checked = m[1] !== ' ';
    const line = tokens[i - 2].map?.[0] ?? -1;
    const box = new state.Token('html_inline', '', 0);
    box.content = `<input type="checkbox" class="task-checkbox" data-line="${line}"${checked ? ' checked' : ''}> `;
    tok.children!.unshift(box);
    tokens[i - 2].attrJoin('class', 'task-list-item' + (checked ? ' is-checked' : ''));
  }
}

function headingIdRule(state: StateCore) {
  const tokens = state.tokens;
  for (let i = 0; i < tokens.length - 1; i++) {
    if (tokens[i].type === 'heading_open') {
      tokens[i].attrSet('data-heading', headingSlug(tokens[i + 1].content));
      if (tokens[i].map) tokens[i].attrSet('data-line', String(tokens[i].map![0]));
    }
  }
}

// ---------------------------------------------------------------- the instance

function createRenderer(): MarkdownIt {
  const md: MarkdownIt = markdownit({
    html: true,
    linkify: true,
    breaks: true,
    highlight(code, lang) {
      try {
        if (lang && hljs.getLanguage(lang)) return hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
      } catch {
        /* fall through */
      }
      return escapeHtml(code);
    },
  });
  md.use(footnote);
  md.inline.ruler.before('link', 'wikilink', wikilinkRule);
  md.inline.ruler.before('emphasis', 'highlight', highlightRule);
  md.inline.ruler.after('escape', 'math_inline', mathInlineRule);
  md.inline.ruler.push('tag', tagRule);
  md.inline.ruler.push('block_id', blockIdRule);
  md.block.ruler.before('fence', 'math_block', mathBlockRule, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });
  md.core.ruler.after('block', 'callout', calloutRule);
  md.core.ruler.after('inline', 'task', taskRule);
  md.core.ruler.after('inline', 'heading_id', headingIdRule);

  const r = md.renderer.rules;
  r.wiki_link = (tokens: Token[], idx: number) => {
    const { target, subpath, alias } = tokens[idx].meta as ReturnType<typeof splitWikiInner>;
    const href = target + (subpath ? '#' + subpath : '');
    const text = alias || (subpath ? `${target ? target + ' › ' : ''}${subpath.replace(/#/g, ' › ')}` : target);
    return `<a class="internal-link" data-href="${escapeAttr(href)}" href="#">${escapeHtml(text)}</a>`;
  };
  r.wiki_embed = (tokens: Token[], idx: number) => {
    const { target, subpath, alias } = tokens[idx].meta as ReturnType<typeof splitWikiInner>;
    return `<span class="internal-embed" data-target="${escapeAttr(target)}" data-subpath="${escapeAttr(subpath)}" data-alias="${escapeAttr(alias)}"></span>`;
  };
  r.tag = (tokens: Token[], idx: number) => {
    const tag = tokens[idx].content;
    return `<a class="tag" data-tag="${escapeAttr(tag)}" href="#">#${escapeHtml(tag)}</a>`;
  };
  r.block_id = (tokens: Token[], idx: number) => `<span class="block-anchor" data-block="${escapeAttr(tokens[idx].content)}"></span>`;
  r.math_inline = (tokens: Token[], idx: number) => katex.renderToString(tokens[idx].content, { throwOnError: false, displayMode: false });
  r.math_block = (tokens: Token[], idx: number) =>
    `<div class="math-block">${katex.renderToString(tokens[idx].content, { throwOnError: false, displayMode: true })}</div>\n`;

  // Mark links to other notes and local images so the view can handle them.
  const defaultLinkOpen: RendererRule = r.link_open ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
  const linkOpen: RendererRule = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const href = String(token.attrGet('href') ?? '');
    if (href && !/^[a-z][a-z0-9+.-]*:/i.test(href) && !href.startsWith('#') && !href.startsWith('//')) {
      token.attrSet('data-href', href);
      token.attrSet('href', '#');
      token.attrJoin('class', 'internal-link');
    } else if (/^https?:/i.test(href)) {
      token.attrJoin('class', 'external-link');
    }
    return defaultLinkOpen(tokens, idx, options, env, self);
  };
  r.link_open = linkOpen;
  const defaultImage: RendererRule = r.image!;
  const image: RendererRule = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const src = String(token.attrGet('src') ?? '');
    if (src && !/^(https?:|data:|blob:)/i.test(src)) {
      token.attrSet('data-src', src);
      token.attrSet('src', '');
      token.attrJoin('class', 'local-image');
    }
    return defaultImage(tokens, idx, options, env, self);
  };
  r.image = image;
  return md;
}

let instance: MarkdownIt | null = null;

export function renderMarkdown(text: string): string {
  instance ??= createRenderer();
  const fm = readFrontmatter(text);
  let body = fm ? text.slice(fm.bodyOffset) : text;
  // Comments are only visible in the editor. Keep their line breaks so task
  // checkboxes still point at the right line.
  body = body.replace(/%%[\s\S]*?%%/g, (m) => '\n'.repeat(m.split('\n').length - 1));
  const html = instance.render(body);
  return DOMPurify.sanitize(html, {
    ADD_ATTR: ['data-href', 'data-target', 'data-subpath', 'data-alias', 'data-tag', 'data-heading', 'data-line', 'data-block', 'data-callout', 'data-folded', 'data-src', 'checked', 'type'],
    ADD_TAGS: ['input'],
    FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed', 'form'],
  });
}

/** Line offset added by frontmatter, so task checkboxes map to real lines. */
export function bodyLineOffset(text: string): number {
  const fm = readFrontmatter(text);
  return fm ? fm.lineCount : 0;
}

/** Part of a note for "Note#Heading" or "Note#^block" embeds. */
export function extractSection(text: string, subpath: string): string | null {
  const lines = text.split('\n');
  if (subpath.startsWith('^')) {
    const id = subpath.slice(1);
    const re = new RegExp(`(?:^|\\s)\\^${id.replace(/[-]/g, '\\-')}\\s*$`);
    const at = lines.findIndex((l) => re.test(l));
    if (at === -1) return null;
    let s = at;
    let e = at;
    if (lines[at].trim().startsWith('^')) s = e = Math.max(0, at - 1);
    while (s > 0 && lines[s - 1].trim() !== '' && !/^#{1,6}\s/.test(lines[s])) s--;
    while (e < lines.length - 1 && lines[e + 1].trim() !== '' && !lines[e + 1].trim().startsWith('^')) e++;
    return lines.slice(s, e + 1).join('\n').replace(/\s\^[A-Za-z0-9-]+\s*$/m, '');
  }
  const parts = subpath.split('#').filter(Boolean);
  const want = headingSlug(parts[parts.length - 1] ?? '');
  let start = -1;
  let level = 0;
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^ {0,3}(`{3,}|~{3,})/.test(lines[i])) inFence = !inFence;
    if (inFence) continue;
    const m = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(lines[i]);
    if (!m) continue;
    if (start === -1) {
      if (headingSlug(m[2]) === want) {
        start = i;
        level = m[1].length;
      }
    } else if (m[1].length <= level) {
      return lines.slice(start, i).join('\n');
    }
  }
  return start === -1 ? null : lines.slice(start).join('\n');
}
