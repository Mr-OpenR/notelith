// SPDX-License-Identifier: MIT
// The vault: every file in the user's folder, plus an index of what each
// Markdown note links to. It keeps backlinks up to date and rewrites links
// when notes are renamed or moved.
//
// Speed: the link index is updated incrementally. When a file is created,
// deleted or renamed, only the notes whose links could point to it are
// resolved again (see `linkKey`), instead of every link in the vault.
import { Emitter } from './emitter';
import { parseNote } from './parse';
import { fold } from './text';
import { basename, dirname, extname, isInside, isMarkdown, join, normalize, relative, stem } from './path';
import type { FileEntry, FileStore, LinkRef, NoteMeta } from './types';

export type VaultEvents = {
  /** The whole index was (re)built. */
  loaded: { fileCount: number };
  'file-created': { path: string };
  /** A note's text changed (from the app or from outside). */
  'file-changed': { path: string; external: boolean };
  'file-deleted': { path: string };
  'file-renamed': { from: string; to: string };
  /** Links, tags or headings may have changed somewhere. Panels listen to this. */
  'index-changed': Record<string, never>;
};

export interface Backlink {
  source: string;
  links: LinkRef[];
}

export interface Mention {
  source: string;
  line: number;
  text: string;
}

export interface RefreshOptions {
  /** Read every note again, even if its modified time did not change. */
  rereadAll?: boolean;
}

/** Folder for app settings inside a vault. */
export const CONFIG_DIR = '.notelith';
/** Deleted files go here so they can be recovered. */
export const TRASH_DIR = '.trash';

/** Above this many moved files, a rename rebuilds the whole index (simpler, and just as fast). */
const INCREMENTAL_RENAME_LIMIT = 200;
/** Notes read per call when the store can read many files at once. */
const READ_CHUNK = 400;
/** Notes read at the same time when the store reads one file per call. */
const READ_PARALLEL = 24;

export function isHiddenPath(path: string): boolean {
  return path.split('/').some((seg) => seg.startsWith('.'));
}

/**
 * The part of a link target that decides which files it can point to: the
 * last path segment, lower-cased, without a Markdown extension. "Folder/My
 * Note.md" and "my note" share the key "my note". A file's key is worked out
 * the same way, so when a file appears or disappears only the notes whose
 * links share its key need to be resolved again.
 */
export function linkKey(target: string): string {
  return linkKeysOf(target)[0];
}

/** Keys to index a link under: "Note.md" can mean "Note.md" or a note literally named "Note.md.md". */
function linkKeysOf(target: string): string[] {
  const t = target.trim();
  let base = t.slice(Math.max(t.lastIndexOf('/'), t.lastIndexOf('\\')) + 1);
  if (base === '' || base === '.' || base === '..') base = basename(normalize(t));
  const full = base.toLowerCase();
  const short = full.replace(/\.(md|markdown)$/, '');
  return full === short ? [full] : [short, full];
}

function bump(map: Map<string, Map<string, number>>, a: string, b: string) {
  let inner = map.get(a);
  if (!inner) map.set(a, (inner = new Map()));
  inner.set(b, (inner.get(b) ?? 0) + 1);
}

function addTo(map: Map<string, string[]>, key: string, path: string) {
  const list = map.get(key);
  if (list) list.push(path);
  else map.set(key, [path]);
}

function removeFrom(map: Map<string, string[]>, key: string, path: string) {
  const list = map.get(key);
  if (!list) return;
  const i = list.lastIndexOf(path);
  if (i !== -1) list.splice(i, 1);
  if (!list.length) map.delete(key);
}

export class Vault extends Emitter<VaultEvents> {
  readonly store: FileStore;
  /** Every visible file and folder, keyed by path. Read-only for callers. */
  readonly files = new Map<string, FileEntry>();
  private meta = new Map<string, NoteMeta>();
  private content = new Map<string, string>();
  /** Accent-folded, lower-cased note text for search; filled on first use. */
  private foldedText = new Map<string, string>();
  /** Lower-cased path -> paths (more than one only on case-sensitive disks). */
  private byLowerPath = new Map<string, string[]>();
  private byStem = new Map<string, string[]>();
  private byFileName = new Map<string, string[]>();
  private byAlias = new Map<string, string[]>();
  /** source note -> target file -> number of links */
  readonly resolved = new Map<string, Map<string, number>>();
  /** source note -> link text that matches no file -> count */
  readonly unresolved = new Map<string, Map<string, number>>();
  private backlinkIndex = new Map<string, Set<string>>();
  /** link key -> notes that have a link with that key */
  private linkKeyIndex = new Map<string, Set<string>>();
  /** note -> the link keys it uses (to undo `linkKeyIndex` entries) */
  private sourceKeys = new Map<string, string[]>();
  /** Cache of link resolutions, keyed by source folder and link text. Cleared when names change. */
  private resolveMemo = new Map<string, string | null>();
  /** Sorted Markdown paths and folder listings, rebuilt on demand after files change. */
  private mdList: string[] | null = null;
  private childIndex: Map<string, FileEntry[]> | null = null;
  private tagCache: { version: number; counts: Map<string, number> } | null = null;
  /** Bumped every time the index changes. */
  version = 0;
  /** Writes we made ourselves, so the file watcher can ignore their echo. */
  private recentWrites = new Map<string, number>();

