// Integrity tests for the hand-curated public dataset in spectrum-map/data/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from './load.mjs';

const FILES = ['meta', 'sources', 'bands', 'operators', 'holdings', 'events', 'rules', 'discrepancies', 'outcomes', 'reference'];
const OPERATORS = ['gp', 'robi', 'bl', 'tt'];
const HOLDERS = [...OPERATORS, 'unassigned', 'disputed'];
const BANDS = ['700', '900', '1800', '2100', '2300', '2600', '3500'];
const REPORTED = { gp: 137.4, robi: 124, bl: 80, tt: 65.2 };
const EPS = 1e-9;

const d = () => loadData();
const isoDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const isoMonth = (s) => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
const width = ([lo, hi]) => hi - lo;
const bandWidth = (b) => (b.duplex === 'TDD' ? width(b.tdd) : width(b.ul));
const isPilot = (h) => h.note === 'pilot';

test('all data files exist with the expected top-level shape', () => {
  const data = d();
  for (const f of FILES) assert.ok(f in data, `missing ${f}.json`);
  for (const f of FILES.filter((f) => f !== 'meta' && f !== 'reference')) assert.ok(Array.isArray(data[f]) && data[f].length, `${f} must be a non-empty array`);
  assert.equal(typeof data.meta, 'object');
});

