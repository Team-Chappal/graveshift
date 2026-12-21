### Exact Changes Made per File

1. **`src/config.js`**:
   - Removed unused imports (`fsPromises`, `fileURLToPath`, `crypto`).
   - Enforced strict integer validation (`Number.isInteger(...)`) for `maxConcurrentWriters` (>= 1), `maxAttemptsPerItem` (>= 1), `maxDraftPrs` (>= 0), `tirionTimeoutSec` (>= 30), and `checkTimeoutSec` (>= 30); rejecting `Infinity`, `NaN`, and fractional values.
   - Enforced non-null plain object root validation when loading configuration from `graveshift.config.json`, `graveshift.config.local.json`, or `GRAVESHIFT_CONFIG`, throwing `ConfigError` instead of a raw `TypeError` on non-object roots (`null`, arrays, primitives).
   - Validated model lane objects against allowed keys (`name`, `profile`, `model`), rejecting unknown keys.
   - Frozen `FREE_LANE_ALLOWLIST` and each model lane entry in it (`Object.freeze`).

2. **`src/state.js`**:
   - Updated secret regex pattern definitions to match hyphens and underscores in OpenRouter and Groq keys (e.g. `sk-[A-Za-z0-9_-]{16,}`, `gsk_[A-Za-z0-9_-]{20,}`, `AIza[0-9A-Za-z_-]{30,}`, `gh[pousr]_[A-Za-z0-9]{20,}`).
   - Fixed `appendJsonl` promise chain poisoning by chaining from `currentLock.catch(() => {})` so subsequent appends execute successfully even after a prior append failure, and cleaned up map entries when the tail settles.
   - Updated `addInboxEntry` to count existing entries specifically for that `itemId` by parsing existing JSONL lines rather than counting total lines across all items.

3. **`test/config.test.js`**:
   - Added comprehensive tests covering fractional/Infinity limits rejection, model lane objects with extra keys, non-object config file roots, and immutability (`Object.isFrozen`) of `FREE_LANE_ALLOWLIST` and its entries.

4. **`test/state.test.js`**:
   - Added tests verifying secret redaction for `sk-or-v1-...`, `gsk_...`, and URLs with credentials (asserting no original secret text survives and `redactions > 0`).
   - Added tests verifying `appendJsonl` recovery and continued functionality after a forced failure.
   - Added tests verifying deterministic ID generation for `addInboxEntry` with interleaved items.

---

### `node --test test/` Summary

- **Total Tests**: 19
- **Passed**: 19
- **Failed**: 0

---

### Confirmation

- Did **not** commit (`git commit` was not run).
- Stayed strictly within the four permitted files (`src/config.js`, `src/state.js`, `test/config.test.js`, `test/state.test.js`).