// How it works: one real incident from the generated data, traced through every engine stage,
// then the four-factor score and the stack the real tool was built with.
import { mountCascade } from '../../shared/cascade3d.js';
import { domainBadge, domainColor, esc, localTime, fixed, pct, lag } from '../ui.js';

export function render(el, db, ctx) {
  const w = db.walkthrough, th = db.meta.thresholds;
  const t0 = w.incident.start;
  const rel = (t) => { const d = t - t0; return `${d >= 0 ? '+' : '−'}${Math.abs(d)} s`; };
  const steps = [
    { title: '1 · Raw alarms', text: `Every alarm site ${w.site.id} (${w.site.vendor}) raised around this time, exactly as an export would list them. Each has a name, a time and the export's network-layer column.`,
      body: () => table(['Time', 'Alarm', 'Layer'], w.raw.map((a) => [`<span class="mono">${localTime(a.t)}</span>`, esc(a.name), `<span class="mono">${a.layer}</span>`])) },
    { title: '2 · Domains', text: 'Each alarm gets a domain. Name rules for POWER and NOISE come first and override the layer column; then the layer; then names learned earlier. NOISE (here a cabinet door opened during the site visit) is dropped from the analysis.',
      body: () => table(['Alarm', 'Domain', 'Decided by'], w.classified.map((a) => [a.domain === 'NOISE' ? `<s>${esc(a.name)}</s>` : esc(a.name), domainBadge(a.domain), a.domainSource.toLowerCase()])) },
    { title: '3 · Incident', text: `Alarms at the same site join one incident while each arrives within ${th.gapSec / 60} minutes of the previous one. A name repeating inside the incident is collapsed and counted (flap suppression).`,
      body: () => table(['Offset', 'Alarm', 'Repeats'], w.incident.alarms.map((a) => [`<span class="mono">${rel(a.t)}</span>`, `${esc(a.name)} ${domainBadge(a.domain)}`, a.repeats])) },
    { title: '4 · Choose the root', text: `Round 1 guesses the earliest alarm: ${w.rootRounds[0].root}, which was stamped a few seconds early here. Then every alarm name gets a root score from all incidents (how often it starts one), and each incident's root is re-picked by score. After ${w.rootRounds.at(-1).round} rounds this incident's root is ${w.rootRounds.at(-1).root}.`,
      body: () => table(['Alarm', 'Times root', 'Times child', 'Root score'], w.rootScores.map((s) => [`${esc(s.name)}${s.name === w.rootRounds.at(-1).root ? ' <b>← root</b>' : ''}`, s.root, s.child, pct(s.score)])) },
    { title: '5 · Cause tree', text: 'Each alarm hangs from the nearest earlier alarm that is more root-like, or from the root. Near-ties lean towards power, then transport and core, then radio.',
      body: () => `<div id="how-c3d"></div><div class="tree" style="margin-top:10px">${treeHtml(w.tree)}</div>`,
      mount: (box) => mountCascade(box, w.tree, { color: domainColor, label: `Cause tree of the traced incident at ${w.site.id}` }) },
    { title: '6 · Scored patterns', text: 'Across all incidents, every parent → child link this tree contains is scored on four factors and ranked. These are the rows you can Keep or Remove in the Pattern Validator.',
      body: () => table(['Link', 'Confidence', 'Lift', 'Lag', 'Breadth', 'Score'], w.patterns.map((p) => [`${esc(p.parent)} → ${esc(p.child)}`, fixed(p.wilson), fixed(p.liftFactor), fixed(p.lagFactor), fixed(p.breadthFactor), `<b>${fixed(p.score, 3)}</b>`])) },
  ];
  let i = 0, cascade = null;

  el.innerHTML = `
    <div class="view-head"><h2>How it works</h2><p>The engine learns cause and effect from the alarms alone, with no hand-written rules. Follow one incident through it.</p></div>
    <div class="card" style="margin-bottom:16px">
      <div class="steps-nav" id="nav">${steps.map((s, k) => `<button type="button" data-k="${k}">${esc(s.title)}</button>`).join('')}</div>
      <h3 id="st-title" style="color:var(--text-primary);font-size:1.05rem"></h3><p id="st-text" class="muted"></p>
      <div id="st-body"></div>
      <div style="display:flex;gap:8px;margin-top:12px"><button class="btn" id="prev">← Back</button><button class="btn primary" id="next">Next →</button></div>
    </div>
    <div class="card" style="margin-bottom:16px"><h3>The four-factor score</h3>
      <div class="factor-grid">
        <div class="factor"><b>Confidence</b>How often the child follows the parent (Wilson lower bound, so small samples are not over-trusted).<em>sinks one-off flukes</em></div>
        <div class="factor"><b>Lift</b>Is the child more likely after this parent than in any incident?<em>sinks a child that appears everywhere</em></div>
        <div class="factor"><b>Lag consistency</b>Is the delay from parent to child repeatable?<em>sinks coincidence</em></div>
        <div class="factor"><b>Breadth</b>How many different sites show the link?<em>sinks one-site quirks</em></div>
      </div>
      <div class="formula">score = confidence × lift factor × lag consistency × breadth   →   shown score = score × engineer weight</div>
      <p class="muted small">The factors multiply, so a link needs all four to be strong. The demo data hides one decoy for each factor, and each one ranks low.</p></div>
    <div class="grid g2">
      <div class="card"><h3>Built with (the real tool)</h3>
        <div class="stack-list"><span>Python</span><span>SQLite</span><span>Flask API</span><span>Plain HTML / JS dashboard</span><span>Scheduled pipeline runs</span><span>Rule-based Q&amp;A</span><span>Optional local language model (off by default)</span></div>
        <p class="muted small">Engine stages each read and write database tables; the dashboard and question box read the results.</p></div>
      <div class="card"><h3>This demo</h3>
        <p class="muted small" style="margin-top:0">A static showcase on invented data. The engine stages are re-implemented in Node, run once by a seeded generator, and their results saved as JSON that this page reads. The thresholds are the demo's own. Plain HTML, CSS and JavaScript, with charts drawn by hand in SVG. The 3D incident cascade uses three.js (one pinned, integrity-checked file) and falls back to a flat drawing if it cannot load. No tracking.</p></div>
    </div>`;

  const show = (k) => {
    i = Math.max(0, Math.min(steps.length - 1, k));
    el.querySelector('#st-title').textContent = steps[i].title;
    el.querySelector('#st-text').textContent = steps[i].text;
    cascade?.destroy(); cascade = null;
    el.querySelector('#st-body').innerHTML = steps[i].body();
    if (steps[i].mount) cascade = steps[i].mount(el.querySelector('#how-c3d'));
    el.querySelectorAll('#nav button').forEach((b, k2) => b.classList.toggle('on', k2 === i));
    el.querySelector('#prev').disabled = i === 0;
    el.querySelector('#next').disabled = i === steps.length - 1;
  };
  el.querySelector('#nav').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) show(+b.dataset.k); });
  el.querySelector('#prev').addEventListener('click', () => show(i - 1));
  el.querySelector('#next').addEventListener('click', () => show(i + 1));
  show(0);
  return () => cascade?.destroy();
}

function table(head, rows) {
  return `<div class="table-wrap"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function treeHtml(nodes) {
  const kids = (name) => nodes.filter((x) => x.parent === name);
  const walk = (node, depth) => `<div style="padding-left:${depth * 22}px">${depth ? '└ ' : ''}<b>${esc(node.name)}</b> ${domainBadge(node.domain)} <span class="muted">${node.tier}${depth ? ` · ${node.lagSec >= 0 ? '+' : ''}${lag(node.lagSec)}` : ''}</span></div>`
    + kids(node.name).map((k) => walk(k, depth + 1)).join('');
  return walk(nodes[0], 0);
}
