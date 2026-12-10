<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { app, type MenuItem } from './state.svelte';
  import Icon from './Icon.svelte';
  import type { IconName } from './icons';

  let { menu }: { menu: { x: number; y: number; items: MenuItem[] } } = $props();
  let el: HTMLDivElement;
  const start = untrack(() => ({ x: menu.x, y: menu.y }));
  let pos = $state({ x: start.x, y: start.y });

  onMount(() => {
    // Keep the menu inside the window.
    const r = el.getBoundingClientRect();
    pos = { x: Math.min(menu.x, window.innerWidth - r.width - 8), y: Math.min(menu.y, window.innerHeight - r.height - 8) };
    el.querySelector<HTMLButtonElement>('button')?.focus();
    const close = (e: Event) => {
      if (!el.contains(e.target as Node)) app.menu = null;
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && (app.menu = null);
    setTimeout(() => {
      window.addEventListener('pointerdown', close, true);
      window.addEventListener('keydown', esc, true);
      window.addEventListener('blur', () => (app.menu = null), { once: true });
    });
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', esc, true);
    };
  });
</script>

<div class="menu" bind:this={el} style:left="{pos.x}px" style:top="{pos.y}px" role="menu">
  {#each menu.items as item, i (i)}
    <button
      role="menuitem"
      class:danger={item.danger}
      onclick={() => {
        app.menu = null;
        item.action();
      }}
    >
      {#if item.icon}<Icon name={item.icon as IconName} size={15} />{/if}
      {item.label}
    </button>
  {/each}
</div>
