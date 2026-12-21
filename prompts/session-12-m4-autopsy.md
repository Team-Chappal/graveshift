Build **M4 only**: `src/autopsy.js` + `test/autopsy.test.js` (+ fixture `test/fixtures/fake-tirion-autopsy.mjs`). Read `AGENTS.md`, `ARCHITECTURE.md` §4.2, §3.4, and skim `src/tirion.js`, `src/state.js`, `src/scout.js` (`maskSource`, `scanSource`) first.

Allowed files: **only** `src/autopsy.js`, `test/autopsy.test.js`, `test/fixtures/fake-tirion-autopsy.mjs`. Do not modify any existing file (`tirion.js`, `state.js`, `scout.js`, tests, fixtures, package.json). Do not install anything, do not use the network, **do not commit**. Run `node --test test/autopsy.test.js` while working and `node --test test/` at the end. If the unrelated timeout test in `test/tirion.test.js` flakes once, rerun once; do not edit it.

Native ESM, Node >= 22.18, built-ins only (`node:fs`, `node:fs/promises`, `node:path`, `node:child_process`, `node:os`, `node:test`, `node:assert/strict`), plus imports from `./tirion.js`, `./state.js`, `./scout.js`. No suppression comments, no `.skip`/`.only`, no `as any`, no empty catch blocks in `src/autopsy.js` (handle every error explicitly). No wall-clock-dependent tests.

## Exports (binding names)

`AutopsyError`, `stripSilencer`, `detectChecks`, `runCommand`, `classifyTestRuns`, `autopsyItem`, `runLane`.

## 1. `stripSilencer(source, { line, kind })`

Pure. Validate `source` string, `line` integer 1..lineCount, known `kind`; throw `AutopsyError` otherwise. Edits **only that one line** (index = line-1) and returns `{ text, changed: true, removed }` (`removed` = matched silencer token/comment text). If the specified kind is not actually present on that line (including inside a string or a different comment), throw `AutopsyError`. Never touch other lines, never reformat.

- Comment kinds (`ESLINT_DISABLE`, `NOSONAR`, `TS_IGNORE`, `TS_NOCHECK`, `TS_EXPECT_ERROR`): locate the comment with `maskSource(source)` (`comment` mask for the line) and mirror on the original line.
  - If the line contains only the comment (whitespace around it): remove the whole line, preserving the file's EOL style (`\r\n` if present, else `\n`) and not leaving a blank line. If it was the only line, `text` becomes `''`.
  - If code precedes an inline `// ...` comment: remove the comment and trailing whitespace, keep the code. For an inline block comment `/* NOSONAR */` with code before and/or after: remove the comment token and collapse doubled spaces to one.
  - `eslint-disable-next-line no-console` → removes the whole comment (the rule name belongs to the directive comment).
  - Multi-line block comment where the directive is on a middle line: throw `AutopsyError('Unsupported multi-line comment silencer')` rather than corrupt the file.
- `AS_ANY`: first `/\bas\s+any\b/` in the **code** mask line; remove those characters from the original line plus surrounding whitespace (if non-space text remains on both sides keep a single space; e.g. `const x = y as any;` → `const x = y;`, `foo(x as any)` → `foo(x)`). `const s = "as any";` → throws (not present in code mask).
- `TEST_SKIP`: in code mask line: `it.skip(`/`test.skip(`/`describe.skip(`/`context.skip(`/`suite.skip(` → remove only the `.skip` part; `xit(`→`it(`, `xtest(`→`test(`, `xdescribe(`→`describe(` (keep following args).
- `TEST_ONLY`: `it.only(`/`test.only(`/`describe.only(`/`context.only(`/`suite.only(` → remove `.only`; `fit(`→`it(`, `fdescribe(`→`describe(`.
- `HOLLOW_TEST`: no textual silencer exists; return `{ text: source, changed: false, removed: null }` (do not throw).
- Only the first occurrence on the line is changed.

## 2. `detectChecks({ targetDir, file = null, lane = 'C', kind = null })`

Synchronous. Validate `targetDir` non-empty string; read `<targetDir>/package.json` if present (parse errors → empty scripts + a warning). Return `{ lane, commands: [{ id, cmd, args, source }], warnings }`; `source` is `'package.json' | 'local-bin' | 'fallback'`. `relFile = file` normalized to posix. Windows executables: `npmCmd = win32 ? 'npm.cmd' : 'npm'`, `npxCmd = win32 ? 'npx.cmd' : 'npx'`.

