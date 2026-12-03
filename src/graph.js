// D3 graph engine. React hands it nodes; it keeps one simulation alive,
// preserves positions between updates and never rebuilds on selection changes.
import * as d3 from 'd3';

const LABEL_GAP = 18;
// collision radius covers the circle and the label under it
const collR = (d) => (d.kind === 'root' ? d.r + 14 : Math.max(d.r + LABEL_GAP, d.name.length * 3.5 + 8));

export function createGraph(svgEl, wrapEl, onPick) {
  const s = { nodes: [], links: [], view: null, W: 0, H: 0, onPick, fitMode: null };
  const svg = d3.select(svgEl);
  const layer = svg.append('g');
  s.linkG = layer.append('g').attr('class', 'links');
  s.nodeG = layer.append('g').attr('class', 'nodes');
  s.svg = svg;
  s.zoom = d3.zoom().scaleExtent([0.3, 3]).on('zoom', (e) => layer.attr('transform', e.transform));
  svg.call(s.zoom).on('dblclick.zoom', null);

  s.sim = d3.forceSimulation()
    .alphaDecay(0.035)
    .velocityDecay(0.38)
    .force('link', d3.forceLink().id((d) => d.id))
    .force('charge', d3.forceManyBody().distanceMax(420))
    .force('collide', d3.forceCollide().strength(0.9).iterations(2))
    .force('ring', ringForce())
    .stop();
  s.sim.on('tick', () => {
    paint(s);
    // fit once the layout has mostly settled, not at the very end, so new nodes never sit off-screen for long
    if (s.fitMode && s.sim.alpha() < 0.15) { fit(s, s.fitMode, true); s.fitMode = null; s.endFit = true; }
  });
  s.sim.on('end', () => {
    if (s.fitMode || s.endFit) { fit(s, s.fitMode || 'ifNeeded', true); s.fitMode = null; s.endFit = false; }
  });

  s.drag = d3.drag().clickDistance(6)
    .on('start', (e, d) => {
      if (d.kind === 'root') return;
      if (!e.active) s.sim.alphaTarget(0.2).restart();
      d.fx = d.x; d.fy = d.y;
    })
    .on('drag', (e, d) => { if (d.kind !== 'root') { d.fx = e.x; d.fy = e.y; } })
    .on('end', (e, d) => {
      if (d.kind === 'root') return;
      if (!e.active) s.sim.alphaTarget(0);
      d.fx = null; d.fy = null;
    });

  measure(s, wrapEl);
  s.ro = new ResizeObserver(() => {
    const w = s.W, h = s.H;
    measure(s, wrapEl);
    if (!s.nodes.length || (Math.abs(w - s.W) < 2 && Math.abs(h - s.H) < 2)) return;
    configure(s);
    s.fitMode = 'always';
    s.sim.alpha(0.3).restart();
  });
  s.ro.observe(wrapEl);
  return s;
}

// Pulls categories onto an ellipse shaped like the free screen area, sub-genres onto a wider one.
function ringForce() {
  let nodes = [], cfg = { cx: 0, cy: 0, rx: 1, ry: 1 };
  function force(alpha) {
    for (const d of nodes) {
      if (d.kind === 'root') continue;
      const out = d.kind === 'sub' ? 120 : 0, k = d.kind === 'sub' ? 0.1 : 0.55;
      const dx = d.x - cfg.cx, dy = d.y - cfg.cy;
      const a = Math.atan2(dy / (cfg.ry + out), dx / (cfg.rx + out));
      const tx = cfg.cx + Math.cos(a) * (cfg.rx + out), ty = cfg.cy + Math.sin(a) * (cfg.ry + out);
      d.vx += (tx - d.x) * k * alpha; d.vy += (ty - d.y) * k * alpha;
    }
  }
  force.initialize = (n) => { nodes = n; };
  force.cfg = (c) => { cfg = c; };
  return force;
}

export function destroyGraph(s) { s.ro.disconnect(); s.sim.stop(); }

