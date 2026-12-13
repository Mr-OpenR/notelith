// SPDX-License-Identifier: MIT
// Every action the user can run from the command palette or a shortcut.
import { app } from './state.svelte';
import type { MessageKey } from '../i18n/en';
import type { IconName } from './icons';

export interface Command {
  id: string;
  name: MessageKey;
  icon?: IconName;
  /** e.g. "Mod+Shift+F". Mod is Ctrl on Windows/Linux and Cmd on macOS. */
  hotkey?: string;
  /** When it returns false the command is hidden and its shortcut does nothing. */
  when?: () => boolean;
  /** Shortcut also works while typing in the editor. */
  inEditor?: boolean;
  run: () => void;
}

const hasVault = () => !!app.vault;
const hasNote = () => !!app.activePath;
const hasEditor = () => !!app.activeEditor && app.tab.mode === 'edit';

export const COMMANDS: Command[] = [
  { id: 'new-note', name: 'cmd.newNote', icon: 'newNote', hotkey: 'Mod+N', when: hasVault, inEditor: true, run: () => void app.createNote() },
  { id: 'new-folder', name: 'cmd.newFolder', icon: 'newFolder', when: hasVault, run: () => app.createFolderPrompt() },
  { id: 'quick-switcher', name: 'cmd.quickSwitcher', icon: 'search', hotkey: 'Mod+O', when: hasVault, inEditor: true, run: () => (app.modal = { kind: 'palette', mode: 'files' }) },
  { id: 'command-palette', name: 'cmd.palette', icon: 'command', hotkey: 'Mod+P', when: hasVault, inEditor: true, run: () => (app.modal = { kind: 'palette', mode: 'commands' }) },
  {
    id: 'search', name: 'cmd.search', icon: 'search', hotkey: 'Mod+Shift+F', when: hasVault, inEditor: true,
    run: () => {
      app.leftOpen = true;
      app.leftTab = 'search';
      setTimeout(() => document.querySelector<HTMLInputElement>('.search-panel input')?.focus(), 30);
    },
  },
  { id: 'toggle-mode', name: 'cmd.toggleMode', icon: 'read', hotkey: 'Mod+E', when: hasNote, inEditor: true, run: () => app.toggleMode() },
  { id: 'close-tab', name: 'cmd.closeTab', icon: 'close', hotkey: 'Mod+W', when: hasVault, inEditor: true, run: () => app.closeTab() },
  { id: 'split-right', name: 'cmd.splitRight', icon: 'split', hotkey: 'Mod+\\', when: hasVault, inEditor: true, run: () => app.splitRight() },
  { id: 'graph', name: 'cmd.graph', icon: 'graph', hotkey: 'Mod+G', when: hasVault, inEditor: true, run: () => app.openGraph() },
  { id: 'daily', name: 'cmd.daily', icon: 'calendar', hotkey: 'Mod+Shift+D', when: hasVault, inEditor: true, run: () => void app.openDaily() },
  { id: 'template', name: 'cmd.template', icon: 'template', hotkey: 'Mod+Shift+T', when: hasEditor, inEditor: true, run: () => app.insertTemplatePrompt() },
  { id: 'toggle-left', name: 'cmd.toggleLeft', icon: 'leftPanel', hotkey: 'Mod+Shift+L', when: hasVault, inEditor: true, run: () => (app.leftOpen = !app.leftOpen) },
  { id: 'toggle-right', name: 'cmd.toggleRight', icon: 'rightPanel', hotkey: 'Mod+Shift+R', when: hasVault, inEditor: true, run: () => (app.rightOpen = !app.rightOpen) },
  { id: 'settings', name: 'cmd.settings', icon: 'settings', hotkey: 'Mod+,', inEditor: true, run: () => (app.modal = { kind: 'settings' }) },
  { id: 'rename', name: 'cmd.rename', icon: 'edit', hotkey: 'F2', when: hasNote, inEditor: true, run: () => app.renamePrompt(app.activePath!) },
  { id: 'delete', name: 'cmd.delete', icon: 'trash', when: hasNote, run: () => app.deletePath(app.activePath!) },
  {
    id: 'reveal', name: 'cmd.reveal', icon: 'folderOpen', when: hasNote,
    run: () => {
      app.leftOpen = true;
      app.leftTab = 'files';
      app.revealPath = { path: app.activePath!, nonce: Date.now() };
    },
  },
  { id: 'copy-link', name: 'cmd.copyLink', icon: 'link', when: hasNote, run: () => void app.copyLink(app.activePath!) },
  // Working with other apps
  { id: 'copy-uri', name: 'cmd.copyUri', icon: 'appLink', when: hasNote, run: () => void app.copyNoteUri(app.activePath!) },
  { id: 'copy-rich', name: 'cmd.copyRich', icon: 'copyRich', hotkey: 'Mod+Shift+C', when: hasNote, inEditor: true, run: () => void app.copyRichText(app.activePath!) },
  { id: 'export-html', name: 'cmd.exportHtml', icon: 'exportFile', when: hasNote, run: () => void app.exportHtml(app.activePath!) },
  { id: 'print', name: 'cmd.print', icon: 'print', hotkey: 'Mod+Shift+P', when: hasNote, inEditor: true, run: () => void app.printNote(app.activePath!) },
  { id: 'reveal-system', name: 'cmd.revealSystem', icon: 'revealSystem', when: () => hasNote() && app.desktop, run: () => void app.revealInSystem(app.activePath!) },
  { id: 'open-default', name: 'cmd.openDefault', icon: 'external', when: () => hasNote() && app.desktop, run: () => void app.openFileExternally(app.activePath!) },
  {
    id: 'theme', name: 'cmd.theme', icon: 'moon', inEditor: true,
    run: () => {
      app.settings.theme = app.dark ? 'light' : 'dark';
      app.saveSettings();
    },
  },
  { id: 'random', name: 'cmd.random', icon: 'random', when: hasVault, run: () => app.openRandom() },
  { id: 'back', name: 'cmd.back', icon: 'back', hotkey: 'Alt+ArrowLeft', when: hasVault, inEditor: true, run: () => app.goBack() },
  { id: 'forward', name: 'cmd.forward', icon: 'forward', hotkey: 'Alt+ArrowRight', when: hasVault, inEditor: true, run: () => app.goForward() },
  { id: 'reload', name: 'cmd.reload', icon: 'reload', when: () => hasVault() && app.desktop, run: () => void app.reloadVault() },
  { id: 'switch-vault', name: 'cmd.switchVault', icon: 'vault', when: hasVault, run: () => void app.closeVault() },
  { id: 'bold', name: 'cmd.bold', when: hasEditor, run: () => app.activeEditor?.wrap('**', '**') },
  { id: 'italic', name: 'cmd.italic', when: hasEditor, run: () => app.activeEditor?.wrap('*', '*') },
  { id: 'task', name: 'cmd.task', when: hasEditor, run: () => app.activeEditor?.toggleTask() },
];

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** Turn "Mod+Shift+F" into what is printed on the keys of this computer. */
export function displayHotkey(hotkey: string): string {
  return hotkey
    .split('+')
    .map((k) => (k === 'Mod' ? (isMac ? '⌘' : 'Ctrl') : k === 'Alt' ? (isMac ? '⌥' : 'Alt') : k === 'ArrowLeft' ? '←' : k === 'ArrowRight' ? '→' : k))
    .join(isMac ? '' : '+');
}

