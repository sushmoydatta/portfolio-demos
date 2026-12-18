# Spectrum Planner (spectrum-map) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `spectrum-map/`, a client-side spectrum planning tool for Bangladesh's four operators on real public, cited data, "rebuilt and extended" from the owner's original dashboard.

**Architecture:** Cited JSON dataset in `spectrum-map/data/` → pure calculation modules in `spectrum-map/lib/` (unit-tested in Node) → plain ES-module views in `spectrum-map/views/` rendered by a hash router in `spectrum-map/app.js`. Scenarios are overlays applied to a frozen baseline; the page recomputes every view live.

**Tech Stack:** HTML, CSS, vanilla JS ES modules, SVG drawn by hand; node:test; playwright-core screenshots; no CDN code.

**Spec:** `docs/superpowers/specs/2026-12-17-spectrum-map-design.md`

## Global Constraints
- CLAUDE.md §1 rule 11: public names only in `spectrum-map/`, `tests/spectrum-map/`, spectrum-map docs; every figure re-gathered from a public source, never copied from `notes/`; nothing from the employer beyond public records.
- Exact block positions only where public (owner choice (a)); otherwise `positionStatus: "not-public"`, drawn as a dashed frame.
- Page and README say "rebuilt and extended" and list original vs new; never "replica".
- Theme B "Regulator's drawing sheet": cream paper `#f4f1e8`, ink `#1f2a37`, IBM Plex Serif / Sans / Mono (Google Fonts link is the only external request); operator colours GP `#2a8fc4`, Robi `#c8372d`, Banglalink `#e08a1e`, Teletalk `#2f9a57`, each validated (task 5); disputed = ink hatching; unassigned = blank paper.
- No combined "best operator" score anywhere; each outcome metric shown with publisher, test period, method.
- Scenario banner text exactly: "Modelled scenario — not real". Baseline is never mutated.
- Static only; works from `/portfolio-demos/spectrum-map/`; relative URLs; data < 2 MB; no tracking.
- Commit only with owner approval; push only on the owner's explicit go-ahead; `privacy-scan --staged` before commit.

## Review Focus
- Imported JSON with a missing source, overlapping blocks or a band over-filled → import refused with a row-by-row report, page keeps the previous data.
- A shared scenario link that is truncated or edited by hand → ignored with a visible notice, baseline shown.
- Phone width 390 px: band plan and register scroll horizontally inside their sheet, page itself never scrolls sideways.
- localStorage blocked (private mode) → tool works, save indicator says "not saved (storage blocked)".
- Outcome metric missing for an operator (e.g. Teletalk in the July 2026 BTRC report) → shown as "no data", never 0.
Each line has its test in the owning task below.

---

### Task 1: Core dataset + integrity tests

**Files:** Create `spectrum-map/data/{meta,sources,bands,operators,holdings,events,rules,discrepancies}.json`, `tests/spectrum-map/data.test.mjs`, `tests/spectrum-map/load.mjs` (reads all JSON).

**Interfaces — Produces** (record shapes, exact keys):
- source `{id, title, publisher, url, published, accessed}`
- band `{id:"700"|"900"|"1800"|"2100"|"2300"|"2600"|"3500", band3gpp, duplex:"FDD"|"TDD", ul:[lo,hi]|null, dl:[lo,hi]|null, tdd:[lo,hi]|null, role, lteWidths:number[], nrWidths:number[]}`
- operator `{id:"gp"|"robi"|"bl"|"tt", name, colour, ownership:[{holder,pct,source}], subscribers:[{month:"YYYY-MM", millions, source}], reportedTotalMHz, reportedTotalSource}`
- holding `{id, operator, band, mhz, event, position:{ul:[lo,hi],dl:[lo,hi]}|{tdd:[lo,hi]}|null, positionStatus:"public"|"not-public", confidence:"A"|"B"|"C"|"D", derived:boolean, sources:string[], note?}` (non-operator holders use operator `"unassigned"` or `"disputed"`).
- event `{id, date:"YYYY-MM-DD", kind:"auction"|"allocation"|"renewal"|"launch", status:"done"|"pending"|"horizon", band, title, mhzByOperator:{}, pricePerMHz?, priceUnit?, totalPrice?, unsoldMHz?, sources}`
- rule `{id, kind:"cap"|"basePrice"|"renewalPrice"|"licenceExpiry", band, value, unit, validFrom?, validTo?, sources}`
- discrepancy `{id, topic, sideA:{claim,sources}, sideB:{claim,sources}, treatment}`
- meta `{asOf, revision, population:{value, year, source}, changes:[{date, text}]}`

