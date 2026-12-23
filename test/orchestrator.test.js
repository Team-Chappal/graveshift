import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ShiftOrchestrator, TERMINAL_STATES } from '../src/orchestrator.js';
import { buildReceipt } from '../src/guard.js';

function makeConfig(targetDir) {
  return {
    target: { dir: targetDir, baseBranch: 'main' },
    shift: { hours: 1, minHours: 1, heartbeatMinutes: 5, idPrefix: 'gs' },
    lanes: { A: true, B: true, C: true },
    limits: { maxConcurrentWriters: 1, maxAttemptsPerItem: 2, maxDraftPrs: 10, tirionTimeoutSec: 30, checkTimeoutSec: 30, maxShiftCostUsd: 0.05 },
    modelLanes: [{ name: 'gemini-3.5-flash', profile: 'google', model: 'gemini-3.5-flash' }],
    sonar: { hostUrl: 'https://sonarcloud.io', organization: 'team-chappal', projectKey: 'Team-Chappal_graveshift' },
    guard: { protectedPaths: ['.env*', 'package.json'] },
    report: { title: 'Test Shift' },
    mode: 'demo'
  };
}

test('ShiftOrchestrator runs full pipeline and produces morning report', async () => {
  const targetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-orch-target-'));
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-orch-state-'));
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-orch-runs-'));
  const reportsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-orch-rep-'));

  const seenFix = [];
  try {
    const orch = new ShiftOrchestrator({
      config: makeConfig(targetDir),
      stateDir,
      runsDir,
      reportsDir,
      shiftId: 'gs-orch-1',
      fresh: true,
      deps: {
        secretsScan: async () => ({ ok: true, findings: [] }),
        worktreeList: async () => ({ ok: true, worktrees: [] }),
        savings: async () => ({ ok: true, estimatedUsd: 0.25 }),
        runCommand: async () => ({ ok: true, exitCode: 0, stdout: 'abc123\n', stderr: '' }),
        scout: async () => ({
          ok: true,
          scannedFiles: 2,
          items: [
            { lane: 'A', file: 'src/clean.js', line: 1, kind: 'ESLINT_DISABLE', raw: '// eslint-disable', risk: 'MEDIUM' },
            { lane: 'A', file: 'src/fail.js', line: 1, kind: 'ESLINT_DISABLE', raw: '// eslint-disable', risk: 'HIGH' }
          ],
          keptJustified: [
            { lane: 'A', file: 'src/ok.js', line: 1, kind: 'ESLINT_DISABLE', raw: '// eslint-disable -- PROJ-1', risk: 'LOW', justification: { justified: true, evidence: 'PROJ-1' } }
          ]
        }),
        autopsyItem: async ({ item, store }) => {
          await store.transition(item.id, 'STRIPPED', { patch: { worktree: targetDir, branch: `graveshift/gs-orch-1/${item.id}` } });
          const next = item.file.includes('clean') ? 'PROVEN_CLEAN' : 'PROVEN_FAILING';
          await store.transition(item.id, next, { patch: { check: { cmd: 'eslint', exitCode: next === 'PROVEN_CLEAN' ? 0 : 1, summary: 'err' } } });
          return { ok: true, status: next, worktree: { path: targetDir, branch: `graveshift/gs-orch-1/${item.id}` } };
        },
        fixItem: async ({ item, store }) => {
          seenFix.push(item.id);
          await store.transition(item.id, 'FIXING');
          return { ok: true, status: 'FIXED_PENDING_GATE', sessionId: 'sess_orch', lane: { profile: 'google', model: 'gemini-3.5-flash' }, exitCode: 0 };
        },
        gateItem: async ({ item, store }) => {
          const receipt = buildReceipt({ item, shiftId: 'gs-orch-1', before: {}, after: { diffStat: '1 file' }, tirion: { sessionId: 'sess_orch' } });
          await store.writeReceipt(receipt);
          await store.transition(item.id, 'GATED');
          await store.transition(item.id, 'PR_OPENED', { patch: { pr: { number: 3, url: 'https://github.com/Team-Chappal/graveshift/pull/3' } } });
          return { ok: true, status: 'PR_OPENED', receipt };
        }
      }
    });

    const result = await orch.run();
    assert.equal(result.ok, true);
    assert.equal(result.reason, 'queue_exhausted');
    assert.equal(seenFix.length, 1);
    assert.equal(fs.existsSync(path.join(reportsDir, 'morning-report.html')), true);
    assert.equal(fs.existsSync(path.join(reportsDir, 'MORNING_REPORT.md')), true);

    const items = orch.store.listItems();
    assert.equal(items.every((i) => TERMINAL_STATES.has(i.status)), true);
    assert.equal(orch.store.state.counters.deadRemoved, 1);
    assert.equal(orch.store.state.counters.prs, 1);
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.rmSync(stateDir, { recursive: true, force: true });
    fs.rmSync(runsDir, { recursive: true, force: true });
    fs.rmSync(reportsDir, { recursive: true, force: true });
  }
});

