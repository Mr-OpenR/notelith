// SPDX-License-Identifier: MIT
import { en, type MessageKey } from './en';
import { ar } from './ar';

export type Lang = 'en' | 'ar';
export const LANGUAGES: { id: Lang; label: string; dir: 'ltr' | 'rtl' }[] = [
  { id: 'en', label: 'English', dir: 'ltr' },
  { id: 'ar', label: 'العربية', dir: 'rtl' },
];

const tables: Record<Lang, Record<MessageKey, string>> = { en, ar };

export const i18n = $state({ lang: 'en' as Lang });

export function setLanguage(lang: Lang) {
  i18n.lang = lang;
  const info = LANGUAGES.find((l) => l.id === lang) ?? LANGUAGES[0];
  document.documentElement.lang = lang;
  document.documentElement.dir = info.dir;
}

export function t(key: MessageKey, params?: Record<string, string | number>): string {
  let s: string = tables[i18n.lang]?.[key] ?? en[key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export type { MessageKey };
