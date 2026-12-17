// Runs every engine stage in order on a raw alarm log — the showcase's stand-in for the real tool's
// scheduled pipeline. Each stage hands plain data to the next.
import { classify } from './engine/domain.mjs';
import { buildIncidents } from './engine/incidents.mjs';
import { scoreRoots } from './engine/rootScore.mjs';
import { tierIncident } from './engine/tiering.mjs';
import { learnPatterns } from './engine/patterns.mjs';
import { buildReport } from './engine/report.mjs';
import { hourlyCounts, detectAnomalies } from './engine/anomaly.mjs';

export function runEngine(alarms) {
  const calarms = classify(alarms);
  const incidents = buildIncidents(calarms);
  const rootScores = scoreRoots(incidents);
  const trees = new Map();
  for (const inc of incidents) {
    const root = rootScores.rootOf.get(inc.id);
    if (root) trees.set(inc.id, tierIncident(inc, rootScores.scores, root));
  }
  const patterns = learnPatterns(incidents, trees);
  const report = buildReport(patterns, rootScores, incidents);
  const counts = hourlyCounts(calarms);
  const anomalies = detectAnomalies(counts);
  return { calarms, incidents, rootScores, trees, patterns, report, counts, anomalies };
}
