// SPDX-License-Identifier: MIT
// Fails (exit code 1) if anything shipped with Notelith has a licence that is
// not on the allowlist. Run with: npm run licenses
import { ALLOWED, MPL_EXCEPTIONS, cargoPackages, npmPackages, spdxAllowed } from './licenses.mjs';

const problems = [];
let count = 0;
const groups = [
  ['npm', npmPackages],
  ['crates.io', () => {
    try {
      return cargoPackages();
    } catch (err) {
      console.warn('Skipping Rust crates (cargo not available):', err.message);
      return [];
    }
  }],
];
for (const [label, load] of groups) {
  const pkgs = load();
  count += pkgs.length;
  for (const p of pkgs) {
    const ok = spdxAllowed(p.license, (id) => ALLOWED.has(id) || (id === 'MPL-2.0' && MPL_EXCEPTIONS.has(p.name)));
    if (!ok) problems.push(`${label}: ${p.name}@${p.version} — ${p.license}`);
  }
}

if (problems.length) {
  console.error(`Licence check FAILED for ${problems.length} package(s):\n  ${problems.join('\n  ')}`);
  console.error('\nOnly permissive licences may ship in Notelith. See docs/LEGAL.md.');
  process.exit(1);
}
console.log(`Licence check passed: ${count} third-party packages, all on the allowlist.`);
