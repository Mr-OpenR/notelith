<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { app, type Modal } from '../state.svelte';
  import { t } from '../../i18n/index.svelte';

  let { modal }: { modal: Extract<Modal, { kind: 'confirm' }> } = $props();
  let ok: HTMLButtonElement;
  onMount(() => ok.focus());

  async function confirm() {
    app.modal = null;
    await modal.onConfirm();
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="overlay" onclick={(e) => e.target === e.currentTarget && (app.modal = null)} onkeydown={(e) => e.key === 'Escape' && (app.modal = null)}>
  <div class="dialog small" role="alertdialog" aria-modal="true" aria-label={modal.title}>
    <div class="dialog-body">
      <h2 class="dialog-title">{modal.title}</h2>
      <p class="muted" style="margin:0;line-height:1.5">{modal.message}</p>
      <div class="dialog-actions">
        <button class="btn" onclick={() => (app.modal = null)}>{t('confirm.cancel')}</button>
        <button class="btn" class:danger={modal.danger} class:primary={!modal.danger} bind:this={ok} onclick={confirm}>{modal.confirmLabel}</button>
      </div>
    </div>
  </div>
</div>