export function matchesHotkey(e: KeyboardEvent, hotkey: string): boolean {
  const parts = hotkey.split('+');
  const key = parts[parts.length - 1];
  const want = { mod: parts.includes('Mod'), shift: parts.includes('Shift'), alt: parts.includes('Alt') };
  const mod = isMac ? e.metaKey : e.ctrlKey;
  if (mod !== want.mod || e.shiftKey !== want.shift || e.altKey !== want.alt) return false;
  if (!isMac && e.metaKey) return false;
  const pressed = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const code = e.code.startsWith('Key') ? e.code.slice(3).toLowerCase() : e.code === 'Backslash' ? '\\' : e.code === 'Comma' ? ',' : null;
  const k = key.length === 1 ? key.toLowerCase() : key;
  // Match by physical key too, so shortcuts work with Arabic and other keyboard layouts.
  return pressed === k || code === k;
}

export function handleGlobalKey(e: KeyboardEvent) {
  if (e.defaultPrevented || e.isComposing) return;
  const inEditor = !!(e.target as HTMLElement)?.closest?.('.cm-editor');
  const inInput = !inEditor && ['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName);
  for (const c of COMMANDS) {
    if (!c.hotkey || !matchesHotkey(e, c.hotkey)) continue;
    if ((inEditor || inInput) && !c.inEditor) continue;
    if (c.when && !c.when()) continue;
    e.preventDefault();
    c.run();
    return;
  }
}
