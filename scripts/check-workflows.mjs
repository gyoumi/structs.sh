#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const BLOCK_USES = /^\s*(?:-\s+)?(['"]?)uses\1\s*:\s*(.+)$/;
const FLOW_USES = /(?:[{,]\s*)(['"]?)uses\1\s*:\s*([^,}\n]+)/g;
const PINNED_REF = /^(['"]?)[^\s#'"]+@[0-9a-f]{40}\1$/;
const TRAILING_COMMENT = /\s+#\s*\S/;

function isLocalOrDocker(value) {
  const unquoted = value.replace(/^['"]|['"]$/g, '');
  return unquoted.startsWith('./') || unquoted.startsWith('docker://');
}

function splitYamlComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\' && quote === '"') i += 1;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
      return { code: line.slice(0, i), trailing: line.slice(i - (i > 0 ? 1 : 0)) };
    }
  }
  return { code: line, trailing: '' };
}

function extractUsesEntries(rawLine) {
  const { code, trailing } = splitYamlComment(rawLine);
  const trimmedCode = code.trimEnd();
  if (!trimmedCode) return [];
  const blockMatch = BLOCK_USES.exec(trimmedCode);
  if (blockMatch) {
    const raw = rawLine.slice(rawLine.indexOf(':') + 1).trim();
    return [{ ref: blockMatch[2].trim(), trailing, raw }];
  }
  if (!trimmedCode.includes('{')) return [];
  const entries = [];
  for (const match of trimmedCode.matchAll(FLOW_USES)) {
    entries.push({ ref: match[2].trim(), trailing, raw: rawLine.trim() });
  }
  return entries;
}

export function checkWorkflowText(filePath, content) {
  const lines = content.split(/\r?\n/);
  const findings = [];

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    if (/^\s*#/.test(rawLine)) continue;
    for (const extracted of extractUsesEntries(rawLine)) {
      if (isLocalOrDocker(extracted.ref)) continue;
      if (!PINNED_REF.test(extracted.ref) || !TRAILING_COMMENT.test(extracted.trailing)) {
        findings.push({
          path: filePath,
          line: i + 1,
          rule: 'pin-action-sha',
          message: `Pin GitHub Action to a 40-char lowercase commit SHA with a version comment: \`${extracted.raw}\``,
        });
      }
    }
  }

  return findings;
}

function main() {
  const repoRoot = fileURLToPath(new URL('..', import.meta.url));
  const workflowDir = join(repoRoot, '.github', 'workflows');
  const files = existsSync(workflowDir)
    ? readdirSync(workflowDir)
        .filter((name) => name.endsWith('.yml') || name.endsWith('.yaml'))
        .sort()
        .map((name) => join(workflowDir, name))
    : [];

  const findings = [];
  for (const fullPath of files) {
    const relPath = relative(repoRoot, fullPath).replace(/\\/g, '/');
    findings.push(...checkWorkflowText(relPath, readFileSync(fullPath, 'utf8')));
  }

  if (findings.length === 0) {
    console.log(`Workflow checks OK (${files.length} files checked).`);
    return 0;
  }

  for (const { path, line, rule, message } of findings) {
    console.log(`${path}:${line} [${rule}] ${message}`);
  }
  return 1;
}

const isEntryPoint = () => {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
};

if (isEntryPoint()) process.exitCode = main();
