Read `AGENTS.md` and `ARCHITECTURE.md` (§3.1, §3.3, §3.4, §3.5, §9) first. This session implements **M1 only**: `src/config.js` and `src/state.js` plus their `node:test` tests. Do not start M2. The test command in this environment is **`node --test test/`** (`npm test` is denied under fail-on-ask). Do not edit existing config files, the smoke test, or anything outside `src/config.js`, `src/state.js`, `test/config.test.js`, `test/state.test.js`. Do not install anything, do not use the network, and **do not commit** — the orchestrator reviews and commits.

Use native ESM, Node >= 22.18, built-ins only (`node:fs`, `node:fs/promises`, `node:path`, `node:crypto`, `node:test`, `node:assert/strict`). No TypeScript, no `as any`, no suppression comments, no `.skip`.

## 1. `src/config.js`

Exports (binding): `DEFAULTS`, `ConfigError`, `loadConfig({ cwd = process.cwd(), overrides = {} } = {})`. You may also export `FREE_LANE_ALLOWLIST` and helper functions if useful.

`DEFAULTS` must be a deeply frozen object matching `ARCHITECTURE.md` §3.3 exactly (target, shift, lanes, limits, modelLanes, sonar, guard, report). `loadConfig` returns a fresh mutable deep copy with these behaviors:

- Files: start from `DEFAULTS`; if `GRAVESHIFT_CONFIG` is set, load that JSON file (missing/unreadable file → `ConfigError`); else load `<cwd>/graveshift.config.json` if present (missing → keep defaults). Then merge `<cwd>/graveshift.config.local.json` if present. Then apply env overrides, then the `overrides` argument. Never read `.env*` or any secret value; only the documented env vars below.
- Merge rule: top-level keys merge, and for the plain-object config sections (`target`, `shift`, `lanes`, `limits`, `sonar`, `guard`, `report`) merge their own keys one level (so `{ limits: { maxDraftPrs: 3 } }` keeps the other limits). Arrays (`modelLanes`, `guard.protectedPaths`) and scalars are replaced. Validation runs on the final merged result only.
- Env overrides: `GRAVESHIFT_TARGET_DIR` replaces `target.dir`; `GRAVESHIFT_MODE` (`live` or `demo`, default `live`) sets resolved `config.mode`. Allow optional `"mode": "live" | "demo"` in config files/overrides too, default `"live"`. Do not add `mode` to `DEFAULTS` if that conflicts with the exact §3.3 shape — a default of `"live"` applied in the returned object is fine.
- Validation (`throw new ConfigError(message)` with a clear, secret-free message):
  - Top-level keys must be from `target, shift, lanes, limits, modelLanes, sonar, guard, report, mode`; unknown top-level keys rejected. Required sections present and objects where expected. Unknown keys inside `target`, `shift`, `lanes`, `limits`, `sonar`, `guard`, `report` are rejected too.
  - `target.baseBranch` non-empty string; `target.dir` non-empty string resolved with `path.resolve(cwd, dir)` into an absolute `target.dir` in the returned config.
  - `shift`: `hours` and `minHours` finite > 0 with `hours >= minHours`; `heartbeatMinutes` finite >= 1; `idPrefix` non-empty string.
  - `lanes`: each of `A`, `B`, `C` boolean.
  - `limits`: `maxConcurrentWriters`, `maxAttemptsPerItem` integers >= 1; `maxDraftPrs` integer >= 0; `tirionTimeoutSec`, `checkTimeoutSec` integers >= 30; `maxShiftCostUsd` finite number >= 0 **and <= 0.05**.
  - `modelLanes`: non-empty array; each entry an object with non-empty strings `name`, `profile`, `model`, unique `name`. **Free-lane guard:** the `profile` + `model` pair must be one of exactly these four allowed pairs and nothing else:
    1. `google` / `gemini-3.5-flash`
    2. `google` / `gemini-3.5-flash-lite`
    3. `openrouter` / `nvidia/nemotron-3.5-lightning:free`
    4. `groq` / `openai/gpt-oss-120b`
    Reject `fortytwo` and every other profile/model with a message that says paid/non-allowlisted lanes are forbidden. Reject bare strings as lane entries.
  - `sonar`: `hostUrl` valid `http(s)` URL (strip trailing slash in the returned config); `organization` and `projectKey` non-empty strings.
  - `guard.protectedPaths`: non-empty array of non-empty strings.
  - `report.title`: non-empty string.
  - `mode`: `live` or `demo`.
