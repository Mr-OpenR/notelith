<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { app } from '../state.svelte';
  import { LANGUAGES, t } from '../../i18n/index.svelte';
  import { COMMANDS, displayHotkey } from '../commands';
  import { formatDate } from '../../core/dates';

  type Section = 'appearance' | 'editor' | 'files' | 'daily' | 'hotkeys' | 'about';
  let section = $state<Section>('appearance');

  const sections: { id: Section; label: () => string }[] = [
    { id: 'appearance', label: () => t('settings.appearance') },
    { id: 'editor', label: () => t('settings.editor') },
    { id: 'files', label: () => t('settings.files') },
    { id: 'daily', label: () => `${t('settings.daily')} / ${t('settings.templates')}` },
    { id: 'hotkeys', label: () => t('settings.hotkeys') },
    { id: 'about', label: () => t('settings.about') },
  ];

  const saveApp = () => app.saveSettings();
  let configTimer: ReturnType<typeof setTimeout>;
  const saveVault = () => {
    clearTimeout(configTimer);
    configTimer = setTimeout(() => app.saveConfig(), 400);
  };

  const close = () => (app.modal = null);
  const example = $derived(formatDate(new Date(), app.config.dailyFormat || 'YYYY-MM-DD', app.settings.lang));
</script>

