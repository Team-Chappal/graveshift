Read `AGENTS.md`, `ARCHITECTURE.md` §3.5/§4.1, then read **`prompts/session-08-m3-hardening.md` in full**.

A previous session claimed to execute that prompt but applied **no changes** to `src/state.js` or `src/scout.js` (git confirms both are unmodified) and only half-edited `test/fixtures/fake-tirion.mjs`. Execute session-08's hardening spec **for real** now, plus the test-fixture fix below.

## Process rules (hard)

- Actually edit the files (`apply_patch`/`write`). Do not merely describe changes.
- Allowed files: `src/state.js`, `src/scout.js`, `test/scout.test.js`, `test/fixtures/fake-tirion.mjs`, and `test/tirion.test.js` **only** for the timeout test described below. Nothing else.
- Do not touch `src/tirion.js`, `src/sonar.js`, `src/config.js`, `package.json`, or the public exports/behavior of `src/state.js`.
- Do not install anything, do not use the network, **do not commit**.
- Before your final answer, run `git status --short` and confirm `src/state.js`, `src/scout.js`, and `test/scout.test.js` are listed as modified. If any is missing, you have not finished — go back and edit it.
- Work stepwise and run `node --test test/scout.test.js` after each step; full `node --test test/` at the end. If a test fails, fix the code, not the test (except where session-08 explicitly says behavior changed).

## Additional required fix: broken/flaky tree-kill fixture

`test/fixtures/fake-tirion.mjs` is an ESM module but its `tree` mode calls `require('node:child_process')` → `ReferenceError: require is not defined`, so no child is ever spawned. The test `runHeadless timeout and tree kill` passes only because `timeoutSec: 0.1` (100 ms) sometimes fires before the fixture crashes — a race, not a real tree-kill test.

Fix it properly:

1. In `test/fixtures/fake-tirion.mjs`, `import { spawn } from 'node:child_process'` at the top (ESM). In `tree` mode: spawn a detached long-lived child (`process.execPath -e "setInterval(()=>{},1000)"`, `stdio: 'ignore'`), write `JSON.stringify({ childPid: child.pid }) + '\n'` to stdout, `child.unref()`, then keep the parent alive with a 60s timer.
2. In `test/tirion.test.js` timeout test: use `timeoutSec: 1`, parse `childPid` from `res.stdout`, assert `res.timedOut === true`, assert a pid was reported, then poll `process.kill(childPid, 0)` every 50 ms for up to ~2 s and assert it eventually throws `ESRCH` (Windows `taskkill` is asynchronous). Keep the test under ~4 s and clean up in `finally`. Do not weaken the assertion to a no-op.

## Then the session-08 spec

Follow `prompts/session-08-m3-hardening.md` exactly for:
- `src/state.js`: replace all 11 empty `catch {}` blocks with small non-empty helpers (`safeClose`, `safeUnlink`, etc.); `Select-String`-equivalent grep for `catch\s*(\([^)]*\))?\s*\{\s*\}` across `src/*.js` must return nothing.
- `src/scout.js`: `maskSource` returns `{ code, comment, rawCode }` with string/template contents blanked in `code` (quotes/newlines kept) and preserved in `rawCode`; multi-line template literals tracked; `extractEnvNames` uses `rawCode` with the string-start guard; `AS_ANY` restricted to `.ts/.tsx/.mts/.cts`; directive regexes require comment markers; Lane C call-parens forms; `analyzeTestBody` window guard; `security` keyword not followed by `/`; drop unused `file` option; simplify `pattern.regex.exec`; surface redacted Sonar errors into `sonar.error`.
- `test/scout.test.js`: add/update all the tests session-08 lists (string/template non-matches, `.jsx` no AS_ANY, directive prose non-matches, concise-arrow test guard, security rule path, `paging`-style sonar error, etc.).

## Report back

- Exact changes per file
- Exact `node --test test/` summary (tests/pass/fail, duration)
- Output of `git status --short`
- Confirmation you did not commit

Stop after this hardening pass. Do not start M4.
