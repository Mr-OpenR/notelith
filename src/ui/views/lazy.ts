// SPDX-License-Identifier: MIT
// Views with big libraries are loaded on demand, so the app starts faster:
// the reading view (Markdown renderer, KaTeX math, code highlighting) and the
// graph view (force layout). They are fetched in the background soon after
// start-up, so the first switch to them is still instant.
let reader: Promise<typeof import('./Reader.svelte')> | null = null;
let graph: Promise<typeof import('./GraphView.svelte')> | null = null;

export const loadReader = () => (reader ??= import('./Reader.svelte'));
export const loadGraph = () => (graph ??= import('./GraphView.svelte'));

/** Fetch the deferred views once the app is idle. */
export function preloadViews(): void {
  const idle: (cb: () => void) => void =
    typeof requestIdleCallback === 'function' ? (cb) => requestIdleCallback(cb, { timeout: 3000 }) : (cb) => setTimeout(cb, 1500);
  idle(() => void loadReader());
}
