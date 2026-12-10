<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import { app } from '../state.svelte';
  import { t } from '../../i18n/index.svelte';
  import { renderMarkdown, extractSection, bodyLineOffset } from '../../render/markdown';
  import { extname, isImage, isMarkdown, stem } from '../../core/path';
  import { headingSlug } from '../../core/parse';

  let { path, text, onToggleTask }: { path: string; text: string; onToggleTask: (line: number) => void } = $props();

  let root: HTMLDivElement;
  const blobUrls = new Map<string, string>();
  const MIME: Record<string, string> = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif' };

  const html = $derived(renderMarkdown(text));
  const lineOffset = $derived(bodyLineOffset(text));

  async function imageUrl(file: string): Promise<string | null> {
    const cached = blobUrls.get(file);
    if (cached) return cached;
    try {
      const data = await app.vault!.readBinary(file);
      const url = URL.createObjectURL(new Blob([data as BlobPart], { type: MIME[extname(file)] ?? 'application/octet-stream' }));
      blobUrls.set(file, url);
      return url;
    } catch {
      return null;
    }
  }

  function sizeFrom(alias: string, img: HTMLImageElement) {
    const m = /^(\d+)(?:x(\d+))?$/.exec(alias.trim());
    if (!m) return false;
    img.width = Number(m[1]);
    if (m[2]) img.height = Number(m[2]);
    return true;
  }

  /** Fill in embeds, images and link states inside `el`, rendered for `source`. */
  async function enhance(el: HTMLElement, source: string, chain: string[]) {
    void app.indexVersion;
    const v = app.vault;
    if (!v) return;
    for (const a of el.querySelectorAll<HTMLAnchorElement>('a.internal-link')) {
      const href = a.dataset.href ?? '';
      let target = href.split('#')[0];
      try {
        target = decodeURI(target);
      } catch {
        /* keep */
      }
      a.classList.toggle('unresolved', !!target && !v.resolveLink(target, source));
      a.dataset.source = source;
    }
    for (const img of el.querySelectorAll<HTMLImageElement>('img.local-image')) {
      const p = v.resolveLink(img.dataset.src ?? '', source);
      if (p) {
        const url = await imageUrl(p);
        if (url) img.src = url;
      }
    }
    for (const span of el.querySelectorAll<HTMLSpanElement>('span.internal-embed')) {
      if (span.dataset.done) continue;
      span.dataset.done = '1';
      const target = span.dataset.target ?? '';
      const subpath = span.dataset.subpath ?? '';
      const alias = span.dataset.alias ?? '';
      const file = v.resolveLink(target, source);
      if (!file) {
        span.innerHTML = '';
        const miss = document.createElement('a');
        miss.className = 'internal-link unresolved';
        miss.dataset.href = target;
        miss.dataset.source = source;
        miss.href = '#';
        miss.textContent = target;
        span.append(miss);
        continue;
      }
      if (isImage(file)) {
        const img = document.createElement('img');
        img.alt = alias && !/^\d+(x\d+)?$/.test(alias) ? alias : stem(file);
        sizeFrom(alias, img);
        const url = await imageUrl(file);
        if (url) img.src = url;
        span.append(img);
      } else if (isMarkdown(file)) {
        const box = document.createElement('div');
        box.className = 'embed';
        if (chain.includes(file + '#' + subpath) || chain.length > 3) {
          box.innerHTML = `<div class="embed-error">${t('note.embedLoop')}</div>`;
        } else {
          const full = await v.read(file);
          const part = subpath ? extractSection(full, subpath) : full;
          const title = document.createElement('a');
          title.className = 'embed-title internal-link';
          title.href = '#';
          title.dataset.href = target + (subpath ? '#' + subpath : '');
          title.dataset.source = source;
          title.textContent = stem(file) + (subpath ? ' › ' + subpath : '');
          const body = document.createElement('div');
          body.className = 'markdown';
          body.innerHTML = part == null ? `<div class="embed-error">${t('note.notFound', { name: target + '#' + subpath })}</div>` : renderMarkdown(part);
          // Checkboxes inside embeds belong to another file: show them read-only.
          body.querySelectorAll<HTMLInputElement>('.task-checkbox').forEach((c) => (c.disabled = true));
          box.append(title, body);
          await enhance(body, file, [...chain, file + '#' + subpath]);
        }
        span.replaceWith(box);
      } else {
        const a = document.createElement('a');
        a.className = 'internal-link';
        a.href = '#';
        a.dataset.href = target;
        a.dataset.source = source;
        a.textContent = alias || target;
        span.append(a);
      }
    }
  }

  $effect(() => {
    void html;
    void app.indexVersion;
    tick().then(() => root && enhance(root, path, [path + '#']));
  });

  function onClick(e: MouseEvent) {
    const el = e.target as HTMLElement;
    const box = el.closest<HTMLInputElement>('input.task-checkbox');
    if (box && !box.disabled) {
      e.preventDefault();
      const line = Number(box.dataset.line);
      if (line >= 0) onToggleTask(line + lineOffset);
      return;
    }
    const a = el.closest<HTMLAnchorElement>('a');
    if (!a) return;
    if (a.classList.contains('tag')) {
      e.preventDefault();
      app.searchQuery = `tag:#${a.dataset.tag}`;
      app.leftOpen = true;
      app.leftTab = 'search';
      return;
    }
    if (a.dataset.href !== undefined) {
      e.preventDefault();
      const href = a.dataset.href;
      if (href.startsWith('#') || href === '') return scrollToSubpath(href.slice(1));
      void app.openLink(href, a.dataset.source ?? path, e.ctrlKey || e.metaKey ? 'tab' : 'same');
      return;
    }
    const href = a.getAttribute('href') ?? '';
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
      e.preventDefault();
      void app.openExternal(href);
    } else if (href.startsWith('#')) {
      e.preventDefault();
      root.querySelector(href.replace(/^#/, '#').replace(/:/g, '\\:'))?.scrollIntoView({ behavior: 'smooth' });
    }
  }

  function flash(el: Element | null | undefined) {
    if (!el) return;
    el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    el.classList.remove('flash');
    void (el as HTMLElement).offsetWidth;
    el.classList.add('flash');
  }

  function scrollToSubpath(subpath: string) {
    if (subpath.startsWith('^')) {
      flash(root.querySelector(`[data-block="${CSS.escape(subpath.slice(1))}"]`)?.closest('p, li, blockquote, table, div'));
    } else {
      const parts = subpath.split('#').filter(Boolean);
      flash(root.querySelector(`[data-heading="${CSS.escape(headingSlug(parts[parts.length - 1] ?? ''))}"]`));
    }
  }

  export function scrollToLine(line: number, subpath?: string) {
    if (subpath) return scrollToSubpath(subpath);
    const target = line - lineOffset;
    const headings = [...root.querySelectorAll<HTMLElement>('[data-line]')];
    const best = headings.filter((h) => Number(h.dataset.line) <= target).pop();
    flash(best ?? root.firstElementChild);
  }

  onDestroy(() => {
    for (const url of blobUrls.values()) URL.revokeObjectURL(url);
  });
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="markdown" dir="auto" bind:this={root} onclick={onClick}>
  {@html html}
</div>
