// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { buildOpenUri, combineText, parseNotelithUri, safeNotePath } from '../src/core/uri';

describe('notelith:// links', () => {
  it('reads open links', () => {
    expect(parseNotelithUri('notelith://open?vault=My%20Notes&file=Projects/Plan&heading=Goals')).toEqual({
      action: 'open', vault: 'My Notes', file: 'Projects/Plan.md', path: undefined, heading: 'Goals', block: undefined, line: undefined,
    });
    expect(parseNotelithUri('notelith:open?file=a.md&line=12&block=%5Eabc')).toMatchObject({ action: 'open', file: 'a.md', line: 12, block: 'abc' });
    expect(parseNotelithUri('notelith://open?path=C%3A%5CNotes%5Ca.md')).toMatchObject({ action: 'open', path: 'C:\\Notes\\a.md' });
  });

  it('reads new, daily and search links', () => {
    expect(parseNotelithUri('notelith://new?file=Inbox/Idea&content=Buy%20milk')).toEqual({
      action: 'new', vault: undefined, file: 'Inbox/Idea.md', content: 'Buy milk', mode: 'new', silent: false,
    });
    expect(parseNotelithUri('notelith://new?file=Log&content=x&mode=append&silent=true')).toMatchObject({ mode: 'append', silent: true });
    expect(parseNotelithUri('notelith://new?file=Log&append=1')).toMatchObject({ mode: 'append' });
    expect(parseNotelithUri('notelith://daily?content=Called')).toEqual({ action: 'daily', vault: undefined, content: 'Called' });
    expect(parseNotelithUri('notelith://search?query=tag%3A%23work')).toEqual({ action: 'search', vault: undefined, query: 'tag:#work' });
  });

  it('refuses links that escape the vault or touch settings', () => {
    expect(parseNotelithUri('notelith://new?file=.notelith/config.json&content=x')).toBeNull();
    expect(parseNotelithUri('notelith://open?file=.trash/x')).toBeNull();
    expect(safeNotePath('../../outside')).toBe('outside.md');
    expect(safeNotePath('a/../../b/c')).toBe('b/c.md');
    expect(parseNotelithUri('https://open?file=a')).toBeNull();
    expect(parseNotelithUri('notelith://format-disk')).toBeNull();
    expect(parseNotelithUri('notelith://open')).toBeNull();
    expect(parseNotelithUri('not a url')).toBeNull();
  });

  it('builds links that parse back', () => {
    const uri = buildOpenUri('My Notes', 'Folder/Plan & Ideas.md', 'Next steps');
    expect(uri).toBe('notelith://open?vault=My%20Notes&file=Folder%2FPlan%20%26%20Ideas.md&heading=Next%20steps');
    expect(parseNotelithUri(uri)).toMatchObject({ vault: 'My Notes', file: 'Folder/Plan & Ideas.md', heading: 'Next steps' });
    expect(parseNotelithUri(buildOpenUri('ملاحظاتي', 'مشروع.md'))).toMatchObject({ vault: 'ملاحظاتي', file: 'مشروع.md' });
  });

  it('adds text to notes', () => {
    expect(combineText('a\n\n', 'b', 'append')).toBe('a\nb\n');
    expect(combineText('---\nx: 1\n---\nbody', 'top', 'prepend')).toBe('---\nx: 1\n---\ntop\nbody');
    expect(combineText('old', 'new', 'overwrite')).toBe('new');
    expect(combineText('', 'b', 'append')).toBe('b');
  });
});