test('ShiftOrchestrator resume skips terminal items and does not re-strip STRIPPED worktree', async () => {
  const targetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-res-target-'));
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-res-state-'));
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-res-runs-'));
  const reportsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-res-rep-'));

  try {
    const first = new ShiftOrchestrator({
      config: makeConfig(targetDir),
      stateDir,
      runsDir,
      reportsDir,
      shiftId: 'gs-res-1',
      fresh: true,
      deps: {
        secretsScan: async () => ({ ok: true, findings: [] }),
        runCommand: async () => ({ ok: true, exitCode: 0, stdout: 'abc123\n', stderr: '' }),
        worktreeList: async () => ({ ok: true, worktrees: [] }),
        scout: async () => ({
          ok: true,
          scannedFiles: 2,
          items: [
            { lane: 'A', file: 'src/done.js', line: 1, kind: 'ESLINT_DISABLE', raw: '// eslint-disable', risk: 'HIGH' },
            { lane: 'A', file: 'src/mid.js', line: 2, kind: 'ESLINT_DISABLE', raw: '// eslint-disable', risk: 'MEDIUM' }
          ],
          keptJustified: []
        }),
        autopsyItem: async ({ item, store }) => {
          await store.transition(item.id, 'STRIPPED', { patch: { worktree: targetDir, branch: `graveshift/gs-res-1/${item.id}` } });
          if (item.file.includes('done')) {
            await store.transition(item.id, 'PROVEN_CLEAN');
            return { ok: true, status: 'PROVEN_CLEAN' };
          }
          // Simulate crash right after STRIPPED
          throw new Error('simulated crash');
        }
      }
    });

    await first.open();
    await first.discover();
    await first.tick(); // completes done.js -> PROVEN_CLEAN
    await assert.rejects(() => first.tick(), /simulated crash/); // crashes on mid.js in STRIPPED

    // Write a stale dead-PID lock to confirm reconcile clears it
    fs.writeFileSync(path.join(stateDir, 'file-stale.lock'), JSON.stringify({ pid: 99999999 }));

    const seenSkipStrip = [];
    const seenItems = [];
    const second = new ShiftOrchestrator({
      config: makeConfig(targetDir),
      stateDir,
      runsDir,
      reportsDir,
      shiftId: 'gs-res-1',
      fresh: false,
      deps: {
        secretsScan: async () => ({ ok: true, findings: [] }),
        runCommand: async () => ({ ok: true, exitCode: 0, stdout: 'abc123\n', stderr: '' }),
        worktreeList: async () => ({ ok: true, worktrees: [{ slug: 'gs-mid', branch: 'graveshift/gs-res-1/gs-a-0002', path: targetDir }] }),
        savings: async () => ({ ok: false }),
        autopsyItem: async ({ item, store, skipStrip }) => {
          seenItems.push(item.id);
          seenSkipStrip.push(skipStrip);
          await store.transition(item.id, 'PROVEN_CLEAN');
          return { ok: true, status: 'PROVEN_CLEAN' };
        }
      }
    });

    const resumeRes = await second.run({ skipDiscover: true });
    assert.equal(resumeRes.ok, true);
    assert.deepEqual(seenItems, ['gs-a-0002']);
    assert.deepEqual(seenSkipStrip, [true]);
    assert.equal(fs.existsSync(path.join(stateDir, 'file-stale.lock')), false);

    const events = fs.readFileSync(path.join(runsDir, 'gs-res-1.jsonl'), 'utf8');
    assert.match(events, /shift\.resume/);
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.rmSync(stateDir, { recursive: true, force: true });
    fs.rmSync(runsDir, { recursive: true, force: true });
    fs.rmSync(reportsDir, { recursive: true, force: true });
  }
});

