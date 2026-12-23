import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { redact, redactWithCount } from './state.js';
import { maskSource } from './scout.js';
import { worktreeAdd } from './tirion.js';
import { agentSay, toolCall } from './chat-log.js';

export class AutopsyError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AutopsyError';
  }
}

export function stripSilencer(source, { line, kind } = {}) {
  if (typeof source !== 'string') {
    throw new AutopsyError('source must be a string');
  }
  const lines = source.split(/\r?\n/);
  const lineIdx = Number(line) - 1;
  if (!Number.isInteger(lineIdx) || lineIdx < 0 || lineIdx >= lines.length) {
    throw new AutopsyError(`Invalid line number: ${line}`);
  }
  const originalLine = lines[lineIdx];
  const eol = source.includes('\r\n') ? '\r\n' : '\n';

  if (kind === 'HOLLOW_TEST') {
    return { text: source, changed: false, removed: null };
  }

  const masked = maskSource(source);
  const codeLine = masked.code.split(/\r?\n/)[lineIdx];
  const commentLine = masked.comment.split(/\r?\n/)[lineIdx];

  if (['ESLINT_DISABLE', 'NOSONAR', 'TS_IGNORE', 'TS_NOCHECK', 'TS_EXPECT_ERROR'].includes(kind)) {
    const patterns = {
      ESLINT_DISABLE: /(?:\/\/|\/\*)\s*eslint-disable(?:-next-line|-line)?\b/,
      NOSONAR: /\bNOSONAR\b/,
      TS_IGNORE: /(?:\/\/|\/\*)\s*@ts-ignore\b/,
      TS_NOCHECK: /(?:\/\/|\/\*)\s*@ts-nocheck\b/,
      TS_EXPECT_ERROR: /(?:\/\/|\/\*)\s*@ts-expect-error\b/
    };
    const pat = patterns[kind];
    if (!pat || !pat.test(commentLine)) {
      throw new AutopsyError(`Silencer ${kind} not found in comment on line ${line}`);
    }

    if (commentLine.includes('/*') && !commentLine.includes('*/') && !commentLine.trim().startsWith('/*')) {
      throw new AutopsyError('Unsupported multi-line comment silencer');
    }

    const trimmed = originalLine.trim();
    const isOnlyComment = (trimmed.startsWith('//') || trimmed.startsWith('/*')) && (commentLine.trim().length > 0 && commentLine.trim() === originalLine.trim());

    if (isOnlyComment) {
      lines.splice(lineIdx, 1);
      let result = lines.join(eol);
      if (source.includes('\r\n') && !result.includes('\r\n')) {
        result += '\r\n';
      }
      return { text: result, changed: true, removed: commentLine.trim() };
    } else {
      const commentStartIdx = Math.min(
        originalLine.indexOf('//') !== -1 ? originalLine.indexOf('//') : Infinity,
        originalLine.indexOf('/*') !== -1 ? originalLine.indexOf('/*') : Infinity
      );
      if (commentStartIdx !== Infinity) {
        const removedText = originalLine.slice(commentStartIdx).trim();
        const codePart = originalLine.slice(0, commentStartIdx).trimEnd();
        const blockCommentMatch = originalLine.match(/\/\*.*?\*\//);
        if (blockCommentMatch) {
          const before = originalLine.slice(0, blockCommentMatch.index).trimEnd();
          const after = originalLine.slice(blockCommentMatch.index + blockCommentMatch[0].length).trimStart();
          const combined = [before, after].filter(Boolean).join(' ');
          lines[lineIdx] = combined;
        } else {
          lines[lineIdx] = codePart;
        }
        return { text: lines.join(eol), changed: true, removed: removedText };
      }
    }
  }

  if (kind === 'AS_ANY') {
    const asAnyRegex = /\bas\s+any\b/;
    if (!asAnyRegex.test(codeLine)) {
      throw new AutopsyError(`Silencer AS_ANY not found in code on line ${line}`);
    }
    const match = codeLine.match(asAnyRegex);
    const mIdx = match.index;
    const origMatch = originalLine.slice(mIdx, mIdx + match[0].length);

    let start = mIdx;
    let end = mIdx + match[0].length;
    if (start > 0 && /\s/.test(originalLine[start - 1])) {
      start--;
    }
    const updatedLine = originalLine.slice(0, start) + originalLine.slice(end);
    const cleaned = updatedLine.replace(/\s{2,}/g, ' ');
    lines[lineIdx] = cleaned;
    return { text: lines.join(eol), changed: true, removed: origMatch };
  }

  if (kind === 'TEST_SKIP' || kind === 'TEST_ONLY') {
    const skipRegex = /(?:(?<![.\w$])(?:it|test|describe|context|suite)\s*\.\s*(?:skip|only)\b|(?<![.\w$])(?:xit|xtest|xdescribe|fit|fdescribe)\b)/;
    if (!skipRegex.test(codeLine)) {
      throw new AutopsyError(`Silencer ${kind} not found on line ${line}`);
    }

    let updated = originalLine;
    let removedToken = '';
    if (/(?<![.\w$])xit\b/.test(codeLine)) {
      updated = updated.replace(/(?<![.\w$])xit\b/, 'it');
      removedToken = 'xit';
    } else if (/(?<![.\w$])xtest\b/.test(codeLine)) {
      updated = updated.replace(/(?<![.\w$])xtest\b/, 'test');
      removedToken = 'xtest';
    } else if (/(?<![.\w$])xdescribe\b/.test(codeLine)) {
      updated = updated.replace(/(?<![.\w$])xdescribe\b/, 'describe');
      removedToken = 'xdescribe';
    } else if (/(?<![.\w$])fit\b/.test(codeLine)) {
      updated = updated.replace(/(?<![.\w$])fit\b/, 'it');
      removedToken = 'fit';
    } else if (/(?<![.\w$])fdescribe\b/.test(codeLine)) {
      updated = updated.replace(/(?<![.\w$])fdescribe\b/, 'describe');
      removedToken = 'fdescribe';
    } else if (/\.skip\b/.test(codeLine)) {
      updated = updated.replace(/\.skip\b/, '');
      removedToken = '.skip';
    } else if (/\.only\b/.test(codeLine)) {
      updated = updated.replace(/\.only\b/, '');
      removedToken = '.only';
    }

    if (updated === originalLine) {
      throw new AutopsyError(`Silencer ${kind} not found on line ${line}`);
    }

    lines[lineIdx] = updated;
    return { text: lines.join(eol), changed: true, removed: removedToken };
  }

  throw new AutopsyError(`Unknown or unsupported silencer kind: ${kind}`);
}

export const ENV_ERROR_REGEX = new RegExp([
  'missing required env',
  'required environment variable',
  'environment variable .*?(?:not set|missing)',
  'process\\.env\\.[A-Z0-9_]+ is not defined',
  'Cannot find module',
  'Cannot find package',
  'MODULE_NOT_FOUND',
  'ERR_MODULE_NOT_FOUND',
  'cjs/loader',
  'esm/loader',
  'is not recognized as an internal or external command',
  'command not found',
  'could not determine executable to run',
  'ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL',
  'spawn .* ENOENT',
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'getaddrinfo',
  'fetch failed',
  'network error',
  'cannot connect to the docker daemon',
  'docker daemon'
].join('|'), 'i');

export function isEnvErrorOutput(text = '', exitCode = null, error = null) {
  if (exitCode === 127) return true;
  const combined = [text, error].filter(Boolean).join('\n');
  if (!combined) return false;
  return ENV_ERROR_REGEX.test(combined);
}

export function detectPackageManager(targetDir) {
  if (!targetDir || typeof targetDir !== 'string') return 'npm';
  if (fs.existsSync(path.join(targetDir, 'pnpm-lock.yaml'))) return 'pnpm';
  if (fs.existsSync(path.join(targetDir, 'yarn.lock'))) return 'yarn';
  return 'npm';
}

function resolveBinPath(rootDir, runnerName) {
  const isWin = process.platform === 'win32';
  const binDir = path.join(rootDir, 'node_modules', '.bin');
  const candidates = isWin
    ? [`${runnerName}.cmd`, `${runnerName}.exe`, `${runnerName}.ps1`, runnerName]
    : [runnerName];
  for (const cand of candidates) {
    const p = path.join(binDir, cand);
    if (fs.existsSync(p)) return p;
  }
  // Fallback: check pnpm store virtual layout or direct package dir
  const pkgJson = path.join(rootDir, 'node_modules', runnerName, 'package.json');
  if (fs.existsSync(pkgJson)) return path.join(rootDir, 'node_modules', runnerName);
  return null;
}

function isEmptyOrStubNodeModules(nmPath, requiredRunner = null, packageManager = 'npm') {
  let stat;
  try {
    stat = fs.lstatSync(nmPath);
  } catch {
    return true;
  }
  if (stat.isSymbolicLink()) {
    try {
      const targetStat = fs.statSync(nmPath);
      if (!targetStat.isDirectory()) return true;
    } catch {
      return true; // dangling symlink/junction
    }
  } else if (!stat.isDirectory()) {
    return true;
  }
  if (requiredRunner && !resolveBinPath(path.dirname(nmPath), requiredRunner)) {
    return true;
  }
  if (packageManager === 'pnpm') {
    const pnpmDir = path.join(nmPath, '.pnpm');
    const binDir = path.join(nmPath, '.bin');
    if (!fs.existsSync(pnpmDir) && !fs.existsSync(binDir)) {
      return true;
    }
  }
  try {
    const entries = fs.readdirSync(nmPath);
    if (entries.length === 0) return true;
  } catch {
    return true;
  }
  return false;
}

function safeReplaceWithLink(srcNm, dstNm) {
  const linkType = process.platform === 'win32' ? 'junction' : 'dir';
  if (fs.existsSync(dstNm) || isLstatPresent(dstNm)) {
    const st = fs.lstatSync(dstNm);
    if (st.isSymbolicLink()) {
      fs.unlinkSync(dstNm);
    } else if (st.isDirectory()) {
      // Only remove empty/stub dirs inside worktree (never real large trees)
      fs.rmSync(dstNm, { recursive: true, force: true });
    } else {
      fs.unlinkSync(dstNm);
    }
  }
  fs.symlinkSync(srcNm, dstNm, linkType);
}

function isLstatPresent(p) {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

function inferRequiredRunner(command, packageJson = {}, lane = 'C') {
  if (command) {
    const cmdLine = [command.cmd, ...(command.args || [])].join(' ');
    for (const r of ['vitest', 'jest', 'mocha', 'eslint', 'tsc']) {
      if (new RegExp(`\\b${r}\\b`, 'i').test(cmdLine)) return r;
    }
  }
  const scripts = packageJson?.scripts || {};
  if (lane === 'A') {
    if (scripts.lint && /\beslint\b/i.test(scripts.lint)) return 'eslint';
    if (!scripts.lint) return 'eslint';
  } else if (lane === 'B') {
    const tc = scripts.typecheck || scripts['type-check'] || '';
    if (tc && /\btsc\b/i.test(tc)) return 'tsc';
    if (!tc) return 'tsc';
  } else if (lane === 'C') {
    const t = scripts.test || '';
    if (/\bnode\s+--test\b/i.test(t)) return null;
    for (const r of ['vitest', 'jest', 'mocha']) {
      if (new RegExp(`\\b${r}\\b`, 'i').test(t)) return r;
    }
  }
  return null;
}

export function repairWorktreeDeps({ targetDir, wtPath, itemFile = null, lane = 'C', command = null } = {}) {
  const resolvedTarget = path.resolve(targetDir);
  const resolvedWt = path.resolve(wtPath);
  const packageManager = detectPackageManager(resolvedTarget);

  let pkg = {};
  try {
    const pkgPath = path.join(resolvedWt, 'package.json');
    const fallbackPkgPath = path.join(resolvedTarget, 'package.json');
    const usePath = fs.existsSync(pkgPath) ? pkgPath : fallbackPkgPath;
    if (fs.existsSync(usePath)) {
      pkg = JSON.parse(fs.readFileSync(usePath, 'utf8'));
    }
  } catch {
    pkg = {};
  }

  const requiredRunner = inferRequiredRunner(command, pkg, lane);
  const targetNm = path.join(resolvedTarget, 'node_modules');
  const wtNm = path.join(resolvedWt, 'node_modules');
  const actions = [];

  if (fs.existsSync(targetNm) && isEmptyOrStubNodeModules(wtNm, requiredRunner, packageManager)) {
    const targetHasRunner = !requiredRunner || Boolean(resolveBinPath(resolvedTarget, requiredRunner));
    if (targetHasRunner || !isLstatPresent(wtNm)) {
      try {
        safeReplaceWithLink(targetNm, wtNm);
        actions.push(`linked:${packageManager}:root`);
      } catch (err) {
        return {
          ok: false,
          packageManager,
          requiredRunner,
          actions,
          reason: `Failed to link node_modules: ${redact(err.message || String(err))}`
        };
      }
    }
  }

  // Handle pnpm/monorepo package-level node_modules if item lives under a workspace package
  if (itemFile && packageManager === 'pnpm') {
    const parts = itemFile.replace(/\\/g, '/').split('/');
    for (let i = parts.length - 1; i >= 1; i--) {
      const relPkgDir = parts.slice(0, i).join('/');
      const targetSubNm = path.join(resolvedTarget, relPkgDir, 'node_modules');
      const wtSubNm = path.join(resolvedWt, relPkgDir, 'node_modules');
      if (fs.existsSync(targetSubNm) && isEmptyOrStubNodeModules(wtSubNm, null, packageManager)) {
        if (fs.existsSync(path.join(resolvedWt, relPkgDir))) {
          try {
            safeReplaceWithLink(targetSubNm, wtSubNm);
            actions.push(`linked:pnpm:${relPkgDir}`);
          } catch (err) {
            return {
              ok: false,
              packageManager,
              requiredRunner,
              actions,
              reason: `Failed to link ${relPkgDir}/node_modules: ${redact(err.message || String(err))}`
            };
          }
        }
      }
    }
  }

  if (requiredRunner) {
    const rootBin = resolveBinPath(resolvedWt, requiredRunner);
    let subBin = null;
    if (!rootBin && itemFile) {
      const parts = itemFile.replace(/\\/g, '/').split('/');
      for (let i = parts.length - 1; i >= 1; i--) {
        const subDir = path.join(resolvedWt, ...parts.slice(0, i));
        subBin = resolveBinPath(subDir, requiredRunner);
        if (subBin) break;
      }
    }
    if (!rootBin && !subBin) {
      return {
        ok: false,
        packageManager,
        requiredRunner,
        actions,
        reason: `Missing required runner '${requiredRunner}' (${packageManager} worktree node_modules unavailable or incomplete)`
      };
    }
  }

  return {
    ok: true,
    packageManager,
    requiredRunner,
    actions,
    reason: null
  };
}

export function detectChecks({ targetDir, file = null, lane = 'C', kind = null } = {}) {
  if (!targetDir || typeof targetDir !== 'string') {
    throw new AutopsyError('targetDir is required');
  }
  const resolvedTarget = path.resolve(targetDir);
  const warnings = [];
  let pkg = {};
  try {
    const pkgPath = path.join(resolvedTarget, 'package.json');
    if (fs.existsSync(pkgPath)) {
      pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    }
  } catch (err) {
    warnings.push(`Failed to parse package.json: ${err.message}`);
  }

  const scripts = pkg.scripts || {};
  const relFile = file ? file.replace(/\\/g, '/') : null;
  const isWin = process.platform === 'win32';
  const npmCmd = isWin ? 'npm.cmd' : 'npm';
  const npxCmd = isWin ? 'npx.cmd' : 'npx';

  if (lane === 'A') {
    if (scripts.lint && typeof scripts.lint === 'string' && scripts.lint.trim().length > 0) {
      return {
        lane,
        commands: [{
          id: 'lint-script',
          cmd: npmCmd,
          args: ['run', 'lint', ...(relFile ? ['--', relFile] : [])],
          source: 'package.json'
        }],
        warnings
      };
    } else {
      return {
        lane,
        commands: [{
          id: 'lint-fallback',
          cmd: npxCmd,
          args: ['--no-install', 'eslint', ...(relFile ? [relFile] : [])],
          source: 'fallback'
        }],
        warnings
      };
    }
  }

  if (lane === 'B') {
    const tcScript = scripts.typecheck || scripts['type-check'];
    if (tcScript && typeof tcScript === 'string') {
      const name = scripts.typecheck ? 'typecheck' : 'type-check';
      return {
        lane,
        commands: [{
          id: 'typecheck-script',
          cmd: npmCmd,
          args: ['run', name],
          source: 'package.json'
        }],
        warnings
      };
    } else {
      return {
        lane,
        commands: [{
          id: 'typecheck-fallback',
          cmd: npxCmd,
          args: ['--no-install', 'tsc', '--noEmit'],
          source: 'fallback'
        }],
        warnings
      };
    }
  }

  if (lane === 'A2') {
    return { lane, commands: [], warnings };
  }

  if (lane === 'C') {
    const testScript = scripts.test || '';
    const binDir = path.join(resolvedTarget, 'node_modules', '.bin');

    if (/node\s+--test\b/.test(testScript)) {
      return {
        lane,
        commands: [{
          id: 'test-script-node',
          cmd: process.execPath,
          args: ['--test', ...(relFile ? [relFile] : [])],
          source: 'package.json'
        }],
        warnings
      };
    }

    if (/\bvitest\b/.test(testScript)) {
      const vitestBin = isWin ? path.join(binDir, 'vitest.cmd') : path.join(binDir, 'vitest');
      if (fs.existsSync(vitestBin)) {
        return {
          lane,
          commands: [{
            id: 'test-script-vitest',
            cmd: vitestBin,
            args: ['run', ...(relFile ? [relFile] : [])],
            source: 'local-bin'
          }],
          warnings
        };
      }
      return {
        lane,
        commands: [{
          id: 'test-script-vitest',
          cmd: npxCmd,
          args: ['--no-install', 'vitest', 'run', ...(relFile ? [relFile] : [])],
          source: 'package.json'
        }],
        warnings
      };
    }
    if (/\bjest\b/.test(testScript)) {
      const jestBin = isWin ? path.join(binDir, 'jest.cmd') : path.join(binDir, 'jest');
      if (fs.existsSync(jestBin)) {
        return {
          lane,
          commands: [{
            id: 'test-script-jest',
            cmd: jestBin,
            args: [...(relFile ? [relFile] : []), '--runInBand'],
            source: 'local-bin'
          }],
          warnings
        };
      }
      return {
        lane,
        commands: [{
          id: 'test-script-jest',
          cmd: npxCmd,
          args: ['--no-install', 'jest', ...(relFile ? [relFile] : []), '--runInBand'],
          source: 'package.json'
        }],
        warnings
      };
    }
    if (/\bmocha\b/.test(testScript)) {
      const mochaBin = isWin ? path.join(binDir, 'mocha.cmd') : path.join(binDir, 'mocha');
      if (fs.existsSync(mochaBin)) {
        return {
          lane,
          commands: [{
            id: 'test-script-mocha',
            cmd: mochaBin,
            args: [...(relFile ? [relFile] : [])],
            source: 'local-bin'
          }],
          warnings
        };
      }
      return {
        lane,
        commands: [{
          id: 'test-script-mocha',
          cmd: npxCmd,
          args: ['--no-install', 'mocha', ...(relFile ? [relFile] : [])],
          source: 'package.json'
        }],
        warnings
      };
    }

    const candidates = ['vitest', 'jest', 'mocha'];
    for (const cand of candidates) {
      const binName = isWin ? `${cand}.cmd` : cand;
      const binPath = path.join(binDir, binName);
      if (fs.existsSync(binPath)) {
        let args = [];
        if (cand === 'vitest') args = ['run', ...(relFile ? [relFile] : [])];
        else if (cand === 'jest') args = [...(relFile ? [relFile] : []), '--runInBand'];
        else if (cand === 'mocha') args = [...(relFile ? [relFile] : [])];

        return {
          lane,
          commands: [{
            id: `local-bin-${cand}`,
            cmd: binPath,
            args,
            source: 'local-bin'
          }],
          warnings
        };
      }
    }

    if (testScript.trim().length > 0) {
      return {
        lane,
        commands: [{
          id: 'test-script',
          cmd: npmCmd,
          args: ['test', ...(relFile ? ['--', relFile] : [])],
          source: 'package.json'
        }],
        warnings
      };
    }

    return {
      lane,
      commands: [{
        id: 'test-fallback-vitest',
        cmd: npxCmd,
        args: ['vitest', 'run', ...(relFile ? [relFile] : [])],
        source: 'fallback'
      }],
      warnings
    };
  }

  throw new AutopsyError(`Unknown lane: ${lane}`);
}

export async function runCommand({ cmd, args = [], cwd = process.cwd(), timeoutMs = 180000, maxOutputBytes = 8192 } = {}) {
  if (!cmd || typeof cmd !== 'string') {
    throw new AutopsyError('cmd must be a non-empty string');
  }
  if (!Array.isArray(args) || !args.every(a => typeof a === 'string')) {
    throw new AutopsyError('args must be an array of strings');
  }
  if (!cwd || typeof cwd !== 'string') {
    throw new AutopsyError('cwd must be a string');
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new AutopsyError('timeoutMs must be finite > 0');
  }
  if (!Number.isInteger(maxOutputBytes) || maxOutputBytes <= 0) {
    throw new AutopsyError('maxOutputBytes must be an integer > 0');
  }

  const startTime = Date.now();
  const isWin = process.platform === 'win32';

  let actualCmd = cmd;
  let actualArgs = [...args];

  if (isWin && (cmd.endsWith('.cmd') || cmd.endsWith('.bat'))) {
    const comSpec = process.env.ComSpec || 'cmd.exe';
    const escapedTokens = [cmd, ...args].map(t => {
      if (/[\s"&|<>^]/.test(t)) {
        return `"${t.replace(/"/g, '""')}"`;
      }
      return t;
    });
    actualCmd = comSpec;
    actualArgs = ['/d', '/s', '/c', escapedTokens.join(' ')];
  }

  return new Promise((resolve) => {
    let settled = false;
    function doResolve(result) {
      if (settled) return;
      settled = true;
      resolve(result);
    }

    let child;
    const childEnv = { ...process.env };
    delete childEnv.NODE_TEST_CONTEXT;
    try {
      child = spawn(actualCmd, actualArgs, {
        cwd: path.resolve(cwd),
        env: childEnv,
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      });
    } catch (err) {
      const errText = redact(err.message || String(err));
      return doResolve({
        ok: false,
        exitCode: 127,
        signal: null,
        timedOut: false,
        stdout: '',
        stderr: errText,
        output: errText,
        durationMs: Date.now() - startTime,
        redactions: 0,
        truncated: false,
        error: errText
      });
    }

    let stdoutBytes = 0;
    let stderrBytes = 0;
    let stdoutChunks = [];
    let stderrChunks = [];
    let truncated = false;

    child.stdout.on('data', (chunk) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes <= maxOutputBytes) {
        stdoutChunks.push(chunk);
      } else {
        truncated = true;
      }
    });

    child.stderr.on('data', (chunk) => {
      stderrBytes += chunk.length;
      if (stderrBytes <= maxOutputBytes) {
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
        if (isWin && child.pid) {
          try {
            const taskkillExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
            const killer = spawn(taskkillExe, ['/PID', String(child.pid), '/T', '/F'], {
              windowsHide: true,
              stdio: 'ignore'
            });
            killer.on('error', () => {});
          } catch {}
        }
        try {
          child.kill('SIGKILL');
        } catch {}
      }

      graceTimer = setTimeout(() => {
        const rawStdout = Buffer.concat(stdoutChunks).toString('utf8');
        const rawStderr = Buffer.concat(stderrChunks).toString('utf8');
        const outR = redactWithCount(rawStdout);
        const errR = redactWithCount(rawStderr);
        const stdout = outR.value;
        const stderr = errR.value;
        const output = [stdout, stderr].filter(Boolean).join('\n');
        const redactions = outR.redactions + errR.redactions;
        doResolve({
          ok: false,
          exitCode: null,
          signal: null,
          timedOut: true,
          stdout,
          stderr,
          output,
          durationMs: Date.now() - startTime,
          redactions,
          truncated,
          error: null
        });
      }, 3000);
    }, timeoutMs);

    child.on('error', (err) => {
      clearTimeout(timer);
      if (graceTimer) clearTimeout(graceTimer);
      const errText = redact(err.message || String(err));
      const rawStdout = Buffer.concat(stdoutChunks).toString('utf8');
      const rawStderr = Buffer.concat(stderrChunks).toString('utf8');
      const stdout = redact(rawStdout);
      const stderr = redact(rawStderr);
      const output = [stdout, stderr, errText].filter(Boolean).join('\n');
      doResolve({
        ok: false,
        exitCode: 127,
        signal: null,
        timedOut,
        stdout,
        stderr,
        output,
        durationMs: Date.now() - startTime,
        redactions: 0,
        truncated,
        error: errText
      });
    });

    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (graceTimer) clearTimeout(graceTimer);

      const rawStdout = Buffer.concat(stdoutChunks).toString('utf8');
      const rawStderr = Buffer.concat(stderrChunks).toString('utf8');
      const outR = redactWithCount(rawStdout);
      const errR = redactWithCount(rawStderr);
      const stdout = outR.value;
      const stderr = errR.value;
      const output = [stdout, stderr].filter(Boolean).join('\n');
      const redactions = outR.redactions + errR.redactions;

      const exitCode = code !== null ? code : 127;
      const ok = exitCode === 0 && !timedOut;

      doResolve({
        ok,
        exitCode,
        signal,
        timedOut,
        stdout,
        stderr,
        output,
        durationMs: Date.now() - startTime,
        redactions,
        truncated,
        error: null
      });
    });
  });
}

