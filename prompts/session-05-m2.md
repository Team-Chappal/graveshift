Read `AGENTS.md` and `ARCHITECTURE.md` (§3.1, §3.5, §4.2, §4.3, §4.4, §6, §8) first. This session implements **M2 only**: `src/tirion.js` and `src/sonar.js` plus hermetic `node:test` tests. Do not start M3.

Allowed files (nothing else): `src/tirion.js`, `src/sonar.js`, `test/tirion.test.js`, `test/sonar.test.js`, and optionally `test/fixtures/fake-tirion.mjs` (a test fixture). Do not edit existing files (`src/config.js`, `src/state.js`, tests, config, `package.json`, etc.). Do not install anything, do not use the network, **do not commit** — the orchestrator reviews and commits. Run **`node --test test/`** to verify (not `npm test`).

Native ESM, Node >= 22.18, built-ins only (`node:child_process`, `node:fs`, `node:path`, `node:test`, `node:assert/strict`; global `fetch` and `URLSearchParams` are fine). No extra dependencies. Never add `NOSONAR`, `eslint-disable`, `@ts-ignore`, `as any`, `.skip`, `.only`, or network-allowing flags anywhere.

## 0. Observed real Tirion CLI output shapes (use these)

All `--json` commands emit `{ "schema": 1, "command": "<name>", "data": ... }`. Strip a leading UTF-8 BOM (`\uFEFF`) before parsing. Observed shapes (fixtures for your tests should match these):

- `tirion worktree add <slug> [--branch <branch>] [--from <ref>] --json` →
  `{"schema":1,"command":"worktree.add","data":{"worktrees":[{"slug":"probe-wt","status":"ready","branch":"tirion/probe-wt","path":"C:\\\\Users\\\\akash\\\\Tirion\\\\Worktrees\\\\gs-wtprobe\\\\probe-wt","start_commit":"16eff1d8...","error":null}]}}`
  With `--branch graveshift/gs-1/itm-1 --from main` the returned `branch` is `graveshift/gs-1/itm-1`. Note the worktree path lives under `%USERPROFILE%\Tirion\Worktrees\<repo>\<slug>` (Tirion-managed), not inside the repo.
- `tirion worktree list --json` → `{"schema":1,"command":"worktree.list","data":[{"slug":"probe-wt","branch":"tirion/probe-wt","path":"C:/Users/akash/Tirion/Worktrees/gs-wtprobe/probe-wt","dirty":0,"ahead":0,"kept":true}]}` (empty when none). `dirty`/`ahead` are numbers; satisfy `dirty > 0` filters.
- `tirion worktree remove <slug> --json` → `{"schema":1,"command":"worktree.remove","data":{"worktrees":[{"slug":"probe-wt","status":"removed","path":"C:\\\\...","error":null}]}}`. It refuses dirty worktrees or commits no other branch holds (there is no force flag); surface `status`/`error` rather than crashing.
- `tirion secrets scan <target> --format json --no-progress [--untracked] [--no-examples]` → `{"schema":1,"command":"secrets.scan","data":{"outcome":"clean"|"findings",...,"scanned_files":3,"processed_files":3,"selected_files":3,"incomplete_files":0,"findings":[{"path":"leak.js","rule_id":"openrouter-api-key","rspec_key":"S7584","provider":"OpenRouter API Key","origin":"sonar","name":"OpenRouter API Key","byte_start":61,"byte_end":134,"line":1,"byte_column":62,"unicode_column":62}],"reviewed_examples":[],"omitted_findings":0,...}}`. Findings contain **locations only, never secret values** — keep it that way.
- `tirion savings --scope workspace --json` → `{"schema":1,"command":"savings.report","data":{"accounting_schema_version":1,"scope":{"kind":"workspace","root":"...","workspaces":1,"folders":1,"chats":0},"byte_totals":{"model_input":24504980,"model_output":0,...},"estimated_usd_micros":467440,"estimated_part_usd_micros":-161,"measured_part_usd_micros":467601,"usd_coverage":{"priced_events":131,"eligible_events":131,"not_applicable_events":1},...}}`. These are reference estimates, not billed spend.
- `tirion --prompt <...> --cd <dir> --format result-json --prompt-permission-mode fail-on-ask --timeout <sec> [--build-provider-profile <p>] [--build-base-model <m>] [-o <file>]` → single JSON object on stdout: `{"schema_version":1,"session_id":"sess_...","outcome":{"status":"completed"|"failed"|"timeout"|...},"exit_code":0,"exit_classification":"success","turn_ids":[...],"final_text":"...","stop_reason":"end_turn","tools":{"calls":25,"successes":21,"errors":4,"denials":0},"permissions":{"mode":"fail-on-ask","auto_approved":0,"denied":0},"usage":{"provider":"google","configured_model":"...","effective_model":"...","model_steps":19,"pricing_status":[...],"turn":{"input_tokens":892605,"output_tokens":9684,"cached_input_tokens":592149,"estimated_usd_micros":132091,"usd_origin":"local_estimate","priced_provider_calls":19,"provider_request_attempts":24,"failed_provider_requests":3}}}`. The `usage` object can be large (tens of KB); summarize it. CLI exit codes: `0` ok, `1` failure/permission, `75` transient provider retry, `143` timeout. Headless failures may print no JSON on stdout; stderr has diagnostics on some lines like `tirion: failed after 56s, ... RESOURCE_EXHAUSTED` (treat as transient/quota signals upstream, just return stderr).

