import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { FREE_LANE_ALLOWLIST } from './config.js';
import { redact } from './state.js';

export class TirionError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TirionError';
  }
}

function tryJsonParse(text) {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (err) {
    return { ok: false, error: err };
  }
}

function ignoreError(fn) {
  try {
    return fn();
  } catch (err) {
    return null;
  }
}

export function tirionBin() {
  if (process.env.TIRION_BIN && process.env.TIRION_BIN.trim() !== '') {
    return process.env.TIRION_BIN.trim();
  }
  if (process.platform === 'win32') {
    const candidate = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'tirion', 'tirion.exe');
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return 'tirion';
}

export function parseJsonLoose(text) {
  if (typeof text !== 'string') {
    throw new TirionError('Expected string for JSON parsing');
  }
  let clean = text.replace(/^\uFEFF/, '').trim();
  const parsedClean = tryJsonParse(clean);
  if (parsedClean.ok) {
    return parsedClean.value;
  }

  const firstBrace = clean.indexOf('{');
  const firstBracket = clean.indexOf('[');
  let start = -1;
  if (firstBrace !== -1 && firstBracket !== -1) {
    start = Math.min(firstBrace, firstBracket);
  } else if (firstBrace !== -1) {
    start = firstBrace;
  } else {
    start = firstBracket;
  }

  const lastBrace = clean.lastIndexOf('}');
  const lastBracket = clean.lastIndexOf(']');
  const end = Math.max(lastBrace, lastBracket);

  if (start !== -1 && end !== -1 && end > start) {
    const sliced = clean.slice(start, end + 1);
    const parsedSliced = tryJsonParse(sliced);
    if (parsedSliced.ok) {
      return parsedSliced.value;
    }
  }

  const snippet = clean.length > 100 ? clean.slice(0, 100) + '...' : clean;
  throw new TirionError(`Failed to parse JSON response: ${redact(snippet)}`);
}

function resolveBin(binOpt) {
  if (!binOpt) {
    return [tirionBin()];
  }
  if (typeof binOpt === 'string') {
    return [binOpt];
  }
  if (Array.isArray(binOpt) && binOpt.length > 0) {
    return binOpt;
  }
  return [tirionBin()];
}

async function runProcess(commandParts, { cwd = process.cwd(), timeoutMs = 30000, env = process.env } = {}) {
  const [executable, ...fixedArgs] = commandParts;
  const allArgs = [...fixedArgs];
  const startTime = Date.now();

  const validTimeout = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 30000;

  return new Promise((resolve) => {
    let settled = false;
    function doResolve(result) {
      if (settled) return;
      settled = true;
      resolve(result);
    }

    let child;
    try {
      child = spawn(executable, allArgs, {
        cwd: path.resolve(cwd),
        env,
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      });
    } catch (err) {
      return doResolve({
        exitCode: null,
        signal: null,
        timedOut: false,
        stdout: '',
        stderr: err.message || String(err),
        durationMs: Date.now() - startTime,
        truncated: false,
        spawnError: err
      });
    }

    let stdoutBytes = 0;
    let stderrBytes = 0;
    let stdoutChunks = [];
    let stderrChunks = [];
    let truncated = false;
    const MAX_BYTES = 4 * 1024 * 1024; // 4 MiB

    child.stdout.on('data', (chunk) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes <= MAX_BYTES) {
        stdoutChunks.push(chunk);
      } else {
        truncated = true;
      }
    });

    child.stderr.on('data', (chunk) => {
      stderrBytes += chunk.length;
      if (stderrBytes <= MAX_BYTES) {
        stderrChunks.push(chunk);
      } else {
        truncated = true;
      }
    });

    let timedOut = false;
    let graceTimer = null;

    const timer = setTimeout(() => {
      timedOut = true;
      if (child && !child.killed) {
        if (process.platform === 'win32' && child.pid) {
          try {
            const taskkillExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
            const killer = spawn(taskkillExe, ['/PID', String(child.pid), '/T', '/F'], {
              windowsHide: true,
              stdio: 'ignore'
            });
            killer.on('error', (err) => {
              ignoreError(() => err);
            });
          } catch (err) {
            ignoreError(() => err);
          }
        }
        try {
          child.kill('SIGKILL');
        } catch (err) {
          ignoreError(() => err);
        }
      }

      // ~5s grace timer that resolves with output collected so far even if close never fires
      graceTimer = setTimeout(() => {
        doResolve({
          exitCode: null,
          signal: null,
          timedOut: true,
          stdout: Buffer.concat(stdoutChunks).toString('utf8'),
          stderr: Buffer.concat(stderrChunks).toString('utf8'),
          durationMs: Date.now() - startTime,
          truncated,
          spawnError: null
        });
      }, 5000);
    }, validTimeout);

    child.on('error', (err) => {
      clearTimeout(timer);
      if (graceTimer) clearTimeout(graceTimer);
      doResolve({
        exitCode: null,
        signal: null,
        timedOut,
        stdout: Buffer.concat(stdoutChunks).toString('utf8'),
        stderr: err.message || String(err),
        durationMs: Date.now() - startTime,
        truncated,
        spawnError: err
      });
    });

    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (graceTimer) clearTimeout(graceTimer);
      doResolve({
        exitCode: code,
        signal,
        timedOut,
        stdout: Buffer.concat(stdoutChunks).toString('utf8'),
        stderr: Buffer.concat(stderrChunks).toString('utf8'),
        durationMs: Date.now() - startTime,
        truncated,
        spawnError: null
      });
    });
  });
}

