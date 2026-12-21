import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startUiServer } from '../src/ui.js';
import { ShiftStore } from '../src/state.js';

test('UI server binds to 127.0.0.1 and serves dashboard, status, scan, and report APIs', async () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-ui-state-'));
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-ui-runs-'));
  const reportsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-ui-rep-'));

  const store = await ShiftStore.open({ stateDir, runsDir, shiftId: 'gs-ui-1', fresh: true });
  await store.save();

  const srv = await startUiServer({
    cwd: process.cwd(),
    stateDir,
    runsDir,
    reportsDir,
    port: 0,
    open: false
  });

  try {
    assert.match(srv.url, /^http:\/\/127\.0\.0\.1:\d+$/);

    const htmlRes = await fetch(srv.url + '/');
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /Grave Shift/);
    assert.doesNotMatch(html, /https?:\/\/fonts\.googleapis|https?:\/\/cdn\./i);

    const statusRes = await fetch(srv.url + '/api/status');
    assert.equal(statusRes.status, 200);
    const statusJson = await statusRes.json();
    assert.equal(statusJson.hasShift, true);
    assert.equal(statusJson.shift.shiftId, 'gs-ui-1');

    const scanRes = await fetch(srv.url + '/api/scan?target=demo-target');
    assert.equal(scanRes.status, 200);
    const scanJson = await scanRes.json();
    assert.equal(scanJson.ok, true);
    assert.ok(scanJson.stats.totalFindings >= 4);

    const traversalRes = await fetch(srv.url + '/api/scan?target=..');
    assert.equal(traversalRes.status, 400);

    const repRes = await fetch(srv.url + '/api/report', { method: 'POST' });
    assert.equal(repRes.status, 200);
    const repJson = await repRes.json();
    assert.equal(repJson.ok, true);

    const viewRes = await fetch(srv.url + '/report');
    assert.equal(viewRes.status, 200);
    assert.match(await viewRes.text(), /gs-ui-1/);
  } finally {
    await srv.close();
    fs.rmSync(stateDir, { recursive: true, force: true });
    fs.rmSync(runsDir, { recursive: true, force: true });
    fs.rmSync(reportsDir, { recursive: true, force: true });
  }
});
