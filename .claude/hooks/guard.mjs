#!/usr/bin/env node
// Claude Code PreToolUse guard: refuses file reads, searches and shell commands that touch the owner's
// private work folders, and office/data files anywhere outside this repo.
// Exit code 2 blocks the tool call and shows the reason to Claude.
//
// Blocked and allowed paths come from notes/PRIVATE_PATHS.txt (private, git-ignored), so the real
// folder names never appear in the public repo.
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.env.CLAUDE_PROJECT_DIR || process.cwd());
const norm = (s) => String(s || '').replace(/\\/g, '/').toLowerCase();
const rootN = norm(ROOT).replace(/\/$/, '');

let input = '';
process.stdin.on('data', (c) => (input += c));
process.stdin.on('end', () => {
  let ev = {};
  try { ev = JSON.parse(input || '{}'); } catch { process.exit(0); }
  const tool = ev.tool_name || '';
  const ti = ev.tool_input || {};
  // every string the tool will act on
  const targets = [ti.file_path, ti.path, ti.notebook_path, tool === 'Glob' ? ti.pattern : null, ti.command, ti.glob]
    .filter((x) => typeof x === 'string' && x.length);
  if (!targets.length) process.exit(0);

  const rules = { allow: [], block: [] };
  const pf = join(ROOT, 'notes', 'PRIVATE_PATHS.txt');
  if (existsSync(pf)) {
    for (const raw of readFileSync(pf, 'utf8').split(/\r?\n/)) {
      const l = raw.trim();
      if (!l || l.startsWith('#')) continue;
      if (l.startsWith('!')) rules.allow.push(norm(l.slice(1))); else rules.block.push(norm(l));
    }
  }
  const DATA_EXT = /\.(xlsx|xls|xlsm|csv|docx|doc|pptx|ppt|pdf|db|sqlite3?|zip|tar|tgz|gz|7z|rar)\b/i;

  for (const t of targets) {
    const s = norm(t);
    const allowed = rules.allow.some((a) => s.includes(a));
    const hit = !allowed && rules.block.find((b) => s.includes(b));
    if (hit) return deny(`"${tool}" touches a private work folder. Only the code folders listed in notes/REFERENCES.md may be read. Ask the owner instead of trying another way.`);
    // office/data files: fine inside this repo (e.g. generated demo data), blocked anywhere else
    if (DATA_EXT.test(s)) {
      const outside = /^[a-z]:\//.test(s) || s.startsWith('/') ? !s.startsWith(rootN) : false;
      const shellOutside = tool === 'Bash' || tool === 'PowerShell' ? /[a-z]:[\\/]/i.test(t) && !s.includes(rootN) : false;
      if (outside || shellOutside) return deny(`"${tool}" would open an office or data file outside this repo. Demo data must be generated here (CLAUDE.md §1 rule 4).`);
    }
  }
  process.exit(0);
});

function deny(msg) {
  process.stderr.write('Blocked by the privacy guard: ' + msg + '\n');
  process.exit(2);
}