function measure(s, wrapEl) {
  const r = wrapEl.getBoundingClientRect();
  s.W = Math.max(320, r.width); s.H = Math.max(320, r.height);
  s.svg.attr('viewBox', `0 0 ${s.W} ${s.H}`);
}

function ringRadius(s) {
  const cats = s.nodes.filter((d) => d.kind === 'cat');
  const need = cats.reduce((a, d) => a + 2 * collR(d) + 8, 0) / (2 * Math.PI);
  return Math.max(need, 130, Math.min(s.W, s.H) * 0.3);
}

function ellipse(s) {
  const ins = insets(s), R = ringRadius(s);
  const f = Math.min(1.35, Math.max(0.85, Math.sqrt((s.H - ins.top - ins.bottom) / (s.W - ins.side * 2))));
  return { cx: s.W / 2, cy: ins.top + (s.H - ins.top - ins.bottom) / 2, rx: R / f, ry: R * f, R };
}

function configure(s) {
  const e = ellipse(s), cx = e.cx, cy = e.cy, R = e.R;
  s.R = R;
  s.sim.force('link')
    .distance((l) => (l.target.kind === 'sub' ? collR(l.source) + collR(l.target) + 6 : R))
    .strength((l) => (l.target.kind === 'sub' ? 0.8 : 0.04));
  s.sim.force('charge').strength((d) => (d.kind === 'root' ? 0 : d.kind === 'sub' ? -70 : -140));
  s.sim.force('collide').radius(collR);
  s.sim.force('ring').cfg(e);
  for (const d of s.nodes) if (d.kind === 'root') { d.fx = cx; d.fy = cy; }
}

export function setNodes(s, nodes, view) {
  const fresh = view !== s.view;
  s.view = view;
  const old = new Map(fresh ? [] : s.nodes.map((d) => [d.id, d]));
  const cx = s.W / 2, cy = ellipse(s).cy;
  const next = nodes.map((n) => {
    const o = old.get(n.id);
    if (o) return Object.assign(o, n);
    const d = { ...n, x: cx, y: cy };
    if (n.kind === 'sub') {
      const p = old.get(n.parent);
      if (p) {
        const a = Math.atan2(p.y - cy, p.x - cx) + (Math.random() - 0.5) * 1.2;
        d.x = p.x + Math.cos(a) * 60; d.y = p.y + Math.sin(a) * 60;
      }
    }
    return d;
  });
  s.nodes = next;
  if (fresh) {
    // lay categories on the ring in order so the first frame is already tidy
    const cats = next.filter((d) => d.kind === 'cat');
    const e = ellipse(s);
    cats.forEach((d, i) => {
      const a = -Math.PI / 2 + (i / cats.length) * Math.PI * 2;
      d.x = cx + Math.cos(a) * e.rx; d.y = cy + Math.sin(a) * e.ry;
    });
  }
  s.links = next.filter((d) => d.parent).map((d) => ({ source: d.parent, target: d.id, key: d.id }));
  s.sim.nodes(next);
  s.sim.force('link').links(s.links);
  configure(s);
  draw(s);
  if (fresh) {
    s.sim.alpha(1);
    for (let i = 0; i < 260; i++) s.sim.tick();
    s.sim.alpha(0);
    paint(s);
    fit(s, 'always', false);
  } else {
    s.fitMode = 'ifNeeded';
    s.sim.alpha(0.55).restart();
  }
}

