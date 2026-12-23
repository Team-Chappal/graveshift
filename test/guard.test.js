import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  matchesProtectedPath,
  assertProtectedPaths,
  detectAntiCheat,
  compareSecretFindings,
  buildReceipt,
  verifyReceipt,
  openDraftPr,
  gateItem
} from '../src/guard.js';
import { ShiftStore } from '../src/state.js';

test('matchesProtectedPath and assertProtectedPaths block sensitive files', () => {
  assert.equal(matchesProtectedPath('.env'), true);
  assert.equal(matchesProtectedPath('apps/api/.env.local'), true);
  assert.equal(matchesProtectedPath('certs/server.pem'), true);
  assert.equal(matchesProtectedPath('.github/workflows/ci.yml'), true);
  assert.equal(matchesProtectedPath('sonar-project.properties'), true);
  assert.equal(matchesProtectedPath('package.json'), true);
  assert.equal(matchesProtectedPath('src/index.js'), false);

  const res = assertProtectedPaths({ changedFiles: ['src/app.js', '.env.production', 'package-lock.json'] });
  assert.equal(res.ok, false);
  assert.equal(res.violations.length, 2);
});

test('detectAntiCheat catches added silencers, deleted assertions, and config weakening', () => {
  const diff = [
    'diff --git a/src/foo.ts b/src/foo.ts',
    '--- a/src/foo.ts',
    '+++ b/src/foo.ts',
    '@@ -10,1 +10,2 @@',
    '+const x = y as any;',
    '+// eslint-disable-next-line no-console',
    'diff --git a/test/foo.test.js b/test/foo.test.js',
    '--- a/test/foo.test.js',
    '+++ b/test/foo.test.js',
    '@@ -5,2 +5,1 @@',
    '-assert.equal(a, 1);',
    '-assert.equal(b, 2);',
    '+it.skip("broken", () => {});',
    'diff --git a/sonar-project.properties b/sonar-project.properties',
    '--- a/sonar-project.properties',
    '+++ b/sonar-project.properties',
    '@@ -1,0 +1,1 @@',
    '+sonar.exclusions=src/**'
  ].join('\n');

  const res = detectAntiCheat({ diffText: diff });
  assert.equal(res.ok, false);
  const kinds = new Set(res.violations.map((v) => v.kind));
  assert.ok(kinds.has('added_as_any'));
  assert.ok(kinds.has('added_eslint_disable'));
  assert.ok(kinds.has('added_test_skip'));
  assert.ok(kinds.has('deleted_assertions'));
  assert.ok(kinds.has('config_weakened'));

  const cleanDiff = [
    '--- a/src/foo.ts',
    '+++ b/src/foo.ts',
    '@@ -1,1 +1,1 @@',
    '-const x: string = y;',
    '+const x: string = String(y);'
  ].join('\n');
  assert.equal(detectAntiCheat({ diffText: cleanDiff }).ok, true);
});

test('compareSecretFindings detects only new findings', () => {
  const base = [
    { path: 'docs/ex.js', ruleId: 'generic-key', line: 1 },
    { path: 'packages/conformance/captured/v12/class.jsonl', ruleId: 'tirion:env_name', line: 376 },
    { path: 'packages/conformance/captured/v12/class.jsonl', ruleId: 'tirion:env_name', line: 678 }
  ];
  const same = [
    { path: './docs/ex.js', ruleId: 'generic-key', line: 1 },
    { path: '.\\packages\\conformance\\captured\\v12\\class.jsonl', ruleId: 'tirion:env_name', line: 376 },
    { path: 'packages//conformance/captured/v12/class.jsonl', ruleId: 'tirion:env_name', line: 678 }
  ];
  const added = [
    ...same,
    { path: 'src/leak.js', ruleId: 'github-token', line: 9 }
  ];
  assert.equal(compareSecretFindings(base, same).length, 0);
  const delta = compareSecretFindings(base, added);
  assert.equal(delta.length, 1);
  assert.equal(delta[0].path, 'src/leak.js');
});

