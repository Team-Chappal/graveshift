import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { tirionBin, secretsScan, runHeadless } from './tirion.js';
import { detectChecks, repairWorktreeDeps } from './autopsy.js';
import { createSonarClient } from './sonar.js';
import { FREE_LANE_ALLOWLIST } from './config.js';
import { redact } from './state.js';

function resolveGitBinary() {
  const candidates = process.platform === 'win32'
    ? [
        path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'cmd', 'git.exe'),
        path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Git', 'cmd', 'git.exe')
      ]
    : ['/usr/bin/git', '/usr/local/bin/git', '/opt/homebrew/bin/git'];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return 'git';
}

function checkCommand(cmd, args = ['--version'], cwd = undefined) {
  try {
    const out = execFileSync(cmd, args, {
      ...(cwd ? { cwd } : {}),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      timeout: 5000
    });
    return { ok: true, output: String(out || '').trim().split(/\r?\n/)[0] };
  } catch (err) {
    return { ok: false, output: err?.message ? String(err.message).split(/\r?\n/)[0] : 'unavailable' };
  }
}

export function runDoctor({ cwd = process.cwd(), targetDir = null, env = process.env } = {}) {
  const checks = [];

  // 1. Node version >= 22.18
  const [maj, min] = process.versions.node.split('.').map(Number);
  const nodeOk = maj > 22 || (maj === 22 && min >= 18);
  checks.push({
    name: 'node',
    required: true,
    ok: nodeOk,
    detail: `v${process.versions.node}`,
    hint: nodeOk ? null : 'Install Node.js >= 22.18.0'
  });

  // 2. Git
  const gitBin = resolveGitBinary();
  const gitRes = checkCommand(gitBin, ['--version']);
  checks.push({
    name: 'git',
    required: true,
    ok: gitRes.ok,
    detail: gitRes.output,
    hint: gitRes.ok ? null : 'Install Git and ensure it is on PATH'
  });

  // 3. Git longpaths (Windows recommendation)
  if (process.platform === 'win32' && gitRes.ok) {
    const lpRes = checkCommand(gitBin, ['config', '--get', 'core.longpaths']);
    const lpOk = lpRes.ok && lpRes.output.toLowerCase() === 'true';
    checks.push({
      name: 'git.longpaths',
      required: false,
      ok: lpOk,
      detail: lpOk ? 'true' : 'not enabled',
      hint: lpOk ? null : 'Run: git config --global core.longpaths true'
    });
  }

  // 4. Tirion binary
  const bin = tirionBin();
  const tirionRes = fs.existsSync(bin)
    ? { ok: true, output: bin }
    : checkCommand(bin, ['--version']);
  checks.push({
    name: 'tirion',
    required: false,
    ok: tirionRes.ok,
    detail: tirionRes.ok ? tirionRes.output : 'not found on PATH or default install path',
    hint: tirionRes.ok ? null : 'Install Tirion CLI or set TIRION_BIN (not required for scan / demo:resume)'
  });

  // 5. GitHub CLI auth
  const ghRes = checkCommand('gh', ['auth', 'status']);
  checks.push({
    name: 'gh.auth',
    required: false,
    ok: ghRes.ok,
    detail: ghRes.ok ? 'authenticated' : 'not logged in or gh unavailable',
    hint: ghRes.ok ? null : 'Run: gh auth login (needed only for automatic draft PR creation)'
  });

  // 6. Free provider key names (NEVER values!)
  const providerKeys = ['GEMINI_API_KEY', 'GROQ_API_KEY', 'OPENROUTER_API_KEY', 'OPENAI_API_KEY'];
  const configuredProviders = providerKeys.filter((k) => typeof env[k] === 'string' && env[k].trim().length > 0);
  checks.push({
    name: 'provider.keys',
    required: false,
    ok: configuredProviders.length > 0,
    detail: configuredProviders.length > 0 ? configuredProviders.join(', ') : 'none set in env',
    hint: configuredProviders.length > 0 ? null : 'Set GEMINI_API_KEY, GROQ_API_KEY, or OPENROUTER_API_KEY in .env (not required for scan / demo:resume)'
  });

  // 7. Sonar token presence (NEVER value!)
  const sonarSet = typeof env.SONAR_TOKEN === 'string' && env.SONAR_TOKEN.trim().length > 0;
  checks.push({
    name: 'sonar.token',
    required: false,
    ok: sonarSet,
    detail: sonarSet ? 'SONAR_TOKEN present' : 'not set (optional)',
    hint: sonarSet ? null : 'Set SONAR_TOKEN in .env to enable SonarQube Cloud enrichment'
  });

  // 8. Target dir check
  const resolvedTarget = targetDir ? path.resolve(cwd, targetDir) : null;
  if (resolvedTarget) {
    const exists = fs.existsSync(resolvedTarget) && fs.statSync(resolvedTarget).isDirectory();
    checks.push({
      name: 'target.dir',
      required: true,
      ok: exists,
      detail: exists ? resolvedTarget : `missing: ${resolvedTarget}`,
      hint: exists ? null : 'Open the repo folder and run graveshift there, or pass --target <dir>'
    });
  }

  // 9. Demo fixture availability
  const demoExists = fs.existsSync(path.join(cwd, 'demo-target', 'package.json'));
  checks.push({
    name: 'demo.fixture',
    required: false,
    ok: demoExists,
    detail: demoExists ? 'demo-target/ ready' : 'missing',
    hint: demoExists ? null : 'Restore demo-target/ directory'
  });

  const requiredOk = checks.filter((c) => c.required).every((c) => c.ok);
  const readyForLive = requiredOk && checks.find((c) => c.name === 'tirion')?.ok === true;
  const readyForDemo = checks.find((c) => c.name === 'node')?.ok === true && demoExists;

  return {
    ok: requiredOk,
    readyForLive,
    readyForDemo,
    platform: process.platform,
    checks
  };
}