export function classifyTestRuns(runs) {
  if (!Array.isArray(runs) || runs.length === 0) {
    throw new AutopsyError('runs must be a non-empty array');
  }

  const normalizedRuns = runs.map(r => {
    const exitCode = r.exitCode !== undefined ? r.exitCode : (r.pass ? 0 : 1);
    const timedOut = Boolean(r.timedOut);
    const output = r.output || [r.stdout, r.stderr].filter(Boolean).join('\n');
    const pass = exitCode === 0 && !timedOut;
    const envError = !pass && isEnvErrorOutput(output, exitCode, r.error);
    return {
      pass,
      envError,
      exitCode,
      timedOut,
      output
    };
  });

  const passes = normalizedRuns.filter(r => r.pass).length;
  const failures = normalizedRuns.filter(r => !r.pass && !r.envError).length;
  const envErrors = normalizedRuns.filter(r => r.envError).length;

  let classification;
  if (normalizedRuns.every(r => r.envError)) {
    classification = 'NEEDS_ENV';
  } else if (normalizedRuns.every(r => r.pass)) {
    classification = 'PASSING';
  } else if (passes === 0) {
    classification = 'BROKEN';
  } else {
    classification = 'FLAKY';
  }

  return {
    classification,
    runs: normalizedRuns.map(r => ({ pass: r.pass, envError: r.envError, exitCode: r.exitCode, timedOut: r.timedOut })),
    passes,
    failures,
    envErrors
  };
}

