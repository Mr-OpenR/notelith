// SPDX-License-Identifier: MIT
// App state and the actions behind every button, menu and command.
import { Vault } from '../core/vault';
import { basename, dirname, extname, isImage, isInside, isMarkdown, join, normalize, sanitizeFileName, stem } from '../core/path';
import { fillTemplate, formatDate } from '../core/dates';
import { headingSlug } from '../core/parse';
import type { FileStore } from '../core/types';
import { MemoryStore } from '../platform/memory-store';
import { demoFiles } from '../platform/demo';
import { TauriStore, createVaultFolder, isTauri, pickFolder } from '../platform/tauri-store';
import { DEFAULT_VAULT_CONFIG, loadAppSettings, saveAppSettings, type AppSettings, type VaultConfig } from './settings';
import { setLanguage, t } from '../i18n/index.svelte';
import type { MessageKey } from '../i18n/en';
import { buildOpenUri, combineText, parseNotelithUri } from '../core/uri';
import { invoke } from '@tauri-apps/api/core';
import { save as saveDialog } from '@tauri-apps/plugin-dialog';
import { writeTextFile } from '@tauri-apps/plugin-fs';

export type TabKind = 'note' | 'graph' | 'empty';
export interface Tab {
  id: string;
  kind: TabKind;
  path: string;
  mode: 'edit' | 'read';
  back: string[];
  forward: string[];
  /** Where to scroll after opening ("#Heading", "#^block" or a line). */
  target: { subpath?: string; line?: number } | null;
  /** Bumped to ask the view to apply `target` again. */
  nonce: number;
}
export interface Pane {
  id: string;
  tabs: Tab[];
  active: number;
}

export interface MenuItem {
  label: string;
  icon?: string;
  danger?: boolean;
  action: () => void;
}

export type Modal =
  | { kind: 'palette'; mode: 'files' | 'commands' | 'templates' | 'folders'; onPick?: (value: string) => void }
  | { kind: 'prompt'; title: string; value: string; selectStem?: boolean; onSubmit: (value: string) => void | Promise<void> }
  | { kind: 'confirm'; title: string; message: string; confirmLabel: string; danger: boolean; onConfirm: () => void | Promise<void> }
  | { kind: 'settings' };

/** What the active editor exposes to commands. */
export interface EditorHandle {
  insert(text: string): void;
  wrap(before: string, after: string): void;
  toggleTask(): void;
  focus(): void;
  scrollToLine(line: number): void;
}

let counter = 0;
const newId = () => `t${Date.now().toString(36)}${(counter++).toString(36)}`;

function makeTab(kind: TabKind, path = '', mode: 'edit' | 'read' = 'edit'): Tab {
  return { id: newId(), kind, path, mode, back: [], forward: [], target: null, nonce: 0 };
}

class AppState {
  settings = $state<AppSettings>(loadAppSettings());
  config = $state<VaultConfig>({ ...DEFAULT_VAULT_CONFIG });
  vault = $state.raw<Vault | null>(null);
  /** Increases whenever links/tags/files change; read it to re-run derived values. */
  indexVersion = $state(0);
  loading = $state<{ name: string; done: number; total: number } | null>(null);
  panes = $state<Pane[]>([{ id: newId(), tabs: [makeTab('empty')], active: 0 }]);
  activePane = $state(0);
  leftOpen = $state(true);
  rightOpen = $state(true);
  leftTab = $state<'files' | 'search' | 'tags'>('files');
  rightTab = $state<'backlinks' | 'outgoing' | 'outline'>('backlinks');
  modal = $state<Modal | null>(null);
  menu = $state<{ x: number; y: number; items: MenuItem[] } | null>(null);
  notices = $state<{ id: number; text: string }[]>([]);
  searchQuery = $state('');
  revealPath = $state<{ path: string; nonce: number } | null>(null);
  activeEditor = $state.raw<EditorHandle | null>(null);
  systemDark = $state(typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches);

