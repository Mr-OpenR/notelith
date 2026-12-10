// SPDX-License-Identifier: MIT
import type { Lang } from '../i18n/index.svelte';

/** Settings for the app on this computer (kept in the app's local storage). */
export interface AppSettings {
  theme: 'system' | 'light' | 'dark';
  lang: Lang;
  fontSize: number;
  readableWidth: boolean;
  defaultMode: 'edit' | 'read';
  lineNumbers: boolean;
  spellcheck: boolean;
  livePreview: boolean;
  recentVaults: { path: string; name: string; opened: number }[];
  lastVault: string | null;
}

/** Settings stored inside each vault (.notelith/config.json), so they travel with it. */
export interface VaultConfig {
  newNoteFolder: string;
  attachmentFolder: string;
  confirmDelete: boolean;
  updateLinks: boolean;
  dailyFolder: string;
  dailyFormat: string;
  dailyTemplate: string;
  templateFolder: string;
  /** Open tabs, restored next time. */
  workspace?: { panes: { tabs: { kind: 'note' | 'graph'; path?: string; mode?: 'edit' | 'read' }[]; active: number }[] };
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: 'system',
  lang: navigator.language?.toLowerCase().startsWith('ar') ? 'ar' : 'en',
  fontSize: 16,
  readableWidth: true,
  defaultMode: 'edit',
  lineNumbers: false,
  spellcheck: true,
  livePreview: true,
  recentVaults: [],
  lastVault: null,
};

export const DEFAULT_VAULT_CONFIG: VaultConfig = {
  newNoteFolder: '',
  attachmentFolder: 'attachments',
  confirmDelete: true,
  updateLinks: true,
  dailyFolder: 'Daily',
  dailyFormat: 'YYYY-MM-DD',
  dailyTemplate: '',
  templateFolder: 'Templates',
};

const KEY = 'notelith.settings.v1';

export function loadAppSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_APP_SETTINGS, ...JSON.parse(raw) };
  } catch {
    /* storage unavailable or corrupt: use defaults */
  }
  return { ...DEFAULT_APP_SETTINGS };
}

export function saveAppSettings(s: AppSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}
