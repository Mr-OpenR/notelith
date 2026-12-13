// SPDX-License-Identifier: MIT

/** A file or folder in the vault. Paths are vault-relative with "/" separators. */
export interface FileEntry {
  path: string;
  isFolder: boolean;
  /** Last modified time in ms, when the store knows it. */
  mtime?: number;
  size?: number;
}

/** Where something sits in a note's text. Lines and columns start at 0. */
export interface TextPos {
  line: number;
  col: number;
  offset: number;
}

/** A link written in a note: [[target#sub|alias]], ![[embed]] or [text](target.md). */
export interface LinkRef {
  /** Link target as written, without #subpath (e.g. "Folder/Note" or "Note.md"). */
  target: string;
  /** Heading or block reference after "#", without the "#". */
  subpath: string;
  /** Display text (alias) when given. */
  alias: string;
  embed: boolean;
  /** "wiki" for [[..]], "md" for [..](..). */
  kind: 'wiki' | 'md';
  /** The full original text of the link, e.g. "![[Note#Intro|see]]". */
  raw: string;
  pos: TextPos;
  /** Length of `raw` in characters. */
  length: number;
}

export interface TagRef {
  /** Tag without "#", e.g. "project/alpha". */
  tag: string;
  pos: TextPos;
}

export interface HeadingRef {
  level: number;
  text: string;
  pos: TextPos;
}

export interface TaskRef {
  text: string;
  done: boolean;
  line: number;
}

export interface NoteMeta {
  links: LinkRef[];
  tags: TagRef[];
  /** Tags declared in the frontmatter "tags" property. */
  frontmatterTags: string[];
  headings: HeadingRef[];
  /** Block ids (written as ^id at the end of a line) mapped to their line. */
  blocks: Record<string, number>;
  tasks: TaskRef[];
  aliases: string[];
  frontmatter: Record<string, unknown> | null;
  /** Line where the body starts (after frontmatter). */
  bodyStartLine: number;
  wordCount: number;
}

/**
 * Storage behind a vault: the user's folder on disk, a browser-picked folder,
 * or an in-memory demo. All paths are vault-relative.
 */
export interface FileStore {
  /** Display name of the vault (usually the folder name). */
  readonly name: string;
  /** Absolute location, shown to the user (may be empty for in-memory stores). */
  readonly location: string;
  /** Every file and folder in the vault, recursively. */
  list(): Promise<FileEntry[]>;
  readText(path: string): Promise<string>;
  readBinary(path: string): Promise<Uint8Array>;
  writeText(path: string, data: string): Promise<void>;
  writeBinary(path: string, data: Uint8Array): Promise<void>;
  mkdir(path: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  /** Permanently remove a file or folder (folders recursively). */
  remove(path: string): Promise<void>;
  exists(path: string): Promise<boolean>;
  /**
   * Optional: details of one file or folder, or null if it does not exist.
   * Lets the vault check only the paths a file watcher reported instead of
   * listing the whole folder again.
   */
  stat?(path: string): Promise<FileEntry | null>;
  /**
   * Optional: read many notes in one call (much faster than one call per
   * file through the desktop shell). Returns the texts in the same order;
   * null for a file that could not be read.
   */
  readTextMany?(paths: string[]): Promise<(string | null)[]>;
  /** Optional: where a vault file is on disk, for handing to other apps. */
  absolutePath?(path: string): string;
  /**
   * Optional: call `onChange` when files change outside the app.
   * Returns a function that stops watching.
   */
  watch?(onChange: (paths: string[]) => void): Promise<() => void>;
}
