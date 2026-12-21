Build **M5 only**: `src/surgeon.js` + `test/surgeon.test.js` (+ tiny fixture if needed). Read `ARCHITECTURE.md` §3.5, §4.3, `src/tirion.js` (`runHeadless`, `FREE_LANE_ALLOWLIST` via `config.js`), `src/state.js` (`redact`). Inspect `@future-agi/omega-core` `CommandSubagentRunner` constructor/options in node_modules before importing any recipe symbol.

Allowed files: `src/surgeon.js`, `test/surgeon.test.js`, optional `test/fixtures/fake-omega-runner.mjs`. Do not edit other src/test files. Do not commit. Do not use network. Run `node --test test/surgeon.test.js` while working and `node --test test/` at the end. If `test/tirion.test.js` timeout flakes, rerun once; do not edit it.

Native ESM, Node >= 22.18, built-ins + omega-core + `./tirion.js` `./state.js` `./config.js`. No suppression comments. No empty catch.

## Exports

`SurgeonError`, `buildFixPrompt`, `parseResultJson`, `chooseLane`, `fixItem`.

Inject Omega via `runnerFactory` so tests never spawn a real Tirion by default.

## 1. `buildFixPrompt({ item, check, conventions = '' })`

String. Must include: item id, `file:line`, kind, exact silencer/raw, check command, exit code, redacted error excerpt (`redact(check.stderr || check.output || check.summary || '')`, cap ~2k), optional target `AGENTS.md` conventions, and hard constraints:
- fix the root cause; do not re-add or add any suppression
- no `as any`, no `@ts-ignore`/`nocheck`/`expect-error`, no `.skip`/`.only`, no config weakening
- no dependency changes, no network, no unrelated files
- run the check command before finishing
Throw `SurgeonError` if item/file/kind missing.

## 2. `parseResultJson(text)`

Use `parseJsonLoose` from `./tirion.js` when possible. Return `{ sessionId, outcome, exitCode, exitClassification, finalText, usage, parsed }` from result-json shape (`session_id`, `outcome.status`, `exit_code`, `final_text`, `usage`). Invalid/empty → `{ sessionId: null, outcome: null, ... }` without throwing.

## 3. `chooseLane({ modelLanes, cooldowns = {}, now = Date.now() })`

`modelLanes` is the config array `{ name, profile, model }`. Reject any lane not in `FREE_LANE_ALLOWLIST` (never return fortytwo/paid). Return first lane whose cooldown expiry `cooldowns[name]` is missing or `<= now`. If all cooling, return `{ lane: null, waitUntil: minExpiry, reason: 'all_lanes_cooling' }`. Else `{ lane, waitUntil: null, reason: null }`.

Quota signatures (case-insensitive) for callers: `429`, `quota`, `RESOURCE_EXHAUSTED`, `rate limit`.

## 4. `fixItem({ item, worktree, check, config, store = null, runner = null, sleep = (ms)=>new Promise(r=>setTimeout(r,ms)), now = Date.now(), conventions = '' } = {})`

`config.modelLanes` + `config.limits.maxAttemptsPerItem` (default 2) + `config.limits.tirionTimeoutSec` (default 300).

Build prompt via `buildFixPrompt`. Resolve worktree path from `worktree.path` or string.

Default runner if none: wrap Omega `CommandSubagentRunner` with `inheritEnv: false` and explicit env allowlist only: `LOCALAPPDATA`, `APPDATA`, `USERPROFILE`, `SYSTEMROOT`, `TIRION_SETTINGS_PATH`, `PATH`, `PATHEXT`, `COMSPEC`, `HOME`, `TEMP`, `TMP`, plus provider key names if already set (`GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`) — copy names that exist, never log values. Tests inject `runner` and must not require Omega to succeed.

Each attempt: `chooseLane` → if none, return `{ ok:false, status:'QUOTA_PAUSED', waitUntil, attempts }`. Invoke runner with args equivalent to:
`tirion --prompt <prompt> --cd <worktree> --format result-json --prompt-permission-mode fail-on-ask --timeout <tirionTimeoutSec> --build-provider-profile <profile> --build-base-model <model>`
Never pass `--allow-network`. `runner` signature for tests: `async ({ prompt, cwd, profile, model, timeoutSec, extraArgs }) => ({ exitCode, timedOut, stdout, stderr, sessionId, parsed })`.

Exit handling (max 2 attempts):
- `0` + parsed completed → `{ ok:true, status:'FIXED_PENDING_GATE', sessionId, usage, lane, attempts, prompt }`
- `75` → retry **same** lane after short backoff (`sleep`); count as attempt
- `143` or timedOut → one retry same or next lane
- `1` / failure → retry once on **next** free lane, then `{ ok:false, status:'DEAD_LETTER', reason }`
- quota/429/RESOURCE_EXHAUSTED/rate limit in stderr/stdout/error → mark that lane cooldown (now+15min unless retry-after parsed) and try next lane without burning the item attempt budget beyond max 2 runner calls

If `store` and item is `PROVEN_FAILING`/`STRIPPED`, transition to `FIXING` before first run and to `FIXED_PENDING_GATE` or `DEAD_LETTER` after. Persist session id + usage in transition data. Never print secrets.

## Tests (`test/surgeon.test.js`)

- `buildFixPrompt` includes file:line, constraints, redacts a fake `ghp_` token in check stderr.
- `chooseLane` picks first allowlisted; skips cooling; all cooling → waitUntil; rejects fortytwo if injected in the list.
- `parseResultJson` reads a mini result-json fixture string.
- `fixItem` with mock runner: success on first call records sessionId; exit 75 then 0 retries same profile/model; exit 1 then 0 switches lane; two failures → DEAD_LETTER; quota text → next lane / QUOTA_PAUSED if all cooling.
- Paid profile never passed to runner even if config is poisoned (runner records calls).
- No real `tirion.exe` spawn in these tests.

Stop after M5. Report test counts. Do not commit.
