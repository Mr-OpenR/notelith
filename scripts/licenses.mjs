// SPDX-License-Identifier: MIT
// Shared helpers: list the third-party packages that ship inside Notelith
// (npm production dependencies and Rust crates) with their licences.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

/** Licences that may ship in Notelith without conditions beyond keeping notices. */
export const ALLOWED = new Set([
  'MIT', 'MIT-0', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', '0BSD', 'Zlib',
  'CC0-1.0', 'Unlicense', 'Unicode-3.0', 'Unicode-DFS-2016', 'BSL-1.0', 'OFL-1.1', 'BlueOak-1.0.0', 'PSF-2.0', 'Python-2.0',
]);

/**
 * MPL-2.0 is "file-level" copyleft: allowed only for these unmodified crates
 * that Tauri itself depends on. Their source stays available on crates.io and
 * the notices file says so. It does not affect Notelith's own MIT code.
 */
export const MPL_EXCEPTIONS = new Set(['cssparser', 'cssparser-macros', 'dtoa-short', 'option-ext', 'selectors']);

/** Evaluate an SPDX expression ("MIT OR Apache-2.0", "(A AND B)", "MIT/Apache-2.0"). */
export function spdxAllowed(expr, isAllowed) {
  const tokens = String(expr ?? '')
    .replace(/\//g, ' OR ')
    .replace(/\(/g, ' ( ')
    .replace(/\)/g, ' ) ')
    .split(/\s+/)
    .filter(Boolean);
  let i = 0;
  const parseOr = () => {
    let v = parseAnd();
    while (tokens[i] === 'OR') { i++; const r = parseAnd(); v = v || r; }
    return v;
  };
  const parseAnd = () => {
    let v = parseAtom();
    while (tokens[i] === 'AND') { i++; const r = parseAtom(); v = v && r; }
    return v;
  };
  const parseAtom = () => {
    const t = tokens[i++];
    if (t === '(') { const v = parseOr(); i++; return v; }
    if (tokens[i] === 'WITH') i += 2; // e.g. "Apache-2.0 WITH LLVM-exception"
    return isAllowed(String(t).replace(/\+$/, ''));
  };
  if (!tokens.length) return false;
  return parseOr();
}

export function npmPackages() {
  const out = execFileSync(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['--no-install', 'license-checker-rseidelsohn', '--production', '--json', '--excludePrivatePackages', '--start', ROOT],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: process.platform === 'win32' },
  );
  const data = JSON.parse(out);
  return Object.entries(data).map(([id, info]) => {
    const at = id.lastIndexOf('@');
    return {
      ecosystem: 'npm',
      name: id.slice(0, at),
      version: id.slice(at + 1),
      license: Array.isArray(info.licenses) ? info.licenses.join(' OR ') : info.licenses,
      repository: info.repository ?? '',
      licenseFile: info.licenseFile && /licen[cs]e|copying|notice/i.test(info.licenseFile) ? info.licenseFile : null,
    };
  });
}

export function cargoPackages() {
  const manifest = join(ROOT, 'src-tauri', 'Cargo.toml');
  const out = execFileSync('cargo', ['metadata', '--format-version', '1', '--manifest-path', manifest], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  const meta = JSON.parse(out);
  const used = new Set(meta.resolve.nodes.map((n) => n.id));
  const registry = join(process.env.CARGO_HOME ?? join(homedir(), '.cargo'), 'registry', 'src');
  return meta.packages
    .filter((p) => used.has(p.id) && p.source)
    .map((p) => {
      let licenseFile = null;
      const dir = p.manifest_path.replace(/[\\/]Cargo\.toml$/, '');
      if (existsSync(dir)) {
        const f = readdirSync(dir).find((n) => /^(licen[cs]e|copying|notice)/i.test(n));
        if (f) licenseFile = join(dir, f);
      }
      return {
        ecosystem: 'crates.io',
        name: p.name,
        version: p.version,
        license: p.license ?? p.license_file ?? 'UNKNOWN',
        repository: p.repository ?? `https://crates.io/crates/${p.name}`,
        licenseFile,
        registry,
      };
    });
}

export function readLicenseText(pkg) {
  try {
    return pkg.licenseFile ? readFileSync(pkg.licenseFile, 'utf8').trim() : null;
  } catch {
    return null;
  }
}
