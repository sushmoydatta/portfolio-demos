// Human validation of learned patterns, as engineers did it in the real tool:
//   Keep    raises the pattern's weight by `step`, capped at `cap`
//   Remove  sets the weight to 0 and hides the pattern everywhere
//   Restore brings back what was there before the Remove; Undo reverts the last action
// Displayed score = learned score × weight. Every action is logged (as the demo user eng.demo).
// Saved in localStorage; if storage is blocked, it keeps working in memory for the visit.
const USER = 'eng.demo';
const KEY = 'arca.validation';

export function memoryStore() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

function browserStore() {
  try { return globalThis.localStorage || memoryStore(); } catch { return memoryStore(); }
}

const r2 = (x) => Math.round(x * 100) / 100;
const empty = () => ({ entries: {}, log: [], history: [] });

export function createValidation({ step = 0.2, cap = 1.6, store = browserStore() } = {}) {
  let state = empty();
  try { const raw = store.getItem(KEY); if (raw) state = { ...empty(), ...JSON.parse(raw) }; } catch { /* blocked or corrupt: start fresh */ }
  const save = () => { try { store.setItem(KEY, JSON.stringify(state)); } catch { /* full or blocked: memory only */ } };
  const entry = (id) => state.entries[id] || { weight: 1, status: 'pending' };
  const act = (action, id, next) => {
    const before = state.entries[id] ? { ...state.entries[id] } : null;
    state.history.push({ id, before });
    state.entries[id] = next;
    state.log.push({ at: new Date().toISOString(), user: USER, action, id, weightAfter: next.weight });
    save();
  };
  const api = {
    weight: (id) => entry(id).weight,
    status: (id) => entry(id).status,
    keep(id) { const e = entry(id); act('keep', id, { weight: r2(Math.min(cap, (e.status === 'removed' ? 1 : e.weight) + step)), status: 'kept' }); },
    remove(id) { const e = entry(id); act('remove', id, { weight: 0, status: 'removed', prev: { weight: e.weight, status: e.status } }); },
    restore(id) { const e = entry(id); if (e.status !== 'removed') return; act('restore', id, e.prev || { weight: 1, status: 'pending' }); },
    undo() {
      const h = state.history.pop();
      if (!h) return false;
      if (h.before) state.entries[h.id] = h.before; else delete state.entries[h.id];
      state.log.push({ at: new Date().toISOString(), user: USER, action: 'undo', id: h.id, weightAfter: entry(h.id).weight });
      save();
      return true;
    },
    canUndo: () => state.history.length > 0,
    log: () => state.log.slice(),
    counts(ids) {
      const c = { kept: 0, removed: 0, pending: 0 };
      for (const id of ids) c[entry(id).status]++;
      return c;
    },
    reset() { state = empty(); save(); },
  };
  return api;
}

export const displayScore = (pattern, v) => pattern.score * v.weight(pattern.id);
