import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createOmegaCrew,
  CREW_AGENT_NAMES,
  OMEGA_DURABLE_FILE,
  OMEGA_MEMORY_FILE
} from '../src/omega-crew.js';
import { ShiftOrchestrator } from '../src/orchestrator.js';
import { buildReceipt } from '../src/guard.js';

function makeConfig(targetDir) {
  return {
    target: { dir: targetDir, baseBranch: 'main' },
    shift: { hours: 1, minHours: 1, heartbeatMinutes: 5, idPrefix: 'gs' },
    lanes: { A: true, B: true, C: true },
    limits: { maxConcurrentWriters: 1, maxAttemptsPerItem: 2, maxDraftPrs: 10, tirionTimeoutSec: 30, checkTimeoutSec: 30, maxShiftCostUsd: 0.05 },
    modelLanes: [{ name: 'gemini-3.5-flash', profile: 'google', model: 'gemini-3.5-flash' }],
    sonar: { hostUrl: 'https://sonarcloud.io', organization: 'team-chappal', projectKey: 'Team-Chappal_graveshift' },
    targetSonar: { hostUrl: 'https://sonarcloud.io', organization: '', projectKey: '', required: false },
    guard: { protectedPaths: ['.env*', 'package.json'] },
    report: { title: 'Omega Crew Test' },
    mode: 'demo'
  };
}

test('createOmegaCrew wires createOmega, defineCrew, defineWorkflow, AgentWorkflowRunner, FileDurableRunStore, and Windows-safe omega-memory', async () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-omega-state-'));
  try {
    const order = [];
    const checkpoints = [];
    const crew = createOmegaCrew({
      shiftId: 'gs-om-1',
      stateDir,
      onCheckpoint: async (cp) => { checkpoints.push(cp.phase); },
      handlers: {
        autopsy: async ({ itemId }) => { order.push(`autopsy:${itemId}`); return { ok: true, status: 'PROVEN_FAILING' }; },
        surgeon: async ({ itemId }) => { order.push(`surgeon:${itemId}`); return { ok: true, status: 'FIXED_PENDING_GATE' }; },
        gate: async ({ itemId }) => { order.push(`gate:${itemId}`); return { ok: true, status: 'PR_OPENED' }; }
      }
    });
    await crew.open();

    assert.deepEqual(CREW_AGENT_NAMES, ['Scout', 'Autopsy', 'Surgeon', 'Gate', 'Reporter']);
    assert.ok(crew.app);
    assert.ok(crew.crew && typeof crew.crew.kickoff === 'function');
    assert.ok(crew.workflow && crew.workflow.id === 'graveshift-item-pipeline');
    assert.ok(crew.runner);
    assert.ok(crew.durableRunId);

    const runRes = await crew.runItemPipeline({
      itemId: 'gs-a-0001',
      allowAutopsy: true,
      allowSurgeon: true,
      allowGate: true
    });
    assert.equal(runRes.ok, true);
    assert.equal(runRes.workflowStatus, 'succeeded');
    assert.deepEqual(order, ['autopsy:gs-a-0001', 'surgeon:gs-a-0001', 'gate:gs-a-0001']);
    assert.ok(checkpoints.length >= 4);

    // Persist finished item, lane cooldown, and env failure in omega-memory (no symlink EPERM on win32)
    await crew.rememberFinishedItem('gs-a-0001', 'PR_OPENED');
    await crew.rememberLaneCooldown('groq-oss-120b', 1900000000000);
    await crew.rememberEnvFailure('test/env.test.js', 'test_needs_env');
    await crew.finish('completed');

    assert.equal(fs.existsSync(path.join(stateDir, OMEGA_MEMORY_FILE)), true);
    assert.equal(fs.existsSync(path.join(stateDir, OMEGA_DURABLE_FILE)), true);
    assert.equal(fs.existsSync(crew.toolJournalPath), true);

    const kickoffRes = await crew.kickoffCrew({ shiftId: 'gs-om-1' });
    assert.equal(kickoffRes.tasks.length, 5);
    await crew.rememberCompletedStage('surgeon:gs-a-0001', 'FIXED_PENDING_GATE');

    // Reopen fresh instance (simulates restart/resume) and confirm memory + durable state + tool journal survived
    const crew2 = createOmegaCrew({ shiftId: 'gs-om-1', stateDir });
    await crew2.open();
    const durable = await crew2.getDurableState();
    assert.equal(durable.durableRunId, crew.durableRunId);
    assert.ok(durable.finishedItems.includes('gs-a-0001'));
    assert.ok(durable.completedStages.includes('surgeon:gs-a-0001'));
    assert.ok(durable.journalCount >= 3);
    assert.equal(durable.cooldowns['groq-oss-120b'], 1900000000000);
    assert.ok(durable.envFailures.some((e) => e.includes('test_needs_env')));
    assert.ok((durable.run?.checkpoints || []).length >= 1);

    const crewNew = createOmegaCrew({ shiftId: 'gs-om-2', stateDir });
    await crewNew.open();
    const durableNew = await crewNew.getDurableState();
    assert.equal(durableNew.finishedItems.includes('gs-a-0001'), false);
    assert.equal(durableNew.completedStages.includes('surgeon:gs-a-0001'), false);
    assert.equal(await crewNew.hasCompletedStage('surgeon:gs-a-0001'), false);
  } finally {
    fs.rmSync(stateDir, { recursive: true, force: true });
  }
});

