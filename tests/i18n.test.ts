// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { en } from '../src/i18n/en';
import { ar } from '../src/i18n/ar';
import { zh } from '../src/i18n/zh';
import { parseNote } from '../src/core/parse';
import { Vault } from '../src/core/vault';
import { MemoryStore } from '../src/platform/memory-store';
import { searchVault } from '../src/core/search';

describe('interface languages', () => {
  for (const [name, table] of [['Arabic', ar], ['Chinese', zh]] as const) {
    it(`${name} has every English text, with the same {placeholders}`, () => {
      expect(Object.keys(table).sort()).toEqual(Object.keys(en).sort());
      for (const [key, text] of Object.entries(en)) {
        const want = (text.match(/\{\w+\}/g) ?? []).sort();
        expect((table[key as keyof typeof en].match(/\{\w+\}/g) ?? []).sort(), key).toEqual(want);
      }
    });
  }
});

describe('Chinese notes', () => {
  it('counts each Chinese character as a word and finds tags after Chinese punctuation', () => {
    const meta = parseNote('今天开会，#项目 讨论了进度。\n明天继续#工作 and English words here');
    expect(meta.tags.map((t) => t.tag)).toEqual(['项目']);
    expect(parseNote('完成。#完成').tags.map((t) => t.tag)).toEqual(['完成']);
    // 今天开会 (4) + 项目 (2) + 讨论了进度 (5) + 明天继续 (4) + 工作 (2) + 4 English words
    expect(meta.wordCount).toBe(21);
  });

  it('links, backlinks and search work with Chinese names', async () => {
    const v = new Vault(new MemoryStore('t', { '项目计划.md': '见 [[会议记录]]', '会议记录.md': '内容：塔楼 T03 的进度' }));
    await v.load();
    expect(v.backlinks('会议记录.md').map((b) => b.source)).toEqual(['项目计划.md']);
    expect(searchVault(v, '塔楼').map((h) => h.path)).toEqual(['会议记录.md']);
    expect(searchVault(v, '会议').map((h) => h.path)[0]).toBe('会议记录.md');
  });
});
