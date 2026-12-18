# portfolio-demos — instructions for Claude

This repository is **public**. It holds short, clickable demo versions of the owner's work tools,
for recruiters to open from the owner's portfolio site. Every rule below exists to keep the owner's
employer data out of it. When a rule and a request conflict, stop and ask the owner.

Target reader of the demos: recruiters and hiring managers for **telecom RAN operations and telecom
data analysis** roles. Data analysis and dashboard building are the added advantage being shown.

---

## 1. Privacy rules (hard — never bend these)

1. **Nothing real leaves `notes/`.** `notes/` is private (git-ignored) and describes real work. Read it
   to understand *what a tool did and how*. Never copy its text, names, numbers, file names, field
   values, alarm or command strings, usernames, IP addresses or screenshots into any other file.
   Paraphrase methods in your own words, using the invented world in §2.
2. **No real names anywhere outside `notes/`:** no employer, operator, regulator, vendor, supplier,
   customer, person, site, region, product or project name from the owner's working life. The list
   of forbidden terms is `notes/PRIVATE_TERMS.txt`; it is not exhaustive. If a word feels real, it is.
3. **No real figures.** Volumes, counts, dates, durations, thresholds, prices and percentages from the
   notes stay in the notes. Generated data uses its own scale. Case-study text may describe scale only
   in words the owner approves.
4. **All demo data is invented by a generator script in this repo** (`scripts/gen-<demo>.mjs`),
   seeded and deterministic. Never load, convert, sample, anonymise or "scramble" a real file —
   scrambled real data is still real data.
5. **Do not read outside this folder**, except source code (not data) in the reference folders listed
   in `notes/REFERENCES.md`, read-only, for ideas. Rewrite anything you take; never copy files over.
   A guard hook (`.claude/hooks/guard.mjs`) blocks the private paths; if it blocks you, do not try
   another route — ask the owner.
6. **Network identifiers:** IP addresses only from the documentation ranges `192.0.2.0/24`,
   `198.51.100.0/24`, `203.0.113.0/24`. Email addresses only `@example.com` / `@example.org`.
   Usernames are role-style and obviously fake (`noc.shift2`, `eng.field07`, `auto.agent`).
7. **No office files in git** (`.xlsx .xls .xlsm .csv`-from-outside `.docx .pptx .pdf .db .sqlite`,
   archives). Generated data is JSON (or CSV written by a generator) under `<demo>/data/`.
8. **Images:** only screenshots of *these demos* or drawings made here. Never commit or recreate an
   image from `notes/`.
9. **Before every commit:** run `node scripts/privacy-scan.mjs --staged`. The pre-commit and pre-push
   hooks (`.githooks/`) run it too. **Never** use `--no-verify`. If it fails, fix the content — do not
   edit the term list or the scanner to make it pass.
10. **Never push** without the owner's explicit go-ahead for that push.
11. **One exception, `spectrum-map` only (owner decision 2026-12-17).** That demo shows real, *public*
    spectrum data (regulator notices, operator investor-relations filings, financial press), every figure with
    its public source link and an "as of" date. Rules 2-4 are relaxed for it only as follows: the public names in
    `spectrum-map/PUBLIC_NAMES.txt` may appear in `spectrum-map/`, `tests/spectrum-map/` and the spectrum-map
    design docs, and nowhere else. Every figure is re-gathered from the public source, never copied from
    `notes/`; nothing internal to the employer (plans, costs, network data) is used. Modelled scenarios are
    labelled as modelled. Rule 1 and rules 5-10 still apply in full. It is also the one demo that may go beyond
    the original tool (owner decision 2026-12-17): it is a new, real planning tool, described on the page and in
    its README as "rebuilt and extended" from the original, saying which parts are new; never as a replica.

## 2. The invented world (shared by the telecom demos)

So the telecom demos feel like one coherent body of work, they share one fictional setting:

- Country **Valdoria**; regions Ashmere, Brenholt, Calder Vale, Dunmore, Elston, Fenwick, Greyport.
- Mobile operator **Northwind Mobile** (the "employer" in every telecom demo). For a market view,
  competitors **Halcyon Telecom**, **Corvane Wireless** and state-owned **Statelink**; regulator the
  **Valdoria Communications Authority (VCA)**.
