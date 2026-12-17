// Stage 3 — iterative root scoring. Learns, from the data alone, which alarms tend to start incidents.
//   round 1: each incident's root is its earliest alarm (a time-only guess)
//   round n: root_score(name) = times root / (times root + times child), measured from round n-1;
//            each incident's root is re-picked as its highest-scoring alarm (earlier time breaks ties)
//   stop when no incident changes root (or after maxRounds).
// Incidents with a single alarm say nothing about root vs child and are skipped.

function countScores(incidents, rootOf) {
  const scores = new Map();
  const get = (n) => scores.get(n) || (scores.set(n, { root: 0, child: 0, score: 0 }), scores.get(n));
  for (const inc of incidents) {
    if (inc.alarms.length < 2) continue;
    const root = rootOf.get(inc.id);
    for (const a of inc.alarms) a.name === root ? get(a.name).root++ : get(a.name).child++;
  }
  for (const s of scores.values()) s.score = s.root / (s.root + s.child);
  return scores;
}

export function scoreRoots(incidents, { maxRounds = 20 } = {}) {
  const multi = incidents.filter((i) => i.alarms.length >= 2);
  const firstRootOf = new Map();
  for (const inc of multi) {
    let first = inc.alarms[0];
    for (const a of inc.alarms) if (a.t < first.t) first = a;
    firstRootOf.set(inc.id, first.name);
  }
  let rootOf = new Map(firstRootOf);
  let scores = countScores(multi, rootOf);
  const changedPerRound = [0];
  let rounds = 1;
  while (rounds < maxRounds) {
    const next = new Map();
    let changed = 0;
    for (const inc of multi) {
      let best = null;
      for (const a of inc.alarms) {
        const s = scores.get(a.name).score;
        if (!best || s > best.s || (s === best.s && a.t < best.t)) best = { name: a.name, s, t: a.t };
      }
      next.set(inc.id, best.name);
      if (best.name !== rootOf.get(inc.id)) changed++;
    }
    rounds++;
    changedPerRound.push(changed);
    rootOf = next;
    scores = countScores(multi, rootOf);
    if (!changed) break;
  }
  return { scores, rootOf, firstRootOf, rounds, changedPerRound };
}
