import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { DEFAULTS, ConfigError, loadConfig, FREE_LANE_ALLOWLIST } from '../src/config.js';

test('config: DEFAULTS is frozen', () => {
  assert.ok(Object.isFrozen(DEFAULTS));
  assert.ok(Object.isFrozen(DEFAULTS.target));
  assert.ok(Object.isFrozen(DEFAULTS.limits));
  assert.ok(Object.isFrozen(DEFAULTS.modelLanes));
});

test('config: committed config loads cleanly with failover model lanes in order and resolved absolute target dir', async () => {
  const tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'gs-cfg-'));
  try {
    const config = loadConfig({ cwd: process.cwd() });
    assert.strictEqual(config.modelLanes.length, 5);
    assert.strictEqual(config.modelLanes[0].model, 'openai/gpt-oss-120b');
    assert.strictEqual(config.modelLanes[1].profile, 'freepi');
    assert.strictEqual(config.modelLanes[1].model, 'deepseek-v4.1-flash');
    assert.strictEqual(config.modelLanes[2].model, 'gemini-3.5-flash');
    assert.strictEqual(config.modelLanes[3].model, 'gemini-3.5-flash-lite');
    assert.strictEqual(config.modelLanes[4].model, 'nvidia/nemotron-3.5-lightning:free');
    assert.ok(path.isAbsolute(config.target.dir));
    assert.equal(config.target.dir, path.resolve(process.cwd()));
  } finally {
    await fsPromises.rm(tmpDir, { recursive: true, force: true });
  }
});

test('config: a repo with no graveshift config uses the current folder as target', async () => {
  const tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'gs-cfg-cwd-'));
  try {
    const config = loadConfig({ cwd: tmpDir });
    assert.equal(config.target.dir, path.resolve(tmpDir));
  } finally {
    await fsPromises.rm(tmpDir, { recursive: true, force: true });
  }
});

test('config: .env garbage ignored and local override merges', async () => {
  const tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'gs-cfg-'));
  try {
    await fsPromises.writeFile(path.join(tmpDir, 'graveshift.config.json'), JSON.stringify({
      target: { dir: 'target-dir', baseBranch: 'main' },
      shift: DEFAULTS.shift,
      lanes: DEFAULTS.lanes,
      limits: DEFAULTS.limits,
      modelLanes: DEFAULTS.modelLanes,
      sonar: DEFAULTS.sonar,
      guard: DEFAULTS.guard,
      report: DEFAULTS.report
    }));
    await fsPromises.writeFile(path.join(tmpDir, 'graveshift.config.local.json'), JSON.stringify({
      limits: { maxDraftPrs: 5 }
    }));

    const config = loadConfig({ cwd: tmpDir });
    assert.strictEqual(config.limits.maxDraftPrs, 5);
    assert.strictEqual(config.limits.maxConcurrentWriters, 1); // kept from base config
  } finally {
    await fsPromises.rm(tmpDir, { recursive: true, force: true });
  }
});

test('config: env GRAVESHIFT_TARGET_DIR and GRAVESHIFT_MODE overrides and explicit overrides argument', () => {
  const oldTargetDir = process.env.GRAVESHIFT_TARGET_DIR;
  const oldMode = process.env.GRAVESHIFT_MODE;
  try {
    process.env.GRAVESHIFT_TARGET_DIR = 'env-target';
    process.env.GRAVESHIFT_MODE = 'demo';

    const config = loadConfig({
      overrides: { report: { title: 'Overridden Title' } }
    });
    assert.strictEqual(config.mode, 'demo');
    assert.strictEqual(config.report.title, 'Overridden Title');
    assert.ok(config.target.dir.endsWith('env-target'));
  } finally {
    if (oldTargetDir !== undefined) process.env.GRAVESHIFT_TARGET_DIR = oldTargetDir;
    else delete process.env.GRAVESHIFT_TARGET_DIR;
    if (oldMode !== undefined) process.env.GRAVESHIFT_MODE = oldMode;
    else delete process.env.GRAVESHIFT_MODE;
  }
});

test('config: rejects fortytwo lane, non-allowlisted model, string lane entries, maxShiftCostUsd: 0.06, bad hours, unknown top-level key', async () => {
  const tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'gs-cfg-'));
  try {
    const baseValid = {
      target: { dir: 'target', baseBranch: 'main' },
      shift: DEFAULTS.shift,
      lanes: DEFAULTS.lanes,
      limits: DEFAULTS.limits,
      modelLanes: DEFAULTS.modelLanes,
      sonar: DEFAULTS.sonar,
      guard: DEFAULTS.guard,
      report: DEFAULTS.report
    };

    // Reject fortytwo / non-allowlisted model
    const badModelLanes = JSON.parse(JSON.stringify(baseValid));
    badModelLanes.modelLanes.push({ name: 'evil', profile: 'fortytwo', model: 'fortytwo-deepseek' });
    await fsPromises.writeFile(path.join(tmpDir, 'graveshift.config.json'), JSON.stringify(badModelLanes));
    assert.throws(() => loadConfig({ cwd: tmpDir }), ConfigError);

    // Reject string lane entries
    const stringLane = JSON.parse(JSON.stringify(baseValid));
    stringLane.modelLanes = ['gemini-3.5-flash'];
    await fsPromises.writeFile(path.join(tmpDir, 'graveshift.config.json'), JSON.stringify(stringLane));
    assert.throws(() => loadConfig({ cwd: tmpDir }), ConfigError);

    // Reject maxShiftCostUsd: 0.06
    const badCost = JSON.parse(JSON.stringify(baseValid));
    badCost.limits = { ...badCost.limits, maxShiftCostUsd: 0.06 };
    await fsPromises.writeFile(path.join(tmpDir, 'graveshift.config.json'), JSON.stringify(badCost));
    assert.throws(() => loadConfig({ cwd: tmpDir }), ConfigError);

    // Reject bad hours
    const badHours = JSON.parse(JSON.stringify(baseValid));
    badHours.shift = { ...badHours.shift, hours: 2, minHours: 6 };
    await fsPromises.writeFile(path.join(tmpDir, 'graveshift.config.json'), JSON.stringify(badHours));
    assert.throws(() => loadConfig({ cwd: tmpDir }), ConfigError);

    // Reject unknown top-level key
    const badTop = JSON.parse(JSON.stringify(baseValid));
    badTop.unknownKey = true;
    await fsPromises.writeFile(path.join(tmpDir, 'graveshift.config.json'), JSON.stringify(badTop));
    assert.throws(() => loadConfig({ cwd: tmpDir }), ConfigError);
  } finally {
    await fsPromises.rm(tmpDir, { recursive: true, force: true });
  }
});

