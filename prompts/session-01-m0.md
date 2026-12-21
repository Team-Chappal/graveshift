Read `AGENTS.md` and `ARCHITECTURE.md` first (§3.2 layout, §3.3 config, §8 Day-1 smoke tests, §9 milestones). This session implements **M0 only** — the skeleton and smoke checks. Do not implement any `src/*.js` module yet (M1 handles `config.js` + `state.js`).

## M0 tasks

1. **`package.json`** — native ESM, Node >= 22.18, scripts:
   - `start`: `node src/cli.js start`
   - `resume`: `node src/cli.js resume`
   - `status`: `node src/cli.js status`
   - `report`: `node src/cli.js report`
   - `test`: `node --test test/`
   - `demo:resume`: `node src/cli.js demo:resume`
   Then install **only** `@future-agi/omega-core`, `@future-agi/omega-sdk`, and `@future-agi/omega-memory` (never anything from the `@omega` scope; no other dependency).
2. **`.env.example`** — variable names only, no values: `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `SONAR_TOKEN`, `TIRION_BIN`, `TIRION_SETTINGS_PATH`, `GRAVESHIFT_CONFIG`, `GRAVESHIFT_TARGET_DIR`, `GRAVESHIFT_MODE`.
3. **`sonar-project.properties`** — project key `Team-Chappal_graveshift`, organization `team-chappal`, sources `src`, tests `test`; never exclude `src/`. Keep it minimal and valid.
4. **`graveshift.config.json`** — exactly the schema in `ARCHITECTURE.md` §3.3, with:
   - target: `{ "dir": "../graveshift-target", "baseBranch": "main" }`
   - shift: `{ "hours": 6.5, "minHours": 6, "heartbeatMinutes": 5, "idPrefix": "gs" }`
   - lanes: `{ "A": true, "B": true, "C": true }`
   - limits: `{ "maxConcurrentWriters": 1, "maxAttemptsPerItem": 2, "maxDraftPrs": 10, "tirionTimeoutSec": 300, "checkTimeoutSec": 180, "maxShiftCostUsd": 0.05 }`
   - modelLanes in this order: `google/gemini-3.5-flash`, `google/gemini-3.5-flash-lite`, `openrouter/nvidia/nemotron-3.5-lightning:free`, `groq/openai/gpt-oss-120b`
   - sonar: `{ "hostUrl": "https://sonarcloud.io", "organization": "team-chappal", "projectKey": "Team-Chappal_graveshift" }`
   - guard: the protectedPaths list from §3.3
   - report: `{ "title": "Grave Shift — Morning Report" }`
5. **Directories** — create `src/`, `test/`, `demo-target/`, `state/`, `reports/` with `.gitkeep` where needed. Update `.gitignore` so runtime state (`state/shift-state.json`, `state/quota.json`, `state/approval-inbox.jsonl`, `state/*.tmp`, `state/*.lock`) is ignored while `state/.gitkeep` and `state/receipts/` stay trackable.
6. **Omega smoke test** — write `test/00-smoke.test.js` using `node:test` that imports each installed Omega package (`@future-agi/omega-core`, `@future-agi/omega-sdk`, `@future-agi/omega-memory`) and asserts it loads and exposes at least one export. Print the installed versions and top-level exported names in your final report so we can verify the real v1.8.3 symbols before coding against recipes.
7. **Run `npm test`** and make it pass. Do not write any other tests or source files.

## Report back

- Files created/changed
- Installed Omega package versions and their top-level exported names
- Exact `npm test` result
- Any spec ambiguity you hit

Stop after M0. Do not start M1.
