Read `AGENTS.md` and `ARCHITECTURE.md` §3.2, §3.3, §8, §9 first. This session fixes the incomplete output of the previous M0 session. The orchestrator has already run `npm install`, so `node_modules/@future-agi/{omega-core,omega-sdk,omega-memory}` exist (resolved version 1.9.0, with `package-lock.json`). **Do not use the network, do not install anything, and do not commit** — the orchestrator reviews and commits after you finish.

The previous session made these mistakes; fix every one of them:

1. **`graveshift.config.json` is wrong.** Replace it with exactly this content (proper JSON, UTF-8, two-space indent, trailing newline):

```json
{
  "target": { "dir": "../graveshift-target", "baseBranch": "main" },
  "shift": { "hours": 6.5, "minHours": 6, "heartbeatMinutes": 5, "idPrefix": "gs" },
  "lanes": { "A": true, "B": true, "C": true },
  "limits": {
    "maxConcurrentWriters": 1,
    "maxAttemptsPerItem": 2,
    "maxDraftPrs": 10,
    "tirionTimeoutSec": 300,
    "checkTimeoutSec": 180,
    "maxShiftCostUsd": 0.05
  },
  "modelLanes": [
    { "name": "gemini-3.5-flash", "profile": "google", "model": "gemini-3.5-flash" },
    { "name": "gemini-3.5-flash-lite", "profile": "google", "model": "gemini-3.5-flash-lite" },
    { "name": "nemotron-lightning", "profile": "openrouter", "model": "nvidia/nemotron-3.5-lightning:free" },
    { "name": "groq-oss-120b", "profile": "groq", "model": "openai/gpt-oss-120b" }
  ],
  "sonar": { "hostUrl": "https://sonarcloud.io", "organization": "team-chappal", "projectKey": "Team-Chappal_graveshift" },
  "guard": {
    "protectedPaths": [
      ".env*", "**/*.pem", "**/*.key", "**/id_rsa*", "**/credentials*",
      ".github/workflows/**", "sonar-project.properties", "eslint.config.*",
      "tsconfig*.json", "package.json", "package-lock.json", "pnpm-lock.yaml", "yarn.lock"
    ]
  },
  "report": { "title": "Grave Shift — Morning Report" }
}
```

`modelLanes` entries are objects with `name`, `profile`, `model` — not bare strings. `guard.protectedPaths` must be exactly the list above.

2. **`sonar-project.properties` is wrong.** It must use the standard `sonar.*` keys, exactly:

```properties
sonar.projectKey=Team-Chappal_graveshift
sonar.organization=team-chappal
sonar.sources=src
sonar.tests=test
sonar.sourceEncoding=UTF-8
```

Do not add `sonar.exclusions` or exclude `src/`.

3. **`.gitignore`** must ignore runtime state with these lines (keep the rest of the existing file):

```gitignore
state/shift-state.json
state/quota.json
state/approval-inbox.jsonl
state/*.tmp*
state/*.lock
!state/.gitkeep
!state/receipts/
```

(the `state/*.tmp*` glob must cover temp names like `shift-state.json.tmp-123-1`).

4. **Missing directories.** Ensure `src/`, `test/`, `demo-target/`, `state/`, `state/receipts/`, `reports/` all exist. Put an empty `.gitkeep` in `src/`, `demo-target/`, `reports/` only if the directory would otherwise have no tracked file. Leave `state/receipts/` empty.

5. **`test/00-smoke.test.js` is a placeholder and must be replaced.** It currently does not import Omega at all. Write a real `node:test` + `node:assert/strict` test file that:
   - dynamically imports `@future-agi/omega-core`, `@future-agi/omega-sdk`, and `@future-agi/omega-memory` and asserts each resolves;
   - asserts `@future-agi/omega-core` exposes the functions/classes we will build on: `CommandSubagentRunner`, `SubagentSupervisor`, `LocalSandbox`, `runAgent`;
   - asserts `@future-agi/omega-sdk` exposes `runAgent`, `createOmega`, `tool`, `agent`;
   - asserts `@future-agi/omega-memory` exposes at least one export;
   - reads each installed package's `version` from its `package.json` and asserts it is `>= 1.8.3`;
   - prints a compact report to stdout: each package name@version, the count of top-level exports for each package, and whether each checked symbol is present. Do not print any secret values or environment variables.
   - Has one or more `test(...)` cases, all passing, with no network and no child-process calls.

6. **Run `npm test`** and confirm it passes. Read `node_modules/@future-agi/omega-core/package.json` and confirm `package-lock.json` exists at the repo root.

## Report back

- Files changed
- Installed versions of the three Omega packages and export counts
- Whether `CommandSubagentRunner`, `SubagentSupervisor`, `LocalSandbox`, `runAgent`, `createOmega`, `tool`, `agent` exist (yes/no each)
- Exact `npm test` summary line

Do not commit. Do not start M1.
