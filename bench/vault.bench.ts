// SPDX-License-Identifier: MIT
// Rough timings for a large synthetic vault. Run with: npx vitest run --config bench/vitest.config.ts
import { it } from 'vitest';
import { Vault } from '../src/core/vault';
import { MemoryStore } from '../src/platform/memory-store';
import { searchVault } from '../src/core/search';
import { makeVault } from './fixture';

const N = Number(process.env.BENCH_N ?? 5000);

it(`vault with ${N} notes`, async () => {
  const store = new MemoryStore('bench', makeVault(N));
  const v = new Vault(store);
  let t = performance.now();
  await v.load();
  const res: Record<string, number> = {};
  res.load = performance.now() - t;

  t = performance.now();
  for (let i = 0; i < 20; i++) await v.create(`Inbox/New ${i}.md`, `hello [[Note ${i}]]`);
  res.create20 = performance.now() - t;

  t = performance.now();
  for (let i = 0; i < 20; i++) await v.write(`Area 1/Sub 1/Note 1.md`, `edit ${i} [[Note ${i}]]`);
  res.write20 = performance.now() - t;

  t = performance.now();
  for (const q of ['alpha', 'conc', 'meeting tower', 'cafe', 'مشروع', 'tag:#t3 beta']) searchVault(v, q);
  res.search6 = performance.now() - t;

  t = performance.now();
  for (let i = 0; i < 40; i++) v.children(`Area ${i}`);
  v.children('');
  res.tree41 = performance.now() - t;

  t = performance.now();
  for (let i = 0; i < 50; i++) v.markdownFiles();
  res.mdFiles50 = performance.now() - t;

  t = performance.now();
  v.unlinkedMentions('Area 3/Sub 3/Note 3.md');
  res.unlinked = performance.now() - t;

  t = performance.now();
  await v.refreshFromDisk(['Area 2/Sub 2/Note 2.md']);
  res.refreshHint = performance.now() - t;

  t = performance.now();
  await v.trash('Inbox/New 3.md');
  res.trash1 = performance.now() - t;

  t = performance.now();
  await v.rename('Area 5/Sub 5/Note 5.md', 'Area 5/Renamed.md');
  res.rename1 = performance.now() - t;

  console.log(JSON.stringify(Object.fromEntries(Object.entries(res).map(([k, x]) => [k, Math.round(x)]))));
}, 300000);
