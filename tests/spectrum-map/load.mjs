// Loads every spectrum-map/data/*.json file once, keyed by file name without ".json".
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'spectrum-map', 'data');

let cache;
export function loadData() {
  if (cache) return cache;
  const out = {};
  for (const f of readdirSync(DATA_DIR).filter((n) => n.endsWith('.json')).sort()) {
    out[basename(f, '.json')] = JSON.parse(readFileSync(join(DATA_DIR, f), 'utf8'));
  }
  cache = out;
  return out;
}