test('buildReceipt and verifyReceipt detect tampering', () => {
  const r = buildReceipt({
    item: { id: 'gs-a-1', file: 'src/a.js', line: 4, raw: '// eslint-disable' },
    shiftId: 'gs-1',
    targetSha: 'abc123',
    before: { check: { cmd: 'eslint src/a.js', exitCode: 1, stderr: 'bad' } },
    after: { diffStat: '1 file changed', check: { cmd: 'eslint src/a.js', exitCode: 0 } },
    tirion: { sessionId: 'sess_1', profile: 'google', model: 'gemini-3.5-flash', exitCode: 0 }
  });
  assert.equal(verifyReceipt(r).ok, true);
  assert.equal(verifyReceipt({ ...r, targetSha: 'tampered' }).ok, false);
});

test('openDraftPr creates draft PR with redacted body and parses URL/number', async () => {
  const calls = [];
  const res = await openDraftPr({
    worktreePath: process.cwd(),
    branch: 'graveshift/gs-1/gs-a-1',
    baseBranch: 'main',
    title: 'fix: test',
    body: 'Token ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
    skipCommit: true,
    skipPush: true,
    runCommandImpl: async (c) => {
      calls.push(c);
      return { ok: true, exitCode: 0, stdout: 'https://github.com/Team-Chappal/graveshift/pull/42\n', stderr: '' };
    }
  });
  assert.equal(res.ok, true);
  assert.equal(res.number, 42);
  assert.equal(calls[0].cmd, 'gh');
  assert.ok(calls[0].args.includes('--draft'));
  const bodyIdx = calls[0].args.indexOf('--body');
  assert.doesNotMatch(calls[0].args[bodyIdx + 1], /ghp_/);
  assert.match(calls[0].args[bodyIdx + 1], /\[REDACTED\]/);
});

