<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { app, type Modal } from '../state.svelte';
  import { t } from '../../i18n/index.svelte';

  let { modal }: { modal: Extract<Modal, { kind: 'prompt' }> } = $props();
  let value = $state(untrack(() => modal.value));
  let input: HTMLInputElement;
  let busy = $state(false);

  onMount(() => {
    input.focus();
    input.select();
  });

  async function submit() {
    if (busy) return;
    busy = true;
    try {
      await modal.onSubmit(value);
      app.modal = null;
    } catch (err) {
      app.fail(err);
    } finally {
      busy = false;
    }
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="overlay" onclick={(e) => e.target === e.currentTarget && (app.modal = null)}>
  <div class="dialog small" role="dialog" aria-modal="true" aria-label={modal.title}>
    <form class="dialog-body" onsubmit={(e) => { e.preventDefault(); void submit(); }}>
      <h2 class="dialog-title">{modal.title}</h2>
      <input class="input" bind:this={input} bind:value dir="auto" onkeydown={(e) => e.key === 'Escape' && (app.modal = null)} />
      <div class="dialog-actions">
        <button type="button" class="btn" onclick={() => (app.modal = null)}>{t('confirm.cancel')}</button>
        <button type="submit" class="btn primary" disabled={busy}>{t('confirm.ok')}</button>
      </div>
    </form>
  </div>
</div>
