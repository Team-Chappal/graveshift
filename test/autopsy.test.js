import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AutopsyError,
  ENV_ERROR_REGEX,
  isEnvErrorOutput,
  detectPackageManager,
  repairWorktreeDeps,
  stripSilencer,
  detectChecks,
  runCommand,
  classifyTestRuns,
  autopsyItem,
  runLane
} from '../src/autopsy.js';
import { ShiftStore } from '../src/state.js';

const fakeTirionPath = path.resolve('test/fixtures/fake-tirion-autopsy.mjs');

test('stripSilencer covers all kinds and edge cases', () => {
  const src1 = `// eslint-disable-next-line no-console\nconsole.log(1);`;
  const res1 = stripSilencer(src1, { line: 1, kind: 'ESLINT_DISABLE' });
  assert.equal(res1.changed, true);
  assert.equal(res1.text, 'console.log(1);');

  const src2 = `const x = 1; // NOSONAR`;
  const res2 = stripSilencer(src2, { line: 1, kind: 'NOSONAR' });
  assert.equal(res2.changed, true);
  assert.equal(res2.text, 'const x = 1;');

  const src3 = `const x = /* NOSONAR */ 1;`;
  const res3 = stripSilencer(src3, { line: 1, kind: 'NOSONAR' });
  assert.equal(res3.changed, true);
  assert.equal(res3.text, 'const x = 1;');

  const src4 = `// @ts-ignore\nconst x: any = 1;`;
  const res4 = stripSilencer(src4, { line: 1, kind: 'TS_IGNORE' });
  assert.equal(res4.changed, true);
  assert.equal(res4.text, 'const x: any = 1;');

  const src5 = `const x = y as any;`;
  const res5 = stripSilencer(src5, { line: 1, kind: 'AS_ANY' });
  assert.equal(res5.changed, true);
  assert.equal(res5.text, 'const x = y;');

  const src6 = `it.skip('test', () => {});\nxit('other', () => {});`;
  const res6a = stripSilencer(src6, { line: 1, kind: 'TEST_SKIP' });
  assert.equal(res6a.text.startsWith("it('test',"), true);
  const res6b = stripSilencer(src6, { line: 2, kind: 'TEST_SKIP' });
  assert.equal(res6b.text.includes("it('other',"), true);

  const src7 = `test.only('only', () => {});\nfit('fit', () => {});`;
  const res7a = stripSilencer(src7, { line: 1, kind: 'TEST_ONLY' });
  assert.equal(res7a.text.startsWith("test('only',"), true);
  const res7b = stripSilencer(src7, { line: 2, kind: 'TEST_ONLY' });
  assert.equal(res7b.text.includes("it('fit',"), true);

  const src8 = `it('hollow', () => {});`;
  const res8 = stripSilencer(src8, { line: 1, kind: 'HOLLOW_TEST' });
  assert.equal(res8.changed, false);
  assert.equal(res8.text, src8);

  const srcCrlf = '// eslint-disable\r\nconst x = 1;';
  const resCrlf = stripSilencer(srcCrlf, { line: 1, kind: 'ESLINT_DISABLE' });
  assert.equal(resCrlf.text.includes('\r\n'), true);

  assert.throws(() => stripSilencer('const x = 1;', { line: 1, kind: 'NOSONAR' }), AutopsyError);
  assert.throws(() => stripSilencer('const s = "as any";', { line: 1, kind: 'AS_ANY' }), AutopsyError);
});

