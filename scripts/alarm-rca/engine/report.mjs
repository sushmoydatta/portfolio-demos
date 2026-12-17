// Stage 6 — the root-cause report. Every alarm that roots incidents becomes a candidate root with its
// learned children. CONFIDENT when the alarm is usually a root AND at least one child pattern is strong;
// otherwise UNCERTAIN (a weak root: the real cause may sit outside the data).
export const CONFIDENT_ROOT_SCORE = 0.6;
export const CONFIDENT_CHILD_SCORE = 0.1;

/** (Pattern[], RootScores, Incident[]) → { confident: Root[], uncertain: Root[] } */
export function buildReport(patterns, rootScores, incidents, { minIncidents = 5 } = {}) {
  const rooted = new Map();
  for (const inc of incidents) {
    const r = rootScores.rootOf.get(inc.id);
    if (!r) continue;
    if (!rooted.has(r)) rooted.set(r, { incidents: 0, sites: new Set(), domain: inc.alarms.find((a) => a.name === r).domain });
    const x = rooted.get(r); x.incidents++; x.sites.add(inc.site);
  }
  const confident = [], uncertain = [];
  for (const [name, x] of rooted) {
    if (x.incidents < minIncidents) continue;
    const children = patterns.filter((p) => p.parent === name && p.score > 0);
    if (!children.length) continue;
    const root = { name, domain: x.domain, score: children[0].score, rootScore: rootScores.scores.get(name).score,
      sites: x.sites.size, incidents: x.incidents, children };
    (root.rootScore >= CONFIDENT_ROOT_SCORE && root.score >= CONFIDENT_CHILD_SCORE ? confident : uncertain).push(root);
  }
  const order = (a, b) => b.score - a.score || (a.name < b.name ? -1 : 1);
  return { confident: confident.sort(order), uncertain: uncertain.sort(order) };
}
