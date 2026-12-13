// SPDX-License-Identifier: MIT
import { it } from 'vitest';
import { parseNote } from '../src/core/parse';
import { Vault } from '../src/core/vault';
import { MemoryStore } from '../src/platform/memory-store';
import { searchVault } from '../src/core/search';
import { makeVault } from './fixture';

it('load breakdown', async () => {
  const files = makeVault(5000);
  let t = performance.now();
  for (const text of Object.values(files)) parseNote(text);
  const parse = performance.now() - t;
  const store = new MemoryStore('b', files);
  t = performance.now();
  await store.list();
  const list = performance.now() - t;
  const out: number[] = [];
  for (let r = 0; r < 3; r++) {
    const v = new Vault(store);
    t = performance.now();
    await v.load();
    out.push(Math.round(performance.now() - t));
    if (r === 2) {
      t = performance.now();
      searchVault(v, 'alpha');
      const cold = performance.now() - t;
      t = performance.now();
      for (const q of ['alpha', 'conc', 'meeting tower', 'cafe', 'مشروع', 'tag:#t3 beta']) searchVault(v, q);
      console.log(JSON.stringify({ parse: Math.round(parse), list: Math.round(list), loads: out, searchCold: Math.round(cold), warm6: Math.round(performance.now() - t) }));
    }
  }
}, 300000);
