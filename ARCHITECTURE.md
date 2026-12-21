# Grave Shift — Architecture & Build Spec

> **Green gates that lie.** An overnight, crash-safe **Omega** agent crew that re-opens quality silencers (`NOSONAR`, `eslint-disable`, `@ts-ignore`, `as any`, skipped/hollow tests), proves each one in isolation, hands real failures to headless **Tirion**, refuses secret access and anti-cheat edits, gates draft PRs on tests + **SonarQube**, and leaves a brutally honest morning report.

- **Project:** **Grave Shift** — *Suppression Autopsy* is the thesis, not the product name.
- **Repo:** `https://github.com/Team-Chappal/graveshift`
- **Hackathon:** WeMakeDevs **Night Shift** (Dec 17–23, 2026 · deadline **Wed, Dec 23, 11:59 PM IST**)
- **Status:** Idea + name locked 2026-12-21. Architecture ready for implementation in Tirion.
- **Local checkout:** `C:\Rishabh\Hackathons\nightshift` (folder name is historical; the git remote is `graveshift`).

---

## 1. Scope — One Cohesive Flow

Every item answers one question: **"Is this green check actually honest?"**

### In scope — three parallel proving lanes

| Lane | Silencers targeted | Deterministic verification |
|---|---|---|
| **A — Static / Quality** | `eslint-disable`, `eslint-disable-next-line`, `eslint-disable-line` | Target repo's own lint command (ESLint or equivalent) |
| **A2 — Sonar suppressions** | `// NOSONAR`, `/* NOSONAR */` | SonarQube Cloud **PR/branch analysis** when the plan supports it; otherwise park as `sonar_proof_unavailable` — never claim a local lint run proves a Sonar suppression |
| **B — Types** | `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, unjustified `as any` | `tsc --noEmit` or the target's typecheck script |
| **C — Tests & Flakes** | `it.skip`, `test.skip`, `describe.skip`, `xit`, `xtest`, `.only`, hollow tests (no assertion) | Single-file test run **3×** → `PASSING` / `BROKEN` / `FLAKY` / `NEEDS_ENV`; a flaky fix needs **5× consecutive passes** at Gate |

### Out of scope (deliberately cut)

Onboarding replay, dependency bumps, K8s/Terraform drift, issue triage, incident log watching, auto-merging to `main`, and any claim of OS-level sandboxing on Windows. One thesis keeps the 3-minute demo crisp and the build finishable.

### Noise prevention (so a real team keeps it enabled)

- **`KEPT_JUSTIFIED` filter:** a suppression with an explicit rationale, ticket ID, upstream-workaround note, or generated-file marker is recorded and **never** turned into a churn PR.
- **Draft PR cap:** default **10** per shift (`limits.maxDraftPrs`). Trivial dead-suppression removals may be batched per file so engineers wake up to focused PRs.
- **Single-file execution:** autopsy proving and 3×/5× flake checks run only the target test file. The relevant suite runs once at Gate.
- **Never touch `main`:** draft PRs only.

---

## 2. Roles & Runtime Topology

```text
  ┌──────────────────────────────────────────────────────────────┐
  │  Shift Orchestrator — Omega durable workflow + work queue    │
  │  atomic checkpoints · file mutex · git-op mutex · retries    │
  │  dead-letter · budget cap · quota-aware pause/resume         │
  └───────┬───────────────────────────────┬──────────────────────┘
          │                               │
          ▼                               ▼
  ┌───────────────┐               ┌──────────────────────────────┐
  │ 1. Scout      │──────────────►│ 2. Autopsy Crew (fan-out)    │
  │ read-only     │               │ Lane A · Lane B · Lane C     │
  │ source scan + │               │ `tirion worktree add`        │
  │ SonarQube API │               │ strip 1 silencer, run check  │
  │ risk + filter │               │ $0 LLM cost                  │
  └───────────────┘               └──────────────┬───────────────┘
                                                 │ failing / dead items
                                                 ▼
                                  ┌──────────────────────────────┐
                                  │ 3. Surgeon — sole writer     │
                                  │ Omega CommandSubagentRunner  │
                                  │ headless `tirion --prompt`   │
                                  │ fail-on-ask · timeout 300s   │
                                  │ free model lane router       │
                                  └──────────────┬───────────────┘
                                                 ▼
                                  ┌──────────────────────────────┐
                                  │ 4. Gate + Sentinel (no LLM)  │
                                  │ secrets scan · path deny     │
                                  │ anti-cheat diff · re-check   │
                                  │ 5× flake · tests · Sonar PR  │
                                  │ proof receipt · inbox        │
                                  └──────────────┬───────────────┘
                                                 ▼
                                  ┌──────────────────────────────┐
                                  │ 5. Reporter                  │
                                  │ verified ledger only         │
                                  │ morning-report.html + .md    │
                                  └──────────────────────────────┘
