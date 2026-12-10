<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type Simulation, type SimulationNodeDatum } from 'd3-force';
  import { app } from '../state.svelte';
  import { t } from '../../i18n/index.svelte';
  import { fold } from '../../core/search';
  import { isMarkdown, stem } from '../../core/path';

  let { visible }: { visible: boolean } = $props();

  interface Node extends SimulationNodeDatum {
    id: string;
    label: string;
    degree: number;
    missing: boolean;
  }
  interface Edge {
    source: Node;
    target: Node;
  }

  let canvas: HTMLCanvasElement;
  let wrap: HTMLDivElement;
  let filter = $state('');
  let showOrphans = $state(true);
  let showMissing = $state(false);
  let showLabels = $state(true);
  let stats = $state({ nodes: 0, links: 0 });

  let nodes: Node[] = [];
  let edges: Edge[] = [];
  let sim: Simulation<Node, Edge> | null = null;
  let view = { x: 0, y: 0, k: 1 };
  let hover: Node | null = null;
  let dragNode: Node | null = null;
  let panning: { x: number; y: number; vx: number; vy: number } | null = null;
  let moved = false;
  let userMoved = false;
  let raf = 0;
  let width = 0;
  let height = 0;
  let colors = { node: '#888', accent: '#0f766e', line: '#ccc', text: '#333', missing: '#b45309', bg: '#fff' };

  function readColors() {
    const s = getComputedStyle(document.documentElement);
    const v = (n: string) => s.getPropertyValue(n).trim();
    colors = { node: v('--text-faint'), accent: v('--accent'), line: v('--border'), text: v('--text-muted'), missing: v('--link-unresolved'), bg: v('--bg') };
  }

  function build() {
    const vault = app.vault;
    if (!vault) return;
    const old = new Map(nodes.map((n) => [n.id, n]));
    const map = new Map<string, Node>();
    const add = (id: string, missing: boolean) => {
      let n = map.get(id);
      if (!n) {
        const prev = old.get(id);
        n = { id, label: missing ? id : stem(id), degree: 0, missing, x: prev?.x, y: prev?.y };
        map.set(id, n);
      }
      return n;
    };
    for (const p of vault.markdownFiles()) add(p, false);
    const list: Edge[] = [];
    for (const [source, targets] of vault.resolved) {
      for (const target of targets.keys()) {
        if (!isMarkdown(target) || source === target) continue;
        const a = add(source, false);
        const b = add(target, false);
        a.degree++;
        b.degree++;
        list.push({ source: a, target: b });
      }
    }
    if (showMissing) {
      for (const [source, targets] of vault.unresolved) {
        for (const target of targets.keys()) {
          const a = add(source, false);
          const b = add('?' + target, true);
          b.label = target;
          a.degree++;
          b.degree++;
          list.push({ source: a, target: b });
        }
      }
    }
    nodes = [...map.values()].filter((n) => showOrphans || n.degree > 0);
    const keep = new Set(nodes);
    edges = list.filter((e) => keep.has(e.source) && keep.has(e.target));
    stats = { nodes: nodes.filter((n) => !n.missing).length, links: edges.length };

    sim?.stop();
    sim = forceSimulation<Node, Edge>(nodes)
      .force('link', forceLink<Node, Edge>(edges).distance(70).strength(0.5))
      .force('charge', forceManyBody().strength(-160).distanceMax(500))
      .force('center', forceCenter(0, 0))
      .force('x', forceX(0).strength(0.04))
      .force('y', forceY(0).strength(0.04))
      .force('collide', forceCollide<Node>().radius((n) => radius(n) + 4))
      .alphaDecay(0.03)
      .on('tick', () => {
        if (!userMoved && sim && sim.alpha() < 0.25 && !fitted) fit();
        schedule();
      });
    fitted = false;
  }

  const radius = (n: Node) => 3.5 + Math.sqrt(n.degree) * 2.2;

  let fitted = false;
  /** Zoom so that every note fits in the view. */
  function fit() {
    fitted = true;
    if (!nodes.length || !width) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of nodes) {
      x0 = Math.min(x0, n.x!); y0 = Math.min(y0, n.y!);
      x1 = Math.max(x1, n.x!); y1 = Math.max(y1, n.y!);
    }
    const k = Math.max(0.2, Math.min(2.2, Math.min((width * 0.8) / (x1 - x0 + 80), (height * 0.8) / (y1 - y0 + 80))));
    view = { k, x: -((x0 + x1) / 2) * k, y: -((y0 + y1) / 2) * k };
  }

  function schedule() {
    if (!raf) raf = requestAnimationFrame(draw);
  }

  function resize() {
    if (!wrap) return;
    const r = wrap.getBoundingClientRect();
    width = r.width;
    height = r.height;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    schedule();
  }

  function draw() {
    raf = 0;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.translate(width / 2 + view.x, height / 2 + view.y);
    ctx.scale(view.k, view.k);

    const q = fold(filter.trim());
    const match = (n: Node) => !q || fold(n.label).includes(q);
    const near = new Set<Node>();
    if (hover) {
      near.add(hover);
      for (const e of edges) {
        if (e.source === hover) near.add(e.target);
        if (e.target === hover) near.add(e.source);
      }
    }
    const dim = (n: Node) => (hover ? !near.has(n) : q ? !match(n) : false);

    ctx.lineWidth = 1 / view.k;
    for (const e of edges) {
      const lit = hover && (e.source === hover || e.target === hover);
      ctx.strokeStyle = lit ? colors.accent : colors.line;
      ctx.globalAlpha = dim(e.source) && dim(e.target) ? 0.25 : lit ? 1 : 0.8;
      ctx.beginPath();
      ctx.moveTo(e.source.x!, e.source.y!);
      ctx.lineTo(e.target.x!, e.target.y!);
      ctx.stroke();
    }
    const active = app.activePath;
    for (const n of nodes) {
      ctx.globalAlpha = dim(n) ? 0.2 : 1;
      ctx.fillStyle = n.missing ? colors.missing : n === hover || n.id === active || (q && match(n)) ? colors.accent : colors.node;
      ctx.beginPath();
      ctx.arc(n.x!, n.y!, radius(n), 0, Math.PI * 2);
      ctx.fill();
    }
    if (showLabels) {
      ctx.font = `${12 / Math.max(view.k, 0.6)}px ${getComputedStyle(document.body).fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (const n of nodes) {
        const important = n === hover || near.has(n) || (q && match(n));
        if (!important && view.k < 0.8 && n.degree < 4) continue;
        ctx.globalAlpha = dim(n) ? 0.15 : important ? 1 : 0.75;
        ctx.fillStyle = colors.text;
        ctx.fillText(n.label.length > 32 ? n.label.slice(0, 30) + '…' : n.label, n.x!, n.y! + radius(n) + 3);
      }
    }
    ctx.globalAlpha = 1;
  }

  function toWorld(e: PointerEvent | WheelEvent) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left - width / 2 - view.x) / view.k, y: (e.clientY - r.top - height / 2 - view.y) / view.k };
  }

  function pick(e: PointerEvent): Node | null {
    const p = toWorld(e);
    let best: Node | null = null;
    let bestD = Infinity;
    for (const n of nodes) {
      const d = Math.hypot(n.x! - p.x, n.y! - p.y);
      if (d < radius(n) + 6 / view.k && d < bestD) {
        best = n;
        bestD = d;
      }
    }
    return best;
  }

  function down(e: PointerEvent) {
    canvas.setPointerCapture(e.pointerId);
    moved = false;
    const n = pick(e);
    if (n) {
      dragNode = n;
      n.fx = n.x;
      n.fy = n.y;
      sim?.alphaTarget(0.2).restart();
    } else {
      userMoved = true;
      panning = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
      canvas.classList.add('dragging');
    }
  }

  function move(e: PointerEvent) {
    if (dragNode) {
      const p = toWorld(e);
      dragNode.fx = p.x;
      dragNode.fy = p.y;
      moved = true;
    } else if (panning) {
      view.x = panning.vx + e.clientX - panning.x;
      view.y = panning.vy + e.clientY - panning.y;
      moved = true;
      schedule();
    } else {
      const n = pick(e);
      if (n !== hover) {
        hover = n;
        canvas.style.cursor = n ? 'pointer' : '';
        schedule();
      }
    }
  }

  function up(e: PointerEvent) {
    if (dragNode) {
      const n = dragNode;
      dragNode = null;
      n.fx = null;
      n.fy = null;
      sim?.alphaTarget(0);
      if (!moved) {
        if (n.missing) void app.openLink(n.label, '', e.ctrlKey || e.metaKey ? 'tab' : 'same');
        else app.openFile(n.id, { where: e.ctrlKey || e.metaKey ? 'tab' : 'same' });
      }
    }
    panning = null;
    canvas.classList.remove('dragging');
  }

  function wheel(e: WheelEvent) {
    e.preventDefault();
    userMoved = true;
    const r = canvas.getBoundingClientRect();
    const mx = e.clientX - r.left - width / 2;
    const my = e.clientY - r.top - height / 2;
    const k = Math.max(0.15, Math.min(4, view.k * Math.exp(-e.deltaY * 0.0015)));
    view.x = mx - ((mx - view.x) * k) / view.k;
    view.y = my - ((my - view.y) * k) / view.k;
    view.k = k;
    schedule();
  }

  function reset() {
    userMoved = false;
    fit();
    schedule();
  }

  let observer: ResizeObserver;
  onMount(() => {
    readColors();
    observer = new ResizeObserver(resize);
    observer.observe(wrap);
    resize();
  });
  onDestroy(() => {
    sim?.stop();
    observer?.disconnect();
    cancelAnimationFrame(raf);
  });

  // Rebuild when notes or links change, or options change.
  $effect(() => {
    void app.indexVersion;
    void showOrphans;
    void showMissing;
    build();
  });
  $effect(() => {
    void filter;
    void showLabels;
    void app.dark;
    void app.activePath;
    readColors();
    schedule();
  });
  $effect(() => {
    if (visible) setTimeout(resize, 0);
  });
</script>

<div class="graph-view" bind:this={wrap}>
  <canvas bind:this={canvas} onpointerdown={down} onpointermove={move} onpointerup={up} onwheel={wheel} aria-label={t('tab.graph')}></canvas>
  <div class="graph-controls">
    <input class="input" type="search" placeholder={t('graph.filter')} bind:value={filter} />
    <label><input type="checkbox" bind:checked={showOrphans} /> {t('graph.orphans')}</label>
    <label><input type="checkbox" bind:checked={showMissing} /> {t('graph.unresolved')}</label>
    <label><input type="checkbox" bind:checked={showLabels} /> {t('graph.labels')}</label>
    <div style="display:flex;align-items:center;justify-content:space-between">
      <span class="faint">{t('graph.stats', stats)}</span>
      <button class="btn" style="padding:3px 10px;font-size:12px" onclick={reset}>{t('graph.reset')}</button>
    </div>
  </div>
</div>
