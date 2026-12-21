M3 is done: `src/scout.js` is verified (scout tests 15/15) and committed — do not touch `src/scout.js` or `test/scout.test.js` again.

Continue **M4** in this chat. `src/autopsy.js`, `test/autopsy.test.js`, and `test/fixtures/fake-tirion-autopsy.mjs` now all exist (written in this chat's earlier turns). Read `prompts/session-12-m4-autopsy.md` (the binding M4 spec) if you need it, and finish M4 completely according to it.

Allowed files: **only** `src/autopsy.js`, `test/autopsy.test.js`, `test/fixtures/fake-tirion-autopsy.mjs`. Do not modify any other file. Do not install anything, do not use the network, **do not commit**. Ignore untracked files under `runs/build/` and `prompts/`.

Current state of `node --test test/autopsy.test.js` — 3 failing tests / 2 root causes:
- test line 64: `stripSilencer('// eslint-disable\r\nconst x = 1;', { line: 1, kind: 'ESLINT_DISABLE' })` — result must preserve CRLF (`text.includes('\r\n')` must be `true`). Whole-line directive removal must keep the line's EOL style, not normalize to `\n`.
- `src/autopsy.js` line 617 in `autopsyItem`: `ReferenceError: os is not defined` — you call `os.tmpdir()` but never `import os from 'node:os'`. Add the import, then see what remains for `autopsyItem` lane A (test line 175) and lane C (test line 234).
- `runLane` `counts.clean` is 0, expected 1 (test line 271).

Also verify `test/fixtures/fake-tirion-autopsy.mjs` matches the spec: ESM; `worktree add <slug> [--branch B] [--from F] --json` recursively copies `process.env.FAKE_TIRION_SOURCE` (skip `node_modules`, `.git`) into `<FAKE_TIRION_WORKTREE_ROOT>/<slug>` and prints `{"schema":1,"command":"worktree.add","data":{"worktrees":[{"slug":...,"status":"ready","branch":B||'tirion/'+slug,"path":created,"start_commit":"abc123","error":null}]}}`; handle `worktree list` and `worktree remove` minimally. Tests pass `bin: [process.execPath, fixturePath]`.

Key requirements to re-check against the spec as you finish:
- `stripSilencer` removes only the first silencer occurrence on that one line and must match the spec's examples: `const x = y as any;` → `const x = y;`, `foo(x as any)` → `foo(x)`, `const s = "as any";` throws, whole-line directive removes the whole line preserving EOL style, inline `// ...` comment keeps the code, inline block `/* NOSONAR */` with code on both sides keeps both sides joined by one space, `it.skip(` → `it(`, `xit(` → `it(`, `HOLLOW_TEST` returns `{ text: source, changed: false, removed: null }`.
- `test/fixtures/fake-tirion-autopsy.mjs`: ESM; for `worktree add <slug> [--branch B] [--from F] --json` recursively copy `process.env.FAKE_TIRION_SOURCE` (skip `node_modules`, `.git`) into `<process.env.FAKE_TIRION_WORKTREE_ROOT>/<slug>` and print `{"schema":1,"command":"worktree.add","data":{"worktrees":[{"slug":...,"status":"ready","branch":B||'tirion/'+slug,"path":created,"start_commit":"abc123","error":null}]}}`; handle `worktree list` and `worktree remove` minimally.
- Tests pass `bin: [process.execPath, fixturePath]` so the fixture runs on Windows without a shebang; the fake worktree root is a `fs.promises.mkdtemp` temp dir passed via `FAKE_TIRION_WORKTREE_ROOT` and the test sets `FAKE_TIRION_SOURCE` to the temp target dir.
- Windows `runCommand` `.cmd` handling (spawn `cmd.exe /d /s /c` with quoted tokens), timeout tree kill via `taskkill /PID <pid> /T /F`, redaction of fake `ghp_` token, `maxOutputBytes` cap; tests must be hermetic, cleanup temp dirs in `finally`, and finish in under ~20 s.
- `autopsyItem` lane A2 (`NOSONAR`) must never call `worktreeAdd`/`bin`; with a store it transitions `QUEUED → PARKED_NEEDS_USER` with reason `sonar_proof_unavailable` and adds an approval-inbox entry.
- `runLane` preserves original item order, caps in-flight work at `concurrency`, and returns `{ ok: true, results, counts: { clean, failing, parked, errors } }`.

Verify with `node --test test/autopsy.test.js` (all pass) and then `node --test test/`. **Known unrelated flake:** the test `runHeadless timeout and tree kill` in `test/tirion.test.js` sometimes fails once; if it does, just rerun `node --test test/` once. **Never edit `test/tirion.test.js`, `src/tirion.js`, or any other test/fixture** — do not investigate that flake.

Report: what you fixed, exact test summaries (tests/pass/fail/duration), `git status --short` without `runs/build` lines, and confirm you did not commit. Stop after M4 — do not start M5 in this turn.