  constructor(store: FileStore) {
    super();
    this.store = store;
  }

  get name(): string {
    return this.store.name;
  }

  // ---------------------------------------------------------------- loading

  async load(onProgress?: (done: number, total: number) => void): Promise<void> {
    const entries = await this.store.list();
    this.files.clear();
    this.meta.clear();
    this.content.clear();
    this.foldedText.clear();
    this.touchFiles();
    for (const e of entries) {
      const path = normalize(e.path);
      if (!path || isHiddenPath(path)) continue;
      this.files.set(path, { ...e, path });
    }
    const notes = this.markdownFiles();
    let done = 0;
    const accept = (p: string, text: string | null) => {
      if (text === null) console.warn('[notelith] could not read', p);
      else {
        this.content.set(p, text);
        this.meta.set(p, parseNote(text));
      }
      done++;
    };
    if (this.store.readTextMany) {
      for (let i = 0; i < notes.length; i += READ_CHUNK) {
        const chunk = notes.slice(i, i + READ_CHUNK);
        const texts = await this.store.readTextMany(chunk);
        chunk.forEach((p, j) => accept(p, texts[j] ?? null));
        onProgress?.(done, notes.length);
      }
    } else {
      for (let i = 0; i < notes.length; i += READ_PARALLEL) {
        await Promise.all(
          notes.slice(i, i + READ_PARALLEL).map(async (p) => {
            let text: string | null = null;
            try {
              text = await this.store.readText(p);
            } catch (err) {
              console.warn('[notelith] could not read', p, err);
            }
            accept(p, text);
          }),
        );
        onProgress?.(done, notes.length);
      }
    }
    this.rebuildNames();
    this.resolveAll();
    this.emit('loaded', { fileCount: this.files.size });
    this.changed();
  }

  // ---------------------------------------------------------------- queries

  /** Every Markdown note, sorted by path. Do not modify the returned array. */
  markdownFiles(): string[] {
    if (!this.mdList) {
      this.mdList = [];
      for (const f of this.files.values()) if (!f.isFolder && isMarkdown(f.path)) this.mdList.push(f.path);
      this.mdList.sort();
    }
    return this.mdList;
  }

  allFiles(): FileEntry[] {
    return [...this.files.values()];
  }

  has(path: string): boolean {
    return this.files.has(path);
  }

  isFolder(path: string): boolean {
    return path === '' || this.files.get(path)?.isFolder === true;
  }

  /** Children of a folder ("" for the root), folders first, then by name. Do not modify the returned array. */
  children(folder: string): FileEntry[] {
    if (!this.childIndex) {
      const index = new Map<string, FileEntry[]>();
      for (const f of this.files.values()) {
        const parent = dirname(f.path);
        const list = index.get(parent);
        if (list) list.push(f);
        else index.set(parent, [f]);
      }
      const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
      for (const list of index.values()) {
        list.sort((a, b) => (a.isFolder !== b.isFolder ? (a.isFolder ? -1 : 1) : collator.compare(basename(a.path), basename(b.path))));
      }
      this.childIndex = index;
    }
    return this.childIndex.get(folder) ?? [];
  }

  getMeta(path: string): NoteMeta | null {
    return this.meta.get(path) ?? null;
  }

  /** Cached text of a note (Markdown files only). */
  getCachedText(path: string): string | null {
    return this.content.get(path) ?? null;
  }

  /** Lower-cased, accent-folded text of a note, cached until the note changes. Used by search. */
  getFoldedText(path: string): string | null {
    let folded = this.foldedText.get(path);
    if (folded === undefined) {
      const text = this.content.get(path);
      if (text === undefined) return null;
      folded = fold(text);
      this.foldedText.set(path, folded);
    }
    return folded;
  }

  async read(path: string): Promise<string> {
    const cached = this.content.get(path);
    if (cached !== undefined) return cached;
    return this.store.readText(path);
  }

  readBinary(path: string): Promise<Uint8Array> {
    return this.store.readBinary(path);
  }

