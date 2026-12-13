// SPDX-License-Identifier: MIT
// A vault kept in memory. Used for the demo vault and for tests.
import { dirname, isInside, normalize } from '../core/path';
import type { FileEntry, FileStore } from '../core/types';

type Node = { kind: 'file'; data: Uint8Array; mtime: number } | { kind: 'folder' };

const enc = new TextEncoder();
const dec = new TextDecoder();

export class MemoryStore implements FileStore {
  readonly name: string;
  readonly location = '';
  private nodes = new Map<string, Node>();

  constructor(name = 'Demo', files: Record<string, string | Uint8Array> = {}) {
    this.name = name;
    for (const [path, data] of Object.entries(files)) {
      const p = normalize(path);
      this.ensureParents(p);
      this.nodes.set(p, { kind: 'file', data: typeof data === 'string' ? enc.encode(data) : data, mtime: Date.now() });
    }
  }

  private ensureParents(path: string) {
    for (let d = dirname(path); d; d = dirname(d)) {
      if (!this.nodes.has(d)) this.nodes.set(d, { kind: 'folder' });
    }
  }

  async list(): Promise<FileEntry[]> {
    return [...this.nodes].map(([path, n]) =>
      n.kind === 'folder' ? { path, isFolder: true } : { path, isFolder: false, mtime: n.mtime, size: n.data.length },
    );
  }

  private file(path: string) {
    const n = this.nodes.get(normalize(path));
    if (!n || n.kind !== 'file') throw new Error(`File not found: ${path}`);
    return n;
  }

  async readText(path: string) {
    return dec.decode(this.file(path).data);
  }

  async readBinary(path: string) {
    return this.file(path).data.slice();
  }

  async writeText(path: string, data: string) {
    await this.writeBinary(path, enc.encode(data));
  }

  async writeBinary(path: string, data: Uint8Array) {
    const p = normalize(path);
    this.ensureParents(p);
    this.nodes.set(p, { kind: 'file', data: data.slice(), mtime: Date.now() });
  }

  async mkdir(path: string) {
    const p = normalize(path);
    this.ensureParents(p);
    if (!this.nodes.has(p)) this.nodes.set(p, { kind: 'folder' });
  }

  async rename(from: string, to: string) {
    const a = normalize(from);
    const b = normalize(to);
    if (!this.nodes.has(a)) throw new Error(`Not found: ${from}`);
    const moves: [string, Node][] = [];
    for (const [p, n] of this.nodes) if (isInside(p, a)) moves.push([p, n]);
    for (const [p] of moves) this.nodes.delete(p);
    this.ensureParents(b);
    for (const [p, n] of moves) this.nodes.set(b + p.slice(a.length), n);
  }

  async remove(path: string) {
    const p = normalize(path);
    for (const k of [...this.nodes.keys()]) if (isInside(k, p)) this.nodes.delete(k);
  }

  async exists(path: string) {
    return this.nodes.has(normalize(path));
  }

  async stat(path: string): Promise<FileEntry | null> {
    const p = normalize(path);
    const n = this.nodes.get(p);
    if (!n) return null;
    return n.kind === 'folder' ? { path: p, isFolder: true } : { path: p, isFolder: false, mtime: n.mtime, size: n.data.length };
  }

  async readTextMany(paths: string[]): Promise<(string | null)[]> {
    return paths.map((p) => {
      const n = this.nodes.get(normalize(p));
      return n?.kind === 'file' ? dec.decode(n.data) : null;
    });
  }
}
