<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { ICONS, type IconName } from './icons';

  let { name, size = 16, stroke = 1.75 }: { name: IconName; size?: number; stroke?: number } = $props();
  const node = $derived(ICONS[name]);
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={stroke}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  {#each node as [tag, attrs], i (i)}
    <svelte:element this={tag} {...attrs} />
  {/each}
</svg>
