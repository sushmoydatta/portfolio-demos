# alarm-rca — design

Status: approved by owner · 2026-12-17 · Title: **Alarm Root-Cause Engine**

## 1. Intent

A clickable showcase of the owner's multi-domain alarm root-cause tool, for recruiters and hiring
managers in telecom RAN operations and telecom data analysis. Viewers should come away knowing
**what the tool did, how its method works, and what it was built with**, using invented data from
Northwind Mobile (Valdoria). It is served at
`https://sushmoydatta.github.io/portfolio-demos/alarm-rca/`.

## 2. Goals, non-goals, anti-goals

**Goals**
- Show the real tool's features: Overview, Pattern Validator (Keep / Remove / Restore / Undo), Anomaly
  Radar, root-cause report, and the question box (labelled as a demo).
- Make the method visible: a step-by-step walkthrough of one traced incident, from raw alarms to a scored
  pattern, plus a short explanation of the four-factor score.
- Name the real stack in a "Built with" panel.
- Instant first view; usable on a phone (390 px) and a laptop (1440 px).

**Non-goals**
- Re-running the engine in the browser.
- Any feature the real tool did not have (no power-backup view, no global alert banner, no feedback into
  root scoring, no noise-reduction funnel).
- An AI language model behind the question box.

**Anti-goals (failure even if it works)**
- Anything real leaking: names, alarm strings, figures, thresholds, layout copied from screenshots.
- Claiming more than the owner built, or hiding that it was built with AI coding assistants.
- A page that looks empty or confusing in the first 30 seconds.

## 3. Constraints

- CLAUDE.md privacy rules. In particular, every threshold differs from the real tool's (§7).
- Static files only: GitHub Pages under the `/portfolio-demos/` sub-path, so relative URLs only and
  exact-case file names. No server, no sign-in, no tracking, works offline after load.
- No external scripts or fonts (system font stack); charts are hand-drawn SVG.
- Data under 2 MB in total.

## 4. Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| A | Generator runs the method in Node and writes result JSON; page displays it | Instant, simple, mirrors the real engine → tables → dashboard split; no live recompute | **Chosen by owner** |
| B | Ship raw alarms; engine runs in the browser at load | Live recompute, but heavier and not what the tool's dashboard did | Rejected: adds cost without serving the showcase goal |
| C | Precomputed view, then engine reruns in background | Two copies of the logic that can drift apart | Rejected |

The owner made A the rule for **every** demo (CLAUDE.md §3).

## 5. Architecture

```
scripts/gen-alarm-rca.mjs          entry: seed → invent world → run engine → write JSON
scripts/alarm-rca/world.mjs        sites, alarm vocabulary, planted scenarios (seeded RNG)
scripts/alarm-rca/engine/*.mjs     domain, incidents, rootScore, tiering, patterns, anomaly, report
        │                          (pure functions; the "backend" of the showcase)
        ▼
alarm-rca/data/*.json              the "database"
        ▼
alarm-rca/index.html + app.js      the "dashboard": reads JSON, renders views, handles interactions
alarm-rca/qa.js                    question box: intent → name resolution → lookup → template
tests/alarm-rca/*.test.mjs         node --test: every planted signal found; data shape; size budget
```

Engine stages are pure functions taking and returning plain arrays, so the tests call them directly.

## 6. The invented world

- 7 Valdoria regions, about 240 sites (`NWM-ASH-0412` style), each with Vendor A, B or C.
- About 4 weeks of alarms in a fixed, arbitrary window; times shown in UTC+05:00.
- About 25–35k raw alarms, so the data stays well under 2 MB.
- Every alarm has a name, a site, a time, a `layer` field (RADIO, TRANSPORT, CORE, POWER, PERF, OSS)
  standing in for the network-type column, and a clear time.
- Invented neutral alarm vocabulary, e.g. POWER: *AC Supply Lost, Battery Reserve Low, Rectifier Module
  Fault*; TRANSPORT: *Backhaul Link Down, Microwave Path Degraded, Clock Sync Lost*; RADIO: *Site
  Unreachable, LTE Cell Out of Service, NR Cell Out of Service, Radio Unit Link Lost*; CORE: *Control
  Association Lost*; PERF: *Throughput Degraded, Counter Collection Gap*; NOISE: *Cabinet Door Open,
  Software Licence Notice*.

## 7. Method (runs in the generator)

1. **Domain resolution** in priority order: name rules for POWER and NOISE (override everything) → the
   `layer` field → a learned name→domain table → substring fallback. NOISE alarms leave the pipeline.
2. **Incidents:** per site, an alarm within **4 minutes** of that site's previous alarm joins the open
   incident; otherwise a new one starts. Repeats of the same name inside an incident collapse into one
   entry with a repeat count (flap suppression).
3. **Root scoring, iterative:** round 1 takes the earliest alarm as root. Then each alarm name's
   `root_score = times root / (times root + times child)`, roots are re-picked by score (time breaks ties),
   repeated until stable.
4. **Tiering:** mother = root; every other alarm hangs from the nearest earlier alarm with a higher score.
   Tiers ROOT / SECONDARY / AUXILIARY. Domain tie-break POWER < TRANSPORT/CORE < RADIO for near-ties only.
5. **Pattern learning** for each parent→child pair (direct and root→descendant links):
   `score = Wilson lower bound of confidence × lift factor × lag consistency × site breadth`.
   Lift factor `1 − 1/lift` (0 when lift ≤ 1); lag consistency from the spread of A→B delays relative to
   their median; breadth `1 − e^(−sites/k)`. One weak factor sinks the score.
