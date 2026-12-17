# Alarm Root-Cause Engine — Backend architecture view (short design)

## Intent
Recruiters should see how the real tool's backend was engineered, not only its results: the staged
pipeline, what each stage stores, and how the scheduled runs stay safe. Then the demo goes live on
GitHub Pages so the portfolio's "root cause" project card opens it.

## Approaches
- **A · Architecture diagram (chosen by the owner).** Interactive pipeline diagram; click a stage to read
  what it does, what it reads and writes, and how it stays safe to re-run.
- B · Diagram plus a simulated "run cycle" animation with this demo's counts. Not chosen.

## Design
- New HUD tab **Backend** (`#/backend`), between How it works and the Ask box. View module
  `alarm-rca/views/backend.js`; static descriptive content lives in that module (it is a description of
  the architecture, not engine output, so no generator change).
- **Diagram:** SVG in the Holo style. Three bands:
  1. *Scheduled runner* wrapping the pipeline: fixed interval, lock against overlapping runs, skips files
     still being written, flags files that never get picked up, writes a cycle log that the status
     endpoint reads.
  2. *Engine pipeline*, eight stages in order: file intake → domain knowledge → classify →
     incident builder → root scorer → cause-tree tiering → pattern learner → report; plus the additive
     dashboard tables (validation audit, anomaly events). Each stage shows the store it writes.
  3. *Serving*: web API → dashboard (Overview, Pattern Validator, Anomaly Radar) and the Q&A engine
     (deterministic, read-only queries; optional local language model, off by default).
- Desktop: horizontal flow, wrapped to two rows. Phone (≤ 900 px): vertical list of the same stages.
- **Stage detail panel:** does / reads / writes / safe-to-re-run. Stages are real `<button>`s
  (keyboard, focus ring); first stage selected on load.
- Only parts the real tool had. Generic tech names (Python, SQLite, Flask, OS task scheduler).
- **Privacy:** no module, file or table names and no timings or thresholds from the notes; stores get
  plain descriptive names, timings are described in words.

## Verification
- Test: every stage has does/reads/writes/safe text; stage ids unique; route renders.
- Screenshots of the Backend tab at 1440 and 390 px; no console errors.
- `npm test`, `node scripts/privacy-scan.mjs --all`.

## Publish
- Commit, then push `main` to `origin` (owner has asked to publish).
- GitHub Pages must be switched on once in the repo settings (Pages → Deploy from branch → `main`,
  folder `/ (root)`); the owner does this, or confirms it is on.
- Live URL: `https://sushmoydatta.github.io/portfolio-demos/alarm-rca/`. The portfolio card (separate
  repo) should link there; this session does not edit that repo.
