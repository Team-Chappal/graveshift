import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  tirionBin,
  parseJsonLoose,
  worktreeAdd,
  worktreeList,
  worktreeRemove,
  secretsScan,
  savings,
  runHeadless,
  TirionError
} from '../src/tirion.js';

const fixturePath = path.resolve('test/fixtures/fake-tirion.mjs');

test('tirionBin respects TIRION_BIN env', () => {
  const orig = process.env.TIRION_BIN;
  try {
    process.env.TIRION_BIN = 'custom-tirion-path';
    assert.equal(tirionBin(), 'custom-tirion-path');
  } finally {
    if (orig === undefined) delete process.env.TIRION_BIN;
    else process.env.TIRION_BIN = orig;
  }
});

test('parseJsonLoose parses clean and BOM-prefixed json', () => {
  const obj = parseJsonLoose('\uFEFF{"schema":1,"command":"test"}');
  assert.deepEqual(obj, { schema: 1, command: 'test' });

  const embedded = parseJsonLoose('some log info {"a": 123} trailing info');
  assert.deepEqual(embedded, { a: 123 });

  assert.throws(() => parseJsonLoose('not json at all'), TirionError);
});

test('worktreeAdd success and validation', async () => {
  await assert.rejects(async () => {
    await worktreeAdd({ slug: 'invalid slug!', bin: [process.execPath, fixturePath] });
  }, TirionError);

  const res = await worktreeAdd({
    slug: 'probe-wt',
    branch: 'graveshift/gs-1/itm-1',
    from: 'main',
    bin: [process.execPath, fixturePath]
  });
  assert.equal(res.ok, true);
  assert.equal(res.slug, 'probe-wt');
  assert.equal(res.status, 'ready');
  assert.equal(res.branch, 'graveshift/gs-1/itm-1');
  assert.equal(res.startCommit, '16eff1d8...');
});

test('worktreeList success', async () => {
  const res = await worktreeList({ bin: [process.execPath, fixturePath] });
  assert.equal(res.ok, true);
  assert.equal(res.worktrees.length, 1);
  assert.equal(res.worktrees[0].slug, 'probe-wt');
  assert.equal(res.worktrees[0].dirty, 0);
});

test('worktreeRemove success', async () => {
  const res = await worktreeRemove({ slug: 'probe-wt', bin: [process.execPath, fixturePath] });
  assert.equal(res.ok, true);
  assert.equal(res.slug, 'probe-wt');
  assert.equal(res.status, 'removed');
});

test('secretsScan parses findings cleanly', async () => {
  const res = await secretsScan({
    target: '.',
    untracked: true,
    noExamples: true,
    bin: [process.execPath, fixturePath]
  });
  assert.equal(res.ok, true);
  assert.equal(res.outcome, 'findings');
  assert.equal(res.findings.length, 1);
  assert.equal(res.findings[0].path, 'leak.js');
  assert.equal(res.findings[0].ruleId, 'openrouter-api-key');
  assert.equal(res.findings[0].column, 62);
  assert.equal(res.findings[0].line, 1);
});

test('secretsScan scans each target in its own invocation', async () => {
  const res = await secretsScan({
    targets: ['a.js', 'b.js'],
    untracked: true,
    noExamples: true,
    bin: [process.execPath, fixturePath]
  });
  assert.equal(res.ok, true);
  assert.equal(res.outcome, 'findings');
  assert.equal(res.findings.length, 2);
  assert.equal(res.scannedFiles, 6);
  assert.equal(res.selectedFiles, 6);
});

test('savings parses coverage and micros', async () => {
  const res = await savings({ scope: 'workspace', bin: [process.execPath, fixturePath] });
  assert.equal(res.ok, true);
  assert.equal(res.estimatedUsdMicros, 467440);
  assert.equal(res.estimatedUsd, 467440 / 1e6);
  assert.equal(res.pricedEvents, 131);
});

