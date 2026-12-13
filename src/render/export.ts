// SPDX-License-Identifier: MIT
// Turn a note into HTML that other programs understand: a standalone .html
// file, rich text on the clipboard (pastes with formatting into Word,
// Outlook, Teams, Google Docs, email), or a printed page / PDF.
//
// Links to other notes become notelith:// links, so clicking one in an email
// or a document opens the note in Notelith. Local images are embedded.
import katex from 'katex';
import type { Vault } from '../core/vault';
import { buildOpenUri } from '../core/uri';
import { extname, isImage, isMarkdown, stem } from '../core/path';
import { extractSection, renderMarkdown } from './markdown';

const MIME: Record<string, string> = {
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif',
};
/** Larger images are linked by name instead of embedded, to keep files and clipboards small. */
const MAX_INLINE_IMAGE = 8 * 1024 * 1024;

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function toBase64(data: Uint8Array): string {
  let s = '';
  for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(s);
}

async function dataUrl(vault: Vault, file: string): Promise<string | null> {
  try {
    const data = await vault.readBinary(file);
    if (data.length > MAX_INLINE_IMAGE) return null;
    return `data:${MIME[extname(file)] ?? 'application/octet-stream'};base64,${toBase64(data)}`;
  } catch {
    return null;
  }
}

function decodeTarget(href: string): { target: string; subpath: string } {
  const hash = href.indexOf('#');
  let target = hash === -1 ? href : href.slice(0, hash);
  try {
    target = decodeURI(target);
  } catch {
    /* keep as written */
  }
  return { target, subpath: hash === -1 ? '' : href.slice(hash + 1) };
}

/** Replace app-only markup in `el` with plain HTML that works anywhere. */
async function portable(el: HTMLElement, vault: Vault, source: string, depth: number): Promise<void> {
  const doc = el.ownerDocument;
  for (const a of el.querySelectorAll<HTMLAnchorElement>('a.internal-link')) {
    const { target, subpath } = decodeTarget(a.dataset.href ?? '');
    const file = target ? vault.resolveLink(target, source) : source;
    if (file && isMarkdown(file)) {
      a.href = buildOpenUri(vault.name, file, subpath && !subpath.startsWith('^') ? subpath : undefined);
    } else {
      const span = doc.createElement('span');
      span.textContent = a.textContent;
      a.replaceWith(span);
    }
  }
  for (const a of el.querySelectorAll<HTMLAnchorElement>('a.tag')) {
    const span = doc.createElement('span');
    span.className = 'tag';
    span.textContent = a.textContent;
    a.replaceWith(span);
  }
  for (const img of el.querySelectorAll<HTMLImageElement>('img.local-image')) {
    const file = vault.resolveLink(img.dataset.src ?? '', source);
    const url = file ? await dataUrl(vault, file) : null;
    if (url) img.src = url;
    else img.replaceWith(doc.createTextNode(img.alt || img.dataset.src || ''));
  }
  for (const span of el.querySelectorAll<HTMLSpanElement>('span.internal-embed')) {
    const target = span.dataset.target ?? '';
    const subpath = span.dataset.subpath ?? '';
    const alias = span.dataset.alias ?? '';
    const file = vault.resolveLink(target, source);
    if (file && isImage(file)) {
      const url = await dataUrl(vault, file);
      if (url) {
        const img = doc.createElement('img');
        img.src = url;
        img.alt = alias && !/^\d+(x\d+)?$/.test(alias) ? alias : stem(file);
        const size = /^(\d+)(?:x(\d+))?$/.exec(alias.trim());
        if (size) {
          img.width = Number(size[1]);
          if (size[2]) img.height = Number(size[2]);
        }
        span.replaceWith(img);
        continue;
      }
    }
    if (file && isMarkdown(file) && depth < 3) {
      const full = await vault.read(file);
      const part = subpath ? extractSection(full, subpath) : full;
      const box = doc.createElement('blockquote');
      box.className = 'embed';
      box.innerHTML = renderMarkdown(part ?? '');
      await portable(box, vault, file, depth + 1);
      span.replaceWith(box);
      continue;
    }
    const text = doc.createElement('span');
    text.textContent = alias || target;
    span.replaceWith(text);
  }
  for (const box of el.querySelectorAll<HTMLInputElement>('input.task-checkbox')) {
    box.disabled = true;
    if (box.checked) box.setAttribute('checked', '');
    box.removeAttribute('data-line');
  }
  // Leftover app-only attributes are noise in other programs.
  for (const node of el.querySelectorAll<HTMLElement>('[data-href],[data-source],[data-done]')) {
    delete node.dataset.href;
    delete node.dataset.source;
    delete node.dataset.done;
  }
}

