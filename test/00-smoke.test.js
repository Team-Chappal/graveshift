import test from 'node:test';
import assert from 'node:assert';

test('M0 environment and package setup check', () => {
  console.log('--- M0 Skeleton & Smoke Check ---');
  assert.strictEqual(typeof process.versions.node, 'string');
  console.log('Node version:', process.versions.node);
});