const SLUG_REGEX = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const REF_REGEX = /^[A-Za-z0-9][A-Za-z0-9._\/-]*$/;

function validateRef(val, name) {
  if (val !== undefined && val !== null) {
    if (typeof val !== 'string' || val.trim() === '' || val.startsWith('-') || /\s/.test(val) || val.includes('..') || !REF_REGEX.test(val)) {
      throw new TirionError(`Invalid ${name}: ${val}`);
    }
  }
}

export async function worktreeAdd({ slug, branch, from, cwd = process.cwd(), bin, timeoutMs = 30000 } = {}) {
  if (!slug || !SLUG_REGEX.test(slug)) {
    throw new TirionError(`Invalid slug: ${slug}`);
  }
  validateRef(branch, 'branch');
  validateRef(from, 'from');

  const cmd = [...resolveBin(bin), 'worktree', 'add', slug];
  if (branch) cmd.push('--branch', branch);
  if (from) cmd.push('--from', from);
  cmd.push('--json');

  const res = await runProcess(cmd, { cwd, timeoutMs });
  if (res.spawnError || res.exitCode !== 0) {
    const errText = redact(res.stderr || res.stdout || (res.spawnError ? res.spawnError.message : 'Unknown error'));
    return { ok: false, slug: slug || '', status: 'error', branch: branch || null, path: '', startCommit: '', error: errText };
  }

  try {
    const parsed = parseJsonLoose(res.stdout);
    const wt = parsed?.data?.worktrees?.[0];
    if (!wt) {
      return { ok: false, slug, status: 'error', branch: branch || null, path: '', startCommit: '', error: 'No worktree data returned' };
    }
    const status = wt.status || 'unknown';
    const error = wt.error || null;
    const ok = status === 'ready' && !error;
    return {
      ok,
      slug: wt.slug || slug,
      status,
      branch: wt.branch || branch || null,
      path: wt.path || '',
      startCommit: wt.start_commit || '',
      error
    };
  } catch (err) {
    return { ok: false, slug, status: 'error', branch: branch || null, path: '', startCommit: '', error: err.message };
  }
}

