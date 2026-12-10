<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { app } from '../state.svelte';
  import { t } from '../../i18n/index.svelte';
  import { basename, extname, isImage } from '../../core/path';
  import Icon from '../Icon.svelte';

  let { path }: { path: string } = $props();
  let url = $state<string | null>(null);
  let textPreview = $state<string | null>(null);
  const TEXT_EXTS = new Set(['txt', 'json', 'csv', 'tsv', 'log', 'yml', 'yaml', 'xml', 'css', 'js', 'ts', 'py', 'html', 'canvas', 'base']);

  onMount(async () => {
    try {
      if (isImage(path)) {
        const data = await app.vault!.readBinary(path);
        const type = extname(path) === 'svg' ? 'image/svg+xml' : `image/${extname(path).replace('jpg', 'jpeg')}`;
        url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
      } else if (TEXT_EXTS.has(extname(path))) {
        textPreview = (await app.vault!.read(path)).slice(0, 200_000);
      }
    } catch (err) {
      app.fail(err);
    }
  });
  onDestroy(() => url && URL.revokeObjectURL(url));
</script>

<div class="note-inner" style="padding-top:24px">
  {#if url}
    <img src={url} alt={basename(path)} style="max-width:100%;border-radius:6px;display:block;margin:0 auto" />
  {:else if textPreview != null}
    <pre style="white-space:pre-wrap;font-family:var(--font-mono);font-size:13px;background:var(--code-bg);padding:14px;border-radius:8px" dir="auto">{textPreview}</pre>
  {:else}
    <div class="loading" style="height:auto;padding:60px 0">
      <Icon name="file" size={40} stroke={1.2} />
      <div>{basename(path)}</div>
      <div class="faint">{t('note.binary')}</div>
      {#if app.desktop}
        <button class="btn" onclick={() => app.openFileExternally(path)}><Icon name="external" size={15} />{t('note.openExternal')}</button>
      {/if}
    </div>
  {/if}
</div>