/**
 * Live preflight check required before `start --mode live`.
 * Verifies: Tirion binary, one free lane one-file dry run, target git health,
 * check runner resolution (test/lint/typecheck), secrets baseline scan, and
 * target Sonar token/project when target gating is claimed.
 */
export async function runDoctorLive({
  cwd = process.cwd(),
  targetDir = '.',
  config = null,
  env = process.env,
  bin = null,
  requireSonar = null,
  skipLaneProbe = false,
  secretsScanImpl = secretsScan,
  laneDryRunImpl = null,
  sonarClientImpl = null
} = {}) {
  const base = runDoctor({ cwd, targetDir, env });
  const checks = [...base.checks];
  const resolvedTarget = path.resolve(cwd, targetDir || config?.target?.dir || '.');
  const effectiveBin = bin || tirionBin();
  const mustCheckSonar = requireSonar !== null
    ? Boolean(requireSonar)
    : Boolean(config?.targetSonar?.required || (config?.targetSonar?.projectKey && config?.targetSonar?.organization));

  // Make tirion required in live mode
  const tirionCheck = checks.find((c) => c.name === 'tirion');
  if (tirionCheck) {
    tirionCheck.required = true;
    if (!tirionCheck.ok) {
      tirionCheck.hint = 'Install Tirion CLI or set TIRION_BIN before running live mode';
    }
  }

  // 1. Target git health
  let gitOk = false;
  let gitDetail = 'not a git repository';
  const gitBin = resolveGitBinary();
  const insideRes = checkCommand(gitBin, ['rev-parse', '--is-inside-work-tree'], resolvedTarget);
  if (insideRes.ok && insideRes.output === 'true') {
    const shaRes = checkCommand(gitBin, ['rev-parse', '--short', 'HEAD'], resolvedTarget);
    gitOk = shaRes.ok && Boolean(shaRes.output);
    gitDetail = gitOk ? `ok (HEAD ${shaRes.output})` : 'no commits';
  } else if (!insideRes.ok) {
    gitDetail = redact(insideRes.output || 'git check failed');
  }
  checks.push({
    name: 'target.git',
    required: true,
    ok: gitOk,
    detail: gitDetail,
    hint: gitOk ? null : 'Ensure target directory is a valid git repository with at least one commit'
  });

  // 2. Test/lint/typecheck runner resolution
  const enabledLanes = config?.lanes || { A: true, B: true, C: true };
  const laneResults = [];
  for (const lane of ['A', 'B', 'C']) {
    if (enabledLanes[lane] === false) continue;
    const { commands } = detectChecks({ targetDir: resolvedTarget, lane });
    const cmd = commands[0] || null;
    const rep = repairWorktreeDeps({ targetDir: resolvedTarget, wtPath: resolvedTarget, lane, command: cmd });
    laneResults.push({ lane, ok: rep.ok, runner: rep.requiredRunner || cmd?.id || 'default', reason: rep.reason });
  }
  const runnersOk = laneResults.length === 0 || laneResults.every((r) => r.ok);
  const runnerSummary = laneResults.map((r) => `${r.lane}:${r.ok ? 'ok' : `missing(${r.runner})`}`).join(', ');
  checks.push({
    name: 'target.runners',
    required: true,
    ok: runnersOk,
    detail: runnerSummary || 'none enabled',
    hint: runnersOk ? null : 'Install target repo dependencies (npm/pnpm/yarn install) so lint/typecheck/test runners resolve'
  });

  // 3. Secrets baseline scan succeeds
  let baselineOk = false;
  let baselineDetail = 'skipped';
  try {
    const scanRes = await secretsScanImpl({ target: '.', cwd: resolvedTarget, bin: effectiveBin, timeoutMs: 60000 });
    baselineOk = Boolean(scanRes && scanRes.ok);
    baselineDetail = baselineOk
      ? `ok (${(scanRes.findings || []).length} pre-existing finding(s))`
      : redact(scanRes?.error || 'secrets scan failed closed');
  } catch (err) {
    baselineDetail = redact(err?.message || String(err));
  }
  checks.push({
    name: 'secrets.baseline',
    required: true,
    ok: baselineOk,
    detail: baselineDetail,
    hint: baselineOk ? null : 'Fix tirion secrets scan before starting a live shift (never falls back to [])'
  });

  // 4. One free lane one-file dry run
  let laneProbeOk = false;
  let laneProbeDetail = 'no free lane succeeded';
  if (skipLaneProbe) {
    laneProbeOk = true;
    laneProbeDetail = 'skipped by caller';
  } else if (tirionCheck?.ok) {
    const lanes = (config?.modelLanes || FREE_LANE_ALLOWLIST).filter((l) =>
      FREE_LANE_ALLOWLIST.some((a) => a.profile === l.profile && a.model === l.model)
    );
    const probeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-doctor-probe-'));
    try {
      fs.writeFileSync(path.join(probeDir, 'probe.js'), 'export const answer = 42;\n', 'utf8');
      for (const lane of lanes) {
        try {
          const probeRes = laneDryRunImpl
            ? await laneDryRunImpl({ lane, cwd: probeDir, bin: effectiveBin })
            : await runHeadless({
                prompt: 'Read probe.js and reply with only the word OK. Do not edit any file.',
                cwd: probeDir,
                timeoutSec: 45,
                profile: lane.profile,
                model: lane.model,
                permissionMode: 'fail-on-ask',
                bin: effectiveBin
              });
          if (probeRes && probeRes.ok) {
            laneProbeOk = true;
            laneProbeDetail = `ok (${lane.profile}/${lane.model})`;
            break;
          }
          laneProbeDetail = `${lane.profile}/${lane.model} failed (${redact(String(probeRes?.error || probeRes?.exitCode || 'error')).slice(0, 80)})`;
        } catch (err) {
          laneProbeDetail = `${lane.profile}/${lane.model} threw (${redact(err?.message || String(err)).slice(0, 80)})`;
        }
      }
    } finally {
      fs.rmSync(probeDir, { recursive: true, force: true });
    }
  } else {
    laneProbeDetail = 'tirion missing';
  }
  checks.push({
    name: 'lane.dryrun',
    required: true,
    ok: laneProbeOk,
    detail: laneProbeDetail,
    hint: laneProbeOk ? null : 'Ensure at least one free model lane (GROQ_API_KEY / GEMINI_API_KEY / OPENROUTER_API_KEY) responds'
  });

  // 5. Target Sonar token & project check (required whenever target gating is claimed)
  if (mustCheckSonar) {
    const ts = config?.targetSonar || {};
    const tokenPresent = typeof env.SONAR_TOKEN === 'string' && env.SONAR_TOKEN.trim().length > 0;
    const projectSet = Boolean(ts.organization && ts.projectKey);
    let sonarOk = false;
    let sonarDetail = '';
    if (!projectSet) {
      sonarDetail = 'targetSonar.organization/projectKey not set';
    } else if (!tokenPresent) {
      sonarDetail = 'SONAR_TOKEN missing';
    } else {
      const client = sonarClientImpl || createSonarClient({
        hostUrl: ts.hostUrl || 'https://sonarcloud.io',
        organization: ts.organization,
        projectKey: ts.projectKey,
        token: env.SONAR_TOKEN
      });
      const gs = await client.getGateStatus({});
      sonarOk = Boolean(gs && gs.ok);
      sonarDetail = sonarOk
        ? `ok (${ts.projectKey} gate=${gs.gate})`
        : redact(gs?.error || 'target Sonar gate check failed');
    }
    checks.push({
      name: 'sonar.target',
      required: true,
      ok: sonarOk,
      detail: sonarDetail,
      hint: sonarOk ? null : 'Set valid SONAR_TOKEN and targetSonar.organization/projectKey before claiming target Sonar gating'
    });
  }

  const requiredOk = checks.filter((c) => c.required).every((c) => c.ok);
  return {
    ok: requiredOk,
    live: true,
    readyForLive: requiredOk,
    readyForDemo: base.readyForDemo,
    platform: process.platform,
    checks
  };
}