function draw(s) {
  s.linkSel = s.linkG.selectAll('line').data(s.links, (l) => l.key).join(
    (enter) => enter.append('line').attr('class', (l) => `link ${typeof l.target === 'object' ? l.target.kind : ''}`)
      .style('opacity', 0).call((e) => e.transition().duration(300).style('opacity', 1)),
    (update) => update,
    (exit) => exit.remove(),
  );
  s.linkSel.attr('class', (l) => `link ${l.target.kind}`);

  s.nodeSel = s.nodeG.selectAll('g.node').data(s.nodes, (d) => d.id).join(
    (enter) => {
      const g = enter.append('g').attr('tabindex', 0).attr('role', 'button')
        .attr('transform', (d) => `translate(${d.x},${d.y})`);
      g.append('circle').attr('r', 0).transition().duration(350).attr('r', (d) => d.r);
      g.append('text').attr('class', 'nm');
      g.append('text').attr('class', 'ct');
      return g;
    },
    (update) => update,
    (exit) => exit.transition().duration(200).style('opacity', 0).remove(),
  );
  s.nodeSel
    .attr('class', (d) => `node ${d.kind}`)
    .attr('aria-label', (d) => (d.kind === 'root' ? `Show all ${d.count} movies` : `${d.name}, ${d.count} movies`))
    .on('click', (e, d) => { e.stopPropagation(); s.onPick(d); })
    .on('keydown', (e, d) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); s.onPick(d); } })
    .call(s.drag);
  s.nodeSel.select('circle').transition().duration(300).attr('r', (d) => d.r);
  s.nodeSel.select('text.nm').text((d) => d.name)
    .attr('y', (d) => (d.kind === 'root' ? 0 : d.r + 17)).attr('dy', (d) => (d.kind === 'root' ? '0.35em' : null));
  s.nodeSel.select('text.ct').text((d) => (d.kind === 'root' ? '' : d.count.toLocaleString('en-US')))
    .attr('y', (d) => d.r + 32);
}

function paint(s) {
  if (!s.linkSel) return;
  s.linkSel.attr('x1', (l) => l.source.x).attr('y1', (l) => l.source.y)
    .attr('x2', (l) => l.target.x).attr('y2', (l) => l.target.y);
  s.nodeSel.attr('transform', (d) => `translate(${d.x},${d.y})`);
}

export function highlight(s, selectedId, expandedId) {
  if (!s.nodeSel) return;
  const byId = new Map(s.nodes.map((d) => [d.id, d]));
  const chain = new Set();
  for (let id = selectedId; id; id = byId.get(id)?.parent) chain.add(id);
  s.nodeG.classed('has-sel', !!selectedId);
  s.nodeSel.classed('sel', (d) => d.id === selectedId)
    .classed('on-path', (d) => chain.has(d.id))
    .classed('exp', (d) => d.id === expandedId)
    .classed('kid', (d) => d.parent === expandedId && d.kind === 'sub');
  s.linkSel.classed('hot', (l) => chain.has(l.target.id));
}

function insets(s) {
  const phone = s.W < 768;
  return { top: phone ? 128 : 96, bottom: phone ? 92 : 76, side: 20 };
}

export function fit(s, mode, animate) {
  if (!s.nodes.length) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const d of s.nodes) {
    const half = Math.max(d.r, (d.name.length * 7.2) / 2);
    x0 = Math.min(x0, d.x - half); x1 = Math.max(x1, d.x + half);
    y0 = Math.min(y0, d.y - d.r - 6); y1 = Math.max(y1, d.y + d.r + (d.kind === 'root' ? 6 : 38));
  }
  const ins = insets(s);
  const aw = s.W - ins.side * 2, ah = s.H - ins.top - ins.bottom;
  if (mode === 'ifNeeded') {
    const t = d3.zoomTransform(s.svg.node());
    const ok = t.applyX(x0) >= ins.side && t.applyX(x1) <= s.W - ins.side &&
      t.applyY(y0) >= ins.top && t.applyY(y1) <= s.H - ins.bottom;
    if (ok) return;
  }
  const k = Math.min(aw / (x1 - x0), ah / (y1 - y0), 1.25);
  const tx = ins.side + aw / 2 - k * (x0 + x1) / 2;
  const ty = ins.top + ah / 2 - k * (y0 + y1) / 2;
  const tr = d3.zoomIdentity.translate(tx, ty).scale(k);
  (animate ? s.svg.transition().duration(550) : s.svg).call(s.zoom.transform, tr);
}