- `lane === 'A'`: if `scripts.lint` non-empty → `{ id:'lint-script', cmd:npmCmd, args:['run','lint', ...(relFile ? ['--', relFile] : [])], source:'package.json' }`; else fallback `{ id:'lint-fallback', cmd:npxCmd, args:['--no-install','eslint', ...(relFile ? [relFile] : [])], source:'fallback' }`.
- `lane === 'B'`: script `typecheck` or `type-check` → `npm run <name>`; else fallback `{ id:'typecheck-fallback', cmd:npxCmd, args:['--no-install','tsc','--noEmit'], source:'fallback' }`.
- `lane === 'C'` (single-file test runner):
  1. If `scripts.test` matches `/node\s+--test\b/` → `{ id:'test-script-node', cmd: process.execPath, args: ['--test', ...(relFile ? [relFile] : [])], source:'package.json' }`.
  2. Else if `scripts.test` names `vitest`, `jest`, or `mocha` → direct npx command (`vitest run <file>`, `jest <file> --runInBand`, `mocha <file>`), `source:'package.json'`.
  3. Else if a local binary exists under `<targetDir>/node_modules/.bin/` (check `vitest`, then `jest`, then `mocha` with `.cmd`/`.bat` suffix on win32 or plain on posix) → matching npx command, `source:'local-bin'`.
  4. Else if `scripts.test` non-empty → `{ id:'test-script', cmd:npmCmd, args:['test', ...(relFile ? ['--', relFile] : [])], source:'package.json' }`.
  5. Else fallback npx vitest (`vitest run <file>`), `source:'fallback'`.
- `lane === 'A2'`: `commands: []`.
- Unknown lane → throw `AutopsyError`.

## 3. `runCommand({ cmd, args = [], cwd = process.cwd(), timeoutMs = 180000, maxOutputBytes = 8192 } = {})`

Validate: `cmd` non-empty string, `args` array of strings, `cwd` non-empty string, `timeoutMs` finite > 0, `maxOutputBytes` integer > 0; else throw `AutopsyError`. Never reject for spawn failures or timeouts.

- Spawn `shell:false`, `windowsHide:true`, `stdio:['ignore','pipe','pipe']`. **On win32, when `cmd` ends with `.cmd` or `.bat`**: spawn `process.env.ComSpec || 'cmd.exe'` with `['/d','/s','/c', cmdLine]` where `cmdLine` is `cmd` + args joined, each token containing whitespace or `"&|<>^` wrapped in double quotes (small helper).
- Buffer stdout/stderr capped at `maxOutputBytes` bytes each (stop appending after cap, mark `truncated: true`). Redact final `stdout`, `stderr`, `output` with `redact()` from `./state.js` and count redactions with `redactWithCount` if convenient (`redactions` number).
- On timeout: mark `timedOut: true`, kill the process tree — win32: spawn `taskkill /PID <pid> /T /F` (shell:false, ignore its errors) AND `child.kill()`; other: `child.kill('SIGKILL')`. Use a once-guard so the returned promise settles only once, and a grace timer (~3 s) that resolves with collected output if `close` never fires even after kill; clear the timer on normal close. Resolve immediately on normal close (no artificial delay).
- On `error` event (e.g. `ENOENT`): record it, resolve with `exitCode: 127`, `ok: false`, `error: redact(err.message)`; ensure no double resolve.
- Return `{ ok, exitCode, signal, timedOut, stdout, stderr, output, durationMs, redactions, truncated, error }`, where `exitCode` is `null` when timed out or spawn-errored (spawn error uses 127), `ok = exitCode === 0 && !timedOut && !spawnError`, `output = [stdout, stderr].filter(Boolean).join('\n')`, `error = null` unless spawn error, `durationMs` measured with `Date.now()` (only for duration, not assertions).

## 4. `classifyTestRuns(runs)`

Pure. `runs` must be a non-empty array; throw `AutopsyError` otherwise. Each run: `{ exitCode, timedOut = false, output = '', stdout, stderr }` (`output` falls back to `[stdout, stderr].filter(Boolean).join('\n')`).

