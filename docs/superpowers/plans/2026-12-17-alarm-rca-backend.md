# Alarm RCA — Backend architecture view Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Backend" tab with a clickable diagram of the real tool's backend, then publish the demo to GitHub Pages.

**Architecture:** Pure-data module `alarm-rca/architecture.js` (bands → stages with does/reads/writes/safe text) consumed by view `alarm-rca/views/backend.js`, which draws stages as `<button>`s in a CSS-grid flow with CSS connectors and a detail panel. No generator change.

**Tech Stack:** plain ES modules, CSS, node:test, playwright-core screenshots.

**Spec:** `docs/superpowers/specs/2026-12-17-alarm-rca-backend-design.md`

## Global Constraints
- No module, file or table names, timings or thresholds from `notes/`; stores have plain descriptive names; timings in words.
- Only parts the real tool had. Generic tech names only (Python, SQLite, Flask, OS task scheduler).
- Holo Glass tokens (`--holo-*`), mono uppercase HUD labels, motion only inside `prefers-reduced-motion: no-preference`.
- Push only `main` to `origin`; never `--no-verify`; `privacy-scan --staged` before commit.

## Review Focus
- Keyboard: Tab reaches every stage button, Enter/Space selects it, detail panel updates (aria-live).
- Phone 390 px: no horizontal overflow; stages stack vertically.
- Re-entering the tab (hash change away and back) renders cleanly with the first stage selected.
- `#/backend?stage=<id>` with an unknown id falls back to the first stage.
- Long store names wrap inside the stage card.

---

### Task 1: Architecture content + Backend view

**Files:**
- Create: `alarm-rca/architecture.js`, `alarm-rca/views/backend.js`, `tests/alarm-rca/architecture.test.mjs`
- Modify: `alarm-rca/app.js` (VIEWS), `alarm-rca/index.html` (tab between How it works and Ask… placed after Report: order Overview, Validator, Radar, Report, Ask, How it works, Backend), `alarm-rca/styles.css`

**Interfaces:**
- Produces: `export const BANDS: {id, title, kicker, stages: {id, name, tech, does, reads, writes, safe}[]}[]`; `export const STAGES` (flat list); `export function findStage(id) → stage` (first stage when unknown).
- View: `render(el, db, ctx)` reads `ctx.params.get('stage')`.

- [ ] Step 1: Write failing tests: BANDS has ids `runner`, `engine`, `serving`; engine band has 8 stages in order intake, domains, classify, incidents, roots, tiers, patterns, report (+ `dashtables` as 9th, additive); every stage has non-empty does/reads/writes/safe; stage ids unique; `findStage('nope')` returns STAGES[0]; no stage text contains a digit followed by `s`/`min` or a `.py`/`_` identifier (privacy guard).
- [ ] Step 2: `npm test` → FAIL (module missing).
- [ ] Step 3: Implement `architecture.js`.
- [ ] Step 4: `npm test` → PASS.
- [ ] Step 5: Implement view + tab + route + CSS.

### Task 2: Verify, document, publish

**Files:** Modify `scripts/screenshots.mjs` (add `['backend', '#/backend?stage=incidents']`), `alarm-rca/README.md` (Screens: Backend tab).

- [ ] Step 1: `node scripts/screenshots.mjs alarm-rca` → OK, 16 shots, no console errors; look at backend-1440/390.
- [ ] Step 2: `npm test` → all pass; `node scripts/privacy-scan.mjs --all` → nothing private.
- [ ] Step 3: Commit (hooks run scan), `git push -u origin main`.
- [ ] Step 4: Check `https://sushmoydatta.github.io/portfolio-demos/alarm-rca/` (404 until owner enables Pages).
