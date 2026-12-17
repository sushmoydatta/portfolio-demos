// Pure layout for an incident cause tree (rows: {name, domain, t, parent, tier, lagSec}).
// y = tier (ROOT on top), x = signed log time from the root (so 3 s and 3 min both read), z spreads
// nodes that would otherwise sit on top of each other. No DOM, no three.js: the renderers share it.

const TIER_Y = { ROOT: 1, SECONDARY: 0, AUXILIARY: -1 };
const STEP_MS = 350;

export function layoutCascade(tree) {
  if (!tree.length) return { nodes: [], links: [], span: { x: 0, y: 0, z: 0 } };
  const rootRow = tree.find((r) => r.tier === 'ROOT') || tree[0];
  const raw = tree.map((r) => { const d = r.t - rootRow.t; return Math.sign(d) * Math.log1p(Math.abs(d)); });
  const maxAbs = Math.max(...raw.map(Math.abs));
  const byTime = tree.map((r, i) => i).sort((a, b) => tree[a].t - tree[b].t || a - b);
  const order = new Array(tree.length);
  byTime.forEach((idx, k) => { order[idx] = k; });

  // Blend log time with arrival rank (equal times share a rank) so alarms bunched a few seconds apart still
  // spread out, while earlier-than-root alarms stay left of the root.
  const times = [...new Set(tree.map((r) => r.t))].sort((a, b) => a - b);
  const rootRank = times.indexOf(rootRow.t);
  const rankRaw = tree.map((r) => times.indexOf(r.t) - rootRank);
  const rankMax = Math.max(...rankRaw.map(Math.abs));
  const xOf = (i) => 0.5 * (maxAbs ? raw[i] / maxAbs : 0) + 0.5 * (rankMax ? rankRaw[i] / rankMax : 0);

  const nodes = tree.map((r, i) => ({ ...r, x: xOf(i), y: TIER_Y[r.tier] ?? -1, z: 0, order: order[i] }));

  // Spread each tier evenly across z (in time order), so nodes close in time never sit on top of each other.
  const groups = new Map();
  for (const n of nodes.slice().sort((a, b) => a.order - b.order)) {
    const key = n.y;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(n);
  }
  for (const g of groups.values()) {
    if (g.length > 1) g.forEach((n, k) => { n.z = -0.6 + (1.2 * k) / (g.length - 1); });
  }

  // Links light up in arrival order, after the root.
  const children = nodes.filter((n) => n !== nodes[tree.indexOf(rootRow)] && n.parent);
  const rank = children.slice().sort((a, b) => a.t - b.t || a.order - b.order);
  const links = children.map((n) => ({ from: n.parent, to: n.name, delayMs: (rank.indexOf(n) + 1) * STEP_MS }));

  const ext = (k) => Math.max(...nodes.map((n) => n[k])) - Math.min(...nodes.map((n) => n[k]));
  return { nodes, links, span: { x: ext('x'), y: ext('y'), z: ext('z') } };
}
