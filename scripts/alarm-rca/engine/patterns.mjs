// Stage 5 — pattern learning. For every parent→child pair seen in the cause trees, four factors:
//   wilson   Wilson lower bound of confidence = P(child linked | parent present)   kills one-off flukes
//   lift     wilson / P(child in any incident)                                   kills the child that is everywhere
//   lag      exp(−2 · IQR / max(|median|, 30 s)) of parent→child delays          kills coincidence
//   breadth  1 − exp(−sites / k)                                                 kills one-site flukes
// score = product of the four, so one weak factor sinks the pattern.
// Link types: DIRECT (tree edge) and ROOT_DESCENDANT (root → a deeper alarm).
const Z = 1.96;

export function wilsonLower(k, n) {
  if (!n) return 0;
  const p = k / n, z2 = Z * Z;
  return (p + z2 / (2 * n) - Z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / (1 + z2 / n);
}

function quantile(sorted, q) {
  const pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** (Incident[], Map<incidentId, TreeNode[]>) → Pattern[] sorted by score desc. */
export function learnPatterns(incidents, trees, { breadthK = 8, minIncidents = 5 } = {}) {
  const multi = incidents.filter((i) => trees.has(i.id));
  const present = new Map(), domainOf = new Map();
  for (const inc of multi) for (const a of inc.alarms) { present.set(a.name, (present.get(a.name) || 0) + 1); domainOf.set(a.name, a.domain); }
  const pairs = new Map();
  const link = (parent, child, linkType, inc, lag) => {
    const id = `${parent}>${child}|${linkType}`;
    let p = pairs.get(id);
    if (!p) pairs.set(id, (p = { id, parent, child, linkType, inc: new Set(), sites: new Set(), lags: [] }));
    if (p.inc.has(inc.id)) return;
    p.inc.add(inc.id); p.sites.add(inc.site); p.lags.push(lag);
  };
  for (const inc of multi) {
    const nodes = trees.get(inc.id);
    const root = nodes[0];
    for (const n of nodes.slice(1)) {
      const parent = nodes.find((x) => x.name === n.parent);
      link(n.parent, n.name, 'DIRECT', inc, n.t - parent.t);
      if (n.parent !== root.name) link(root.name, n.name, 'ROOT_DESCENDANT', inc, n.t - root.t);
    }
  }
  const total = multi.length;
  const out = [];
  for (const p of pairs.values()) {
    const incidentsN = p.inc.size;
    if (incidentsN < minIncidents) continue;
    const parentN = present.get(p.parent);
    const confidence = incidentsN / parentN;
    const wilson = wilsonLower(incidentsN, parentN);
    const pChild = present.get(p.child) / total;
    const lift = wilson / pChild;
    const liftFactor = lift > 1 ? 1 - 1 / lift : 0;
    const lags = p.lags.slice().sort((a, b) => a - b);
    const lagMedian = quantile(lags, 0.5);
    const lagSpread = quantile(lags, 0.75) - quantile(lags, 0.25);
    const lagFactor = Math.exp((-2 * lagSpread) / Math.max(Math.abs(lagMedian), 30));
    const breadthFactor = 1 - Math.exp(-p.sites.size / breadthK);
    out.push({
      id: p.id, parent: p.parent, child: p.child, parentDomain: domainOf.get(p.parent), childDomain: domainOf.get(p.child),
      linkType: p.linkType, incidents: incidentsN, sites: p.sites.size, confidence, wilson, lift, liftFactor,
      lagMedian, lagSpread, lagFactor, breadthFactor, score: wilson * liftFactor * lagFactor * breadthFactor,
    });
  }
  out.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  return out;
}