test('ShiftOrchestrator retries secrets baseline with longer timeout and aborts without mass-parking on failure', async () => {
  const targetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-sec-target-'));
  const stateDir1 = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-sec-state1-'));
  const runsDir1 = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-sec-runs1-'));
  const reportsDir1 = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-sec-rep1-'));
  const stateDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-sec-state2-'));
  const runsDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-sec-runs2-'));
  const reportsDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-sec-rep2-'));

  try {
    // Retry succeeds on 2nd attempt with longer timeout
    const timeouts1 = [];
    const orchRetry = new ShiftOrchestrator({
      config: makeConfig(targetDir),
      stateDir: stateDir1,
      runsDir: runsDir1,
      reportsDir: reportsDir1,
      shiftId: 'gs-sec-retry',
      fresh: true,
      deps: {
        secretsScan: async ({ timeoutMs }) => {
          timeouts1.push(timeoutMs);
          if (timeouts1.length === 1) return { ok: false, error: 'timeout' };
          return { ok: true, findings: [{ path: 'docs/ex.js', line: 1, ruleId: 'generic-key' }] };
        },
        worktreeList: async () => ({ ok: true, worktrees: [] }),
        runCommand: async () => ({ ok: true, exitCode: 0, stdout: 'abc123\n', stderr: '' }),
        scout: async () => ({ ok: true, scannedFiles: 1, items: [], keptJustified: [] })
      }
    });
    const res1 = await orchRetry.run();
    assert.equal(res1.ok, true);
    assert.equal(timeouts1.length, 2);
    assert.ok(timeouts1[1] > timeouts1[0]);
    assert.equal(fs.existsSync(path.join(stateDir1, 'secrets-baseline.json')), true);

    // Persistent failure aborts with needs_secret_baseline and never calls scout/gate
    let scoutCalled = false;
    const orchFail = new ShiftOrchestrator({
      config: makeConfig(targetDir),
      stateDir: stateDir2,
      runsDir: runsDir2,
      reportsDir: reportsDir2,
      shiftId: 'gs-sec-fail',
      fresh: true,
      deps: {
        secretsScan: async () => ({ ok: false, error: 'scanner unavailable' }),
        worktreeList: async () => ({ ok: true, worktrees: [] }),
        runCommand: async () => ({ ok: true, exitCode: 0, stdout: 'abc123\n', stderr: '' }),
        scout: async () => { scoutCalled = true; return { ok: true, scannedFiles: 1, items: [], keptJustified: [] }; }
      }
    });
    const res2 = await orchFail.run();
    assert.equal(res2.ok, false);
    assert.equal(res2.reason, 'needs_secret_baseline');
    assert.equal(scoutCalled, false);
    assert.equal(orchFail.store.listItems().length, 0);
  } finally {
    for (const d of [targetDir, stateDir1, runsDir1, reportsDir1, stateDir2, runsDir2, reportsDir2]) {
      fs.rmSync(d, { recursive: true, force: true });
    }
  }
});