- `pass = exitCode === 0 && !timedOut`.
- Env-error signature (case-insensitive) on output: `/missing required env|required environment variable|environment variable .*?(?:not set|missing)|process\.env\.[A-Z0-9_]+ is not defined|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|getaddrinfo|fetch failed|network error|cannot connect to the docker daemon|docker daemon/i`.
- Classification: all runs env-error → `NEEDS_ENV`; else all pass → `PASSING`; else no passes → `BROKEN`; else `FLAKY`.
- Return `{ classification, runs: [{ pass, envError, exitCode, timedOut }], passes, failures, envErrors }`.

## 5. `autopsyItem({ item, targetDir, baseBranch = 'main', shiftId = null, store = null, bin = null, checkTimeoutSec = 180, maxOutputBytes = 8192, runCommandImpl = runCommand } = {})`

`runCommandImpl` allows tests to inject a fake; default `runCommand`. Validate `item` (non-empty `id`, `file` relative posix-safe with no `..`/absolute, `line` int ≥ 1, `kind`), `targetDir` existing directory; else throw `AutopsyError`.

- `lane = item.lane || derive from kind` (`NOSONAR`→`A2`; `ESLINT_DISABLE`→`A`; `TS_*`/`AS_ANY`→`B`; `TEST_*`/`HOLLOW_TEST`→`C`). `checkTimeoutMs = checkTimeoutSec * 1000`.
- **Lane A2 / `NOSONAR`:** no worktree, no local proof. If `store` and item status is `QUEUED`: `await store.transition(item.id, 'PARKED_NEEDS_USER', { step: 'autopsy.sonar', data: { reason: 'sonar_proof_unavailable' } })`, then `await store.addInboxEntry({ itemId: item.id, reason: 'sonar_proof_unavailable', file: item.file, line: item.line, risk: item.risk || 'MEDIUM', snippetRedacted: item.raw || '' })`. Return `{ ok: true, itemId: item.id, lane: 'A2', kind: item.kind, status: 'PARKED_NEEDS_USER', reason: 'sonar_proof_unavailable', classify: null, check: null, worktree: null }`.
- **Other lanes:**
  1. Slug/branch: `shortShift = sanitize(shiftId || 'shift').slice(0, 16)` (`[a-z0-9-]`), `slug = 'gs-' + shortShift + '-' + item.id` (if total > 60 chars, hash/truncate deterministically with `sha256Hex` from state.js), `branch = 'graveshift/' + (sanitized shiftId || 'shift') + '/' + item.id` (must satisfy `/^[A-Za-z0-9][A-Za-z0-9._\/-]*$/`, no spaces, no `..`).
  2. `const wt = await worktreeAdd({ slug, branch, from: baseBranch, cwd: targetDir, bin })`. If `!wt.ok || !wt.path` return `{ ok: false, itemId, lane, stage: 'worktree', error: redact(wt.error || 'worktree add failed') }` (no store transition). Keep `wt.path`, `wt.branch || branch`, `wt.slug || slug`.
  3. If `<targetDir>/node_modules` exists and `<wt.path>/node_modules` does not: link with `fs.symlinkSync(src, dest, process.platform === 'win32' ? 'junction' : 'dir')`; failure → structured `{ ok:false, stage:'junction', error: redact(message) }`.
  4. Read `<wt.path>/<item.file>` utf8 (path-traversal check: resolved path must stay under `wt.path`). Call `stripSilencer(text, { line: item.line, kind: item.kind })`; write back with `fs.promises.writeFile` utf8. On strip/read error return `{ ok:false, stage:'strip', error: redact(err.message) }`. If `store` and item status is `QUEUED`, `await store.transition(item.id, 'STRIPPED', { step: 'autopsy.strip', data: { worktree: wt.path, branch: wt.branch || branch, removed: stripped.removed } })`. (If status is already `STRIPPED` from a resume, do not transition again; still continue.)
  5. `const { commands } = detectChecks({ targetDir: wt.path, file: item.file, lane, kind: item.kind })`; use `commands[0]`. `cmdLine = [cmd, ...args].join(' ')`.
  6. Lane A/B: one `runCommandImpl({ cmd, args, cwd: wt.path, timeoutMs: checkTimeoutMs, maxOutputBytes })`. `passed = res.exitCode === 0 && !res.timedOut`. `classify = null`; `status = passed ? 'PROVEN_CLEAN' : 'PROVEN_FAILING'`. `check = { cmd: cmdLine, exitCode: res.exitCode, timedOut: res.timedOut, summary: first non-empty redacted output line or (passed ? 'passed' : `exit ${res.exitCode}`), stdout: res.stdout, stderr: res.stderr, durationMs: res.durationMs }`. A check timeout counts as `PROVEN_FAILING`.
  7. Lane C: run `runCommandImpl` **3 times sequentially** with same args/cwd/timeout → `classifyTestRuns(runResults)`. Force `BROKEN`/`PROVEN_FAILING` when `classification === 'PASSING'` but (`item.kind === 'HOLLOW_TEST'` or (`item.kind === 'TEST_SKIP'` && `item.hasAssertions === false`)) — a hollow test that passes is still hollow. Status: `PASSING` → `PROVEN_CLEAN`; `BROKEN`/`FLAKY` → `PROVEN_FAILING`; `NEEDS_ENV` → `PARKED_NEEDS_USER` with `reason: 'test_needs_env'`. `check = { cmd: cmdLine, exitCode: last exit, timedOut: any timedOut, classification, summary: ... , runs: classification.runs, stdout: last.stdout, stderr: last.stderr, durationMs: sum }`.
  8. Transitions when `store` is provided (only if item currently exists in store and is in `STRIPPED`):
     - `PROVEN_CLEAN` / `PROVEN_FAILING`: `await store.transition(item.id, status, { step: 'autopsy.check', data: { classify, check: { cmd, exitCode, summary }, worktree: wt.path, branch } })`.
     - `PARKED_NEEDS_USER` (NEEDS_ENV): transition + `await store.addInboxEntry({ itemId, reason: 'test_needs_env', file: item.file, line: item.line, risk: item.risk || 'MEDIUM', snippetRedacted: item.raw || '' })`.
  9. Leave the worktree in place (do NOT remove; real `tirion worktree remove` refuses dirty worktrees and later stages use it). Return `{ ok: true, itemId: item.id, lane, kind: item.kind, status, reason: reason || null, classify, check, removed: stripped.removed, changed: stripped.changed, worktree: { slug, branch, path: wt.path } }`.
  - Wrap operational failures from worktreeAdd/fs in the structured `{ ok:false, stage, error }` results; do not swallow state transition errors (let them throw so the orchestrator can see corruption).

