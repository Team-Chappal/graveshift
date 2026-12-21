import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import {
  TRANSITIONS,
  ShiftStore,
  StateError,
  TransitionError,
  LockError,
  atomicWriteJson,
  appendJsonl,
  redact,
  redactWithCount,
  canonicalJson,
  sha256Hex
} from '../src/state.js';

test('state: TRANSITIONS rejects invalid edges without mutating state', async () => {
  const tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'gs-state-'));
  try {
    const store = await ShiftStore.open({ shiftId: 'gs-test-1', stateDir: tmpDir, runsDir: tmpDir });
    await store.addItem({ id: 'item-1', lane: 'A', file: 'src/a.js' });
    const item = store.getItem('item-1');
    assert.strictEqual(item.status, 'QUEUED');

    await assert.rejects(
      async () => await store.transition('item-1', 'PR_OPENED'),
      TransitionError
    );
    assert.strictEqual(store.getItem('item-1').status, 'QUEUED');
  } finally {
    await fsPromises.rm(tmpDir, { recursive: true, force: true });
  }
});

test('state: full happy-path transition sequence through PR_OPENED updates counters once', async () => {
  const tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'gs-state-'));
  try {
    const store = await ShiftStore.open({ shiftId: 'gs-test-2', stateDir: tmpDir, runsDir: tmpDir });
    await store.addItem({ id: 'item-1', lane: 'A', file: 'src/a.js' });

    await store.transition('item-1', 'STRIPPED', { step: 'autopsy.strip' });
    await store.transition('item-1', 'PROVEN_FAILING', { step: 'autopsy.check' });
    await store.transition('item-1', 'FIXING', { step: 'surgeon.fix', attempt: 1 });
    await store.transition('item-1', 'GATED', { step: 'guard.check' });
    await store.transition('item-1', 'PR_OPENED', { step: 'pr.open' });

    assert.strictEqual(store.getItem('item-1').status, 'PR_OPENED');
    assert.strictEqual(store.state.counters.queued, 1);
    assert.strictEqual(store.state.counters.autopsied, 1);
    assert.strictEqual(store.state.counters.fixed, 1);
    assert.strictEqual(store.state.counters.prs, 1);
  } finally {
    await fsPromises.rm(tmpDir, { recursive: true, force: true });
  }
});

test('state: save and reopen round-trip, fresh reopen and mismatched shiftId error', async () => {
  const tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'gs-state-'));
  try {
    const store1 = await ShiftStore.open({ shiftId: 'gs-test-3', stateDir: tmpDir, runsDir: tmpDir });
    await store1.addItem({ id: 'item-1' });
    await store1.save();

    const store2 = await ShiftStore.open({ shiftId: 'gs-test-3', stateDir: tmpDir, runsDir: tmpDir });
    assert.ok(store2.getItem('item-1'));

    await assert.rejects(
      async () => await ShiftStore.open({ shiftId: 'gs-other', stateDir: tmpDir, runsDir: tmpDir }),
      StateError
    );

    const storeFresh = await ShiftStore.open({ shiftId: 'gs-test-3', stateDir: tmpDir, runsDir: tmpDir, fresh: true });
    assert.strictEqual(storeFresh.getItem('item-1'), null);
  } finally {
    await fsPromises.rm(tmpDir, { recursive: true, force: true });
  }
});

test('state: events JSONL redaction and non-mutation of input', async () => {
  const tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'gs-state-'));
  const oldKey = process.env.GEMINI_API_KEY;
  try {
    process.env.GEMINI_API_KEY = 'AIzaSyDummyKeyForTestingPurposes1234567890';
    const store = await ShiftStore.open({ shiftId: 'gs-test-4', stateDir: tmpDir, runsDir: tmpDir });

    const eventPayload = { secretKey: 'AIzaSyDummyKeyForTestingPurposes1234567890', nested: { bearer: 'Bearer sk-ant-api03-dummytoken1234567890' } };
    const payloadClone = JSON.parse(JSON.stringify(eventPayload));

    await store.appendEvent('custom.event', eventPayload);

    assert.deepEqual(eventPayload, payloadClone);

    const content = await fsPromises.readFile(store.eventsPath, 'utf8');
    assert.ok(content.includes('[REDACTED]'));
    assert.ok(!content.includes('AIzaSyDummyKeyForTestingPurposes1234567890'));
  } finally {
    if (oldKey !== undefined) process.env.GEMINI_API_KEY = oldKey;
    else delete process.env.GEMINI_API_KEY;
    await fsPromises.rm(tmpDir, { recursive: true, force: true });
  }
});

test('state: locking exclusion, independent locks, wrong-owner release, release and reacquire, git lock', async () => {
  const tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'gs-state-'));
  try {
    const store1 = await ShiftStore.open({ shiftId: 'gs-test-5', stateDir: tmpDir, runsDir: tmpDir });
    const store2 = await ShiftStore.open({ shiftId: 'gs-test-5', stateDir: tmpDir, runsDir: tmpDir });

    await store1.acquireFileLock('src/file1.js', 'owner1');

    await assert.rejects(
      async () => await store2.acquireFileLock('src/file1.js', 'owner2'),
      LockError
    );

    await store2.acquireFileLock('src/file2.js', 'owner2');

    await assert.rejects(
      async () => await store2.releaseFileLock('src/file1.js', 'owner2'),
      LockError
    );

    await store1.releaseFileLock('src/file1.js', 'owner1');

    await store2.acquireFileLock('src/file1.js', 'owner2');
    await store2.releaseFileLock('src/file1.js', 'owner2');
    await store2.releaseFileLock('src/file2.js', 'owner2');

    await store1.acquireGitLock('owner1');
    await assert.rejects(
      async () => await store2.acquireGitLock('owner2'),
      LockError
    );
    await store1.releaseGitLock('owner1');
    await store2.acquireGitLock('owner2');
    await store2.releaseGitLock('owner2');
  } finally {
    await fsPromises.rm(tmpDir, { recursive: true, force: true });
  }
});