test('record shapes match the contract', () => {
  const { sources, bands, operators, holdings, events, rules, discrepancies, meta } = d();
  for (const s of sources) {
    for (const k of ['id', 'title', 'publisher', 'url', 'published', 'accessed']) assert.ok(s[k], `source ${s.id} lacks ${k}`);
    assert.match(s.url, /^https:\/\//, `source ${s.id} url`);
  }
  assert.equal(new Set(sources.map((s) => s.id)).size, sources.length, 'source ids unique');
  assert.deepEqual(bands.map((b) => b.id), BANDS);
  for (const b of bands) {
    assert.ok(['FDD', 'TDD'].includes(b.duplex));
    if (b.duplex === 'FDD') { assert.ok(b.ul && b.dl && b.tdd === null, `band ${b.id} FDD ranges`); assert.equal(width(b.ul), width(b.dl)); }
    else assert.ok(b.tdd && b.ul === null && b.dl === null, `band ${b.id} TDD range`);
    assert.ok(Array.isArray(b.lteWidths) && Array.isArray(b.nrWidths) && b.band3gpp && b.role);
  }
  assert.deepEqual(operators.map((o) => o.id), OPERATORS);
  for (const o of operators) {
    for (const k of ['name', 'reportedTotalSource']) assert.ok(o[k], `${o.id}.${k}`);
    assert.equal(o.reportedTotalMHz, REPORTED[o.id]);
    for (const s of o.subscribers) { assert.ok(isoMonth(s.month), `${o.id} month ${s.month}`); assert.equal(typeof s.millions, 'number'); }
  }
  for (const h of holdings) {
    assert.ok(HOLDERS.includes(h.operator), `${h.id} operator`);
    assert.ok(BANDS.includes(h.band), `${h.id} band`);
    assert.ok(h.mhz > 0, `${h.id} mhz`);
    assert.ok(['public', 'not-public'].includes(h.positionStatus));
    assert.equal(h.position === null, h.positionStatus === 'not-public', `${h.id} position vs status`);
    assert.ok(['A', 'B', 'C', 'D'].includes(h.confidence));
    assert.equal(typeof h.derived, 'boolean');
  }
  assert.equal(new Set(holdings.map((h) => h.id)).size, holdings.length, 'holding ids unique');
  for (const e of events) {
    assert.ok(['auction', 'allocation', 'renewal', 'launch'].includes(e.kind), `${e.id} kind`);
    assert.ok(['done', 'pending', 'horizon'].includes(e.status), `${e.id} status`);
    assert.ok(BANDS.includes(e.band), `${e.id} band`);
    assert.equal(typeof e.mhzByOperator, 'object');
  }
  for (const r of rules) {
    assert.ok(['cap', 'basePrice', 'renewalPrice', 'licenceExpiry'].includes(r.kind), `${r.id} kind`);
    assert.ok(BANDS.includes(r.band) && r.value !== undefined && r.unit, `${r.id}`);
  }
  for (const x of discrepancies) assert.ok(x.topic && x.sideA?.claim && x.sideB?.claim && x.treatment, `${x.id}`);
  assert.ok(isoDate(meta.asOf) && meta.revision && meta.population?.value && meta.population.year && meta.population.source);
});

test('every record cites at least one known source', () => {
  const { sources, bands, operators, holdings, events, rules, discrepancies, meta, outcomes, reference } = d();
  const known = new Set(sources.map((s) => s.id));
  const check = (ids, what) => {
    assert.ok(Array.isArray(ids) && ids.length >= 1, `${what} cites no source`);
    for (const id of ids) assert.ok(known.has(id), `${what} cites unknown source "${id}"`);
  };
  for (const h of holdings) check(h.sources, `holding ${h.id}`);
  for (const e of events) check(e.sources, `event ${e.id}`);
  for (const r of rules) check(r.sources, `rule ${r.id}`);
  for (const o of outcomes) check(o.sources, `outcome ${o.id}`);
  for (const x of discrepancies) { check(x.sideA.sources, `discrepancy ${x.id} sideA`); check(x.sideB.sources, `discrepancy ${x.id} sideB`); }
  for (const o of operators) {
    check([o.reportedTotalSource], `${o.id} reported total`);
    assert.ok(o.ownership.length && o.subscribers.length, `${o.id} ownership/subscribers`);
    for (const w of o.ownership) check([w.source], `${o.id} ownership ${w.holder}`);
    for (const s of o.subscribers) check([s.source], `${o.id} subscribers ${s.month}`);
  }
  for (const b of bands) check(b.sources, `band ${b.id}`);
  check([meta.population.source], 'meta population');
  // every source is used somewhere (no dead entries)
  const text = JSON.stringify({ bands, operators, holdings, events, rules, discrepancies, meta, outcomes, reference });
  for (const s of sources) assert.ok(text.includes(`"${s.id}"`), `source ${s.id} is never cited`);
});

test('holding events point to known events (or null when no public acquisition date exists)', () => {
  const { holdings, events } = d();
  const ids = new Set(events.map((e) => e.id));
  for (const h of holdings) if (h.event !== null) assert.ok(ids.has(h.event), `${h.id} event ${h.event}`);
});

test('exactly one pilot holding exists: the Teletalk 3.5 GHz allocation', () => {
  const { holdings, events } = d();
  const pilots = holdings.filter(isPilot);
  assert.equal(pilots.length, 1);
  const [p] = pilots;
  assert.equal(p.operator, 'tt');
  assert.equal(p.band, '3500');
  assert.equal(p.mhz, 60);
  assert.equal(events.find((e) => e.id === p.event)?.kind, 'allocation');
});

test('per-operator band sums equal reported totals (pilot excluded)', () => {
  const { holdings } = d();
  for (const [op, total] of Object.entries(REPORTED)) {
    const sum = holdings.filter((h) => h.operator === op && !isPilot(h)).reduce((a, h) => a + h.mhz, 0);
    assert.ok(Math.abs(sum - total) < EPS, `${op}: bands sum to ${sum}, reported ${total}`);
  }
  const core = holdings.filter((h) => OPERATORS.includes(h.operator) && !isPilot(h)).reduce((a, h) => a + h.mhz, 0);
  assert.ok(Math.abs(core - 406.6) < EPS, `core total ${core}`);
});

test('no band over-filled (holdings incl. unassigned/disputed fit in the band)', () => {
  const { holdings, bands } = d();
  for (const b of bands) {
    const sum = holdings.filter((h) => h.band === b.id).reduce((a, h) => a + h.mhz, 0);
    assert.ok(sum <= bandWidth(b) + EPS, `band ${b.id}: ${sum} MHz held in ${bandWidth(b)} MHz`);
  }
});

test('public positions lie inside their band and never overlap', () => {
  const { holdings, bands } = d();
  const pub = holdings.filter((h) => h.positionStatus === 'public');
  const inside = ([lo, hi], [blo, bhi]) => lo >= blo - EPS && hi <= bhi + EPS && hi > lo;
  for (const h of pub) {
    const b = bands.find((x) => x.id === h.band);
    if (b.duplex === 'FDD') {
      assert.ok(h.position.ul && h.position.dl, `${h.id} FDD position needs ul+dl`);
      assert.ok(inside(h.position.ul, b.ul) && inside(h.position.dl, b.dl), `${h.id} outside band ${b.id}`);
      assert.ok(Math.abs(width(h.position.ul) - h.mhz) < EPS && Math.abs(width(h.position.dl) - h.mhz) < EPS, `${h.id} width != mhz`);
    } else {
      assert.ok(h.position.tdd && inside(h.position.tdd, b.tdd), `${h.id} outside band ${b.id}`);
      assert.ok(Math.abs(width(h.position.tdd) - h.mhz) < EPS, `${h.id} width != mhz`);
    }
  }
  for (let i = 0; i < pub.length; i++) for (let j = i + 1; j < pub.length; j++) {
    const a = pub[i], c = pub[j];
    if (a.band !== c.band) continue;
    for (const k of ['ul', 'dl', 'tdd']) {
      if (!a.position[k] || !c.position[k]) continue;
      const overlap = Math.min(a.position[k][1], c.position[k][1]) - Math.max(a.position[k][0], c.position[k][0]);
      assert.ok(overlap <= EPS, `${a.id} and ${c.id} overlap in ${k}`);
    }
  }
});

// Owner rule: a position is public only when it comes from a BTRC document or an operator's own filing.
// Sources that are such documents carry `primaryDocument: true`; press reports that state frequencies from a
// BTRC document (auction instructions, allocation notice) carry `reportsBtrcDocument: true`.
// Third-party databases, or press quoting them, never qualify.
const DATABASES = new Set(['s-st-bgd', 's-sm-bgd']);

test('public positions cite a BTRC/operator document or a press report of one, never a database', () => {
  const { holdings, sources } = d();
  const qualifies = new Set(sources.filter((s) => s.primaryDocument === true || s.reportsBtrcDocument === true).map((s) => s.id));
  for (const s of sources) if (DATABASES.has(s.id)) assert.ok(!qualifies.has(s.id), `${s.id} is a database and cannot be flagged`);
  for (const h of holdings.filter((x) => x.positionStatus === 'public')) {
    assert.ok(h.sources.some((s) => qualifies.has(s)), `${h.id}: position without a BTRC/operator document`);
    assert.ok(!h.sources.some((s) => DATABASES.has(s)), `${h.id}: position from a third-party database`);
  }
  for (const id of ['gp-700', 'unassigned-700', 'tt-900']) {
    const h = holdings.find((x) => x.id === id);
    assert.equal(h.positionStatus, 'not-public', `${id} edges come only from a third-party database`);
    assert.equal(h.position, null);
  }
});

test('no third-party block edges are shown: not-public notes and database-cited claims carry no frequency ranges', () => {
  const { holdings, discrepancies } = d();
  const EDGE = /\d{3,4}(\.\d+)?\s*[–-]\s*\d{3,4}/;
  for (const h of holdings.filter((x) => x.positionStatus === 'not-public')) {
    if (h.note) assert.doesNotMatch(h.note, EDGE, `${h.id}: note shows frequency edges`);
  }
  for (const x of discrepancies) for (const side of [x.sideA, x.sideB]) {
    if (side.sources.some((s) => DATABASES.has(s))) assert.doesNotMatch(side.claim, EDGE, `${x.id}: database claim shows frequency edges`);
  }
});

test('positions named by the owner are shown: Teletalk 700 MHz block and the extended-900 auction range', () => {
  const { holdings } = d();
  const tt = holdings.find((x) => x.id === 'tt-700');
  assert.equal(tt.positionStatus, 'public');
  assert.deepEqual(tt.position, { ul: [723, 733], dl: [778, 788] });
  const ext = holdings.find((x) => x.id === 'unassigned-900');
  assert.equal(ext.positionStatus, 'public');
  assert.deepEqual(ext.position, { ul: [880, 888.4], dl: [925, 933.4] });
});

test('confidence D only on derived holdings', () => {
  for (const h of d().holdings) assert.equal(h.confidence === 'D', h.derived, `${h.id}: confidence ${h.confidence}, derived ${h.derived}`);
});

test('bl/900 and tt/900 are sourced, not derived (research found BTRC-attributed figures)', () => {
  // The research log first had these two as remainders (D). Two public sources now state them directly;
  // the change is recorded in discrepancies.json (d-900-remainders).
  const { holdings, discrepancies } = d();
  for (const id of ['bl', 'tt']) {
    const h = holdings.find((x) => x.operator === id && x.band === '900');
    assert.ok(h && !h.derived && h.confidence !== 'D' && h.sources.length >= 2, `${id}/900`);
  }
  assert.deepEqual(holdings.filter((h) => h.derived).map((h) => h.id), ['unassigned-2300'], 'only the unsold-2300 placement is derived');
  assert.ok(discrepancies.some((x) => x.id === 'd-900-remainders'));
});

test('dates are valid ISO and events sorted', () => {
  const { events, sources, rules, meta } = d();
  const dated = events.filter((e) => e.status !== 'horizon');
  for (const e of dated) assert.ok(isoDate(e.date), `event ${e.id} date ${e.date}`);
  for (let i = 1; i < dated.length; i++) assert.ok(dated[i - 1].date <= dated[i].date, `events out of order at ${dated[i].id}`);
  for (const s of sources) { assert.ok(isoDate(s.published), `source ${s.id} published`); assert.ok(isoDate(s.accessed), `source ${s.id} accessed`); }
  for (const r of rules) for (const k of ['validFrom', 'validTo']) if (r[k] !== undefined) assert.ok(isoDate(r[k]), `rule ${r.id} ${k}`);
  for (const c of meta.changes) assert.ok(isoDate(c.date) && c.text);
  // nothing marked done lies after the as-of date
  for (const e of events) if (e.status === 'done') assert.ok(e.date <= meta.asOf, `${e.id} done after asOf`);
});

test('pending event 2026-12-21 extended-900 exists', () => {
  const e = d().events.find((x) => x.date === '2026-12-21' && x.band === '900');
  assert.ok(e, 'missing');
  assert.equal(e.status, 'pending');
  assert.equal(e.kind, 'auction');
  assert.match(e.title, /extended/i);
});

test('discrepancies cover the six known conflicts', () => {
  const ids = new Set(d().discrepancies.map((x) => x.id));
  for (const id of ['d-2018-vs-2021-auction', 'd-3500-pilot-year', 'd-aonb-12-vs-20', 'd-renewal-split', 'd-463-vs-406', 'd-subscriber-recency']) {
    assert.ok(ids.has(id), `missing discrepancy ${id}`);
  }
});

test('latest subscriber month is the same for all four operators', () => {
  const latest = d().operators.map((o) => o.subscribers.map((s) => s.month).sort().at(-1));
  assert.equal(new Set(latest).size, 1, `latest months differ: ${latest}`);
});

// Outcomes: delivered-service metrics, each with its own publisher/period/method; never blended into a score.
const METRICS = ['lte_dl_mbps', 'drop_2g_pct', 'drop_volte_pct', 'nr_dl_mbps', 'all_dl_mbps'];
const PUBLISHERS = ['BTRC', 'Opensignal', 'Ookla'];

test('every outcome has period, publisher, method, source', () => {
  const { outcomes, sources } = d();
  const known = new Set(sources.map((s) => s.id));
  assert.ok(outcomes.length >= 10);
  assert.equal(new Set(outcomes.map((o) => o.id)).size, outcomes.length, 'outcome ids unique');
  for (const o of outcomes) {
    assert.ok(METRICS.includes(o.metric), `${o.id} metric`);
    assert.ok(OPERATORS.includes(o.operator), `${o.id} operator`);
    assert.ok(PUBLISHERS.includes(o.publisher), `${o.id} publisher`);
    for (const k of ['unit', 'period', 'method']) assert.ok(typeof o[k] === 'string' && o[k], `${o.id} lacks ${k}`);
    assert.ok(o.value === null || (typeof o.value === 'number' && o.value > 0), `${o.id} value`);
    assert.ok(Array.isArray(o.sources) && o.sources.length >= 1 && o.sources.every((s) => known.has(s)), `${o.id} sources`);
  }
});

test('missing metric is null, never 0', () => {
  const { outcomes } = d();
  assert.ok(outcomes.every((o) => o.value !== 0));
  const tt = outcomes.find((o) => o.operator === 'tt' && o.metric === 'lte_dl_mbps' && o.publisher === 'BTRC' && o.period === '2026-07');
  assert.ok(tt, 'tt BTRC July 2026 lte_dl_mbps row exists');
  assert.equal(tt.value, null);
  // every operator has a row for each BTRC July 2026 metric (nulls make gaps visible)
  for (const m of ['lte_dl_mbps', 'drop_2g_pct', 'drop_volte_pct'])
    for (const op of OPERATORS) assert.ok(outcomes.some((o) => o.publisher === 'BTRC' && o.period === '2026-07' && o.metric === m && o.operator === op), `${m}/${op}`);
});

test('no metric mixes publishers within one id', () => {
  const { outcomes } = d();
  const groups = new Map();
  for (const o of outcomes) {
    const key = `${o.metric}|${o.publisher}|${o.period}`;
    const g = groups.get(key) ?? { method: o.method, unit: o.unit, ops: new Set() };
    assert.equal(g.method, o.method, `${key}: methods differ`);
    assert.equal(g.unit, o.unit, `${key}: units differ`);
    assert.ok(!g.ops.has(o.operator), `${key}: duplicate operator ${o.operator}`);
    g.ops.add(o.operator);
    groups.set(key, g);
  }
  for (const o of outcomes) assert.ok(o.id.includes(o.publisher.toLowerCase()), `${o.id} id names its publisher`);
});

test('BTRC July 2026 figures match the cited report', () => {
  const v = (m, op) => d().outcomes.find((o) => o.publisher === 'BTRC' && o.metric === m && o.operator === op).value;
  assert.equal(v('lte_dl_mbps', 'gp'), 8.2264);
  assert.equal(v('lte_dl_mbps', 'bl'), 8.607);
  assert.equal(v('lte_dl_mbps', 'robi'), 6.8477);
  assert.equal(v('drop_2g_pct', 'robi'), 0.2405);
  assert.equal(v('drop_volte_pct', 'bl'), 0.0732);
});

test('horizon events are anticipated, sourced, undated and never counted as facts', () => {
  const { events, holdings } = d();
  const hz = events.filter((e) => e.status === 'horizon');
  assert.ok(hz.length <= 3, 'at most three horizon items');
  for (const e of hz) {
    assert.ok(e.sources.length >= 1, `${e.id} needs a source`);
    assert.ok(!('date' in e), `${e.id} must not invent a date`);
    assert.ok(typeof e.expected === 'string' && e.expected, `${e.id} needs a coarse expected string`);
    assert.match(e.title, /^Anticipated/, `${e.id} worded as anticipated`);
    assert.ok(!holdings.some((h) => h.event === e.id), `${e.id} must not back a holding`);
  }
});

test('reference.json: ITU ranges contiguous and ascending; every row cites known sources', () => {
  const { reference, sources, bands } = d();
  const known = new Set(sources.map((s) => s.id));
  assert.deepEqual(reference.itu.map((r) => r.id), ['VLF', 'LF', 'MF', 'HF', 'VHF', 'UHF', 'SHF', 'EHF', 'THF']);
  for (let i = 0; i < reference.itu.length; i++) {
    const r = reference.itu[i];
    assert.ok(r.hiHz > r.loHz);
    if (i) assert.equal(r.loHz, reference.itu[i - 1].hiHz, `${r.id} not contiguous`);
  }
  assert.deepEqual(reference.generations.map((g) => g.id), ['2G', '3G', '4G', '5G', '6G']);
  const ids = new Set(bands.map((b) => b.id));
  for (const row of [...reference.itu, ...reference.generations]) {
    assert.ok(row.sources.length >= 1 && row.sources.every((s) => known.has(s)), `${row.id} sources`);
  }
  for (const g of reference.generations) for (const b of g.bands) assert.ok(ids.has(b), `${g.id} band ${b}`);
  const g6 = reference.generations.find((g) => g.id === '6G');
  assert.match(g6.description, /not standardised/);
  assert.match(g6.description, /2030/);
});

test('reference.json: 6G and 2G claims are backed by named sources', () => {
  const { reference } = d();
  const g = (id) => reference.generations.find((x) => x.id === id);
  assert.ok(g('6G').sources.includes('s-itu-m2160'), '6G 2030 timeframe cites ITU-R M.2160');
  assert.match(g('6G').description, /not standardised; expected around 2030/);
  assert.ok(g('2G').sources.includes('s-bdn-2012-renewal'), '2G licence claim cites the renewal source');
  assert.doesNotMatch(g('2G').description, /first licences/);
  for (const x of reference.generations) assert.ok(x.sources.length >= 2 || x.id === '3G', `${x.id} needs corroborating sources`);
});
