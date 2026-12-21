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
  const base = [{ path: 'docs/ex.js', ruleId: 'generic-key', line: 1 }];
  const same = [{ path: 'docs/ex.js', ruleId: 'generic-key', line: 1 }];
  const added = [
    { path: 'docs/ex.js', ruleId: 'generic-key', line: 1 },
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
