// Alarm Root-Cause Engine — the dashboard. It only reads the engine's results from data/*.json
// (written by scripts/gen-alarm-rca.mjs), like the real dashboard read the engine's database.
import { createValidation } from './validation.js';
import * as overview from './views/overview.js';
import * as validator from './views/validator.js';
import * as radar from './views/radar.js';
import * as report from './views/report.js';
import * as ask from './views/ask.js';
import * as how from './views/how.js';
import * as backend from './views/backend.js';

const VIEWS = { overview, validator, radar, report, ask, how, backend };
const FILES = ['meta', 'overview', 'patterns', 'roots', 'anomalies', 'walkthrough', 'incidents'];
const el = document.getElementById('view');

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [route, query = ''] = h.split('?');
  return { route: VIEWS[route] ? route : 'overview', params: new URLSearchParams(query) };
}

async function main() {
  let db;
  try {
    const parts = await Promise.all(FILES.map((f) => fetch(`data/${f}.json`).then((r) => {
      if (!r.ok) throw new Error(`${f}.json: HTTP ${r.status}`);
      return r.json();
    })));
    db = Object.fromEntries(FILES.map((f, i) => [f, parts[i]]));
  } catch (e) {
    document.body.classList.add('booted');
    el.innerHTML = `<div class="card"><h2>Could not load the demo data</h2><p class="muted">${e.message}. If you opened the file directly, serve the folder over HTTP instead.</p></div>`;
    return;
  }
  db.patternById = new Map(db.patterns.map((p) => [p.id, p]));
  const ctx = {
    validation: createValidation({ step: db.meta.thresholds.keepStep, cap: db.meta.thresholds.keepCap }),
    go: (hash) => { location.hash = hash; },
  };

  const rounds = db.walkthrough.rootRounds.at(-1).round;
  document.getElementById('hud-status').innerHTML =
    `<span class="live">ENGINE</span> · ${rounds} ROUNDS · <em>CONVERGED</em> · ${db.meta.sites.length.toLocaleString('en-US')} SITES · ${db.meta.window.days} DAYS`;

  const startHere = document.getElementById('start-here');
  const SH_KEY = 'arca.starthere';
  let shHidden = false;
  try { shHidden = localStorage.getItem(SH_KEY) === 'hidden'; } catch { /* storage blocked: show it */ }
  startHere.hidden = shHidden;
  document.getElementById('sh-close').addEventListener('click', () => {
    startHere.hidden = true;
    try { localStorage.setItem(SH_KEY, 'hidden'); } catch { /* ignore */ }
  });

  let cleanup = null;
  const render = () => {
    const { route, params } = parseHash();
    if (cleanup) { try { cleanup(); } catch { /* a view's teardown must never block the next view */ } cleanup = null; }
    document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('active', a.dataset.route === route));
    el.innerHTML = '';
    const done = VIEWS[route].render(el, db, { ...ctx, params });
    if (typeof done === 'function') cleanup = done;
    if (document.activeElement && document.activeElement.closest('.tabs, .start-here')) el.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  };
  window.addEventListener('hashchange', render);
  render();
  requestAnimationFrame(() => document.body.classList.add('booted'));
}

main();