test('gateItem enforces anti-cheat, 5x flake verification, receipt, and PR cap', async () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-guard-state-'));
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-guard-runs-'));
  try {
    const store = await ShiftStore.open({ stateDir, runsDir, shiftId: 'gs-g', fresh: true });

    // 1. Happy path with 5x flake check -> PR_OPENED
    await store.addItem({ id: 'gs-c-1', lane: 'C', file: 'test/a.test.js', line: 2, kind: 'TEST_SKIP', raw: 'test.skip(...)' });
    await store.transition('gs-c-1', 'STRIPPED');
    await store.transition('gs-c-1', 'PROVEN_FAILING');
    await store.transition('gs-c-1', 'FIXING');

    let flakeCalls = 0;
    const okRes = await gateItem({
      item: store.getItem('gs-c-1'),
      worktree: { path: stateDir, branch: 'graveshift/gs-g/gs-c-1' },
      config: { limits: { maxDraftPrs: 1 }, target: { baseBranch: 'main' } },
      store,
      check: { cmd: 'node --test test/a.test.js', exitCode: 1, stderr: 'flaky' },
      isFlaky: true,
      tirionResult: { sessionId: 'sess_ok', lane: { profile: 'google', model: 'gemini-3.5-flash' }, exitCode: 0 },
      secretsScanImpl: async () => ({ ok: true, findings: [] }),
      runCommandImpl: async ({ cmd, args }) => {
        if (cmd === 'git' && args[1] === '--name-only') return { ok: true, exitCode: 0, stdout: 'test/a.test.js\n', stderr: '' };
        if (cmd === 'git' && args[0] === 'status') return { ok: true, exitCode: 0, stdout: ' M test/a.test.js\n', stderr: '' };
        if (cmd === 'git' && args[1] === '-U0') return { ok: true, exitCode: 0, stdout: '--- a/test/a.test.js\n+++ b/test/a.test.js\n@@ -1,1 +1,1 @@\n-test.skip("a", () => {});\n+test("a", () => { assert.equal(1, 1); });\n', stderr: '' };
        if (cmd === 'git' && args[1] === '--shortstat') return { ok: true, exitCode: 0, stdout: ' 1 file changed, 1 insertion(+), 1 deletion(-)\n', stderr: '' };
        if (cmd === 'node') {
          flakeCalls++;
          return { ok: true, exitCode: 0, stdout: 'ok', stderr: '' };
        }
        return { ok: true, exitCode: 0, stdout: '', stderr: '' };
      },
      openDraftPrImpl: async () => ({ ok: true, number: 7, url: 'https://github.com/Team-Chappal/graveshift/pull/7' })
    });

    assert.equal(okRes.ok, true);
    assert.equal(okRes.status, 'PR_OPENED');
    assert.equal(flakeCalls, 5);
    assert.equal(verifyReceipt(okRes.receipt).ok, true);
    assert.equal(store.getItem('gs-c-1').status, 'PR_OPENED');

    // 2. Anti-cheat block -> RESTORED_NEEDS_USER
    await store.addItem({ id: 'gs-a-2', lane: 'A', file: 'src/b.js', line: 1, kind: 'ESLINT_DISABLE', raw: '// eslint-disable' });
    await store.transition('gs-a-2', 'STRIPPED');
    await store.transition('gs-a-2', 'PROVEN_FAILING');
    await store.transition('gs-a-2', 'FIXING');

    const cheatRes = await gateItem({
      item: store.getItem('gs-a-2'),
      worktree: { path: stateDir, branch: 'graveshift/gs-g/gs-a-2' },
      config: { limits: { maxDraftPrs: 10 } },
      store,
      secretsScanImpl: async () => ({ ok: true, findings: [] }),
      runCommandImpl: async ({ cmd, args }) => {
        if (cmd === 'git' && args[1] === '--name-only') return { ok: true, exitCode: 0, stdout: 'src/b.js\n', stderr: '' };
        if (cmd === 'git' && args[0] === 'status') return { ok: true, exitCode: 0, stdout: '', stderr: '' };
        if (cmd === 'git' && args[1] === '-U0') return { ok: true, exitCode: 0, stdout: '--- a/src/b.js\n+++ b/src/b.js\n@@ -1,0 +1,1 @@\n+// NOSONAR\n', stderr: '' };
        return { ok: true, exitCode: 0, stdout: '', stderr: '' };
      }
    });
    assert.equal(cheatRes.ok, false);
    assert.equal(cheatRes.reason, 'anti_cheat_blocked');
    assert.equal(store.getItem('gs-a-2').status, 'RESTORED_NEEDS_USER');

    // 3. PR cap reached -> RESTORED_NEEDS_USER (maxDraftPrs is 1 and 1 PR already opened)
    await store.addItem({ id: 'gs-a-3', lane: 'A', file: 'src/c.js', line: 1, kind: 'ESLINT_DISABLE', raw: '// eslint-disable' });
    await store.transition('gs-a-3', 'STRIPPED');
    await store.transition('gs-a-3', 'PROVEN_FAILING');
    await store.transition('gs-a-3', 'FIXING');

    const capRes = await gateItem({
      item: store.getItem('gs-a-3'),
      worktree: { path: stateDir, branch: 'graveshift/gs-g/gs-a-3' },
      config: { limits: { maxDraftPrs: 1 } },
      store,
      secretsScanImpl: async () => ({ ok: true, findings: [] }),
      runCommandImpl: async ({ cmd, args }) => {
        if (cmd === 'git' && args[1] === '--name-only') return { ok: true, exitCode: 0, stdout: 'src/c.js\n', stderr: '' };
        if (cmd === 'git' && args[0] === 'status') return { ok: true, exitCode: 0, stdout: '', stderr: '' };
        if (cmd === 'git' && args[1] === '-U0') return { ok: true, exitCode: 0, stdout: '--- a/src/c.js\n+++ b/src/c.js\n@@ -1,1 +1,1 @@\n-var x = 1;\n+const x = 1;\n', stderr: '' };
        if (cmd === 'git' && args[1] === '--shortstat') return { ok: true, exitCode: 0, stdout: '1 file changed\n', stderr: '' };
        return { ok: true, exitCode: 0, stdout: '', stderr: '' };
      }
    });
    assert.equal(capRes.ok, false);
    assert.equal(capRes.reason, 'pr_cap_reached');
    assert.equal(store.getItem('gs-a-3').status, 'RESTORED_NEEDS_USER');
  } finally {
    fs.rmSync(stateDir, { recursive: true, force: true });
    fs.rmSync(runsDir, { recursive: true, force: true });
  }
});