  /** Open notes register a function that saves unsaved text right away. */
  readonly flushers = new Set<() => Promise<void>>();
  private unsubscribers: (() => void)[] = [];
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  readonly desktop = isTauri();

  constructor() {
    setLanguage(this.settings.lang);
    if (typeof matchMedia !== 'undefined') {
      matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => (this.systemDark = e.matches));
    }
  }

  get dark(): boolean {
    return this.settings.theme === 'dark' || (this.settings.theme === 'system' && this.systemDark);
  }

  get pane(): Pane {
    return this.panes[Math.min(this.activePane, this.panes.length - 1)];
  }

  get tab(): Tab {
    const p = this.pane;
    return p.tabs[Math.min(p.active, p.tabs.length - 1)];
  }

  /** Path of the note in the active tab, if it is a note. */
  get activePath(): string | null {
    const tab = this.tab;
    return tab.kind === 'note' && tab.path ? tab.path : null;
  }

  saveSettings() {
    saveAppSettings($state.snapshot(this.settings) as AppSettings);
  }

  notify(text: string) {
    const id = Date.now() + Math.random();
    this.notices.push({ id, text });
    setTimeout(() => (this.notices = this.notices.filter((n) => n.id !== id)), 4000);
  }

  fail(err: unknown) {
    console.error(err);
    this.notify(t('notice.error', { message: err instanceof Error ? err.message : String(err) }));
  }

  // ------------------------------------------------------------ vaults

  async openDemo() {
    await this.openStore(new MemoryStore('Notelith Demo', demoFiles()), null);
  }

  async openFolderDialog() {
    const path = await pickFolder(t('welcome.pickVault'));
    if (path) await this.openPath(path);
  }

  async createVaultDialog() {
    const parent = await pickFolder(t('welcome.pickParent'));
    if (!parent) return;
    this.modal = {
      kind: 'prompt',
      title: t('welcome.newVaultName'),
      value: 'My Notes',
      onSubmit: async (name) => {
        const path = await createVaultFolder(parent, sanitizeFileName(name));
        await this.openPath(path, true);
      },
    };
  }

  async openPath(path: string, fresh = false) {
    await this.openStore(new TauriStore(path), path, fresh);
  }

  private async openStore(store: FileStore, path: string | null, fresh = false) {
    await this.closeVault();
    this.loading = { name: store.name, done: 0, total: 0 };
    try {
      const vault = new Vault(store);
      await vault.load((done, total) => (this.loading = { name: store.name, done, total }));
      this.config = await vault.readConfig('config', DEFAULT_VAULT_CONFIG);
      this.unsubscribers.push(
        vault.on('index-changed', () => this.indexVersion++),
        vault.on('file-renamed', ({ from, to }) => this.onRenamed(from, to)),
        vault.on('file-deleted', ({ path: p }) => this.onDeleted(p)),
      );
      if (store.watch) {
        let pending = new Set<string>();
        let timer: ReturnType<typeof setTimeout> | null = null;
        const stop = await store.watch((paths) => {
          for (const p of paths) pending.add(p);
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => {
            const hints = [...pending];
            pending = new Set();
            vault.refreshFromDisk(hints).catch((e) => console.warn(e));
          }, 300);
        });
        this.unsubscribers.push(stop);
      }
      this.vault = vault;
      this.indexVersion++;
      if (path) {
        const recent = this.settings.recentVaults.filter((v) => v.path !== path);
        recent.unshift({ path, name: store.name, opened: Date.now() });
        this.settings.recentVaults = recent.slice(0, 10);
        this.settings.lastVault = path;
        this.saveSettings();
      }
      this.restoreWorkspace(fresh);
    } catch (err) {
      this.fail(err);
      this.vault = null;
    } finally {
      this.loading = null;
    }
  }

  async flushAll() {
    await Promise.all([...this.flushers].map((f) => f().catch(() => undefined)));
  }

  async closeVault() {
    await this.flushAll();
    if (this.vault) await this.persistWorkspace();
    for (const u of this.unsubscribers.splice(0)) {
      try {
        u();
      } catch {
        /* already stopped */
      }
    }
    this.vault = null;
    this.activeEditor = null;
    this.panes = [{ id: newId(), tabs: [makeTab('empty')], active: 0 }];
    this.activePane = 0;
  }

  forgetRecent(path: string) {
    this.settings.recentVaults = this.settings.recentVaults.filter((v) => v.path !== path);
    if (this.settings.lastVault === path) this.settings.lastVault = null;
    this.saveSettings();
  }

  async saveConfig() {
    if (!this.vault) return;
    try {
      await this.vault.writeConfig('config', $state.snapshot(this.config));
    } catch (err) {
      console.warn('[notelith] could not save vault settings', err);
    }
  }

  private restoreWorkspace(fresh: boolean) {
    const v = this.vault!;
    const saved = this.config.workspace;
    const panes: Pane[] = [];
    for (const p of saved?.panes ?? []) {
      const tabs = p.tabs
        .filter((tb) => tb.kind === 'graph' || (tb.path && v.has(tb.path)))
        .map((tb) => makeTab(tb.kind, tb.path ?? '', tb.mode ?? this.settings.defaultMode));
      if (tabs.length) panes.push({ id: newId(), tabs, active: Math.min(p.active, tabs.length - 1) });
    }
    if (!panes.length) {
      const first = fresh ? null : (['Welcome.md', 'Start here.md', 'README.md', 'Index.md'].find((n) => v.has(n)) ?? v.markdownFiles()[0]);
      panes.push({ id: newId(), tabs: [first ? makeTab('note', first, this.settings.defaultMode) : makeTab('empty')], active: 0 });
    }
    this.panes = panes.slice(0, 3);
    this.activePane = 0;
  }

  /** Remember open tabs in the vault's settings (debounced). */
  scheduleWorkspaceSave() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.persistWorkspace(), 800);
  }

  private async persistWorkspace() {
    if (!this.vault) return;
    this.config.workspace = {
      panes: this.panes.map((p) => ({
        active: p.active,
        tabs: p.tabs.filter((tb) => tb.kind !== 'empty').map((tb) => ({ kind: tb.kind as 'note' | 'graph', path: tb.path, mode: tb.mode })),
      })),
    };
    await this.saveConfig();
  }

  // ------------------------------------------------------------ tabs

  private onRenamed(from: string, to: string) {
    for (const p of this.panes) {
      for (const tb of p.tabs) {
        if (tb.path && isInside(tb.path, from)) tb.path = to + tb.path.slice(from.length);
        tb.back = tb.back.map((b) => (isInside(b, from) ? to + b.slice(from.length) : b));
        tb.forward = tb.forward.map((b) => (isInside(b, from) ? to + b.slice(from.length) : b));
      }
    }
    this.scheduleWorkspaceSave();
  }

  private onDeleted(path: string) {
    for (const p of this.panes) {
      for (const tb of p.tabs) {
        if (tb.path && isInside(tb.path, path)) {
          tb.kind = 'empty';
          tb.path = '';
        }
        tb.back = tb.back.filter((b) => !isInside(b, path));
        tb.forward = tb.forward.filter((b) => !isInside(b, path));
      }
    }
    this.scheduleWorkspaceSave();
  }

  focusPane(index: number) {
    this.activePane = index;
  }

  selectTab(paneIndex: number, tabIndex: number) {
    this.activePane = paneIndex;
    this.panes[paneIndex].active = tabIndex;
    this.scheduleWorkspaceSave();
  }

  newTab(paneIndex = this.activePane) {
    const pane = this.panes[paneIndex];
    pane.tabs.push(makeTab('empty'));
    pane.active = pane.tabs.length - 1;
    this.activePane = paneIndex;
  }

  closeTab(paneIndex = this.activePane, tabIndex = this.panes[paneIndex].active) {
    const pane = this.panes[paneIndex];
    pane.tabs.splice(tabIndex, 1);
    if (!pane.tabs.length) {
      if (this.panes.length > 1) {
        this.panes.splice(paneIndex, 1);
        this.activePane = Math.max(0, Math.min(this.activePane, this.panes.length - 1));
        this.scheduleWorkspaceSave();
        return;
      }
      pane.tabs.push(makeTab('empty'));
    }
    pane.active = Math.max(0, Math.min(pane.active >= tabIndex ? pane.active - 1 : pane.active, pane.tabs.length - 1));
    this.scheduleWorkspaceSave();
  }

  closeOtherTabs(paneIndex: number, tabIndex: number) {
    const pane = this.panes[paneIndex];
    pane.tabs = [pane.tabs[tabIndex]];
    pane.active = 0;
    this.scheduleWorkspaceSave();
  }

  splitRight(path?: string) {
    const current = this.tab;
    const tab = path ? makeTab('note', path, this.settings.defaultMode) : current.kind === 'empty' ? makeTab('empty') : makeTab(current.kind, current.path, current.mode);
    if (this.panes.length >= 3) {
      const target = this.panes[this.panes.length - 1];
      target.tabs.push(tab);
      target.active = target.tabs.length - 1;
      this.activePane = this.panes.length - 1;
    } else {
      this.panes.splice(this.activePane + 1, 0, { id: newId(), tabs: [tab], active: 0 });
      this.activePane = this.activePane + 1;
    }
    this.scheduleWorkspaceSave();
  }

  /**
   * Open a file. `where`: "same" replaces the current tab (keeping history),
   * "tab" opens a new tab, "right" opens in the pane to the right.
   */
  openFile(path: string, opts: { where?: 'same' | 'tab' | 'right'; subpath?: string; line?: number; mode?: 'edit' | 'read' } = {}) {
    if (!this.vault?.has(path)) return;
    const where = opts.where ?? 'same';
    if (where === 'right') {
      this.splitRight(path);
    } else if (where === 'tab') {
      // Reuse a tab that already shows this file.
      const idx = this.pane.tabs.findIndex((tb) => tb.kind === 'note' && tb.path === path);
      if (idx !== -1) this.pane.active = idx;
      else {
        this.pane.tabs.push(makeTab('note', path, opts.mode ?? this.settings.defaultMode));
        this.pane.active = this.pane.tabs.length - 1;
      }
    } else {
      const tab = this.tab;
      if (tab.kind === 'note' && tab.path && tab.path !== path) {
        tab.back.push(tab.path);
        tab.forward = [];
      }
      if (tab.kind !== 'note') tab.mode = opts.mode ?? this.settings.defaultMode;
      tab.kind = 'note';
      tab.path = path;
    }
    const tab = this.tab;
    if (opts.mode) tab.mode = opts.mode;
    tab.target = opts.subpath || opts.line !== undefined ? { subpath: opts.subpath, line: opts.line } : null;
    tab.nonce++;
    this.scheduleWorkspaceSave();
  }

  /** Follow a link written in a note. Creates the note when it does not exist yet. */
  async openLink(linktext: string, sourcePath: string, where: 'same' | 'tab' | 'right' = 'same') {
    if (!this.vault) return;
    if (/^[a-z][a-z0-9+.-]*:/i.test(linktext)) return this.openExternal(linktext);
    let target = linktext;
    let subpath = '';
    const hash = linktext.indexOf('#');
    if (hash !== -1) {
      target = linktext.slice(0, hash);
      subpath = linktext.slice(hash + 1);
    }
    try {
      target = decodeURI(target);
    } catch {
      /* keep */
    }
    let path = this.vault.resolveLink(target, sourcePath);
    if (!path) {
      const folder = this.newNoteFolder(sourcePath);
      const name = target.includes('/') ? target : join(folder, target);
      path = await this.vault.create(isMarkdown(name) ? name : name + '.md', '');
    }
    this.openFile(path, { where, subpath });
  }

  async openExternal(url: string) {
    try {
      if (this.desktop) {
        const { openUrl } = await import('@tauri-apps/plugin-opener');
        await openUrl(url);
      } else {
        window.open(url, '_blank', 'noopener');
      }
    } catch (err) {
      this.fail(err);
    }
  }

  async openFileExternally(path: string) {
    if (!this.desktop || !this.vault) return;
    try {
      const { openPath } = await import('@tauri-apps/plugin-opener');
      const store = this.vault.store;
      await openPath(store.absolutePath ? store.absolutePath(path) : `${store.location.replace(/[\\/]+$/, '')}/${path}`);
    } catch (err) {
      this.fail(err);
    }
  }

  goBack() {
    const tab = this.tab;
    const prev = tab.back.pop();
    if (!prev) return;
    if (tab.path) tab.forward.push(tab.path);
    tab.kind = 'note';
    tab.path = prev;
    tab.target = null;
    tab.nonce++;
  }

  goForward() {
    const tab = this.tab;
    const next = tab.forward.pop();
    if (!next) return;
    if (tab.path) tab.back.push(tab.path);
    tab.kind = 'note';
    tab.path = next;
    tab.target = null;
    tab.nonce++;
  }

  toggleMode() {
    const tab = this.tab;
    if (tab.kind === 'note' && isMarkdown(tab.path)) tab.mode = tab.mode === 'edit' ? 'read' : 'edit';
    this.scheduleWorkspaceSave();
  }

  openGraph() {
    const existing = this.pane.tabs.findIndex((tb) => tb.kind === 'graph');
    if (existing !== -1) this.pane.active = existing;
    else {
      this.pane.tabs.push(makeTab('graph'));
      this.pane.active = this.pane.tabs.length - 1;
    }
    this.scheduleWorkspaceSave();
  }

  /** Jump to a heading or block inside the open note. */
  scrollActiveTo(subpath: string) {
    const tab = this.tab;
    tab.target = { subpath };
    tab.nonce++;
  }

  // ------------------------------------------------------------ files

  newNoteFolder(sourcePath?: string | null): string {
    const f = this.config.newNoteFolder.trim();
    if (f === './' || f === '.') return sourcePath ? dirname(sourcePath) : '';
    return normalize(f);
  }

  async createNote(folder?: string, name?: string, where: 'same' | 'tab' = 'same') {
    if (!this.vault) return;
    try {
      const dir = folder ?? this.newNoteFolder(this.activePath);
      const path = await this.vault.create(join(dir, sanitizeFileName(name ?? t('note.untitled')) + '.md'), '');
      this.openFile(path, { where: this.tab.kind === 'empty' ? 'same' : where, mode: 'edit' });
      this.revealPath = { path, nonce: Date.now() };
      return path;
    } catch (err) {
      this.fail(err);
    }
  }

  createFolderPrompt(parent = '') {
    this.modal = {
      kind: 'prompt',
      title: t('prompt.newFolder'),
      value: '',
      onSubmit: async (name) => {
        if (!this.vault || !name.trim()) return;
        const p = await this.vault.createFolder(join(parent, sanitizeFileName(name)));
        this.revealPath = { path: p, nonce: Date.now() };
      },
    };
  }

  renamePrompt(path: string) {
    if (!this.vault) return;
    const isFolder = this.vault.isFolder(path);
    const ext = isFolder ? '' : extname(path);
    const current = isFolder || !isMarkdown(path) ? basename(path) : stem(path);
    this.modal = {
      kind: 'prompt',
      title: t('prompt.rename'),
      value: current,
      selectStem: true,
      onSubmit: (value) => this.renameTo(path, value, ext && isMarkdown(path) ? ext : ''),
    };
  }

  /** Rename a file to `name` (inside its folder). `ext` is re-added for notes. */
  async renameTo(path: string, name: string, ext = '') {
    if (!this.vault) return;
    const clean = sanitizeFileName(name);
    if (!name.trim()) return this.notify(t('note.badName'));
    const to = join(dirname(path), ext ? `${clean}.${ext}` : clean);
    if (to === path) return;
    if (to.toLowerCase() !== path.toLowerCase() && this.vault.has(to)) return this.notify(t('note.nameTaken'));
    await this.moveTo(path, to);
  }

  async moveTo(path: string, to: string) {
    if (!this.vault) return;
    try {
      await this.flushAll();
      const backlinkCount = this.countLinksInto(path);
      const final = await this.vault.rename(path, to, this.config.updateLinks);
      if (this.config.updateLinks && backlinkCount) this.notify(t('notice.renamed', { count: backlinkCount }));
      this.revealPath = { path: final, nonce: Date.now() };
    } catch (err) {
      this.fail(err);
    }
  }

  private countLinksInto(path: string): number {
    const v = this.vault!;
    let n = 0;
    for (const f of v.markdownFiles()) {
      if (isInside(f, path) || (!v.isFolder(path) && f === path)) n += v.backlinks(f).reduce((a, b) => a + b.links.length, 0);
    }
    return n;
  }

  movePrompt(path: string) {
    this.modal = {
      kind: 'palette',
      mode: 'folders',
      onPick: (folder) => this.moveTo(path, join(folder, basename(path))),
    };
  }

  deletePath(path: string) {
    if (!this.vault) return;
    const run = async () => {
      try {
        await this.flushAll();
        await this.vault!.trash(path);
        this.notify(t('notice.deleted', { name: basename(path) }));
      } catch (err) {
        this.fail(err);
      }
    };
    if (!this.config.confirmDelete) return void run();
    const folder = this.vault.isFolder(path);
    this.modal = {
      kind: 'confirm',
      title: t('confirm.delete', { name: basename(path) }),
      message: t(folder ? 'confirm.deleteFolderDesc' : 'confirm.deleteDesc'),
      confirmLabel: t('confirm.yes'),
      danger: true,
      onConfirm: run,
    };
  }

  async copyLink(path: string) {
    if (!this.vault) return;
    const text = `[[${this.vault.linkTextFor(path, this.activePath ?? '')}]]`;
    try {
      await navigator.clipboard.writeText(text);
      this.notify(t('notice.copied'));
    } catch (err) {
      this.fail(err);
    }
  }

  async reloadVault() {
    if (!this.vault) return;
    await this.vault.refreshFromDisk([], { rereadAll: true });
    this.notify(t('notice.reloaded'));
  }

  openRandom() {
    const files = this.vault?.markdownFiles() ?? [];
    if (files.length) this.openFile(files[Math.floor(Math.random() * files.length)]);
  }

  // ------------------------------------------------------------ other apps

  /**
   * Handle what the system or another app handed over: file and folder paths
   * (command line, "Open with", double-click on a .md file) and notelith:// links.
   */
  async handleLaunch(items: string[]) {
    for (const item of items) {
      try {
        if (/^notelith:/i.test(item)) await this.handleUri(item);
        else await this.openSystemPath(item);
      } catch (err) {
        this.fail(err);
      }
    }
  }

  /** Open a file or folder from anywhere on disk: its vault, then the note. */
  async openSystemPath(abs: string) {
    if (!this.desktop) return;
    const target = await invoke<{ vault: string; file: string | null }>('resolve_open_target', { path: abs });
    if (!(await this.ensureVault(target.vault))) return;
    if (!target.file) return;
    // A file created a moment ago may not be indexed yet.
    if (!this.vault!.has(target.file)) await this.vault!.refreshFromDisk([target.file]);
    if (this.vault!.has(target.file)) this.openFile(target.file, { where: this.tab.kind === 'empty' ? 'same' : 'tab' });
  }

  /** Make the vault named `ref` (its name or full path) the open one. No `ref` means the open vault. */
  private async ensureVault(ref?: string): Promise<boolean> {
    const same = (a: string, b: string) => {
      const n = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '');
      return /^[A-Za-z]:/.test(a) ? n(a).toLowerCase() === n(b).toLowerCase() : n(a) === n(b);
    };
    if (!ref) {
      if (!this.vault) this.notify(t('notice.noVaultOpen'));
      return !!this.vault;
    }
    const current = this.vault?.store;
    if (current && (current.name === ref || (current.location && same(current.location, ref)))) return true;
    const known = this.settings.recentVaults.find((v) => v.name === ref || same(v.path, ref));
    const path = known?.path ?? (/^([A-Za-z]:[\\/]|\/|\\\\)/.test(ref) ? ref : null);
    if (!path || !this.desktop) {
      this.notify(t('notice.vaultUnknown', { name: ref }));
      return false;
    }
    await this.openPath(path);
    return !!this.vault;
  }

  /** Run a notelith:// link (see src/core/uri.ts for what links can do). */
  async handleUri(uri: string) {
    const a = parseNotelithUri(uri);
    if (!a) {
      this.notify(t('notice.badLink'));
      return;
    }
    if (a.action === 'open' && a.path) return this.openSystemPath(a.path);
    if (!(await this.ensureVault(a.vault))) return;
    const v = this.vault!;
    switch (a.action) {
      case 'open': {
        if (!a.file) return;
        const path = v.has(a.file) ? a.file : v.resolveLink(a.file.replace(/\.md$/i, ''), '');
        if (!path) return this.notify(t('note.notFound', { name: a.file }));
        const subpath = a.heading ?? (a.block ? '^' + a.block : undefined);
        this.openFile(path, { where: this.tab.kind === 'empty' ? 'same' : 'tab', subpath, line: a.line });
        return;
      }
      case 'new': {
        const file = a.file ?? join(this.newNoteFolder(null), sanitizeFileName(t('note.untitled')) + '.md');
        await this.flushAll();
        let path: string;
        if (v.has(file) && a.mode !== 'new') {
          await v.write(file, combineText(await v.read(file), a.content, a.mode));
          v.emit('file-changed', { path: file, external: true }); // refresh an open editor
          path = file;
        } else {
          path = await v.create(file, a.content);
        }
        if (a.silent) this.notify(t('notice.savedTo', { path }));
        else this.openFile(path, { where: this.tab.kind === 'empty' ? 'same' : 'tab', mode: 'edit' });
        return;
      }
      case 'daily': {
        await this.openDaily();
        const path = this.activePath;
        if (a.content && path) {
          await this.flushAll();
          await v.write(path, combineText(await v.read(path), a.content, 'append'));
          v.emit('file-changed', { path, external: true });
        }
        return;
      }
      case 'search':
        this.leftOpen = true;
        this.leftTab = 'search';
        this.searchQuery = a.query;
        return;
    }
  }

  /** A notelith:// link to a note, for pasting into email, chat, tasks or documents. */
  async copyNoteUri(path: string) {
    if (!this.vault) return;
    try {
      await navigator.clipboard.writeText(buildOpenUri(this.vault.name, path));
      this.notify(t('notice.copied'));
    } catch (err) {
      this.fail(err);
    }
  }

  /** Show a file or folder in Explorer / Finder / the Linux file manager. */
  async revealInSystem(path: string) {
    const store = this.vault?.store;
    if (!this.desktop || !store?.absolutePath) return;
    try {
      const { revealItemInDir } = await import('@tauri-apps/plugin-opener');
      await revealItemInDir(store.absolutePath(path));
    } catch (err) {
      this.fail(err);
    }
  }

  /** Copy a note as formatted text (pastes with headings, lists and images into Word, Outlook, Teams…). */
  async copyRichText(path: string) {
    if (!this.vault) return;
    try {
      await this.flushAll();
      const { copyNoteAsRichText } = await import('../render/export');
      await copyNoteAsRichText(this.vault, path);
      this.notify(t('notice.copiedRich'));
    } catch (err) {
      this.fail(err);
    }
  }

  /** Save a note as one self-contained HTML file that opens in any browser. */
  async exportHtml(path: string) {
    if (!this.vault) return;
    try {
      await this.flushAll();
      const { noteToHtmlDocument } = await import('../render/export');
      const html = await noteToHtmlDocument(this.vault, path, this.settings.lang);
      const name = stem(path) + '.html';
      if (this.desktop) {
        const target = await saveDialog({ title: t('cmd.exportHtml'), defaultPath: name, filters: [{ name: 'HTML', extensions: ['html', 'htm'] }] });
        if (!target) return;
        await writeTextFile(target, html);
        this.notify(t('notice.savedTo', { path: target }));
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      }
    } catch (err) {
      this.fail(err);
    }
  }

  /** Print a note, or save it as PDF from the print dialog. */
  async printNote(path: string) {
    if (!this.vault) return;
    try {
      await this.flushAll();
      const { printNote } = await import('../render/export');
      await printNote(this.vault, path);
    } catch (err) {
      this.fail(err);
    }
  }

  // ------------------------------------------------------------ daily notes and templates

  async openDaily() {
    if (!this.vault) return;
    const c = this.config;
    const name = formatDate(new Date(), c.dailyFormat || 'YYYY-MM-DD', this.settings.lang);
    const path = join(normalize(c.dailyFolder), sanitizeFileName(name) + '.md');
    if (this.vault.has(path)) return this.openFile(path);
    let text = '';
    if (c.dailyTemplate.trim()) {
      const tpl = this.vault.resolveLink(c.dailyTemplate.trim(), '');
      if (tpl) text = fillTemplate(await this.vault.read(tpl), { title: name });
    }
    try {
      const created = await this.vault.create(path, text);
      this.openFile(created, { mode: 'edit' });
    } catch (err) {
      this.fail(err);
    }
  }

  templates(): string[] {
    const folder = normalize(this.config.templateFolder);
    return (this.vault?.markdownFiles() ?? []).filter((p) => folder && isInside(p, folder));
  }

  insertTemplatePrompt() {
    this.modal = {
      kind: 'palette',
      mode: 'templates',
      onPick: async (path) => {
        if (!this.vault || !this.activeEditor) return;
        const text = fillTemplate(await this.vault.read(path), { title: this.activePath ? stem(this.activePath) : '' });
        this.activeEditor.insert(text);
      },
    };
  }

  /** Save a pasted or dropped image into the attachments folder. Returns its path. */
  async saveAttachment(name: string, data: Uint8Array): Promise<string | null> {
    if (!this.vault) return null;
    const folder = normalize(this.config.attachmentFolder);
    const clean = sanitizeFileName(name);
    const path = await this.vault.createBinary(join(folder, clean), data);
    return path;
  }

  /** Find the line of "#Heading" or "#^block" inside a note. */
  findSubpathLine(path: string, subpath: string): number | null {
    const meta = this.vault?.getMeta(path);
    if (!meta || !subpath) return null;
    if (subpath.startsWith('^')) return meta.blocks[subpath.slice(1)] ?? null;
    const parts = subpath.split('#').filter(Boolean);
    const want = headingSlug(parts[parts.length - 1] ?? '');
    const h = meta.headings.find((x) => headingSlug(x.text) === want);
    return h ? h.pos.line : null;
  }

  isImage(path: string) {
    return isImage(path);
  }

  msg(key: MessageKey, params?: Record<string, string | number>) {
    return t(key, params);
  }
}

export const app = new AppState();
