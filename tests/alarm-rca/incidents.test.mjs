import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../../scripts/alarm-rca/engine/domain.mjs';
import { buildIncidents } from '../../scripts/alarm-rca/engine/incidents.mjs';
import { generated } from './fixture.mjs';

const A = (t, name, layer, site = 'NWM-ASH-0100') => ({ t, site, name, layer, cleared: null });

test('Cabinet Door Open is NOISE by name, whatever its layer', () => {
  const [c] = classify([A(0, 'Cabinet Door Open', 'RADIO')]);
  assert.equal(c.domain, 'NOISE'); assert.equal(c.domainSource, 'INTRINSIC');
});

test('AC Supply Lost is POWER by name even with an OSS layer', () => {
  assert.equal(classify([A(0, 'AC Supply Lost', 'OSS')])[0].domain, 'POWER');
});

test('layer decides the domain when no name rule applies', () => {
  const [c] = classify([A(0, 'Backhaul Link Down', 'TRANSPORT')]);
  assert.equal(c.domain, 'TRANSPORT'); assert.equal(c.domainSource, 'LAYER');
});

test('unknown layer falls back to knowledge learned earlier in the run', () => {
  const out = classify([A(0, 'Site Unreachable', 'RADIO'), A(5, 'Site Unreachable', undefined)]);
  assert.equal(out[1].domain, 'RADIO'); assert.equal(out[1].domainSource, 'KNOWLEDGE');
});

test('alarms 200 s apart form one incident; 300 s apart form two', () => {
  assert.equal(buildIncidents(classify([A(0, 'Site Unreachable', 'RADIO'), A(200, 'LTE Cell Out of Service', 'RADIO')])).length, 1);
  assert.equal(buildIncidents(classify([A(0, 'Site Unreachable', 'RADIO'), A(300, 'LTE Cell Out of Service', 'RADIO')])).length, 2);
});

test('gap is measured from the previous alarm, not the incident start', () => {
  const inc = buildIncidents(classify([0, 200, 400, 600].map((t, i) => A(t, `N${i}`, 'RADIO'))));
  assert.equal(inc.length, 1);
});

test('same name 10 times in an incident collapses to one entry with repeats 10', () => {
  const [inc] = buildIncidents(classify(Array.from({ length: 10 }, (_, i) => A(i * 5, 'Radio Unit Link Lost', 'RADIO'))));
  assert.equal(inc.alarms.length, 1); assert.equal(inc.alarms[0].repeats, 10);
});

test('signal 8: no incident in generated data contains a NOISE alarm', () => {
  const { incidents } = generated();
  for (const inc of incidents) for (const a of inc.alarms) assert.notEqual(a.domain, 'NOISE');
});

test('signal 7: flap site has an entry with repeats >= 6', () => {
  const { incidents, truth } = generated();
  assert.ok(incidents.some((i) => i.site === truth.flapSite && i.alarms.some((a) => a.name === 'Radio Unit Link Lost' && a.repeats >= 6)));
});
