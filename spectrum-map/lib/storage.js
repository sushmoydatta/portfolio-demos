// Safe key/value store over a localStorage-like backend. Never throws; reports when saving is blocked.
export const BLOCKED = 'not saved (storage blocked)';

export function makeStore(backend) {
  return {
    get(key) {
      try { return backend.getItem(key); } catch { return null; }
    },
    set(key, value) {
      try { backend.setItem(key, value); return { saved: true, message: 'saved' }; }
      catch { return { saved: false, message: BLOCKED }; }
    },
  };
}
