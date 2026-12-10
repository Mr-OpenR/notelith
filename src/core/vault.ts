// SPDX-License-Identifier: MIT
// The vault: every file in the user's folder, plus an index of what each
// Markdown note links to. It keeps backlinks up to date and rewrites links
// when notes are renamed or moved.
import { Emitter } from './emitter';
import { parseNote } from './parse';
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

/** Folder for app settings inside a vault. */
export const CONFIG_DIR = '.notelith';
/** Deleted files go here so they can be recovered. */
export const TRASH_DIR = '.trash';

function isHiddenPath(path: string): boolean {
  return path.split('/').some((seg) => seg.startsWith('.'));
}

function bump(map: Map<string, Map<string, number>>, a: string, b: string) {
  let inner = map.get(a);
  if (!inner) map.set(a, (inner = new Map()));
  inner.set(b, (inner.get(b) ?? 0) + 1);
}

export class Vault extends Emitter<VaultEvents> {
  readonly store: FileStore;
  /** Every visible file and folder, keyed by path. */
  readonly files = new Map<string, FileEntry>();
  private meta = new Map<string, NoteMeta>();
  private content = new Map<string, string>();
  private lowerPath = new Map<string, string>();
  private byStem = new Map<string, string[]>();
  private byFileName = new Map<string, string[]>();
  private byAlias = new Map<string, string[]>();
  /** source note -> target file -> number of links */
  readonly resolved = new Map<string, Map<string, number>>();
  /** source note -> link text that matches no file -> count */
  readonly unresolved = new Map<string, Map<string, number>>();
  private backlinkIndex = new Map<string, Set<string>>();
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
    for (const e of entries) {
      const path = normalize(e.path);
      if (!path || isHiddenPath(path)) continue;
      this.files.set(path, { ...e, path });
    }
    const notes = this.markdownFiles();
    let done = 0;
    const batch = 24;
    for (let i = 0; i < notes.length; i += batch) {
      await Promise.all(
        notes.slice(i, i + batch).map(async (p) => {
          try {
            const text = await this.store.readText(p);
            this.content.set(p, text);
            this.meta.set(p, parseNote(text));
          } catch (err) {
            console.warn('[notelith] could not read', p, err);
          }
          done++;
        }),
      );
      onProgress?.(done, notes.length);
    }
    this.rebuildNames();
    this.resolveAll();
    this.emit('loaded', { fileCount: this.files.size });
    this.emit('index-changed', {});
  }

  // ---------------------------------------------------------------- queries

  markdownFiles(): string[] {
    return [...this.files.values()].filter((f) => !f.isFolder && isMarkdown(f.path)).map((f) => f.path).sort();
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

  /** Children of a folder ("" for the root), folders first, then by name. */
  children(folder: string): FileEntry[] {
    const out: FileEntry[] = [];
    for (const f of this.files.values()) if (dirname(f.path) === folder) out.push(f);
    return out.sort((a, b) =>
      a.isFolder !== b.isFolder ? (a.isFolder ? -1 : 1) : basename(a.path).localeCompare(basename(b.path), undefined, { numeric: true, sensitivity: 'base' }),
    );
  }

  getMeta(path: string): NoteMeta | null {
    return this.meta.get(path) ?? null;
  }

  /** Cached text of a note (Markdown files only). */
  getCachedText(path: string): string | null {
    return this.content.get(path) ?? null;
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
  resolveLink(target: string, sourcePath: string): string | null {
    let t = target.trim();
    if (!t) return this.files.has(sourcePath) ? sourcePath : null;
    t = normalize(t);
    const lower = t.toLowerCase();
    const sourceDir = dirname(sourcePath);
    const tryPath = (p: string) => this.lowerPath.get(p.toLowerCase()) ?? null;
    const isFile = (p: string | null) => (p && !this.files.get(p)?.isFolder ? p : null);

    const relativeStyle = target.trim().startsWith('./') || target.trim().startsWith('../');
    const inSourceDir = () => {
      const rel = join(sourceDir, target.trim());
      return isFile(tryPath(rel)) ?? isFile(tryPath(rel + '.md'));
    };
    const fromRoot = () => isFile(tryPath(t)) ?? isFile(tryPath(t + '.md'));

    // 1. "./x" and "../x" are relative to the note's folder; a bare name
    //    prefers a file in the same folder; a path is read from the vault root.
    let hit = relativeStyle ? inSourceDir() : t.includes('/') ? fromRoot() ?? inSourceDir() : inSourceDir() ?? fromRoot();
    if (hit) return hit;
    // 2. A partial path ("Folder/Note") that ends a longer path.
    if (t.includes('/') && !relativeStyle) {
      const ends = [...this.files.keys()].filter((p) => {
        const pl = p.toLowerCase();
        return !this.files.get(p)!.isFolder && (pl.endsWith('/' + lower) || pl.endsWith('/' + lower + '.md'));
      });
      if (ends.length) return this.pickClosest(ends, sourceDir);
    }
    // 3. Just a name: match notes by name, other files by full file name.
    const name = basename(lower);
    const candidates = [
      ...(this.byStem.get(name) ?? []),
      ...(this.byStem.get(name.replace(/\.(md|markdown)$/, '')) ?? []),
      ...(this.byFileName.get(name) ?? []),
    ].filter((p, i, arr) => arr.indexOf(p) === i);
    if (!t.includes('/') && candidates.length) return this.pickClosest(candidates, sourceDir);
    // 4. Aliases from frontmatter.
    const alias = this.byAlias.get(lower);
    if (alias?.length) return this.pickClosest(alias, sourceDir);
    return null;
  }

  private pickClosest(paths: string[], sourceDir: string): string {
    if (paths.length === 1) return paths[0];
    const same = paths.filter((p) => dirname(p) === sourceDir);
    if (same.length) return same[0];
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
      const lines = text.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const plain = lines[i].replace(/!?\[\[[^\]]*\]\]/g, ' ').replace(/\[[^\]]*\]\([^)]*\)/g, ' ');
        if (re.test(plain)) out.push({ source, line: i, text: lines[i].trim() });
      }
    }
    return out.slice(0, 500);
  }

  /** Every tag with the number of notes that use it. */
  tagCounts(): Map<string, number> {
    const counts = new Map<string, number>();
    for (const meta of this.meta.values()) {
      const seen = new Set<string>();
      for (const t of meta.tags) seen.add(t.tag.toLowerCase());
      for (const t of meta.frontmatterTags) seen.add(t.toLowerCase());
      for (const t of seen) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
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
    if (!this.lowerPath.has(path.toLowerCase())) return path;
    const dir = dirname(path);
    const ext = extname(path);
    const base = stem(path);
    for (let n = 1; ; n++) {
      const candidate = join(dir, `${base} ${n}${ext ? '.' + ext : ''}`);
      if (!this.lowerPath.has(candidate.toLowerCase())) return candidate;
    }
  }

  private markWritten(path: string) {
    this.recentWrites.set(path, Date.now());
  }

  private async ensureFolder(folder: string) {
    if (!folder || this.files.get(folder)?.isFolder) return;
    await this.ensureFolder(dirname(folder));
    if (!(await this.store.exists(folder))) await this.store.mkdir(folder);
    this.files.set(folder, { path: folder, isFolder: true });
    this.lowerPath.set(folder.toLowerCase(), folder);
  }

  async createFolder(path: string): Promise<string> {
    const p = this.availablePath(path);
    await this.ensureFolder(dirname(p));
    await this.store.mkdir(p);
    this.files.set(p, { path: p, isFolder: true });
    this.lowerPath.set(p.toLowerCase(), p);
    this.emit('file-created', { path: p });
    this.emit('index-changed', {});
    return p;
  }

  /** Create a new file. If the path is taken, a number is added to the name. */
  async create(path: string, text = ''): Promise<string> {
    const p = this.availablePath(path);
    await this.ensureFolder(dirname(p));
    this.markWritten(p);
    await this.store.writeText(p, text);
    this.files.set(p, { path: p, isFolder: false, mtime: Date.now(), size: text.length });
    if (isMarkdown(p)) {
      this.content.set(p, text);
      this.meta.set(p, parseNote(text));
    }
    this.rebuildNames();
    this.resolveAll();
    this.emit('file-created', { path: p });
    this.emit('index-changed', {});
    return p;
  }

  async createBinary(path: string, data: Uint8Array): Promise<string> {
    const p = this.availablePath(path);
    await this.ensureFolder(dirname(p));
    this.markWritten(p);
    await this.store.writeBinary(p, data);
    this.files.set(p, { path: p, isFolder: false, mtime: Date.now(), size: data.length });
    this.rebuildNames();
    this.resolveAll();
    this.emit('file-created', { path: p });
    this.emit('index-changed', {});
    return p;
  }

  /** Save new text for an existing note and re-index it. */
  async write(path: string, text: string): Promise<void> {
    if (this.content.get(path) === text && this.files.has(path)) return;
    this.markWritten(path);
    await this.store.writeText(path, text);
    const existed = this.files.has(path);
    this.files.set(path, { path, isFolder: false, mtime: Date.now(), size: text.length });
    if (!existed) this.lowerPath.set(path.toLowerCase(), path);
    this.applyText(path, text);
    this.emit(existed ? 'file-changed' : 'file-created', existed ? { path, external: false } : { path });
  }

  private applyText(path: string, text: string) {
    if (!isMarkdown(path)) return;
    const before = this.meta.get(path);
    this.content.set(path, text);
    const meta = parseNote(text);
    this.meta.set(path, meta);
    if ((before?.aliases ?? []).join('\u0000') !== meta.aliases.join('\u0000')) {
      this.rebuildNames();
      this.resolveAll();
    } else {
      this.resolveOne(path);
    }
    this.emit('index-changed', {});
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

    // Work out link edits with the index as it is now.
    type Edit = { link: LinkRef; newTarget: string };
    const edits = new Map<string, Edit[]>(); // keyed by the source's NEW path
    if (updateLinks) {
      for (const [source, meta] of this.meta) {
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

    // Re-key everything under the new paths.
    for (const [oldP, newP] of moved) {
      const e = this.files.get(oldP)!;
      this.files.delete(oldP);
      this.files.set(newP, { ...e, path: newP });
      const c = this.content.get(oldP);
      if (c !== undefined) {
        this.content.delete(oldP);
        this.content.set(newP, c);
      }
      const m = this.meta.get(oldP);
      if (m) {
        this.meta.delete(oldP);
        this.meta.set(newP, m);
      }
    }
    this.rebuildNames();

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
        this.content.set(source, out);
        this.meta.set(source, parseNote(out));
      }
    }

    this.resolveAll();
    this.emit('file-renamed', { from, to });
    this.emit('index-changed', {});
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
    for (const p of [...this.files.keys()]) {
      if (isInside(p, path)) {
        this.files.delete(p);
        this.content.delete(p);
        this.meta.delete(p);
      }
    }
    this.rebuildNames();
    this.resolveAll();
    this.emit('file-deleted', { path });
    this.emit('index-changed', {});
  }

  // ---------------------------------------------------------- outside edits

  /**
   * Bring the index up to date after files changed outside the app
   * (another editor, a sync tool). Safe to call often.
   */
  async refreshFromDisk(hints: string[] = []): Promise<string[]> {
    const forced = new Set(hints.map(normalize));
    const entries = await this.store.list();
    const now = Date.now();
    const seen = new Set<string>();
    const changed: string[] = [];
    for (const e of entries) {
      const path = normalize(e.path);
      if (!path || isHiddenPath(path)) continue;
      seen.add(path);
      const old = this.files.get(path);
      const recent = now - (this.recentWrites.get(path) ?? 0) < 2000;
      this.files.set(path, { ...e, path });
      if (e.isFolder || !isMarkdown(path)) {
        if (!old) changed.push(path);
        continue;
      }
      const modified = !old || forced.has(path) || (e.mtime !== undefined && old.mtime !== undefined && e.mtime > old.mtime + 1);
      if ((modified || !this.content.has(path)) && !recent) {
        try {
          const text = await this.store.readText(path);
          if (text !== this.content.get(path)) {
            this.content.set(path, text);
            this.meta.set(path, parseNote(text));
            changed.push(path);
            this.emit(old ? 'file-changed' : 'file-created', old ? { path, external: true } : { path });
          }
        } catch {
          /* file vanished between list and read */
        }
      }
    }
    for (const p of [...this.files.keys()]) {
      if (!seen.has(p)) {
        this.files.delete(p);
        this.content.delete(p);
        this.meta.delete(p);
        changed.push(p);
        this.emit('file-deleted', { path: p });
      }
    }
    if (changed.length) {
      this.rebuildNames();
      this.resolveAll();
      this.emit('index-changed', {});
    }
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

  private rebuildNames() {
    this.lowerPath.clear();
    this.byStem.clear();
    this.byFileName.clear();
    this.byAlias.clear();
    const add = (map: Map<string, string[]>, key: string, path: string) => {
      const list = map.get(key);
      if (list) list.push(path);
      else map.set(key, [path]);
    };
    for (const f of this.files.values()) {
      this.lowerPath.set(f.path.toLowerCase(), f.path);
      if (f.isFolder) continue;
      if (isMarkdown(f.path)) add(this.byStem, stem(f.path).toLowerCase(), f.path);
      else add(this.byFileName, basename(f.path).toLowerCase(), f.path);
    }
    for (const [path, meta] of this.meta) {
      for (const a of meta.aliases) add(this.byAlias, a.toLowerCase(), path);
    }
  }

  private resolveAll() {
    this.resolved.clear();
    this.unresolved.clear();
    this.backlinkIndex.clear();
    for (const path of this.meta.keys()) this.resolveOne(path, false);
  }

  private resolveOne(path: string, clearOld = true) {
    if (clearOld) {
      for (const target of this.resolved.get(path)?.keys() ?? []) this.backlinkIndex.get(target)?.delete(path);
      this.resolved.delete(path);
      this.unresolved.delete(path);
    }
    const meta = this.meta.get(path);
    if (!meta) return;
    for (const link of meta.links) {
      const target = this.resolveLink(link.target, path);
      if (target) {
        bump(this.resolved, path, target);
        let set = this.backlinkIndex.get(target);
        if (!set) this.backlinkIndex.set(target, (set = new Set()));
        set.add(path);
      } else if (link.target) {
        bump(this.unresolved, path, link.target);
      }
    }
  }
}
