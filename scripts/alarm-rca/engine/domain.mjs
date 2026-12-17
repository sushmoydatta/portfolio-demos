// Stage 1 — domain resolution. Priority, highest first:
//   INTRINSIC  name rules for POWER and NOISE (override the layer column)
//   LAYER      the export's network-layer column
//   KNOWLEDGE  the domain learned for the same alarm name earlier in this run
//   FALLBACK   substring rules on the name
const INTRINSIC = [
  { domain: 'NOISE', re: /door open|licence notice|heartbeat missed/i },
  { domain: 'POWER', re: /ac supply|battery|rectifier|dc bus|generator/i },
];
const LAYER_TO_DOMAIN = { RADIO: 'RADIO', TRANSPORT: 'TRANSPORT', CORE: 'CORE', POWER: 'POWER', PERF: 'PERF', OSS: 'OSS' };
const FALLBACK = [
  { domain: 'TRANSPORT', re: /backhaul|microwave|fibre|clock/i },
  { domain: 'RADIO', re: /cell|radio|antenna|site/i },
  { domain: 'CORE', re: /control|user plane/i },
  { domain: 'PERF', re: /throughput|counter/i },
];

export const DOMAINS = ['POWER', 'TRANSPORT', 'CORE', 'RADIO', 'PERF', 'OSS', 'NOISE', 'OTHER'];

export function resolveDomain(alarm, knowledge) {
  for (const r of INTRINSIC) if (r.re.test(alarm.name)) return { domain: r.domain, domainSource: 'INTRINSIC' };
  const byLayer = LAYER_TO_DOMAIN[alarm.layer];
  if (byLayer) return { domain: byLayer, domainSource: 'LAYER' };
  if (knowledge.has(alarm.name)) return { domain: knowledge.get(alarm.name), domainSource: 'KNOWLEDGE' };
  for (const r of FALLBACK) if (r.re.test(alarm.name)) return { domain: r.domain, domainSource: 'FALLBACK' };
  return { domain: 'OTHER', domainSource: 'FALLBACK' };
}

/** Alarm[] → CAlarm[] (same order). `knowledge` (name → domain) is filled in as names are resolved. */
export function classify(alarms, knowledge = new Map()) {
  return alarms.map((a) => {
    const r = resolveDomain(a, knowledge);
    if (r.domainSource !== 'FALLBACK' && !knowledge.has(a.name)) knowledge.set(a.name, r.domain);
    return { ...a, ...r };
  });
}
