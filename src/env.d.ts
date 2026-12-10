// SPDX-License-Identifier: MIT
/// <reference types="svelte" />
/// <reference types="vite/client" />
declare module 'markdown-it-footnote' {
  import type { PluginSimple } from 'markdown-it';
  const plugin: PluginSimple;
  export default plugin;
}
declare const __APP_VERSION__: string;
