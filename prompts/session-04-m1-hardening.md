Read `AGENTS.md` and `ARCHITECTURE.md` §3.1, §3.3, §3.4, §3.5 first. This is a **small hardening pass on M1 only**. Only touch `src/config.js`, `src/state.js`, `test/config.test.js`, `test/state.test.js`. Do not install anything, do not use the network, **do not commit**. Run **`node --test test/`** to verify.

Fix these specific review findings:

### `src/config.js`

1. Remove the unused imports (`fsPromises`, `fileURLToPath`, `crypto`); keep only what is used.
2. Enforce **integers** with `Number.isInteger(...)`: `limits.maxConcurrentWriters` (>= 1), `limits.maxAttemptsPerItem` (>= 1), `limits.maxDraftPrs` (>= 0), `limits.tirionTimeoutSec` (>= 30), `limits.checkTimeoutSec` (>= 30). Reject `Infinity`, `NaN`, and fractional values. Keep `maxShiftCostUsd` as a finite number in `[0, 0.05]`. Keep `shift.heartbeatMinutes` finite >= 1.
3. Reject non-object JSON roots (e.g. `null`, an array, a string/number) when loading `graveshift.config.json`, `graveshift.config.local.json`, or `GRAVESHIFT_CONFIG`, throwing `ConfigError` instead of a raw `TypeError`.
4. In `modelLanes` validation, also reject unknown keys inside a lane object (allowed keys are exactly `name`, `profile`, `model`).
5. Freeze `FREE_LANE_ALLOWLIST` and each entry in it (`Object.freeze`).
6. Add tests: fractional/Infinity limits rejected; lane object with extra key rejected; non-object config file rejected; `FREE_LANE_ALLOWLIST` frozen.

### `src/state.js`

1. **Redaction gap:** the `sk-...` pattern does not match real OpenRouter keys like `sk-or-v1-...` because it forbids hyphens. Update the key patterns so they cover hyphens/underscores: `sk-[A-Za-z0-9_-]{16,}`, `AIza[0-9A-Za-z_-]{30,}`, `gsk_[A-Za-z0-9_-]{20,}`, `gh[pousr]_[A-Za-z0-9]{20,}`. Make sure URL-userinfo redaction still works and nothing is double-counted more than necessary. Add tests redacting `sk-or-v1-...` and `gsk_...` values and a URL with credentials, asserting no original secret text survives and `redactions > 0`.
2. **`appendJsonl` promise chain poison:** if one append rejects, later appends on the same path never run. Chain from `currentLock.catch(() => {})` (or equivalent) so the next append still executes after a failed one, and clean the map entry when the tail settles. Add a test that forces one append failure for a path (e.g. parent path is temporarily a file, then removed/replaced with a directory) and verifies a later append to that same path succeeds and the line is complete.
3. **`addInboxEntry` deterministic id:** count existing entries **for that itemId** (parse JSONL lines and count entries whose `itemId` matches), not total lines. So the first entry for `item-B` after an entry for `item-A` gets id `inbox-item-B-1`. Add a test with two different items interleaved.
4. Keep the public exports, existing behavior, and all existing tests passing. Update any existing test assertion only if it conflicts with these fixes.

## Report back

- Exact changes made per file
- Exact `node --test test/` summary (tests/pass/fail)
- Confirmation you did not commit and stayed within the four files

Stop after this hardening pass.
