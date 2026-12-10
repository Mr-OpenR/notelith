// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { parseNote, splitWikiInner } from '../src/core/parse';
import { readFrontmatter, setFrontmatterProperty } from '../src/core/frontmatter';
import { normalize, relative, sanitizeFileName } from '../src/core/path';
import { Vault } from '../src/core/vault';
import { MemoryStore } from '../src/platform/memory-store';
import { fuzzyMatch, searchVault } from '../src/core/search';
import { fillTemplate, formatDate } from '../src/core/dates';

describe('path', () => {
  it('normalizes', () => {
    expect(normalize('a\\b/../c//d/')).toBe('a/c/d');
    expect(relative('a/b', 'a/c/d.md')).toBe('../c/d.md');
    expect(relative('', 'x.md')).toBe('x.md');
    expect(sanitizeFileName('a:b/c?')).toBe('a-b-c-');
  });
});

describe('parseNote', () => {
  const text = [
    '---',
    'tags: [idea, "#work"]',
    'aliases: Big Plan',
    'related: "[[Other]]"',
    '---',
    '# Title here',
    'See [[Note A]] and [[Folder/Note B#Intro|the intro]] and ![[pic.png]].',
    'A [md link](Sub/Thing.md) and [web](https://example.com).',
    'Tags: #alpha #nested/tag but not #123 or a#b or `#code`.',
    '```',
    '[[Not a link]] #nottag',
    '```',
    '- [ ] open task',
    '- [x] done task ^block1',
    'Arabic tag: #مشروع and [[ملاحظة]]',
  ].join('\n');
  const meta = parseNote(text);

  it('reads frontmatter', () => {
    expect(meta.frontmatterTags).toEqual(['idea', 'work']);
    expect(meta.aliases).toEqual(['Big Plan']);
    expect(meta.bodyStartLine).toBe(5);
  });

  it('finds links and embeds, skipping code', () => {
    const targets = meta.links.map((l) => `${l.embed ? '!' : ''}${l.target}${l.subpath ? '#' + l.subpath : ''}${l.alias ? '|' + l.alias : ''}`);
    expect(targets).toEqual(['Other', 'Note A', 'Folder/Note B#Intro|the intro', '!pic.png', 'Sub/Thing.md|md link', 'ملاحظة']);
  });

  it('records exact link positions', () => {
    for (const l of meta.links) expect(text.slice(l.pos.offset, l.pos.offset + l.length)).toBe(l.raw);
  });

  it('finds tags, headings, tasks, blocks', () => {
    expect(meta.tags.map((t) => t.tag)).toEqual(['alpha', 'nested/tag', 'مشروع']);
    expect(meta.headings).toEqual([{ level: 1, text: 'Title here', pos: expect.any(Object) }]);
    expect(meta.tasks.map((t) => [t.text.replace(/ \^block1$/, ''), t.done])).toEqual([['open task', false], ['done task', true]]);
    expect(meta.blocks.block1).toBe(13);
  });

  it('splits wiki link parts with escaped pipes', () => {
    expect(splitWikiInner('A#B\\|C')).toEqual({ target: 'A', subpath: 'B', alias: 'C' });
  });
});

describe('frontmatter', () => {
  it('sets and removes properties', () => {
    const t1 = setFrontmatterProperty('Body', 'status', 'draft');
    expect(t1).toBe('---\nstatus: draft\n---\nBody');
    const t2 = setFrontmatterProperty(t1, 'status', undefined);
    expect(readFrontmatter(t2)?.data).toEqual({});
    expect(t2.endsWith('Body')).toBe(true);
  });
});

async function makeVault() {
  const store = new MemoryStore('Test', {
    'Home.md': 'Links: [[Projects/Alpha]] [[Beta]] [[Missing]] [rel](Projects/Alpha.md) #home',
    'Projects/Alpha.md': '# Alpha\nBack to [[Home]]. See [beta](../Beta.md). Beta is great.',
    'Beta.md': '---\naliases: [Second]\n---\nBeta note #home/sub',
    'Other/Beta.md': 'A second note named Beta',
    'img/pic.png': new Uint8Array([1, 2, 3]),
    'Gallery.md': '![[pic.png]] [[Second]]',
    '.notelith/config.json': '{}',
  });
  const vault = new Vault(store);
  await vault.load();
  return { vault, store };
}

