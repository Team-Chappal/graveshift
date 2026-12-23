import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs, runCli } from '../src/cli.js';
import { runDoctorLive } from '../src/doctor.js';
import { loadDotEnv } from '../src/env.js';
import { ShiftStore } from '../src/state.js';

test('parseArgs parses commands, flags, and positionals cleanly', () => {
  const r = parseArgs(['scan', './demo-target', '--json', '--state-dir', 'custom/state', '--hours=3']);
  assert.equal(r.command, 'scan');
  assert.deepEqual(r.positionals, ['./demo-target']);
  assert.equal(r.flags.json, true);
  assert.equal(r.flags['state-dir'], 'custom/state');
  assert.equal(r.flags.hours, '3');
});

test('loadDotEnv loads unset keys without overwriting existing env', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-env-'));
  try {
    fs.writeFileSync(path.join(tmp, '.env'), '# comment\nFOO="bar"\nEXISTING=override-me\nexport BAZ=qux\n');
    const targetEnv = { EXISTING: 'keep-me' };
    const res = loadDotEnv({ cwd: tmp, env: targetEnv });
    assert.equal(res.loaded, true);
    assert.equal(targetEnv.FOO, 'bar');
    assert.equal(targetEnv.BAZ, 'qux');
    assert.equal(targetEnv.EXISTING, 'keep-me');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('runCli handles help, init, doctor, scan, status, and report', async () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-cli-work-'));
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-cli-state-'));
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-cli-runs-'));
  const reportsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-cli-rep-'));

  try {
    const out = [];
    const err = [];
    const io = { stdout: (m) => out.push(m), stderr: (m) => err.push(m), cwd: workDir, skipDotEnv: true };

    assert.equal(await runCli(['help'], io), 0);
    assert.equal(await runCli(['status', '--json', '--state-dir', stateDir], io), 2);
    assert.equal(await runCli(['unknown-cmd'], io), 2);

    out.length = 0;
    assert.equal(await runCli(['init', '--target', '../sample'], io), 0);
    assert.equal(fs.existsSync(path.join(workDir, 'graveshift.config.local.json')), true);
    assert.equal(await runCli(['init', '--target', '../sample'], io), 2);

    out.length = 0;
    assert.equal(await runCli(['doctor', '--json'], io), 0);
    const doc = JSON.parse(out.join('\n'));
    assert.equal(doc.ok, true);

    out.length = 0;
    const scanIo = { ...io, cwd: process.cwd() };
    assert.equal(await runCli(['scan', 'demo-target', '--json'], scanIo), 0);
    const scanned = JSON.parse(out.join('\n'));
    assert.equal(scanned.ok, true);
    assert.ok(scanned.stats.totalFindings >= 4);

    const store = await ShiftStore.open({ stateDir, runsDir, shiftId: 'gs-cli-1', fresh: true });
    await store.save();

    out.length = 0;
    assert.equal(await runCli(['status', '--json', '--state-dir', stateDir], io), 0);
    const parsed = JSON.parse(out.join('\n'));
    assert.equal(parsed.shiftId, 'gs-cli-1');
    assert.equal(parsed.ok, true);

    out.length = 0;
    assert.equal(await runCli(['report', '--state-dir', stateDir, '--runs-dir', runsDir, '--reports-dir', reportsDir], io), 0);
    assert.equal(fs.existsSync(path.join(reportsDir, 'morning-report.html')), true);
    assert.equal(fs.existsSync(path.join(reportsDir, 'MORNING_REPORT.md')), true);
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
    fs.rmSync(stateDir, { recursive: true, force: true });
    fs.rmSync(runsDir, { recursive: true, force: true });
    fs.rmSync(reportsDir, { recursive: true, force: true });
  }
});

test('runDoctorLive fails missing target Sonar / secrets baseline and start --mode live refuses when preflight fails', async () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-doclive-'));
  try {
    // 1. Fails when secrets baseline fails and target Sonar missing token
    const badRes = await runDoctorLive({
      cwd: workDir,
      targetDir: workDir,
      config: {
        lanes: { A: false, B: false, C: false },
        targetSonar: { hostUrl: 'https://sonarcloud.io', organization: 'team-chappal', projectKey: 'Team-Chappal_demo', required: true }
      },
      env: {},
      skipLaneProbe: true,
      secretsScanImpl: async () => ({ ok: false, error: 'scanner failed' })
    });
    assert.equal(badRes.ok, false);
    assert.equal(badRes.checks.find((c) => c.name === 'secrets.baseline')?.ok, false);
    assert.equal(badRes.checks.find((c) => c.name === 'sonar.target')?.ok, false);

    // 2. CLI refuses start --mode live when doctor --live fails
    const out = [];
    const err = [];
    const code = await runCli(['start', '--mode', 'live', '--target', workDir], {
      cwd: workDir,
      skipDotEnv: true,
      stdout: (m) => out.push(m),
      stderr: (m) => err.push(m),
      runDoctorLiveImpl: async () => ({
        ok: false,
        platform: process.platform,
        readyForLive: false,
        readyForDemo: false,
        checks: [{ name: 'tirion', required: true, ok: false, detail: 'missing', hint: 'install tirion' }]
      })
    });
    assert.equal(code, 1);
    assert.match(err.join('\n'), /Refusing to start live shift/);
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
});
