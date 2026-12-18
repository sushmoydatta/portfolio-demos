// Sources & verification: pure data shaping for the view (grouping, discrepancy rows, original-vs-new list).

export const PUBLISHER_TYPES = [
  { id: 'standards', label: 'Standards bodies', test: /^(ITU-R|3GPP)$/ },
  { id: 'operator', label: 'Operator filings', test: /investor relations|VEON|PR Newswire/i },
  { id: 'trackers', label: 'Industry trackers and measurement', test: /Developing Telecoms|TelecomLead|Spectrum Monitoring|Spectrum Tracker|Opensignal/i },
  { id: 'reference', label: 'Reference wikis', test: /Wikipedia/i },
  { id: 'press', label: 'News agencies and press', test: /./ },
];

export function publisherType(publisher) {
  return PUBLISHER_TYPES.find((t) => t.test.test(publisher ?? '')).id;
}

// What the original had versus what is new (wording follows the design spec, section 7).
export const CHANGES = [
  { kind: 'original', item: 'Overview', note: 'Totals, operator cards, band snapshot, what changed, upcoming events.' },
  { kind: 'original', item: 'Band plan', note: 'Each band on a true MHz axis, with block positions drawn only where a public document states them. Clicking a block opens it as a scenario edit; the baseline is never changed.' },
  { kind: 'original', item: 'Operator comparison', note: 'Totals, MHz per million subscribers, coverage versus capacity mix. The Spectrum to results panel is new.' },
  { kind: 'original', item: 'Timeline', note: 'Auctions and allocations, pending items. The Horizon lane is new.' },
  { kind: 'original', item: 'Register', note: 'Every record as a searchable, sortable table, with CSV and JSON export.' },
  { kind: 'original', item: 'Reference', note: 'Bands in the context of the whole radio spectrum and 2G to 6G.' },
  { kind: 'new', item: 'Carrier planner (sheet 7)', note: 'Largest contiguous block, carrier widths that fit (a largest-first fill, not an optimiser), candidate carrier-aggregation combinations in 3GPP notation (combination definitions and device support are not checked), 5G readiness.' },
  { kind: 'new', item: 'Scenario studio (sheet 8)', note: 'Auction wins, swaps and renewals tested against the published rules, with failures shown; cost per MHz and per MHz-pop at published base or proposed prices (not auction outcomes), in the regulator\u2019s currency, with no conversion.' },
  { kind: 'new', item: 'Sources & verification (sheet 9)', note: 'Every source, the discrepancy list, the method, and this panel.' },
  { kind: 'new', item: 'Presentation mode', note: 'A scripted, edit-locked briefing across the sheets. Each caption takes its figures from the data. Left and right arrows move, Esc leaves for the sheet.' },
  { kind: 'new', item: 'Scenario autosave and undo', note: 'In the Scenario studio: edits are saved in this browser only, with a save indicator, undo, and an unsaved-changes guard.' },
  { kind: 'new', item: 'Data import and template', note: 'Load your own dataset from a JSON file of up to 2 MB and 5000 holdings. A row-by-row report refuses a file with any error and keeps the current data. An accepted file is held in memory only, never stored or uploaded, and is labelled Imported until you return to the public data. A template download gives the file layout.' },
  { kind: 'new', item: 'Share link', note: 'A scenario is carried in the address, so a link reopens it. It is switched off while imported data is loaded, because other people do not have that data.' },
  { kind: 'new', item: 'Print and board pack', note: 'Print the open sheet, a summary pack (sheets 1 to 4, plus the Scenario studio when a scenario is active) or all nine. Each sheet starts on a new page, and the title block, stamp, any scenario or import banner and a footer with the address and \u201cSources: sheet 9\u201d repeat on every page. The Overview and Band plan each fit one landscape page, in small type; long tables (Register, Carrier planner, Sources) run to several pages. Checked in Chromium only.' },
];

/** Sources in sheet-9 order (publisher group, then newest first). Position + 1 is a source's number everywhere. */
export function sheetOrder(sources) {
  return PUBLISHER_TYPES.flatMap((t) => (sources ?? []).filter((s) => publisherType(s.publisher) === t.id)
    .sort((a, b) => (b.published ?? '').localeCompare(a.published ?? '')));
}

export function sourcesModel(data) {
  const groups = PUBLISHER_TYPES.map((t) => ({
    id: t.id, label: t.label,
    sources: data.sources.filter((s) => publisherType(s.publisher) === t.id)
      .sort((a, b) => (b.published ?? '').localeCompare(a.published ?? '')),
  })).filter((g) => g.sources.length);
  let n = 0;
  for (const g of groups) g.sources = g.sources.map((s) => ({ ...s, n: ++n }));
  const discrepancies = data.discrepancies.map((x) => ({
    id: x.id, topic: x.topic, sideA: x.sideA.claim, sideB: x.sideB.claim, treatment: x.treatment,
    sourcesA: x.sideA.sources, sourcesB: x.sideB.sources,
    sources: [...new Set([...x.sideA.sources, ...x.sideB.sources])],
  }));
  return { groups, discrepancies, changes: CHANGES, total: data.sources.length };
}
