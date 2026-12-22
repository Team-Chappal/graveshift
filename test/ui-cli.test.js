import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPalette,
  shouldUseColor,
  stripAnsi,
  bar,
  renderScanVisual,
  renderDoctorVisual,
  renderStatusVisual,
  renderDemoVisual,
  renderHelpVisual
} from '../src/ui-cli.js';

test('shouldUseColor respects NO_COLOR and FORCE_COLOR', () => {
  assert.equal(shouldUseColor({ isTTY: true }, { NO_COLOR: '1' }), false);
  assert.equal(shouldUseColor({ isTTY: false }, { FORCE_COLOR: '1' }), true);
  assert.equal(shouldUseColor({ isTTY: false }, {}), false);
});

test('visual renderers produce clean boxes, bars, and strip cleanly when color disabled', () => {
  const plain = createPalette(false);
  const color = createPalette(true);

  assert.equal(bar(2, 4, 8, (s) => s, plain), '████░░░░');
  assert.match(renderHelpVisual(plain), /GRAVE SHIFT/);
  assert.match(renderHelpVisual(plain), /graveshift-tui/);
  assert.match(renderHelpVisual(color), /\u001b\[/);

  const scan = renderScanVisual({
    targetDir: 'demo-target',
    scannedFiles: 7,
    stats: {
      totalFindings: 5,
      queued: 4,
      keptJustified: 1,
      byLane: { A: 3, A2: 1, B: 0, C: 1 },
      byRisk: { HIGH: 0, MEDIUM: 4, LOW: 1 }
    },
    envNames: ['SONAR_TOKEN'],
    items: [{ lane: 'A', risk: 'MEDIUM', kind: 'ESLINT_DISABLE', file: 'src/a.js', line: 1 }]
  }, plain);
  assert.match(scan, /Lane Breakdown/);
  assert.match(scan, /Risk Profile/);
  assert.match(scan, /SONAR_TOKEN/);
  assert.equal(scan, stripAnsi(scan));

  const doc = renderDoctorVisual({
    platform: 'win32',
    readyForLive: true,
    readyForDemo: true,
    checks: [{ name: 'node', required: true, ok: true, detail: 'v22.18.0', hint: null }]
  }, plain);
  assert.match(doc, /READY/);

  const st = renderStatusVisual({
    shiftId: 'gs-1',
    mode: 'live',
    phase: 'RUNNING',
    target: { repo: 'org/repo' },
    budget: { spentUsd: 0, maxUsd: 0.05 },
    counters: { queued: 4, autopsied: 2, deadRemoved: 1, prs: 1, parked: 0, deadLetter: 0 },
    openInbox: 0
  }, plain);
  assert.match(st, /Progress/);

  const demo = renderDemoVisual({
    ok: true,
    shiftId: 'demo-1',
    totalItems: 4,
    terminalBeforeCount: 2,
    pendingBeforeCount: 2,
    assertions: { terminalUntouched: true, resumeEventSeen: true },
    eventsPath: 'runs/demo-1.jsonl',
    htmlReport: 'reports/demo/morning-report.html'
  }, plain);
  assert.match(demo, /PASS/);
});
