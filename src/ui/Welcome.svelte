<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { app } from './state.svelte';
  import { t } from '../i18n/index.svelte';
  import Icon from './Icon.svelte';
  import { LANGUAGES } from '../i18n/index.svelte';

  const run = (fn: () => Promise<unknown>) => fn().catch((e) => app.fail(e));
</script>

<div class="welcome">
  <div class="welcome-card">
    <div class="welcome-brand">
      <img src="/notelith.svg" alt="" />
      <h1>{t('app.name')}</h1>
      <p class="muted">{t('app.tagline')}</p>
      <p class="faint" style="font-size:12px;margin-top:28px">MIT License · v{__APP_VERSION__}</p>
      <div style="display:flex;gap:6px;margin-top:10px">
        {#each LANGUAGES as l (l.id)}
          <button
            class="btn"
            class:primary={app.settings.lang === l.id}
            style="padding:3px 10px;font-size:12px"
            onclick={() => {
              app.settings.lang = l.id;
              app.saveSettings();
            }}>{l.label}</button
          >
        {/each}
        <button class="icon-btn" title={t('cmd.theme')} onclick={() => { app.settings.theme = app.dark ? 'light' : 'dark'; app.saveSettings(); }}>
          <Icon name={app.dark ? 'sun' : 'moon'} />
        </button>
      </div>
    </div>
    <div class="welcome-actions">
      {#if app.desktop}
        <button class="welcome-action" onclick={() => run(() => app.openFolderDialog())}>
          <Icon name="folderOpen" size={22} />
          <div><div class="t">{t('welcome.open')}</div><div class="d">{t('welcome.openHint')}</div></div>
        </button>
        <button class="welcome-action" onclick={() => run(() => app.createVaultDialog())}>
          <Icon name="newFolder" size={22} />
          <div><div class="t">{t('welcome.create')}</div><div class="d">{t('welcome.createHint')}</div></div>
        </button>
      {:else}
        <p class="muted" style="font-size:13px;line-height:1.5;margin:0 0 6px">{t('welcome.browserNote')}</p>
      {/if}
      <button class="welcome-action" onclick={() => run(() => app.openDemo())}>
        <Icon name="sparkles" size={22} />
        <div><div class="t">{t('welcome.demo')}</div><div class="d">{t('welcome.demoHint')}</div></div>
      </button>

      {#if app.desktop && app.settings.recentVaults.length}
        <div class="section-title" style="padding-inline:2px">{t('welcome.recent')}</div>
        {#each app.settings.recentVaults as v (v.path)}
          <div style="display:flex;align-items:center">
            <button class="list-item" title={v.path} onclick={() => run(() => app.openPath(v.path))}>
              <Icon name="vault" size={15} />
              <span class="label">{v.name}</span>
              <span class="count" style="max-width:180px;overflow:hidden;text-overflow:ellipsis" dir="ltr">{v.path}</span>
            </button>
            <button class="icon-btn" title={t('welcome.remove')} onclick={() => app.forgetRecent(v.path)}><Icon name="close" size={14} /></button>
          </div>
        {/each}
      {/if}
    </div>
  </div>
</div>
