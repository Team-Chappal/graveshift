import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SILENCER_PATTERNS,
  maskSource,
  isTestFile,
  classifyJustification,
  scoreRisk,
  extractEnvNames,
  scanSource,
  scout,
  ScoutError
} from '../src/scout.js';
import { createSonarClient } from '../src/sonar.js';

test('SILENCER_PATTERNS is deeply frozen and contains 9 kinds with expected descriptors', () => {
  assert.ok(Object.isFrozen(SILENCER_PATTERNS));
  assert.equal(SILENCER_PATTERNS.length, 9);
  for (const p of SILENCER_PATTERNS) {
    assert.ok(Object.isFrozen(p));
    assert.ok(p.kind);
    assert.ok(p.lane);
    assert.ok(p.where === 'comment' || p.where === 'code');
    assert.ok(p.regex instanceof RegExp);
    assert.equal(p.regex.global, false);
    assert.equal(p.regex.sticky, false);
  }

  const kinds = SILENCER_PATTERNS.map((p) => p.kind);
  assert.deepEqual(kinds.sort(), [
    'AS_ANY',
    'ESLINT_DISABLE',
    'HOLLOW_TEST',
    'NOSONAR',
    'TEST_ONLY',
    'TEST_SKIP',
    'TS_EXPECT_ERROR',
    'TS_IGNORE',
    'TS_NOCHECK'
  ].sort());
});

test('maskSource preserves lines, lengths, comments, strings, and code correctly', () => {
  const source = `// comment
const s = "hello // string";
/* block */ const x = 123;
// NOSONAR
const y = /* inline */ as any;`;

  const masked = maskSource(source);
  assert.equal(typeof masked.code, 'string');
  assert.equal(typeof masked.comment, 'string');
  assert.equal(typeof masked.rawCode, 'string');
  assert.equal(masked.code.split('\n').length, source.split('\n').length);
  assert.equal(masked.comment.split('\n').length, source.split('\n').length);
  assert.equal(masked.rawCode.split('\n').length, source.split('\n').length);
  assert.equal(masked.code.length, source.length);
  assert.equal(masked.comment.length, source.length);
  assert.equal(masked.rawCode.length, source.length);
});

test('string false positives and multi-line template masking in scout', () => {
  const tsCode = `
  const s = "x as any";
  `;
  const findings = scanSource(tsCode, { file: 'src/a.js' });
  assert.equal(findings.length, 0);

  const tplCode = "const s = `\\nconst x = y as any;\\n`;";
  const tplFindings = scanSource(tplCode, { file: 'src/a.js' });
  assert.equal(tplFindings.length, 0);

  const jsFindings = scanSource('const x = y as any;', { file: 'src/a.jsx' });
  assert.equal(jsFindings.length, 0);

  const tsFindings = scanSource('const x = y as any;', { file: 'src/a.ts' });
  assert.equal(tsFindings.length, 1);
  assert.equal(tsFindings[0].kind, 'AS_ANY');
});

test('comment directive regexes and justification security rules', () => {
  const code = `
  // we removed the @ts-ignore here
  // later remove eslint-disable-next-line
  // eslint-disable-next-line no-console
  console.log('test');
  // NOSONAR security: validated by audit
  // eslint-disable-next-line security/detect-object-injection
  `;
  const findings = scanSource(code, { file: 'src/a.ts' });
  const nosonarFinding = findings.find(f => f.kind === 'NOSONAR');
  assert.equal(nosonarFinding.justification.justified, true);

  const secEslint = findings.find(f => f.raw.includes('security/detect-object-injection'));
  assert.equal(secEslint.justification.justified, true);
});

test('extractEnvNames advanced cases', () => {
  const code = `
  /* block comment
     process.env.HIDDEN_IN_BLOCK
  */
  const t = process.env['SONAR_TOKEN'];
  // process.env.COMMENTED
  const s = "process.env.STRING_VAR";
  const dyn = process.env[dynamicKey];
  `;
  const envs = extractEnvNames(code);
  const names = envs.map(e => e.name);
  assert.deepEqual(names, ['SONAR_TOKEN']);
});