- `overrides` is optional and may itself contain `mode`.

## 2. `src/state.js`

Exports (binding): `TRANSITIONS`, `ShiftStore`, `atomicWriteJson`, `redact`, `appendJsonl`. You may also export `StateError`, `TransitionError`, `LockError`, `redactWithCount`, `canonicalJson`, `sha256Hex`, `readJsonl` as useful helpers.

### Transitions

`TRANSITIONS` is a frozen map of state → frozen array of allowed next states (all states present as keys):

- `QUEUED` → `KEPT_JUSTIFIED`, `PARKED_NEEDS_USER`, `STRIPPED`
- `STRIPPED` → `PROVEN_CLEAN`, `PROVEN_FAILING`, `SONAR_PROVING`, `PARKED_NEEDS_USER`
- `SONAR_PROVING` → `PROVEN_CLEAN`, `PROVEN_FAILING`, `PARKED_NEEDS_USER`
- `PROVEN_CLEAN` → (none)
- `PROVEN_FAILING` → `FIXING`, `DEAD_LETTER`
- `FIXING` → `GATED`, `RESTORED_NEEDS_USER`, `DEAD_LETTER`, `PARKED_NEEDS_USER`
- `GATED` → `PR_OPENED`, `RESTORED_NEEDS_USER`, `DEAD_LETTER`
- `PR_OPENED`, `KEPT_JUSTIFIED`, `PARKED_NEEDS_USER`, `RESTORED_NEEDS_USER`, `DEAD_LETTER` → (none)

### Atomic persistence

- `atomicWriteJson(filePath, value)`: `fs.mkdir(dirname, { recursive: true })`; serialize `JSON.stringify(value, null, 2) + '\n'`; write to a temp file in the **same directory** named `<basename>.tmp-<pid>-<counter>`; `fsync` the file handle before closing; `fs.rename` over the target; best-effort `fsync` of the directory (ignore unsupported-dir-fsync errors such as `EPERM`/`EISDIR`/`EBADF` held open with `fs.open(dir, 'r')` and closed in `finally`); on any failure clean up the temp file best-effort and rethrow. Never leave a partially written target.
- `appendJsonl(filePath, value)`: ensure parent dir, append `JSON.stringify(value) + '\n'` (open with `'a'`, write, `fsync`, close). Serialize appends through a module-level per-path promise chain so two concurrent `appendJsonl` calls in the same process never interleave.
- `ShiftStore` must be safe when methods are called from two instances on the same directory (lock files are the source of truth).

### Redaction

- `redact(value, options = {})` returns a deep-redacted copy (never mutates input; handles strings, arrays, plain objects; non-strings returned as-is; object keys are preserved).
- `redactWithCount(value, options = {})` returns `{ value, redactions }` where `redactions` is the number of replacements.
- Always replace: exact non-empty values of `process.env` variables named `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `SONAR_TOKEN`, `GITHUB_TOKEN`, `GH_TOKEN` if present (never log the values; do not read `.env` files); Google keys (`AIza...`), `sk-...` keys, `gsk_...`, GitHub tokens (`ghp_`, `gho_`, `ghu_`, `ghs_`, `ghr_`, `github_pat_`), Slack tokens (`xox[baprs]-...`), AWS access key ids (`AKIA...`), JWT-style three-part tokens (`eyJ...`), `Authorization: Bearer <token>` values, any `Bearer <long-token>` value, and URL userinfo credentials (`https://user:pass@host` → `https://[REDACTED]@host`). Replacement string is `[REDACTED]`. `options.secrets` may be an array of extra literal strings to replace.
- `appendEvent` must redact the whole event payload via `redactWithCount` and store the resulting replacement count in the top-level `redactions` field.

### `ShiftStore`