test('detectChecks covers script detection, local .bin, and fallbacks', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-checks-'));
  try {
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({
      scripts: { test: 'node --test', lint: 'eslint .', typecheck: 'tsc --noEmit' }
    }));

    const cC = detectChecks({ targetDir: tmp, lane: 'C', file: 'test/a.test.js' });
    assert.equal(cC.commands[0].id, 'test-script-node');

    const cA = detectChecks({ targetDir: tmp, lane: 'A', file: 'src/a.js' });
    assert.equal(cA.commands[0].id, 'lint-script');

    const cB = detectChecks({ targetDir: tmp, lane: 'B' });
    assert.equal(cB.commands[0].id, 'typecheck-script');

    const cA2 = detectChecks({ targetDir: tmp, lane: 'A2' });
    assert.equal(cA2.commands.length, 0);

    assert.throws(() => detectChecks({ targetDir: tmp, lane: 'X' }), AutopsyError);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('runCommand success, non-zero exit redaction, timeout, and arg validation', async () => {
  const resSuccess = await runCommand({
    cmd: process.execPath,
    args: ['-e', 'console.log("hello")']
  });
  assert.equal(resSuccess.ok, true);
  assert.equal(resSuccess.exitCode, 0);
  assert.equal(resSuccess.stdout.includes('hello'), true);

  const resRedact = await runCommand({
    cmd: process.execPath,
    args: ['-e', 'console.error("ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abc")']
  });
  assert.equal(resRedact.stderr.includes('[REDACTED]'), true);
  assert.equal(resRedact.stderr.includes('ghp_'), false);

  const resTimeout = await runCommand({
    cmd: process.execPath,
    args: ['-e', 'setInterval(() => {}, 1000)'],
    timeoutMs: 300
  });
  assert.equal(resTimeout.timedOut, true);
  assert.equal(resTimeout.ok, false);

  const resBad = await runCommand({
    cmd: 'definitely-not-a-real-binary-xyz',
    args: []
  });
  assert.equal(resBad.ok, false);
  assert.equal(resBad.exitCode, 127);
  assert.ok(resBad.error);

  await assert.rejects(() => runCommand({ cmd: 'node', args: [123] }), AutopsyError);
  await assert.rejects(() => runCommand({ cmd: 'node', timeoutMs: 0 }), AutopsyError);
});

test('classifyTestRuns classifies test runs correctly', () => {
  const rPass = { exitCode: 0, timedOut: false, output: 'ok' };
  const rFail = { exitCode: 1, timedOut: false, output: 'fail' };
  const rEnv = { exitCode: 1, timedOut: false, output: 'ECONNREFUSED 127.0.0.1:5432' };

  assert.equal(classifyTestRuns([rPass, rPass, rPass]).classification, 'PASSING');
  assert.equal(classifyTestRuns([rFail, rFail, rFail]).classification, 'BROKEN');
  assert.equal(classifyTestRuns([rPass, rFail, rPass]).classification, 'FLAKY');
  assert.equal(classifyTestRuns([rEnv, rEnv, rEnv]).classification, 'NEEDS_ENV');

  assert.throws(() => classifyTestRuns([]), AutopsyError);
});

test('autopsyItem lane A clean vs failing and A2 parked', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-autopsy-item-'));
  const wtRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-wt-root-'));
  const prevWtRoot = process.env.FAKE_TIRION_WORKTREE_ROOT;
  const prevSource = process.env.FAKE_TIRION_SOURCE;
  process.env.FAKE_TIRION_WORKTREE_ROOT = wtRoot;
  process.env.FAKE_TIRION_SOURCE = tmp;
  try {
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({
      name: 'test-proj',
      scripts: { lint: 'node check-lint.js' }
    }));

    fs.writeFileSync(path.join(tmp, 'check-lint.js'), `
      const fs = require('fs');
      const file = process.argv[process.argv.length - 1];
      const content = fs.readFileSync(file, 'utf8');
      if (content.includes('var ')) {
        console.error('lint error: no var');
        process.exit(1);
      }
      process.exit(0);
    `);

    fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'src', 'clean.js'), '// eslint-disable-next-line no-console\nconst x = 1;\n');

    const item = {
      id: 'item-1',
      lane: 'A',
      file: 'src/clean.js',
      line: 1,
      kind: 'ESLINT_DISABLE',
      raw: '// eslint-disable-next-line no-console'
    };

    const res = await autopsyItem({
      item,
      targetDir: tmp,
      bin: [process.execPath, fakeTirionPath]
    });

    assert.equal(res.ok, true);
    assert.equal(res.status, 'PROVEN_CLEAN');
    assert.ok(res.worktree);

    const itemA2 = {
      id: 'item-2',
      lane: 'A2',
      file: 'src/clean.js',
      line: 1,
      kind: 'NOSONAR',
      raw: '// NOSONAR'
    };

    const resA2 = await autopsyItem({
      item: itemA2,
      targetDir: tmp,
      bin: [process.execPath, fakeTirionPath]
    });
    assert.equal(resA2.ok, true);
    assert.equal(resA2.status, 'PARKED_NEEDS_USER');
    assert.equal(resA2.reason, 'sonar_proof_unavailable');
  } finally {
    if (prevWtRoot === undefined) delete process.env.FAKE_TIRION_WORKTREE_ROOT;
    else process.env.FAKE_TIRION_WORKTREE_ROOT = prevWtRoot;
    if (prevSource === undefined) delete process.env.FAKE_TIRION_SOURCE;
    else process.env.FAKE_TIRION_SOURCE = prevSource;
    fs.rmSync(wtRoot, { recursive: true, force: true });
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('autopsyItem lane C test passing, hollow test force failing, and needs env', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-autopsy-c-'));
  const wtRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-wt-root-'));
  const prevWtRoot = process.env.FAKE_TIRION_WORKTREE_ROOT;
  const prevSource = process.env.FAKE_TIRION_SOURCE;
  process.env.FAKE_TIRION_WORKTREE_ROOT = wtRoot;
  process.env.FAKE_TIRION_SOURCE = tmp;
  try {
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({
      name: 'test-proj',
      scripts: { test: 'node --test' },
      type: 'module'
    }));

    fs.mkdirSync(path.join(tmp, 'test'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'test', 'sample.test.js'), `
      import test from 'node:test';
      import assert from 'node:assert';
      test.skip('adds', () => {
        assert.equal(1 + 1, 2);
      });
    `);

    const item = {
      id: 'item-c1',
      lane: 'C',
      file: 'test/sample.test.js',
      line: 4,
      kind: 'TEST_SKIP',
      raw: "test.skip('adds', () => {"
    };

    const res = await autopsyItem({
      item,
      targetDir: tmp,
      bin: [process.execPath, fakeTirionPath]
    });

    assert.equal(res.ok, true);
    assert.equal(res.status, 'PROVEN_CLEAN');
    assert.equal(res.classify.classification, 'PASSING');
  } finally {
    if (prevWtRoot === undefined) delete process.env.FAKE_TIRION_WORKTREE_ROOT;
    else process.env.FAKE_TIRION_WORKTREE_ROOT = prevWtRoot;
    if (prevSource === undefined) delete process.env.FAKE_TIRION_SOURCE;
    else process.env.FAKE_TIRION_SOURCE = prevSource;
    fs.rmSync(wtRoot, { recursive: true, force: true });
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('runLane runs items with concurrency and returns counts', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-lane-'));
  const wtRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-wt-root-'));
  const prevWtRoot = process.env.FAKE_TIRION_WORKTREE_ROOT;
  const prevSource = process.env.FAKE_TIRION_SOURCE;
  process.env.FAKE_TIRION_WORKTREE_ROOT = wtRoot;
  process.env.FAKE_TIRION_SOURCE = tmp;
  try {
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({
      scripts: { lint: 'node -e "process.exit(0)"' }
    }));
    fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'src', 'a.js'), '// eslint-disable\nconst a = 1;');

    const items = [
      { id: '1', lane: 'A2', file: 'src/a.js', line: 1, kind: 'NOSONAR', raw: '// NOSONAR' },
      { id: '2', lane: 'A', file: 'src/a.js', line: 1, kind: 'ESLINT_DISABLE', raw: '// eslint-disable' }
    ];

    const res = await runLane({
      items,
      targetDir: tmp,
      concurrency: 2,
      bin: [process.execPath, fakeTirionPath]
    });

    assert.equal(res.ok, true);
    assert.equal(res.counts.parked, 1);
    assert.equal(res.counts.clean, 1);
  } finally {
    if (prevWtRoot === undefined) delete process.env.FAKE_TIRION_WORKTREE_ROOT;
    else process.env.FAKE_TIRION_WORKTREE_ROOT = prevWtRoot;
    if (prevSource === undefined) delete process.env.FAKE_TIRION_SOURCE;
    else process.env.FAKE_TIRION_SOURCE = prevSource;
    fs.rmSync(wtRoot, { recursive: true, force: true });
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('stripSilencer does not confuse exit() or profit() with xit/fit', () => {
  assert.throws(() => stripSilencer('process.exit(1);', { line: 1, kind: 'TEST_SKIP' }), AutopsyError);
  assert.throws(() => stripSilencer('const profit = 10;', { line: 1, kind: 'TEST_ONLY' }), AutopsyError);
});

test('autopsyItem lane A real failure, lane C hollow/needs-env, and ShiftStore integration', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-autopsy-store-'));
  const wtRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-wt-store-'));
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-state-store-'));
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-runs-store-'));
  const prevWtRoot = process.env.FAKE_TIRION_WORKTREE_ROOT;
  const prevSource = process.env.FAKE_TIRION_SOURCE;
  process.env.FAKE_TIRION_WORKTREE_ROOT = wtRoot;
  process.env.FAKE_TIRION_SOURCE = tmp;
  try {
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({
      name: 'store-proj',
      type: 'module',
      scripts: { lint: 'node check-lint.js', test: 'node --test' }
    }));
    fs.writeFileSync(path.join(tmp, 'check-lint.js'), `
      import fs from 'node:fs';
      const file = process.argv[process.argv.length - 1];
      const content = fs.readFileSync(file, 'utf8');
      if (content.includes('var ')) {
        console.error('no-var violation');
        process.exit(1);
      }
      process.exit(0);
    `);
    fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'src', 'bad.js'), '// eslint-disable-next-line no-var\nvar x = 1;\n');
    fs.mkdirSync(path.join(tmp, 'test'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'test', 'hollow.test.js'), "import test from 'node:test';\ntest('empty', () => {});\n");
    fs.writeFileSync(path.join(tmp, 'test', 'env.test.js'), "import test from 'node:test';\ntest.skip('db', () => { throw new Error('ECONNREFUSED 127.0.0.1:5432'); });\n");

    const store = await ShiftStore.open({ stateDir, runsDir, shiftId: 'gs-test', fresh: true });
    const badItem = await store.addItem({ id: 'gs-a-1', lane: 'A', file: 'src/bad.js', line: 1, kind: 'ESLINT_DISABLE', raw: '// eslint-disable-next-line no-var' });
    const hollowItem = await store.addItem({ id: 'gs-c-1', lane: 'C', file: 'test/hollow.test.js', line: 2, kind: 'HOLLOW_TEST', raw: "test('empty', () => {});", hasAssertions: false });
    const envItem = await store.addItem({ id: 'gs-c-2', lane: 'C', file: 'test/env.test.js', line: 2, kind: 'TEST_SKIP', raw: "test.skip('db', () => {" });

    const rBad = await autopsyItem({ item: badItem, targetDir: tmp, shiftId: 'gs-test', store, bin: [process.execPath, fakeTirionPath] });
    assert.equal(rBad.status, 'PROVEN_FAILING');
    assert.equal(store.getItem('gs-a-1').status, 'PROVEN_FAILING');
    assert.ok(store.getItem('gs-a-1').worktree);

    const rHollow = await autopsyItem({ item: hollowItem, targetDir: tmp, shiftId: 'gs-test', store, bin: [process.execPath, fakeTirionPath] });
    assert.equal(rHollow.status, 'PROVEN_FAILING');
    assert.equal(rHollow.classify.classification, 'PASSING');
    assert.equal(rHollow.check.classification, 'BROKEN');
    assert.equal(store.getItem('gs-c-1').status, 'PROVEN_FAILING');
    const hollowCheck = store.getItem('gs-c-1').check;
    assert.ok(Array.isArray(hollowCheck.argv));
    assert.equal(hollowCheck.argv[0], process.execPath);
    assert.ok(hollowCheck.argv.includes('--test'));
    assert.ok(hollowCheck.argv.includes('test/hollow.test.js'));

    const rEnv = await autopsyItem({ item: envItem, targetDir: tmp, shiftId: 'gs-test', store, bin: [process.execPath, fakeTirionPath] });
    assert.equal(rEnv.status, 'PARKED_NEEDS_USER');
    assert.equal(rEnv.reason, 'test_needs_env');
    assert.equal(store.getItem('gs-c-2').status, 'PARKED_NEEDS_USER');
  } finally {
    if (prevWtRoot === undefined) delete process.env.FAKE_TIRION_WORKTREE_ROOT;
    else process.env.FAKE_TIRION_WORKTREE_ROOT = prevWtRoot;
    if (prevSource === undefined) delete process.env.FAKE_TIRION_SOURCE;
    else process.env.FAKE_TIRION_SOURCE = prevSource;
    fs.rmSync(wtRoot, { recursive: true, force: true });
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.rmSync(stateDir, { recursive: true, force: true });
    fs.rmSync(runsDir, { recursive: true, force: true });
  }
});

