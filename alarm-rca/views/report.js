// Root-cause report: CONFIDENT roots and UNCERTAIN (weak-root) cascades, ranked by score × weight
// with removed links left out; plus the roots of incidents on the latest day, downloadable as CSV.
import { displayScore } from '../validation.js';
import { toCsv } from '../csv.js';
import { domainBadge, esc, n, pct, fixed, localTime, shortDate } from '../ui.js';

export function render(el, db, ctx) {
  const v = ctx.validation;
  const th = db.meta.thresholds;
  const rows = (list) => list.map((r) => {
    const kids = r.children.map((id) => db.patternById.get(id)).filter((p) => p && v.status(p.id) !== 'removed')
      .map((p) => ({ p, s: displayScore(p, v) })).sort((a, b) => b.s - a.s);
    return { ...r, kids, shown: kids.length ? kids[0].s : 0 };
  }).filter((r) => r.kids.length).sort((a, b) => b.shown - a.shown);
  const block = (list) => list.map((r) => `<div class="root-row">
      <div><b>${esc(r.name)}</b> ${domainBadge(r.domain)}</div>
      <div><span class="muted small">score</span><br>${fixed(r.shown, 3)}</div>
      <div><span class="muted small">root-ness</span><br>${pct(r.rootScore)}</div>
      <div><span class="muted small">incidents</span><br>${n(r.incidents)}</div>
      <div><span class="muted small">sites</span><br>${n(r.sites)}</div>
      <div class="kids">${r.kids.slice(0, 6).map(({ p, s }) => `${esc(p.child)} <span class="mono">${fixed(s, 3)}</span>`).join(' · ')}${r.kids.length > 6 ? ` · +${r.kids.length - 6} more` : ''}</div>
    </div>`).join('') || '<p class="muted">None.</p>';
  const confident = rows(db.roots.confident), uncertain = rows(db.roots.uncertain);
  const active = db.roots.active;

  el.innerHTML = `
    <div class="view-head"><h2>Root-cause report</h2>
      <p><b>Confident</b>: the alarm is a root in at least ${pct(th.confidentRootScore)} of the incidents it appears in, and at least one child link scores ${th.confidentChildScore} or more.
      <b>Uncertain</b>: a weak root; the real cause may sit outside this data. Scores include engineers' Keep weights, and removed links are left out.</p></div>
    <div class="card" style="margin-bottom:16px"><h3>Confident roots</h3>${block(confident)}</div>
    <div class="card" style="margin-bottom:16px"><h3>Uncertain cascades</h3>${block(uncertain)}</div>
    <div class="card"><div class="card-head"><h3>Active roots on ${shortDate(db.meta.lastDate)} (latest day) · ${n(active.length)} incidents</h3>
      <button class="btn primary" id="csv">Download CSV</button></div>
      <div class="table-wrap"><table><thead><tr><th>Start (${db.meta.window.tz})</th><th>Site</th><th>Region</th><th>Vendor</th><th>Root</th><th>Dependents</th></tr></thead>
      <tbody>${active.slice(0, 40).map((a) => `<tr><td class="mono">${localTime(a.start)}</td><td class="mono">${esc(a.site)}</td><td>${esc(a.region)}</td><td>${esc(a.vendor)}</td>
        <td>${esc(a.root)} ${domainBadge(a.rootDomain)}</td><td>${esc(a.dependents.join(', '))}</td></tr>`).join('')}</tbody></table></div>
      ${active.length > 40 ? `<p class="muted small">Showing 40 of ${n(active.length)}; the CSV has all of them.</p>` : ''}</div>`;

  el.querySelector('#csv').addEventListener('click', () => {
    const csv = toCsv(active.map((a) => ({ ...a, start: localTime(a.start) })), ['start', 'site', 'region', 'vendor', 'root', 'rootDomain', 'dependents']);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `active-roots-${db.meta.lastDate}.csv` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
}