## 6. `runLane({ items = [], targetDir, baseBranch = 'main', shiftId = null, store = null, bin = null, checkTimeoutSec = 180, concurrency = 1, runCommandImpl = runCommand } = {})`

Validate `items` is an array, `targetDir`, and `concurrency` integer ≥ 1; else throw `AutopsyError`. Run `autopsyItem` over items with at most `concurrency` in flight (simple worker pool; results in original item order). Per-item thrown errors become `{ ok:false, itemId: item?.id ?? null, stage:'thrown', error: redact(err.message) }`. Return `{ ok: true, results, counts: { clean, failing, parked, errors } }` counting result.status / `ok === false`.

## 7. Tests — `test/autopsy.test.js` + fixture `test/fixtures/fake-tirion-autopsy.mjs`

Fast (< 20 s), hermetic, temp dirs via `fs.promises.mkdtemp(path.join(os.tmpdir(), 'gs-autopsy-'))`, cleanup in `finally` (`fs.promises.rm(..., { recursive:true, force:true })`). Fixture ESM: for `worktree add <slug> [--branch B] [--from F] --json`, copy `process.env.FAKE_TIRION_SOURCE` recursively (skip `node_modules`, `.git`) into `<process.env.FAKE_TIRION_WORKTREE_ROOT>/<slug>` and print `{schema:1,command:'worktree.add',data:{worktrees:[{slug,status:'ready',branch:B||'tirion/'+slug,path:created,start_commit:'abc123',error:null}]}}`; also handle `worktree list` and `worktree remove` minimally.

