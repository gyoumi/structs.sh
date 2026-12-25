#!/usr/bin/env node
// Decides whether a PR needs the E2E jobs in .github/workflows/e2e.yml.
// Usage: node scripts/e2e-needed.mjs <base> <head>
// Prints `needed=true` or `needed=false`, a line for $GITHUB_OUTPUT.
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Only list paths that neither the client, the game server nor the e2e suite
// reads. Any path not listed here runs E2E.
const SKIPPED_FOLDERS = ['bombadil/', 'docs/', '.claude/', '.agents/', '.vale/'];
const SKIPPED_FILES = ['skills-lock.json', '.vale.ini', '.github/workflows/bombadil.yml'];
const ROOT_MARKDOWN = /^[^/]+\.md$/;

const cannotAffectApp = (path) =>
  SKIPPED_FOLDERS.some((folder) => path.startsWith(folder)) ||
  SKIPPED_FILES.includes(path) ||
  ROOT_MARKDOWN.test(path);

export function needsE2e(paths) {
  return paths.length === 0 || !paths.every(cannotAffectApp);
}

function main([base, head]) {
  if (!base || !head) {
    console.error('Usage: node scripts/e2e-needed.mjs <base> <head>');
    return 1;
  }
  // --no-renames lists both sides of a move, so moving a file out of client/
  // still runs E2E. -z keeps names like docs/é.md unquoted.
  const diff = execFileSync('git', ['diff', '-z', '--name-only', '--no-renames', base, head, '--'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const paths = diff.split('\0').filter(Boolean);
  const needed = needsE2e(paths);
  const cause = paths.find((path) => !cannotAffectApp(path));
  console.error(`${paths.length} changed files. ${needed ? `E2E runs${cause ? ` because of ${cause}` : ''}.` : 'None can affect the app, so E2E is skipped.'}`);
  console.log(`needed=${needed}`);
  return 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main(process.argv.slice(2));
}
