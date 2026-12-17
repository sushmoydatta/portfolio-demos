// Anomaly Radar: each alarm's count in each hour, against the same hour on every other day.
import { band, line } from '../../shared/svg.js';
import { esc, n, shortDate, acks, setAck, cardKey, domainBadge, chartWidths } from '../ui.js';

export function render(el, db, ctx) {
  const { cards, counts } = db.anomalies;
  const { thresholds: th, dates } = db.meta;
  const domainOf = new Map(db.meta.vocab.map((v) => [v.name, v.domain]));
  const names = Object.keys(counts).sort();
  const best = () => cards.filter((c) => c.severity === 'CRITICAL').sort((a, b) => b.sites - a.sites)[0] || cards[0];
  let sel = best();
  const f = { date: '', showAcked: true };
  const opt = (v, t, s) => `<option value="${esc(v)}"${s ? ' selected' : ''}>${esc(t)}</option>`;
  const W = chartWidths(el);
  const hh = (h) => `${String(h).padStart(2, '0')}:00`;

  el.innerHTML = `
    <div class="view-head"><div class="sweep-wrap" aria-hidden="true" style="width:40px;height:40px;margin:0;align-self:center"><div class="sweep"></div></div><h2>Anomaly Radar</h2>
      <p>For every alarm and hour of the day, the normal range is the min–max of that hour on all <i>other</i> days, so a spike can't hide inside its own baseline.
      <b>Breach</b> at ${th.breach}× the normal maximum, <b>critical</b> at ${th.critical}×. Alarms need at least ${th.minDays} other days and ${th.minTotal} occurrences to be judged.</p></div>
    <div class="controls">
      <label>Date <select id="r-date">${opt('', 'All dates', true)}${[...new Set(cards.map((c) => c.date))].sort().map((d) => opt(d, shortDate(d))).join('')}</select></label>
      <label><input type="checkbox" id="r-acked" checked> Show acknowledged</label>
    </div>
    <div class="cards" id="cards"></div>
    <div class="grid g2">
      <div class="card span2"><div class="card-head"><h3 id="band-title"></h3></div><div id="band"></div>
        <div class="legend"><span><i style="background:rgba(154,163,174,0.35)"></i>Normal range (other days)</span><span><i style="background:var(--series-1)"></i>Chosen day</span><span><i style="background:var(--status-critical);border-radius:50%"></i>Flagged hour</span></div></div>
      <div class="card span2"><div class="card-head"><h3>Occurrence trend</h3>
        <div class="controls" style="margin:0">
          <label>Alarm <select id="t-name">${names.map((x) => opt(x, x)).join('')}</select></label>
          <label>From <select id="t-from">${dates.map((d, i) => opt(i, shortDate(d), i === 0)).join('')}</select></label>
          <label>To <select id="t-to">${dates.map((d, i) => opt(i, shortDate(d), i === dates.length - 1)).join('')}</select></label>
        </div></div><div id="trend"></div></div>
    </div>`;

  const drawCards = () => {
    const ack = acks();
    const list = cards.filter((c) => (!f.date || c.date === f.date) && (f.showAcked || !ack.has(cardKey(c))));
    el.querySelector('#cards').innerHTML = list.length ? list.map((c) => {
      const k = cardKey(c), a = ack.has(k);
      return `<div class="acard ${c.severity === 'CRITICAL' ? 'critical' : ''} ${sel && cardKey(sel) === k ? 'sel' : ''} ${a ? 'acked' : ''}" data-k="${esc(k)}" tabindex="0" role="button" aria-label="${esc(`${c.severity} ${c.name} ${c.date} ${hh(c.hour)}`)}">
        <div class="sev">${c.severity === 'CRITICAL' ? '▲▲ CRITICAL' : '▲ BREACH'}</div>
        <div><b>${esc(c.name)}</b> ${domainBadge(domainOf.get(c.name) || 'OTHER')}</div>
        <div class="big">${c.ratio}× <span class="muted small">normal max</span></div>
        <div class="muted small">${shortDate(c.date)}, ${hh(c.hour)} · ${n(c.count)} alarms (normal max ${n(c.histMax)}) · ${c.sites === 1 ? '1 site: local burst' : `${n(c.sites)} sites`}</div>
        <button class="btn" data-ack style="margin-top:8px">${a ? 'Acknowledged ✓' : 'Acknowledge'}</button></div>`;
    }).join('') : '<p class="muted">No anomalies for this filter.</p>';
  };

  const drawBand = () => {
    if (!sel) { el.querySelector('#band-title').textContent = 'No anomalies'; return; }
    const byDate = counts[sel.name], others = Object.keys(byDate).filter((d) => d !== sel.date);
    const actual = byDate[sel.date] || new Array(24).fill(0);
    const min = [], max = [];
    for (let h = 0; h < 24; h++) { const v = others.map((d) => byDate[d][h]); min.push(Math.min(...v)); max.push(Math.max(...v)); }
    const flagged = new Set(cards.filter((c) => c.name === sel.name && c.date === sel.date).map((c) => c.hour));
    el.querySelector('#band-title').textContent = `${sel.name} on ${shortDate(sel.date)}, by hour, against its normal range`;
    el.querySelector('#band').innerHTML = band({ min, max, actual }, { labels: Array.from({ length: 24 }, (_, h) => hh(h)), width: W.full, height: 240, flag: (i) => flagged.has(i), label: 'Hourly count against normal range' });
  };

  const drawTrend = () => {
    const name = el.querySelector('#t-name').value;
    let from = +el.querySelector('#t-from').value, to = +el.querySelector('#t-to').value;
    if (from > to) [from, to] = [to, from];
    const ds = dates.slice(from, to + 1);
    const values = ds.map((d) => (counts[name][d] || []).reduce((s, x) => s + x, 0));
    el.querySelector('#trend').innerHTML = line([{ name, values, color: 'var(--series-1)' }], { width: W.full, labels: ds.map(shortDate), tickEvery: Math.ceil(ds.length / (W.full < 700 ? 5 : 10)), label: `Daily count of ${name}` });
  };

  const select = (k) => {
    sel = cards.find((c) => cardKey(c) === k) || sel;
    el.querySelector('#t-name').value = sel.name;
    drawCards(); drawBand(); drawTrend();
  };

  el.querySelector('#cards').addEventListener('click', (e) => {
    const card = e.target.closest('.acard');
    if (!card) return;
    if (e.target.closest('[data-ack]')) { setAck(card.dataset.k, !acks().has(card.dataset.k)); drawCards(); return; }
    select(card.dataset.k);
  });
  el.querySelector('#cards').addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('acard')) { e.preventDefault(); select(e.target.dataset.k); } });
  el.querySelector('#r-date').addEventListener('change', (e) => { f.date = e.target.value; drawCards(); });
  el.querySelector('#r-acked').addEventListener('change', (e) => { f.showAcked = e.target.checked; drawCards(); });
  ['#t-name', '#t-from', '#t-to'].forEach((s) => el.querySelector(s).addEventListener('change', drawTrend));
  if (sel) el.querySelector('#t-name').value = sel.name;
  drawCards(); drawBand(); drawTrend();
}
