// Shared test fixture: the seeded raw alarms and the engine stages run on them, computed once.
import { makeRng } from '../../scripts/alarm-rca/rng.mjs';
import { buildWorld, generateAlarms, SEED } from '../../scripts/alarm-rca/world.mjs';
import { classify } from '../../scripts/alarm-rca/engine/domain.mjs';
import { buildIncidents } from '../../scripts/alarm-rca/engine/incidents.mjs';

let cache;
export function generated() {
  if (cache) return cache;
  const rng = makeRng(SEED);
  const world = buildWorld(rng);
  const { alarms, truth } = generateAlarms(world, rng);
  const calarms = classify(alarms);
  cache = { world, alarms, truth, calarms, incidents: buildIncidents(calarms) };
  return cache;
}

let engineCache;
export async function engineRun() {
  if (engineCache) return engineCache;
  const { runEngine } = await import('../../scripts/alarm-rca/run.mjs');
  const g = generated();
  engineCache = { ...g, ...runEngine(g.alarms) };
  return engineCache;
}