{#snippet toggle(checked: boolean, onchange: (v: boolean) => void)}
  <label class="switch">
    <input type="checkbox" {checked} onchange={(e) => onchange((e.currentTarget as HTMLInputElement).checked)} />
    <span></span>
  </label>
{/snippet}

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="overlay" style="padding-top:6vh" onclick={(e) => e.target === e.currentTarget && close()} onkeydown={(e) => e.key === 'Escape' && close()}>
  <div class="dialog settings" role="dialog" aria-modal="true" aria-label={t('settings.title')}>
    <nav>
      <div class="section-title">{t('settings.title')}</div>
      {#each sections as s (s.id)}
        <button class="list-item" class:active={section === s.id} onclick={() => (section = s.id)}><span class="label">{s.label()}</span></button>
      {/each}
    </nav>
    <div class="content">
      <div style="display:flex;justify-content:flex-end;position:sticky;top:0;background:var(--bg);padding-top:10px">
        <button class="icon-btn" aria-label={t('tab.close')} onclick={close}>✕</button>
      </div>

      {#if section === 'appearance'}
        <div class="setting">
          <div class="info"><div class="name">{t('settings.theme')}</div></div>
          <select class="input" bind:value={app.settings.theme} onchange={saveApp}>
            <option value="system">{t('settings.theme.system')}</option>
            <option value="light">{t('settings.theme.light')}</option>
            <option value="dark">{t('settings.theme.dark')}</option>
          </select>
        </div>
        <div class="setting">
          <div class="info"><div class="name">{t('settings.language')}</div></div>
          <select class="input" bind:value={app.settings.lang} onchange={saveApp}>
            {#each LANGUAGES as l (l.id)}<option value={l.id}>{l.label}</option>{/each}
          </select>
        </div>
        <div class="setting">
          <div class="info"><div class="name">{t('settings.fontSize')}</div></div>
          <input type="range" min="12" max="24" step="1" bind:value={app.settings.fontSize} onchange={saveApp} style="width:160px" />
          <span class="muted" style="width:40px">{app.settings.fontSize}px</span>
        </div>
        <div class="setting">
          <div class="info"><div class="name">{t('settings.readableWidth')}</div><div class="desc">{t('settings.readableWidthDesc')}</div></div>
          {@render toggle(app.settings.readableWidth, (v) => { app.settings.readableWidth = v; saveApp(); })}
        </div>
      {:else if section === 'editor'}
        <div class="setting">
          <div class="info"><div class="name">{t('settings.defaultMode')}</div></div>
          <select class="input" bind:value={app.settings.defaultMode} onchange={saveApp}>
            <option value="edit">{t('note.edit')}</option>
            <option value="read">{t('note.read')}</option>
          </select>
        </div>
        <div class="setting">
          <div class="info"><div class="name">{t('settings.livePreview')}</div><div class="desc">{t('settings.livePreviewDesc')}</div></div>
          {@render toggle(app.settings.livePreview, (v) => { app.settings.livePreview = v; saveApp(); })}
        </div>
        <div class="setting">
          <div class="info"><div class="name">{t('settings.lineNumbers')}</div></div>
          {@render toggle(app.settings.lineNumbers, (v) => { app.settings.lineNumbers = v; saveApp(); })}
        </div>
        <div class="setting">
          <div class="info"><div class="name">{t('settings.spellcheck')}</div></div>
          {@render toggle(app.settings.spellcheck, (v) => { app.settings.spellcheck = v; saveApp(); })}
        </div>
      {:else if section === 'files'}
        {#if app.vault?.store.location}
          <div class="setting">
            <div class="info"><div class="name">{t('settings.vaultLocation')}</div><div class="desc" dir="ltr" style="text-align:start">{app.vault.store.location}</div></div>
          </div>
        {/if}
        <div class="setting">
          <div class="info"><div class="name">{t('settings.newNoteFolder')}</div><div class="desc">{t('settings.newNoteFolderDesc')}</div></div>
          <input class="input" bind:value={app.config.newNoteFolder} oninput={saveVault} dir="auto" />
        </div>
        <div class="setting">
          <div class="info"><div class="name">{t('settings.attachmentFolder')}</div></div>
          <input class="input" bind:value={app.config.attachmentFolder} oninput={saveVault} dir="auto" />
        </div>
        <div class="setting">
          <div class="info"><div class="name">{t('settings.updateLinks')}</div></div>
          {@render toggle(app.config.updateLinks, (v) => { app.config.updateLinks = v; saveVault(); })}
        </div>
        <div class="setting">
          <div class="info"><div class="name">{t('settings.confirmDelete')}</div></div>
          {@render toggle(app.config.confirmDelete, (v) => { app.config.confirmDelete = v; saveVault(); })}
        </div>
      {:else if section === 'daily'}
        <div class="section-title" style="padding-inline:0">{t('settings.daily')}</div>
        <div class="setting">
          <div class="info"><div class="name">{t('settings.dailyFolder')}</div></div>
          <input class="input" bind:value={app.config.dailyFolder} oninput={saveVault} dir="auto" />
        </div>
        <div class="setting">
          <div class="info"><div class="name">{t('settings.dailyFormat')}</div><div class="desc">{t('settings.dailyFormatDesc', { example })}</div></div>
          <input class="input" bind:value={app.config.dailyFormat} oninput={saveVault} dir="ltr" />
        </div>
        <div class="setting">
          <div class="info"><div class="name">{t('settings.dailyTemplate')}</div></div>
          <input class="input" bind:value={app.config.dailyTemplate} oninput={saveVault} placeholder="Templates/Daily" dir="auto" />
        </div>
        <div class="section-title" style="padding-inline:0;margin-top:14px">{t('settings.templates')}</div>
        <div class="setting">
          <div class="info"><div class="name">{t('settings.templateFolder')}</div><div class="desc">{t('settings.templateDesc')}</div></div>
          <input class="input" bind:value={app.config.templateFolder} oninput={saveVault} dir="auto" />
        </div>
      {:else if section === 'hotkeys'}
        {#each COMMANDS.filter((c) => c.hotkey) as c (c.id)}
          <div class="setting" style="padding:8px 0">
            <div class="info"><div class="name">{t(c.name)}</div></div>
            <kbd dir="ltr">{displayHotkey(c.hotkey!)}</kbd>
          </div>
        {/each}
        {#each [['cmd.bold', 'Mod+B'], ['cmd.italic', 'Mod+I'], ['cmd.link', 'Mod+K'], ['cmd.task', 'Mod+Enter']] as [k, h] (k)}
          <div class="setting" style="padding:8px 0">
            <div class="info"><div class="name">{t(k as Parameters<typeof t>[0])}</div></div>
            <kbd dir="ltr">{displayHotkey(h)}</kbd>
          </div>
        {/each}
      {:else}
        <div style="display:flex;align-items:center;gap:16px;padding:16px 0">
          <img src="/notelith.svg" alt="" width="56" height="56" />
          <div>
            <div style="font-size:20px;font-weight:700">{t('app.name')}</div>
            <div class="muted">{t('settings.version', { version: __APP_VERSION__ })}</div>
          </div>
        </div>
        <p style="line-height:1.6">{t('settings.license')}</p>
        <p class="muted" style="line-height:1.6">{t('settings.notAffiliated')}</p>
        <p style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn" onclick={() => app.openExternal('https://github.com/Mr-OpenR/notelith')}>{t('settings.source')}</button>
          <button class="btn" onclick={() => app.openExternal('https://github.com/Mr-OpenR/notelith/blob/main/THIRD_PARTY_NOTICES.md')}>{t('settings.notices')}</button>
        </p>
      {/if}
    </div>
  </div>
</div>
