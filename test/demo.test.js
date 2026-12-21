import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runDemoResume } from '../src/demo.js';

test('runDemoResume executes zero-token pull-the-plug harness and passes all 4 assertions', async () => {
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-demo-runs-'));
  const reportsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-demo-rep-'));

  try {
    const res = await runDemoResume({
      cwd: process.cwd(),
      runsDir,
      reportsDir
    });

    assert.equal(res.ok, true, JSON.stringify(res.assertions));
    assert.equal(res.mode, 'demo');
    assert.equal(res.assertions.terminalUntouched, true);
    assert.equal(res.assertions.resumeEventSeen, true);
    assert.equal(res.assertions.allTerminalAfter, true);
    assert.equal(res.assertions.zeroRepeatedWork, true);
    assert.ok(res.totalItems >= 4);
    assert.equal(fs.existsSync(res.eventsPath), true);
    assert.equal(fs.existsSync(res.htmlReport), true);
    assert.equal(fs.existsSync(res.mdReport), true);
  } finally {
    fs.rmSync(runsDir, { recursive: true, force: true });
    fs.rmSync(reportsDir, { recursive: true, force: true });
  }
});