test('isTestFile identifies test paths correctly', () => {
  assert.equal(isTestFile('src/foo.test.js'), true);
  assert.equal(isTestFile('tests/foo.js'), true);
  assert.equal(isTestFile('__tests__/bar.ts'), true);
  assert.equal(isTestFile('src/spec/auth.spec.tsx'), true);
  assert.equal(isTestFile('test_foo.js'), true);
  assert.equal(isTestFile('src/auth.js'), false);
  assert.equal(isTestFile('src/testing/helper.js'), false);
});

test('scanSource finds silencers, skips false positives, and handles test files', () => {
  const code = `
// eslint-disable-next-line no-console
console.log('hi');
/* eslint-disable */
// NOSONAR
const s = "NOSONAR inside string";
// @ts-ignore
// @ts-nocheck
// @ts-expect-error
const val = x as any;
const other = has any;
const notAny = as anything;
const aVariable = eslintDisable; // wait
`;

  const findings = scanSource(code, { file: 'src/auth/session.ts' });
  const kinds = findings.map((f) => f.kind);

  assert.ok(kinds.includes('ESLINT_DISABLE'));
  assert.ok(kinds.includes('NOSONAR'));
  assert.ok(kinds.includes('TS_IGNORE'));
  assert.ok(kinds.includes('TS_NOCHECK'));
  assert.ok(kinds.includes('TS_EXPECT_ERROR'));
  assert.ok(kinds.includes('AS_ANY'));

  assert.equal(kinds.includes('HOLLOW_TEST'), false);
});

test('scanSource detects hollow tests and skips/only test rules in test files', () => {
  const testCode = `
describe('suite', () => {
  it.skip('skipped test', () => {
    expect(1).toBe(1);
  });
  test.only('only test', () => {
    assert.equal(1, 1);
  });
  it('hollow test without assertions', () => {
    const x = 1 + 1;
  });
  it('valid test with assertions', () => {
    expect(add(1, 1)).toBe(2);
  });
});
`;

  const findings = scanSource(testCode, { file: 'test/math.test.ts' });
  const kinds = findings.map((f) => f.kind);

  assert.ok(kinds.includes('TEST_SKIP'));
  assert.ok(kinds.includes('TEST_ONLY'));
  assert.ok(kinds.includes('HOLLOW_TEST'));

  const skipFinding = findings.find((f) => f.kind === 'TEST_SKIP');
  assert.equal(skipFinding.hasAssertions, true);

  const hollowFinding = findings.find((f) => f.kind === 'HOLLOW_TEST');
  assert.ok(hollowFinding);
});

test('classifyJustification detects ticket, url, keyword and rejects bare rules or code tokens', () => {
  // Ticket
  const j1 = classifyJustification('// ABC-123: fixed upstream', { prevLine: '', nextLine: '' });
  assert.equal(j1.justified, true);
  assert.equal(j1.rule, 'ticket');
  assert.equal(j1.evidence, 'ABC-123');

  // URL
  const j2 = classifyJustification('// https://github.com/org/repo/issues/12', {});
  assert.equal(j2.justified, true);
  assert.equal(j2.rule, 'url');

  // Keyword @generated / legacy
  const j3 = classifyJustification('// @generated by codemod', {});
  assert.equal(j3.justified, true);
  assert.equal(j3.rule, 'keyword');

  const j4 = classifyJustification('// legacy workaround', {});
  assert.equal(j4.justified, true);
  assert.equal(j4.rule, 'keyword');

  // Adjacent line comment
  const j5 = classifyJustification('// eslint-disable', { prevLine: '// SEC-999 workaround', nextLine: '' });
  assert.equal(j5.justified, true);
  assert.equal(j5.rule, 'ticket');

  // Unintentional should NOT match intentional
  const j6 = classifyJustification('// unintentional behavior', {});
  assert.equal(j6.rule, null);
  assert.equal(j6.justified, false);

  // Bare rule list or TODO not justified
  const j7 = classifyJustification('// eslint-disable-next-line no-console', {});
  assert.equal(j7.justified, false);

  const j8 = classifyJustification('// TODO: fix this', {});
  assert.equal(j8.justified, false);

  // Keyword in code or string does not count
  const j9 = classifyJustification('// eslint-disable', { prevLine: 'const reason = 1;', nextLine: '' });
  assert.equal(j9.justified, false);
});