test('runHeadless echo-args validates arguments', async () => {
  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'gs-headless-'));
  const promptFilePath = path.join(tmpDir, 'prompt.md');
  await fs.promises.writeFile(promptFilePath, 'Hello prompt file');

  try {
    const res = await runHeadless({
      promptFile: 'prompt.md',
      cwd: tmpDir,
      timeoutSec: 10,
      profile: 'google',
      model: 'gemini-3.5-flash-lite',
      access: 'workspace',
      permissionMode: 'fail-on-ask',
      extraArgs: ['--dry-run'],
      env: { ...process.env, FAKE_TIRION_MODE: 'echo-args' },
      bin: [process.execPath, fixturePath]
    });

    assert.equal(res.ok, false); // echo-args outputs args json, not completed outcome
    const argsData = JSON.parse(res.stdout);
    assert.ok(argsData.args.includes('--prompt'));
    assert.ok(argsData.args.includes('--format'));
    assert.ok(argsData.args.includes('result-json'));
    assert.ok(argsData.args.some(a => a.includes('prompt.md')));
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});

test('runHeadless guards forbid forbidden lanes and network args', async () => {
  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'gs-guard-'));
  try {
    await assert.rejects(async () => {
      await runHeadless({
        prompt: 'test',
        cwd: tmpDir,
        profile: 'fortytwo',
        model: 'deepseek',
        bin: [process.execPath, fixturePath]
      });
    }, TirionError);

    await assert.rejects(async () => {
      await runHeadless({
        prompt: 'test',
        cwd: tmpDir,
        extraArgs: ['--allow-network'],
        bin: [process.execPath, fixturePath]
      });
    }, TirionError);
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});

test('runHeadless ok mode parses success result', async () => {
  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'gs-ok-'));
  try {
    const res = await runHeadless({
      prompt: 'do work',
      cwd: tmpDir,
      profile: 'google',
      model: 'gemini-3.5-flash-lite',
      env: { ...process.env, FAKE_TIRION_MODE: 'ok' },
      bin: [process.execPath, fixturePath]
    });

    assert.equal(res.ok, true);
    assert.equal(res.sessionId, 'sess_123');
    assert.equal(res.outcome, 'completed');
    assert.equal(res.finalText, 'done');
    assert.equal(res.usage.provider, 'google');
    assert.equal(res.usage.referenceCostUsd, 0.05);
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});

test('runHeadless timeout and tree kill', async () => {
  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'gs-timeout-'));

  try {
    const res = await runHeadless({
      prompt: 'hang',
      cwd: tmpDir,
      timeoutSec: 0.1,
      env: { ...process.env, FAKE_TIRION_MODE: 'tree' },
      bin: [process.execPath, fixturePath]
    });

    assert.equal(res.timedOut, true);
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});

test('M2 hardening tests for tirion.js validation and options', async () => {
  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'gs-hard-'));
  try {
    // 1. worktreeAdd rejecting --evil, whitespace, ..
    await assert.rejects(async () => {
      await worktreeAdd({ slug: 'probe', branch: '--evil', bin: [process.execPath, fixturePath] });
    }, TirionError);
    await assert.rejects(async () => {
      await worktreeAdd({ slug: 'probe', branch: 'a b', bin: [process.execPath, fixturePath] });
    }, TirionError);
    await assert.rejects(async () => {
      await worktreeAdd({ slug: 'probe', from: 'x..y', bin: [process.execPath, fixturePath] });
    }, TirionError);

    // 2. secretsScan leading-dash target
    const scanRes = await secretsScan({ target: '--weird', bin: [process.execPath, fixturePath] });
    assert.equal(scanRes.ok, true);

    // 3. runHeadless rejecting timeoutSec Infinity/NaN, resume: '--x', non-string extraArgs, empty prompt
    await assert.rejects(async () => {
      await runHeadless({ prompt: 'test', cwd: tmpDir, timeoutSec: Infinity, bin: [process.execPath, fixturePath] });
    }, TirionError);
    await assert.rejects(async () => {
      await runHeadless({ prompt: 'test', cwd: tmpDir, timeoutSec: NaN, bin: [process.execPath, fixturePath] });
    }, TirionError);
    await assert.rejects(async () => {
      await runHeadless({ prompt: 'test', cwd: tmpDir, resume: '--x', bin: [process.execPath, fixturePath] });
    }, TirionError);
    await assert.rejects(async () => {
      await runHeadless({ prompt: 'test', cwd: tmpDir, extraArgs: [123], bin: [process.execPath, fixturePath] });
    }, TirionError);
    await assert.rejects(async () => {
      await runHeadless({ prompt: '   ', cwd: tmpDir, bin: [process.execPath, fixturePath] });
    }, TirionError);
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});
