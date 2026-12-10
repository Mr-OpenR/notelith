// SPDX-License-Identifier: MIT
// YAML frontmatter ("properties") at the top of a note:
//   ---
//   tags: [idea, project]
//   ---
import { parse as parseYaml, parseDocument } from 'yaml';

export interface FrontmatterBlock {
  /** Raw YAML between the fences. */
  yaml: string;
  /** Parsed object, or null when the YAML is invalid or not a mapping. */
  data: Record<string, unknown> | null;
  /** Number of lines taken by the block, including both fences. */
  lineCount: number;
  /** Character offset where the body starts. */
  bodyOffset: number;
}

const OPEN = /^---[ \t]*\r?\n/;

export function readFrontmatter(text: string): FrontmatterBlock | null {
  if (!OPEN.test(text)) return null;
  const lines = text.split('\n');
  for (let i = 1; i < lines.length; i++) {
    const l = lines[i].replace(/\r$/, '');
    if (l === '---' || l === '...') {
      const yaml = lines.slice(1, i).join('\n');
      let data: Record<string, unknown> | null = null;
      try {
        const parsed = parseYaml(yaml);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          data = parsed as Record<string, unknown>;
        } else if (parsed == null) {
          data = {};
        }
      } catch {
        data = null;
      }
      const bodyOffset = lines.slice(0, i + 1).join('\n').length + (i + 1 < lines.length ? 1 : 0);
      return { yaml, data, lineCount: i + 1, bodyOffset };
    }
  }
  return null;
}

/** Turn a "tags"/"aliases" style value (string or list) into a clean string list. */
export function toStringList(value: unknown, splitOnSpaces = false): string[] {
  if (value == null) return [];
  const raw = Array.isArray(value) ? value : [value];
  const out: string[] = [];
  for (const item of raw) {
    if (item == null) continue;
    const s = String(item);
    const parts = splitOnSpaces ? s.split(/[,\s]+/) : s.split(',');
    for (const p of parts) {
      const t = p.trim();
      if (t) out.push(t);
    }
  }
  return out;
}

export function frontmatterTags(data: Record<string, unknown> | null): string[] {
  if (!data) return [];
  return toStringList(data.tags ?? data.tag, true).map((t) => t.replace(/^#/, '')).filter(Boolean);
}

export function frontmatterAliases(data: Record<string, unknown> | null): string[] {
  if (!data) return [];
  return toStringList(data.aliases ?? data.alias);
}

/**
 * Change one property in the note's frontmatter, keeping the rest of the YAML
 * (comments, order) as it was. Pass `undefined` to delete the property.
 */
export function setFrontmatterProperty(text: string, key: string, value: unknown): string {
  const fm = readFrontmatter(text);
  if (!fm) {
    if (value === undefined) return text;
    const doc = parseDocument('');
    doc.contents = doc.createNode({ [key]: value }) as unknown as typeof doc.contents;
    return `---\n${doc.toString().trimEnd()}\n---\n${text}`;
  }
  const doc = parseDocument(fm.yaml);
  if (!doc.contents) doc.contents = doc.createNode({}) as unknown as typeof doc.contents;
  if (value === undefined) doc.delete(key);
  else doc.set(key, value);
  let yaml = doc.toString().trimEnd();
  if (yaml === '{}') yaml = '';
  const body = text.slice(fm.bodyOffset);
  return `---\n${yaml}${yaml ? '\n' : ''}---\n${body}`;
}