test('scoreRisk categorizes file paths and item risk correctly', () => {
  assert.equal(scoreRisk('src/auth/session.ts'), 'HIGH');
  assert.equal(scoreRisk('utils/crypto.js'), 'HIGH');
  assert.equal(scoreRisk('src/payments/charge.ts'), 'HIGH');
  assert.equal(scoreRisk('Payments.tsx'), 'HIGH');
  assert.equal(scoreRisk('user-token-store.ts'), 'HIGH');

  assert.equal(scoreRisk('docs/snippets/a.js'), 'LOW');
  assert.equal(scoreRisk('examples/demo.tsx'), 'LOW');

  assert.equal(scoreRisk('src/app.ts'), 'MEDIUM');

  assert.equal(scoreRisk({ kind: 'HOLLOW_TEST', file: 'src/app.ts' }), 'HIGH');
  assert.equal(scoreRisk({ kind: 'TEST_SKIP', hasAssertions: false, file: 'test/a.test.js' }), 'HIGH');
  assert.equal(scoreRisk({ kind: 'TEST_SKIP', hasAssertions: true, file: 'test/a.test.js' }), 'MEDIUM');
});

test('extractEnvNames finds process.env property usages in code only', () => {
  const code = `
const key = process.env.GEMINI_API_KEY;
const token = process.env['SONAR_TOKEN'];
const alt = process.env["OTHER_VAR"];
// process.env.SECRET_IN_COMMENT
const s = "process.env.STRING_VAR";
const dyn = process.env[dynamicKey];
`;
  const envs = extractEnvNames(code);
  const names = envs.map((e) => e.name);
  assert.deepEqual(names.sort(), ['GEMINI_API_KEY', 'OTHER_VAR', 'SONAR_TOKEN'].sort());
});