test('gateItem fails closed on missing baseline, ignores unchanged pre-existing secrets, blocks true new secrets, and scopes scan to changed files', async () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-guard-sec-state-'));
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-guard-sec-runs-'));
  try {
    const store = await ShiftStore.open({ stateDir, runsDir, shiftId: 'gs-sec', fresh: true });
    const mockGit = async ({ cmd, args }) => {
      if (cmd === 'git' && args[1] === '--name-only') return { ok: true, exitCode: 0, stdout: 'src/a.js\n', stderr: '' };
      if (cmd === 'git' && args[0] === 'status') return { ok: true, exitCode: 0, stdout: ' M src/a.js\n', stderr: '' };
      if (cmd === 'git' && args[1] === '-U0') return { ok: true, exitCode: 0, stdout: '--- a/src/a.js\n+++ b/src/a.js\n@@ -1,1 +1,1 @@\n-var x = 1;\n+const x = 1;\n', stderr: '' };
      if (cmd === 'git' && args[1] === '--shortstat') return { ok: true, exitCode: 0, stdout: '1 file changed\n', stderr: '' };
      return { ok: true, exitCode: 0, stdout: '', stderr: '' };
    };

    // 1. Failed baseline -> needs_secret_baseline (never compares against [])
    await store.addItem({ id: 'gs-s-1', lane: 'A', file: 'src/a.js', line: 1, kind: 'ESLINT_DISABLE', raw: '// eslint-disable' });
    await store.transition('gs-s-1', 'STRIPPED');
    await store.transition('gs-s-1', 'PROVEN_FAILING');
    await store.transition('gs-s-1', 'FIXING');

    let scanCalled = false;
    const baseFailRes = await gateItem({
      item: store.getItem('gs-s-1'),
      worktree: { path: stateDir, branch: 'graveshift/gs-sec/gs-s-1' },
      store,
      baseFindings: null,
      baseFindingsOk: false,
      secretsScanImpl: async () => { scanCalled = true; return { ok: true, findings: [] }; },
      runCommandImpl: mockGit
    });
    assert.equal(baseFailRes.ok, false);
    assert.equal(baseFailRes.reason, 'needs_secret_baseline');
    assert.equal(scanCalled, false);

    // 2. Scanner timeout during gate -> needs_secret_baseline (not needs_secret)
    await store.addItem({ id: 'gs-s-2', lane: 'A', file: 'src/a.js', line: 1, kind: 'ESLINT_DISABLE', raw: '// eslint-disable' });
    await store.transition('gs-s-2', 'STRIPPED');
    await store.transition('gs-s-2', 'PROVEN_FAILING');
    await store.transition('gs-s-2', 'FIXING');

    const scanErrRes = await gateItem({
      item: store.getItem('gs-s-2'),
      worktree: { path: stateDir, branch: 'graveshift/gs-sec/gs-s-2' },
      store,
      baseFindings: [],
      baseFindingsOk: true,
      secretsScanImpl: async () => ({ ok: false, error: 'timeout' }),
      runCommandImpl: mockGit
    });
    assert.equal(scanErrRes.ok, false);
    assert.equal(scanErrRes.reason, 'needs_secret_baseline');

    // 3. Unchanged pre-existing secret in changed file -> allowed, scoped to changedFiles
    await store.addItem({ id: 'gs-s-3', lane: 'A', file: 'src/a.js', line: 1, kind: 'ESLINT_DISABLE', raw: '// eslint-disable' });
    await store.transition('gs-s-3', 'STRIPPED');
    await store.transition('gs-s-3', 'PROVEN_FAILING');
    await store.transition('gs-s-3', 'FIXING');

    let seenTargets = null;
    const preExisting = [{ path: 'src/a.js', line: 10, ruleId: 'generic-example' }];
    const unchangedRes = await gateItem({
      item: store.getItem('gs-s-3'),
      worktree: { path: stateDir, branch: 'graveshift/gs-sec/gs-s-3' },
      store,
      baseFindings: preExisting,
      baseFindingsOk: true,
      dryRunPr: true,
      secretsScanImpl: async (opts) => {
        seenTargets = opts.targets;
        return { ok: true, findings: preExisting };
      },
      runCommandImpl: mockGit
    });
    assert.equal(unchangedRes.ok, true);
    assert.deepEqual(seenTargets, ['src/a.js']);

    // 4. True new secret introduced -> still blocks with needs_secret
    await store.addItem({ id: 'gs-s-4', lane: 'A', file: 'src/a.js', line: 1, kind: 'ESLINT_DISABLE', raw: '// eslint-disable' });
    await store.transition('gs-s-4', 'STRIPPED');
    await store.transition('gs-s-4', 'PROVEN_FAILING');
    await store.transition('gs-s-4', 'FIXING');

    const newSecretRes = await gateItem({
      item: store.getItem('gs-s-4'),
      worktree: { path: stateDir, branch: 'graveshift/gs-sec/gs-s-4' },
      store,
      baseFindings: preExisting,
      baseFindingsOk: true,
      secretsScanImpl: async () => ({
        ok: true,
        findings: [...preExisting, { path: 'src/a.js', line: 2, ruleId: 'github-token' }]
      }),
      runCommandImpl: mockGit
    });
    assert.equal(newSecretRes.ok, false);
    assert.equal(newSecretRes.reason, 'needs_secret');
  } finally {
    fs.rmSync(stateDir, { recursive: true, force: true });
    fs.rmSync(runsDir, { recursive: true, force: true });
  }
});