## 1. `src/tirion.js`

Binding exports: `tirionBin`, `runHeadless`, `worktreeAdd`, `worktreeList`, `worktreeRemove`, `secretsScan`, `savings`. You may also export `TirionError`, `parseJsonLoose`, `summarizeUsage`, `redactEnv`-style helpers only if useful. Import `redact` from `./state.js` for any error text you surface. Import `FREE_LANE_ALLOWLIST` from `./config.js` for the lane guard.

### `tirionBin()`

Sync, returns the path to the Tirion executable: `process.env.TIRION_BIN` when set and non-empty; else on `win32` prefer `path.join(process.env.LOCALAPPDATA || '', 'Programs', 'tirion', 'tirion.exe')` when it exists on disk; else `'tirion'` (resolved from `PATH`). Never throws.

### Bin override for tests (important)

Every exported command accepts an optional final/option-field `bin` that may be either a string path **or** a tuple `[executable, ...fixedArgs]` (e.g. `[process.execPath, 'test/fixtures/fake-tirion.mjs']`). Production callers omit it and get `tirionBin()`. Tests use the tuple form to run the Node fixture without shell wrappers. Do not use `shell: true` anywhere.

### Internal process runner (not necessarily exported)

`spawn` with `shell: false`, `windowsHide: true`, `stdio: ['ignore', 'pipe', 'pipe']`. Collect stdout/stderr as UTF-8 with a byte cap (4 MiB each; truncate and set a `truncated` flag beyond the cap). Enforce a timeout (`timeoutMs`, default from caller; accept fractional `timeoutSec >= 0.05` for tests):

- On timeout, kill the **whole process tree**: on `win32` spawn `taskkill /PID <pid> /T /F` (`windowsHide: true`, stdio ignored, ignore errors) and also call `child.kill()` best-effort; on other platforms call `child.kill('SIGKILL')` (detached process group where practical). Set `timedOut: true`. Make sure the returned promise always settles promptly (e.g., a grace timer ~5s after the kill, then resolve with whatever was collected).
- Never reject merely because of a non-zero exit or timeout; resolve with `{ exitCode, signal, timedOut, stdout, stderr, durationMs, truncated, spawnError }`. Only a spawn failure (e.g. ENOENT) yields a `TirionError` (or `spawnError` — pick one and document it; other commands should return structured errors, not crash the shift).
- `env` option: default `process.env`; callers may pass an explicit env object. Never log, echo, or include env values in errors.

### `parseJsonLoose(text)` helper

Strips BOM, trims, parses JSON; if that fails, tries parsing from the first `{`/`[` to the last matching `}`/`]`. Throws `TirionError` with a short redacted message (never raw env/secrets, cap snippet length).

### Commands

Common options: `{ cwd, bin, timeoutMs = 30000 }`; `cwd` defaults to `process.cwd()`. All pass `--json`/`--format json` and `--no-progress` for secrets scan. On spawn failure / invalid JSON, return a **structured error** object (not a throw) for these five high-level commands, except programmer errors (bad arguments): e.g. `{ ok: false, error: '<redacted message>', ...emptyDefaults }`. Document the exact shape in your final report. Suggested returns:

- `worktreeAdd({ slug, branch, from, cwd, bin, timeoutMs })` — require non-empty `slug` (validate it is filesystem-safe: `^[A-Za-z0-9][A-Za-z0-9._-]*$`; throw `TirionError` otherwise). Args: `['worktree','add', slug]`, plus `['--branch', branch]` if provided, `['--from', from]` if provided, then `--json`. Return `{ ok: true, slug, status, branch, path, startCommit, error: null }` from `data.worktrees[0]` (`startCommit` ← `start_commit`; `path` normalized with `path.resolve`? Keep Tirion's path string as returned; just ensure it is a non-empty string). If status is not `'ready'` or `error` is set, still `ok: false` with `status`/`error` preserved.
- `worktreeList({ cwd, bin, timeoutMs })` — args `['worktree','list','--json']`. Return `{ ok: true, worktrees: [{ slug, branch, path, dirty, ahead, kept }] }` (`data` is an array; missing fields default `dirty: 0`, `ahead: 0`, `kept: true`).
- `worktreeRemove({ slug, cwd, bin, timeoutMs })` — validate slug; args `['worktree','remove', slug, '--json']`. Return `{ ok: true, slug, status, path, error: null }` from `data.worktrees[0]`; if `error` set or status not `'removed'`, `ok: false`.
- `secretsScan({ target = '.', cwd, untracked = false, noExamples = false, bin, timeoutMs })` — args `['secrets','scan', target, '--format','json','--no-progress']` plus `'--untracked'` when true and `'--no-examples'` when true. Return `{ ok: true, outcome, complete, scannedFiles, processedFiles, selectedFiles, incompleteFiles, findings: [{ path, line, column, ruleId, name, provider, origin }], omittedFindings }`. `column` ← `unicode_column` (fallback `byte_column`); `line` numeric or null. Never include secret values (findings don't have them); do not include byte offsets. `ok: false` on spawn/parse failure (with `findings: []`, `complete: false`, `outcome: 'error'`).
- `savings({ cwd, scope = 'workspace', bin, timeoutMs })` — validate `scope` is `'workspace'` or `'all'`; args `['savings','--scope', scope, '--json']`. Return `{ ok: true, estimatedUsd, estimatedUsdMicros, measuredPartUsdMicros, inputBytes, pricedEvents, eligibleEvents, scope: data.scope ?? null }` (`estimatedUsd = estimated_usd_micros / 1e6`; `inputBytes = data.byte_totals?.model_input ?? 0`; counts from `data.usd_coverage`). `ok: false` on failure (`estimatedUsd: 0`).

### `runHeadless({ prompt, promptFile, cwd, timeoutSec = 300, profile, model, access = 'workspace', permissionMode = 'fail-on-ask', resume, outputPath, extraArgs = [], env, bin })`

- Exactly one of non-empty `prompt` or `promptFile` is required (throw `TirionError` otherwise). `cwd` is required (non-empty; resolve to absolute). `timeoutSec` must be a finite number `>= 0.05`.
- **Free-lane guard (defense in depth):** if `profile` or `model` is provided, both must be provided and the pair must appear in `FREE_LANE_ALLOWLIST` from `./config.js`; otherwise throw `TirionError` naming paid/non-allowlisted lanes as forbidden. Never pass a `fortytwo` profile.
- **Network guard:** `extraArgs` must be an array of strings; throw `TirionError` if any arg equals or starts with `--allow-network` (covers `--allow-network`, `--allow-network=...`), or is `--yes`, `--yolo`, or `--dangerously-*`. `runHeadless` itself must never add `--allow-network`.
- Arg order: `['--prompt', promptFile ? '@' + path : prompt, '--cd', resolvedCwd, '--access', access, '--format', 'result-json', '--prompt-permission-mode', permissionMode, '--timeout', String(timeoutSec)]`, then `['--build-provider-profile', profile, '--build-base-model', model]` if given, then `['--resume', resume]` if given, then `['-o', outputPath]` if given, then `extraArgs`. Validate `access` is one of `manual`, `workspace`, `auto`, `full`; `permissionMode` one of `allow-and-record`, `fail-on-ask`. `promptFile` gets `@`-prefixed transparently (callers pass a path, not `@path`; if it already begins with `@`, don't double it).
- Timeout: kill tree after `timeoutSec * 1000` ms. Return a structured result (never throw for process exit codes):
  ```js
  {
    ok: boolean,              // exitCode === 0 && !timedOut && parsed JSON has outcome.status === 'completed' (if no JSON parsed, ok = false when timedOut, else exitCode === 0 && !spawnError? — see note)
    exitCode: number | null,  // null when timed out / spawn failed
    timedOut: boolean,
    durationMs: number,
    sessionId: string | null,           // parsed.session_id
    outcome: string | null,             // parsed.outcome.status
    exitClassification: string | null,
    finalText: string,                  // parsed.final_text ?? ''
    stopReason: string | null,
    tools: parsed?.tools ?? null,
    permissions: parsed?.permissions ?? null,
    usage: summarizedUsage | null,
    parsed: object | null,              // full parsed result-json object (may be large)
    stdout: string,                     // capped
    stderr: string,                     // capped
    truncated: boolean,
    error: string | null                // redacted short diagnostic: spawn error or parse failure; never raw env
  }
  ```
  Define `ok` precisely as `!timedOut && exitCode === 0 && (parsed ? parsed.outcome?.status === 'completed' : false)` — i.e. no parsed JSON means not ok (the orchestrator should treat it as failed/transient based on stderr). Note exit `75` should still populate `parsed`/`finalText` if JSON exists; set `ok: false`. Exit `143` is a timeout; if the process exits 143 on its own without our timeout firing, `timedOut` may stay false but `ok` is false; also set a field or doc note for callers.
- `summarizeUsage(usage)` (exported helper, also used in result): return `{ provider, model, configuredModel, inputTokens, outputTokens, cachedInputTokens, referenceCostUsd, referenceCostUsdMicros, usdOrigin, pricedProviderCalls, providerRequestAttempts, modelSteps }` from `usage.turn` / top-level fields, with `null` when missing and `referenceCostUsd = referenceCostUsdMicros == null ? null : referenceCostUsdMicros / 1e6`. These are reference list-price estimates only (free lanes bill $0); name them accordingly and never call them billed spend.
- Never pass `env` values through redaction? Returned stdout/stderr may contain target file content (not env); error strings must be built from redacted stderr.

## 2. `src/sonar.js`

Binding exports: `createSonarClient`, `fetchAllIssues`. You may also export `SonarError`.

`createSonarClient({ hostUrl = 'https://sonarcloud.io', organization, projectKey, token, fetchImpl = globalThis.fetch, maxRetries = 2, retryDelayMs = 300, sleep = (ms) => new Promise(r => setTimeout(r, ms)) } = {})`

- Require non-empty `organization` and `projectKey` (throw `SonarError` if missing). `hostUrl` must be a valid `http:`/`https:` URL; strip trailing slashes. `token` defaults to `process.env.SONAR_TOKEN`; **never read `.env` files**. Keep the token in a closure only — never expose it as an enumerable property on the client, never include it in return values, errors, or logs.
- `available` = `typeof token === 'string' && token.trim().length > 0`. Returned client surface:
  - `available` (boolean), `hostUrl`, `organization`, `projectKey` (all non-secret), maybe `dashboardUrl` base.
  - `fetchAllIssues(params)` → delegates to `fetchAllIssues(client, params)`.
  - `getGateStatus(params)` → reads `/api/qualitygates/project_status`.
- **Missing token:** no network calls at all. `fetchAllIssues` returns `{ available: false, ok: false, issues: [], total: 0, reason: 'missing_token' }`. `getGateStatus` returns `{ available: false, ok: false, gate: 'NOT_AVAILABLE', status: 'NOT_AVAILABLE', conditions: [], url: null, reason: 'missing_token' }`. Guard against `fetchImpl` being called (tests assert zero calls).

### HTTP

- Build URL with `new URL(pathname, hostUrl)` + `URLSearchParams` (`encodeURIComponent` handled). Path `/api/issues/search` and `/api/qualitygates/project_status`. Header `Authorization: Basic ` + `Buffer.from(token.trim() + ':').toString('base64')`, `Accept: application/json`. Use `fetchImpl(url, { headers, signal })` with an `AbortSignal.timeout(ms)` (injectable `requestTimeoutMs` default 20000; handle fetchImpl that ignores signal).
- Retry on network errors and HTTP 429 / 500 / 502 / 503 / 504 up to `maxRetries` retries (total attempts = maxRetries + 1; default 2 retries) using `sleep(retryDelayMs * attempt)` (injected sleep so tests stay fast). Give up on 4xx other than 429.
- Error messages: include method/path, HTTP status or error code only; run any upstream text through `redact` from `./state.js`. Never include the token, the Authorization header, or a URL with credentials.

### `fetchAllIssues(client, { pullRequest, branch, resolved = false, pageSize = 100, maxPages = 100 } = {})`

- Validate `client` is a client from `createSonarClient` (or has the required shape); throw `TypeError`/`SonarError` clearly otherwise.
- Params: `componentKeys=<projectKey>`, `organization=<organization>`, `resolved=<true|false>`, `ps=<pageSize>` (clamp 1..500), `p=<page>` starting at 1. Add `pullRequest=<pullRequest>` when given, else `branch=<branch>` when given. If both given, `pullRequest` wins.
- Parse `{ issues, paging: { pageIndex, pageSize, total }, components? }`. Normalize each issue: `{ key, rule, severity, type, status, component, project, line: issue.line ?? null, message, creationDate, effort, debt, tags, resolution: issue.resolution ?? null, author: issue.author ?? null, assignee: issue.assignee ?? null }` (missing → null/[]). Keep `raw` out (message can be long enough).
- Paginate until collected `>= total` or a page returns fewer than requested `pageSize` / fewer than expected, with a hard stop at `maxPages`. Deduplicate by `key` just in case a page repeats. Return `{ available: true, ok: true, issues, total, pagesFetched, truncated: collected < total ? boolean : false }` (truncated only when `maxPages` stopped early).
- On request failure after retries: return `{ available: true, ok: false, issues: [], total: 0, pagesFetched: 0, truncated: false, error: '<redacted message>' }` — never throw. Log nothing (caller logs).

### `client.getGateStatus({ pullRequest, branch } = {})`

- GET `/api/qualitygates/project_status` with `projectKey`, `organization`, plus `pullRequest` or `branch` when given.
- Parse `projectStatus: { status, conditions: [{ metricKey, comparator, errorThreshold, actualValue, periodIndex?, status, ignored? }], ignoredConditions, period? }`. Return:
  `{ available: true, ok: true, gate: status, status, conditions: normalized, ignoredConditions: !!ignoredConditions, url: <hostUrl>/dashboard?id=<projectKey> (+ '&pullRequest=' + encodeURIComponent(pullRequest) or '&branch=' + ...) }`.
  Gate values pass through (`OK`, `ERROR`, `WARN`, `NONE`). On request failure after retries: `{ available: true, ok: false, gate: 'NOT_AVAILABLE', status: 'NOT_AVAILABLE', conditions: [], url, error: '<redacted>' }`.
- Add `fetchGateStatus`? Not required — keep the surface minimal: `createSonarClient` returns `{ available, hostUrl, organization, projectKey, dashboardUrl, fetchAllIssues, getGateStatus }`.

## 3. Tests

`node:test` + `node:assert/strict`; temp dirs via `fs.mkdtemp(path.join(os.tmpdir(), 'gs-...'))`, cleaned up in `finally`. Keep the whole suite fast (target < 15s added; the existing suite takes ~10s). Never set real token values; use obvious dummies (`test-token-not-real`). Never make real network or real Tirion calls.

### `test/tirion.test.js`

Create `test/fixtures/fake-tirion.mjs`: a Node script that inspects `process.argv.slice(2)` and prints fixture JSON matching §0, with behavior switches via env (`FAKE_TIRION_MODE`):
- default: dispatch on command (`worktree add|list|remove`, `secrets scan`, `savings`) and emit the observed shapes above (include a real-looking fake finding location; no real secrets);
- `echo-args`: print `{"args":[...]}`;
- `ok`: for headless `--prompt`, print a BOM + result-json fixture with `session_id`, `outcome.status: 'completed'`, `final_text: 'done'`, `usage.turn` fields and top-level `usage.provider`/`effective_model`/`model_steps`, exit 0;
- `exit75`: print result-json with `outcome.status: 'failed'`, exit 75; `fail`: print `{"outcome":{"status":"failed"}}` and exit 1; `badjson`: print `not json` exit 0; `stderr-only`: write `quota` text to stderr and exit 75 with empty stdout;
- `sleep`: stay alive 30s (for timeout test);
- `tree`: spawn a long-lived child `process.execPath -e "setInterval(()=>{}, 1000)"`, write the child pid to the path in `process.env.FAKE_PID_FILE`, then stay alive 30s (for tree-kill test; read env from the child's inherited env — note this means the runner must forward `env` you pass; tests pass `env: { ...process.env, FAKE_TIRION_MODE: 'tree', FAKE_PID_FILE: pidFile }`).

Pass `bin: [process.execPath, fixturePath]` to every command in tests.

Cover:
- `tirionBin()` returns `TIRION_BIN` when set (set/restore env safely) and a non-empty default otherwise.
- `worktreeAdd` builds the right argv (`--branch`, `--from`, `--json`), parses and normalizes (`status`, `branch`, `path`, `startCommit`, `error`), rejects invalid slug with `TirionError`; error path returns `{ ok:false }`.
- `worktreeList` returns normalized array; empty list works.
- `worktreeRemove` returns removed status; a non-removed/error response yields `ok:false`.
- `secretsScan` parses findings to `{ path, line, column, ruleId, name, provider, origin }` (no secret values / byte offsets), passes `--format json --no-progress`, adds `--untracked`/`--no-examples` when requested.
- `savings` maps micros → USD and coverage counts, validates scope.
- `runHeadless`:
  - arg-building via `echo-args` mode (checks `--format result-json`, `--prompt-permission-mode fail-on-ask`, `--timeout`, `--cd` absolute, `--build-provider-profile`, `--build-base-model`, `@promptFile`, `--resume`, `-o`);
  - `ok` mode parses BOM-prefixed result-json: `ok:true`, `sessionId`, `finalText`, `usage.provider/model/referenceCostUsd` (e.g. 0.05 from 50000 micros), `parsed` present, `stdout`/`stderr` capped strings;
  - `exit75`, `fail`, `badjson`, `stderr-only` → `ok:false` with right `exitCode`/`error` and no throw;
  - rejects `--allow-network` (both exact and `=host`), `--yes`, `--yolo`, `--dangerously-*` in `extraArgs` with `TirionError`; rejects `fortytwo` profile; rejects non-allowlisted pair; allows an allowlisted pair;
  - timeout: `sleep` mode with `timeoutSec: 0.5` resolves in well under 10s with `timedOut:true`, `ok:false`;
  - tree kill: `tree` mode with `timeoutSec: 0.8`, wait until pid file appears (poll ≤ 5s), after result resolves assert the child pid is gone (poll until `process.kill(pid, 0)` throws ESRCH, ≤ 3s) — guard test with cleanup that kills the pid if still alive. On Windows this exercises `taskkill /T /F`.
  - non-allowlisted `profile`/`model` guard and `prompt`/`promptFile` validation.
  - `promptFile` path handling: accept a relative path resolved against cwd? Specify: pass through as given with `@` prefix (resolve to absolute against `cwd` so Tirion's `--cd` doesn't change resolution — i.e. `path.resolve(cwd, promptFile)`), and if it already starts with `@`, resolve the remainder.

### `test/sonar.test.js`

Use a fake `fetchImpl` recording calls (URL, headers). Cover:
- missing token (`token: ''` and `delete process.env.SONAR_TOKEN` variant): `client.available === false`; `fetchAllIssues` and `getGateStatus` return `available:false` shapes; fake fetch never called; `dashboardUrl` still set.
- constructor validation: missing `organization`/`projectKey` throws `SonarError`; invalid `hostUrl` throws.
- pagination: 250 issues across 3 pages (ps=100) → exactly 3 calls, `p=1,2,3`, 250 normalized issues in order, `total:250`, `truncated:false`, `ok:true`; auth header is `Basic ` + base64(`test-token-not-real:`); `componentKeys`/`organization`/`resolved=false` present; `branch` param only when no `pullRequest`; `pullRequest` preferred when both given; dedupe repeated keys; `maxPages` cutoff sets `truncated:true`.
- gate status: `OK` parsed with conditions normalized and `url` includes `dashboard?id=...`; `pullRequest`/`branch` appended to URL and query; `ERROR` passes through.
- failures: 403 → no retry, `{ ok:false, error }` mentions 403 and NOT the token; 503 → retried (`maxRetries + 1` attempts, injected `sleep` called), then success or `ok:false`; 429 retry works; fetch throwing a network error → `ok:false` with `error`, never throws raw.
- token never appears in any returned object (`JSON.stringify(result).includes('test-token-not-real') === false`).

## Report back

- Files changed and full exported surface of `src/tirion.js` and `src/sonar.js` (including structured error/return shapes you chose).
- Exact `node --test test/` summary (tests/pass/fail, duration).
- Any ambiguity resolved.
- Explicit confirmation: did not commit; only touched the allowed files.

Stop after M2. Do not start M3.