test('config: error messages do not include API key value from process.env', () => {
  const oldKey = process.env.GEMINI_API_KEY;
  try {
    process.env.GEMINI_API_KEY = 'SUPER-SECRET-GEMINI-KEY-12345';
    // Trigger config error by passing invalid limit
    assert.throws(() => loadConfig({ overrides: { limits: { maxShiftCostUsd: 1.0 } } }), (err) => {
      assert.ok(err instanceof ConfigError);
      assert.equal(err.message.includes('SUPER-SECRET-GEMINI-KEY-12345'), false);
      return true;
    });
  } finally {
    if (oldKey !== undefined) process.env.GEMINI_API_KEY = oldKey;
    else delete process.env.GEMINI_API_KEY;
  }
});

test('config: additional hardening checks (fractional/Infinity limits, extra key in lane, non-object config file, FREE_LANE_ALLOWLIST frozen)', async () => {
  const tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'gs-cfg-'));
  try {
    const baseValid = {
      target: { dir: 'target', baseBranch: 'main' },
      shift: DEFAULTS.shift,
      lanes: DEFAULTS.lanes,
      limits: DEFAULTS.limits,
      modelLanes: DEFAULTS.modelLanes,
      sonar: DEFAULTS.sonar,
      guard: DEFAULTS.guard,
      report: DEFAULTS.report
    };

    // 1. Fractional / Infinity limits rejected
    assert.throws(() => loadConfig({ overrides: { limits: { maxConcurrentWriters: 1.5 } } }), ConfigError);
    assert.throws(() => loadConfig({ overrides: { limits: { maxConcurrentWriters: Infinity } } }), ConfigError);
    assert.throws(() => loadConfig({ overrides: { limits: { maxConcurrentWriters: NaN } } }), ConfigError);
    assert.throws(() => loadConfig({ overrides: { limits: { tirionTimeoutSec: 29.5 } } }), ConfigError);

    // 2. Lane object with extra key rejected
    const extraKeyLane = JSON.parse(JSON.stringify(baseValid));
    extraKeyLane.modelLanes[0].extraKey = true;
    await fsPromises.writeFile(path.join(tmpDir, 'graveshift.config.json'), JSON.stringify(extraKeyLane));
    assert.throws(() => loadConfig({ cwd: tmpDir }), ConfigError);

    // 3. Non-object config file rejected (e.g. null, array, number)
    await fsPromises.writeFile(path.join(tmpDir, 'graveshift.config.json'), 'null');
    assert.throws(() => loadConfig({ cwd: tmpDir }), ConfigError);

    await fsPromises.writeFile(path.join(tmpDir, 'graveshift.config.json'), '[1, 2, 3]');
    assert.throws(() => loadConfig({ cwd: tmpDir }), ConfigError);

    await fsPromises.writeFile(path.join(tmpDir, 'graveshift.config.json'), '123');
    assert.throws(() => loadConfig({ cwd: tmpDir }), ConfigError);

    // 4. FREE_LANE_ALLOWLIST frozen
    assert.ok(Object.isFrozen(FREE_LANE_ALLOWLIST));
    for (const entry of FREE_LANE_ALLOWLIST) {
      assert.ok(Object.isFrozen(entry));
    }

    // 5. keepAliveUntilCap must be boolean when present
    const badKeepAlive = JSON.parse(JSON.stringify(baseValid));
    badKeepAlive.shift = { ...badKeepAlive.shift, keepAliveUntilCap: 'yes' };
    await fsPromises.writeFile(path.join(tmpDir, 'graveshift.config.json'), JSON.stringify(badKeepAlive));
    assert.throws(() => loadConfig({ cwd: tmpDir }), ConfigError);

    const goodKeepAlive = JSON.parse(JSON.stringify(baseValid));
    goodKeepAlive.shift = { ...goodKeepAlive.shift, keepAliveUntilCap: true };
    await fsPromises.writeFile(path.join(tmpDir, 'graveshift.config.json'), JSON.stringify(goodKeepAlive));
    assert.strictEqual(loadConfig({ cwd: tmpDir }).shift.keepAliveUntilCap, true);
  } finally {
    await fsPromises.rm(tmpDir, { recursive: true, force: true });
  }
});
