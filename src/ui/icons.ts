// SPDX-License-Identifier: MIT
// Icons from Lucide (ISC licence). Only the ones we use are imported.
import {
  ArrowLeft, ArrowRight, BookOpen, ChevronDown, ChevronRight, Columns2, Copy, ExternalLink, File, FileImage, FilePlus,
  FileText, Folder, FolderOpen, FolderPlus, GitFork, Hash, Link, Link2Off, ListTree, Moon, PanelLeft, PanelRight,
  Pencil, Plus, Search, Settings, Sparkles, Sun, Trash2, Vault, X, CalendarDays, Command, Shuffle, ChevronsDownUp,
  ArrowUpRight, FolderInput, RefreshCw, LayoutTemplate, Printer, FileDown, ClipboardCopy, FolderSearch, Link2,
} from 'lucide';
import type { IconNode } from 'lucide';

export type { IconNode };

export const ICONS = {
  back: ArrowLeft,
  forward: ArrowRight,
  read: BookOpen,
  chevronDown: ChevronDown,
  chevronRight: ChevronRight,
  split: Columns2,
  copy: Copy,
  external: ExternalLink,
  file: File,
  image: FileImage,
  newNote: FilePlus,
  note: FileText,
  folder: Folder,
  folderOpen: FolderOpen,
  newFolder: FolderPlus,
  graph: GitFork,
  tag: Hash,
  link: Link,
  unlinked: Link2Off,
  outline: ListTree,
  moon: Moon,
  sun: Sun,
  leftPanel: PanelLeft,
  rightPanel: PanelRight,
  edit: Pencil,
  plus: Plus,
  search: Search,
  settings: Settings,
  sparkles: Sparkles,
  trash: Trash2,
  vault: Vault,
  close: X,
  calendar: CalendarDays,
  command: Command,
  random: Shuffle,
  collapse: ChevronsDownUp,
  outgoing: ArrowUpRight,
  move: FolderInput,
  reload: RefreshCw,
  template: LayoutTemplate,
  print: Printer,
  exportFile: FileDown,
  copyRich: ClipboardCopy,
  revealSystem: FolderSearch,
  appLink: Link2,
} satisfies Record<string, IconNode>;

export type IconName = keyof typeof ICONS;
