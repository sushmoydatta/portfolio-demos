# Spectrum Planner (Bangladesh) — design

Slug `spectrum-map`. Status: draft for owner approval, 2026-12-17.

## 1. Intent
A working spectrum planning tool for Bangladesh's four mobile operators (Grameenphone, Robi, Banglalink,
Teletalk), built on real public data with a source on every figure. It is "rebuilt and extended" from a
dashboard the owner built at work: the original showed who holds what; this one also answers what a planner
can build with it, what more would cost, and whether spectrum turns into service.

Readers: recruiters and hiring managers for RAN and telecom data roles (it must show real engineering
judgement), and an engineer at any of the operators who could use it for real.

## 2. Goals, non-goals, anti-goals
- Goals: every number traceable; holdings that reconcile to reported totals; planning answers (carrier fit,
  contiguity, aggregation, cost, rule checks); scenarios that never touch the verified baseline; usable offline;
  an operator can load its own data locally without uploading anything.
- Non-goals: a general quality-of-service comparator; forecasting auction outcomes; any map or network data.
- Anti-goals (failure even if it works): a guessed block position or figure shown as fact; sources blended
  into one "best operator" score; anything from the owner's employer beyond public records; claiming to be
  the original tool.

## 3. Constraints
- CLAUDE.md §1 rule 11: public names only via `spectrum-map/PUBLIC_NAMES.txt`; figures re-gathered from public
  sources, never copied from `notes/`; "rebuilt and extended" wording on the page and README.
- Static files, GitHub Pages, no server, no sign-in, no tracking; plain HTML/CSS/JS ES modules; external code
  only from pinned CDN versions (none planned). Data well under 2 MB.
- Positions: exact block edges only where public (owner choice (a)).

## 4. Approaches
- **Chosen: client-side tool.** The page loads a cited JSON dataset and computes everything in the browser,
  exactly as the original single-page tool did. Edits and scenarios recompute every view live.
- Rejected: generator-precomputed results (used by alarm-rca) — this tool's value is live recalculation of
  scenarios, which precomputing cannot give. Rejected: a framework or build step — breaks the repo's plain
  static rule and adds nothing.

## 5. Look: theme B, "Regulator's drawing sheet" (owner choice)
Light cream drafting paper with a faint grid, ink-navy hairlines and text, a drawing title block on each
screen (sheet name, sheet n / N), and a revision stamp (data "as of" date, revision letter, verified status).
Serif headings (IBM Plex Serif), Plex Sans body, Plex Mono for figures. Operator colours kept from the
original: Grameenphone blue-cyan, Robi red, Banglalink orange, Teletalk green — validated for contrast and
colour-blind separation on the paper surface; disputed spectrum is ink hatching, unassigned is blank paper,
"position not public" is a dashed outline. Print-friendly by nature. Shares nothing visual with alarm-rca.

## 6. Data (`spectrum-map/data/*.json`, hand-curated from public sources, validated by tests)
- `sources.json`: id, title, publisher, url, published date, accessed date.
- `bands.json`: band id (700…3500), 3GPP band, duplex FDD/TDD, uplink/downlink or TDD range, role
  (coverage / balanced / capacity / 5G), allowed LTE and NR channel widths.
- `operators.json`: name, ownership (with source), colour, subscribers as a dated series (BTRC monthly via press).
- `holdings.json`: operator, band, MHz, how acquired (event id), position `{ul,dl}` or `null` +
  `positionStatus: public | not-public`, confidence A (regulator/operator filing) / B (2+ agreeing reports) /
  C (single or wiki-derived) / D (derived remainder), sources[].
- `events.json`: dated auctions and allocations (MHz, price per MHz, total, bidders, unsold), plus "horizon"
  items (anticipated, clearly not facts) and "pending" items (e.g. the 21 Dec 2026 extended-900 auction).
- `rules.json`: auction caps, base and renewal prices per band with validity dates, licence expiry dates.
- `outcomes.json`: for the results view — metric (4G download, 2G/VoLTE call-drop, 5G download, video,
  availability), operator, value, unit, test period, publisher, method note, source.