test('ShiftOrchestrator runs fixture shift through Omega workflow, logs handoffs, and resumes from Omega memory', async () => {
  const targetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-om-orch-target-'));
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-om-orch-state-'));
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-om-orch-runs-'));
  const reportsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-om-orch-rep-'));
  try {
    const orch = new ShiftOrchestrator({
      config: makeConfig(targetDir),
      stateDir,
      runsDir,
      reportsDir,
      shiftId: 'gs-om-orch',
      fresh: true,
      deps: {
        secretsScan: async () => ({ ok: true, findings: [] }),
        worktreeList: async () => ({ ok: true, worktrees: [] }),
        savings: async () => ({ ok: true, estimatedUsd: 0 }),
        runCommand: async () => ({ ok: true, exitCode: 0, stdout: 'abc123\n', stderr: '' }),
        scout: async () => ({
          ok: true,
          scannedFiles: 1,
          items: [
            { lane: 'A', file: 'src/fail.js', line: 1, kind: 'ESLINT_DISABLE', raw: '// eslint-disable', risk: 'HIGH' }
          ],
          keptJustified: []
        }),
        autopsyItem: async ({ item, store }) => {
          await store.transition(item.id, 'STRIPPED', { patch: { worktree: targetDir, branch: `graveshift/gs-om-orch/${item.id}` } });
          await store.transition(item.id, 'PROVEN_FAILING', { patch: { check: { cmd: 'eslint', exitCode: 1, summary: 'no-var' } } });
          return { ok: true, status: 'PROVEN_FAILING', worktree: { path: targetDir, branch: `graveshift/gs-om-orch/${item.id}` } };
        },
        fixItem: async ({ item, store }) => {
          await store.transition(item.id, 'FIXING');
          return { ok: true, status: 'FIXED_PENDING_GATE', sessionId: 'sess_om', lane: { profile: 'google', model: 'gemini-3.5-flash' }, exitCode: 0 };
        },
        gateItem: async ({ item, store }) => {
          const receipt = buildReceipt({ item, shiftId: 'gs-om-orch', before: {}, after: { diffStat: '1 file' }, tirion: { sessionId: 'sess_om' } });
          await store.writeReceipt(receipt);
          await store.transition(item.id, 'GATED');
          await store.transition(item.id, 'PR_OPENED', { patch: { pr: { number: 9, url: 'https://github.com/Team-Chappal/graveshift/pull/9' } } });
          return { ok: true, status: 'PR_OPENED', receipt };
        }
      }
    });

    const res = await orch.run({ buildReport: false });
    assert.equal(res.ok, true);
    assert.equal(orch.store.state.omega.crewKickedOff, true);
    assert.deepEqual(orch.store.state.omega.crewTasks, ['scout', 'autopsy', 'surgeon', 'gate', 'reporter']);
    assert.ok(fs.existsSync(path.join(stateDir, `${OMEGA_DURABLE_FILE}.tool-journal.json`)));

    const jsonl = fs.readFileSync(path.join(runsDir, 'gs-om-orch.jsonl'), 'utf8');
    assert.match(jsonl, /Scout→Autopsy/);
    assert.match(jsonl, /Autopsy→Surgeon/);
    assert.match(jsonl, /Surgeon→Gate/);
    assert.match(jsonl, /Gate→Reporter/);

    // Resume reads finished item from Omega memory and durable store
    const orchResume = new ShiftOrchestrator({
      config: makeConfig(targetDir),
      stateDir,
      runsDir,
      reportsDir,
      shiftId: 'gs-om-orch',
      fresh: false,
      deps: {
        secretsScan: async () => ({ ok: true, findings: [] }),
        worktreeList: async () => ({ ok: true, worktrees: [] }),
        runCommand: async () => ({ ok: true, exitCode: 0, stdout: 'abc123\n', stderr: '' })
      }
    });
    await orchResume.open();
    assert.ok(orchResume.omegaFinishedIds.has('gs-a-0001'));
    assert.equal(orchResume._nextActiveItem(), null);
    assert.equal(orchResume.store.state.omega.durableRunId, orch.store.state.omega.durableRunId);
  } finally {
    for (const d of [targetDir, stateDir, runsDir, reportsDir]) {
      fs.rmSync(d, { recursive: true, force: true });
    }
  }
});
