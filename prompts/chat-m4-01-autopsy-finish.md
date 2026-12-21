M3 is done: `src/scout.js` is verified (scout tests 15/15) and committed — do not touch `src/scout.js` or `test/scout.test.js` again.

Continue **M4** in this chat. Earlier turns already wrote `src/autopsy.js` (855 lines) and `test/autopsy.test.js` (233 lines); `test/fixtures/fake-tirion-autopsy.mjs` does **not** exist yet. Now **read `prompts/session-12-m4-autopsy.md`** (the binding M4 spec) and finish M4 completely according to it.

Allowed files: **only** `src/autopsy.js`, `test/autopsy.test.js`, `test/fixtures/fake-tirion-autopsy.mjs`. Do not modify any other file. Do not install anything, do not use the network, **do not commit**. Ignore untracked files under `runs/build/` and `prompts/`.

Current state of `node --test test/autopsy.test.js` — 4 assertions fail:
- line 33: `stripSilencer('const x = /* NOSONAR */ 1;', { line: 1, kind: 'NOSONAR' })` returns text `'const x ='` but must return `'const x = 1;'` — the inline block-comment removal is eating the code after the comment; remove only the comment token and collapse the doubled spaces to one (code before and after the comment must stay intact).
- line 181: `autopsyItem` lane A `res.ok` is `false` (likely missing fixture / worktree setup).
- line 240: `autopsyItem` lane C `res.ok` is `false`.
- line 271: `runLane` `res.counts.clean` is `0`, expected `1`.

Key requirements to re-check against the spec as you finish:
- `stripSilencer` removes only the first silencer occurrence on that one line and must match the spec's examples: `const x = y as any;` → `const x = y;`, `foo(x as any)` → `foo(x)`, `const s = "as any";` throws, whole-line directive removes the whole line preserving EOL style, inline `// ...` comment keeps the code, inline block `/* NOSONAR */` with code on both sides keeps both sides joined by one space, `it.skip(` → `it(`, `xit(` → `it(`, `HOLLOW_TEST` returns `{ text: source, changed: false, removed: null }`.
- `test/fixtures/fake-tirion-autopsy.mjs`: ESM; for `worktree add <slug> [--branch B] [--from F] --json` recursively copy `process.env.FAKE_TIRION_SOURCE` (skip `node_modules`, `.git`) into `<process.env.FAKE_TIRION_WORKTREE_ROOT>/<slug>` and print `{"schema":1,"command":"worktree.add","data":{"worktrees":[{"slug":...,"status":"ready","branch":B||'tirion/'+slug,"path":created,"start_commit":"abc123","error":null}]}}`; handle `worktree list` and `worktree remove` minimally.
- Tests pass `bin: [process.execPath, fixturePath]` so the fixture runs on Windows without a shebang; the fake worktree root is a `fs.promises.mkdtemp` temp dir passed via `FAKE_TIRION_WORKTREE_ROOT` and the test sets `FAKE_TIRION_SOURCE` to the temp target dir.
- Windows `runCommand` `.cmd` handling (spawn `cmd.exe /d /s /c` with quoted tokens), timeout tree kill via `taskkill /PID <pid> /T /F`, redaction of fake `ghp_` token, `maxOutputBytes` cap; tests must be hermetic, cleanup temp dirs in `finally`, and finish in under ~20 s.
- `autopsyItem` lane A2 (`NOSONAR`) must never call `worktreeAdd`/`bin`; with a store it transitions `QUEUED → PARKED_NEEDS_USER` with reason `sonar_proof_unavailable` and adds an approval-inbox entry.
- `runLane` preserves original item order, caps in-flight work at `concurrency`, and returns `{ ok: true, results, counts: { clean, failing, parked, errors } }`.

Verify with `node --test test/autopsy.test.js` (all pass) and then `node --test test/`. **Known unrelated flake:** the test `runHeadless timeout and tree kill` in `test/tirion.test.js` sometimes fails once; if it does, just rerun `node --test test/` once. **Never edit `test/tirion.test.js`, `src/tirion.js`, or any other test/fixture** — do not investigate that flake.

Report: what you fixed, exact test summaries (tests/pass/fail/duration), `git status --short` without `runs/build` lines, and confirm you did not commit. Stop after M4 — do not start M5 in this turn.
