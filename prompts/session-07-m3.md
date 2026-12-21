Read `AGENTS.md` and `ARCHITECTURE.md` (§3.1, §3.5, §4.1, §4.2) first. This session does **two things**: (0) a tiny M2 hygiene fix, then (1) **M3 only**: `src/scout.js` + `test/scout.test.js`. Do not start M4.

Allowed files: `src/scout.js`, `test/scout.test.js`, plus minimal edits to `src/tirion.js`, `src/sonar.js`, and their tests only for item (0). Do not touch anything else (`config.js`, `state.js`, config files, `package.json`). Do not install anything, do not use the network, **do not commit** — the orchestrator reviews and commits. Run **`node --test test/`** to verify (not `npm test`).

Native ESM, Node >= 22.18, built-ins only (`node:fs`, `node:fs/promises`, `node:path`, `node:test`, `node:assert/strict`). No extra dependencies. No suppression comments, no `as any`, no `.skip`, no `.only`. Keep SonarQube maintainability clean (no dead code, no unused imports, no empty catch blocks).

## 0. M2 hygiene fix (small)

The hardening pass still left empty catch blocks. Remove **all** empty `catch {}` / `catch (e) {}` blocks in `src/tirion.js` (around `ignoreError`, the `taskkill` spawn, and `child.kill`) and `src/sonar.js` (the `AbortSignal.timeout` block and the `response.text()` block). Handle each error in a side-effect-free way (return a fallback, use `.catch(() => '')` on a promise, or restructure so no swallowing catch is needed). Verify with `grep`-equivalent: the pattern `catch\s*(\([^)]*\))?\s*\{\s*\}` must not match anything in `src/`. Keep behavior and existing tests passing.

## 1. `src/scout.js`

Binding exports: `SILENCER_PATTERNS`, `scanSource`, `classifyJustification`, `scoreRisk`, `scout`. You may also export helpful pure helpers (`maskSource`, `isTestFile`, `extractEnvNames`, `ScoutError`).

### 1.1 Silencer kinds & `SILENCER_PATTERNS`

Define `SILENCER_PATTERNS` as a deeply frozen array of frozen descriptors `{ kind, lane, where, regex, description }` where `where` is `'comment'` or `'code'` and `regex` has **no `g`/`y` flag** (or always reset `lastIndex` — no stateful bugs). Lanes: `'A'` static/ESLint, `'A2'` Sonar suppressions, `'B'` types, `'C'` tests.

| kind | lane | where | detects |
|---|---|---|---|
| `ESLINT_DISABLE` | `A` | comment | `eslint-disable`, `eslint-disable-next-line`, `eslint-disable-line` in `//`, `/*`, or JSX `{/* ... */}` comments |
| `NOSONAR` | `A2` | comment | `NOSONAR` word in a comment (`// ... NOSONAR`, `/* NOSONAR */`) |
| `TS_IGNORE` | `B` | comment | `@ts-ignore` in a comment |
| `TS_NOCHECK` | `B` | comment | `@ts-nocheck` in a comment |
| `TS_EXPECT_ERROR` | `B` | comment | `@ts-expect-error` in a comment |
| `AS_ANY` | `B` | code | word-bounded `as any` type assertion, **not** inside comments/strings; only for TypeScript files (`.ts`, `.tsx`, `.mts`, `.cts`) when the file extension is known |
| `TEST_SKIP` | `C` | code | `it.skip(`, `test.skip(`, `describe.skip(`, `context.skip(`, `suite.skip(`, `xit(`, `xtest(`, `xdescribe(`; only in test files |
| `TEST_ONLY` | `C` | code | `it.only(`, `test.only(`, `describe.only(`, `context.only(`, `suite.only(`, `fit(`, `fdescribe(`; only in test files |
| `HOLLOW_TEST` | `C` | code | a plain `it('...', ...)` / `test('...', ...)` call whose brace-matched body contains **no** assertion tokens; only in test files |

Implementation guidance:

- Write `maskSource(source)` returning `{ code, comment }` strings of the **same length and line structure** as `source` (positions preserved for line/column math): in `code`, string/template/comment contents are replaced with spaces (keep string quote characters and newlines so token boundaries like `'...'` remain; blank comment text); in `comment`, only comment text (including markers or at least content) is kept and code/strings are blanked. Track block comments `/* ... */` across lines, and single/double/template strings (handle escaped quotes; handle `//` inside strings by masking strings first). Regex literals may be treated as code (documented limitation; avoid treating `//` inside regexes as comments if straightforward — otherwise note it). Comment patterns match against `comment`; code patterns match against `code`. Column = 1-based index of the match start in the line; line = 1-based.
- `as any` must not match `has any`, `as anything`, or `was any` — word boundaries. `NOSONAR` must not match inside strings (`const x = "NOSONAR"`). `eslint-disable` must not match a variable named `eslintDisable`.
- `.only`/`.skip` must not match inside comments/strings. `HOLLOW_TEST`: use `code` (braces inside strings/comments are blanked so brace matching is reliable). Find `(?<![.\w$])(?:it|test)\s*\(\s*['"`]` (quote preserved in `code`), find the first `{` after the call (within ~400 chars) and its matching `}`; if no body found skip (cannot determine). Assertion-token regex for the body: `\bexpect\s*\(`, `\bassert(?:\.\w+)?\s*\(`, `\.should\b`, `\bt\.(?:is|deepEqual|equal|true|false|throws|notThrows|regex|plan|snapshot)\b`, `\bchai\.`, `\bsinon\.assert\b`. No match → `HOLLOW_TEST` at the `it(`/`test(` line. Also compute `hasAssertions` (`true`/`false`/`null` when no body found) for `TEST_SKIP` findings where a body can be found (same brace-match walk from the call) — used by risk scoring.
- `isTestFile(file)`: normalize posix; true when path matches `/(^|\/)(__tests__|tests?|specs?)\//i` or basename matches `/\.(test|spec)\.[cm]?[jt]sx?$/i` or basename matches `/^(test|spec)_.*\.[cm]?[jt]sx?$/i`.
- `scanSource(source, { file = '<source>', language } = {})` → **array** of findings, sorted by `line`, then `column`, then `kind`. Each finding:
  ```js
  {
    file,                 // caller-provided string as-is (posix normalized with '/' if it contains separators)
    line, column,         // 1-based
    kind, lane,           // from the table above
    raw,                  // trimmed original source line, max 500 chars
    match,                // matched text from the relevant mask line
    justification,        // { justified, evidence, rule } from classifyJustification
    risk,                 // scoreRisk(...) result
    hasAssertions         // boolean|null (only meaningful for TEST_SKIP; null otherwise or when unknown)
  }
  ```
  Deduplicate findings with the same `line + kind + column` (not needed if each pattern runs once per line; use `regex.exec`-free matching: find first match per pattern per line, except `AS_ANY` etc. one per line is fine). Determine language from `file` extension when present: `.ts`/`.tsx`/`.mts`/`.cts` → TypeScript; otherwise JS. Only apply `AS_ANY` when TypeScript or when `file` has no extension and `language` is not `'js'` (so unit tests can call `scanSource(code, { file: 'x.ts' })`). `where: 'code'` patterns only applied to lines in `comment`-masked code. Lane C patterns only when `isTestFile(file)` or file is `'<source>'`? — no: apply Lane C only when `isTestFile(file)` is true; tests should use test-like filenames (`math.test.js`, `test/math.js`, `__tests__/a.ts`).

### 1.2 `classifyJustification(rawLine, { prevLine = '', nextLine = '', file = '' } = {})`

Inspect the comment text on the silencer line itself and the immediately adjacent lines (`prevLine`, `nextLine`) — **comments only** (use the masking helper on each line; a ticket/URL/keyword in surrounding code, identifiers, or string literals does not count; e.g. `const reason = 1` on the line above is not a justification). Return `{ justified, evidence, rule }` where `rule` is `'ticket' | 'url' | 'keyword' | null` and `evidence` is the matched substring or null.

Strong evidence (any one → justified true), checked in this priority order on the collected comment text of the line + adjacent lines:
1. **ticket**: `/\b[A-Z][A-Z0-9]+-\d+\b/` (e.g. `ABC-123`, `SEC-42`); take the first match.
2. **url**: `https?:\/\/[^\s"'`<>)]+` (e.g. `https://github.com/org/repo/issues/12`). (URL inside a comment.)
3. **keyword**: case-insensitive word `reason`, `because`, `workaround`, `upstream`, `intentional`, `generated`, `security`, or `legacy` in a comment. `@generated` counts as `generated` (word boundary after `@`? use `/(?:^|[^A-Za-z0-9_])generated\b/i` so `@generated` matches; also `unintentional` must NOT match `intentional` — use `(?<![A-Za-z0-9_])` lookbehind).

Bare rule lists (`// eslint-disable-next-line no-console`), `-- TODO`, `// temporary`, `// hack` are **not** justified. The word `security` in code (`security.check()`), not a comment, does not count. Adjacent-line comment: e.g. silencer on line 10 with `// ABC-123: upstream bug` on line 9 counts. Return the first evidence by priority across all inspected comment text (ticket > url > keyword).

### 1.3 `scoreRisk(item, { file = item?.file ?? item?.rawFile ?? '', kind = item?.kind ?? '', hasAssertions = item?.hasAssertions ?? null } = {})`

Return `'HIGH' | 'MEDIUM' | 'LOW'`.

- **HIGH:** the path matches auth/crypto/payment/security domains, case-insensitive, as a path segment/token: any of `auth`, `oauth`, `login`, `logout`, `session`, `crypto`, `encrypt`, `decrypt`, `cipher`, `password`, `passwd`, `secret`, `token`, `payment`, `payments`, `billing`, `stripe`, `paypal`, `security`, `acl`, `rbac`, `permission`, `permissions`, `jwt`, `ssl`, `tls`, `keychain`, `credential`, `credentials` appearing as a segment in the path (split on `/`, `\`, `.`, `_`, `-`, `@`; e.g. `src/auth/session.ts`, `utils/crypto.js`, `Payments.tsx`, `user-token-store.ts` → HIGH). Also HIGH when `kind === 'HOLLOW_TEST'`, or `kind === 'TEST_SKIP'` with `hasAssertions === false` (skipped test with no assertions).
- **LOW:** path has a segment `docs`, `doc`, `examples`, `example`, `samples`, `sample`, `demo`, `demos`, `fixtures` (not `test`/`tests`), e.g. `docs/snippets/a.js`, `examples/foo.ts`.
- **MEDIUM:** everything else (core `src/`, `lib/`, test files with assertions, etc.). When file is empty → MEDIUM unless kind makes it HIGH.
- Accept a bare string first argument as the file path (`scoreRisk('src/auth/x.ts')` → HIGH) for convenience.

### 1.4 `extractEnvNames(source)` (helper, exported)

Scan **code only** (use mask; never comments/strings) for:
- `process.env.NAME` → `NAME`
- `process.env['NAME']` / `process.env["NAME"]` → `NAME`
Return `[{ name, line }]` for each occurrence (line 1-based), sorted by line then name. Never read or resolve env values; only the names. Ignore `process.env` without a statically named property and ignore `process.env[dynamic]`.

### 1.5 `scout(options)` (async)

`scout({ targetDir, state = null, existingItems = [], lanes = { A: true, B: true, C: true }, sonar = null, includeSonar = true, maxFileBytes = 1024 * 1024, cwd = process.cwd() } = {})`

- `targetDir` is required (resolve against `cwd`; throw a clear `Error`/`ScoutError` if missing or not a directory).
- **Walk** `targetDir` recursively (use `fs.promises.readdir(dir, { withFileTypes: true })` and sort entries for deterministic order). Only candidate source files with extensions `.js .jsx .ts .tsx .mjs .cjs`. Skip directories by name (case-insensitive set): `node_modules`, `.git`, `dist`, `build`, `coverage`, `vendor`, `.next`, `.nuxt`, `.cache`, `.turbo`, `.output`, `.svelte-kit`, `.parcel-cache`; skip symlinked directories (do not follow, to avoid junction loops such as a `node_modules` junction); skip symlinked files too. Skip files whose basename matches `*.min.js`, `*.min.mjs`, `*.min.cjs`, `*.bundle.js`, `*.d.ts`, or whose size exceeds `maxFileBytes`; count those as `skippedFiles`. Skip files whose first 1024 chars contain `@generated` or `Code generated` / `DO NOT EDIT` markers (case-insensitive `@generated` or `do not edit` in the first 1024 chars) and count them as `skippedFiles`. Read as UTF-8; ignore unreadable files (collect a relative path in `unreadableFiles`) instead of crashing.
- **Scan** each file with `scanSource(content, { file: relPosixPath })` where `relPosixPath` is relative to `targetDir` with `/` separators (e.g. `src/auth/session.ts`).
- **Lane gating:** `lanes.A` gates lane `A` **and** `A2`; `lanes.B` gates lane `B`; `lanes.C` gates lane `C`. Disabled lanes contribute nothing.
- **Dedupe:**
  - Within the run: key `${file}:${line}:${kind}` — keep the first (findings already have unique file/line/kind).
  - Against existing items: gather from `existingItems` (array) and `state`: if `state?.state?.items` (a `ShiftStore` instance) or `state?.items` (plain state) is an object map or array, collect its items. Skip any finding whose `${file}:${line}:${kind}` matches an existing item's (`item.file` normalized posix, `item.line`, `item.kind`). Count as `existingSkipped`. Count new justified ones too? Dedupe applies to both justified and queued findings; skip duplicates from both.
- **Split:** findings with `justification.justified === true` go to `keptJustified`; the rest are candidate `items`. Each queued item includes `{ file, line, column, lane, kind, raw, match, justification, risk, hasAssertions, sonarIssueKeys: [] }` plus `priority` = risk rank (`HIGH`→0, `MEDIUM`→1, `LOW`→2). Sort queued `items` by `priority`, then `file`, then `line`, then `column`, then `kind`. No `id` yet — the orchestrator assigns ids.
- **Env names:** aggregate `extractEnvNames(content)` per file into `envUsages: [{ name, file, line }]` (sorted by file, line, name) and `envNames: string[]` (unique sorted names).
- **Sonar enrichment (read-only, optional):** if `includeSonar` and `sonar` is provided and `sonar.available === true`: call `client.getGateStatus()` and `client.fetchAllIssues({ resolved: false })` inside try/catch (on throw, record `sonar.error` and continue with 0 issues — never fail the scan). Normalize each Sonar issue's component path: take the substring after the last `:` (Sonar components look like `org_repo:src/foo.ts`), convert `\` to `/`, strip a leading `./`. Match issues to **scanned findings** (both queued items and `keptJustified`) where the normalized component equals the finding's `file` **and** `issue.line === finding.line`. For each match push the issue `key` into the finding's `sonarIssueKeys` and increment enriched count. Sonar issues never create new items and never remove findings. Result: `sonar: { available: true, gate: <getGateStatus().gate ?? 'NOT_AVAILABLE'>, gateUrl: <url ?? null>, issuesFetched: <issues.length>, matched: <n matched issue keys>, enrichedItems: <findings with ≥1 issue>, unmatchedIssues: <count>, error: <string|null> }`. If `sonar` is null, `includeSonar` false, or `!sonar.available`: no Sonar calls; `sonar: { available: false, gate: 'NOT_AVAILABLE', gateUrl: null, issuesFetched: 0, matched: 0, enrichedItems: 0, unmatchedIssues: 0, error: null }`.
- Return:
  ```js
  {
    ok: true,
    targetDir: <absolute resolved path>,
    scannedFiles, skippedFiles, unreadableFiles: [...],
    items, keptJustified, existingSkipped,
    envNames, envUsages,
    sonar: {...},
    stats: { totalFindings, queued: items.length, keptJustified: keptJustified.length, existingSkipped, byLane: { A, A2, B, C }, byKind: {...}, byRisk: { HIGH, MEDIUM, LOW } }
  }
  ```
  `stats` computed from all scanned findings **after** existing-dedupe (i.e. new queued + new keptJustified), with zero-filled keys for every lane/kind/risk. Keep `byKind` keys for all 9 kinds? Include zero entries for all kinds so shape is stable.

## 2. `test/scout.test.js`

Use `node:test` + `node:assert/strict`, temp dirs via `fs.mkdtemp(path.join(os.tmpdir(), 'gs-scout-'))` cleaned up in `finally`. Use `createSonarClient` with a fake `fetchImpl` and `sleep: async () => {}` for the Sonar enrichment test (no network). Keep tests fast (< 2s).

Cover at least:
- `SILENCER_PATTERNS` frozen (array + entries), has all 9 kinds with expected lanes/where, regexes have no `g`/`y` flags.
- `scanSource` finds every pattern kind with correct 1-based `file:line`, lane, kind, raw trimmed line: `// eslint-disable-next-line no-console`, `/* eslint-disable */`, `// NOSONAR`, `/* NOSONAR */`, `// @ts-ignore`, `// @ts-nocheck`, `// @ts-expect-error`, `const x = y as any;` (in `.ts`), `it.skip(`, `test.skip(`, `describe.skip(`, `xit(`, `it.only(`, `.only(` in test file, and a hollow test `it('adds', () => { expect(add(1, 1)).toBe(2); })` is **not** flagged while `it('adds', () => { const x = 1; })` **is** flagged.
- Non-matches: `has any`, `as anything`, `"NOSONAR"` in a string, `// it.skip('x')` in a comment, `as any` in a `// comment` line, `it('x', ...)` with assertion passing, and non-test file `src/foo.js` with `it.skip(` not flagged by Lane C.
- `scanSource` on a file with multiple findings returns sorted by line/column; `AS_ANY` not flagged in `.js` file.
- `classifyJustification`: ticket (`// ABC-123: keep`), URL, each keyword (at least a few incl. `@generated`, `legacy`, `because`), adjacent-line comment justification (silencer on line with no text, previous line `// upstream workaround`), non-justified bare rule list, `// temporary`, `// TODO`, keyword only in code (`const reason = 1` next line), keyword inside a string (`const s = "legacy"`), and `unintentional` not matching `intentional`. Check `evidence` and `rule`.
- `scoreRisk`: `src/auth/session.ts` HIGH, `src/crypto/hash.js` HIGH, `src/payments/charge.ts` HIGH, `src/components/PaymentCard.tsx` HIGH, `src/utils/token-store.js` HIGH, `src/app.ts` MEDIUM, `docs/snippets/a.js` LOW, `examples/demo.tsx` LOW, `HOLLOW_TEST` HIGH, `TEST_SKIP` with `hasAssertions: false` HIGH, `TEST_SKIP` with `hasAssertions: true` MEDIUM, string argument accepted.
- `extractEnvNames`: finds `process.env.GEMINI_API_KEY` and `process.env['SONAR_TOKEN']`, ignores `// process.env.SECRET`, `"process.env.X"`, `process.env[dynamicKey]`, and returns line numbers.
- `scout` on a temp target dir: skips `node_modules`, `dist`, `vendor`, `.min.js`, `.d.ts`, `@generated` file, oversized file (> `maxFileBytes`), non-JS files; ignores symlinked dir (create a junction/dir symlink only where supported — skip assertion if `fs.symlinkSync` throws EPERM); returns relative posix paths; splits `keptJustified` vs `items`; sorts by risk then path; `stats` counts consistent; `envNames`/`envUsages` aggregated.
- Lane gating: `lanes: { A: false, B: true, C: true }` drops both A and A2 findings; `B: false` drops `AS_ANY`/TS; `C: false` drops test kinds.
- Dedupe: pass `existingItems` and a plain `state = { items: { x: {...} } }` plus a `ShiftStore`-like `{ state: { items: [...] } }`; existing `(file, line, kind)` findings are skipped and counted in `existingSkipped`, other findings still returned.
- Sonar enrichment with fake fetch: client returns gate `OK` and 3 issues (one matching a queued finding's file+line via component `org_repo:src/a.ts`, one matching a kept-justified finding, one unmatched); assert `sonarIssueKeys` populated, `sonar.gate === 'OK'`, counts; sonar issues do not create items. Also `sonar: null` / unavailable client → `available:false` shape and zero fetch calls. And a client whose `getGateStatus`/`fetchAllIssues` throws/fails → scout still returns `ok:true` with the items and `sonar.error` set.
- Invalid/missing `targetDir` throws.

## Report back

- Files changed and export surface of `src/scout.js` (kind table + return shapes).
- Exact `node --test test/` summary (tests/pass/fail, duration).
- Ambiguities resolved and any heuristic limitations (e.g. regex literal handling).
- Confirmation: did not commit; stayed within allowed files.

Stop after M3. Do not start M4.
