// Overview: the command-centre hero (top root cause, a 3D incident cascade, the critical spike, the four score
// factors), then headline numbers and where the alarm load comes from.
import { bars, stacked, ring } from '../../shared/svg.js';
import { mountCascade } from '../../shared/cascade3d.js';
import { DOMAIN_ORDER, domainColor, domainBadge, n, pct, fixed, legend, shortDate, localTime, acks, cardKey, esc, chartWidths } from '../ui.js';

export function render(el, db, ctx) {
  const { overview: o, meta, patterns, anomalies } = db;
  const live = patterns.filter((p) => p.score > 0).map((p) => p.id);
  const c = ctx.validation.counts(live);
  const ack = acks();
  const open = anomalies.cards.filter((a) => !ack.has(cardKey(a))).length;
  const kpi = (v, l) => `<div class="kpi"><div class="v">${v}</div><div class="l">${l}</div></div>`;
  const domains = DOMAIN_ORDER.filter((d) => o.domainMix[d]);
  const W = chartWidths(el);
  const opt = (v, t, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(t)}</option>`;

  el.innerHTML = `
    <div class="view-head"><h2>Overview</h2>
      <p>${n(meta.sites.length)} invented Northwind Mobile sites, ${meta.window.days} days of alarms (${shortDate(meta.firstDate)} – ${shortDate(meta.lastDate)}, ${meta.window.tz}). Every number below comes from the engine's output.</p></div>
    ${hero(db)}
    <div class="kpis">
      ${kpi(n(o.kpis.rawAlarms), 'Alarms')}${kpi(n(o.kpis.incidents), 'Incidents')}${kpi(n(o.kpis.patterns), 'Patterns learned')}
      ${kpi(n(c.kept), 'Kept')}${kpi(n(c.removed), 'Removed')}${kpi(n(c.pending), 'Pending review')}
      ${kpi(n(open), `Open anomalies <span class="muted">(${o.kpis.criticalAnomalies} critical)</span>`)}
    </div>
    <div class="grid g2">
      <div class="card span2"><h3>Daily alarm volume by domain</h3>
        ${stacked(meta.dates.map(shortDate), domains.map((d) => ({ name: d, color: domainColor(d), values: o.dailyByDomain[d] })), { width: W.full, height: 260, tickEvery: W.full < 700 ? 7 : 2, label: 'Daily alarm volume by domain' })}
        ${legend(domains.map((d) => [d, domainColor(d)]))}</div>
      <div class="card"><h3>Load by hour of day (all days)</h3>
        ${bars(Array.from({ length: 24 }, (_, h) => ({ label: String(h).padStart(2, '0'), value: domains.reduce((s, d) => s + o.hourlyByDomain[d][h], 0) })), { width: W.half, label: 'Load by hour of day' })}</div>
      <div class="card"><h3>Domain mix (alarms)</h3>
        ${bars(domains.map((d) => ({ label: d, value: o.domainMix[d], color: domainColor(d) })).sort((a, b) => b.value - a.value), { width: W.half, horizontal: true, label: 'Domain mix' })}
        <p class="muted small">NOISE (door, licence and heartbeat alarms) is recognised by name and left out of the analysis.</p></div>
      <div class="card"><h3>Sites with incidents rooted in each domain</h3>
        ${bars(domains.filter((d) => d !== 'NOISE').map((d) => ({ label: d, value: o.sitesByRootDomain[d] || 0, color: domainColor(d) })).sort((a, b) => b.value - a.value), { width: W.half, horizontal: true, label: 'Sites by domain' })}</div>
      <div class="card"><div class="card-head"><h3>Top alarms</h3>
          <div class="controls" style="margin:0">
            <label>Domain <select id="ta-dom">${opt('', 'All', true)}${domains.map((d) => opt(d, d)).join('')}</select></label>
            <label>From <select id="ta-from">${meta.dates.map((d, i) => opt(i, shortDate(d), i === 0)).join('')}</select></label>
            <label>To <select id="ta-to">${meta.dates.map((d, i) => opt(i, shortDate(d), i === meta.dates.length - 1)).join('')}</select></label>
          </div></div>
        <div id="ta-chart"></div></div>
    </div>`;

  const drawTop = () => {
    const dom = el.querySelector('#ta-dom').value;
    let from = +el.querySelector('#ta-from').value, to = +el.querySelector('#ta-to').value;
    if (from > to) [from, to] = [to, from];
    const rows = o.alarms.filter((a) => !dom || a.domain === dom)
      .map((a) => ({ label: a.name, value: a.perDay.slice(from, to + 1).reduce((s, x) => s + x, 0), color: domainColor(a.domain) }))
      .filter((r) => r.value > 0).sort((a, b) => b.value - a.value).slice(0, 10);
    el.querySelector('#ta-chart').innerHTML = bars(rows, { width: W.half, horizontal: true, label: 'Top alarms' });
  };
  ['#ta-dom', '#ta-from', '#ta-to'].forEach((s) => el.querySelector(s).addEventListener('change', drawTop));
  drawTop();

  // 3D cascade of one example incident per confident root; the picker swaps it, Replay re-runs the boot.
  const box = el.querySelector('#c3d'), pick = el.querySelector('#inc-pick'), meta2 = el.querySelector('#inc-meta');
  let cascade = null;
  const mount = () => {
    cascade?.destroy();
    const inc = db.incidents[+pick.value];
    meta2.textContent = `${inc.site} · ${inc.vendor} · ${localTime(inc.start)} · ${inc.tree.length} alarms`;
    cascade = mountCascade(box, inc.tree, { color: domainColor, label: `Cause tree of the incident at ${inc.site} rooted in ${inc.root}`,
      onReady: (mode) => { el.querySelector('#c3d-title').textContent = mode === '3d' ? 'Incident cascade · 3D' : 'Incident cascade'; } });
  };
  pick.addEventListener('change', mount);
  el.querySelector('#replay').addEventListener('click', () => cascade?.replay());
  mount();
  return () => cascade?.destroy();
}

function hero(db) {
  const top = db.roots.confident[0];
  const chain = top.children.map((id) => db.patternById.get(id)).filter(Boolean);
  const crit = db.anomalies.cards.find((c) => c.severity === 'CRITICAL') || db.anomalies.cards[0];
  const best = [...db.patterns].sort((a, b) => b.score - a.score)[0];
  const gauge = (v, name, note, color = 'var(--holo-hud)') => `<div class="gauge card">${ring(v, { size: 52, color, label: `${name} ${pct(v)}` })}
    <div><span class="hud-label">${name}</span><span class="v">${fixed(v)}</span><small>${note}</small></div></div>`;
  return `
    <div class="hero holo-stage">
      <section class="card lean-l" aria-label="Top root cause">
        <span class="hud-label">Top root cause</span>
        <div class="hud-big">${esc(top.name)}</div>
        <div>${domainBadge(top.domain)}</div>
        <div class="score-row">${ring(top.rootScore, { size: 64, color: domainColor(top.domain), label: `root score ${pct(top.rootScore)}` })}
          <span class="muted small">Root score: it starts ${pct(top.rootScore)} of the incidents it appears in</span></div>
        <div class="hud-kv"><span>Incidents rooted</span><b>${n(top.incidents)}</b></div>
        <div class="hud-kv"><span>Sites</span><b>${n(top.sites)}</b></div>
        <div class="hud-kv"><span>Best pattern score</span><b>${fixed(top.score, 3)}</b></div>
        <ul class="chain" aria-label="Alarms that follow it">${chain.map((p) => `<li>${esc(p.child)}</li>`).join('')}</ul>
        <a class="go" href="#/validator?focus=top">Review in Pattern Validator →</a>
      </section>
      <section class="card hero-centre holo-glow-pulse" aria-label="Incident cascade">
        <div class="cascade-head"><span class="hud-label" id="c3d-title">Incident cascade</span>
          <span style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <label class="sr-only" for="inc-pick">Example incident</label>
            <select id="inc-pick">${db.incidents.map((x, i) => `<option value="${i}">${esc(x.root)} · ${esc(x.site)}</option>`).join('')}</select>
            <button type="button" class="btn" id="replay">↻ Replay</button></span></div>
        <div id="c3d"></div>
        <p class="cascade-note"><span class="hud-read" id="inc-meta"></span><br>Each light is one alarm: the root on top, the alarms it caused below, time running left to right. Drag to turn it.</p>
      </section>
      <section class="card lean-r" aria-label="Critical anomaly">
        <span class="hud-label">Anomaly radar</span>
        <div class="sweep-wrap" aria-hidden="true"><div class="sweep"></div><div class="blip"></div></div>
        <div class="alert"><b>${esc(crit.severity)} · ${crit.ratio}× NORMAL MAX</b><br>${esc(crit.name)}<br>
          <span class="mono">${shortDate(crit.date)} · ${String(crit.hour).padStart(2, '0')}:00</span> · ${n(crit.count)} alarms from ${n(crit.sites)} sites</div>
        <a class="go" href="#/radar?focus=critical">Open Anomaly Radar →</a>
      </section>
    </div>
    <div class="gauges" aria-label="Score factors of the top pattern: ${esc(best.parent)} to ${esc(best.child)}">
      ${gauge(best.wilson, 'Confidence', 'child follows parent')}
      ${gauge(best.liftFactor, 'Lift', 'more likely after this parent')}
      ${gauge(best.lagFactor, 'Lag consistency', `steady ${best.lagMedian} s delay`)}
      ${gauge(best.breadthFactor, 'Breadth', `seen at ${n(best.sites)} sites`)}
      ${gauge(best.score, 'Pattern score', `${esc(best.parent)} → ${esc(best.child)}`, domainColor(best.parentDomain))}
    </div>`;
}