describe('Vault', () => {
  it('indexes visible files only', async () => {
    const { vault } = await makeVault();
    expect(vault.has('.notelith/config.json')).toBe(false);
    expect(vault.markdownFiles()).toEqual(['Beta.md', 'Gallery.md', 'Home.md', 'Other/Beta.md', 'Projects/Alpha.md']);
  });

  it('resolves links like a person would expect', async () => {
    const { vault } = await makeVault();
    expect(vault.resolveLink('Projects/Alpha', 'Home.md')).toBe('Projects/alpha.md'.replace('alpha', 'Alpha'));
    expect(vault.resolveLink('Beta', 'Home.md')).toBe('Beta.md'); // shortest path wins
    expect(vault.resolveLink('Beta', 'Other/x.md')).toBe('Other/Beta.md'); // same folder wins
    expect(vault.resolveLink('../Beta.md', 'Projects/Alpha.md')).toBe('Beta.md');
    expect(vault.resolveLink('pic.png', 'Gallery.md')).toBe('img/pic.png');
    expect(vault.resolveLink('second', 'Gallery.md')).toBe('Beta.md'); // alias
    expect(vault.resolveLink('Missing', 'Home.md')).toBeNull();
  });

  it('tracks backlinks, unresolved links, tags and mentions', async () => {
    const { vault } = await makeVault();
    expect(vault.backlinks('Projects/Alpha.md').map((b) => [b.source, b.links.length])).toEqual([['Home.md', 2]]);
    expect(vault.backlinks('Beta.md').map((b) => b.source)).toEqual(['Gallery.md', 'Home.md', 'Projects/Alpha.md']);
    expect([...(vault.unresolved.get('Home.md')?.keys() ?? [])]).toEqual(['Missing']);
    expect(vault.notesWithTag('home')).toEqual(['Beta.md', 'Home.md']);
    expect(vault.unlinkedMentions('Beta.md').map((m) => m.source)).toContain('Projects/Alpha.md');
  });

  it('rewrites links when a note is renamed or moved', async () => {
    const { vault, store } = await makeVault();
    await vault.rename('Projects/Alpha.md', 'Archive/Alpha Old.md');
    const home = await store.readText('Home.md');
    expect(home).toContain('[[Archive/Alpha Old]]');
    expect(home).toContain('[rel](Archive/Alpha%20Old.md)');
    // The moved note's own relative markdown link is fixed too.
    expect(await store.readText('Archive/Alpha Old.md')).toContain('[beta](../Beta.md)');
    expect(vault.backlinks('Archive/Alpha Old.md').map((b) => b.source)).toEqual(['Home.md']);
  });

  it('renames by name when the name is unique', async () => {
    const { vault, store } = await makeVault();
    await vault.rename('Home.md', 'Start.md');
    expect(await store.readText('Projects/Alpha.md')).toContain('[[Start]]');
  });

  it('moves folders and keeps links working', async () => {
    const { vault, store } = await makeVault();
    await vault.rename('Projects', 'Work/Projects');
    expect(vault.has('Work/Projects/Alpha.md')).toBe(true);
    expect(await store.readText('Home.md')).toContain('[[Work/Projects/Alpha]]');
    expect(vault.resolveLink('Work/Projects/Alpha', 'Home.md')).toBe('Work/Projects/Alpha.md');
  });

  it('creates unique names and trashes files', async () => {
    const { vault, store } = await makeVault();
    const p = await vault.create('Home.md', 'x');
    expect(p).toBe('Home 1.md');
    await vault.trash('Home 1.md');
    expect(vault.has('Home 1.md')).toBe(false);
    expect(await store.exists('.trash/Home 1.md')).toBe(true);
  });

  it('notices changes made outside the app', async () => {
    const { vault, store } = await makeVault();
    await new Promise((r) => setTimeout(r, 5));
    await store.writeText('New.md', 'Hi [[Home]]');
    await store.remove('Gallery.md');
    const changed = await vault.refreshFromDisk();
    expect(changed).toEqual(expect.arrayContaining(['New.md', 'Gallery.md']));
    expect(vault.backlinks('Home.md').map((b) => b.source)).toContain('New.md');
  });
});

describe('search', () => {
  it('finds words, phrases, tags and paths', async () => {
    const { vault } = await makeVault();
    expect(searchVault(vault, 'great').map((h) => h.path)).toEqual(['Projects/Alpha.md']);
    expect(searchVault(vault, '"second note"').map((h) => h.path)).toEqual(['Other/Beta.md']);
    expect(searchVault(vault, 'tag:#home').map((h) => h.path).sort()).toEqual(['Beta.md', 'Home.md']);
    expect(searchVault(vault, 'beta path:other').map((h) => h.path)).toEqual(['Other/Beta.md']);
  });

  it('fuzzy matches and ignores accents', () => {
    expect(fuzzyMatch('prj alp', 'Projects/Alpha')).not.toBeNull();
    expect(fuzzyMatch('xyz', 'Projects/Alpha')).toBeNull();
    expect(fuzzyMatch('cafe', 'Café notes')).not.toBeNull();
    const a = fuzzyMatch('alpha', 'Alpha')!.score;
    const b = fuzzyMatch('alpha', 'A long path holding alpha')!.score;
    expect(a).toBeGreaterThan(b);
  });
});

describe('dates and templates', () => {
  it('formats dates', () => {
    const d = new Date(2026, 11, 10, 9, 5, 3);
    expect(formatDate(d, 'YYYY-MM-DD HH:mm:ss')).toBe('2026-12-10 09:05:03');
    expect(formatDate(d, '[Week of] D/M/YY')).toBe('Week of 10/12/26');
  });
  it('fills templates', () => {
    const d = new Date(2026, 0, 2, 3, 4);
    expect(fillTemplate('# {{title}}\n{{date}} {{time}} {{date:DD.MM}}', { title: 'X', date: d })).toBe('# X\n2026-01-02 03:04 02.01');
  });
});
