M1 implementation is complete and fully verified.

### Files Created & Exported Names
- **`src/config.js`**
  - Exports: `DEFAULTS`, `ConfigError`, `loadConfig`, `FREE_LANE_ALLOWLIST`.
- **`src/state.js`**
  - Exports: `TRANSITIONS`, `ShiftStore`, `atomicWriteJson`, `redact`, `appendJsonl`, `StateError`, `TransitionError`, `LockError`, `redactWithCount`, `canonicalJson`, `sha256Hex`.
- **`test/config.test.js`** & **`test/state.test.js`**
  - Comprehensive `node:test` test suites covering all configuration loading rules, validation, freezing, state transitions, locking exclusion, secure redaction, deterministic canonical JSON hashing, receipts, quota management, and atomic-write robustness (including hard-kill child processes).

### Test Results (`node --test test/`)
```
ℹ tests 16
ℹ suites 0
ℹ pass 16
ℹ fail 0
ℹ duration_ms 9069.7818
```

### Spec Decisions / Ambiguities Resolved
- Followed shallow merge semantics for plain-object config sections (`target`, `shift`, `lanes`, `limits`, `sonar`, `guard`, `report`), while replacing arrays (`modelLanes`, `guard.protectedPaths`) and scalars.
- Enforced strict allowlist validation for model lanes (rejecting non-allowlisted models and non-object entries).
- Ensured thread-safe and process-safe append operations via per-path promise chains and atomic file overwrites via temp file + fsync + rename.

### Compliance
- **Did not commit** and **did not touch** any files outside `src/config.js`, `src/state.js`, `test/config.test.js`, and `test/state.test.js`.

M1 implementation is fully complete and verified.

### Summary of Completed Work
- Implemented **`src/config.js`** (`DEFAULTS`, `ConfigError`, `loadConfig`, `FREE_LANE_ALLOWLIST`) with deep freezing, environment overrides, shallow section merges, and strict validation including the free-lane guard.
- Implemented **`src/state.js`** (`TRANSITIONS`, `ShiftStore`, `atomicWriteJson`, `redact`, `appendJsonl`, etc.) with atomic JSON persistence, concurrent append queues, comprehensive regex/secret redaction, strict state machine transitions, mutex locking (`ShiftStore` file and git locks), cryptographic receipt hashing with canonical JSON, approval inbox entries, and quota management.
- Implemented **`test/config.test.js`** and **`test/state.test.js`** covering all required behaviors, edge cases, error handling, and atomic write resilience under hard kills.

### Verification Results (`node --test test/`)
All 16 tests pass successfully (`pass: 16`, `fail: 0`).