test('gateItem opens draft PR before polling Sonar, parks sonar_gate_failed / sonar_proof_unavailable, and only marks proven on OK', async () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-guard-sonar-state-'));
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-guard-sonar-runs-'));
  try {
    const store = await ShiftStore.open({ stateDir, runsDir, shiftId: 'gs-sonar', fresh: true });
    const mockGit = async ({ cmd, args }) => {
      if (cmd === 'git' && args[1] === '--name-only') return { ok: true, exitCode: 0, stdout: 'src/a.js\n', stderr: '' };
      if (cmd === 'git' && args[0] === 'status') return { ok: true, exitCode: 0, stdout: ' M src/a.js\n', stderr: '' };
      if (cmd === 'git' && args[1] === '-U0') return { ok: true, exitCode: 0, stdout: '--- a/src/a.js\n+++ b/src/a.js\n@@ -1,1 +1,1 @@\n-var x = 1;\n+const x = 1;\n', stderr: '' };
      if (cmd === 'git' && args[1] === '--shortstat') return { ok: true, exitCode: 0, stdout: '1 file changed\n', stderr: '' };
      return { ok: true, exitCode: 0, stdout: '', stderr: '' };
    };

    const prep = async (id) => {
      await store.addItem({ id, lane: 'A', file: 'src/a.js', line: 1, kind: 'ESLINT_DISABLE', raw: '// eslint-disable' });
      await store.transition(id, 'STRIPPED');
      await store.transition(id, 'PROVEN_FAILING');
      await store.transition(id, 'FIXING');
      return store.getItem(id);
    };

    // 1. Draft PR opens BEFORE Sonar poll; gate ERROR leaves draft open and parks sonar_gate_failed
    const order = [];
    const item1 = await prep('gs-sn-1');
    const failRes = await gateItem({
      item: item1,
      worktree: { path: stateDir, branch: 'graveshift/gs-sonar/gs-sn-1' },
      config: { limits: { maxDraftPrs: 10 }, target: { baseBranch: 'main' }, targetSonar: { required: true } },
      store,
      baseFindings: [],
      baseFindingsOk: true,
      secretsScanImpl: async () => ({ ok: true, findings: [] }),
      runCommandImpl: mockGit,
      openDraftPrImpl: async () => {
        order.push('pr');
        return { ok: true, number: 101, url: 'https://github.com/org/repo/pull/101' };
      },
      sonarClient: {
        available: true,
        projectKey: 'org_repo',
        getGateStatus: async ({ pullRequest }) => {
          order.push(`sonar:${pullRequest}`);
          return { available: true, ok: true, gate: 'ERROR', url: 'https://sonarcloud.io/dashboard?id=org_repo&pullRequest=101' };
        }
      },
      sonarPollAttempts: 2,
      sonarPollIntervalMs: 0
    });
    assert.deepEqual(order, ['pr', 'sonar:101']);
    assert.equal(failRes.ok, false);
    assert.equal(failRes.status, 'PARKED_NEEDS_USER');
    assert.equal(failRes.reason, 'sonar_gate_failed');
    assert.equal(failRes.proven, false);
    assert.equal(failRes.pr.number, 101);

    // 2. Sonar unavailable -> parks sonar_proof_unavailable, never proven
    const item2 = await prep('gs-sn-2');
    const unavailRes = await gateItem({
      item: item2,
      worktree: { path: stateDir, branch: 'graveshift/gs-sonar/gs-sn-2' },
      config: { limits: { maxDraftPrs: 10 }, target: { baseBranch: 'main' }, targetSonar: { required: true } },
      store,
      baseFindings: [],
      baseFindingsOk: true,
      secretsScanImpl: async () => ({ ok: true, findings: [] }),
      runCommandImpl: mockGit,
      openDraftPrImpl: async () => ({ ok: true, number: 102, url: 'https://github.com/org/repo/pull/102' }),
      sonarClient: {
        available: false,
        projectKey: '',
        getGateStatus: async () => ({ available: false, ok: false, gate: 'NOT_AVAILABLE', url: null })
      },
      sonarPollAttempts: 1,
      sonarPollIntervalMs: 0
    });
    assert.equal(unavailRes.ok, false);
    assert.equal(unavailRes.status, 'PARKED_NEEDS_USER');
    assert.equal(unavailRes.reason, 'sonar_proof_unavailable');
    assert.equal(unavailRes.proven, false);

    // 3. Sonar OK -> PR_OPENED and proven: true
    const item3 = await prep('gs-sn-3');
    const okRes = await gateItem({
      item: item3,
      worktree: { path: stateDir, branch: 'graveshift/gs-sonar/gs-sn-3' },
      config: { limits: { maxDraftPrs: 10 }, target: { baseBranch: 'main' }, targetSonar: { required: true } },
      store,
      baseFindings: [],
      baseFindingsOk: true,
      secretsScanImpl: async () => ({ ok: true, findings: [] }),
      runCommandImpl: mockGit,
      openDraftPrImpl: async () => ({ ok: true, number: 103, url: 'https://github.com/org/repo/pull/103' }),
      sonarClient: {
        available: true,
        projectKey: 'org_repo',
        getGateStatus: async () => ({ available: true, ok: true, gate: 'OK', url: 'https://sonarcloud.io/dashboard?id=org_repo&pullRequest=103' })
      },
      sonarPollAttempts: 1,
      sonarPollIntervalMs: 0
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.status, 'PR_OPENED');
    assert.equal(okRes.proven, true);
    assert.equal(okRes.receipt.sonar.gate, 'OK');

    // 4. Configured target Sonar + unavailable client -> fail-closed: PR opens once, parks sonar_proof_unavailable
    const item4 = await prep('gs-sn-4');
    let openCalls4 = 0;
    const configuredRes = await gateItem({
      item: item4,
      worktree: { path: stateDir, branch: 'graveshift/gs-sonar/gs-sn-4' },
      config: {
        limits: { maxDraftPrs: 10 },
        target: { baseBranch: 'main' },
        targetSonar: { hostUrl: 'https://sonarcloud.io', organization: 'team-chappal', projectKey: 'Team-Chappal_target', required: false }
      },
      store,
      baseFindings: [],
      baseFindingsOk: true,
      secretsScanImpl: async () => ({ ok: true, findings: [] }),
      runCommandImpl: mockGit,
      openDraftPrImpl: async () => {
        openCalls4++;
        return { ok: true, number: 104, url: 'https://github.com/org/repo/pull/104' };
      },
      sonarClient: {
        available: false,
        projectKey: '',
        getGateStatus: async () => ({ available: false, ok: false, gate: 'NOT_AVAILABLE', url: null })
      },
      sonarPollAttempts: 1,
      sonarPollIntervalMs: 0
    });
    assert.equal(openCalls4, 1);
    assert.equal(configuredRes.ok, false);
    assert.equal(configuredRes.status, 'PARKED_NEEDS_USER');
    assert.equal(configuredRes.reason, 'sonar_proof_unavailable');
    assert.equal(configuredRes.proven, false);
    assert.equal(configuredRes.pr.url, 'https://github.com/org/repo/pull/104');
    assert.equal(configuredRes.receipt.sonar.gate, 'NOT_AVAILABLE');
    const parked4 = store.getItem('gs-sn-4');
    assert.equal(parked4.status, 'PARKED_NEEDS_USER');
    assert.equal(parked4.pr.url, 'https://github.com/org/repo/pull/104');
    const events4 = fs.readFileSync(path.join(runsDir, 'gs-sonar.jsonl'), 'utf8');
    assert.match(events4, /pr\.open/);
  } finally {
    fs.rmSync(stateDir, { recursive: true, force: true });
    fs.rmSync(runsDir, { recursive: true, force: true });
  }
});

