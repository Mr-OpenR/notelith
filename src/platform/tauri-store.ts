// SPDX-License-Identifier: MIT
// A vault on the user's disk, through the Tauri desktop shell.
import { exists, mkdir, readDir, readFile, readTextFile, remove, rename, watch, writeFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { open } from '@tauri-apps/plugin-dialog';
import { normalize } from '../core/path';
import type { FileEntry, FileStore } from '../core/types';

/** Folders we never walk into (they can be huge and are never notes). */
const SKIP_DIRS = new Set(['.git', 'node_modules', '.trash', '.obsidian', '.notelith']);

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function toSlash(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '');
}

export class TauriStore implements FileStore {
  readonly name: string;
  readonly location: string;
  private root: string;

  constructor(rootPath: string) {
    this.location = rootPath;
    this.root = toSlash(rootPath);
    const parts = this.root.split('/');
    this.name = parts[parts.length - 1] || this.root;
  }

  private abs(path: string): string {
    const rel = normalize(path);
    return rel ? `${this.root}/${rel}` : this.root;
  }

  async list(): Promise<FileEntry[]> {
    const out: FileEntry[] = [];
    const walk = async (rel: string): Promise<void> => {
      let entries;
      try {
        entries = await readDir(this.abs(rel));
      } catch (err) {
        console.warn('[notelith] cannot read folder', rel, err);
        return;
      }
      const subdirs: string[] = [];
      for (const e of entries) {
        const path = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory) {
          if (SKIP_DIRS.has(e.name)) continue;
          out.push({ path, isFolder: true });
          subdirs.push(path);
        } else if (e.isFile) {
          out.push({ path, isFolder: false });
        }
      }
      // Walk a few folders at a time to stay fast without flooding the shell.
      for (let i = 0; i < subdirs.length; i += 8) await Promise.all(subdirs.slice(i, i + 8).map(walk));
    };
    await walk('');
    return out;
  }

  readText(path: string) {
    return readTextFile(this.abs(path));
  }

  readBinary(path: string) {
    return readFile(this.abs(path));
  }

  writeText(path: string, data: string) {
    return writeTextFile(this.abs(path), data);
  }

  writeBinary(path: string, data: Uint8Array) {
    return writeFile(this.abs(path), data);
  }

  mkdir(path: string) {
    return mkdir(this.abs(path), { recursive: true });
  }

  rename(from: string, to: string) {
    return rename(this.abs(from), this.abs(to));
  }

  remove(path: string) {
    return remove(this.abs(path), { recursive: true });
  }

  exists(path: string) {
    return exists(this.abs(path));
  }

  async watch(onChange: (paths: string[]) => void): Promise<() => void> {
    const prefix = this.root.toLowerCase() + '/';
    return watch(
      this.root,
      (event) => {
        const rel = event.paths
          .map(toSlash)
          .filter((p) => p.toLowerCase().startsWith(prefix))
          .map((p) => p.slice(prefix.length));
        if (rel.length) onChange(rel);
      },
      { recursive: true, delayMs: 400 },
    );
  }
}

/** Ask the user to pick a folder. Returns its absolute path, or null. */
export async function pickFolder(title: string): Promise<string | null> {
  const result = await open({ directory: true, multiple: false, title });
  return typeof result === 'string' ? result : null;
}

/** Create a new, empty vault folder inside `parent`. */
export async function createVaultFolder(parent: string, name: string): Promise<string> {
  const path = `${toSlash(parent)}/${name}`;
  await mkdir(path, { recursive: true });
  return path;
}