export async function autopsyItem({ item, targetDir, baseBranch = 'main', shiftId = null, store = null, bin = null, checkTimeoutSec = 180, maxOutputBytes = 8192, runCommandImpl = runCommand, existingWorktree = null, skipStrip = false } = {}) {
  if (!item || !item.id || !item.file || !Number.isInteger(item.line) || !item.kind) {
    throw new AutopsyError('Invalid item descriptor');
  }
  if (!targetDir || typeof targetDir !== 'string') {
    throw new AutopsyError('targetDir required');
  }

  const resolvedTarget = path.resolve(targetDir);
  if (!fs.existsSync(resolvedTarget)) {
    throw new AutopsyError(`targetDir does not exist: ${resolvedTarget}`);
  }

  let lane = item.lane;
  if (!lane) {
    if (item.kind === 'NOSONAR') lane = 'A2';
    else if (item.kind === 'ESLINT_DISABLE') lane = 'A';
    else if (['TS_IGNORE', 'TS_NOCHECK', 'TS_EXPECT_ERROR', 'AS_ANY'].includes(item.kind)) lane = 'B';
    else lane = 'C';
  }

  const checkTimeoutMs = checkTimeoutSec * 1000;

  await agentSay(store, {
    agent: 'Autopsy',
    itemId: item.id,
    text: `Reopening ${item.kind} on ${item.file}:${item.line} (lane ${lane}).`
  });

  if (lane === 'A2') {
    if (store && item.status === 'QUEUED') {
      await store.transition(item.id, 'PARKED_NEEDS_USER', { step: 'autopsy.sonar', data: { reason: 'sonar_proof_unavailable' }, patch: { reason: 'sonar_proof_unavailable' } });
      await store.addInboxEntry({
        itemId: item.id,
        reason: 'sonar_proof_unavailable',
        file: item.file,
        line: item.line,
        risk: item.risk || 'MEDIUM',
        snippetRedacted: item.raw || ''
      });
    }
    return {
      ok: true,
      itemId: item.id,
      lane: 'A2',
      kind: item.kind,
      status: 'PARKED_NEEDS_USER',
      reason: 'sonar_proof_unavailable',
      classify: null,
      check: null,
      worktree: null
    };
  }

  const shortShift = String(shiftId || 'shift').replace(/[^a-z0-9-]/gi, '-').toLowerCase().slice(0, 16);
  const rawSlug = `gs-${shortShift}-${item.id}`;
  const slug = rawSlug.length > 60 ? rawSlug.slice(0, 45) + '-' + Math.abs(hashCode(item.id)).toString(36) : rawSlug;
  const branchSanitized = String(shiftId || 'shift').replace(/[^A-Za-z0-9._\/-]/g, '_');
  const branch = `graveshift/${branchSanitized}/${item.id}`;

  let wtPath;
  let wtBranch;
  if (existingWorktree && typeof existingWorktree === 'string' && fs.existsSync(existingWorktree)) {
    wtPath = existingWorktree;
    wtBranch = item.branch || branch;
  } else if (existingWorktree && typeof existingWorktree === 'object' && existingWorktree.path && fs.existsSync(existingWorktree.path)) {
    wtPath = existingWorktree.path;
    wtBranch = existingWorktree.branch || item.branch || branch;
  } else {
    const wtStarted = Date.now();
    const wt = await worktreeAdd({ slug, branch, from: baseBranch, cwd: resolvedTarget, bin });
    await toolCall(store, {
      agent: 'Autopsy',
      tool: 'git worktree add',
      args: { slug, branch, from: baseBranch },
      ok: Boolean(wt.ok && wt.path),
      result: wt.path || wt.error || 'worktree add failed',
      durationMs: Date.now() - wtStarted,
      itemId: item.id
    });
    if (!wt.ok || !wt.path) {
      return {
        ok: false,
        itemId: item.id,
        lane,
        stage: 'worktree',
        error: redact(wt.error || 'worktree add failed')
      };
    }
    wtPath = wt.path;
    wtBranch = wt.branch || branch;
  }

  const preChecks = detectChecks({ targetDir: wtPath, file: item.file, lane, kind: item.kind });
  const preCmd = preChecks.commands[0] || null;
  const depRepair = repairWorktreeDeps({
    targetDir: resolvedTarget,
    wtPath,
    itemFile: item.file,
    lane,
    command: preCmd
  });
  if (depRepair.actions.length > 0) {
    await toolCall(store, {
      agent: 'Autopsy',
      tool: 'worktree.deps',
      args: { pm: depRepair.packageManager, runner: depRepair.requiredRunner },
      ok: depRepair.ok,
      result: depRepair.actions.join(', '),
      itemId: item.id
    });
  }
  if (!depRepair.ok) {
    const envReason = lane === 'C' ? 'test_needs_env' : 'needs_env';
    if (store) {
      const currentItem = store.getItem(item.id);
      if (currentItem && (currentItem.status === 'QUEUED' || currentItem.status === 'STRIPPED')) {
        await store.transition(item.id, 'PARKED_NEEDS_USER', {
          step: 'autopsy.env',
          data: { reason: envReason, detail: depRepair.reason, packageManager: depRepair.packageManager, requiredRunner: depRepair.requiredRunner },
          patch: { reason: envReason, worktree: wtPath, branch: wtBranch }
        });
        await store.addInboxEntry({
          itemId: item.id,
          reason: envReason,
          file: item.file,
          line: item.line,
          risk: item.risk || 'MEDIUM',
          snippetRedacted: redact(depRepair.reason || ''),
          suggestedAction: `Install dependencies in target repo (${depRepair.packageManager} install) so '${depRepair.requiredRunner}' is available.`
        });
      }
    }
    return {
      ok: true,
      itemId: item.id,
      lane,
      kind: item.kind,
      status: 'PARKED_NEEDS_USER',
      reason: envReason,
      classify: { classification: 'NEEDS_ENV', runs: [], passes: 0, failures: 0, envErrors: 1 },
      check: {
        cmd: preCmd ? [preCmd.cmd, ...preCmd.args].join(' ') : null,
        exitCode: 127,
        timedOut: false,
        classification: 'NEEDS_ENV',
        summary: redact(depRepair.reason || 'NEEDS_ENV'),
        stdout: '',
        stderr: redact(depRepair.reason || ''),
        durationMs: 0
      },
      worktree: { slug, branch: wtBranch, path: wtPath }
    };
  }

  const targetFileRel = item.file.replace(/\\/g, '/');
  const fileFullPath = path.resolve(wtPath, targetFileRel);
  if (!fileFullPath.startsWith(path.resolve(wtPath))) {
    return { ok: false, itemId: item.id, lane, stage: 'strip', error: 'Path traversal denied' };
  }

  let stripped = { changed: false, removed: null };
  if (!skipStrip) {
    let fileContent = '';
    try {
      fileContent = fs.readFileSync(fileFullPath, 'utf8');
    } catch (err) {
      return { ok: false, itemId: item.id, lane, stage: 'strip', error: redact(err.message) };
    }

    try {
      stripped = stripSilencer(fileContent, { line: item.line, kind: item.kind });
      fs.writeFileSync(fileFullPath, stripped.text, 'utf8');
    } catch (err) {
      return { ok: false, itemId: item.id, lane, stage: 'strip', error: redact(err.message) };
    }
  }

  if (store && item.status === 'QUEUED') {
    await store.transition(item.id, 'STRIPPED', {
      step: 'autopsy.strip',
      data: { worktree: wtPath, branch: wtBranch, removed: stripped.removed },
      patch: { worktree: wtPath, branch: wtBranch }
    });
  }

  const { commands } = detectChecks({ targetDir: wtPath, file: item.file, lane, kind: item.kind });
  const checkConfig = commands[0] || { cmd: 'npm', args: ['test'], id: 'default' };
  const cmdLine = [checkConfig.cmd, ...checkConfig.args].join(' ');

  let status = 'PROVEN_FAILING';
  let classify = null;
  let check = null;
  let reason = null;

  if (lane === 'C') {
    const runResults = [];
    let sumDuration = 0;
    for (let i = 0; i < 3; i++) {
      const res = await runCommandImpl({
        cmd: checkConfig.cmd,
        args: checkConfig.args,
        cwd: wtPath,
        timeoutMs: checkTimeoutMs,
        maxOutputBytes
      });
      sumDuration += res.durationMs;
      runResults.push(res);
      const passed = res.exitCode === 0 && !res.timedOut;
      if (!passed && isEnvErrorOutput(res.output, res.exitCode, res.error)) {
        break; // runner never started / env error — do not retry 3x
      }
    }
    classify = classifyTestRuns(runResults);
    const lastRes = runResults[runResults.length - 1];

    let cls = classify.classification;
    if (cls === 'PASSING' && (item.kind === 'HOLLOW_TEST' || (item.kind === 'TEST_SKIP' && item.hasAssertions === false))) {
      cls = 'BROKEN';
    }

    if (cls === 'PASSING') {
      status = 'PROVEN_CLEAN';
    } else if (cls === 'NEEDS_ENV') {
      status = 'PARKED_NEEDS_USER';
      reason = 'test_needs_env';
    } else {
      status = 'PROVEN_FAILING';
    }

    check = {
      cmd: cmdLine,
      exitCode: lastRes.exitCode,
      timedOut: runResults.some(r => r.timedOut),
      classification: cls,
      summary: lastRes.output.split('\n').find(l => l.trim().length > 0) || (cls === 'PASSING' ? 'passed' : 'failed'),
      runs: classify.runs,
      stdout: lastRes.stdout,
      stderr: lastRes.stderr,
      durationMs: sumDuration
    };
  } else {
    const res = await runCommandImpl({
      cmd: checkConfig.cmd,
      args: checkConfig.args,
      cwd: wtPath,
      timeoutMs: checkTimeoutMs,
      maxOutputBytes
    });
    const passed = res.exitCode === 0 && !res.timedOut;
    const isEnvErr = !passed && isEnvErrorOutput(res.output, res.exitCode, res.error);
    if (passed) {
      status = 'PROVEN_CLEAN';
    } else if (isEnvErr) {
      status = 'PARKED_NEEDS_USER';
      reason = 'needs_env';
      classify = { classification: 'NEEDS_ENV', runs: [{ pass: false, envError: true, exitCode: res.exitCode, timedOut: Boolean(res.timedOut) }], passes: 0, failures: 0, envErrors: 1 };
    } else {
      status = 'PROVEN_FAILING';
    }
    check = {
      cmd: cmdLine,
      exitCode: res.exitCode,
      timedOut: res.timedOut,
      ...(isEnvErr ? { classification: 'NEEDS_ENV' } : {}),
      summary: res.output.split('\n').find(l => l.trim().length > 0) || (passed ? 'passed' : `exit ${res.exitCode}`),
      stdout: res.stdout,
      stderr: res.stderr,
      durationMs: res.durationMs
    };
  }

  await toolCall(store, {
    agent: 'Autopsy',
    tool: cmdLine,
    args: { cwd: wtPath, timeoutMs: checkTimeoutMs },
    ok: check.exitCode === 0 && !check.timedOut,
    result: check.summary || check.stderr || `exit ${check.exitCode}`,
    durationMs: check.durationMs,
    itemId: item.id
  });

  if (store) {
    const currentItem = store.getItem(item.id);
    if (currentItem && currentItem.status === 'STRIPPED') {
      const checkSummary = { cmd: cmdLine, argv: [checkConfig.cmd, ...checkConfig.args], exitCode: check.exitCode, summary: check.summary, stderr: check.stderr };
      if (status === 'PROVEN_CLEAN' || status === 'PROVEN_FAILING') {
        await store.transition(item.id, status, {
          step: 'autopsy.check',
          data: { classify, check: { cmd: checkConfig.cmd, exitCode: check.exitCode, summary: check.summary }, worktree: wtPath, branch: wtBranch },
          patch: { classify, check: checkSummary, worktree: wtPath, branch: wtBranch }
        });
      } else if (status === 'PARKED_NEEDS_USER') {
        const parkReason = reason || (lane === 'C' ? 'test_needs_env' : 'needs_env');
        await store.transition(item.id, status, {
          step: 'autopsy.check',
          data: { classify, check: { cmd: checkConfig.cmd, exitCode: check.exitCode, summary: check.summary }, worktree: wtPath, branch: wtBranch, reason: parkReason },
          patch: { classify, check: checkSummary, worktree: wtPath, branch: wtBranch, reason: parkReason }
        });
        await store.addInboxEntry({
          itemId: item.id,
          reason: parkReason,
          file: item.file,
          line: item.line,
          risk: item.risk || 'MEDIUM',
          snippetRedacted: item.raw || ''
        });
      }
    }
  }

  return {
    ok: true,
    itemId: item.id,
    lane,
    kind: item.kind,
    status,
    reason,
    classify,
    check,
    removed: stripped.removed,
    changed: stripped.changed,
    worktree: {
      slug,
      branch: wtBranch,
      path: wtPath
    }
  };
}

