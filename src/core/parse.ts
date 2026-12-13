// SPDX-License-Identifier: MIT
// Reads a Markdown note and pulls out what the index needs: links, embeds,
// tags, headings, block ids, tasks and properties. Content inside code blocks
// and inline code is ignored.
import type { HeadingRef, LinkRef, NoteMeta, TagRef, TaskRef } from './types';
import { frontmatterAliases, frontmatterTags, readFrontmatter } from './frontmatter';

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/d;
const WIKILINK = /(!?)\[\[([^\[\]\n]+?)\]\]/g;
const MDLINK = /(!?)\[((?:[^\[\]\n]|\[[^\[\]\n]*\])*)\]\((<[^>\n]+>|[^()\s]+(?:\([^()\s]*\)[^()\s]*)*)(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'))?\)/g;
const TAG = /(^|[\s(,;:!?"'，。、；：！？（）「」『』“”‘’])#([\p{L}\p{N}_\-/]+)/gu;
const BLOCK_ID = /(?:^|\s)\^([A-Za-z0-9-]+)[ \t]*$/;
const TASK = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+\[([ xX])\][ \t]+(.*)$/;
// Each Chinese or Japanese character counts as one word (they are written without spaces).
const CJK = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}';
const WORD = new RegExp(`[${CJK}]|(?:(?![${CJK}])[\\p{L}\\p{N}])+(?:['’](?:(?![${CJK}])[\\p{L}\\p{N}])+)*`, 'gu');
const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** Blank out `inline code` so nothing inside it is read as a link or tag. */
export function maskInlineCode(line: string): string {
  return line.replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, (m) => ' '.repeat(m.length));
}

/** Split "Note#Heading|Alias" into its parts. "\|" (used inside tables) counts as "|". */
export function splitWikiInner(inner: string): { target: string; subpath: string; alias: string } {
  const normalized = inner.replace(/\\\|/g, '|');
  const bar = normalized.indexOf('|');
  const left = bar === -1 ? normalized : normalized.slice(0, bar);
  const alias = bar === -1 ? '' : normalized.slice(bar + 1).trim();
  const hash = left.indexOf('#');
  const target = (hash === -1 ? left : left.slice(0, hash)).trim();
  const subpath = hash === -1 ? '' : left.slice(hash + 1).trim();
  return { target, subpath, alias };
}

function decodeMdTarget(raw: string): string {
  let t = raw.startsWith('<') && raw.endsWith('>') ? raw.slice(1, -1) : raw;
  try {
    t = decodeURI(t);
  } catch {
    /* keep as written */
  }
  return t;
}

/** Wiki links only (used for links written inside frontmatter values). */
function scanWikiLinks(line: string, lineNo: number, lineStart: number, out: LinkRef[]) {
  WIKILINK.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = WIKILINK.exec(line))) {
    const { target, subpath, alias } = splitWikiInner(m[2]);
    if (!target && !subpath) continue;
    out.push({
      target,
      subpath,
      alias,
      embed: m[1] === '!',
      kind: 'wiki',
      raw: m[0],
      pos: { line: lineNo, col: m.index, offset: lineStart + m.index },
      length: m[0].length,
    });
  }
}

export function parseNote(text: string): NoteMeta {
  const fm = readFrontmatter(text);
  const links: LinkRef[] = [];
  const tags: TagRef[] = [];
  const headings: HeadingRef[] = [];
  const tasks: TaskRef[] = [];
  const blocks: Record<string, number> = {};
  let wordCount = 0;

  const lines = text.split('\n');
  let offset = 0;
  let fence: { char: string; len: number } | null = null;
  const bodyStart = fm ? fm.lineCount : 0;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const lineStart = offset;
    offset += rawLine.length + 1;
    const line = rawLine.replace(/\r$/, '');

    if (i < bodyStart) {
      // Inside frontmatter: only wiki links count (e.g. "related: '[[Other note]]'").
      if (i > 0 && i < bodyStart - 1) scanWikiLinks(line, i, lineStart, links);
      continue;
    }

    const fenceMatch = FENCE.exec(line);
    if (fence) {
      if (fenceMatch && fenceMatch[1][0] === fence.char && fenceMatch[1].length >= fence.len && line.trim() === fenceMatch[1]) {
        fence = null;
      }
      continue;
    }
    if (fenceMatch) {
      fence = { char: fenceMatch[1][0], len: fenceMatch[1].length };
      continue;
    }

    // Cheap character checks skip the regular expressions a line cannot match.
    const masked = line.includes('`') ? maskInlineCode(line) : line;
    wordCount += masked.match(WORD)?.length ?? 0;
    const hasHash = masked.includes('#');
    const hasBracket = masked.includes('[');

    const h = hasHash ? HEADING.exec(masked) : null;
    if (h) {
      const [s, e] = h.indices![2]!;
      headings.push({ level: h[1].length, text: line.slice(s, e).trim(), pos: { line: i, col: 0, offset: lineStart } });
    }

    if (hasBracket) scanWikiLinks(masked, i, lineStart, links);

    MDLINK.lastIndex = 0;
    let m: RegExpExecArray | null;
    while (hasBracket && (m = MDLINK.exec(masked))) {
      const url = decodeMdTarget(m[3]);
      if (URL_SCHEME.test(url) || url.startsWith('#') || url.startsWith('//')) continue;
      const hash = url.indexOf('#');
      links.push({
        target: hash === -1 ? url : url.slice(0, hash),
        subpath: hash === -1 ? '' : url.slice(hash + 1),
        alias: m[2],
        embed: m[1] === '!',
        kind: 'md',
        raw: line.slice(m.index, m.index + m[0].length),
        pos: { line: i, col: m.index, offset: lineStart + m.index },
        length: m[0].length,
      });
    }

    // Tags: skip anything inside a link so "[[Note#Heading]]" is not a tag.
    const noLinks = !hasHash ? '' : hasBracket ? masked.replace(WIKILINK, (s) => ' '.repeat(s.length)).replace(MDLINK, (s) => ' '.repeat(s.length)) : masked;
    TAG.lastIndex = 0;
    let t: RegExpExecArray | null;
    while (hasHash && (t = TAG.exec(noLinks))) {
      const tag = t[2].replace(/\/+$/, '');
      if (!tag || /^[\d/]+$/.test(tag)) continue; // "#123" is not a tag
      const col = t.index + t[1].length;
      tags.push({ tag, pos: { line: i, col, offset: lineStart + col } });
    }

    const b = line.includes('^') ? BLOCK_ID.exec(line) : null;
    if (b) blocks[b[1]] = line.trim().startsWith('^') ? Math.max(bodyStart, i - 1) : i;

    const task = line.includes('[') ? TASK.exec(line) : null;
    if (task) tasks.push({ done: task[1] !== ' ', text: task[2], line: i });
  }

  const data = fm?.data ?? null;
  return {
    links,
    tags,
    frontmatterTags: frontmatterTags(data),
    headings,
    blocks,
    tasks,
    aliases: frontmatterAliases(data),
    frontmatter: data,
    bodyStartLine: bodyStart,
    wordCount,
  };
}

/** GitHub-style slug used to match "#Heading" links. */
export function headingSlug(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, ' ');
}