export async function worktreeList({ cwd = process.cwd(), bin, timeoutMs = 30000 } = {}) {
  const cmd = [...resolveBin(bin), 'worktree', 'list', '--json'];
  const res = await runProcess(cmd, { cwd, timeoutMs });
  if (res.spawnError || res.exitCode !== 0) {
    return { ok: false, worktrees: [], error: redact(res.stderr || res.stdout || 'List failed') };
  }

  try {
    const parsed = parseJsonLoose(res.stdout);
    const list = Array.isArray(parsed?.data) ? parsed.data : [];
    const worktrees = list.map(w => ({
      slug: w.slug || '',
      branch: w.branch || '',
      path: w.path || '',
      dirty: typeof w.dirty === 'number' ? w.dirty : 0,
      ahead: typeof w.ahead === 'number' ? w.ahead : 0,
      kept: w.kept !== undefined ? Boolean(w.kept) : true
    }));
    return { ok: true, worktrees };
  } catch (err) {
    return { ok: false, worktrees: [], error: err.message };
  }
}

export async function worktreeRemove({ slug, cwd = process.cwd(), bin, timeoutMs = 30000 } = {}) {
  if (!slug || !SLUG_REGEX.test(slug)) {
    throw new TirionError(`Invalid slug: ${slug}`);
  }
  const cmd = [...resolveBin(bin), 'worktree', 'remove', slug, '--json'];
  const res = await runProcess(cmd, { cwd, timeoutMs });
  if (res.spawnError || res.exitCode !== 0) {
    const errText = redact(res.stderr || res.stdout || 'Remove failed');
    return { ok: false, slug, status: 'error', path: '', error: errText };
  }

  try {
    const parsed = parseJsonLoose(res.stdout);
    const wt = parsed?.data?.worktrees?.[0];
    if (!wt) {
      return { ok: false, slug, status: 'error', path: '', error: 'No worktree remove data returned' };
    }
    const status = wt.status || 'unknown';
    const error = wt.error || null;
    const ok = status === 'removed' && !error;
    return {
      ok,
      slug: wt.slug || slug,
      status,
      path: wt.path || '',
      error
    };
  } catch (err) {
    return { ok: false, slug, status: 'error', path: '', error: err.message };
  }
}

export async function secretsScan({ target = '.', targets = null, cwd = process.cwd(), untracked = false, noExamples = false, bin, timeoutMs = 30000 } = {}) {
  let cleanTargets;
  if (Array.isArray(targets)) {
    cleanTargets = targets.map((t) => String(t || '').trim()).filter(Boolean);
    if (cleanTargets.length === 0) {
      return {
        ok: true,
        outcome: 'clean',
        complete: true,
        scannedFiles: 0,
        processedFiles: 0,
        selectedFiles: 0,
        incompleteFiles: 0,
        findings: [],
        omittedFindings: 0,
        error: null
      };
    }
  } else {
    if (target !== undefined && target !== null) {
      if (typeof target !== 'string' || target.trim() === '') {
        throw new TirionError(`Invalid target: ${target}`);
      }
    }
    cleanTargets = [target || '.'];
  }
  const baseArgs = [...resolveBin(bin), 'secrets', 'scan', '--format', 'json', '--no-progress'];
  if (untracked) baseArgs.push('--untracked');
  if (noExamples) baseArgs.push('--no-examples');

  // `tirion secrets scan` accepts at most one [PATH]; scan each target in its own
  // invocation so a multi-target request never silently drops targets.
  if (cleanTargets.length > 1) {
    const parts = [];
    for (const scanTarget of cleanTargets) {
      const part = await runSecretsScanOne([...baseArgs, '--', scanTarget], { cwd, timeoutMs });
      if (!part.ok) return part;
      parts.push(part);
    }
    return mergeSecretsScanResults(parts);
  }

  return runSecretsScanOne([...baseArgs, '--', cleanTargets[0]], { cwd, timeoutMs });
}

