// SPDX-License-Identifier: MIT
// Full-text search across notes, plus fuzzy matching for the quick switcher
// and command palette.
import { basename, stem } from './path';
import type { Vault } from './vault';

export interface SearchHit {
  path: string;
  /** Matching lines (up to a few per note), with match ranges inside `text`. */
  lines: { line: number; text: string; ranges: [number, number][] }[];
  score: number;
}

interface Query {
  terms: string[];
  tags: string[];
  paths: string[];
  files: string[];
}

/**
 * Parse a query. Supports plain words (all must match), "exact phrases",
 * tag:#name, path:folder and file:name.
 */
export function parseQuery(input: string): Query {
  const q: Query = { terms: [], tags: [], paths: [], files: [] };
  const re = /(\w+):("[^"]*"|\S+)|"([^"]*)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(input))) {
    if (m[1]) {
      const value = m[2].replace(/^"|"$/g, '').toLowerCase();
      const key = m[1].toLowerCase();
      if (key === 'tag') q.tags.push(value.replace(/^#/, ''));
      else if (key === 'path') q.paths.push(value);
      else if (key === 'file') q.files.push(value);
      else q.terms.push(m[0].toLowerCase());
    } else if (m[3] !== undefined) {
      if (m[3]) q.terms.push(m[3].toLowerCase());
    } else if (m[4]) {
      if (m[4].startsWith('#') && m[4].length > 1) q.tags.push(m[4].slice(1).toLowerCase());
      else q.terms.push(m[4].toLowerCase());
    }
  }
  return q;
}

/** Remove accents so "cafe" finds "café", and Arabic diacritics so plain text finds vowelled text. */
export function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ًͯ-ٰٟ]/g, '')
    .replace(/[إأآ]/g, 'ا')
    .toLowerCase();
}

export function searchVault(vault: Vault, input: string, limit = 200): SearchHit[] {
  const q = parseQuery(input);
  if (!q.terms.length && !q.tags.length && !q.paths.length && !q.files.length) return [];
  const terms = q.terms.map(fold);
  const tagged = q.tags.length ? new Set(q.tags.flatMap((t) => vault.notesWithTag(t))) : null;
  const hits: SearchHit[] = [];

  for (const path of vault.markdownFiles()) {
    const lowerPath = path.toLowerCase();
    if (tagged && !tagged.has(path)) continue;
    if (q.paths.some((p) => !lowerPath.includes(p))) continue;
    if (q.files.some((f) => !basename(lowerPath).includes(f))) continue;
    const text = vault.getCachedText(path);
    if (text == null) continue;
    const folded = fold(text);
    const title = fold(stem(path));
    if (!terms.every((t) => folded.includes(t) || title.includes(t))) continue;

    let score = 0;
    for (const t of terms) {
      if (title === t) score += 50;
      else if (title.includes(t)) score += 20;
      score += Math.min(10, folded.split(t).length - 1);
    }
    const lines: SearchHit['lines'] = [];
    if (terms.length) {
      const all = text.split('\n');
      for (let i = 0; i < all.length && lines.length < 5; i++) {
        const lf = fold(all[i]);
        // Folding can change length for some scripts; only show ranges when it doesn't.
        const sameLength = lf.length === all[i].length;
        const ranges: [number, number][] = [];
        for (const t of terms) {
          let from = 0;
          let idx: number;
          while (t && (idx = lf.indexOf(t, from)) !== -1) {
            if (sameLength) ranges.push([idx, idx + t.length]);
            from = idx + t.length;
            if (!sameLength) break;
          }
        }
        if (ranges.length || (!sameLength && terms.some((t) => lf.includes(t)))) {
          lines.push({ line: i, text: all[i], ranges: ranges.sort((a, b) => a[0] - b[0]) });
        }
      }
    }
    hits.push({ path, lines, score });
  }
  return hits.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path)).slice(0, limit);
}

/**
 * Fuzzy match: every character of `query` must appear in `text` in order.
 * Returns a score (higher is better) and matched positions, or null.
 */
export function fuzzyMatch(query: string, text: string): { score: number; positions: number[] } | null {
  const q = fold(query.trim());
  if (!q) return { score: 0, positions: [] };
  const t = fold(text);
  if (t.length !== text.length) {
    const idx = t.indexOf(q);
    return idx === -1 ? null : { score: 100 - idx, positions: [] };
  }
  const positions: number[] = [];
  let score = 0;
  let ti = 0;
  let prev = -2;
  for (const ch of q) {
    if (ch === ' ') continue;
    const found = t.indexOf(ch, ti);
    if (found === -1) return null;
    positions.push(found);
    if (found === prev + 1) score += 8; // consecutive letters
    if (found === 0 || /[\s/_\-.]/.test(t[found - 1])) score += 6; // start of a word
    score -= Math.min(5, found - ti); // gaps cost a little
    prev = found;
    ti = found + 1;
  }
  if (t.startsWith(q)) score += 20;
  else if (t.includes(q)) score += 10;
  score -= t.length * 0.05;
  return { score, positions };
}
