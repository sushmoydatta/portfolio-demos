#!/usr/bin/env node
// Privacy scan for this public repo. Fails (exit 1) if anything that could identify the owner's employer
// or its data is about to be published.
//
//   node scripts/privacy-scan.mjs --staged   files staged for the next commit (pre-commit hook)
//   node scripts/privacy-scan.mjs --all      every file git would publish (pre-push hook, before review)
//
// Forbidden terms come from notes/PRIVATE_TERMS.txt, which is private and git-ignored. If that file is
// missing the scan FAILS: a scan that cannot check must never pass.
import { execSync } from 'node:child_process';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const ROOT = execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim();
const mode = process.argv.includes('--all') ? 'all' : 'staged';
const problems = [];
const fail = (file, why) => problems.push(`${file}: ${why}`);

// ---------- the forbidden terms
const termsFile = join(ROOT, 'notes', 'PRIVATE_TERMS.txt');
if (!existsSync(termsFile)) {
  console.error('privacy-scan: notes/PRIVATE_TERMS.txt is missing, so nothing can be checked. Refusing to pass.');
  process.exit(1);
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const terms = readFileSync(termsFile, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  .map((t) => ({ t, re: new RegExp(t.length <= 4 ? `(?<![A-Za-z0-9])${esc(t)}(?![A-Za-z0-9])` : esc(t), 'i') }));

// ---------- owner-approved public-data exception (CLAUDE.md §1, rule 11)
// spectrum-map uses real, public, cited spectrum data. Names listed in spectrum-map/PUBLIC_NAMES.txt are
// allowed ONLY in files inside these paths; everywhere else every term stays forbidden.
const PUBLIC_SCOPE = [/^spectrum-map\//, /^tests\/spectrum-map\//, /^docs\/superpowers\/(specs|plans)\/[^/]*spectrum-map[^/]*\.md$/];
const publicFile = join(ROOT, 'spectrum-map', 'PUBLIC_NAMES.txt');
const publicNames = new Set(existsSync(publicFile)
  ? readFileSync(publicFile, 'utf8').split(/\r?\n/).map((l) => l.trim().toLowerCase()).filter((l) => l && !l.startsWith('#'))
  : []);
const allowedIn = (path, term) => PUBLIC_SCOPE.some((r) => r.test(path)) && publicNames.has(term.toLowerCase());

// ---------- which files
const list = (cmd) => execSync(cmd, { cwd: ROOT, encoding: 'utf8' }).split(/\r?\n/).filter(Boolean);
const files = mode === 'all'
  ? [...new Set([...list('git ls-files'), ...list('git ls-files --others --exclude-standard')])]
  : list('git diff --cached --name-only --diff-filter=ACMR');
// staged content is what gets committed, so read it from the index, not the working tree
const read = (f) => (mode === 'staged' ? execSync(`git show ":${f}"`, { cwd: ROOT, maxBuffer: 64 << 20 }) : readFileSync(join(ROOT, f)));

// ---------- rules
const BLOCKED_EXT = new Set(['.xlsx', '.xls', '.xlsm', '.docx', '.doc', '.pptx', '.ppt', '.pdf', '.db', '.sqlite', '.sqlite3', '.zip', '.tar', '.tgz', '.gz', '.7z', '.rar']);
const BINARY_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.woff', '.woff2', '.ttf', '.otf', '.mp4', '.webm']);
const MAX_BYTES = 3 * 1024 * 1024;
const DOC_IP = [/^192\.0\.2\./, /^198\.51\.100\./, /^203\.0\.113\./, /^127\.0\.0\.1$/, /^0\.0\.0\.0$/];
const OK_MAIL = /@(example\.(com|org|net)|users\.noreply\.github\.com)$/i;

for (const f of files) {
  const p = f.replace(/\\/g, '/');
  if (/^notes\//i.test(p)) { fail(f, 'files under notes/ are private and must never be committed'); continue; }
  const ext = extname(p).toLowerCase();
  if (BLOCKED_EXT.has(ext)) { fail(f, `${ext} files are not allowed in this repo`); continue; }
  let buf;
  try { buf = read(f); } catch { continue; }            // deleted or unreadable: nothing to publish
  if (buf.length > MAX_BYTES) fail(f, `larger than ${MAX_BYTES >> 20} MB; demo data should be small and generated`);
  if (BINARY_EXT.has(ext)) {
    if (!/\/(assets|screenshots)\//.test('/' + p)) fail(f, 'images and fonts belong under an assets/ or screenshots/ folder');
    continue;                                           // pixels cannot be scanned: see CLAUDE.md rule 8
  }
  const text = buf.toString('utf8');
  if (p === 'scripts/privacy-scan.mjs') continue;       // this file talks about the rules, not data
  for (const { t, re } of terms) if (re.test(text) && !allowedIn(p, t)) fail(f, `contains a forbidden term ("${t}")`);
  for (const m of text.matchAll(/(?<![\d.])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?![\d.])/g)) {
    const ip = m[0];
    if (m.slice(1).some((x) => +x > 255)) continue;     // not an IP (e.g. a version or a date)
    if (!DOC_IP.some((r) => r.test(ip))) fail(f, `IP address ${ip} is not from the documentation ranges (192.0.2.x, 198.51.100.x, 203.0.113.x)`);
  }
  for (const m of text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) {
    if (!OK_MAIL.test(m[0])) fail(f, `email address ${m[0]} is not @example.com/.org`);
  }
}

if (problems.length) {
  console.error(`privacy-scan (${mode}): ${problems.length} problem(s). Nothing was published.\n`);
  for (const x of problems) console.error('  - ' + x);
  console.error('\nFix the content. Do not weaken notes/PRIVATE_TERMS.txt or this script, and never use --no-verify.');
  process.exit(1);
}
console.log(`privacy-scan (${mode}): ${files.length} file(s) checked, nothing private found.`);
