Read `AGENTS.md` and `ARCHITECTURE.md` §3.5, §4.2, §4.3, §6 first. This is a **small hardening pass on M2 only**. Only touch `src/tirion.js`, `src/sonar.js`, `test/tirion.test.js`, `test/sonar.test.js`, and (only if needed for argv changes) `test/fixtures/fake-tirion.mjs`. Do not install anything, do not use the network, **do not commit**. Verify with **`node --test test/`**.

Fix these review findings:

### `src/tirion.js`

1. **`tirionBin()`:** remove the `try { if (fs.existsSync(candidate)) ... } catch {}` — `fs.existsSync` never throws. Keep the rest identical.
2. **`runProcess`:**
   - Accept `timeoutMs` only when `Number.isFinite(timeoutMs) && timeoutMs > 0`.
   - Guarantee the returned promise always settles and resolves only once (use a `settled` guard). On timeout, after launching `taskkill`/`child.kill`, start a ~5s grace timer that resolves with `timedOut: true` and the output collected so far even if `close` never fires. Clear the grace timer when `close` fires. Remove the odd 100ms delay on normal close (resolve immediately on close); keep behaviour otherwise.
3. **`worktreeAdd`:** validate optional `branch` and `from` when provided: must be non-empty strings, no leading `-`, no whitespace, no `..`, matching `/^[A-Za-z0-9][A-Za-z0-9._\/-]*$/`; otherwise throw `TirionError`. (Slug validation stays as is.)
4. **`secretsScan`:** pass args as `['secrets','scan','--format','json','--no-progress', ...(untracked ? ['--untracked'] : []), ...(noExamples ? ['--no-examples'] : []), '--', target]` with `target` required to be a non-empty string (throw `TirionError` otherwise) so a target starting with `-` cannot be parsed as a flag. Update the fake fixture to parse argv regardless of where `--` appears, and add a test that a target like `--weird` is passed after `--`.
5. **`runHeadless` input validation:**
   - `prompt`/`promptFile`: must be non-empty strings when given; keep "exactly one".
   - `timeoutSec`: require `Number.isFinite(timeoutSec) && timeoutSec >= 0.05` (reject `Infinity`, `NaN`).
   - `cwd`: require a non-empty string.
   - `extraArgs`: reject any non-string entry.
   - `resume`: when provided, non-empty string not starting with `-` (throw `TirionError`).
   - `outputPath`: when provided, non-empty string.
6. **Empty catch blocks (SonarQube hygiene):** the repo must stay at maintainability rating A. Replace the remaining empty `catch {}` blocks in `src/tirion.js` with small helper(s) that actually handle the error path, keeping at most one or two unavoidable `try/catch` blocks (e.g. `function tryJsonParse(text) { try { return { ok: true, value: JSON.parse(text) }; } catch (err) { return { ok: false, error: err }; } }` and `function ignoreError(fn, fallback)` for `child.kill`). Do not change behavior.

### `src/sonar.js`

1. Remove the unused imports (`node:fs`, `node:path`) — they are dead code.
2. **Standalone exports must work:** right now `fetchAllIssues(client, params)` / `getGateStatus(client, params)` called directly (without the private third `requestFn` argument) fall into a broken fallback. Store the request function in a module-level `WeakMap` keyed by the client object created in `createSonarClient`. Make the exported functions' public signatures `fetchAllIssues(client, params = {})` and `getGateStatus(client, params = {})`; remove the third parameter and the broken fallback. If the client is not registered in the WeakMap, return a structured failure (`{ available: client?.available ?? false, ok: false, issues: [], total: 0, error: 'Unsupported Sonar client' }` for issues; `{ ..., gate: 'NOT_AVAILABLE', status: 'NOT_AVAILABLE', conditions: [], error: 'Unsupported Sonar client' }` for the gate) rather than creating a second client. Keep `client.fetchAllIssues(params)` / `client.getGateStatus(params)` working.
3. **Pagination total:** real Sonar responses put the total under `paging.total` (with `paging: { pageIndex, pageSize, total }`). Read `totalCount` as the first numeric of `data.paging?.total`, `data.total`, `rawIssues.length` (in that order). Add a test where the fake response only has `paging.total` (no top-level `total`) and pagination still runs all pages.
4. **Redaction:** run every upstream error text through `redact` from `./state.js` before returning or storing it: non-2xx response bodies, thrown network error messages. Add a test where a 403 body contains a fake `ghp_...` token-like string and assert it is `[REDACTED]` in the returned `error` and the dummy token never appears anywhere in the result.
5. **Empty catch blocks:** replace all empty `catch {}` blocks with non-empty handling (e.g. `.catch(() => '')` on `response.text()`, and a single `try` helper for `AbortSignal.timeout` returning `undefined` on failure with a comment). Keep behavior the same. Also reject non-string `hostUrl` cleanly with `SonarError` instead of passing it to `new URL` (which already throws, but make sure the error is a `SonarError` with no raw secret). Add tests for non-string/absent `hostUrl` fallback and `timeoutSec` invalid values if not already covered.

### Tests

- Keep all existing tests passing (update assertions only if the fixed behavior requires it).
- Add focused tests for: `worktreeAdd` rejecting `branch: '--evil'`, `branch: 'a b'`, `from: 'x..y'`; `secretsScan` leading-dash target; `runHeadless` rejecting `timeoutSec: Infinity`/`NaN`, `resume: '--x'`, non-string `extraArgs`, empty prompt; standalone `fetchAllIssues(client)` and `getGateStatus(client)` exports; `paging.total`-only pagination; 403 body redaction; unsupported-client structured failures.

## Report back

- Exact changes per file
- Exact `node --test test/` summary (tests/pass/fail, duration)
- Confirmation you did not commit and stayed within the allowed files

Stop after this hardening pass. Do not start M3.