test('gateItem re-checks using exact argv with spaced executable path', async () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-guard-sp-state-'));
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-guard-sp-runs-'));
  try {
    const store = await ShiftStore.open({ stateDir, runsDir, shiftId: 'gs-sp', fresh: true });
    await store.addItem({ id: 'gs-sp-1', lane: 'C', file: 'test/sp.test.js', line: 1, kind: 'TEST_SKIP', raw: "test.skip('x', () => {});" });
    await store.transition('gs-sp-1', 'STRIPPED');
    await store.transition('gs-sp-1', 'PROVEN_FAILING');
    await store.transition('gs-sp-1', 'FIXING');
    const item = store.getItem('gs-sp-1');

    const nodeCalls = [];
    const runCommandImpl = async ({ cmd, args }) => {
      if (cmd === 'git' && args[0] === 'diff' && args[1] === '--name-only') return { ok: true, exitCode: 0, stdout: 'test/sp.test.js\n', stderr: '' };
      if (cmd === 'git' && args[0] === 'status') return { ok: true, exitCode: 0, stdout: ' M test/sp.test.js\n', stderr: '' };
      if (cmd === 'git' && args[1] === '-U0') return { ok: true, exitCode: 0, stdout: '--- a/test/sp.test.js\n+++ b/test/sp.test.js\n@@ -1,1 +1,1 @@\n-test.skip(\'x\', () => {});\n+test(\'x\', () => { assert.equal(1, 1); });\n', stderr: '' };
      if (cmd === 'git' && args[1] === '--shortstat') return { ok: true, exitCode: 0, stdout: '1 file changed\n', stderr: '' };
      if (cmd === 'git' && args[0] === 'rev-parse') return { ok: true, exitCode: 0, stdout: 'abc123\n', stderr: '' };
      if (cmd === 'git') return { ok: true, exitCode: 0, stdout: '', stderr: '' };

      if (cmd === 'C:\\Program Files\\nodejs\\node.exe') {
        nodeCalls.push({ cmd, args });
        return { ok: true, exitCode: 0, stdout: 'ok', stderr: '' };
      }
      if (cmd === 'C:\\Program') {
        nodeCalls.push({ cmd, args });
        return { ok: false, exitCode: 127, stdout: '', stderr: 'ENOENT' };
      }
      return { ok: true, exitCode: 0, stdout: '', stderr: '' };
    };

    const res = await gateItem({
      item,
      worktree: { path: stateDir, branch: 'graveshift/gs-sp/gs-sp-1' },
      config: { limits: { maxDraftPrs: 1 }, target: { baseBranch: 'main' } },
      store,
      baseFindings: [],
      baseFindingsOk: true,
      check: { cmd: 'C:\\Program Files\\nodejs\\node.exe --test test/sp.test.js', argv: ['C:\\Program Files\\nodejs\\node.exe', '--test', 'test/sp.test.js'], exitCode: 1, stderr: 'fails' },
      tirionResult: { sessionId: 'sess_sp', lane: { profile: 'google', model: 'gemini-3.5-flash-lite' }, exitCode: 0 },
      secretsScanImpl: async () => ({ ok: true, findings: [] }),
      openDraftPrImpl: async () => ({ ok: true, number: 12, url: 'https://github.com/Team-Chappal/graveshift-target/pull/12' }),
      runCommandImpl
    });

    assert.equal(res.ok, true);
    assert.equal(res.status, 'PR_OPENED');
    assert.ok(nodeCalls.length >= 1);
    assert.ok(nodeCalls.every(c => c.cmd === 'C:\\Program Files\\nodejs\\node.exe' && c.args[0] === '--test'));
  } finally {
    fs.rmSync(stateDir, { recursive: true, force: true });
    fs.rmSync(runsDir, { recursive: true, force: true });
  }
});
