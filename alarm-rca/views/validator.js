// Pattern Validator: learned mother → child cascades, with the four factors behind each score,
// and Keep / Remove / Restore / Undo so an engineer can confirm or reject what the engine learned.
import { ring } from '../../shared/svg.js';
import { displayScore } from '../validation.js';
import { DOMAIN_ORDER, domainBadge, domainColor, esc, n, pct, fixed, lag } from '../ui.js';

export function render(el, db, ctx) {
  const v = ctx.validation;
  const all = db.patterns.filter((p) => p.score > 0);
  const opened = new Set();
  const f = { dom: '', link: '', conf: 0, sites: 1, status: 'active', q: '' };
  let note = '';

  const rankList = () => all.filter((p) => v.status(p.id) !== 'removed').sort((a, b) => displayScore(b, v) - displayScore(a, v));
  const rankOf = (id) => rankList().findIndex((p) => p.id === id) + 1;
  const statusOk = (p) => {
    const s = v.status(p.id);
    return f.status === 'all' || (f.status === 'active' ? s !== 'removed' : s === f.status);
  };
  const visible = () => all.filter((p) => statusOk(p)
    && (!f.dom || p.parentDomain === f.dom || p.childDomain === f.dom)
    && (!f.link || p.linkType === f.link) && p.confidence >= f.conf && p.sites >= f.sites
    && (!f.q || `${p.parent} ${p.child}`.toLowerCase().includes(f.q.toLowerCase())));

  if (ctx.params.get('focus') === 'top') { const top = rankList()[0]; if (top) opened.add(top.parent); }
  const keepHint = ctx.params.get('hint') === 'keep';

  el.innerHTML = `
    <div class="view-head"><h2>Pattern Validator</h2>
      <p>Each card is a <b>mother</b> alarm and the <b>child</b> alarms the engine learned tend to follow it. A link's score multiplies four factors, so one weak factor sinks it.
      <b>Keep</b> adds ${db.meta.thresholds.keepStep} to its weight (up to ${db.meta.thresholds.keepCap}); <b>Remove</b> sets it to 0 and hides it. Shown score = score × weight.</p></div>
    ${keepHint ? '<div class="hint">Try it: press <b>Keep</b> on a link you agree with, or <b>Remove</b> on one you don\'t. The rank changes straight away, and the decision is logged below.</div>' : ''}
    <div class="controls">
      <label>Domain <select data-f="dom"><option value="">All</option>${DOMAIN_ORDER.filter((d) => d !== 'NOISE').map((d) => `<option>${d}</option>`).join('')}</select></label>
      <label>Link <select data-f="link"><option value="">All</option><option value="DIRECT">Direct</option><option value="ROOT_DESCENDANT">Root → descendant</option></select></label>
      <label>Min confidence <select data-f="conf"><option value="0">any</option><option value="0.25">25%</option><option value="0.5">50%</option><option value="0.75">75%</option></select></label>
      <label>Min sites <input type="number" data-f="sites" min="1" value="1" style="width:70px"></label>
      <label>Status <select data-f="status"><option value="active">Active</option><option value="pending">Pending</option><option value="kept">Kept</option><option value="removed">Removed (audit)</option><option value="all">All</option></select></label>
      <label><input type="search" data-f="q" placeholder="Search alarm name"></label>
    </div>
    <p id="note" class="small muted" aria-live="polite"></p>
    <div id="list"></div>
    <div class="card" style="margin-top:16px"><div class="card-head"><h3>Decision log</h3>
      <div style="display:flex;gap:8px"><button class="btn" id="undo">Undo last</button><button class="btn" id="reset">Reset demo</button></div></div>
      <div class="audit" id="audit"></div></div>`;

  const list = el.querySelector('#list');
  const draw = () => {
    const vis = visible();
    const groups = new Map();
    for (const p of vis) (groups.get(p.parent) || groups.set(p.parent, []).get(p.parent)).push(p);
    const ordered = [...groups.entries()].map(([parent, kids]) => {
      kids.sort((a, b) => displayScore(b, v) - displayScore(a, v));
      return { parent, kids, best: Math.max(...kids.map((k) => displayScore(k, v))) };
    }).sort((a, b) => b.best - a.best);
    list.innerHTML = ordered.length ? ordered.map((g) => {
      const sites = Math.max(...g.kids.map((k) => k.sites));
      return `<details class="cascade" data-parent="${esc(g.parent)}"${opened.has(g.parent) ? ' open' : ''}>
        <summary><span class="chev">▸</span>${ring(Math.min(g.best, 1), { color: domainColor(g.kids[0].parentDomain), label: 'best score' })}
          <span><span class="mother">${esc(g.parent)}</span> ${domainBadge(g.kids[0].parentDomain)}</span>
          <span class="meta">${g.kids.length} child link${g.kids.length > 1 ? 's' : ''} · up to ${n(sites)} sites</span></summary>
        ${g.kids.map((p) => {
          const s = v.status(p.id);
          return `<div class="child ${s}" data-id="${esc(p.id)}">
            ${ring(Math.min(displayScore(p, v), 1), { color: domainColor(p.childDomain), label: 'score' })}
            <div class="name">${esc(p.child)} ${domainBadge(p.childDomain)}
              <small>${p.linkType === 'DIRECT' ? 'direct' : 'root → descendant'} · rank #${s === 'removed' ? '–' : rankOf(p.id)} · weight ${fixed(v.weight(p.id), 1)} <span class="status ${s}">${s}</span></small></div>
            <div class="f keep-on-phone"><b>Confidence</b>${pct(p.confidence)}</div>
            <div class="f"><b>Lift</b>${fixed(p.lift)}×</div>
            <div class="f"><b>Typical lag</b>${lag(p.lagMedian)}</div>
            <div class="f"><b>Sites</b>${n(p.sites)}</div>
            <div class="f"><b>Incidents</b>${n(p.incidents)}</div>
            <div class="acts">${s === 'removed'
              ? `<button class="btn" data-act="restore">Restore</button>`
              : `<button class="btn keep" data-act="keep">Keep</button><button class="btn remove" data-act="remove">Remove</button>`}</div>
          </div>`;
        }).join('')}
      </details>`;
    }).join('') : '<p class="muted">No links match these filters.</p>';
    const log = v.log().slice(-50).reverse();
    el.querySelector('#audit').innerHTML = log.length
      ? log.map((e) => `<div><span class="mono">${e.at.slice(11, 19)}</span> · ${e.user} · <b>${e.action}</b> · ${esc(e.id.replace('|', ' · ').replace('>', ' → '))} · weight ${fixed(e.weightAfter, 1)}</div>`).join('')
      : '<div>No decisions yet. Keep or Remove a link above.</div>';
    el.querySelector('#undo').disabled = !v.canUndo();
    el.querySelector('#note').textContent = note;
  };

  list.addEventListener('toggle', (e) => {
    const d = e.target.closest('details');
    if (d) d.open ? opened.add(d.dataset.parent) : opened.delete(d.dataset.parent);
  }, true);
  list.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const id = b.closest('.child').dataset.id, p = db.patternById.get(id);
    const before = rankOf(id);
    v[b.dataset.act](id);
    const after = rankOf(id);
    note = b.dataset.act === 'remove' ? `Removed “${p.parent} → ${p.child}”: hidden from rankings, the report and answers. Find it under Status: Removed.`
      : `${b.dataset.act === 'keep' ? 'Kept' : 'Restored'} “${p.parent} → ${p.child}”: weight ${fixed(v.weight(id), 1)}, rank ${before ? `#${before} → ` : ''}#${after}.`;
    draw();
    el.querySelector(`.child[data-id="${CSS.escape(id)}"]`)?.classList.add('flash');
  });
  el.querySelector('.controls').addEventListener('input', (e) => {
    const k = e.target.dataset.f;
    if (!k) return;
    f[k] = k === 'conf' || k === 'sites' ? Number(e.target.value) || 0 : e.target.value;
    draw();
  });
  el.querySelector('#undo').addEventListener('click', () => { v.undo(); note = 'Undid the last decision.'; draw(); });
  el.querySelector('#reset').addEventListener('click', () => { v.reset(); note = 'All decisions cleared.'; draw(); });
  draw();
}
