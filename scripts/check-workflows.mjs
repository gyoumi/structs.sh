#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const BLOCK_USES = /^\s*(?:-\s+)?(['"]?)uses\1\s*:\s*(.+)$/;
const FLOW_USES = /\{[^#\n]*(?:^|[{,\s])(['"]?)uses\1\s*:\s*([^,}#\n]+)[^}\n]*\}(.*)$/;
const PINNED_REF = /^(['"]?)[^\s#'"]+@[0-9a-f]{40}\1$/;
const TRAILING_COMMENT = /\s+#\s*\S/;

function isLocalOrDocker(value) {
  const unquoted = value.replace(/^['"]|['"]$/g, '');
  return unquoted.startsWith('./') || unquoted.startsWith('docker://');
}

function extractUses(rawLine) {
  const blockMatch = BLOCK_USES.exec(rawLine);
  if (blockMatch) {
    const rest = blockMatch[2].trim();
    const commentIdx = rest.search(/\s+#/);
    if (commentIdx >= 0) {
      return { ref: rest.slice(0, commentIdx).trim(), trailing: rest.slice(commentIdx), raw: rest };
    }
    return { ref: rest, trailing: '', raw: rest };
  }
  const flowMatch = FLOW_USES.exec(rawLine);
  if (flowMatch) {
    const ref = flowMatch[2].trim();
    return { ref, trailing: flowMatch[3] ?? '', raw: rawLine.trim() };
  }
  return null;
}

export function checkWorkflowText(filePath, content) {
  const lines = content.split(/\r?\n/);
  const findings = [];

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    if (/^\s*#/.test(rawLine)) continue;
    const extracted = extractUses(rawLine);
    if (!extracted) continue;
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