6. **Report:** CONFIDENT roots and UNCERTAIN chains, by displayed score.
7. **Anomaly Radar:** alarm counts per name per hour of day per date. The baseline for (name, hour) is the
   min/max over every *other* day. **Breach ≥ 2.5×** the historical max, **critical ≥ 4×**. Guards: at least
   **7** baseline days and **30** total occurrences.
8. **Validation (in the page):** Keep raises a pattern's weight by **0.2**, capped at **1.6**; Remove sets it
   to 0 and hides the pattern; Restore and Undo. Shown score = score × weight. Every decision goes into an
   on-page audit list as `eng.demo`, saved in localStorage, with a "Reset demo" button.

(The bold values are the demo's own; the real tool's thresholds stay private.)

## 8. Planted signals → expected result (each one has a test)

| # | Planted | The method must show |
|---|---|---|
| 1 | AC Supply Lost → Battery Reserve Low → Site Unreachable → LTE/NR Cell OOS, many sites, steady lags | Top CONFIDENT root; POWER mother, RADIO children (cross-domain) |
| 2 | Backhaul Link Down → Site Unreachable / Cell OOS, many sites | CONFIDENT root, TRANSPORT → RADIO |
| 3 | Clock Sync Lost → Throughput Degraded, fewer sites | Mid-ranked, lower than #1 and #2 |
| 4 | Counter Collection Gap sprinkled at random everywhere | High confidence but lift factor near 0 → ranked low |
| 5 | A pair that co-occurs with random delays | Lag consistency low → ranked low |
| 6 | A pair repeated often at one site only | Breadth low → ranked low or UNCERTAIN |
| 7 | One alarm flapping many times inside incidents | Collapsed to one entry with a repeat count |
| 8 | Floods of Cabinet Door Open / Licence Notice | Classified NOISE, absent from incidents |
| 9 | A child that sometimes arrives seconds before its parent | Round 1 picks wrongly; iteration corrects the root |
| 10 | Spike ≥ 4× hourly max on one day | CRITICAL anomaly |
| 11 | Spike ≈ 3× on another day | Breach (not critical) |
| 12 | Near-miss ≈ 2× | No anomaly |

## 9. Data files (`alarm-rca/data/`)

- `meta.json`: window, time zone, regions, sites (id, region, vendor), vocabulary (name, domain), counts
  per stage, generator seed and version.
- `overview.json`: KPIs, sites by domain, daily volume, hourly load, top alarms per domain and per day.
- `patterns.json`: parent→child pairs with confidence, Wilson bound, lift, lag median and spread, sites,
  incidents, link type, the four factors, score and status.
- `roots.json`: per alarm name, root score and counts; the report's CONFIDENT and UNCERTAIN lists; the
  "active roots" list behind the CSV download.
- `anomalies.json`: spike cards plus, for every alarm, hourly counts per day so the band chart and trend
  view can draw any alarm and date.
- `walkthrough.json`: one traced incident at every stage (raw → domains → incident → root rounds → tree →
  patterns it feeds).

## 10. Screens

One page, hash routes (`#/overview`, `#/validator`, `#/radar`, `#/report`, `#/ask`, `#/how`), a top bar
with the demo name, a "Demo · invented data" badge and a link back to the portfolio.

- **Start-here strip** on first visit (dismissible): three numbered steps, each one plain sentence →
  ① the top root and its chain ② Keep/Remove re-ranks it ③ a critical spike on the radar.
- **Overview:** KPI tiles, sites by domain, daily volume, hourly load, top alarms (domain and date
  filters), domain mix.
- **Pattern Validator:** collapsible mother → child cascades, each with confidence, lift, lag, sites,
  incidents, a score ring and a domain badge; Keep / Remove; filters (domain, link type, confidence
  range, minimum sites, status, search); "removed" audit filter with Restore; Undo; audit list.
- **Anomaly Radar:** spike cards (severity, multiple of the max), chart of the chosen day against the
  historical min–max band, acknowledge, date picker, occurrence trend for any alarm and date range.
- **Report:** CONFIDENT roots and UNCERTAIN chains as in the real text report; active roots with a CSV
  download generated in the page.
- **Ask (demo):** input plus clickable example questions. Intents: why is X a root, children of X,
  parent of X, score breakdown, is it validated, top roots, anomaly status, alarm stats, help. Name
  resolution exact → alias → fuzzy token set, with "Did you mean…?" Time words ("today", "last 5 days")
  resolve against the last date in the data. Answers come from the JSON, with the numbers shown as evidence.
- **How it works:** the traced-incident walkthrough (one stage per step, next/back), the four-factor
  diagram drawn fresh, and the **Built with** panel: Python, SQLite, Flask, plain HTML/JS dashboard,
  scheduled pipeline runs, deterministic Q&A with an optional local language model (off by default).
  Plus a one-line note that this demo is a static showcase in JavaScript on invented data.

Layout on a phone: tabs become a scrolling top menu; cards stack in one column; tables scroll sideways.

## 11. Verification

- `node --test tests/alarm-rca`: all 12 planted signals; generator output is identical for the same
  seed; data under 2 MB; no NOISE alarm inside an incident.
- Headless browser screenshots at 1440 px and 390 px of every view; no console errors. Served from a
  local static server under `/portfolio-demos/` to prove the sub-path works.
- `node scripts/privacy-scan.mjs --all`.

## 12. Left to the builder

Colours and visual style (one calm dark theme with domain colours used consistently, set up as shared
tokens in `shared/` for later demos); exact numbers of sites and alarms within the budget; the lag
consistency and breadth constants; chart details; wording of help text.

## 13. Open for the owner

- ~~Demo title~~ decided: "Alarm Root-Cause Engine".
- How the README may describe the real tool's scale in words (needed only for the case-study blurb).
