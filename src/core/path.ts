// SPDX-License-Identifier: MIT
// Small path helpers. Vault paths are always relative, use "/" and never
// start or end with a slash ("" is the vault root).

export function normalize(path: string): string {
  const parts: string[] = [];
  for (const seg of path.replace(/\\/g, '/').split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

export function join(...segments: string[]): string {
  return normalize(segments.filter((s) => s !== '').join('/'));
}

export function dirname(path: string): string {
  const i = path.lastIndexOf('/');
  return i === -1 ? '' : path.slice(0, i);
}

export function basename(path: string): string {
  const i = path.lastIndexOf('/');
  return i === -1 ? path : path.slice(i + 1);
}

/** Extension without the dot, lower-cased ("" when none). */
export function extname(path: string): string {
  const name = basename(path);
  const i = name.lastIndexOf('.');
  return i <= 0 ? '' : name.slice(i + 1).toLowerCase();
}

/** File name without its extension. */
export function stem(path: string): string {
  const name = basename(path);
  const i = name.lastIndexOf('.');
  return i <= 0 ? name : name.slice(0, i);
}

export function isMarkdown(path: string): boolean {
  const ext = extname(path);
  return ext === 'md' || ext === 'markdown';
}

export const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif']);

export function isImage(path: string): boolean {
  return IMAGE_EXTS.has(extname(path));
}

/** True when `child` is `parent` itself or somewhere inside it. */
export function isInside(child: string, parent: string): boolean {
  if (parent === '') return true;
  return child === parent || child.startsWith(parent + '/');
}

/** Path of `target` relative to the folder `fromDir`, using "../" as needed. */
export function relative(fromDir: string, target: string): string {
  const a = fromDir === '' ? [] : fromDir.split('/');
  const b = target.split('/');
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  const up = a.slice(i).map(() => '..');
  return [...up, ...b.slice(i)].join('/');
}

/** Characters that Windows, macOS and Linux all refuse in file names. */
const BAD_CHARS = /[\\/:*?"<>|\u0000-\u001f]/g;

export function sanitizeFileName(name: string): string {
  return name.replace(BAD_CHARS, '-').replace(/\s+/g, ' ').trim().replace(/^\.+/, '') || 'Untitled';
}
