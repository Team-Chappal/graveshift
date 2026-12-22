import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  SurgeonError,
  buildSubagentEnv,
  buildFixPrompt,
  parseResultJson,
  chooseLane,
  isQuotaFailure,
  parseRetryAfterMs,
  createOmegaRunner,
  fixItem
} from '../src/surgeon.js';
import { FREE_LANE_ALLOWLIST } from '../src/config.js';
import { ShiftStore } from '../src/state.js';

const testLanes = [
  { name: 'gemini-3.5-flash', profile: 'google', model: 'gemini-3.5-flash' },
  { name: 'gemini-3.5-flash-lite', profile: 'google', model: 'gemini-3.5-flash-lite' },
  { name: 'nemotron-lightning', profile: 'openrouter', model: 'nvidia/nemotron-3.5-lightning:free' }
];

test('buildSubagentEnv copies only allowlisted vars and excludes arbitrary secrets', () => {
  const env = buildSubagentEnv({
    PATH: 'C:\\Windows\\System32',
    USERPROFILE: 'C:\\Users\\dev',
    GEMINI_API_KEY: 'test-gemini-placeholder',
    AWS_SECRET_ACCESS_KEY: 'should-never-leak',
    UNRELATED_TOKEN: 'also-hidden'
  });
  assert.equal(env.PATH, 'C:\\Windows\\System32');
  assert.equal(env.USERPROFILE, 'C:\\Users\\dev');
  assert.equal(env.GEMINI_API_KEY, 'test-gemini-placeholder');
  assert.equal('AWS_SECRET_ACCESS_KEY' in env, false);
  assert.equal('UNRELATED_TOKEN' in env, false);
});

test('buildFixPrompt validates item and includes check details + redacted stderr', () => {
  assert.throws(() => buildFixPrompt({ item: { file: '', kind: 'ESLINT_DISABLE' } }), SurgeonError);
  assert.throws(() => buildFixPrompt({ item: { file: 'src/a.js', kind: '' } }), SurgeonError);

  const token = 'ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const prompt = buildFixPrompt({
    item: { id: 'gs-a-1', lane: 'A', file: 'src/bar.js', line: 15, kind: 'ESLINT_DISABLE', raw: '// eslint-disable-next-line no-var' },
    check: { cmd: 'eslint src/bar.js', exitCode: 1, stderr: `Unexpected var with ${token}` },
    conventions: 'Use const or let.'
  });

  assert.match(prompt, /gs-a-1/);
  assert.match(prompt, /src\/bar\.js:15/);
  assert.match(prompt, /eslint src\/bar\.js/);
  assert.match(prompt, /Exit Code: 1/);
  assert.match(prompt, /Use const or let\./);
  assert.match(prompt, /do not re-add or add any suppression/i);
  assert.doesNotMatch(prompt, new RegExp(token));
  assert.match(prompt, /\[REDACTED\]/);
});

test('parseResultJson parses real Tirion result-json shape and handles invalid text', () => {
  const raw = '\uFEFFprefix log\n' + JSON.stringify({
    schema_version: 1,
    session_id: 'sess_real_01',
    outcome: { status: 'completed' },
    exit_code: 0,
    exit_classification: 'success',
    final_text: 'Fixed root cause.',
    usage: {
      provider: 'google',
      effective_model: 'gemini-3.5-flash-lite',
      reference_cost_usd_micros: 12000,
      turn: { input_tokens: 500, output_tokens: 120, cached_input_tokens: 50 }
    }
  });

  const res = parseResultJson(raw);
  assert.equal(res.sessionId, 'sess_real_01');
  assert.equal(res.outcome, 'completed');
  assert.equal(res.exitCode, 0);
  assert.equal(res.exitClassification, 'success');
  assert.equal(res.finalText, 'Fixed root cause.');
  assert.equal(res.usage.inputTokens, 500);
  assert.equal(res.usage.referenceCostUsd, 0.012);

  const bad = parseResultJson('not json');
  assert.equal(bad.sessionId, null);
  assert.equal(bad.outcome, null);
  assert.equal(bad.parsed, null);
});

test('isQuotaFailure never falsely triggers on successful session ids containing quota', () => {
  assert.equal(isQuotaFailure({ exitCode: 0, outcome: 'completed', text: '{"session_id":"ses-quota"}' }), false);
  assert.equal(isQuotaFailure({ exitCode: 429, outcome: 'failed', text: '' }), true);
  assert.equal(isQuotaFailure({ exitCode: 1, outcome: 'failed', text: 'RESOURCE_EXHAUSTED: quota exceeded' }), true);
  assert.equal(isQuotaFailure({ exitCode: 1, outcome: 'failed', text: 'SyntaxError: Unexpected token' }), false);
});

test('parseRetryAfterMs parses retry hints', () => {
  assert.equal(parseRetryAfterMs('Retry-After: 120'), 120000);
  assert.equal(parseRetryAfterMs('Please retry in 2m30s'), 150000);
  assert.equal(parseRetryAfterMs('no hint'), 15 * 60 * 1000);
});