  /** Find the file a link points to, the same way for every part of the app. */
  resolveLink(target: string, sourcePath: string, sourceDir = dirname(sourcePath)): string | null {
    if (!target.trim()) return this.files.has(sourcePath) ? sourcePath : null;
    const key = sourceDir + '\u0000' + target;
    const memo = this.resolveMemo.get(key);
    if (memo !== undefined) return memo;
    const hit = this.resolveUncached(target, sourcePath);
    if (this.resolveMemo.size > 200_000) this.resolveMemo.clear();
    this.resolveMemo.set(key, hit);
    return hit;
  }

  private pathFor(lower: string): string | null {
    const list = this.byLowerPath.get(lower);
    if (!list) return null;
    return list.length === 1 ? list[0] : list.reduce((a, b) => (b < a ? b : a));
  }

  private resolveUncached(target: string, sourcePath: string): string | null {
    const raw = target.trim();
    const t = normalize(raw);
    const lower = t.toLowerCase();
    const sourceDir = dirname(sourcePath);
    const fileAt = (lowerPath: string) => {
      const p = this.pathFor(lowerPath);
      return p && !this.files.get(p)?.isFolder ? p : null;
    };
    // A bare name ("Note") needs no path clean-up, which keeps the common case fast.
    const simple = !raw.includes('/') && !raw.includes('\\') && raw !== '.' && raw !== '..';
    const hasSlash = t.includes('/');
    const relativeStyle = raw.startsWith('./') || raw.startsWith('../');
    const inSourceDir = () => {
      const rel = simple ? (sourceDir ? sourceDir.toLowerCase() + '/' + lower : lower) : join(sourceDir, raw).toLowerCase();
      return fileAt(rel) ?? fileAt(rel + '.md');
    };
    const fromRoot = () => fileAt(lower) ?? fileAt(lower + '.md');

    // 1. "./x" and "../x" are relative to the note's folder; a bare name
    //    prefers a file in the same folder; a path is read from the vault root.
    const hit = relativeStyle ? inSourceDir() : hasSlash ? (fromRoot() ?? inSourceDir()) : (inSourceDir() ?? fromRoot());
    if (hit) return hit;
    // 2. A partial path ("Folder/Note") that ends a longer path.
    if (hasSlash && !relativeStyle) {
      const ends = [...this.files.keys()].filter((p) => {
        const pl = p.toLowerCase();
        return !this.files.get(p)!.isFolder && (pl.endsWith('/' + lower) || pl.endsWith('/' + lower + '.md'));
      });
      if (ends.length) return this.pickClosest(ends, sourceDir);
    }
    // 3. Just a name: match notes by name, other files by full file name.
    if (!hasSlash) {
      const name = basename(lower);
      const short = name.replace(/\.(md|markdown)$/, '');
      const lists = [this.byStem.get(name), short !== name ? this.byStem.get(short) : undefined, this.byFileName.get(name)].filter(
        (l): l is string[] => !!l?.length,
      );
      if (lists.length === 1) return this.pickClosest(lists[0], sourceDir);
      if (lists.length > 1) return this.pickClosest([...new Set(lists.flat())], sourceDir);
    }
    // 4. Aliases from frontmatter.
    const alias = this.byAlias.get(lower);
    if (alias?.length) return this.pickClosest(alias, sourceDir);
    return null;
  }

  private pickClosest(paths: string[], sourceDir: string): string {
    if (paths.length === 1) return paths[0];
    // Ties are broken by path, so the answer never depends on the order files were added in.
    const same = paths.filter((p) => dirname(p) === sourceDir);
    if (same.length) return same.length === 1 ? same[0] : same.reduce((a, b) => (b < a ? b : a));
    return [...paths].sort((a, b) => a.split('/').length - b.split('/').length || a.length - b.length || a.localeCompare(b))[0];
  }

  /** Shortest link text that still points at `targetPath` from `sourcePath`. */
  linkTextFor(targetPath: string, sourcePath: string, preferPath = false): string {
    const md = isMarkdown(targetPath);
    const full = md ? targetPath.replace(/\.(md|markdown)$/i, '') : targetPath;
    if (preferPath) return full;
    const short = md ? stem(targetPath) : basename(targetPath);
    return this.resolveLink(short, sourcePath) === targetPath ? short : full;
  }

  backlinks(path: string): Backlink[] {
    const out: Backlink[] = [];
    for (const source of this.backlinkIndex.get(path) ?? []) {
      const meta = this.meta.get(source);
      if (!meta) continue;
      const links = meta.links.filter((l) => this.resolveLink(l.target, source) === path);
      if (links.length) out.push({ source, links });
    }
    return out.sort((a, b) => a.source.localeCompare(b.source));
  }

  outgoing(path: string): { link: LinkRef; resolved: string | null }[] {
    return (this.meta.get(path)?.links ?? []).map((link) => ({ link, resolved: this.resolveLink(link.target, path) }));
  }