- `discrepancies.json`: each conflict between sources, the sources on each side, and the current treatment.
- `meta.json`: dataset "as of" date, revision, change log.
Reconciliation (from the research pass): per-band holdings rebuilt from the auction chain sum exactly to
the reported totals 137.4 / 124 / 80 / 65.2 = 406.6 MHz. Two 900 MHz figures are derived remainders (D).

## 7. Screens
Original six, rebuilt:
1. **Overview** — KPIs (total MHz, subscribers, unassigned, disputed), operator cards, band snapshot,
   "what changed since last revision", upcoming events.
2. **Band plan** — each band on a true MHz axis; public positions drawn exactly; other holdings drawn as
   amount-only blocks inside a dashed "position not public" frame; hover for source; click to edit (edits are
   scenario edits, baseline is locked).
3. **Operator comparison** — totals, MHz per million subscribers, coverage (sub-1 GHz) vs capacity mix, and
   the new **Spectrum → results** panel: MHz per million subscribers beside delivered 4G download speed,
   call-drop rate and 5G speed, each metric drawn separately with its publisher, period and method; no
   combined score; missing data shown as missing.
4. **Timeline** — auctions and allocations since 2018, pending items, and a "Horizon" lane.
5. **Register** — every record as a searchable, sortable table with confidence and sources; export CSV/JSON.
6. **Reference** — bands in the context of the whole radio spectrum and 2G–6G generations.
Extensions (labelled "Extended" in the navigation):
7. **Carrier planner** — per operator and band: largest contiguous block (known where public, "if contiguous"
   where not), which LTE / NR carrier widths fit, aggregation combinations held (3GPP numbering), 5G readiness.
8. **Scenario studio** — one-click and custom scenarios (win N blocks in an auction, swap/restack blocks,
   renewal at proposed price): new totals, contiguity before/after, rule checks (caps, band width, overlaps)
   that fail visibly, cost at base or renewal price (per MHz and per MHz-pop with a sourced population
   figure). Banner "Modelled scenario — not real" while active; Reset to baseline.
9. **Sources & verification** — every source, the discrepancy list, method ("source → reconcile → flag, don't
   guess"), and an honest "Rebuilt and extended" panel: what the original had vs what is new.
Cross-cutting: presentation mode (edit-locked step-through, arrow keys, Esc); autosave of scenarios to
localStorage with save indicator, undo, unsaved-changes guard; JSON import with row-by-row validation report
(for an operator's own data, kept in the browser); shareable scenario link (scenario in the URL hash);
print-ready sheet; keyboard access throughout.

## 8. Calculations (pure functions in `spectrum-map/lib/`, unit-tested)
- totals and per-band sums; MHz per million subscribers (chosen subscriber month shown).
- contiguity: merge adjacent known blocks; largest contiguous run; for not-public holdings report
  "≤ amount, position not public".
- carrier fit: LTE {1.4, 3, 5, 10, 15, 20} MHz per FDD pair; NR widths per band (3GPP); TDD bands per range.
- aggregation: set of bands held → combinations listed with 3GPP numbers.
- rule checks: cap per auction, band capacity, block overlap, scenario touching baseline.
- cost: MHz × price per MHz; per MHz-pop = price ÷ (MHz × population).

## 9. Verification
- Data tests: every record has ≥ 1 source; per-operator band sums equal reported totals (or a matching
  discrepancy record); no band over-filled; public positions inside band ranges and non-overlapping; dates
  valid; every outcome has period + publisher; confidence D only where marked derived.
- Calculation tests for every function in §8, including scenarios that must fail a rule check.
- Screenshots at 1440 and 390 px of every screen and of presentation mode; no console errors.
- `npm test`, `node scripts/privacy-scan.mjs --all`.

## 10. Delivery
- Round 1: dataset + views 1–6 + Sources & verification. Owner review.
- Round 2: Carrier planner, Scenario studio, Spectrum → results, presentation mode, import/share/print.
  Owner review.
- Before going live: update with the 21 Dec 2026 extended-900 auction result and stamp the "as of" date;
  owner reviews the discrepancy list. Then commit, push on the owner's go-ahead, and add the portfolio
  card's `demo:` link.

## 11. Left to the builder
Exact layout within each sheet, chart details, file split inside `spectrum-map/`, and wording, within the
constraints above.