test('scout walks directory, skips files/dirs, splits justified items, and respects lanes', async () => {
  const tmpDir = await fs.promises.mkdtemp(path.join(path.resolve('.'), 'tmp-scout-')).catch(() => {
    // fallback
    return path.join(process.cwd(), 'tmp-scout-' + Math.random());
  });
  await fs.promises.mkdir(tmpDir, { recursive: true });

  try {
    await fs.promises.mkdir(path.join(tmpDir, 'src'), { recursive: true });
    await fs.promises.mkdir(path.join(tmpDir, 'node_modules'), { recursive: true });
    await fs.promises.mkdir(path.join(tmpDir, 'docs'), { recursive: true });

    await fs.promises.writeFile(
      path.join(tmpDir, 'src', 'auth.ts'),
      '// ABC-123 justified\n// @ts-ignore\nconst x = 1 as any;\nconst k = process.env.AUTH_SECRET;'
    );
    await fs.promises.writeFile(
      path.join(tmpDir, 'src', 'app.js'),
      '// eslint-disable-next-line no-console\nconsole.log(process.env.APP_ID);'
    );
    await fs.promises.writeFile(
      path.join(tmpDir, 'node_modules', 'lib.js'),
      '// @ts-ignore\nconst bad = 1;'
    );
    await fs.promises.writeFile(
      path.join(tmpDir, 'docs', 'guide.md'),
      '# Docs'
    );

    const result = await scout({ targetDir: tmpDir, lanes: { A: true, B: true, C: true } });
    assert.equal(result.ok, true);
    assert.ok(result.scannedFiles >= 2);
    assert.ok(result.keptJustified.length >= 1);
    assert.ok(result.items.length >= 1);
    assert.ok(result.envNames.includes('AUTH_SECRET'));
    assert.ok(result.envNames.includes('APP_ID'));
    assert.ok(result.stats);
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});

test('scout deduplicates against existingItems and state', async () => {
  const tmpDir = await fs.promises.mkdtemp(path.join(process.cwd(), 'tmp-scout-dedupe-'));
  await fs.promises.mkdir(path.join(tmpDir, 'src'), { recursive: true });
  await fs.promises.writeFile(path.join(tmpDir, 'src', 'a.ts'), '// @ts-ignore\nconst x = 1;');

  try {
    const existing = [{ file: 'src/a.ts', line: 1, kind: 'TS_IGNORE' }];
    const state = { state: { items: [{ file: 'src/a.ts', line: 1, kind: 'TS_IGNORE' }] } };

    const result = await scout({
      targetDir: tmpDir,
      existingItems: existing,
      state
    });

    assert.equal(result.ok, true);
    assert.equal(result.existingSkipped, 1);
    assert.equal(result.items.length, 0);
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});

test('scout enriches with Sonar issues when client is available', async () => {
  const tmpDir = await fs.promises.mkdtemp(path.join(process.cwd(), 'tmp-scout-sonar-'));
  await fs.promises.mkdir(path.join(tmpDir, 'src'), { recursive: true });
  await fs.promises.writeFile(path.join(tmpDir, 'src', 'a.ts'), '// @ts-ignore\nconst x = 1;');

  const fakeClient = {
    available: true,
    async getGateStatus() {
      return { ok: true, gate: 'OK', url: 'http://sonar.local' };
    },
    async fetchAllIssues() {
      return {
        ok: true,
        issues: [
          { key: 'ISSUE_1', component: 'org_repo:src/a.ts', line: 1 }
        ]
      };
    }
  };

  try {
    const result = await scout({
      targetDir: tmpDir,
      sonar: fakeClient,
      includeSonar: true
    });

    assert.equal(result.ok, true);
    assert.equal(result.sonar.available, true);
    assert.equal(result.sonar.gate, 'OK');
    assert.equal(result.sonar.matched, 1);
    assert.equal(result.items[0].sonarIssueKeys.length, 1);
    assert.equal(result.items[0].sonarIssueKeys[0], 'ISSUE_1');
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});

test('scout throws on missing or invalid targetDir', async () => {
  await assert.rejects(async () => {
    await scout({ targetDir: '' });
  }, /targetDir/i);
});

test('scanSource follows local helpers, destructured Playwright fixtures, multiline bodies, and snapshot helpers', () => {
  const fontsStyleSpec = `
import { expect, test, type Page } from '@playwright/test';

async function assertFontsLoaded(page: Page): Promise<void> {
  const loaded = await page.evaluate(() => [...document.fonts].length);
  expect(loaded).toBeGreaterThan(0);
}

async function assertLabelDrawsIn(page: Page, family: string): Promise<void> {
  await page.goto('/e2e.html');
  expect(family).toBeTruthy();
}

test('Arimo and Recursive Variable are loaded before any fixture is photographed on e2e.html', async ({
  page,
}) => {
  await page.goto('/e2e.html');
  await page.waitForFunction(() => window.rendered === true);
  await assertFontsLoaded(page);
});

test('a rendered label draws in Arimo', async ({ page }) => {
  await assertLabelDrawsIn(page, 'Arimo');
});

test('multiline Playwright body with options object and assertion', { tag: '@smoke' }, async ({
  page,
}) => {
  await page.locator('.node').click();
  await expect(page.locator('.created-by-click')).toHaveText('Clicked');
});

test('visual snapshot test via imported helper', async ({ page }, testInfo) => {
  await imgSnapshotTest(page, testInfo, 'flowchart LR\\n  A --> B', {});
});

test('genuinely hollow Playwright test with destructured fixture', async ({
  page,
}) => {
  await page.goto('/empty.html');
});
`;

  const fontsFindings = scanSource(fontsStyleSpec, { file: 'e2e/browser/fonts.spec.ts' });
  const hollow = fontsFindings.filter((f) => f.kind === 'HOLLOW_TEST');
  assert.equal(hollow.length, 1);
  assert.match(hollow[0].raw, /genuinely hollow Playwright test/);

  // Expression-bodied arrow calling local helper with transitive expect()
  const invariantsStyleSpec = `
import { describe, expect, it } from 'vitest';

const checkViolations = (value: number) => {
  expect(value).toBeGreaterThan(0);
};

const breaks = (mutate: () => number) => {
  checkViolations(mutate());
};

describe('invariants', () => {
  it('catches breach via local helper', () => breaks(() => 1));
  it('genuinely hollow smoke call', () => {
    const x = 1 + 1;
    void x;
  });
});
`;
  const invFindings = scanSource(invariantsStyleSpec, { file: 'packages/foo/invariants.spec.ts' });
  const invHollow = invFindings.filter((f) => f.kind === 'HOLLOW_TEST');
  assert.equal(invHollow.length, 1);
  assert.match(invHollow[0].raw, /genuinely hollow smoke call/);
});
