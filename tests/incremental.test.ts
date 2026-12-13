// SPDX-License-Identifier: MIT
// The vault updates its link index incrementally. These tests run random
// sequences of edits and check that the result always equals a full rebuild
// of the same files.
import { describe, expect, it } from 'vitest';
import { Vault } from '../src/core/vault';
import { MemoryStore } from '../src/platform/memory-store';
import { searchVault } from '../src/core/search';

/** A tiny deterministic random generator, so failures can be replayed. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function snapshot(v: Vault) {
  const sortMap = (m: Map<string, Map<string, number>>) =>
    [...m].map(([k, inner]) => [k, [...inner].sort()] as const).filter(([, inner]) => inner.length).sort();
  const files = v.markdownFiles();
  return {
    files: [...v.files.keys()].sort(),
    resolved: sortMap(v.resolved),
    unresolved: sortMap(v.unresolved),
    backlinks: files.map((p) => [p, v.backlinks(p).map((b) => b.source)]),
    tags: [...v.tagCounts()].sort(),
    children: ['', ...[...v.files.values()].filter((f) => f.isFolder).map((f) => f.path)].sort().map((f) => [f, v.children(f).map((c) => c.path)]),
  };
}

async function fresh(store: MemoryStore) {
  const v = new Vault(store);
  await v.load();
  return snapshot(v);
}

const NAMES = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Note', 'Plan', 'Plan.md', 'pic.png'];
const FOLDERS = ['', 'A', 'B', 'A/Sub', 'C/Deep/Er'];

function randomText(r: () => number): string {
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const lines: string[] = [];
  if (r() < 0.3) lines.push('---', `aliases: [${pick(['Big Plan', 'Other', 'Gamma'])}]`, '---');
  const n = 1 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const target = pick([...NAMES, 'A/Alpha', 'Sub/Beta', './Gamma', '../Delta', 'Missing', 'Big Plan', 'Other', 'pic']);
    lines.push(pick([`See [[${target}]] #tag${i}`, `[x](${encodeURI(target)}.md)`, `![[${target}|alias]]`, `plain text ${target}`]));
  }
  return lines.join('\n');
}

describe('incremental index', () => {
  for (const seed of Array.from({ length: Number(process.env.SEEDS ?? 12) }, (_, i) => i + 1)) {
    it(`matches a full rebuild after random edits (seed ${seed})`, async () => {
      const r = rng(seed);
      const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
      const store = new MemoryStore('t', { 'Alpha.md': '[[Beta]]', 'A/Beta.md': '[[Alpha]] [[Gamma]]', 'pic.png': new Uint8Array([1]) });
      const v = new Vault(store);
      await v.load();
      for (let step = 0; step < 60; step++) {
        const md = v.markdownFiles();
        const all = [...v.files.keys()];
        const op = r();
        if (op < 0.3) {
          const folder = pick(FOLDERS);
          await v.create((folder ? folder + '/' : '') + pick(NAMES).replace(/\.png$/, '') + '.md', randomText(r));
        } else if (op < 0.5 && md.length) {
          await v.write(pick(md), randomText(r));
        } else if (op < 0.65 && all.length) {
          const from = pick(all);
          const name = from.split('/').pop()!;
          await v.rename(from, (pick(FOLDERS) ? pick(FOLDERS) + '/' : '') + (r() < 0.5 ? name : pick(NAMES) + (v.isFolder(from) ? '' : '.md'))).catch(() => undefined);
        } else if (op < 0.75 && all.length) {
          await v.trash(pick(all));
        } else if (op < 0.85) {
          // Changes made by another program, reported by the file watcher.
          // (The vault ignores watcher echoes of its own writes for 2 seconds; act as if that has passed.)
          (v as unknown as { recentWrites: Map<string, number> }).recentWrites.clear();
          const folder = pick(FOLDERS);
          const path = (folder ? folder + '/' : '') + pick(NAMES).replace(/\.png$/, '') + '.md';
          if (r() < 0.5 && md.length) {
            const victim = pick(md);
            await store.remove(victim);
            await v.refreshFromDisk([victim]);
          } else {
            await store.writeText(path, randomText(r));
            await new Promise((res) => setTimeout(res, 1));
            await v.refreshFromDisk([path]);
          }
        } else if (op < 0.9) {
          await v.createBinary(pick(FOLDERS) + '/pic.png', new Uint8Array([2]));
        } else {
          await v.createFolder(pick(FOLDERS) + '/New');
        }
        expect(snapshot(v), `after step ${step}`).toEqual(await fresh(store));
      }
    });
  }

  it('checks only the reported paths when the store can stat files', async () => {
    const store = new MemoryStore('t', { 'a.md': 'one', 'b.md': '[[a]]' });
    const v = new Vault(store);
    await v.load();
    let lists = 0;
    const list = store.list.bind(store);
    store.list = async () => {
      lists++;
      return list();
    };
    await store.writeText('a.md', 'two [[b]]');
    await v.refreshFromDisk(['a.md']);
    expect(lists).toBe(0);
    expect(v.getCachedText('a.md')).toBe('two [[b]]');
    expect(v.backlinks('b.md').map((b) => b.source)).toEqual(['a.md']);
    // Only hidden files changed (for example a Git commit): nothing is re-read.
    expect(await v.refreshFromDisk(['.git/index', '.notelith/config.json'])).toEqual([]);
    expect(lists).toBe(0);
    // A new folder needs a full listing.
    await store.writeText('New/c.md', 'hi');
    await v.refreshFromDisk(['New']);
    expect(lists).toBe(1);
    expect(v.has('New/c.md')).toBe(true);
  });

  it('works with stores that read one file at a time', async () => {
    // Hide the optional fast paths, like a store that has only the basic methods.
    const store = new MemoryStore('t', { 'a.md': '[[b]]', 'b.md': 'x' });
    Object.defineProperties(store, { stat: { value: undefined }, readTextMany: { value: undefined } });
    expect(store.stat).toBeUndefined();
    const v = new Vault(store);
    await v.load();
    expect(v.backlinks('b.md').map((b) => b.source)).toEqual(['a.md']);
    await store.writeText('c.md', '[[b]]');
    await v.refreshFromDisk(['c.md']);
    expect(v.backlinks('b.md').map((b) => b.source)).toEqual(['a.md', 'c.md']);
    await store.writeText('a.md', 'gone');
    await v.refreshFromDisk([], { rereadAll: true });
    expect(v.backlinks('b.md').map((b) => b.source)).toEqual(['c.md']);
  });

  it('keeps search results correct after edits (cached folded text)', async () => {
    const v = new Vault(new MemoryStore('t', { 'a.md': 'Café au lait' }));
    await v.load();
    expect(searchVault(v, 'cafe').map((h) => h.path)).toEqual(['a.md']);
    await v.write('a.md', 'tea only');
    expect(searchVault(v, 'cafe')).toEqual([]);
    await v.rename('a.md', 'b.md');
    expect(searchVault(v, 'tea').map((h) => h.path)).toEqual(['b.md']);
    expect(searchVault(v, 'tea')[0].lines[0]).toEqual({ line: 0, text: 'tea only', ranges: [[0, 3]] });
  });
});
