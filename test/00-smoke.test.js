import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

test('Omega packages and exports smoke test', async () => {
  const core = await import('@future-agi/omega-core');
  const sdk = await import('@future-agi/omega-sdk');
  const memory = await import('@future-agi/omega-memory');

  assert.ok(core, 'omega-core should resolve');
  assert.ok(sdk, 'omega-sdk should resolve');
  assert.ok(memory, 'omega-memory should resolve');

  // Check required exports
  assert.strictEqual(typeof core.CommandSubagentRunner, 'function');
  assert.strictEqual(typeof core.SubagentSupervisor, 'function');
  assert.strictEqual(typeof core.LocalSandbox, 'function');
  assert.strictEqual(typeof core.runAgent, 'function');

  assert.strictEqual(typeof sdk.runAgent, 'function');
  assert.strictEqual(typeof sdk.createOmega, 'function');
  assert.strictEqual(typeof sdk.tool, 'function');
  assert.strictEqual(typeof sdk.agent, 'function');

  assert.ok(Object.keys(memory).length > 0, 'omega-memory should have exports');

  // Read package.json versions and check >= 1.8.3
  const packages = [
    { name: '@future-agi/omega-core', mod: core },
    { name: '@future-agi/omega-sdk', mod: sdk },
    { name: '@future-agi/omega-memory', mod: memory }
  ];

  const reportLines = [];

  for (const pkg of packages) {
    const pkgJsonPath = path.join(process.cwd(), 'node_modules', pkg.name, 'package.json');
    const content = await fs.readFile(pkgJsonPath, 'utf8');
    const pkgJson = JSON.parse(content);
    const version = pkgJson.version;

    // Check version >= 1.8.3 (simple semver check)
    const [major, minor, patch] = version.split('.').map(Number);
    const isAtLeast183 = (major > 1) || (major === 1 && minor > 8) || (major === 1 && minor === 8 && patch >= 3);
    assert.ok(isAtLeast183, `Package ${pkg.name} version ${version} must be >= 1.8.3`);

    const exportCount = Object.keys(pkg.mod).length;
    reportLines.push(`${pkg.name}@${version} — exports: ${exportCount}`);
  }

  console.log('--- OMEGA SMOKE REPORT ---');
  for (const line of reportLines) {
    console.log(line);
  }
  console.log('CommandSubagentRunner:', typeof core.CommandSubagentRunner === 'function');
  console.log('SubagentSupervisor:', typeof core.SubagentSupervisor === 'function');
  console.log('LocalSandbox:', typeof core.LocalSandbox === 'function');
  console.log('runAgent (core):', typeof core.runAgent === 'function');
  console.log('runAgent (sdk):', typeof sdk.runAgent === 'function');
  console.log('createOmega:', typeof sdk.createOmega === 'function');
  console.log('tool:', typeof sdk.tool === 'function');
  console.log('agent:', typeof sdk.agent === 'function');
  console.log('---------------------------');
});