async function runSecretsScanOne(cmd, { cwd, timeoutMs }) {
  const res = await runProcess(cmd, { cwd, timeoutMs });
  const emptyDefaults = {
    ok: false,
    outcome: 'error',
    complete: false,
    scannedFiles: 0,
    processedFiles: 0,
    selectedFiles: 0,
    incompleteFiles: 0,
    findings: [],
    omittedFindings: 0,
    error: redact(res.stderr || res.stdout || 'Secrets scan failed')
  };

  if (res.spawnError || res.exitCode !== 0) {
    // Sometimes scan findings exit with non-zero or specific outcomes, but if stdout parses as json with outcome findings, handle it.
    if (!res.stdout || res.stdout.trim() === '') {
      return emptyDefaults;
    }
  }

  try {
    const parsed = parseJsonLoose(res.stdout);
    const data = parsed?.data || parsed;
    const outcome = data?.outcome || 'clean';
    const rawFindings = Array.isArray(data?.findings) ? data.findings : [];
    const findings = rawFindings.map(f => ({
      path: f.path || '',
      line: typeof f.line === 'number' ? f.line : (f.line ? Number(f.line) : null),
      column: typeof f.unicode_column === 'number' ? f.unicode_column : (typeof f.byte_column === 'number' ? f.byte_column : null),
      ruleId: f.rule_id || f.ruleId || '',
      name: f.name || '',
      provider: f.provider || '',
      origin: f.origin || ''
    }));

    return {
      ok: true,
      outcome,
      complete: data?.incomplete_files === 0,
      scannedFiles: data?.scanned_files ?? 0,
      processedFiles: data?.processed_files ?? 0,
      selectedFiles: data?.selected_files ?? 0,
      incompleteFiles: data?.incomplete_files ?? 0,
      findings,
      omittedFindings: data?.omitted_findings ?? 0,
      error: null
    };
  } catch (err) {
    if (res.spawnError || res.exitCode !== 0) {
      return emptyDefaults;
    }
    return {
      ...emptyDefaults,
      error: err.message
    };
  }
}

function mergeSecretsScanResults(parts) {
  if (parts.length === 1) return parts[0];
  let scannedFiles = 0;
  let processedFiles = 0;
  let selectedFiles = 0;
  let incompleteFiles = 0;
  let omittedFindings = 0;
  let complete = true;
  const findings = [];
  for (const part of parts) {
    scannedFiles += part.scannedFiles;
    processedFiles += part.processedFiles;
    selectedFiles += part.selectedFiles;
    incompleteFiles += part.incompleteFiles;
    omittedFindings += part.omittedFindings;
    if (!part.complete) complete = false;
    findings.push(...part.findings);
  }
  return {
    ok: true,
    outcome: findings.length > 0 ? 'findings' : 'clean',
    complete,
    scannedFiles,
    processedFiles,
    selectedFiles,
    incompleteFiles,
    findings,
    omittedFindings,
    error: null
  };
}

export async function savings({ cwd = process.cwd(), scope = 'workspace', bin, timeoutMs = 30000 } = {}) {
  if (scope !== 'workspace' && scope !== 'all') {
    throw new TirionError(`Invalid savings scope: ${scope}`);
  }
  const cmd = [...resolveBin(bin), 'savings', '--scope', scope, '--json'];
  const res = await runProcess(cmd, { cwd, timeoutMs });
  const emptyDefaults = {
    ok: false,
    estimatedUsd: 0,
    estimatedUsdMicros: 0,
    measuredPartUsdMicros: 0,
    inputBytes: 0,
    pricedEvents: 0,
    eligibleEvents: 0,
    scope: null,
    error: redact(res.stderr || res.stdout || 'Savings failed')
  };

  if (res.spawnError || res.exitCode !== 0) {
    if (!res.stdout || res.stdout.trim() === '') {
      return emptyDefaults;
    }
  }

  try {
    const parsed = parseJsonLoose(res.stdout);
    const data = parsed?.data || parsed;
    const micros = data?.estimated_usd_micros ?? 0;
    const measuredMicros = data?.measured_part_usd_micros ?? 0;
    const inputBytes = data?.byte_totals?.model_input ?? 0;
    const coverage = data?.usd_coverage || {};

    return {
      ok: true,
      estimatedUsd: micros / 1e6,
      estimatedUsdMicros: micros,
      measuredPartUsdMicros: measuredMicros,
      inputBytes,
      pricedEvents: coverage.priced_events ?? 0,
      eligibleEvents: coverage.eligible_events ?? 0,
      scope: data?.scope ?? null,
      error: null
    };
  } catch (err) {
    if (res.spawnError || res.exitCode !== 0) {
      return emptyDefaults;
    }
    return {
      ...emptyDefaults,
      error: err.message
    };
  }
}

