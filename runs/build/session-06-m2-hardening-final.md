### M2 Hardening Pass Summary

#### Exact Changes per File
1. **`src/tirion.js`**:
   - `tirionBin()`: Removed unnecessary `try/catch` around `fs.existsSync(candidate)`.
   - `runProcess()`: Added validation for `timeoutMs` (`Number.isFinite(timeoutMs) && timeoutMs > 0`), settlement/resolution guards to ensure the promise settles at most once, ~5s grace timer on timeout that resolves with collected output even if `close` does not fire, and immediate resolution on normal close (removed 100ms delay).
   - `worktreeAdd()`: Added strict validation for optional `branch` and `from` parameters (`REF_REGEX`, non-empty string, no leading `-`, no whitespace, no `..`) throwing `TirionError`.
   - `secretsScan()`: Validated `target` parameter and passed arguments as `['secrets', 'scan', '--format', 'json', '--no-progress', ..., '--', target]` to prevent leading-dash arguments from being parsed as flags.
   - `runHeadless()`: Added input validation for `prompt`/`promptFile`, `timeoutSec` (`Number.isFinite(timeoutSec) && timeoutSec >= 0.05`), `cwd`, `extraArgs` (non-string rejection), `resume` (non-empty string not starting with `-`), and `outputPath`.
   - Replaced empty `catch {}` blocks with robust `tryJsonParse` and `ignoreError` helpers to maintain SonarQube maintainability rating A.

2. **`src/sonar.js`**:
   - Removed dead imports (`node:fs`, `node:path`).
   - Implemented module-level `WeakMap` (`clientRequestMap`) to register the request function per client created in `createSonarClient`, enabling standalone exports `fetchAllIssues(client, params)` and `getGateStatus(client, params)` with graceful structured error returns (`Unsupported Sonar client`) when unregistered.
   - Fixed pagination total reading: reads `paging.total` first, falling back to `top-level total` and `rawIssues.length`.
   - Wrapped upstream error text (response bodies and network error messages) in `redact` to ensure tokens are securely redacted.
   - Replaced empty catch blocks with non-empty error handling and validated `hostUrl` cleanly with `SonarError`.

3. **`test/fixtures/fake-tirion.mjs`**:
   - Updated `secrets.scan` command handling to parse `target` regardless of where `--` appears in `argv`.
   - Updated `tree` mode to spawn a background interval process for robust test coverage of tree kill logic.

4. **`test/tirion.test.js` & `test/sonar.test.js`**:
   - Added focused tests covering all new validation rules, standalone exports, pagination totals under `paging.total`, error redaction (including fake `ghp_...` tokens), unsupported client structured failures, and leading-dash target safety.

---

#### Exact `node --test test/` Summary
- **Tests**: 37 tests across suites
- **Pass**: 37 / 37 passed (`0` failures)
- **Duration**: ~7.8s

---

#### Confirmation
- **Did not commit**: Yes, remaining strictly uncommitted per instructions.
- **Allowed files only**: Touched only `src/tirion.js`, `src/sonar.js`, `test/tirion.test.js`, `test/sonar.test.js`, and `test/fixtures/fake-tirion.mjs`.