- `static async open({ stateDir, runsDir, shiftId, fresh = false, now = () => new Date().toISOString() } = {})`: require non-empty `shiftId`. Defaults `stateDir = path.resolve(process.cwd(), 'state')`, `runsDir = path.resolve(process.cwd(), 'runs')`. Ensure `stateDir`, `runsDir`, and `stateDir/receipts` exist. State file is `stateDir/shift-state.json`; events file is `runsDir/<shiftId>.jsonl`; receipts are `stateDir/receipts/<itemId>.json`; inbox is `stateDir/approval-inbox.jsonl`; quota is `stateDir/quota.json`.
  - If the state file exists and `fresh` is false: load it, validate `schemaVersion === 1` and matching `shiftId` (else `StateError`), and expose it.
  - Otherwise build a fresh state with `schemaVersion: 1`, `shiftId`, `phase: 'RUNNING'`, `target: { dir: null, repo: null, baseSha: null }`, `startedAt: now()`, `updatedAt: now()`, `endedAt: null`, `items: {}`, zeroed `counters` (`queued, autopsied, deadRemoved, fixed, prs, parked, deadLetter`), `locks: { files: {}, git: null }`, `budget: { spentUsd: 0, maxUsd: 0 }`. `open` does not need to write the fresh state to disk until `save()`/`addItem()`/`transition()`.
  - Expose `store.state` (the current state object), `store.shiftId`, `store.stateDir`, `store.runsDir`, `store.eventsPath`, and a `now()` helper or property for tests. `fresh: true` with an existing file must not read the old state.
- `async save()`: set `state.updatedAt = now()`; `atomicWriteJson(stateFile, state)`; return state. Compute the next object and only assign to in-memory `this.state` after the write resolves where practical.
- `async addItem(item)`: require unique non-empty `id`; fill schema defaults from §3.4 (`status: 'QUEUED'`, `attempts: 0`, `worktree: null`, `branch: null`, `check: { cmd: null, exitCode: null, summary: null }`, `classify: null`, `tirion: { sessionId: null, profile: null, model: null, usage: null, exitCode: null }`, `receipt: { sha256: null, path: null }`, `pr: { number: null, url: null }`, `justification: null`, `reason: null`, timestamps); copy caller-provided fields (`lane`, `file`, `line`, `kind`, `raw`, `risk`, optional others) without letting caller override an initial status other than `QUEUED`; increment `counters.queued`; persist atomically, then append an `item.transition` event `{ itemId, from: null, to: 'QUEUED', step: 'scout', data: { file, line, kind, risk } }`; return the item. Add helpers `getItem(id)`, `listItems()`.
- `async transition(itemId, to, { step = null, attempt = null, data = {} } = {})`: unknown item or edge not in `TRANSITIONS` → throw `StateError` (or subclass) **without mutating state**. Compute the next state, update item `status`/`updatedAt`, increment counters: entering `PROVEN_CLEAN` → `autopsied+1`, `deadRemoved+1`; entering `PROVEN_FAILING` → `autopsied+1`; entering `PR_OPENED` → `fixed+1`, `prs+1`; entering `PARKED_NEEDS_USER` or `RESTORED_NEEDS_USER` → `parked+1`; entering `DEAD_LETTER` → `deadLetter+1`; persist via `atomicWriteJson`, then assign in-memory state, then append an `item.transition` event with `{ itemId, from, to, step, attempt, data }`; return the updated item. If the state write fails, in-memory state and counters must be unchanged.
- `async appendEvent(event, fields = {})`: event must be a non-empty string; build `{ ts: now(), shiftId, event, ...fields }`, redact with count, set `redactions` last, append via `appendJsonl` to the events file, return the redacted event.
- `async acquireFileLock(file, owner)` / `async releaseFileLock(file, owner)` / `async acquireGitLock(owner)` / `async releaseGitLock(owner)`: lock files live in `stateDir` (`state/file-<first 16 hex of sha256(file)>.lock` for files; `state/git.lock` for git), created exclusively with `fs.open(path, 'wx')` containing JSON `{ kind, file, owner, pid: process.pid, acquiredAt }` and fsynced. If the lock already exists throw `LockError`. Acquiring mirrors the holder into `state.locks.files[file]` / `state.locks.git` and saves state atomically (if save fails, unlink the lock file and throw). Releasing requires a non-empty `owner` matching the lock holder (else `LockError`), removes the lock file, clears the state mirror, saves, and is idempotent only for the same owner semantics you document (double-release by same owner after already released throws `LockError`). Support independent locks for different files. Locks from the two store instances in the same process must exclude each other.
- `async writeReceipt(receipt)`: require `receipt.itemId` matching an existing item; compute `receiptSha256 = sha256Hex(canonicalJson(object without receiptSha256))` yourself, set it on the receipt, preserve or fill `createdAt`; write atomically to `stateDir/receipts/<itemId>.json`; update that item’s `receipt = { sha256, path: 'state/receipts/<itemId>.json' }` and save; return `{ receipt, sha256, path }`. `canonicalJson(value)` must produce deterministic JSON with object keys sorted recursively and no insignificant whitespace; arrays keep order.
- `async addInboxEntry(entry)`: require `itemId` and a `reason` from `needs_secret, undeclared_env, auth_crypto, protected_path, anti_cheat_blocked, sonar_gate_failed, pr_cap_reached, test_needs_env, tirion_failed, sonar_proof_unavailable`; redact `snippetRedacted` with `redact`; fill `id` deterministically if absent (e.g. `inbox-<itemId>-<n>` counting existing lines for that item), `status: 'OPEN'`, `createdAt: now()`, `resolvedAt: null`; append to the inbox JSONL and return the stored entry.
- `async setQuota(lane, patch = {})`: read `stateDir/quota.json` if present else `{ schemaVersion: 1, lanes: {} }`; merge `patch` into the lane record with defaults `{ attempts: 0, successes: 0, failures: 0, lastRateLimitAt: null, cooldownUntil: null, exhaustedUntil: null }`; atomically write quota; return the whole quota object. Add a `getQuota()` helper.