test('state: writeReceipt deterministic hash and canonical JSON matching', async () => {
  const store = await ShiftStore.open({ shiftId: 'gs-test-6', stateDir: await fsPromises.mkdtemp(path.join(os.tmpdir(), 'gs-state-')), runsDir: path.join(os.tmpdir(), 'gs-runs') });
  try {
    const r1 = { schemaVersion: 1, itemId: 'item-1', shiftId: 'gs-test-6', targetSha: 'sha', before: { line: 1 }, after: { diff: 'abc' }, createdAt: '2026-01-01T00:00:00.000Z' };
    const r2 = { schemaVersion: 1, itemId: 'item-1', shiftId: 'gs-test-6', targetSha: 'sha', after: { diff: 'abc' }, before: { line: 1 }, createdAt: '2026-01-01T00:00:00.000Z' };

    await store.addItem({ id: 'item-1' });
    const res1 = await store.writeReceipt(r1);
    const res2 = await store.writeReceipt(r2);

    assert.strictEqual(res1.sha256, res2.sha256);
  } finally {
    await fsPromises.rm(store.stateDir, { recursive: true, force: true });
  }
});

test('state: addInboxEntry defaults and snippet redaction and deterministic IDs', async () => {
  const tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'gs-state-'));
  const oldKey = process.env.GEMINI_API_KEY;
  try {
    process.env.GEMINI_API_KEY = 'AIzaSySecretApiKeyForTestOnly123456';
    const store = await ShiftStore.open({ shiftId: 'gs-test-7', stateDir: tmpDir, runsDir: tmpDir });
    await store.addItem({ id: 'item-1' });

    const entry1 = await store.addInboxEntry({
      itemId: 'item-1',
      reason: 'needs_secret',
      snippetRedacted: 'AIzaSySecretApiKeyForTestOnly123456'
    });
    assert.strictEqual(entry1.id, 'inbox-item-1-1');
    assert.strictEqual(entry1.status, 'OPEN');
    assert.strictEqual(entry1.snippetRedacted, '[REDACTED]');

    const entry2 = await store.addInboxEntry({
      itemId: 'item-1',
      reason: 'protected_path'
    });
    assert.strictEqual(entry2.id, 'inbox-item-1-2');
  } finally {
    if (oldKey !== undefined) process.env.GEMINI_API_KEY = oldKey;
    else delete process.env.GEMINI_API_KEY;
    await fsPromises.rm(tmpDir, { recursive: true, force: true });
  }
});

test('state: setQuota merge', async () => {
  const tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'gs-state-'));
  try {
    const store = await ShiftStore.open({ shiftId: 'gs-test-8', stateDir: tmpDir, runsDir: tmpDir });
    await store.setQuota('gemini-flash', { attempts: 5, successes: 4 });
    await store.setQuota('gemini-flash', { failures: 1 });

    const quota = await store.getQuota();
    assert.strictEqual(quota.lanes['gemini-flash'].attempts, 5);
    assert.strictEqual(quota.lanes['gemini-flash'].successes, 4);
    assert.strictEqual(quota.lanes['gemini-flash'].failures, 1);
  } finally {
    await fsPromises.rm(tmpDir, { recursive: true, force: true });
  }
});

test('state: atomic-write robustness and hard-kill child process test', async () => {
  const tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'gs-state-'));
  try {
    const targetFile = path.join(tmpDir, 'robust.json');
    const stateFileAbs = path.resolve(process.cwd(), 'src/state.js');
    const stateFileUrl = pathToFileURL(stateFileAbs).href;

    const childCode = `
      import { atomicWriteJson } from '${stateFileUrl}';
      const target = process.argv[2];
      let i = 0;
      while (true) {
        await atomicWriteJson(target, { iteration: ++i, timestamp: Date.now() });
      }
    `;
    const childScript = path.join(tmpDir, 'child.mjs');
    await fsPromises.writeFile(childScript, childCode, 'utf8');

    const child = spawn(process.execPath, [childScript, targetFile], {
      stdio: 'inherit'
    });

    let appeared = false;
    for (let attempt = 0; attempt < 50; attempt++) {
      if (fs.existsSync(targetFile)) {
        appeared = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 100));
    }

    assert.ok(appeared, 'Target file should appear');
    await new Promise((r) => setTimeout(r, 500));

    child.kill('SIGKILL');
    await new Promise((r) => setTimeout(r, 200));

    const content = await fsPromises.readFile(targetFile, 'utf8');
    const parsed = JSON.parse(content);
    assert.ok(typeof parsed.iteration === 'number');
  } finally {
    await fsPromises.rm(tmpDir, { recursive: true, force: true });
  }
});