test('chooseLane enforces free allowlist, skips cooling, supports object and Map', () => {
  const now = 1_000_000;
  const cooldowns = { 'gemini-3.5-flash': now + 60_000 };
  const c1 = chooseLane({ modelLanes: testLanes, cooldowns, now });
  assert.equal(c1.lane.name, 'gemini-3.5-flash-lite');

  const allCool = {};
  for (const l of testLanes) allCool[l.name] = now + 30_000;
  allCool[testLanes[1].name] = now + 10_000;
  const c2 = chooseLane({ modelLanes: testLanes, cooldowns: allCool, now });
  assert.equal(c2.lane, null);
  assert.equal(c2.reason, 'all_lanes_cooling');
  assert.equal(c2.waitUntil, now + 10_000);

  const poisoned = [{ name: 'paid', profile: 'fortytwo', model: 'paid-model' }];
  const c3 = chooseLane({ modelLanes: poisoned, cooldowns: {}, now });
  assert.equal(c3.lane, null);
  assert.equal(c3.reason, 'no_free_lanes');

  const mixed = [
    { name: 'paid', profile: 'fortytwo', model: 'paid-model' },
    testLanes[2]
  ];
  const c4 = chooseLane({ modelLanes: mixed, cooldowns: {}, now });
  assert.equal(c4.lane.profile, 'openrouter');

  const mapCool = new Map([[testLanes[0].name, now + 5000]]);
  const c5 = chooseLane({ modelLanes: testLanes, cooldowns: mapCool, now });
  assert.equal(c5.lane.name, 'gemini-3.5-flash-lite');
});

test('fixItem success persists store transition and tirion.call event', async () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-surg-state-'));
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-surg-runs-'));
  try {
    const store = await ShiftStore.open({ stateDir, runsDir, shiftId: 'gs-surg', fresh: true });
    await store.addItem({ id: 'gs-a-1', lane: 'A', file: 'src/a.js', line: 1, kind: 'ESLINT_DISABLE', raw: '// eslint-disable-next-line' });
    await store.transition('gs-a-1', 'STRIPPED');
    await store.transition('gs-a-1', 'PROVEN_FAILING');

    const calls = [];
    const runner = async (args) => {
      calls.push(args);
      return {
        exitCode: 0,
        timedOut: false,
        stdout: JSON.stringify({
          session_id: 'sess_ok_1',
          outcome: { status: 'completed' },
          exit_code: 0,
          final_text: 'fixed',
          usage: { provider: 'google', effective_model: 'gemini-3.5-flash', turn: { input_tokens: 100, output_tokens: 20 } }
        }),
        stderr: ''
      };
    };

    const res = await fixItem({
      item: store.getItem('gs-a-1'),
      worktree: { path: stateDir },
      check: { cmd: 'eslint src/a.js', exitCode: 1, stderr: 'no-var' },
      config: { modelLanes: testLanes, limits: { maxAttemptsPerItem: 2, tirionTimeoutSec: 60 } },
      store,
      runner
    });

    assert.equal(res.ok, true);
    assert.equal(res.status, 'FIXED_PENDING_GATE');
    assert.equal(res.sessionId, 'sess_ok_1');
    assert.equal(calls.length, 1);
    assert.equal(store.getItem('gs-a-1').status, 'FIXING');
    const events = fs.readFileSync(path.join(runsDir, 'gs-surg.jsonl'), 'utf8');
    assert.match(events, /tirion\.call/);
    assert.match(events, /sess_ok_1/);
  } finally {
    fs.rmSync(stateDir, { recursive: true, force: true });
    fs.rmSync(runsDir, { recursive: true, force: true });
  }
});