export function summarizeUsage(usage) {
  if (!usage) return null;
  const turn = usage.turn || {};
  const refMicros = usage.reference_cost_usd_micros ?? turn.estimated_usd_micros ?? null;
  return {
    provider: usage.provider || turn.provider || null,
    model: usage.effective_model || usage.model || turn.effective_model || null,
    configuredModel: usage.configured_model || turn.configured_model || null,
    inputTokens: turn.input_tokens ?? usage.input_tokens ?? 0,
    outputTokens: turn.output_tokens ?? usage.output_tokens ?? 0,
    cachedInputTokens: turn.cached_input_tokens ?? usage.cached_input_tokens ?? 0,
    referenceCostUsd: refMicros != null ? refMicros / 1e6 : null,
    referenceCostUsdMicros: refMicros,
    usdOrigin: usage.usd_origin || turn.usd_origin || null,
    pricedProviderCalls: turn.priced_provider_calls ?? usage.priced_provider_calls ?? 0,
    providerRequestAttempts: turn.provider_request_attempts ?? usage.provider_request_attempts ?? 0,
    modelSteps: usage.model_steps ?? turn.model_steps ?? 0
  };
}

export async function runHeadless({
  prompt,
  promptFile,
  cwd = process.cwd(),
  timeoutSec = 300,
  profile,
  model,
  access = 'workspace',
  permissionMode = 'fail-on-ask',
  resume,
  outputPath,
  extraArgs = [],
  env,
  bin
} = {}) {
  if ((!prompt && !promptFile) || (prompt && promptFile)) {
    throw new TirionError('Provide exactly one of prompt or promptFile');
  }
  if (prompt !== undefined && prompt !== null && typeof prompt === 'string' && prompt.trim() === '') {
    throw new TirionError('Prompt cannot be empty');
  }
  if (promptFile !== undefined && promptFile !== null && typeof promptFile === 'string' && promptFile.trim() === '') {
    throw new TirionError('promptFile cannot be empty');
  }
  if (!cwd || typeof cwd !== 'string' || cwd.trim() === '') {
    throw new TirionError('cwd is required and must be a non-empty string');
  }
  const resolvedCwd = path.resolve(cwd);

  if (typeof timeoutSec !== 'number' || !Number.isFinite(timeoutSec) || timeoutSec < 0.05) {
    throw new TirionError(`Invalid timeoutSec: ${timeoutSec}`);
  }

  if (resume !== undefined && resume !== null) {
    if (typeof resume !== 'string' || resume.trim() === '' || resume.startsWith('-')) {
      throw new TirionError(`Invalid resume: ${resume}`);
    }
  }

  if (outputPath !== undefined && outputPath !== null) {
    if (typeof outputPath !== 'string' || outputPath.trim() === '') {
      throw new TirionError(`Invalid outputPath: ${outputPath}`);
    }
  }

  // Free-lane guard
  if ((profile && !model) || (!profile && model)) {
    throw new TirionError('Both profile and model must be specified together');
  }
  if (profile || model) {
    const isAllowlisted = FREE_LANE_ALLOWLIST.some(item => item.profile === profile && item.model === model);
    if (!isAllowlisted || profile.includes('fortytwo')) {
      throw new TirionError(`Forbidden paid or non-allowlisted lane: profile=${profile}, model=${model}`);
    }
  }

  // Network & dangerous args guard
  if (!Array.isArray(extraArgs)) {
    throw new TirionError('extraArgs must be an array');
  }
  for (const arg of extraArgs) {
    if (typeof arg !== 'string') {
      throw new TirionError(`extraArgs entry must be a string, got ${typeof arg}`);
    }
    if (
      arg === '--allow-network' ||
      arg.startsWith('--allow-network=') ||
      arg === '--yes' ||
      arg === '--yolo' ||
      arg.startsWith('--dangerously-')
    ) {
      throw new TirionError(`Forbidden flag in extraArgs: ${arg}`);
    }
  }

  const validAccess = ['manual', 'workspace', 'auto', 'full'];
  if (!validAccess.includes(access)) {
    throw new TirionError(`Invalid access level: ${access}`);
  }
  const validModes = ['allow-and-record', 'fail-on-ask'];
  if (!validModes.includes(permissionMode)) {
    throw new TirionError(`Invalid permissionMode: ${permissionMode}`);
  }

  let promptArg = prompt;
  if (promptFile) {
    let rawPath = promptFile.trim();
    if (rawPath.startsWith('@')) {
      rawPath = rawPath.slice(1);
    }
    const absPromptPath = path.resolve(resolvedCwd, rawPath);
    promptArg = '@' + absPromptPath;
  }

  const cmd = [...resolveBin(bin)];
  cmd.push('--prompt', promptArg);
  cmd.push('--cd', resolvedCwd);
  cmd.push('--access', access);
  cmd.push('--format', 'result-json');
  cmd.push('--prompt-permission-mode', permissionMode);
  cmd.push('--timeout', String(timeoutSec));

  if (profile && model) {
    cmd.push('--build-provider-profile', profile);
    cmd.push('--build-base-model', model);
  }
  if (resume) {
    cmd.push('--resume', resume);
  }
  if (outputPath) {
    cmd.push('-o', outputPath);
  }
  cmd.push(...extraArgs);

  const timeoutMs = Math.round(timeoutSec * 1000);
  const res = await runProcess(cmd, { cwd: resolvedCwd, timeoutMs, env });

  let parsed = null;
  let parseError = null;
  if (res.stdout && res.stdout.trim() !== '') {
    try {
      parsed = parseJsonLoose(res.stdout);
    } catch (err) {
      parseError = err.message;
    }
  }

  const outcomeStatus = parsed?.outcome?.status || parsed?.status || null;
  const isCompleted = outcomeStatus === 'completed';
  const ok = !res.timedOut && res.exitCode === 0 && isCompleted;

  const sessionId = parsed?.session_id || parsed?.sessionId || null;
  const exitClassification = parsed?.exit_classification || parsed?.exitClassification || null;
  const finalText = parsed?.final_text || parsed?.finalText || '';
  const stopReason = parsed?.stop_reason || parsed?.stopReason || null;
  const tools = parsed?.tools || null;
  const permissions = parsed?.permissions || null;
  const usage = summarizeUsage(parsed?.usage || parsed);

  let error = null;
  if (res.spawnError) {
    error = redact(res.spawnError.message);
  } else if (res.timedOut) {
    error = 'Process timed out';
  } else if (res.exitCode !== 0) {
    error = redact(res.stderr || res.stdout || `Exit code ${res.exitCode}`);
  } else if (parseError && !isCompleted) {
    error = redact(parseError);
  }

  return {
    ok,
    exitCode: res.exitCode,
    timedOut: res.timedOut,
    durationMs: res.durationMs,
    sessionId,
    outcome: outcomeStatus,
    exitClassification,
    finalText,
    stopReason,
    tools,
    permissions,
    usage,
    parsed,
    stdout: res.stdout,
    stderr: res.stderr,
    truncated: res.truncated,
    error
  };
}
