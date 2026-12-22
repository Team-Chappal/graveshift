import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { tirionBin } from './tirion.js';

function checkCommand(cmd, args = ['--version']) {
  try {
    const out = execFileSync(cmd, args, {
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
  const gitRes = checkCommand('git', ['--version']);
  checks.push({
    name: 'git',
    required: true,
    ok: gitRes.ok,
    detail: gitRes.output,
    hint: gitRes.ok ? null : 'Install Git and ensure it is on PATH'
  });

  // 3. Git longpaths (Windows recommendation)
  if (process.platform === 'win32' && gitRes.ok) {
    const lpRes = checkCommand('git', ['config', '--get', 'core.longpaths']);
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
