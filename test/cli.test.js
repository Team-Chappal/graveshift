import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs, runCli } from '../src/cli.js';
import { ShiftStore } from '../src/state.js';

test('parseArgs parses commands and flags cleanly', () => {
  const r = parseArgs(['status', '--json', '--state-dir', 'custom/state', '--hours=3']);
  assert.equal(r.command, 'status');
  assert.equal(r.flags.json, true);
  assert.equal(r.flags['state-dir'], 'custom/state');
  assert.equal(r.flags.hours, '3');
});

test('runCli handles help, missing shift status, valid status --json, and report generation', async () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-cli-state-'));
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-cli-runs-'));
  const reportsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-cli-rep-'));

  try {
    const out = [];
    const err = [];
    const io = { stdout: (m) => out.push(m), stderr: (m) => err.push(m) };

    assert.equal(await runCli(['help'], io), 0);
    assert.equal(await runCli(['status', '--json', '--state-dir', stateDir], io), 2);
    assert.equal(await runCli(['unknown-cmd'], io), 2);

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
    fs.rmSync(stateDir, { recursive: true, force: true });
    fs.rmSync(runsDir, { recursive: true, force: true });
    fs.rmSync(reportsDir, { recursive: true, force: true });
  }
});
