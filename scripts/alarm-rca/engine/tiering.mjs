// Stage 4 — incident tiering. Turns one incident into a cause tree:
//   ROOT       the incident's chosen root (the "mother" alarm)
//   SECONDARY  hangs directly from the root
//   AUXILIARY  hangs from another non-root alarm
// Each alarm hangs from the nearest earlier alarm that is more root-like (higher root score), else the root.
// When two scores are within NEAR, a physical-plausibility order decides: POWER, then TRANSPORT/CORE,
// then RADIO. It never overrides a real score gap.
const NEAR = 0.05;
const RANK = { POWER: 0, TRANSPORT: 1, CORE: 1, RADIO: 2 };
const rank = (d) => RANK[d] ?? 3;

function moreRootLike(x, y, scores) {
  const sx = scores.get(x.name)?.score ?? 0, sy = scores.get(y.name)?.score ?? 0;
  if (Math.abs(sx - sy) >= NEAR) return sx > sy;
  return rank(x.domain) < rank(y.domain);
}

/** (Incident, Map<name,{score}>, rootName) → TreeNode[] in time order, root first. */
export function tierIncident(incident, scores, rootName) {
  const list = incident.alarms.slice().sort((a, b) => a.t - b.t);
  const root = list.find((a) => a.name === rootName) || list[0];
  const nodes = [{ name: root.name, domain: root.domain, t: root.t, parent: null, tier: 'ROOT', lagSec: 0 }];
  for (const a of list) {
    if (a === root) continue;
    let parent = root;
    for (const b of list) {
      if (b === a || b === root || b.t > a.t) continue;
      if (moreRootLike(b, a, scores) && (parent === root || b.t >= parent.t)) parent = b;
    }
    nodes.push({ name: a.name, domain: a.domain, t: a.t, parent: parent.name,
      tier: parent === root ? 'SECONDARY' : 'AUXILIARY', lagSec: a.t - parent.t });
  }
  return nodes;
}