test('isEnvErrorOutput and classifyTestRuns detect module/loader/runner env failures', () => {
  assert.ok(ENV_ERROR_REGEX instanceof RegExp);
  const samples = [
    "Error: Cannot find module 'vitest'",
    'code: MODULE_NOT_FOUND',
    'ERR_MODULE_NOT_FOUND: Cannot find package eslint',
    'at Function._resolveFilename (node:internal/modules/cjs/loader:1225:15)',
    "'vitest' is not recognized as an internal or external command",
    'bash: eslint: command not found'
  ];
  for (const s of samples) {
    assert.equal(isEnvErrorOutput(s, 1), true, `Expected env error for: ${s}`);
    const cls = classifyTestRuns([{ exitCode: 1, timedOut: false, output: s }]);
    assert.equal(cls.classification, 'NEEDS_ENV', `Expected NEEDS_ENV for: ${s}`);
  }
  assert.equal(isEnvErrorOutput('some error', 127), true);
  assert.equal(isEnvErrorOutput('AssertionError: expected 1 to equal 2', 1), false);
});

test('detectPackageManager and repairWorktreeDeps handle stub node_modules, missing vitest, and successful pnpm repair', () => {
  const target = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-repaired-target-'));
  const wt = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-repaired-wt-'));
  try {
    fs.writeFileSync(path.join(target, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n');
    fs.writeFileSync(path.join(target, 'package.json'), JSON.stringify({
      scripts: { test: 'vitest run' }
    }));
    fs.writeFileSync(path.join(wt, 'package.json'), JSON.stringify({
      scripts: { test: 'vitest run' }
    }));

    assert.equal(detectPackageManager(target), 'pnpm');

    // Case 1: stub node_modules in both -> missing vitest fails repair
    fs.mkdirSync(path.join(wt, 'node_modules'), { recursive: true });
    const missRes = repairWorktreeDeps({ targetDir: target, wtPath: wt, lane: 'C' });
    assert.equal(missRes.ok, false);
    assert.equal(missRes.requiredRunner, 'vitest');
    assert.match(missRes.reason, /vitest/i);

    // Case 2: real node_modules in target (with pnpm layout + .bin/vitest), empty stub in wt -> repair succeeds!
    const binDir = path.join(target, 'node_modules', '.bin');
    fs.mkdirSync(binDir, { recursive: true });
    fs.mkdirSync(path.join(target, 'node_modules', '.pnpm'), { recursive: true });
    const binName = process.platform === 'win32' ? 'vitest.cmd' : 'vitest';
    fs.writeFileSync(path.join(binDir, binName), 'echo ok\n');

    const okRes = repairWorktreeDeps({ targetDir: target, wtPath: wt, lane: 'C' });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.packageManager, 'pnpm');
    assert.ok(okRes.actions.some((a) => a.includes('linked:pnpm:root')));
    assert.ok(fs.existsSync(path.join(wt, 'node_modules', '.bin', binName)));
  } finally {
    fs.rmSync(wt, { recursive: true, force: true });
    fs.rmSync(target, { recursive: true, force: true });
  }
});

test('autopsyItem parks Lane A/B/C with NEEDS_ENV when runner missing or MODULE_NOT_FOUND', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-autopsy-env-'));
  const wtRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-wt-env-'));
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-state-env-'));
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-runs-env-'));
  const prevWtRoot = process.env.FAKE_TIRION_WORKTREE_ROOT;
  const prevSource = process.env.FAKE_TIRION_SOURCE;
  process.env.FAKE_TIRION_WORKTREE_ROOT = wtRoot;
  process.env.FAKE_TIRION_SOURCE = tmp;
  try {
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({
      name: 'env-proj',
      scripts: { test: 'vitest run', lint: 'eslint .', typecheck: 'tsc --noEmit' }
    }));
    fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'src', 'a.ts'), '// eslint-disable-next-line no-console\nconsole.log(1);\n');
    fs.writeFileSync(path.join(tmp, 'src', 'b.ts'), '// @ts-ignore\nconst x = 1;\n');
    fs.mkdirSync(path.join(tmp, 'test'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'test', 'c.test.ts'), "it.skip('works', () => {});\n");

    const store = await ShiftStore.open({ stateDir, runsDir, shiftId: 'gs-env', fresh: true });
    const itemA = await store.addItem({ id: 'gs-a-1', lane: 'A', file: 'src/a.ts', line: 1, kind: 'ESLINT_DISABLE', raw: '// eslint-disable-next-line no-console' });
    const itemB = await store.addItem({ id: 'gs-b-1', lane: 'B', file: 'src/b.ts', line: 1, kind: 'TS_IGNORE', raw: '// @ts-ignore' });
    const itemC = await store.addItem({ id: 'gs-c-1', lane: 'C', file: 'test/c.test.ts', line: 1, kind: 'TEST_SKIP', raw: "it.skip('works', () => {});" });

    // Missing eslint/tsc/vitest -> parked immediately without PROVEN_FAILING
    const rA = await autopsyItem({ item: itemA, targetDir: tmp, shiftId: 'gs-env', store, bin: [process.execPath, fakeTirionPath] });
    const rB = await autopsyItem({ item: itemB, targetDir: tmp, shiftId: 'gs-env', store, bin: [process.execPath, fakeTirionPath] });
    const rC = await autopsyItem({ item: itemC, targetDir: tmp, shiftId: 'gs-env', store, bin: [process.execPath, fakeTirionPath] });

    assert.equal(rA.status, 'PARKED_NEEDS_USER');
    assert.equal(rA.reason, 'needs_env');
    assert.equal(rA.classify.classification, 'NEEDS_ENV');

    assert.equal(rB.status, 'PARKED_NEEDS_USER');
    assert.equal(rB.reason, 'needs_env');
    assert.equal(rB.classify.classification, 'NEEDS_ENV');

    assert.equal(rC.status, 'PARKED_NEEDS_USER');
    assert.equal(rC.reason, 'test_needs_env');
    assert.equal(rC.classify.classification, 'NEEDS_ENV');

    // Runtime MODULE_NOT_FOUND in Lane C (with fake node --test command) -> parks test_needs_env on 1st run
    const itemC2 = await store.addItem({ id: 'gs-c-2', lane: 'C', file: 'test/c.test.ts', line: 1, kind: 'TEST_SKIP', raw: "it.skip('works', () => {});" });
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({
      name: 'env-proj',
      scripts: { test: 'node --test' }
    }));
    let calls = 0;
    const rC2 = await autopsyItem({
      item: itemC2,
      targetDir: tmp,
      shiftId: 'gs-env',
      store,
      bin: [process.execPath, fakeTirionPath],
      runCommandImpl: async () => {
        calls++;
        return {
          ok: false,
          exitCode: 1,
          timedOut: false,
          stdout: '',
          stderr: 'Error [ERR_MODULE_NOT_FOUND]: Cannot find package vitest',
          output: 'Error [ERR_MODULE_NOT_FOUND]: Cannot find package vitest',
          durationMs: 5
        };
      }
    });
    assert.equal(rC2.status, 'PARKED_NEEDS_USER');
    assert.equal(rC2.reason, 'test_needs_env');
    assert.equal(calls, 1);
  } finally {
    if (prevWtRoot === undefined) delete process.env.FAKE_TIRION_WORKTREE_ROOT;
    else process.env.FAKE_TIRION_WORKTREE_ROOT = prevWtRoot;
    if (prevSource === undefined) delete process.env.FAKE_TIRION_SOURCE;
    else process.env.FAKE_TIRION_SOURCE = prevSource;
    fs.rmSync(wtRoot, { recursive: true, force: true });
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.rmSync(stateDir, { recursive: true, force: true });
    fs.rmSync(runsDir, { recursive: true, force: true });
  }
});