- [ ] **Step 1: Research the remaining public facts** (append each to `notes/spectrum-research-log.md` with URL): 700 MHz auction block plan and GP / Teletalk block positions; extended-900 blocks 880–888.4 / 925–933.4; band 3GPP numbers and widths (3GPP TS 36.101 / 38.101-1 via public summaries); Bangladesh population from the 2022 census (BBS); latest BTRC subscriber month for all four operators.
- [ ] **Step 2: Write failing tests** in `data.test.mjs`:
  - `every record cites at least one known source` (holdings, events, rules, ownership, subscribers, discrepancies).
  - `per-operator band sums equal reported totals` → gp 137.4, robi 124, bl 80, tt 65.2 (tolerance 1e-9); 3500 pilot excluded via `event` kind "allocation" + `note:"pilot"` and a test that names it.
  - `no band over-filled` (sum of holdings incl. unassigned/disputed ≤ band width).
  - `public positions lie inside their band and never overlap`.
  - `confidence D only on derived holdings` and `derived holdings are bl/900 and tt/900`.
  - `dates are valid ISO and events sorted`; `pending event 2026-12-21 extended-900 exists`.
  - `discrepancies cover the six known conflicts` (2018 vs 2021 entry, 3500 pilot year, AONB 12 vs 20, renewal split, 463/57 vs 60, subscriber recency).
- [ ] **Step 3:** `npm test` → FAIL (files missing).
- [ ] **Step 4:** Write the JSON from the research log (values exactly as reconciled in the log; positions only where Step 1 found a public source).
- [ ] **Step 5:** `npm test` → PASS. `node scripts/privacy-scan.mjs --all` → nothing private.

### Task 2: Outcomes dataset (spectrum → results)

**Files:** Create `spectrum-map/data/outcomes.json`; extend `tests/spectrum-map/data.test.mjs`.
**Interfaces — Produces:** outcome `{id, metric:"lte_dl_mbps"|"drop_2g_pct"|"drop_volte_pct"|"nr_dl_mbps"|"all_dl_mbps", operator, value:number|null, unit, period, publisher:"BTRC"|"Opensignal"|"Ookla", method, sources}`.

- [ ] Step 1: Research: BTRC July 2026 QoS report figures (4G DL, 2G and VoLTE drop) per operator; Ookla H1 2026 medians; Opensignal Jan 2026 award headlines (quote numbers only where published).
- [ ] Step 2: Failing tests: `every outcome has period, publisher, method, source`; `missing metric is null, never 0` (tt lte_dl_mbps for BTRC July 2026 is null); `no metric mixes publishers within one id`.
- [ ] Step 3–5: FAIL → write JSON → PASS.

### Task 3: Calculations library

