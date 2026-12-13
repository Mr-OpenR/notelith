// SPDX-License-Identifier: MIT
import { en, type MessageKey } from './en';
import { ar } from './ar';
import { zh } from './zh';

export type Lang = 'en' | 'ar' | 'zh';
export const LANGUAGES: { id: Lang; label: string; dir: 'ltr' | 'rtl' }[] = [
  { id: 'en', label: 'English', dir: 'ltr' },
  { id: 'ar', label: 'العربية', dir: 'rtl' },
  { id: 'zh', label: '简体中文', dir: 'ltr' },
];

/** The interface language that best matches a browser/system language tag such as "zh-CN". */
export function languageFor(tag: string | undefined): Lang {
  const t = (tag ?? '').toLowerCase();
  if (t.startsWith('ar')) return 'ar';
  if (t.startsWith('zh')) return 'zh';
  return 'en';
}

const tables: Record<Lang, Record<MessageKey, string>> = { en, ar, zh };

export const i18n = $state({ lang: 'en' as Lang });

export function setLanguage(lang: Lang) {
  i18n.lang = lang;
  const info = LANGUAGES.find((l) => l.id === lang) ?? LANGUAGES[0];
  // "zh-Hans" lets the system pick Simplified Chinese glyphs for shared characters.
  document.documentElement.lang = lang === 'zh' ? 'zh-Hans' : lang;
  document.documentElement.dir = info.dir;
}

export function t(key: MessageKey, params?: Record<string, string | number>): string {
  let s: string = tables[i18n.lang]?.[key] ?? en[key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export type { MessageKey };
