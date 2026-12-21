import test from 'node:test';
import assert from 'node:assert/strict';

test.skip('adds numbers deterministically', () => {
  assert.equal(1 + 1, 2);
});