/** The note's body as portable HTML (no <html> wrapper). */
export async function noteBodyHtml(vault: Vault, path: string): Promise<string> {
  const text = await vault.read(path);
  const box = document.createElement('div');
  box.innerHTML = renderMarkdown(text);
  await portable(box, vault, path, 0);
  return box.innerHTML;
}

const EXPORT_CSS = `
body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans","Noto Sans Arabic","Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif;line-height:1.6;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#1f2328;background:#fff}
h1,h2,h3,h4{line-height:1.25;margin:1.4em 0 .5em}
a{color:#0b7a75}
code{font-family:ui-monospace,Consolas,"Cascadia Mono",monospace;background:#f3f4f6;padding:.1em .3em;border-radius:4px;font-size:.92em}
pre{background:#f6f8fa;padding:.8em 1em;border-radius:6px;overflow:auto}pre code{background:none;padding:0}
blockquote{border-inline-start:3px solid #d0d7de;margin:1em 0;padding:.1em 1em;color:#57606a}
table{border-collapse:collapse}th,td{border:1px solid #d0d7de;padding:.35em .7em}
img{max-width:100%}
.tag{color:#0b7a75}
.callout{border:1px solid #d0d7de;border-inline-start:4px solid #0b7a75;border-radius:6px;padding:.5em 1em;margin:1em 0}
.callout-title{font-weight:600}
mark{background:#fff3a3}
ul.contains-task-list{list-style:none;padding-inline-start:1.2em}
@media print{body{margin:0;max-width:none}a{color:inherit}}
`;

/** A complete, self-contained HTML document for the note. */
export async function noteToHtmlDocument(vault: Vault, path: string, lang = 'en'): Promise<string> {
  const body = await noteBodyHtml(vault, path);
  const title = escapeHtml(stem(path));
  const dir = lang === 'ar' ? 'rtl' : 'auto';
  // Math needs KaTeX's style sheet and fonts; link the matching version only when it is used.
  const math = body.includes('class="katex')
    ? `<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@${katex.version}/dist/katex.min.css">\n`
    : '';
  return `<!DOCTYPE html>
<html lang="${lang === 'zh' ? 'zh-Hans' : escapeHtml(lang)}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Notelith">
<title>${title}</title>
${math}<style>${EXPORT_CSS}</style>
</head>
<body>
<article>
${body}
</article>
</body>
</html>
`;
}

/** Put the note on the clipboard as formatted text, with the Markdown as the plain-text version. */
export async function copyNoteAsRichText(vault: Vault, path: string): Promise<void> {
  const html = await noteBodyHtml(vault, path);
  const plain = await vault.read(path);
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' }),
        }),
      ]);
      return;
    } catch {
      /* fall back below */
    }
  }
  // Older web views: copy a selection of rendered HTML.
  const holder = document.createElement('div');
  holder.innerHTML = html;
  holder.style.cssText = 'position:fixed;left:-10000px;top:0;white-space:normal';
  document.body.append(holder);
  const range = document.createRange();
  range.selectNodeContents(holder);
  const sel = getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
  const ok = document.execCommand('copy');
  sel?.removeAllRanges();
  holder.remove();
  if (!ok) throw new Error('The clipboard is not available.');
}

/** Show the system print dialog for just this note (choose "Save as PDF" to make a PDF). */
export async function printNote(vault: Vault, path: string): Promise<void> {
  const body = await noteBodyHtml(vault, path);
  const root = document.createElement('div');
  root.id = 'print-root';
  root.className = 'markdown';
  root.innerHTML = `<h1>${escapeHtml(stem(path))}</h1>${body}`;
  document.body.append(root);
  document.documentElement.classList.add('printing');
  const done = () => {
    root.remove();
    document.documentElement.classList.remove('printing');
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  // Give images a moment to decode before the page is laid out for printing.
  await new Promise((r) => setTimeout(r, 50));
  window.print();
  // Some web views never fire "afterprint"; clean up anyway.
  setTimeout(done, 60_000);
}
