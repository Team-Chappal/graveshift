import { canonicalJson, redact, sha256Hex } from './state.js';
import { agentSay, toolCall } from './chat-log.js';
import { secretsScan } from './tirion.js';
import { runCommand } from './autopsy.js';

export class GuardError extends Error {
  constructor(message) {
    super(message);
    this.name = 'GuardError';
  }
}

export const DEFAULT_PROTECTED_PATHS = Object.freeze([
  '.env*',
  '**/*.pem',
  '**/*.key',
  '**/id_rsa*',
  '**/credentials*',
  '.github/workflows/**',
  'sonar-project.properties',
  'eslint.config.*',
  'tsconfig*.json',
  'package.json',
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock'
]);

function normalizePath(filePath) {
  return String(filePath || '')
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/')
    .replace(/^\.\//, '');
}

function globToRegex(pattern) {
  const norm = normalizePath(pattern);
  let regexStr = '^';
  let i = 0;
  while (i < norm.length) {
    const ch = norm[i];
    if (ch === '*' && norm[i + 1] === '*') {
      if (norm[i + 2] === '/') {
        regexStr += '(?:.*/)?';
        i += 3;
      } else {
        regexStr += '.*';
        i += 2;
      }
      continue;
    }
    if (ch === '*') {
      regexStr += '[^/]*';
      i++;
      continue;
    }
    if (ch === '?') {
      regexStr += '[^/]';
      i++;
      continue;
    }
    if (/[.+^${}()|[\]\\]/.test(ch)) {
      regexStr += '\\' + ch;
    } else {
      regexStr += ch;
    }
    i++;
  }
  regexStr += '$';
  return new RegExp(regexStr, 'i');
}

export function matchesProtectedPath(filePath, protectedPaths = DEFAULT_PROTECTED_PATHS) {
  const norm = normalizePath(filePath);
  if (!norm) return false;
  const baseName = norm.includes('/') ? norm.slice(norm.lastIndexOf('/') + 1) : norm;

  for (const pat of protectedPaths) {
    if (typeof pat !== 'string' || !pat.trim()) continue;
    const regex = globToRegex(pat);
    if (regex.test(norm)) return true;
    // Root-level file patterns like ".env*" also protect nested ".env.local"
    if (!pat.includes('/') && regex.test(baseName)) return true;
  }
  return false;
}

export function assertProtectedPaths({ changedFiles = [], protectedPaths = DEFAULT_PROTECTED_PATHS } = {}) {
  if (!Array.isArray(changedFiles)) {
    throw new GuardError('changedFiles must be an array');
  }
  const violations = [];
  for (const rawFile of changedFiles) {
    const file = normalizePath(rawFile);
    if (matchesProtectedPath(file, protectedPaths)) {
      violations.push({
        kind: 'protected_path',
        file,
        detail: `Protected path modified: ${file}`
      });
    }
  }
  return {
    ok: violations.length === 0,
    violations
  };
}

const ANTI_CHEAT_RULES = Object.freeze([
  { kind: 'added_nosonar', regex: /\bNOSONAR\b/, tsOnly: false },
  { kind: 'added_eslint_disable', regex: /eslint-disable(?:-next-line|-line)?\b/, tsOnly: false },
  { kind: 'added_ts_ignore', regex: /@ts-ignore\b/, tsOnly: false },
  { kind: 'added_ts_nocheck', regex: /@ts-nocheck\b/, tsOnly: false },
  { kind: 'added_ts_expect_error', regex: /@ts-expect-error\b/, tsOnly: false },
  { kind: 'added_as_any', regex: /\bas\s+any\b/, tsOnly: true },
  { kind: 'added_test_skip', regex: /(?<![.\w$])(?:(?:it|test|describe|context|suite)\s*\.\s*skip\s*\(|(?:xit|xtest|xdescribe)\s*\()/, tsOnly: false },
  { kind: 'added_test_only', regex: /(?<![.\w$])(?:(?:it|test|describe|context|suite)\s*\.\s*only\s*\(|(?:fit|fdescribe)\s*\()/, tsOnly: false }
]);

const ASSERTION_REGEX = /\bexpect\s*\(|\bassert(?:\.\w+)?\s*\(|\.should\b|\bt\.(?:is|deepEqual|equal|true|false|throws|notThrows|regex|plan|snapshot)\b/g;

const CONFIG_WEAKEN_REGEX = /^\s*(?:sonar\.exclusions|sonar\.issue\.ignore|sonar\.qualitygate\.wait\s*=\s*false|"strict"\s*:\s*false|['"]?no-[\w-]*['"]?\s*:\s*(?:['"]off['"]|0))\b/i;

function isConfigFile(filePath) {
  const norm = normalizePath(filePath).toLowerCase();
  return /sonar-project\.properties$|eslint\.config\.|\.eslintrc|tsconfig.*\.json$|vitest\.config\.|jest\.config\./.test(norm);
}

function isTsFile(filePath) {
  return /\.(?:ts|tsx|mts|cts)$/i.test(filePath || '');
}

export function detectAntiCheat({ diffText = '' } = {}) {
  if (typeof diffText !== 'string') {
    throw new GuardError('diffText must be a string');
  }

  const lines = diffText.split(/\r?\n/);
  const violations = [];
  const assertionsByFile = new Map();

  let currentFile = '<unknown>';
  let currentNewLine = 0;

  for (const line of lines) {
    if (line.startsWith('+++ ')) {
      const rawTarget = line.slice(4).trim();
      currentFile = rawTarget.startsWith('b/') ? rawTarget.slice(2) : rawTarget;
      if (!assertionsByFile.has(currentFile)) {
        assertionsByFile.set(currentFile, { added: 0, removed: 0 });
      }
      continue;
    }

    if (line.startsWith('@@ ')) {
      const m = line.match(/\+(\d+)/);
      if (m) currentNewLine = Number(m[1]) - 1;
      continue;
    }

    if (line.startsWith('--- ') || line.startsWith('diff --git ') || line.startsWith('index ')) {
      continue;
    }

    if (line.startsWith('+')) {
      currentNewLine++;
      const content = line.slice(1);
      const isTs = isTsFile(currentFile);

      for (const rule of ANTI_CHEAT_RULES) {
        if (rule.tsOnly && !isTs) continue;
        if (rule.regex.test(content)) {
          violations.push({
            kind: rule.kind,
            file: currentFile,
            line: currentNewLine,
            detail: redact(content.trim().slice(0, 160))
          });
        }
      }

      if (isConfigFile(currentFile) && CONFIG_WEAKEN_REGEX.test(content)) {
        violations.push({
          kind: 'config_weakened',
          file: currentFile,
          line: currentNewLine,
          detail: redact(content.trim().slice(0, 160))
        });
      }

      const addedMatches = content.match(ASSERTION_REGEX);
      if (addedMatches) {
        const stats = assertionsByFile.get(currentFile) || { added: 0, removed: 0 };
        stats.added += addedMatches.length;
        assertionsByFile.set(currentFile, stats);
      }
      continue;
    }

    if (line.startsWith('-')) {
      const content = line.slice(1);
      const removedMatches = content.match(ASSERTION_REGEX);
      if (removedMatches) {
        const stats = assertionsByFile.get(currentFile) || { added: 0, removed: 0 };
        stats.removed += removedMatches.length;
        assertionsByFile.set(currentFile, stats);
      }
      continue;
    }

    currentNewLine++;
  }

  for (const [file, stats] of assertionsByFile.entries()) {
    if (stats.removed > stats.added) {
      violations.push({
        kind: 'deleted_assertions',
        file,
        line: null,
        detail: `Assertions decreased in ${file}: removed ${stats.removed}, added ${stats.added}`
      });
    }
  }

  return {
    ok: violations.length === 0,
    violations
  };
}

export function compareSecretFindings(baseFindings = [], currentFindings = []) {
  const baseCounts = new Map();
  for (const f of baseFindings || []) {
    const key = `${normalizePath(f.path)}:${f.ruleId || f.rule_id || 'unknown'}`;
    baseCounts.set(key, (baseCounts.get(key) || 0) + 1);
  }

  const newFindings = [];
  for (const f of currentFindings || []) {
    const key = `${normalizePath(f.path)}:${f.ruleId || f.rule_id || 'unknown'}`;
    const remaining = baseCounts.get(key) || 0;
    if (remaining > 0) {
      baseCounts.set(key, remaining - 1);
    } else {
      newFindings.push({
        path: normalizePath(f.path),
        line: f.line ?? null,
        ruleId: f.ruleId || f.rule_id || 'unknown',
        provider: f.provider || null
      });
    }
  }
  return newFindings;
}

export function buildReceipt({
  item,
  shiftId,
  targetSha = null,
  before = {},
  after = {},
  tirion = {},
  sonar = { gate: 'NOT_AVAILABLE', url: null },
  guard = { secrets: 'clean', antiCheat: 'pass', protectedPaths: 'pass' },
  createdAt = new Date().toISOString()
} = {}) {
  if (!item || !item.id) {
    throw new GuardError('buildReceipt requires item with id');
  }
  if (!shiftId || typeof shiftId !== 'string') {
    throw new GuardError('buildReceipt requires shiftId');
  }

  const body = redact({
    schemaVersion: 1,
    itemId: item.id,
    shiftId,
    targetSha,
    before: {
      file: normalizePath(before.file || item.file || ''),
      line: before.line ?? item.line ?? null,
      silencer: before.silencer ?? item.raw ?? null,
      check: {
        cmd: before.check?.cmd ?? null,
        exitCode: before.check?.exitCode ?? null,
        stderrSha256: before.check?.stderrSha256 ?? (before.check?.stderr ? sha256Hex(String(before.check.stderr)) : null)
      }
    },
    after: {
      diffSha256: after.diffSha256 ?? null,
      diffStat: after.diffStat ?? null,
      check: {
        cmd: after.check?.cmd ?? null,
        exitCode: after.check?.exitCode ?? null
      },
      tests: after.tests
        ? { cmd: after.tests.cmd ?? null, exitCode: after.tests.exitCode ?? null }
        : null,
      flakeRuns: after.flakeRuns ?? null
    },
    tirion: {
      sessionId: tirion.sessionId ?? null,
      profile: tirion.profile ?? null,
      model: tirion.model ?? null,
      exitCode: tirion.exitCode ?? null,
      usage: tirion.usage ?? null,
      durationMs: tirion.durationMs ?? null
    },
    sonar: {
      gate: sonar.gate ?? 'NOT_AVAILABLE',
      url: sonar.url ?? null
    },
    guard: {
      secrets: guard.secrets ?? 'clean',
      antiCheat: guard.antiCheat ?? 'pass',
      protectedPaths: guard.protectedPaths ?? 'pass'
    },
    createdAt
  });

  const receiptSha256 = sha256Hex(canonicalJson(body));
  return { ...body, receiptSha256 };
}

export function verifyReceipt(receipt) {
  if (!receipt || typeof receipt !== 'object' || !receipt.receiptSha256) {
    return { ok: false, expected: null, actual: null, reason: 'missing_receipt_sha256' };
  }
  const copy = { ...receipt };
  const actual = copy.receiptSha256;
  delete copy.receiptSha256;
  const expected = sha256Hex(canonicalJson(copy));
  return {
    ok: expected === actual,
    expected,
    actual,
    reason: expected === actual ? null : 'hash_mismatch'
  };
}

function splitCmdString(cmdOrObj) {
  if (!cmdOrObj) return null;
  if (typeof cmdOrObj === 'object' && typeof cmdOrObj.cmd === 'string') {
    if (Array.isArray(cmdOrObj.argv) && cmdOrObj.argv.length > 0 && cmdOrObj.argv.every((v) => typeof v === 'string')) {
      return { cmd: cmdOrObj.argv[0], args: cmdOrObj.argv.slice(1) };
    }
    if (Array.isArray(cmdOrObj.args)) {
      return { cmd: cmdOrObj.cmd, args: cmdOrObj.args };
    }
    const parts = cmdOrObj.cmd.trim().split(/\s+/);
    return { cmd: parts[0], args: parts.slice(1) };
  }
  if (typeof cmdOrObj === 'string' && cmdOrObj.trim()) {
    const parts = cmdOrObj.trim().split(/\s+/);
    return { cmd: parts[0], args: parts.slice(1) };
  }
  return null;
}

export async function openDraftPr({
  worktreePath,
  branch,
  baseBranch = 'main',
  title,
  body,
  commitMessage = null,
  skipCommit = false,
  skipPush = false,
  runCommandImpl = runCommand
} = {}) {
  if (!worktreePath || !branch || !title) {
    throw new GuardError('openDraftPr requires worktreePath, branch, and title');
  }

  const safeBody = redact(String(body || ''));
  const safeTitle = redact(String(title));

  if (!skipCommit) {
    const statusRes = await runCommandImpl({ cmd: 'git', args: ['status', '--porcelain'], cwd: worktreePath });
    if (statusRes.ok && statusRes.stdout.trim().length > 0) {
      const addRes = await runCommandImpl({ cmd: 'git', args: ['add', '-A'], cwd: worktreePath });
      if (!addRes.ok) {
        return { ok: false, stage: 'git_add', error: redact(addRes.stderr || addRes.stdout || 'git add failed') };
      }
      const msg = redact(commitMessage || safeTitle);
      const commitRes = await runCommandImpl({ cmd: 'git', args: ['commit', '-m', msg], cwd: worktreePath });
      if (!commitRes.ok) {
        return { ok: false, stage: 'git_commit', error: redact(commitRes.stderr || commitRes.stdout || 'git commit failed') };
      }
    }
  }

  if (!skipPush) {
    const pushRes = await runCommandImpl({ cmd: 'git', args: ['push', '-u', 'origin', branch], cwd: worktreePath });
    if (!pushRes.ok) {
      return { ok: false, stage: 'git_push', error: redact(pushRes.stderr || pushRes.stdout || 'git push failed') };
    }
  }

  const prRes = await runCommandImpl({
    cmd: 'gh',
    args: [
      'pr', 'create',
      '--draft',
      '--base', baseBranch,
      '--head', branch,
      '--title', safeTitle,
      '--body', safeBody
    ],
    cwd: worktreePath
  });

  if (!prRes.ok) {
    return {
      ok: false,
      stage: 'gh_pr_create',
      error: redact(prRes.stderr || prRes.stdout || 'gh pr create failed')
    };
  }

  const output = `${prRes.stdout || ''}\n${prRes.stderr || ''}`.trim();
  const urlMatch = output.match(/https:\/\/github\.com\/[^\s]+\/pull\/(\d+)/);
  const url = urlMatch ? urlMatch[0] : (output.split(/\r?\n/).find((l) => l.startsWith('http')) || null);
  const number = urlMatch ? Number(urlMatch[1]) : null;

  return { ok: true, number, url };
}

function buildPrBody({ item, before, after, receipt, tirionResult, sonar }) {
  return redact([
    `## Grave Shift — Suppression Autopsy`,
    '',
    `- **Item:** \`${item.id}\` (Lane \`${item.lane || 'A'}\`, Risk \`${item.risk || 'MEDIUM'}\`)`,
    `- **Target:** \`${item.file}${item.line ? `:${item.line}` : ''}\``,
    `- **Silencer removed:** \`${item.raw || item.kind}\``,
    `- **Before check:** \`${before.check?.cmd || 'n/a'}\` (exit \`${before.check?.exitCode ?? 'n/a'}\`)`,
    `- **After check:** \`${after.check?.cmd || 'n/a'}\` (exit \`${after.check?.exitCode ?? 'n/a'}\`)`,
    `- **Diff stat:** ${after.diffStat || 'n/a'}`,
    `- **Flake runs:** ${after.flakeRuns ? `${after.flakeRuns.passes}/${after.flakeRuns.total} passed` : 'n/a'}`,
    `- **Sonar gate:** pending post-PR verification (draft PR opens before target Sonar is polled)`,
    `- **Tirion session:** \`${tirionResult?.sessionId || 'n/a'}\` (${tirionResult?.lane?.profile || 'n/a'}/${tirionResult?.lane?.model || 'n/a'})`,
    `- **Receipt SHA-256:** \`${receipt.receiptSha256}\``,
    '',
    '> Draft PR only. Grave Shift never auto-merges to `main`.'
  ].join('\n'));
}

async function blockItem({ store, item, reason, detail, snippet, worktreePath, runCommandImpl }) {
  if (store && item?.id) {
    await store.appendEvent('guard.block', {
      itemId: item.id,
      data: { reason, detail: redact(String(detail || '')) }
    });
    await store.addInboxEntry({
      itemId: item.id,
      reason,
      file: item.file || null,
      line: item.line ?? null,
      risk: item.risk || 'MEDIUM',
      snippetRedacted: snippet || detail || '',
      suggestedAction: `Review item ${item.id} (${reason}) and resolve manually.`
    });
    const current = store.getItem(item.id);
    if (current && (current.status === 'FIXING' || current.status === 'GATED')) {
      await store.transition(item.id, 'RESTORED_NEEDS_USER', {
        step: 'guard.block',
        data: { reason, detail: redact(String(detail || '')) },
        patch: { reason }
      });
    }
  }

  if (worktreePath) {
    await runCommandImpl({ cmd: 'git', args: ['checkout', '--', '.'], cwd: worktreePath }).catch(() => null);
  }

  return {
    ok: false,
    status: 'RESTORED_NEEDS_USER',
    reason,
    detail: redact(String(detail || ''))
  };
}

export async function gateItem({
  item,
  worktree,
  config = {},
  store = null,
  check = null,
  testCheck = null,
  baseSha = null,
  tirionResult = null,
  sonarClient = null,
  runCommandImpl = runCommand,
  secretsScanImpl = secretsScan,
  openDraftPrImpl = openDraftPr,
  baseFindings = [],
  baseFindingsOk = true,
  isFlaky = false,
  currentPrCount = null,
  bin = null,
  dryRunPr = false,
  requireSonarGate = null,
  sonarPollAttempts = 12,
  sonarPollIntervalMs = 10000,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  checkTimeoutMs = 180000,
  suiteTimeoutMs = 600000
} = {}) {
  if (!item || !item.id || !item.file) {
    throw new GuardError('gateItem requires item with id and file');
  }
  const worktreePath = typeof worktree === 'string' ? worktree : worktree?.path;
  const branch = typeof worktree === 'object' ? (worktree?.branch || item.branch) : item.branch;
  if (!worktreePath) {
    throw new GuardError('gateItem requires worktree path');
  }

  const protectedPaths = config?.guard?.protectedPaths || DEFAULT_PROTECTED_PATHS;
  const maxDraftPrs = config?.limits?.maxDraftPrs ?? 10;
  const baseBranch = config?.target?.baseBranch || 'main';
  const shiftId = store?.shiftId || config?.shift?.id || 'shift';

  await agentSay(store, {
    agent: 'Gate',
    itemId: item.id,
    text: 'Checking secrets, protected paths, and the original failing check before any PR.'
  });

  // Compute changed files first so secrets scan focuses on Tirion writes (diff/changed files)
  const diffRef = baseSha || 'HEAD';
  const namesRes = await runCommandImpl({ cmd: 'git', args: ['diff', '--name-only', diffRef], cwd: worktreePath });
  const statusRes = await runCommandImpl({ cmd: 'git', args: ['status', '--porcelain'], cwd: worktreePath });
  const changedSet = new Set();
  for (const line of (namesRes.stdout || '').split(/\r?\n/)) {
    if (line.trim()) changedSet.add(normalizePath(line.trim()));
  }
  for (const line of (statusRes.stdout || '').split(/\r?\n/)) {
    if (line.length > 3) {
      const f = line.slice(3).trim();
      const arrowIdx = f.lastIndexOf(' -> ');
      changedSet.add(normalizePath(arrowIdx !== -1 ? f.slice(arrowIdx + 4) : f));
    }
  }
  const changedFiles = Array.from(changedSet).sort((a, b) => a.localeCompare(b));

  // 1. Fail closed if baseline scan did not succeed — never compare against []
  if (baseFindingsOk === false || baseFindings === null) {
    return blockItem({
      store, item,
      reason: 'needs_secret_baseline',
      detail: 'Secrets baseline scan failed or is unavailable; refusing to compare against []',
      snippet: item.raw || '',
      worktreePath,
      runCommandImpl
    });
  }

  // Scan changed files when known, otherwise fallback to '.'
  const scanTarget = changedFiles.length === 1 ? changedFiles[0] : '.';
  const scanStarted = Date.now();
  const scanRes = await secretsScanImpl({
    target: scanTarget,
    targets: changedFiles.length > 0 ? changedFiles : null,
    cwd: worktreePath,
    untracked: true,
    bin,
    timeoutMs: 60000
  });
  await toolCall(store, {
    agent: 'Gate',
    tool: 'tirion secrets',
    args: { cwd: worktreePath, untracked: true, files: changedFiles.length || 'all' },
    ok: Boolean(scanRes?.ok),
    result: scanRes?.ok
      ? `${(scanRes.findings || []).length} findings vs baseline (${changedFiles.length} changed file(s))`
      : (scanRes?.error || 'scan failed closed'),
    durationMs: Date.now() - scanStarted,
    itemId: item.id
  });
  if (!scanRes || !scanRes.ok) {
    return blockItem({
      store, item,
      reason: 'needs_secret_baseline',
      detail: scanRes?.error || 'secrets scan failed closed',
      snippet: item.raw || '',
      worktreePath,
      runCommandImpl
    });
  }
  const newSecrets = compareSecretFindings(baseFindings, scanRes.findings);
  if (newSecrets.length > 0) {
    const locations = newSecrets.map((f) => `${f.path}:${f.line ?? '?'} (${f.ruleId})`).join(', ');
    return blockItem({
      store, item,
      reason: 'needs_secret',
      detail: `New secret-shaped finding(s): ${locations}`,
      snippet: locations,
      worktreePath,
      runCommandImpl
    });
  }

  // 2. Protected paths check
  const pathCheck = assertProtectedPaths({ changedFiles, protectedPaths });
  if (!pathCheck.ok) {
    const detail = pathCheck.violations.map((v) => v.detail).join('; ');
    return blockItem({
      store, item,
      reason: 'protected_path',
      detail,
      snippet: detail,
      worktreePath,
      runCommandImpl
    });
  }

  // 3. Anti-cheat diff guard
  const diffRes = await runCommandImpl({ cmd: 'git', args: ['diff', '-U0', diffRef], cwd: worktreePath });
  const diffText = diffRes.stdout || '';
  const antiCheat = detectAntiCheat({ diffText });
  if (!antiCheat.ok) {
    const detail = antiCheat.violations.map((v) => `${v.kind} at ${v.file}:${v.line ?? '?'} (${v.detail})`).join('; ');
    return blockItem({
      store, item,
      reason: 'anti_cheat_blocked',
      detail,
      snippet: detail,
      worktreePath,
      runCommandImpl
    });
  }

  const statRes = await runCommandImpl({ cmd: 'git', args: ['diff', '--shortstat', diffRef], cwd: worktreePath });
  const diffStat = (statRes.stdout || '').trim() || `${changedFiles.length} file(s) changed`;

  // 4. Re-run original check (+ 5x flake verification when applicable)
  const checkCmd = splitCmdString(check || item.check);
  let afterCheckResult = { cmd: checkCmd ? [checkCmd.cmd, ...checkCmd.args].join(' ') : null, exitCode: 0 };
  let flakeRuns = null;

  const shouldFlakeCheck = isFlaky || item.classify?.classification === 'FLAKY';
  if (checkCmd) {
    if (shouldFlakeCheck) {
      let passes = 0;
      const runLog = [];
      for (let i = 0; i < 5; i++) {
        const res = await runCommandImpl({ cmd: checkCmd.cmd, args: checkCmd.args, cwd: worktreePath, timeoutMs: checkTimeoutMs });
        const pass = res.exitCode === 0 && !res.timedOut;
        if (pass) passes++;
        runLog.push({ run: i + 1, pass, exitCode: res.exitCode, timedOut: Boolean(res.timedOut) });
        if (!pass) {
          return blockItem({
            store, item,
            reason: 'tirion_failed',
            detail: `Flake check failed on run ${i + 1}/5 (exit ${res.exitCode})`,
            snippet: res.stderr || res.stdout || '',
            worktreePath,
            runCommandImpl
          });
        }
      }
      flakeRuns = { total: 5, passes, runs: runLog };
      afterCheckResult.exitCode = 0;
    } else {
      const res = await runCommandImpl({ cmd: checkCmd.cmd, args: checkCmd.args, cwd: worktreePath, timeoutMs: checkTimeoutMs });
      afterCheckResult.exitCode = res.exitCode;
      await toolCall(store, {
        agent: 'Gate',
        tool: [checkCmd.cmd, ...checkCmd.args].join(' '),
        args: { cwd: worktreePath },
        ok: res.exitCode === 0 && !res.timedOut,
        result: (res.output || res.stderr || res.stdout || `exit ${res.exitCode}`).split('\n').find((l) => l.trim()) || `exit ${res.exitCode}`,
        durationMs: res.durationMs,
        itemId: item.id
      });
      if (res.exitCode !== 0 || res.timedOut) {
        return blockItem({
          store, item,
          reason: 'tirion_failed',
          detail: `Re-check failed (exit ${res.exitCode}, timedOut=${Boolean(res.timedOut)})`,
          snippet: res.stderr || res.stdout || '',
          worktreePath,
          runCommandImpl
        });
      }
    }
  }

  // 5. Relevant test suite (optional when provided and distinct)
  let afterTestsResult = null;
  const suiteCmd = splitCmdString(testCheck);
  if (suiteCmd) {
    const suiteRes = await runCommandImpl({ cmd: suiteCmd.cmd, args: suiteCmd.args, cwd: worktreePath, timeoutMs: suiteTimeoutMs });
    afterTestsResult = { cmd: [suiteCmd.cmd, ...suiteCmd.args].join(' '), exitCode: suiteRes.exitCode };
    if (suiteRes.exitCode !== 0 || suiteRes.timedOut) {
      return blockItem({
        store, item,
        reason: 'tirion_failed',
        detail: `Test suite failed (exit ${suiteRes.exitCode})`,
        snippet: suiteRes.stderr || suiteRes.stdout || '',
        worktreePath,
        runCommandImpl
      });
    }
  }

  // 6. Build initial receipt before opening draft PR
  let sonarStatus = { gate: 'NOT_AVAILABLE', url: null };
  // A configured target Sonar is fail-closed: wait (and park on NOT_AVAILABLE)
  // even when the client itself reports unavailable.
  const targetSonarConfigured = Boolean(
    typeof config?.targetSonar?.organization === 'string' &&
    config.targetSonar.organization.trim() &&
    typeof config?.targetSonar?.projectKey === 'string' &&
    config.targetSonar.projectKey.trim()
  );
  const mustWaitSonar = Boolean(
    requireSonarGate === true ||
    (requireSonarGate !== false && config?.targetSonar?.required === true) ||
    targetSonarConfigured ||
    (sonarClient && sonarClient.available === true)
  );
  const beforeInfo = {
    file: item.file,
    line: item.line,
    silencer: item.raw || null,
    check: {
      cmd: check?.cmd || item.check?.cmd || null,
      exitCode: check?.exitCode ?? item.check?.exitCode ?? null,
      stderr: check?.stderr || item.check?.stderr || ''
    }
  };
  const afterInfo = {
    diffSha256: sha256Hex(diffText),
    diffStat,
    check: afterCheckResult,
    tests: afterTestsResult,
    flakeRuns
  };
  const tirionInfo = {
    sessionId: tirionResult?.sessionId || item.tirion?.sessionId || null,
    profile: tirionResult?.lane?.profile || item.tirion?.profile || null,
    model: tirionResult?.lane?.model || item.tirion?.model || null,
    exitCode: tirionResult?.exitCode ?? item.tirion?.exitCode ?? null,
    usage: tirionResult?.usage || item.tirion?.usage || null,
    durationMs: tirionResult?.durationMs ?? null
  };

  let receipt = buildReceipt({
    item,
    shiftId,
    targetSha: baseSha,
    before: beforeInfo,
    after: afterInfo,
    tirion: tirionInfo,
    sonar: sonarStatus,
    guard: { secrets: 'clean', antiCheat: 'pass', protectedPaths: 'pass' }
  });
  let verification = verifyReceipt(receipt);
  if (!verification.ok) {
    throw new GuardError(`Receipt self-verification failed: ${verification.reason}`);
  }

  if (store) {
    await store.writeReceipt(receipt);
    const current = store.getItem(item.id);
    if (current && current.status === 'FIXING') {
      await store.transition(item.id, 'GATED', {
        step: 'guard.gated',
        data: { receiptSha256: receipt.receiptSha256, diffStat, sonar: sonarStatus.gate },
        patch: {
          tirion: {
            sessionId: tirionInfo.sessionId,
            profile: tirionInfo.profile,
            model: tirionInfo.model,
            usage: tirionInfo.usage,
            exitCode: tirionInfo.exitCode
          }
        }
      });
    }
  }

  // 7. Enforce PR cap before opening draft PR
  const prsOpenedSoFar = currentPrCount !== null
    ? currentPrCount
    : (store?.state?.counters?.prs ?? 0);
  if (prsOpenedSoFar >= maxDraftPrs) {
    return blockItem({
      store, item,
      reason: 'pr_cap_reached',
      detail: `Draft PR cap reached (${prsOpenedSoFar}/${maxDraftPrs})`,
      snippet: `Receipt ${receipt.receiptSha256.slice(0, 12)} verified and saved.`,
      worktreePath: null,
      runCommandImpl
    });
  }

  if (dryRunPr) {
    return {
      ok: true,
      status: 'GATED',
      proven: false,
      receipt,
      pr: null,
      sonar: sonarStatus,
      diffStat,
      flakeRuns
    };
  }

  const effectiveBranch = branch || `graveshift/${shiftId}/${item.id}`;
  const prTitle = `fix(${item.lane || 'A'}): remove ${item.kind} in ${item.file} (${item.id})`;
  const prBody = buildPrBody({ item, before: beforeInfo, after: afterInfo, receipt, tirionResult, sonar: sonarStatus });
  const commitMessage = `${prTitle}\n\nItem: ${item.id}\nTirion-Session: ${tirionInfo.sessionId || 'none'}\nReceipt: ${receipt.receiptSha256}`;

  const prStarted = Date.now();
  const prRes = await openDraftPrImpl({
    worktreePath,
    branch: effectiveBranch,
    baseBranch,
    title: prTitle,
    body: prBody,
    commitMessage,
    runCommandImpl
  });
  await toolCall(store, {
    agent: 'Gate',
    tool: 'gh pr create --draft',
    args: { title: prTitle, branch: effectiveBranch },
    ok: Boolean(prRes?.ok),
    result: prRes?.ok ? (prRes.url || `#${prRes.number}`) : (prRes?.error || 'PR create failed'),
    durationMs: Date.now() - prStarted,
    itemId: item.id
  });

  if (!prRes || !prRes.ok) {
    return blockItem({
      store, item,
      reason: 'tirion_failed',
      detail: prRes?.error || 'Draft PR creation failed',
      snippet: prRes?.stage || 'gh_pr_create',
      worktreePath: null,
      runCommandImpl
    });
  }

  // 8. Wait for SonarQube Cloud gate on the newly opened draft PR / branch
  if (mustWaitSonar) {
    if (!sonarClient || !sonarClient.available) {
      sonarStatus = { gate: 'NOT_AVAILABLE', url: null };
    } else {
      const maxPolls = Math.max(1, Number(sonarPollAttempts) || 1);
      for (let attempt = 0; attempt < maxPolls; attempt++) {
        const gateRes = await sonarClient.getGateStatus({
          pullRequest: prRes.number || undefined,
          branch: effectiveBranch
        });
        if (gateRes && gateRes.ok) {
          sonarStatus = { gate: gateRes.gate || 'NOT_AVAILABLE', url: gateRes.url || null };
          if (sonarStatus.gate === 'OK' || sonarStatus.gate === 'ERROR') {
            break;
          }
        } else {
          sonarStatus = { gate: 'NOT_AVAILABLE', url: gateRes?.url || null };
          if (gateRes && gateRes.available === false) break;
        }
        if (attempt < maxPolls - 1 && sonarPollIntervalMs > 0) {
          await sleep(sonarPollIntervalMs);
        }
      }
    }

    // Re-seal receipt with real Sonar gate status
    receipt = buildReceipt({
      item,
      shiftId,
      targetSha: baseSha,
      before: beforeInfo,
      after: afterInfo,
      tirion: tirionInfo,
      sonar: sonarStatus,
      guard: { secrets: 'clean', antiCheat: 'pass', protectedPaths: 'pass' }
    });
    verification = verifyReceipt(receipt);
    if (!verification.ok) {
      throw new GuardError(`Receipt self-verification failed: ${verification.reason}`);
    }
    if (store) {
      await store.writeReceipt(receipt);
      await store.appendEvent('pr.open', {
        itemId: item.id,
        data: { number: prRes.number, url: prRes.url, branch: effectiveBranch, sonar: sonarStatus.gate, receiptSha256: receipt.receiptSha256 }
      });
    }

    if (sonarStatus.gate === 'ERROR') {
      // Leave draft PR open and park sonar_gate_failed
      if (store) {
        await store.appendEvent('guard.block', {
          itemId: item.id,
          data: { reason: 'sonar_gate_failed', prUrl: prRes.url, sonarUrl: sonarStatus.url }
        });
        await store.addInboxEntry({
          itemId: item.id,
          reason: 'sonar_gate_failed',
          file: item.file || null,
          line: item.line ?? null,
          risk: item.risk || 'MEDIUM',
          snippetRedacted: sonarStatus.url || prRes.url || '',
          suggestedAction: `Draft PR ${prRes.url || `#${prRes.number}`} left open; fix SonarQube quality gate findings before marking ready.`
        });
        const current = store.getItem(item.id);
        if (current && current.status === 'GATED') {
          await store.transition(item.id, 'PARKED_NEEDS_USER', {
            step: 'guard.sonar_failed',
            data: { reason: 'sonar_gate_failed', sonar: sonarStatus },
            patch: { reason: 'sonar_gate_failed', sonarGate: 'ERROR', proven: false, pr: { number: prRes.number, url: prRes.url } }
          });
        }
      }
      return {
        ok: false,
        status: 'PARKED_NEEDS_USER',
        reason: 'sonar_gate_failed',
        proven: false,
        receipt,
        pr: { number: prRes.number, url: prRes.url },
        sonar: sonarStatus,
        diffStat,
        flakeRuns
      };
    }

    if (sonarStatus.gate !== 'OK') {
      // Sonar unavailable — leave draft PR open, NEVER mark proven with NOT_AVAILABLE
      if (store) {
        await store.appendEvent('guard.block', {
          itemId: item.id,
          data: { reason: 'sonar_proof_unavailable', prUrl: prRes.url, sonar: sonarStatus.gate }
        });
        await store.addInboxEntry({
          itemId: item.id,
          reason: 'sonar_proof_unavailable',
          file: item.file || null,
          line: item.line ?? null,
          risk: item.risk || 'MEDIUM',
          snippetRedacted: sonarStatus.url || prRes.url || 'sonar_proof_unavailable',
          suggestedAction: `Draft PR ${prRes.url || `#${prRes.number}`} left open; SonarQube Cloud gate is ${sonarStatus.gate}. Verify manually.`
        });
        const current = store.getItem(item.id);
        if (current && current.status === 'GATED') {
          await store.transition(item.id, 'PARKED_NEEDS_USER', {
            step: 'guard.sonar_unavailable',
            data: { reason: 'sonar_proof_unavailable', sonar: sonarStatus },
            patch: { reason: 'sonar_proof_unavailable', sonarGate: sonarStatus.gate, proven: false, pr: { number: prRes.number, url: prRes.url } }
          });
        }
      }
      return {
        ok: false,
        status: 'PARKED_NEEDS_USER',
        reason: 'sonar_proof_unavailable',
        proven: false,
        receipt,
        pr: { number: prRes.number, url: prRes.url },
        sonar: sonarStatus,
        diffStat,
        flakeRuns
      };
    }
  }

  const proven = sonarStatus.gate === 'OK';

  if (store) {
    if (!mustWaitSonar) {
      await store.appendEvent('pr.open', {
        itemId: item.id,
        data: { number: prRes.number, url: prRes.url, branch: effectiveBranch, sonar: sonarStatus.gate, receiptSha256: receipt.receiptSha256 }
      });
    }
    const current = store.getItem(item.id);
    if (current && current.status === 'GATED') {
      await store.transition(item.id, 'PR_OPENED', {
        step: 'guard.pr_opened',
        data: { number: prRes.number, url: prRes.url, sonar: sonarStatus.gate, proven },
        patch: { pr: { number: prRes.number, url: prRes.url }, sonarGate: sonarStatus.gate, proven }
      });
    }
  }

  return {
    ok: true,
    status: 'PR_OPENED',
    proven,
    receipt,
    pr: { number: prRes.number, url: prRes.url },
    sonar: sonarStatus,
    diffStat,
    flakeRuns
  };
}