## 3. Tests (`test/config.test.js`, `test/state.test.js`)

Use `node:test` and `node:assert/strict`, temp dirs via `fs.mkdtemp(path.join(os.tmpdir(), 'gs-...'))`, and always clean them up. Use `node --test test/` to run everything; the whole suite must stay under ~30s. Cover at least:

- config: committed config loads cleanly with all 4 model lanes in order and resolved absolute target dir; `.env` garbage ignored; local-override file merges; env `GRAVESHIFT_TARGET_DIR` and `GRAVESHIFT_MODE` overrides; explicit `overrides` partial section merge; rejects `fortytwo` lane, rejects non-allowlisted model (e.g. `google/gemini-4-carbon`), rejects string lane entries, rejects `maxShiftCostUsd: 0.06`, bad `hours/minHours`, unknown top-level key, invalid `mode`, malformed JSON; `DEFAULTS` is frozen; error messages do not include any API key value from `process.env`.
- state: `TRANSITIONS` rejects invalid edges (e.g. `QUEUED`→`PR_OPENED`, `PROVEN_CLEAN`→`STRIPPED`) without mutating state; full happy-path transition sequence through `PR_OPENED` updates counters once; `addItem` defaults and queued counter; `save`/reopen round-trip; `fresh` reopen and mismatched `shiftId` error; events JSONL is written, redacted (inject fake `AIza...`, `sk-...`, `Bearer ...`, URL credentials into event data and assert replacement + `redactions > 0`), and `redact` does not mutate input; `redact` handles env secret values (set a temp env var like `GEMINI_API_KEY` to a dummy value, call redact, then restore); lock exclusion between two `ShiftStore` instances, independent file locks, wrong-owner release fails, release then reacquire works, git lock works; `writeReceipt` writes file with deterministic hash and updates item, recomputing from canonical JSON matches; `addInboxEntry` defaults + snippet redaction + deterministic ids; `setQuota` merge; atomic-write robustness: leftover `.tmp-*` file ignored by reopen, and a **hard-kill test** that spawns a child Node process (`child_process.spawn` with `process.execPath`) importing `./src/state.js` and calling `atomicWriteJson` in a loop with evolving valid payloads while the parent kills it after the file first appears, then asserts the target file still parses as valid JSON and has a complete payload. Use a timeout guard so the test cannot hang >10s.

## Report back

- Files changed and exported names for each module
- Exact `node --test test/` summary (tests/pass/fail counts)
- Any spec decision or ambiguity you resolved
- Explicit confirmation that you did not commit and did not touch files outside the four listed

Stop after M1. Do not start M2.