  /** Places that mention a note's name (or alias) as plain text, not as a link. */
  unlinkedMentions(path: string): Mention[] {
    const names = [stem(path), ...(this.meta.get(path)?.aliases ?? [])].filter((n) => n.length >= 2);
    if (!names.length) return [];
    const escaped = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const re = new RegExp(`(^|[^\\p{L}\\p{N}_])(${escaped.join('|')})(?=$|[^\\p{L}\\p{N}_])`, 'iu');
    const out: Mention[] = [];
    for (const [source, text] of this.content) {
      if (source === path) continue;
      // Cheap test on the whole note first; most notes never mention the name.
      if (!re.test(text)) continue;
      const lines = text.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const plain = lines[i].replace(/!?\[\[[^\]]*\]\]/g, ' ').replace(/\[[^\]]*\]\([^)]*\)/g, ' ');
        if (re.test(plain)) out.push({ source, line: i, text: lines[i].trim() });
      }
      if (out.length >= 500) break;
    }
    return out.slice(0, 500);
  }

  /** Every tag with the number of notes that use it. Cached until the index changes. */
  tagCounts(): Map<string, number> {
    if (this.tagCache?.version === this.version) return this.tagCache.counts;
    const counts = new Map<string, number>();
    for (const meta of this.meta.values()) {
      const seen = new Set<string>();
      for (const t of meta.tags) seen.add(t.tag.toLowerCase());
      for (const t of meta.frontmatterTags) seen.add(t.toLowerCase());
      for (const t of seen) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    this.tagCache = { version: this.version, counts };
    return counts;
  }

  /** Notes with this tag or one nested under it ("project" also finds "project/alpha"). */
  notesWithTag(tag: string): string[] {
    const want = tag.toLowerCase().replace(/^#/, '');
    const out: string[] = [];
    for (const [path, meta] of this.meta) {
      const tags = [...meta.tags.map((t) => t.tag), ...meta.frontmatterTags].map((t) => t.toLowerCase());
      if (tags.some((t) => t === want || t.startsWith(want + '/'))) out.push(path);
    }
    return out.sort();
  }

  /** Notes that nothing links to and that link to nothing. */
  orphans(): string[] {
    return this.markdownFiles().filter((p) => !this.backlinkIndex.get(p)?.size && !this.resolved.get(p)?.size);
  }

  // ---------------------------------------------------------------- writing

  /** A free path like "Folder/Untitled 2.md" based on the one you want. */
  availablePath(desired: string): string {
    const path = normalize(desired);
    if (!this.byLowerPath.has(path.toLowerCase())) return path;
    const dir = dirname(path);
    const ext = extname(path);
    const base = stem(path);
    for (let n = 1; ; n++) {
      const candidate = join(dir, `${base} ${n}${ext ? '.' + ext : ''}`);
      if (!this.byLowerPath.has(candidate.toLowerCase())) return candidate;
    }
  }

  private markWritten(path: string) {
    this.recentWrites.set(path, Date.now());
    if (this.recentWrites.size > 500) {
      const old = Date.now() - 10_000;
      for (const [p, t] of this.recentWrites) if (t < old) this.recentWrites.delete(p);
    }
  }

  private async ensureFolder(folder: string) {
    if (!folder || this.files.get(folder)?.isFolder) return;
    await this.ensureFolder(dirname(folder));
    if (!(await this.store.exists(folder))) await this.store.mkdir(folder);
    this.addEntry({ path: folder, isFolder: true });
  }

  async createFolder(path: string): Promise<string> {
    const p = this.availablePath(path);
    await this.ensureFolder(dirname(p));
    await this.store.mkdir(p);
    this.addEntry({ path: p, isFolder: true });
    this.emit('file-created', { path: p });
    this.changed();
    return p;
  }

  /** Create a new file. If the path is taken, a number is added to the name. */
  async create(path: string, text = ''): Promise<string> {
    const p = this.availablePath(path);
    await this.ensureFolder(dirname(p));
    this.markWritten(p);
    await this.store.writeText(p, text);
    if (isMarkdown(p)) this.setText(p, text);
    this.addEntry({ path: p, isFolder: false, mtime: Date.now(), size: text.length });
    this.emit('file-created', { path: p });
    this.changed();
    return p;
  }

  async createBinary(path: string, data: Uint8Array): Promise<string> {
    const p = this.availablePath(path);
    await this.ensureFolder(dirname(p));
    this.markWritten(p);
    await this.store.writeBinary(p, data);
    this.addEntry({ path: p, isFolder: false, mtime: Date.now(), size: data.length });
    this.emit('file-created', { path: p });
    this.changed();
    return p;
  }

  /** Save new text for an existing note and re-index it. */
  async write(path: string, text: string): Promise<void> {
    if (this.content.get(path) === text && this.files.has(path)) return;
    this.markWritten(path);
    await this.store.writeText(path, text);
    const existed = this.files.has(path);
    if (existed) {
      this.files.set(path, { path, isFolder: false, mtime: Date.now(), size: text.length });
      this.applyText(path, text);
      this.emit('file-changed', { path, external: false });
    } else {
      await this.ensureFolder(dirname(path));
      if (isMarkdown(path)) this.setText(path, text);
      this.addEntry({ path, isFolder: false, mtime: Date.now(), size: text.length });
      this.emit('file-created', { path });
    }
    this.changed();
  }

  /** New text for a note that is already indexed. */
  private applyText(path: string, text: string) {
    if (!isMarkdown(path)) return;
    const before = this.meta.get(path);
    this.setText(path, text);
    const after = this.meta.get(path)!;
    const oldAliases = before?.aliases ?? [];
    if (oldAliases.join('\u0000') === after.aliases.join('\u0000')) {
      this.resolveOne(path);
      return;
    }
    // Aliases changed: other notes may now point here, or no longer do.
    for (const a of oldAliases) removeFrom(this.byAlias, a.toLowerCase(), path);
    for (const a of after.aliases) addTo(this.byAlias, a.toLowerCase(), path);
    this.resolveMemo.clear();
    this.reresolve([...oldAliases, ...after.aliases].map(linkKey), [path]);
  }

  /**
   * Rename or move a file or folder. With `updateLinks` (the default), every
   * link that pointed to a moved note is rewritten to point to its new place.
   */
  async rename(from: string, to: string, updateLinks = true): Promise<string> {
    from = normalize(from);
    to = normalize(to);
    if (from === to) return to;
    const entry = this.files.get(from);
    if (!entry) throw new Error(`Not found: ${from}`);
    if (isInside(to, from) && entry.isFolder) throw new Error('A folder cannot be moved into itself.');
    const caseOnly = from.toLowerCase() === to.toLowerCase();
    if (!caseOnly) to = this.availablePath(to);

    // Which files move, old path -> new path.
    const moved = new Map<string, string>();
    for (const p of this.files.keys()) {
      if (isInside(p, from)) moved.set(p, to + p.slice(from.length));
    }

    // Work out link edits with the index as it is now. Only notes that link
    // to a moved file (or that move themselves) can need edits.
    type Edit = { link: LinkRef; newTarget: string };
    const edits = new Map<string, Edit[]>(); // keyed by the source's NEW path
    if (updateLinks) {
      const sources = new Set<string>();
      for (const old of moved.keys()) {
        for (const s of this.backlinkIndex.get(old) ?? []) sources.add(s);
        if (this.meta.has(old)) sources.add(old);
      }
      for (const source of sources) {
        const meta = this.meta.get(source);
        if (!meta) continue;
        const newSource = moved.get(source) ?? source;
        for (const link of meta.links) {
          const target = this.resolveLink(link.target, source);
          if (!target) continue;
          const targetMoved = moved.has(target);
          const sourceMovedMd = moved.has(source) && link.kind === 'md';
          if (targetMoved || sourceMovedMd) {
            const list = edits.get(newSource) ?? [];
            list.push({ link, newTarget: moved.get(target) ?? target });
            edits.set(newSource, list);
          }
        }
      }
    }

    await this.ensureFolder(dirname(to));
    this.markWritten(from);
    this.markWritten(to);
    await this.store.rename(from, to);

    const incremental = moved.size <= INCREMENTAL_RENAME_LIMIT;
    const keys = new Set<string>();
    const extra = new Set<string>();

    // Re-key everything under the new paths.
    for (const [oldP, newP] of moved) {
      const e = this.files.get(oldP)!;
      const c = this.content.get(oldP);
      const m = this.meta.get(oldP);
      if (incremental) {
        for (const k of this.namesOf(oldP)) keys.add(k);
        this.removeNames(oldP);
      }
      this.files.delete(oldP);
      this.content.delete(oldP);
      this.foldedText.delete(oldP);
      this.meta.delete(oldP);
      if (incremental) this.resolveOne(oldP); // drops its old outgoing links
      this.files.set(newP, { ...e, path: newP });
      if (c !== undefined) this.content.set(newP, c);
      if (m) {
        this.meta.set(newP, m);
        extra.add(newP);
      }
      if (incremental) {
        this.addNames(newP);
        for (const k of this.namesOf(newP)) keys.add(k);
      }
    }
    this.touchFiles();
    this.resolveMemo.clear();
    if (!incremental) this.rebuildNames();

    // Apply the link edits now that names are known at the new locations.
    for (const [source, list] of edits) {
      const text = this.content.get(source);
      if (text === undefined) continue;
      let out = text;
      for (const { link, newTarget } of [...list].sort((a, b) => b.link.pos.offset - a.link.pos.offset)) {
        if (out.slice(link.pos.offset, link.pos.offset + link.length) !== link.raw) continue;
        out = out.slice(0, link.pos.offset) + this.formatLink(link, newTarget, source) + out.slice(link.pos.offset + link.length);
      }
      if (out !== text) {
        this.markWritten(source);
        await this.store.writeText(source, out);
        this.setText(source, out);
        extra.add(source);
      }
    }

    if (incremental) {
      this.reresolve(keys, extra);
      for (const oldP of moved.keys()) if (!this.backlinkIndex.get(oldP)?.size) this.backlinkIndex.delete(oldP);
    } else {
      this.resolveAll();
    }
    this.emit('file-renamed', { from, to });
    this.changed();
    return to;
  }

  /** Write a link to `targetPath` in the same style as `link` had. */
  formatLink(link: LinkRef, targetPath: string, sourcePath: string): string {
    const bang = link.embed ? '!' : '';
    const sub = link.subpath ? '#' + link.subpath : '';
    if (link.kind === 'wiki') {
      const text = this.linkTextFor(targetPath, sourcePath, link.target.includes('/'));
      return `${bang}[[${text}${sub}${link.alias ? '|' + link.alias : ''}]]`;
    }
    let rel = relative(dirname(sourcePath), targetPath).replace(/ /g, '%20');
    if (/[()<>]/.test(rel)) rel = `<${rel.replace(/%20/g, ' ')}>`;
    return `${bang}[${link.alias}](${rel}${sub})`;
  }

  /** Move a file or folder into the vault's .trash folder. */
  async trash(path: string): Promise<void> {
    const entry = this.files.get(path);
    if (!entry) return;
    if (!(await this.store.exists(TRASH_DIR))) await this.store.mkdir(TRASH_DIR);
    let dest = join(TRASH_DIR, basename(path));
    for (let n = 1; await this.store.exists(dest); n++) {
      const ext = entry.isFolder ? '' : extname(path);
      dest = join(TRASH_DIR, `${entry.isFolder ? basename(path) : stem(path)} ${n}${ext ? '.' + ext : ''}`);
    }
    this.markWritten(path);
    await this.store.rename(path, dest);
    this.forget(path);
  }

  /** Delete for good (no trash). */
  async deletePermanently(path: string): Promise<void> {
    this.markWritten(path);
    await this.store.remove(path);
    this.forget(path);
  }

  private forget(path: string) {
    this.removeEntries([...this.files.keys()].filter((p) => isInside(p, path)));
    this.emit('file-deleted', { path });
    this.changed();
  }

  // ---------------------------------------------------------- outside edits

  /**
   * Bring the index up to date after files changed outside the app
   * (another editor, a sync tool). Safe to call often.
   *
   * With `hints` (paths the file watcher reported), only those paths are
   * checked when the store can look at single files. Otherwise the whole
   * folder is listed again and compared by modified time.
   */
  async refreshFromDisk(hints: string[] = [], options: RefreshOptions = {}): Promise<string[]> {
    const visible = [...new Set(hints.map(normalize))].filter((p) => p && !isHiddenPath(p));
    // Only hidden files changed (a Git commit, our own settings): nothing to do.
    if (hints.length && !visible.length && !options.rereadAll) return [];
    if (visible.length && !options.rereadAll && this.store.stat) {
      const quick = await this.refreshPaths(visible);
      if (quick) return quick;
    }
    return this.refreshAll(new Set(visible), options.rereadAll === true);
  }

  /** Check just these paths. Returns null when a full listing is needed (a new or removed folder). */
  private async refreshPaths(paths: string[]): Promise<string[] | null> {
    const added: FileEntry[] = [];
    const removed: string[] = [];
    const toRead: string[] = [];
    const now = Date.now();
    for (const path of paths) {
      const st = await this.store.stat!(path);
      const old = this.files.get(path);
      if (!st) {
        if (old?.isFolder) return null;
        if (old) removed.push(path);
        continue;
      }
      if (st.isFolder) {
        if (!old) return null; // a new folder: its contents are unknown
        continue;
      }
      if (old?.isFolder) return null;
      const entry = { ...st, path };
      if (!old) {
        for (let d = dirname(path); d && !this.files.has(d); d = dirname(d)) added.push({ path: d, isFolder: true });
        added.push(entry);
      } else {
        this.files.set(path, entry);
      }
      if (isMarkdown(path) && now - (this.recentWrites.get(path) ?? 0) >= 2000) toRead.push(path);
      else if (!old && isMarkdown(path)) toRead.push(path); // brand-new file: always index it
    }
    this.touchFiles();
    if (!added.length && !removed.length && !toRead.length) return [];
    return this.applyDiskChanges(added, removed, await this.readMany(toRead));
  }

  private async refreshAll(forced: Set<string>, rereadAll: boolean): Promise<string[]> {
    const entries = await this.store.list();
    const now = Date.now();
    const seen = new Set<string>();
    const added: FileEntry[] = [];
    const toRead: string[] = [];
    for (const e of entries) {
      const path = normalize(e.path);
      if (!path || isHiddenPath(path)) continue;
      seen.add(path);
      const old = this.files.get(path);
      const entry = { ...e, path };
      if (!old || old.isFolder !== e.isFolder) {
        if (old) {
          // A file became a folder or the other way round: treat as remove + add.
          this.removeEntries([path]);
        }
        added.push(entry);
      } else {
        this.files.set(path, entry);
      }
      if (e.isFolder || !isMarkdown(path)) continue;
      const recent = now - (this.recentWrites.get(path) ?? 0) < 2000;
      const modified =
        rereadAll || !old || forced.has(path) || (e.mtime !== undefined && old.mtime !== undefined && e.mtime > old.mtime + 1);
      if ((modified || !this.content.has(path)) && (!recent || !old)) toRead.push(path);
    }
    const removed = [...this.files.keys()].filter((p) => !seen.has(p));
    this.touchFiles();
    return this.applyDiskChanges(added, removed, await this.readMany(toRead));
  }

  /** Read several notes, in one call when the store supports it. Missing files are left out. */
  private async readMany(paths: string[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    if (!paths.length) return out;
    if (this.store.readTextMany) {
      for (let i = 0; i < paths.length; i += READ_CHUNK) {
        const chunk = paths.slice(i, i + READ_CHUNK);
        const texts = await this.store.readTextMany(chunk);
        chunk.forEach((p, j) => {
          const t = texts[j];
          if (t !== null && t !== undefined) out.set(p, t);
        });
      }
      return out;
    }
    for (const p of paths) {
      try {
        out.set(p, await this.store.readText(p));
      } catch {
        /* file vanished between list and read */
      }
    }
    return out;
  }

  /** Apply what changed on disk to the index and tell listeners. */
  private applyDiskChanges(added: FileEntry[], removed: string[], texts: Map<string, string>): string[] {
    const changed: string[] = [];
    const addedPaths = new Set(added.map((e) => e.path));
    if (removed.length) {
      // Removing a folder entry also removes everything inside it.
      const gone = new Set<string>();
      for (const r of removed) for (const p of this.files.keys()) if (isInside(p, r)) gone.add(p);
      this.removeEntries([...gone]);
      for (const p of gone) {
        changed.push(p);
        this.emit('file-deleted', { path: p });
      }
    }
    const updated: string[] = [];
    for (const [path, text] of texts) {
      if (addedPaths.has(path) || text === this.content.get(path)) continue;
      if (!this.files.has(path)) continue;
      this.applyText(path, text);
      updated.push(path);
    }
    for (const e of added) {
      if (!e.isFolder && isMarkdown(e.path)) {
        const text = texts.get(e.path);
        if (text === undefined) continue; // could not be read; it will be picked up next time
        this.setText(e.path, text);
      }
      this.addEntry(e);
      changed.push(e.path);
      if (!e.isFolder) this.emit('file-created', { path: e.path });
    }
    for (const p of updated) {
      changed.push(p);
      this.emit('file-changed', { path: p, external: true });
    }
    if (changed.length) this.changed();
    return changed;
  }

  // ---------------------------------------------------------- vault config

  async readConfig<T extends object>(name: string, fallback: T): Promise<T> {
    try {
      const text = await this.store.readText(join(CONFIG_DIR, name + '.json'));
      return { ...fallback, ...JSON.parse(text) };
    } catch {
      return { ...fallback };
    }
  }

  async writeConfig(name: string, data: object): Promise<void> {
    if (!(await this.store.exists(CONFIG_DIR))) await this.store.mkdir(CONFIG_DIR);
    await this.store.writeText(join(CONFIG_DIR, name + '.json'), JSON.stringify(data, null, 2) + '\n');
  }

  // ---------------------------------------------------------------- indexing

  private changed() {
    this.version++;
    this.emit('index-changed', {});
  }

  /** Forget cached listings after files were added, removed or updated. */
  private touchFiles() {
    this.mdList = null;
    this.childIndex = null;
  }

  private setText(path: string, text: string) {
    this.content.set(path, text);
    this.foldedText.delete(path);
    this.meta.set(path, parseNote(text));
  }

  /** Add one file or folder (its text, if any, must already be set) and update links that may now resolve to it. */
  private addEntry(entry: FileEntry) {
    const path = entry.path;
    const existed = this.files.has(path);
    if (existed) this.removeNames(path);
    this.files.set(path, entry);
    this.touchFiles();
    this.addNames(path);
    this.resolveMemo.clear();
    this.reresolve(this.namesOf(path), this.meta.has(path) ? [path] : []);
  }

  /** Remove files and folders from the index and update links that pointed to them. */
  private removeEntries(paths: string[]) {
    if (!paths.length) return;
    const keys = new Set<string>();
    for (const p of paths) {
      if (!this.files.has(p)) continue;
      for (const k of this.namesOf(p)) keys.add(k);
      this.removeNames(p);
      this.files.delete(p);
      this.content.delete(p);
      this.foldedText.delete(p);
      this.meta.delete(p);
      this.resolveOne(p); // drops its outgoing links
    }
    this.touchFiles();
    this.resolveMemo.clear();
    this.reresolve(keys);
    for (const p of paths) if (!this.backlinkIndex.get(p)?.size) this.backlinkIndex.delete(p);
  }

  /** Link keys under which other notes could refer to this file. */
  private namesOf(path: string): string[] {
    const e = this.files.get(path);
    if (!e || e.isFolder) return [];
    const keys = [isMarkdown(path) ? stem(path).toLowerCase() : basename(path).toLowerCase()];
    for (const a of this.meta.get(path)?.aliases ?? []) keys.push(linkKey(a));
    return keys;
  }

  private addNames(path: string) {
    const e = this.files.get(path);
    if (!e) return;
    addTo(this.byLowerPath, path.toLowerCase(), path);
    if (e.isFolder) return;
    if (isMarkdown(path)) addTo(this.byStem, stem(path).toLowerCase(), path);
    else addTo(this.byFileName, basename(path).toLowerCase(), path);
    for (const a of this.meta.get(path)?.aliases ?? []) addTo(this.byAlias, a.toLowerCase(), path);
  }

  private removeNames(path: string) {
    const e = this.files.get(path);
    if (!e) return;
    removeFrom(this.byLowerPath, path.toLowerCase(), path);
    if (e.isFolder) return;
    if (isMarkdown(path)) removeFrom(this.byStem, stem(path).toLowerCase(), path);
    else removeFrom(this.byFileName, basename(path).toLowerCase(), path);
    for (const a of this.meta.get(path)?.aliases ?? []) removeFrom(this.byAlias, a.toLowerCase(), path);
  }

  private rebuildNames() {
    this.byLowerPath.clear();
    this.byStem.clear();
    this.byFileName.clear();
    this.byAlias.clear();
    this.resolveMemo.clear();
    for (const path of this.files.keys()) this.addNames(path);
  }

  /** Resolve again every note that uses one of these link keys, plus `extra` notes. */
  private reresolve(keys: Iterable<string>, extra: Iterable<string> = []) {
    const todo = new Set<string>(extra);
    for (const k of keys) for (const s of this.linkKeyIndex.get(k) ?? []) todo.add(s);
    for (const s of todo) this.resolveOne(s);
  }

  private resolveAll() {
    this.resolved.clear();
    this.unresolved.clear();
    this.backlinkIndex.clear();
    this.linkKeyIndex.clear();
    this.sourceKeys.clear();
    for (const path of this.meta.keys()) this.resolveOne(path, false);
  }

  /** (Re)compute one note's outgoing links. If the note is gone, just forget its links. */
  private resolveOne(path: string, clearOld = true) {
    if (clearOld) {
      for (const target of this.resolved.get(path)?.keys() ?? []) this.backlinkIndex.get(target)?.delete(path);
      this.resolved.delete(path);
      this.unresolved.delete(path);
      for (const k of this.sourceKeys.get(path) ?? []) {
        const set = this.linkKeyIndex.get(k);
        set?.delete(path);
        if (set && !set.size) this.linkKeyIndex.delete(k);
      }
      this.sourceKeys.delete(path);
    }
    const meta = this.meta.get(path);
    if (!meta) return;
    const keys = new Set<string>();
    const dir = dirname(path);
    for (const link of meta.links) {
      if (link.target.trim()) for (const k of linkKeysOf(link.target)) keys.add(k);
      const target = this.resolveLink(link.target, path, dir);
      if (target) {
        bump(this.resolved, path, target);
        let set = this.backlinkIndex.get(target);
        if (!set) this.backlinkIndex.set(target, (set = new Set()));
        set.add(path);
      } else if (link.target) {
        bump(this.unresolved, path, link.target);
      }
    }
    if (keys.size) {
      this.sourceKeys.set(path, [...keys]);
      for (const k of keys) {
        let set = this.linkKeyIndex.get(k);
        if (!set) this.linkKeyIndex.set(k, (set = new Set()));
        set.add(path);
      }
    }
  }
}