```

### Role responsibilities

| Role | Responsibility | Real tool / Omega pattern |
|---|---|---|
| **Orchestrator** | Durable queue, atomic state, file-level mutex (two lanes never edit one file), git-op mutex (Windows index locks), retries, dead-letter, spend cap, quota pause/resume, shutdown summary | Checkpointed Workflow (Recipe **39**), Fair Work Queue / leases / dead-letter (Recipe **43**), Spend Budget Cap (Recipe **09**) |
| **1. Scout** | Scans source files directly (**never** trusts SonarQube alone for `NOSONAR`, which hides issues), pulls active issues + gate status, filters `KEPT_JUSTIFIED`, scores risk, records `process.env.*` names (never values) | Read-only scanner + SonarQube Cloud API |
| **2. Autopsy Crew** | Fans out across lanes A/B/C; creates one isolated worktree per item; strips exactly one silencer; runs the deterministic check at **$0 LLM cost**; 3× classifies skipped tests | `tirion worktree add\|list\|remove` + Omega Parallel Fan-out (Recipe **37**) |
| **3. Surgeon** | **Sole writer of target code.** Sends structured evidence to headless Tirion, parses `result-json`, routes free model lanes, retries exit `75`, max 2 attempts, 1 concurrent writer by default | Omega `CommandSubagentRunner` / `SubagentSupervisor` (Recipe **52**) + `tirion --prompt --format result-json --prompt-permission-mode fail-on-ask --timeout 300` |
| **4. Gate + Sentinel** | Deterministic guard, zero self-grading: secrets scan, protected-path deny list, anti-cheat diff, original check + 5× flake + relevant tests, optional Sonar PR gate, hashed proof receipt, approval inbox, draft-PR cap | `tirion secrets scan`, default-deny firewall (Recipe **14**), memory gate (Recipe **22**), audit trail (Recipe **19**), approval inbox (Recipe **13**), proof receipts (Recipe **59**) |
| **5. Reporter** | Builds both handover outputs strictly from `runs/*.jsonl`, receipts, inbox, and `tirion savings` — never from model memory | Deterministic report builder |

---

## 3. Build Contracts

### 3.1 Stack & conventions

- **Runtime:** Node.js **>= 22.18**, native ESM (`"type": "module"`), plain JavaScript — no TypeScript build step for our own code.
- **Dependencies:** only `@future-agi/omega-core`, `@future-agi/omega-sdk`, `@future-agi/omega-memory` (never `@omega/*`). Everything else uses Node built-ins: `node:fs`, `node:path`, `node:child_process`, `node:crypto`, `node:test`, `node:assert`, global `fetch`.
- **No new dependency** without explicit approval — keeps the SonarQube gate, Windows install, and supply chain simple.
- **Windows correctness:** `git config core.longpaths true`; spawn with `shell: false` where possible; kill process trees with `taskkill /PID <pid> /T /F` on timeout; use `path`/`fileURLToPath`, never hand-built separators.
- **Worktree deps:** link `node_modules` from the base checkout into each worktree (`fs.symlinkSync(base, link, 'junction')` on Windows, `'dir'` elsewhere). Never run a full install per item.
- **Quality bar:** zero `NOSONAR`, `eslint-disable`, `@ts-ignore`, `@ts-nocheck`, `as any`, or `.skip` in our own code. Never weaken `sonar-project.properties`. Never exclude `src/` from analysis.
- **Determinism:** no `Math.random()` in state IDs (use counters + timestamps); no wall-clock-dependent tests; sort object keys before hashing receipts.

### 3.2 Repository layout

```text
graveshift/
├── AGENTS.md                     ← auto-loaded by Tirion
├── ARCHITECTURE.md               ← this spec (contracts below are binding)
├── LICENSE                       ← MIT
├── README.md                     ← setup, architecture, Windows limits, AI disclosure
├── SUBMISSION_CHECKLIST.md
├── RESOURCES.md
├── package.json                  ← ESM, scripts: start/resume/status/report/test/demo:resume
├── .env.example                  ← variable names only
├── sonar-project.properties      ← never excludes src/
├── graveshift.config.json        ← committed defaults
├── src/
│   ├── config.js                 ← load + validate config, target resolution
│   ├── state.js                  ← atomic persistence, transitions, locks, redaction, JSONL
│   ├── tirion.js                 ← tirion CLI wrapper (headless, worktree, secrets, savings)
│   ├── sonar.js                  ← SonarQube Cloud API client (read-only)
│   ├── scout.js                  ← silencer scanner, justification filter, risk scoring
│   ├── autopsy.js                ← lane fan-out, strip, deterministic proving, 3× classify
│   ├── surgeon.js                ← Omega runner + headless Tirion + free model lane router
│   ├── guard.js                  ← Gate + Sentinel, receipts, inbox, draft PR
│   ├── reporter.js               ← HTML + Markdown morning report
│   ├── orchestrator.js           ← durable shift loop, reconcile, heartbeat, drain
│   └── cli.js                    ← start · resume · status · report · demo:resume
├── demo-target/                  ← zero-token fixture for judge pull-the-plug repro
├── test/                         ← node:test unit + crash-resume tests
├── state/                        ← runtime state (gitignored temp/lock files)
├── runs/                         ← timestamped redacted JSONL (COMMITTED evidence)
└── reports/                      ← generated morning report (COMMITTED evidence)
```

### 3.3 Configuration

`graveshift.config.json` is committed. Machine overrides live in `graveshift.config.local.json` (gitignored) and merge shallowly.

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

**Env vars (names only):** `GEMINI_API_KEY`, `GROQ_API_KEY`, optional `OPENROUTER_API_KEY`, `SONAR_TOKEN`, `TIRION_BIN`, `TIRION_SETTINGS_PATH`, `GRAVESHIFT_CONFIG`, `GRAVESHIFT_TARGET_DIR`, `GRAVESHIFT_MODE` (`live` | `demo`). No secret values in config, logs, receipts, PR bodies, or reports.

**Config guard:** `modelLanes` must only reference the free profiles above; any lane whose profile is `fortytwo` or whose model is not in the free allow-list fails validation. Lanes whose provider profile is unconfigured (e.g. no `GROQ_API_KEY`) are skipped at startup and logged. `maxShiftCostUsd` is a **5-cent hard ceiling**, not expected spend — every lane is free and reports `$0` spent. Any positive provider-reported charge counts against the cap and stops the shift immediately; reference list-price estimates for free lanes are recorded in `usage` for transparency but never counted as spend.

### 3.4 State, events, receipts, inbox, quota

#### Item state machine

```text
QUEUED
  ├──► KEPT_JUSTIFIED            (documented rationale / vendor workaround)
  ├──► PARKED_NEEDS_USER         (protected path / undeclared env / auth-crypto)
  └──► STRIPPED                  (worktree created, exactly 1 silencer removed)
         ├──► PROVEN_CLEAN       (check passed without the silencer)
         ├──► PROVEN_FAILING     (error returned, or test broken/flaky)
         └──► SONAR_PROVING      (A2 `NOSONAR` only: branch pushed, waiting for Sonar)
                ├──► PROVEN_CLEAN   (Sonar reports no new issues)
                └──► PROVEN_FAILING (Sonar reports new issues)
                └──► FIXING      (Tirion attempt 1 or 2; exit 75 retried)
                       └──► GATED (secrets + anti-cheat + check + tests + Sonar)
                              ├──► PR_OPENED
                              ├──► RESTORED_NEEDS_USER
                              └──► DEAD_LETTER
```

`state.js` exports a `TRANSITIONS` map; `transition()` rejects any edge not in the map.

#### `state/shift-state.json`

```json
{
  "schemaVersion": 1,
  "shiftId": "gs-20261222-2300",
  "phase": "RUNNING",
  "target": { "dir": "C:/...", "repo": "Team-Chappal/<fork>", "baseSha": "..." },
  "startedAt": "2026-12-22T17:30:00.000Z",
  "updatedAt": "...",
  "endedAt": null,
  "items": {
    "gs-a-0001": {
      "id": "gs-a-0001", "lane": "A", "file": "src/foo.ts", "line": 42,
      "kind": "ESLINT_DISABLE", "raw": "// eslint-disable-next-line ...",
      "justification": null, "risk": "MEDIUM", "status": "QUEUED",
      "attempts": 0, "worktree": null, "branch": null,
      "check": { "cmd": null, "exitCode": null, "summary": null },
      "classify": null,
      "tirion": { "sessionId": null, "profile": null, "model": null, "usage": null, "exitCode": null },
      "receipt": { "sha256": null, "path": null },
      "pr": { "number": null, "url": null },
      "reason": null, "createdAt": "...", "updatedAt": "..."
    }
  },
  "counters": { "queued": 0, "autopsied": 0, "deadRemoved": 0, "fixed": 0, "prs": 0, "parked": 0, "deadLetter": 0 },
  "locks": { "files": {}, "git": null },
  "budget": { "spentUsd": 0, "maxUsd": 0 }
}
```

#### `runs/<shiftId>.jsonl` — one JSON object per line

```json
{"ts":"2026-12-22T17:30:01.123Z","shiftId":"gs-20261222-2300","event":"shift.start","data":{"target":"...","baseSha":"..."},"redactions":0}
{"ts":"...","event":"item.transition","itemId":"gs-a-0001","from":"QUEUED","to":"STRIPPED","step":"autopsy.strip","attempt":1,"data":{...},"redactions":0}
{"ts":"...","event":"tirion.call","itemId":"gs-a-0001","data":{"sessionId":"sess_...","profile":"google","model":"gemini-3.5-flash","exitCode":0,"usage":{...}},"redactions":0}
{"ts":"...","event":"shift.pause_quota","data":{"lane":"gemini-flash","until":"..."},"redactions":0}
{"ts":"...","event":"shift.heartbeat","data":{"done":12,"queued":88,"prs":3,"parked":2},"redactions":0}
```

Event names: `shift.start`, `shift.resume`, `shift.heartbeat`, `shift.pause_quota`, `shift.resume_quota`, `shift.drain`, `shift.end`, `item.transition`, `tirion.call`, `guard.block`, `pr.open`, `error`. Every line passes through `redact()` first.

#### `state/receipts/<itemId>.json` — proof receipt

```json
{
  "schemaVersion": 1, "itemId": "gs-a-0001", "shiftId": "gs-20261222-2300",
  "targetSha": "...",
  "before": { "file": "src/foo.ts", "line": 42, "silencer": "...", "check": { "cmd": "...", "exitCode": 1, "stderrSha256": "..." } },
  "after": {
    "diffSha256": "...", "diffStat": "1 file changed, 2 insertions(+), 1 deletion(-)",
    "check": { "cmd": "...", "exitCode": 0 },
    "tests": { "cmd": "...", "exitCode": 0 },
    "flakeRuns": null
  },
  "tirion": { "sessionId": "sess_...", "profile": "google", "model": "gemini-3.5-flash", "exitCode": 0, "usage": {}, "durationMs": 41234 },
  "sonar": { "gate": "OK", "url": "..." },
  "guard": { "secrets": "clean", "antiCheat": "pass", "protectedPaths": "pass" },
  "receiptSha256": "...", "createdAt": "..."
}
```

`receiptSha256` = SHA-256 of canonical JSON (sorted keys) **excluding** the `receiptSha256` field. `verifyReceipt()` recomputes it.

#### `state/approval-inbox.jsonl`

Append-only entries: `{ id, itemId, reason, file, line, snippetRedacted, risk, suggestedAction, status: "OPEN", createdAt, resolvedAt }`. Reasons: `needs_secret`, `undeclared_env`, `auth_crypto`, `protected_path`, `anti_cheat_blocked`, `sonar_gate_failed`, `pr_cap_reached`, `test_needs_env`, `tirion_failed`.

#### `state/quota.json`

Per lane: `{ attempts, successes, failures, lastRateLimitAt, cooldownUntil, exhaustedUntil }`. The router skips cooling lanes and never selects a paid profile.

#### Atomic persistence protocol

1. Serialize JSON.
2. Write `file + ".tmp-<pid>-<counter>"` in the **same directory**.
3. `fsync` the file handle.
4. `rename` over the target (atomic on NTFS for same-volume).
5. Best-effort `fsync` the directory.
6. Append the corresponding event line and flush.

Never mutate the in-memory state before the write resolves. On write failure, keep the previous file and surface a fatal error.

---

### 3.5 Module contracts

These signatures are binding. Implementation details are Tirion's job; exported names and behavior are not.

| Module | Exports | Acceptance |
|---|---|---|
| `config.js` | `loadConfig({ cwd, overrides })`, `DEFAULTS`, `ConfigError` | Merges local overrides, validates model lanes/paths/limits, resolves absolute target dir, never reads `.env` values |
| `state.js` | `ShiftStore` (`open`, `transition`, `save`, `appendEvent`, `acquireFileLock`, `releaseFileLock`, `acquireGitLock`, `releaseGitLock`, `writeReceipt`, `addInboxEntry`, `setQuota`), `atomicWriteJson`, `redact`, `appendJsonl`, `TRANSITIONS` | Atomic writes survive a hard kill; transition validation; redaction covers tokens/keys/URLs with credentials; concurrent lock tests pass |
| `tirion.js` | `tirionBin`, `runHeadless`, `worktreeAdd({ slug, branch, from })`, `worktreeList`, `worktreeRemove`, `secretsScan`, `savings` | Parses `--json` / `result-json`; enforces timeout + process-tree kill; never prints env values; returns structured errors |
| `sonar.js` | `createSonarClient`, `fetchAllIssues` | Read-only; handles missing token (returns `{ available: false }`); paginates `/api/issues/search`; reads `/api/qualitygates/project_status` |
| `scout.js` | `SILENCER_PATTERNS`, `scanSource`, `classifyJustification`, `scoreRisk`, `scout` | Finds all lane patterns with file:line; ignores vendor/build dirs; `KEPT_JUSTIFIED` only on strong evidence; dedupes against state |
| `autopsy.js` | `autopsyItem`, `runLane`, `stripSilencer`, `detectChecks`, `runCommand`, `classifyTestRuns` | Strips exactly one silencer; one worktree per item; 3× classification correct; A2 `NOSONAR` uses the Sonar proof path or parks honestly; check timeouts kill trees; base checkout never modified |
| `surgeon.js` | `fixItem`, `buildFixPrompt`, `parseResultJson`, `chooseLane` | Uses Omega `CommandSubagentRunner` with `inheritEnv: false`; fail-on-ask; exit 75 retried; max 2 attempts; paid profiles impossible; records real `session_id` + usage |
| `guard.js` | `gateItem`, `detectAntiCheat`, `assertProtectedPaths`, `openDraftPr`, `buildReceipt`, `verifyReceipt` | Blocks new silencers/`as any`/deleted assertions/config weakening; 5× flake verification; secrets scan compared to base; receipt verifies; draft PR cap enforced |
| `reporter.js` | `buildReports`, `renderHtml`, `renderMarkdown` | HTML is one self-contained offline file; every number traces to state/events/receipts; all target text HTML-escaped; honest "not done" section |
| `orchestrator.js` | `ShiftOrchestrator` (`run`, `tick`, `reconcile`, `heartbeat`, `drain`) | Start/resume identical after kill; 0 terminal items repeated; quota pause + resume logged; shift ends at `hours` or queue exhaustion |
| `cli.js` | command router | `start`, `resume`, `status`, `report`, `demo:resume`; clear exit codes; `--json` for status |

---

## 4. Execution Flow

### 4.1 Scout rules

- Walk `.js .jsx .ts .tsx .mjs .cjs` under the target; skip `node_modules`, `.git`, `dist`, `build`, `coverage`, `vendor`, `*.min.js`, and generated files.
- Patterns are line-anchored and case-sensitive where the language is. `as any` uses a word-boundary regex; `.only` is only a silencer inside `describe`/`it`/`test` calls.
- **Justification filter** (same or adjacent line): ticket ID (`ABC-123`), URL, or words `reason`, `because`, `workaround`, `upstream`, `intentional`, `generated`, `security`, `legacy` in a comment. Anything weaker is autopsied.
- Risk: `HIGH` for auth/crypto/payment/security paths or skipped tests with no assertions; `MEDIUM` for core `src/`; `LOW` for docs/examples.
- `process.env.X` names are recorded for the Sentinel; values are never read.
- SonarQube Cloud: fetch active issues and project gate status. Sonar issues enrich items but never replace direct source scanning.

### 4.2 Autopsy rules

- Create worktree: `tirion worktree add gs-<shiftShort>-<itemId> --branch graveshift/<shiftId>/<itemId> --from <baseBranch> --json` → path + branch. Slug must be filesystem-safe and unique.
- Junction `node_modules` from the base checkout before running checks.
- Strip exactly one silencer with a precise line edit (no reformatting).
- Detect the target's commands from `package.json` scripts, falling back to local binaries (`npx --no-install eslint`, `npx --no-install tsc --noEmit`, `npx --no-install vitest run <file>`, `npx --no-install jest <file> --runInBand`, `npx --no-install mocha <file>`).
- Lane C runs the single test file 3×: all pass → `PASSING`; all fail → `BROKEN`; mixed → `FLAKY`; environment error signatures (missing env/db/docker/network) → `NEEDS_ENV`.
- **`NOSONAR` items:** the only honest proof is Sonar analysis. If the project has PR/branch analysis, strip the comment, push a branch, and let the SonarQube PR gate prove it (new issues → restore/park; clean → dead suppression). If the plan or token is unavailable, park as `sonar_proof_unavailable`; never mark a `NOSONAR` item `PROVEN_CLEAN` from ESLint/tsc alone.
- Timeout per check (`checkTimeoutSec`, default 180). Capture at most 8 KB of redacted stderr/stdout.
- `PROVEN_CLEAN` means the check passes **without** the silencer. `PROVEN_FAILING` means it fails or the test is broken/flaky.

### 4.3 Surgeon rules

- Prompt contains: item, file:line, exact silencer, check command, exit code, redacted error excerpt, target `AGENTS.md` conventions if present, and hard constraints:
  - fix the root cause; do not re-add or add any suppression;
  - no `as any`, no `@ts-ignore`, no `.skip`, no config weakening;
  - no dependency changes, no network, no unrelated files;
  - run the check command before finishing.
- Invocation: Omega `CommandSubagentRunner` (`inheritEnv: false`, explicit env allowlist) running
  `tirion --prompt <prompt> --cd <worktree> --format result-json --prompt-permission-mode fail-on-ask --timeout 300 --build-provider-profile <profile> --build-base-model <model>`.
- Do **not** pass `--allow-network`.
- Parse `{ final_text, outcome, session_id, usage }`; persist session id and usage into state + event log.
- Exit codes: `0` ok; `75` transient provider drop → retry same lane after backoff; `143` timeout → one retry; `1` permission/failure → retry once on the next free lane, then `DEAD_LETTER`.
- **Free lane router:** first lane not in cooldown; on `429` / `quota` / `RESOURCE_EXHAUSTED` / `rate limit` in output, mark cooldown and try next; if all lanes are cooling, log `shift.pause_quota`, sleep until the earliest reset, then resume. Never select a paid profile. If the shift ends while paused, drain and report honestly.

### 4.4 Gate + Sentinel rules

1. `tirion secrets scan <worktree> --format json` → block any **new** secret-shaped finding vs. the base scan.
2. Protected paths: reject diffs touching `.env*`, keys, credentials, workflows, Sonar/ESLint/TS config, lockfiles, `package.json`.
3. Anti-cheat on `git diff -U0 <base>...HEAD`: reject added silencers (`NOSONAR`, `eslint-disable`, `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, `as any`, `.skip(`, `.only(`), deleted assertions without replacements, and any weakening of the gate.
4. Re-run the original check. For flakes, require **5 consecutive passes** of the single test file.
5. Run the relevant test suite once (same package/directory when possible; full suite with a 600s cap otherwise).
6. SonarQube PR gate when PR analysis is available; otherwise record `NOT_AVAILABLE` and rely on local checks. Never weaken the gate.
7. Build the proof receipt, commit the worktree with a message containing item id + Tirion session id, push the branch, open a **draft** PR via `gh pr create --draft` with a redacted evidence body.
8. If cap reached or any guard fails: restore/reset the worktree, park the item in the approval inbox with a reason, log `guard.block`, and continue the queue.

### 4.5 Reporter rules

`reports/morning-report.html` is a single self-contained file (inline CSS/JS, no external requests), plus `reports/MORNING_REPORT.md`. Sections:

1. **Shift header** — start/end, unattended duration, target repo + SHA, Sonar gate status, crash/resume pill.
2. **KPI strip** — autopsied · dead silencers deleted · real fixes proven · parked · Tirion `$` cost/savings · anti-cheat catches.
3. **Needs your morning call** — parked items with reason, risk, `file:line`, redacted snippet, copyable action/PR link.
4. **Proven fixes** — filterable by lane; before (silencer + reopened error) → after (diff stat, receipt hash, draft PR, Tirion cost/duration).
5. **What went wrong & not done** — timeouts, rejected cheat attempts, dead letters, unstabilized flakes, exit-75 retries, quota pauses.
6. **Sentinel security ledger** — protected paths blocked, redactions, secret-shaped hits (`file:line` only), audit hash verification, honest Windows confinement note.
7. **Timeline + raw evidence** — swimlane bars, crash/resume marker, expandable JSONL excerpts linked to `runs/`.

---

## 5. Crash Safety — Pull-the-Plug Contract

Every transition is persisted **before** the next side effect. On `Ctrl+C`, `taskkill /F`, or power loss:

1. Reload `state/shift-state.json` (ignore `.tmp` files).
2. Reconcile worktrees via `tirion worktree list --json`; map branch/path back to items.
3. If an item is `STRIPPED` / `FIXING` and its worktree exists → continue from the next step, never re-strip.
4. If the worktree is missing → recreate it and repeat only the **unfinished** step.
5. If a receipt exists → mark `GATED`; if a PR exists → mark `PR_OPENED`; never redo them.
6. Skip every terminal state: `KEPT_JUSTIFIED`, `PARKED_NEEDS_USER`, `PR_OPENED`, `RESTORED_NEEDS_USER`, `DEAD_LETTER`.
7. Log `shift.resume` with the crash/resume gap and the resumed item/step id.

**Demo proof:** `npm run demo:resume` runs the fixture, kills the process at a known checkpoint, restarts it, and asserts:
- terminal item ids before the kill are untouched after resume;
- no completed item is processed twice;
- the resumed item continues at its next step;
- both runs write separate, timestamped `runs/demo-*.jsonl` evidence.

---

## 6. Security Model (Honest)

`omega doctor sandbox` confirms that on Windows (`win32`) Omega's `LocalSandbox` has **no OS-level network confinement** and does not confine arbitrary child filesystem access. We do not claim otherwise.

Enforced layers:

1. `inheritEnv: false` on the subagent runner; only explicit non-secret Windows path vars (`LOCALAPPDATA`, `APPDATA`, `USERPROFILE`, `SYSTEMROOT`, `TIRION_SETTINGS_PATH`) plus the selected provider key are passed.
2. `--prompt-permission-mode fail-on-ask` — unexpected approval requests fail instead of hanging overnight.
3. `tirion secrets scan` before any push or report.
4. Path deny-list + `process.env.*` **name-only** inspection.
5. Regex/entropy redaction for every log line, receipt, PR body, and report.
6. Anti-cheat diff guard; **draft PRs only**, never auto-merge.
7. For real OS isolation, document running the shift in **WSL2 (Linux) or Docker**.

---

## 7. Targets

| Target | Purpose | External tokens |
|---|---|---|
| **Real MIT/Apache JS/TS OSS fork** (under `Team-Chappal/`, **80–150+ natural silencers**) | Authentic **6+ hour unattended run**, real draft PRs, zero fake comments, zero sleep padding | GitHub + SonarQube + free model lane |
| **`demo-target/`** (`npm run demo:resume`) | Zero-token local fixture so finalist judges can verify pull-the-plug on any machine | **None** (offline, deterministic fixture mode) |

Keep logs strictly separated and labeled (`mode: "live"` vs `mode: "demo"`). The fixture is a crash-recovery harness, not a staged live run.

**Fixture design:** plain Node.js package with one silencer per lane plus one justified suppression; deterministic check scripts (`node scripts/check-*.js`) so no npm install and no network are needed. `GRAVESHIFT_MODE=demo` uses a fixture surgeon that applies a pre-authored patch file — clearly labeled in every log line and report.

---

## 8. Day-1 Smoke Tests (run before building the crew)

1. `tirion doctor` → no missing-provider failure. Headless check:
   ```powershell
   tirion --prompt "Reply with ok" --format result-json --prompt-permission-mode fail-on-ask --timeout 60 --build-provider-profile google --build-base-model gemini-3.5-flash
   ```
2. Omega `CommandSubagentRunner` + `inheritEnv: false` test: `tirion.exe` runs with only the explicit path env vars + `GEMINI_API_KEY`; unrelated parent secrets are invisible.
3. Inspect installed `@future-agi/omega-{core,sdk,memory}` exports before importing any recipe symbol (the `^1.8.3` range resolved to 1.9.0 on 2026-12-21; the Omega CLI is 1.8.3).
4. `git config core.longpaths true`; verify worktree `node_modules` junction works.
5. SonarQube Cloud: import `Team-Chappal/graveshift`, confirm OSS vs Free plan, green default gate on `main`.
6. Free lane check: Groq key (if added) returns a valid completion; OpenRouter free model responds; no lane can select a paid model.

---

## 9. Build Milestones (module-by-module in Tirion)

Every milestone = one or more real Tirion sessions, a commit, tests passing, and a `runs/` session record.

| # | Milestone | Definition of done |
|---|---|---|
| **M0** | Skeleton + smoke | `package.json`, `.env.example`, `sonar-project.properties`, config, dirs; Day-1 tests pass; Omega exports verified |
| **M1** | `state.js` + `config.js` | Atomic write/rename survives kill test; transitions validated; redaction tests; config validation |
| **M2** | `tirion.js` + `sonar.js` | Headless JSON parse, worktree add/list/remove, secrets scan, savings; Sonar client degrades cleanly without token |
| **M3** | `scout.js` | Finds all lane patterns, justification filter, risk scoring, dedupe, unit tests |
| **M4** | `autopsy.js` | One-worktree-per-item, strip exactly one, 3× classification, A2 Sonar proof/park path, timeout kills tree, fixture lane tests |
| **M5** | `surgeon.js` | Omega runner + fail-on-ask + exit-75 retry + free lane router + session id/usage capture; mock-runner tests |
| **M6** | `guard.js` | Secrets/protected-path/anti-cheat/receipt/inbox/draft-PR cap tests; 5× flake verification |
| **M7** | `orchestrator.js` + `cli.js` | Start/resume parity, file+git locks, quota pause, heartbeat, drain, status/report commands |
| **M8** | `reporter.js` | Self-contained HTML + Markdown from ledger only; escaping and empty-state tests |
| **M9** | `demo-target/` + `demo:resume` | Offline kill/restart passes with zero repeated work; report artifact generated |
| **M10** | Live rehearsal | One real item per lane end-to-end on the OSS fork; draft PR opened; anti-cheat catch verified |

---

## 10. Remaining Timeline (Dec 21 → 23)

- **Dec 21 (today):** name + repo rename done; clean repo; finalize architecture; pick/fork the OSS target; import SonarQube; run Day-1 smoke tests; scaffold in Tirion.
- **Dec 22:** finish M1–M9, rehearse one item per lane, then disable Windows sleep/hibernate and start the genuine **≥6.5–7 hour** unattended run (do not touch it).
- **Dec 23:** build the final morning report from real data; run the separate pull-the-plug recording (outside the 6h window); record the ≤3-minute demo; verify Sonar green on `main`; post on X + LinkedIn; submit the feedback form and project before **11:59 PM IST**.

---

## 11. AI Tooling Disclosure (per FAQ)

- **Primary builder:** **Tirion** (Sonar) — M0–M4 (`config.js`, `state.js`, `tirion.js`, `sonar.js`, `scout.js`, `autopsy.js`, and tests) authored in real Tirion sessions, with session logs exported in `runs/build/`.
- **Auxiliary tools:** **T3 Code / OpenCode** — hackathon research, idea critique, architecture/specification writing, test execution, code review, documentation, M2–M4 bugfixes, and M5–M8 (`surgeon.js`, `guard.js`, `orchestrator.js`, `cli.js`, `reporter.js`, and tests) completed after free-tier API quota limits blocked further Tirion sessions.
- **Agent runtime:** **Omega** (Future AGI) — durable workflow, queue, fan-out, subagent supervision (`CommandSubagentRunner` + `LocalSandbox`), guardrails, and recovery.