test('ShiftOrchestrator heartbeat works cleanly, enforces maxQueueItems cap, and skips repeat Tirion on resume', async () => {
  const targetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-hb-target-'));
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-hb-state-'));
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-hb-runs-'));
  const reportsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-hb-rep-'));
  try {
    const cfg = makeConfig(targetDir);
    cfg.limits.maxQueueItems = 1;
    let fixCalls = 0;
    const orch = new ShiftOrchestrator({
      config: cfg,
      stateDir,
      runsDir,
      reportsDir,
      shiftId: 'gs-hb-1',
      fresh: true,
      deps: {
        secretsScan: async () => ({ ok: true, findings: [] }),
        worktreeList: async () => ({ ok: true, worktrees: [] }),
        runCommand: async () => ({ ok: true, exitCode: 0, stdout: 'abc123\n', stderr: '' }),
        scout: async () => ({
          ok: true,
          scannedFiles: 3,
          items: [
            { lane: 'A', file: 'src/a.js', line: 1, kind: 'ESLINT_DISABLE', raw: '// eslint-disable', risk: 'HIGH' },
            { lane: 'A', file: 'src/b.js', line: 1, kind: 'ESLINT_DISABLE', raw: '// eslint-disable', risk: 'MEDIUM' },
            { lane: 'C', file: 'test/null.spec.ts', line: 1, kind: 'HOLLOW_TEST', raw: 'test()', risk: 'HIGH', hasAssertions: null }
          ],
          keptJustified: []
        })
      }
    });
    await orch.open();
    const disc = await orch.discover();
    assert.equal(disc.added, 1);
    assert.equal(disc.droppedByCap, 1);
    const hb = await orch.heartbeat();
    assert.equal(hb.queued, 1);

    // Move item to FIXING and mark surgeon completed in Omega memory -> resume must NOT call fixItem again
    const itemId = orch.store.listItems()[0].id;
    await orch.store.transition(itemId, 'STRIPPED');
    await orch.store.transition(itemId, 'PROVEN_FAILING');
    await orch.store.transition(itemId, 'FIXING');
    await orch.omegaCrew.rememberCompletedStage(`surgeon:${itemId}`, 'FIXED_PENDING_GATE');

    let gateCalled = false;
    const orch2 = new ShiftOrchestrator({
      config: cfg,
      stateDir,
      runsDir,
      reportsDir,
      shiftId: 'gs-hb-1',
      fresh: false,
      deps: {
        secretsScan: async () => ({ ok: true, findings: [] }),
        worktreeList: async () => ({ ok: true, worktrees: [] }),
        runCommand: async () => ({ ok: true, exitCode: 0, stdout: 'abc123\n', stderr: '' }),
        fixItem: async () => { fixCalls++; return { ok: true, status: 'FIXED_PENDING_GATE' }; },
        gateItem: async ({ item, store }) => {
          gateCalled = true;
          await store.transition(item.id, 'GATED');
          await store.transition(item.id, 'PR_OPENED');
          return { ok: true, status: 'PR_OPENED' };
        }
      }
    });
    await orch2.open();
    await orch2.tick();
    assert.equal(fixCalls, 0);
    assert.equal(gateCalled, true);
  } finally {
    for (const d of [targetDir, stateDir, runsDir, reportsDir]) {
      fs.rmSync(d, { recursive: true, force: true });
    }
  }
});

test('ShiftOrchestrator keepAliveUntilCap sleeps in bounded chunks and emits only real heartbeats until the hour cap', async () => {
  const targetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-ka-target-'));
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-ka-state-'));
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-ka-runs-'));
  const reportsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-ka-rep-'));
  try {
    let clock = 1_000_000;
    const sleeps = [];
    const orch = new ShiftOrchestrator({
      config: makeConfig(targetDir),
      stateDir,
      runsDir,
      reportsDir,
      shiftId: 'gs-ka-1',
      fresh: true,
      now: () => clock,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
      deps: {
        secretsScan: async () => ({ ok: true, findings: [] }),
        worktreeList: async () => ({ ok: true, worktrees: [] }),
        runCommand: async () => ({ ok: true, exitCode: 0, stdout: '', stderr: '' })
      }
    });
    await orch.open();
    orch.lastHeartbeatMs = clock;
    const startMs = clock;

    const reason = await orch.keepAliveUntilCap({ startMs, maxDurationMs: 150000, heartbeatMs: 60000 });
    assert.equal(reason, 'time_limit_reached');
    assert.equal(clock - startMs, 150000);
    assert.deepEqual(sleeps, [60000, 60000, 30000]);
    assert.ok(sleeps.every((ms) => ms <= 60000));

    const logPath = path.join(runsDir, 'gs-ka-1.jsonl');
    const events = fs.readFileSync(logPath, 'utf8').trim().split('\n').map((line) => JSON.parse(line).event);
    assert.equal(events.filter((e) => e === 'shift.heartbeat').length, 2);
    assert.equal(events.some((e) => e === 'item.transition'), false);

    // Abort stops promptly without waiting for the cap.
    const controller = new AbortController();
    controller.abort();
    const abortReason = await orch.keepAliveUntilCap({ startMs: clock, maxDurationMs: 150000, heartbeatMs: 60000, signal: controller.signal });
    assert.equal(abortReason, 'aborted');
  } finally {
    for (const d of [targetDir, stateDir, runsDir, reportsDir]) {
      fs.rmSync(d, { recursive: true, force: true });
    }
  }
});
