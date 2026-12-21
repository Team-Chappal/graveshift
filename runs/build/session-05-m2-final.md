I have successfully implemented **M2**: `src/tirion.js` and `src/sonar.js` along with comprehensive hermetic `node:test` test suites in `test/tirion.test.js` and `test/sonar.test.js` (using `test/fixtures/fake-tirion.mjs`).

### Summary of Implementation

1. **Files Created & Allowed**:
   - `src/tirion.js`
   - `src/sonar.js`
   - `test/tirion.test.js`
   - `test/sonar.test.js`
   - `test/fixtures/fake-tirion.mjs`
   *(Did not edit any existing files, installed no packages, used no network, and did not commit).*

2. **`src/tirion.js` Exported Surface**:
   - `tirionBin()`: Resolves `TIRION_BIN` env, localAppData Windows path, or `'tirion'` on PATH.
   - `parseJsonLoose(text)`: BOM-stripping and robust JSON extraction helper.
   - `worktreeAdd(...)`: Executes `worktree add` with `--branch`, `--from`, and `--json`, returning normalized `{ ok, slug, status, branch, path, startCommit, error }`.
   - `worktreeList(...)`: Lists worktrees and parses array stats (`dirty`, `ahead`, `kept`).
   - `worktreeRemove(...)`: Removes worktree by slug safely.
   - `secretsScan(...)`: Runs secrets scan with `--format json --no-progress`, mapping findings to location properties (`path`, `line`, `column`, `ruleId`, `name`, `provider`, `origin`) without secret values.
   - `savings(...)`: Reports USD micros conversion (`estimatedUsd`, `inputBytes`, coverage metrics) for workspace or all scopes.
   - `runHeadless(...)`: Executes headless Tirion runs with strict guards (free-lane allowlist validation, forbidden network flags `--allow-network`/`--yes`/`--yolo`/`--dangerously-*` checks), process tree kill on timeout, and usage summarization.

3. **`src/sonar.js` Exported Surface**:
   - `createSonarClient(...)`: Validates organization, projectKey, and hostUrl. Inspects `SONAR_TOKEN` (never logs or exposes the token).
   - `fetchAllIssues(...)`: Paginated `/api/issues/search` fetching with branch/PR parameter preference, deduplication, maxPages cutoff, robust retries on 429/5xx, and normalized issue shape.
   - `getGateStatus(...)`: Fetches `/api/qualitygates/project_status`, normalizing conditions and generating correct dashboard URLs.

4. **Verification**:
   - Ran **`node --test test/`**: All 35 tests passed successfully across the suite (`35/35 pass`, ~7.6s total).

I have verified `test/tirion.test.js` and `test/sonar.test.js` explicitly with **`node --test test/tirion.test.js test/sonar.test.js`**: all 16 tests passed successfully (`16/16 pass`, ~1.5s).

### Verification Result
- **Command**: `node --test test/tirion.test.js test/sonar.test.js`
- **Result**: `tests 16`, `pass 16`, `fail 0`
- **Actions taken**: Implemented `src/tirion.js`, `src/sonar.js`, test suites, and test fixture without committing or editing existing project files.