**Files:** Create `spectrum-map/lib/calc.js`; test `tests/spectrum-map/calc.test.mjs`.
**Interfaces — Produces:**
- `totals(holdings) → {byOperator:{[op]:MHz}, byBand:{[band]:{[op]:MHz}}}`
- `mhzPerMillionSubs(totalMHz, millions) → number`
- `coverageCapacity(holdings, bands) → {[op]:{coverage, capacity}}` (coverage = bands < 1 GHz)
- `contiguity(holdings, band) → {[op]:{largestKnown:number|null, amount:number, status:"known"|"not-public"}}`
- `carrierFit(mhz, band) → {lte:number[], nr:number[]}` (widths ≤ mhz from the band's lists)
- `aggregation(holdings, bands, op) → string[]` (e.g. `"B1+B3+B8+B41"`)
- `cost(mhz, pricePerMHz, population) → {total, perMHzPop}`

- [ ] Step 1: Failing tests with fixtures from the real dataset: gp total 137.4; gp coverage 17.4 / capacity 120; `carrierFit(15,"1800").lte` = [1.4,3,5,10,15]; `carrierFit(60,"3500").nr` max 60; contiguity of two adjacent public blocks merges; not-public holding returns status "not-public"; aggregation for gp lists B1,B3,B8,B28,B41.
- [ ] Step 2–4: FAIL → implement → PASS.

### Task 4: Scenarios, import validation, share links

**Files:** Create `spectrum-map/lib/scenario.js`, `spectrum-map/lib/importer.js`; tests `tests/spectrum-map/scenario.test.mjs`, `tests/spectrum-map/importer.test.mjs`.
**Interfaces — Produces:**
- `applyScenario(baseline, ops) → dataset` (ops: `{type:"win", band, operator, mhz, position?}`, `{type:"swap", band, a, b, mhz}`, `{type:"renew", band, operator, pricePerMHz}`; baseline deep-frozen, never mutated)
- `checkRules(dataset, rules, ops) → {ok:boolean, failures:[{rule, message}]}` (cap, band width, overlap)
- `validateDataset(json) → {ok, errors:[{row, field, message}]}`
- `encodeScenario(ops) → string`, `decodeScenario(str) → ops|null` (null on any malformed input)

- [ ] Step 1: Failing tests: `applyScenario leaves baseline deep-equal and frozen`; `win 15 MHz of 700 for robi fails the 10 MHz cap`; `win beyond band width fails`; `overlapping public blocks fail`; `validateDataset reports row and field for a holding with no source` (Review Focus 1); `decodeScenario of a truncated string returns null` (Review Focus 2); round-trip encode/decode.
- [ ] Step 2–4: FAIL → implement → PASS.

### Task 5: Drawing-sheet theme and palette check

**Files:** Create `spectrum-map/styles.css`; test `tests/spectrum-map/palette.test.mjs`.
- [ ] Step 1: Failing test: the four operator colours on `#f4f1e8` each reach ≥ 3:1 contrast and every adjacent pair is CVD-separable, using the dataviz validator (`node <dataviz>/scripts/validate_palette.js "<hexes>" --mode light --surface "#f4f1e8"` output parsed) or the same math as `tests/shared/contrast.test.mjs`. If a colour fails, snap to the nearest passing step and record it as a ledger ruling.
- [ ] Step 2–4: FAIL → write tokens/CSS (paper grid, hairlines, title block, revision stamp, hatching pattern, dashed "not public" frame, `@media print`) → PASS.

### Task 6: App shell

**Files:** Create `spectrum-map/index.html`, `spectrum-map/app.js`, `spectrum-map/ui.js` (escape, number formatting `fmtMHz`, source popover `sourceRef(ids, sources)`), `spectrum-map/views/` stubs.
**Interfaces — Produces:** `render(el, ctx)` per view where `ctx = {data, view /* baseline or scenario-applied */, scenario, setScenario(ops), sources, go(hash)}`; title block shows view name and "Sheet n / 9"; revision stamp shows `meta.asOf`, `meta.revision`.
- [ ] Step 1: Nav groups "Original" (1–6) and "Extended" (7–9); "← Portfolio" link; "Rebuilt and extended" badge; load all JSON with an error card on failure; storage helper that reports "not saved (storage blocked)" (Review Focus 4, unit-tested in `tests/spectrum-map/storage.test.mjs` with a throwing store).

### Task 7: Overview + Band plan views

**Files:** `spectrum-map/views/overview.js`, `spectrum-map/views/bandplan.js`.
- [ ] Overview: KPI strip (total MHz, subscribers with month, unassigned, disputed), operator cards, band snapshot, "changed since last revision" from `meta.changes`, next pending events.
- [ ] Band plan: per band a true-MHz axis; public positions drawn at their frequencies; not-public holdings as amount blocks in a dashed frame; hover/focus shows source popover; click opens edit-as-scenario. Inside a horizontally scrollable sheet at ≤ 900 px (Review Focus 3).

### Task 8: Operator comparison (+ Spectrum → results) + Timeline

**Files:** `spectrum-map/views/compare.js`, `spectrum-map/views/timeline.js`.
- [ ] Compare: totals bar, MHz per million subscribers, coverage/capacity split; Spectrum → results panel: one small chart per metric, each captioned publisher · period · method; null values render "no data" (Review Focus 5); no combined score.
- [ ] Timeline: done events by year, pending lane (21 Dec 2026), Horizon lane labelled "anticipated, not fact".

### Task 9: Register + Reference

**Files:** `spectrum-map/views/register.js`, `spectrum-map/views/reference.js`.
- [ ] Register: search, sort, filter by operator/band/confidence; source links; export CSV and JSON of the current view.
- [ ] Reference: whole radio spectrum strip (VLF → THz), generations 2G–6G → bands, live band-occupancy strip from the dataset.

### Task 10: Sources & verification + Round 1 checkpoint

**Files:** `spectrum-map/views/sources.js`, `spectrum-map/README.md` (problem, data, method, what it finds, stack, "rebuilt and extended" list, honest AI-assistant credit), `scripts/screenshots.mjs` (routes for spectrum-map; alarm-rca-only 3D passes run only for alarm-rca).
- [ ] Sources view: all sources, discrepancy table, method "source → reconcile → flag, don't guess", original-vs-new table.
- [ ] Verify: `npm test` all pass; `node scripts/screenshots.mjs spectrum-map` → OK, no console errors; look at every shot; `privacy-scan --all` clean.
- [ ] **Stop for owner review of Round 1.**

### Task 11: Carrier planner

**Files:** `spectrum-map/views/carrier.js`.
- [ ] Per operator × band: largest contiguous block (known / "if contiguous, position not public"), LTE and NR widths that fit, aggregation combos (3GPP), 5G readiness note (n78 not auctioned; Teletalk pilot only). Uses Task 3 functions only.

### Task 12: Scenario studio

**Files:** `spectrum-map/views/scenario.js`.
- [ ] Preset scenarios (extended-900: win 2 / 4 blocks per operator; 700 remaining 5 MHz; renewal at proposed prices) and custom ops; before/after totals, contiguity, rule-check failures listed in red ink, cost per MHz and per MHz-pop; banner "Modelled scenario — not real"; Reset to baseline; autosave + undo + unsaved-changes guard; share link via `encodeScenario` in the hash, bad links show a notice (Review Focus 2).

### Task 13: Presentation mode, import, print

**Files:** `spectrum-map/views/present.js`, import UI in `app.js`, print CSS.
- [ ] Presentation: edit-locked scripted steps across sheets, ←/→, Esc, larger type. Import: file picker → `validateDataset` → report table; on failure keep current data (Review Focus 1). Print: each sheet prints on one page with title block and stamp.
- [ ] Verify: full `npm test`; screenshots incl. presentation and a scenario; `privacy-scan --all`. **Stop for owner review of Round 2.**

### Task 14: Go-live update (after 21 Dec 2026)

- [ ] Record the extended-900 auction result (sources), update holdings/events/meta (`asOf`, revision, change log); tests green; owner reviews the discrepancy list; commit on approval; push on go-ahead; add `demo:` link on the portfolio card.