test('fixItem handles exit 75 same-lane retry, exit 1 lane switch, DEAD_LETTER, and quota cooldown', async () => {
  const models75 = [];
  const res75 = await fixItem({
    item: { id: 'i1', file: 'src/a.js', line: 1, kind: 'ESLINT_DISABLE' },
    config: { modelLanes: testLanes, limits: { maxAttemptsPerItem: 2 } },
    backoffMs: 0,
    runner: async ({ model }) => {
      models75.push(model);
      if (models75.length === 1) return { exitCode: 75, stdout: '', stderr: 'transient' };
      return { exitCode: 0, stdout: JSON.stringify({ session_id: 's75', outcome: { status: 'completed' }, exit_code: 0 }), stderr: '' };
    }
  });
  assert.equal(res75.ok, true);
  assert.equal(models75[0], testLanes[0].model);
  assert.equal(models75[1], testLanes[0].model);

  const modelsSwitch = [];
  const resSwitch = await fixItem({
    item: { id: 'i2', file: 'src/a.js', line: 1, kind: 'ESLINT_DISABLE' },
    config: { modelLanes: testLanes, limits: { maxAttemptsPerItem: 2 } },
    runner: async ({ model }) => {
      modelsSwitch.push(model);
      if (modelsSwitch.length === 1) return { exitCode: 1, stdout: '', stderr: 'failed' };
      return { exitCode: 0, stdout: JSON.stringify({ session_id: 's2', outcome: { status: 'completed' }, exit_code: 0 }), stderr: '' };
    }
  });
  assert.equal(resSwitch.ok, true);
  assert.equal(modelsSwitch[0], testLanes[0].model);
  assert.equal(modelsSwitch[1], testLanes[1].model);

  const resDead = await fixItem({
    item: { id: 'i3', file: 'src/a.js', line: 1, kind: 'ESLINT_DISABLE' },
    config: { modelLanes: testLanes, limits: { maxAttemptsPerItem: 2 } },
    runner: async () => ({ exitCode: 1, stdout: '', stderr: 'nope' })
  });
  assert.equal(resDead.ok, false);
  assert.equal(resDead.status, 'DEAD_LETTER');
  assert.equal(resDead.attempts, 2);

  const cooldowns = {};
  const quotaModels = [];
  const resQuota = await fixItem({
    item: { id: 'i4', file: 'src/a.js', line: 1, kind: 'AS_ANY' },
    config: { modelLanes: testLanes, limits: { maxAttemptsPerItem: 2 } },
    cooldowns,
    runner: async ({ model }) => {
      quotaModels.push(model);
      if (quotaModels.length === 1) {
        return { exitCode: 429, stdout: '', stderr: 'RESOURCE_EXHAUSTED quota exceeded' };
      }
      return { exitCode: 0, stdout: JSON.stringify({ session_id: 'ses-quota-ok', outcome: { status: 'completed' }, exit_code: 0 }), stderr: '' };
    }
  });
  assert.equal(resQuota.ok, true);
  assert.equal(resQuota.status, 'FIXED_PENDING_GATE');
  assert.equal(resQuota.sessionId, 'ses-quota-ok');
  assert.equal(quotaModels[0], testLanes[0].model);
  assert.equal(quotaModels[1], testLanes[1].model);
  assert.ok(cooldowns[testLanes[0].name] > Date.now());

  const modelsTimeout = [];
  const resTimeout = await fixItem({
    item: { id: 'i4b', file: 'src/a.js', line: 1, kind: 'AS_ANY' },
    config: { modelLanes: testLanes, limits: { maxAttemptsPerItem: 2 } },
    runner: async ({ model }) => {
      modelsTimeout.push(model);
      if (modelsTimeout.length === 1) {
        return { exitCode: 1, timedOut: true, stdout: '', stderr: 'timed out' };
      }
      return { exitCode: 0, stdout: JSON.stringify({ session_id: 's-timeout', outcome: { status: 'completed' }, exit_code: 0 }), stderr: '' };
    }
  });
  assert.equal(resTimeout.ok, true);
  assert.equal(modelsTimeout[0], testLanes[0].model);
  assert.equal(modelsTimeout[1], testLanes[1].model);

  const paidCalls = [];
  const resPoison = await fixItem({
    item: { id: 'i5', file: 'src/a.js', line: 1, kind: 'AS_ANY' },
    config: { modelLanes: [{ name: 'bad', profile: 'fortytwo', model: 'paid-x' }], limits: { maxAttemptsPerItem: 2 } },
    runner: async (args) => { paidCalls.push(args); return { exitCode: 0, stdout: '{}' }; }
  });
  assert.equal(resPoison.ok, false);
  assert.equal(resPoison.reason, 'no_free_lanes');
  assert.equal(paidCalls.length, 0);
});

test('createOmegaRunner runs child via Omega CommandSubagentRunner with inheritEnv false', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-omega-runner-'));
  const probeScript = path.join(tmpDir, 'probe.mjs');
  fs.writeFileSync(probeScript, `
    const leaked = Boolean(process.env.SUPER_SECRET_PARENT_VAR);
    process.stdout.write(JSON.stringify({
      session_id: 'sess_omega_1',
      outcome: { status: leaked ? 'failed' : 'completed' },
      exit_code: leaked ? 1 : 0,
      final_text: leaked ? 'LEAKED' : 'ISOLATED',
      leaked
    }));
  `);

  try {
    const runWithOmega = createOmegaRunner({
      bin: [process.execPath, probeScript],
      sourceEnv: {
        PATH: process.env.PATH,
        SYSTEMROOT: process.env.SYSTEMROOT,
        USERPROFILE: process.env.USERPROFILE,
        SUPER_SECRET_PARENT_VAR: 'top-secret-value'
      }
    });

    const out = await runWithOmega({
      prompt: 'test prompt',
      cwd: tmpDir,
      profile: FREE_LANE_ALLOWLIST[0].profile,
      model: FREE_LANE_ALLOWLIST[0].model,
      timeoutSec: 30
    });

    assert.equal(out.exitCode, 0);
    const parsed = JSON.parse(out.stdout);
    assert.equal(parsed.leaked, false);
    assert.equal(parsed.final_text, 'ISOLATED');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