- Sites `NWM-<REGION3>-<4 digits>` (e.g. `NWM-ASH-0412`); cells `<site>-<sector><band>` .
- Equipment vendors are **Vendor A / Vendor B / Vendor C** — never real vendor names or their
  command syntax. Invent a neutral command and alarm vocabulary.
- Dates: a recent but arbitrary window; times in a made-up zone `UTC+05:00`.

Non-telecom demos use other fields (e.g. a construction firm's safety actions, a hospital group's
purchasing) so the portfolio also shows range.

Before naming anything new, check it is not a real company in telecom or the relevant field.

## 3. "Serve the actual project"

Each demo must reproduce the **method** of the owner's real tool, not just its look. The generator
plants the signals the real tool was built to find (faults that cascade, spikes over a baseline,
slow or stuck work, interference, overlaps…), and the demo's own logic must find them. Write the
planted signals down in `<demo>/README.md` and test that the demo detects them.

**Every demo is a capability showcase on dummy data** (owner decision): it shows viewers what features
and tech stack the real tool had. The generator script plays the real tool's backend: it invents the
data, runs the method and writes result JSON; the page reads that JSON the way the real dashboard read
its database, and does not re-run the method in the browser. Interactions the real UI had (filters,
Keep/Remove, lookups) run in the page. Show only features the real tool actually had, never planned
ones. Each demo has a short "how it works" walkthrough and a panel naming the real tool's stack.

## 4. Process for each demo

1. **Read** the tool's notes in `notes/`. Write a private abstraction sheet
   `notes/<demo>-mapping.md`: real concept → invented concept, what the method does step by step,
   which signals the data must contain, what the screens show. (Private, never committed.)
2. **Ask** the owner what the notes leave unclear. One question at a time.
3. **Propose** a short design (screens, data shape, planted signals, method). Wait for approval.
4. **Generate** data: `scripts/gen-<demo>.mjs` → `<demo>/data/*.json`. Seeded, documented, small
   enough to load fast in a browser (aim < 2 MB per demo).
5. **Build** the demo as static files in `<demo>/` — plain HTML/CSS/JS, runs from GitHub Pages with
   no server and no sign-in, works offline after load, no analytics or tracking, external scripts
   only from pinned CDN versions.
6. **Verify**: tests that the method finds every planted signal; a headless screenshot at 1440 px and
   390 px; no console errors.
7. **Privacy check** (`node scripts/privacy-scan.mjs --all`), then show the owner. Commit only after
   the owner has looked; push only when asked.
8. **Case-study blurb** in `<demo>/README.md`: problem, data, method, what it finds, stack. Honest:
   the owner designed and directed the tools and builds them with AI coding assistants.

## 5. Layout

```
index.html                 landing page listing the demos (links back to the main portfolio)
shared/                    shared CSS tokens and small JS helpers
<demo-slug>/               one folder per demo: index.html, app.js, styles.css, data/, README.md
scripts/gen-<demo>.mjs     data generators
scripts/privacy-scan.mjs   pre-commit / pre-push privacy scan
.githooks/                 git hooks (enabled with: git config core.hooksPath .githooks)
.claude/hooks/guard.mjs    blocks reads of private paths
notes/                     PRIVATE — never committed
```

The main portfolio is a separate repo (React + TypeScript + Tailwind + Framer Motion, all text in
`src/data.ts`). Its project cards link to `https://sushmoydatta.github.io/portfolio-demos/<demo-slug>/`.

## 6. Demos planned

| Slug | Based on | Data |
|---|---|---|
| `alarm-rca` | multi-domain alarm correlation / root-cause engine with human validation and anomaly radar | Northwind Mobile alarms |
| `ops-activity` | network-element operation and security log pipeline with config-driven extraction and activity dashboard | Northwind Mobile element logs |
| `spectrum-map` | spectrum holdings dashboard with editable band plan and scenarios | real public spectrum data, cited (rule 11) |
| `safety-actions` | safety-action follow-up tracker (owners, overdue, chase emails) | non-telecom |
| `cost-lens` | procurement commitments vs evidence matching and price intelligence | non-telecom |

Order and scope are decided with the owner.
