// SPDX-License-Identifier: MIT
// notelith:// links let other apps (browsers, launchers, automation tools,
// email, chat, task managers) open or add to notes:
//
//   notelith://open?vault=My%20Notes&file=Projects/Plan.md&heading=Goals
//   notelith://open?path=C:%5CNotes%5CPlan.md        (any file or folder on disk)
//   notelith://new?vault=My%20Notes&file=Inbox/Idea&content=Buy%20milk
//   notelith://new?file=Log&content=Done&mode=append  (add to the end of a note)
//   notelith://daily?content=Called%20the%20client   (add to today's daily note)
//   notelith://search?query=tag:%23project
//
// `vault` is the name or full path of a vault opened before; without it the
// open vault is used. This module only parses and builds links. It never
// lets a link name a file outside the vault or inside a hidden folder.
import { isHiddenPath } from './vault';
import { isMarkdown, normalize } from './path';

export type UriAction =
  | { action: 'open'; vault?: string; file?: string; path?: string; heading?: string; block?: string; line?: number }
  | { action: 'new'; vault?: string; file?: string; content: string; mode: 'new' | 'append' | 'prepend' | 'overwrite'; silent: boolean }
  | { action: 'daily'; vault?: string; content: string }
  | { action: 'search'; vault?: string; query: string };

export const URI_SCHEME = 'notelith';

/**
 * A vault-relative note path from a link, cleaned up: "/" separators, no
 * "..", ".md" added when missing. Null for paths in hidden folders such as
 * ".notelith" (app settings), which links must never touch.
 */
export function safeNotePath(file: string): string | null {
  const p = normalize(file.trim());
  if (!p || isHiddenPath(p)) return null;
  return isMarkdown(p) ? p : p + '.md';
}

function intParam(v: string | null): number | undefined {
  if (v == null || !/^\d+$/.test(v)) return undefined;
  return Number(v);
}

/** Read a notelith:// link. Returns null for anything that is not a valid Notelith link. */
export function parseNotelithUri(input: string): UriAction | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== URI_SCHEME + ':') return null;
  // "notelith://open?..." puts "open" in the host; "notelith:open?..." in the path.
  const action = (url.host || url.pathname.replace(/^\/+/, '')).replace(/\/+$/, '').toLowerCase();
  const q = url.searchParams;
  const vault = q.get('vault')?.trim() || undefined;
  const fileParam = q.get('file');
  const file = fileParam ? (safeNotePath(fileParam) ?? undefined) : undefined;
  if (fileParam && !file) return null;

  switch (action) {
    case 'open': {
      const path = q.get('path')?.trim() || undefined;
      if (!file && !path && !vault) return null;
      const heading = q.get('heading') ?? undefined;
      const block = q.get('block')?.replace(/^\^/, '') ?? undefined;
      return { action: 'open', vault, file, path, heading, block, line: intParam(q.get('line')) };
    }
    case 'new': {
      const raw = (q.get('mode') ?? '').toLowerCase();
      const mode = raw === 'append' || raw === 'prepend' || raw === 'overwrite' ? raw : q.has('append') ? 'append' : 'new';
      return { action: 'new', vault, file, content: q.get('content') ?? '', mode, silent: q.get('silent') === 'true' };
    }
    case 'daily':
      return { action: 'daily', vault, content: q.get('content') ?? '' };
    case 'search':
      return { action: 'search', vault, query: q.get('query') ?? '' };
    default:
      return null;
  }
}

/** A link that opens `file` in the vault named `vault`, for pasting into other apps. */
export function buildOpenUri(vault: string, file: string, heading?: string): string {
  const q = new URLSearchParams({ vault, file });
  if (heading) q.set('heading', heading);
  // URLSearchParams writes spaces as "+"; "%20" is understood by more apps.
  return `${URI_SCHEME}://open?${q.toString().replace(/\+/g, '%20')}`;
}

/** Insert `addition` into a note's text for the "new" and "daily" link actions. */
export function combineText(existing: string, addition: string, mode: 'append' | 'prepend' | 'overwrite'): string {
  if (mode === 'overwrite') return addition;
  if (!addition) return existing;
  if (!existing) return addition;
  if (mode === 'prepend') {
    // Keep YAML properties at the very top.
    const fm = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(existing);
    if (fm) return fm[0] + addition + '\n' + existing.slice(fm[0].length);
    return addition + '\n' + existing;
  }
  return existing.replace(/\n*$/, '') + '\n' + addition + '\n';
}