Cover at least:
- `stripSilencer`: each kind (whole-line directive removed preserving surrounding lines; inline trailing `// NOSONAR`/`eslint-disable-line` keeps code; inline block `/* NOSONAR */`; `@ts-ignore` line; `as any` in assignment/call/argument; `it.skip(`→`it(`; `test.skip`; `describe.skip`; `xit(`→`it(`; `it.only(`→`it(`; `fit(`→`it(`; `describe.only`; `HOLLOW_TEST` returns changed:false); CRLF preservation; not-found throws (e.g. `NOSONAR` in a string, wrong line, wrong kind); `const s = "as any"` throws; only first occurrence changed; no other lines modified.
- `detectChecks`: package.json scripts (lint, typecheck, `test: "node --test"`, vitest/jest/mocha named script), local `.bin` detection, fallbacks with no package.json, A2 empty commands, unknown lane throws.
- `runCommand`: success with stdout (run `process.execPath` with `['-e', 'console.log("hi")']`); non-zero exit with stderr redaction (print a fake `ghp_` + 36 chars token, assert `[REDACTED]` and raw token absent); timeout with `process.execPath -e "setInterval(()=>{},1000)"` `timeoutMs: 400` → `timedOut: true`, `ok:false`, settles < 5 s; `cmd: 'definitely-not-a-real-binary-xyz'` → `exitCode: 127`, `ok:false`, non-null `error`; validation throws for bad args (`args: [1]`, `timeoutMs: 0`). On win32 also write a tiny `.cmd` file in a temp dir (`@echo off\r\necho from-cmd\r\nexit /b 0\r\n`) and assert it runs (exit 0, stdout contains `from-cmd`).
- `classifyTestRuns`: 3 pass → PASSING; 3 fail → BROKEN; pass/fail/pass → FLAKY; all outputs containing `ECONNREFUSED` or `Missing required env DATABASE_URL` → NEEDS_ENV; mixed env + real fail → BROKEN; `[]` throws.
- `autopsyItem` lane A with fake tirion bin: create temp target with `package.json` `{ "name":"t", "version":"1.0.0", "scripts": { "lint": "node check-lint.js" } }`, `check-lint.js` (reads `process.argv[2]` file and exits 1 if it contains `var `, else 0), and `src/a.js` containing `// eslint-disable-next-line no-var\nvar x = 1;\nexport default x;\n` or a clean line as needed. Case 1 (dead silencer): `src/clean.js` = `// eslint-disable-next-line no-console\nconst x = 1;\nexport default x;\n` → after strip lint passes → `status: 'PROVEN_CLEAN'`, worktree file no longer contains `eslint-disable`, original target file unchanged, worktree path under temp root. Case 2 (real failure): `src/a.js` has the disable plus `var x = 1;` → `status: 'PROVEN_FAILING'`.
- `autopsyItem` lane C with `"test": "node --test"` in package.json + `"type": "module"`: `test/add.test.js` with `test.skip('adds', () => { assert.equal(1 + 1, 2); });` (after strip `.skip` it passes 3×) → `PROVEN_CLEAN`, `classify.classification === 'PASSING'`; an `HOLLOW_TEST` item on a test that passes with no assertions → `PROVEN_FAILING`; an env-failure test (`throw new Error('connect ECONNREFUSED 127.0.0.1:5432')`) → `PARKED_NEEDS_USER`, `reason: 'test_needs_env'`.
- `autopsyItem` lane A2 (`NOSONAR`) with a store: item becomes `PARKED_NEEDS_USER`, `reason: 'sonar_proof_unavailable'`, approval inbox gets an entry with reason `sonar_proof_unavailable`, and `bin` is never invoked (assert worktree not created / `worktree: null`).
- Store integration: `ShiftStore.open({ stateDir, runsDir, shiftId, fresh: true })`, `store.addItem({ id, lane, file, line, kind, raw, risk, hasAssertions })`, run `autopsyItem({ item: store.getItem(id), ..., store })`, assert returned status matches `store.getItem(id).status` and JSONL has `item.transition` events.
- Invalid `targetDir`/item throws `AutopsyError`; `runLane` processes items with `concurrency: 2` (order preserved) and counts `clean/failing/parked/errors` (include one A2 item + one bad item to exercise parked/errors).

Note: `node --test <file>` in the E2E uses the copied target files in the fake worktree; make sure the fake worktree copy is complete before checks run. `npm run lint -- src/clean.js` must work via `runCommand`'s `.cmd` handling on Windows.

## Report

- Files added and key design choices
- Exact `node --test test/autopsy.test.js` and `node --test test/` summaries (tests/pass/fail, duration)
- `git status --short` (only the 3 allowed files untracked)
- Confirmation you did not commit

Stop after M4. Do not start M5.