export async function runLane({ items = [], targetDir, baseBranch = 'main', shiftId = null, store = null, bin = null, checkTimeoutSec = 180, concurrency = 1, runCommandImpl = runCommand } = {}) {
  if (!Array.isArray(items)) {
    throw new AutopsyError('items must be an array');
  }
  if (!targetDir || typeof targetDir !== 'string') {
    throw new AutopsyError('targetDir required');
  }
  const conc = Number(concurrency);
  if (!Number.isInteger(conc) || conc < 1) {
    throw new AutopsyError('concurrency must be an integer >= 1');
  }

  const results = [];
  let index = 0;

  async function worker() {
    while (index < items.length) {
      const currentIndex = index++;
      const item = items[currentIndex];
      try {
        const res = await autopsyItem({
          item,
          targetDir,
          baseBranch,
          shiftId,
          store,
          bin,
          checkTimeoutSec,
          runCommandImpl
        });
        results[currentIndex] = res;
      } catch (err) {
        results[currentIndex] = {
          ok: false,
          itemId: item?.id ?? null,
          stage: 'thrown',
          error: redact(err.message || String(err))
        };
      }
    }
  }

  const workers = [];
  for (let i = 0; i < Math.min(conc, items.length); i++) {
    workers.push(worker());
  }
  await Promise.all(workers);

  let clean = 0;
  let failing = 0;
  let parked = 0;
  let errors = 0;

  for (const r of results) {
    if (!r.ok) {
      errors++;
    } else if (r.status === 'PROVEN_CLEAN') {
      clean++;
    } else if (r.status === 'PROVEN_FAILING') {
      failing++;
    } else if (r.status === 'PARKED_NEEDS_USER') {
      parked++;
    }
  }

  return {
    ok: true,
    results,
    counts: { clean, failing, parked, errors }
  };
}

function hashCode(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = Math.trunc(hash);
  }
  return hash;
}
