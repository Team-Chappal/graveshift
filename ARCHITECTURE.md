# Grave Shift — As-Built Architecture & Engineering Specification

> **Green gates that lie.** An overnight, crash-safe **Omega + Tirion** multi-agent crew that reopens silenced quality checks (`eslint-disable`, `NOSONAR`, `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, unjustified `as any`, `it.skip`/`test.skip`/`describe.skip`/`xit`/`xtest`, `.only`, hollow tests), proves each silencer in an isolated worktree at **$0 LLM cost**, routes real failures to headless **Tirion** via Omega's `CommandSubagentRunner`, enforces a fail-closed deterministic **Gate + Sentinel**, and produces an honest offline **Morning Report** (plus optional **Discord** webhook digest).

- **Repository:** https://github.com/Team-Chappal/graveshift (MIT)
- **Hackathon:** WeMakeDevs **Night Shift** (Dec 17–23, 2026)
- **Status:** Shipped, verified (`127/127` tests passing, SonarQube Cloud `main` gate **Passed** for product repo at code revision `0ee3e73` with `0` issues, `6h 34m 21s` live mermaid shift archived unchanged, `demo:kill` real hard-kill recovery verified, 6-silencer local live fixture proof archived; post-audit fixes in [PR #1](https://github.com/Team-Chappal/graveshift/pull/1) through [PR #5](https://github.com/Team-Chappal/graveshift/pull/5)). The fresh live target shift `gs-20261223-202131` is **incomplete**: it terminated early after its last heartbeat at `2026-12-23T20:42:10.437Z` (~20m 38.6s, 92 events, no `shift.end`), so it did not reach 6h or generate a final report.
- **Local checkout:** `C:\Rishabh\Hackathons\nightshift` (historical folder name; remote is `graveshift`).
- **Visual diagram:** [`docs/assets/architecture.png`](docs/assets/architecture.png) · editable Excalidraw v2 source: [`docs/assets/grave-shift-architecture.excalidraw`](docs/assets/grave-shift-architecture.excalidraw)
- **Audit dossier & exact numbers:** [`docs/PROOFS.md`](docs/PROOFS.md) · **Security model:** [`docs/SECURITY.md`](docs/SECURITY.md) · **Operations:** [`docs/RUNBOOK.md`](docs/RUNBOOK.md)

---

## 1. Scope & Proving Lanes

Every queued item answers one question: **"Is this green check actually honest?"**

| Lane | Silencers Targeted | Deterministic Verification |
|---|---|---|
| **A — Static / Quality** | `eslint-disable`, `eslint-disable-next-line`, `eslint-disable-line` | Target repo's lint command (ESLint or equivalent) |
| **A2 — Sonar Suppressions** | `// NOSONAR`, `/* NOSONAR */` | SonarQube Cloud PR/branch analysis when available; otherwise parked honestly as `sonar_proof_unavailable` (ESLint is never treated as proof for `NOSONAR`) |
| **B — Types** | `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, unjustified `as any` | `tsc --noEmit` or target typecheck script |
| **C — Tests & Flakes** | `it.skip`, `test.skip`, `describe.skip`, `xit`, `xtest`, `.only`, hollow tests (no assertion) | Single-file test run **3×** → `PASSING` / `BROKEN` / `FLAKY` / `NEEDS_ENV`; flaky fixes require **5× consecutive passes** at Gate |

### Deliberate Non-Goals (Out of Scope)
Onboarding replay, dependency bumps, K8s/Terraform drift, issue triage, incident log watching, auto-merging to `main`, and any claim of OS-level sandboxing on Windows.

---

## 2. System Topology & Control Flow

![Grave Shift architecture diagram](docs/assets/architecture.png)

1. **Operator Entrypoints:**
   - **TUI (`src/tui.js`, `src/tui-bin.js`):** Interactive slash-command shell (`/scan`, `/doctor`, `/start`, `/resume`, `/report`, `/demo`, `/ui`, `/mcp`) run inside the target repo folder.
   - **CLI (`src/cli.js`, `src/ui-cli.js`):** Colorized TTY output, `--json` machine mode, `--no-color`.
   - **MCP Server (`src/mcp.js`):** Zero-dependency stdio JSON-RPC server exposing `graveshift_scan`, `graveshift_doctor`, `graveshift_status`, `graveshift_inbox`, `graveshift_report`.
   - **Local Web Dashboard (`src/ui.js`):** `127.0.0.1`-only HTTP + SSE live control panel.
2. **Shift Orchestrator (`src/orchestrator.js`):** Durable loop managing checkpoints, file-level mutex, git-operation mutex, heartbeat ticks, retry/dead-letter transitions, quota cooldowns, drain, and crash reconciliation.
3. **1. Scout (`src/scout.js` + `src/sonar.js`):** Walks `.js .jsx .ts .tsx .mjs .cjs` directly (never trusts Sonar alone for `NOSONAR`), masks comments/strings where appropriate, applies justification filter (`KEPT_JUSTIFIED`), scores risk (`HIGH`/`MEDIUM`/`LOW`), extracts `process.env.*` **names only**, and optionally enriches with read-only SonarQube Cloud API data.
4. **2. Autopsy Crew (`src/autopsy.js` + `src/tirion.js`):** Creates one isolated worktree per item via `tirion worktree add --json`, links `node_modules` via NTFS junction on Windows (`dir` symlink elsewhere), strips exactly one silencer, and runs the real deterministic check at **$0 LLM cost**. Lane C classifies skipped tests across 3 runs.
5. **3. Surgeon — Sole Code Writer (`src/surgeon.js`):** Uses Omega's `CommandSubagentRunner`, `LocalSandbox`, and `createShellSubagentProfile` (`@future-agi/omega-core` `1.9.0`) with `inheritEnv: false` to invoke headless `tirion --prompt --format result-json --prompt-permission-mode fail-on-ask`. Routes exclusively across `FREE_LANE_ALLOWLIST`, cools down quota-exhausted lanes, retries transient exit `75`, and enforces `FORBIDDEN_ARGS` (`--allow-network`, `--yes`, `--yolo`).
6. **4. Gate + Sentinel (`src/guard.js`):** Deterministic fail-closed checks (0 LLM grading): `tirion secrets scan` diff comparison, protected path deny-list, anti-cheat diff guard, original check re-run (+ `5×` flake stability), relevant test suite, optional SonarQube PR gate, SHA-256 canonical proof receipt, approval inbox, and `gh pr create --draft` (never auto-merges).
7. **5. Reporter (`src/reporter.js` + `src/report-template.js`):** Builds self-contained offline HTML (`reports/morning-report.html`, light theme default), Markdown twin (`MORNING_REPORT.md`), and machine-readable JSON (`report-data.json`) strictly from ledger/state/receipts — never model memory. If `DISCORD_WEBHOOK_URL` is configured, posts a redacted HTTPS embed via `sendDiscordDigest()`.

---

## 3. Omega & Tirion Integration (Exact Implementation)

| Layer | Package / Binary | Exact Usage in Repo |
|---|---|---|
| **Live runtime crew, workflow & memory** | `@future-agi/omega-sdk`, `@future-agi/omega-core`, `@future-agi/omega-memory` (`1.9.0`) | Imported directly in [`src/omega-crew.js`](src/omega-crew.js): `createOmega`, `defineCrew`, `defineWorkflow`, `AgentWorkflowRunner`, `FileDurableRunStore`, and `InMemoryMemoryStore` (snapshot-persisted to `state/omega-memory.json` to avoid Windows `FileMemoryStore` symlink `EPERM`). Logs `Scout→Autopsy`, `Autopsy→Surgeon`, `Surgeon→Gate`, `Gate→Reporter` handoffs. |
| **Runtime subagent runner** | `@future-agi/omega-core` (`1.9.0`) | Imported directly in [`src/surgeon.js`](src/surgeon.js#L1): `CommandSubagentRunner`, `LocalSandbox`, `createShellSubagentProfile` (`inheritEnv: false`) |
| **Primary coding agent & runtime writer** | `tirion` CLI (Sonar) | Authored M0–M4 (`runs/build/`); invoked at runtime for `worktree add\|list\|remove`, `secrets scan`, `savings`, and headless `--prompt --format result-json --prompt-permission-mode fail-on-ask` |
| **Quality gate** | SonarQube Cloud | Automatic Analysis via [`.sonarcloud.properties`](.sonarcloud.properties) on `Team-Chappal_graveshift` (`main`: Passed, 0 issues) |

---

## 4. Module Inventory (`src/` — 22 Modules)

Runtime: **Node.js >= 22.18.0**, native ESM (`"type": "module"`), plain JavaScript, zero build step. New module added in upgrade pass:

- `src/omega-crew.js` — Live Omega runtime (`createOmega`, `defineCrew`, `defineWorkflow`, `AgentWorkflowRunner`, `FileDurableRunStore`, Windows-safe `@future-agi/omega-memory` snapshot store), 5 named agents (`Scout`, `Autopsy`, `Surgeon`, `Gate`, `Reporter`), and `omega.handoff` logging.

| Module | Lines | Primary Role & Key Exports |
|---|---:|---|
| `src/autopsy.js` | 925 | Isolated worktree proving, 3× test classification: `autopsyItem`, `runLane`, `stripSilencer`, `detectChecks`, `runCommand`, `classifyTestRuns`, `AutopsyError` |
| `src/chat-log.js` | 47 | Structured crew narrative helpers: `clipChat`, `agentSay`, `toolCall` |
| `src/cli.js` | 326 | Command router (`tui`, `start`, `resume`, `status`, `report`, `scan`, `doctor`, `init`, `ui`, `mcp`, `demo:resume`): `parseArgs`, `runCli` |
| `src/config.js` | 362 | Config merge, validation & free-lane guard: `FREE_LANE_ALLOWLIST`, `DEFAULTS`, `loadConfig`, `ConfigError` |
| `src/demo.js` | 476 | Offline zero-token pull-the-plug harness: `runDemoWorker`, `runDemoResume` |
| `src/doctor.js` | 136 | Prerequisite & key-name health check: `runDoctor` |
| `src/env.js` | 46 | `.env` autoloader (never overwrites shell vars): `graveshiftHome`, `loadDotEnv` |
| `src/guard.js` | 844 | Gate + Sentinel, anti-cheat, receipts, draft PRs: `DEFAULT_PROTECTED_PATHS`, `matchesProtectedPath`, `assertProtectedPaths`, `detectAntiCheat`, `compareSecretFindings`, `buildReceipt`, `verifyReceipt`, `openDraftPr`, `gateItem`, `GuardError` |
| `src/mcp.js` | 280 | Zero-dependency stdio MCP server: `MCP_PROTOCOL_VERSION`, `MCP_TOOLS`, `callMcpTool`, `handleMcpMessage`, `startMcpServer` |
| `src/orchestrator.js` | 677 | Durable shift loop, locks, reconcile, drain: `TERMINAL_STATES`, `ShiftOrchestrator`, `OrchestratorError` |
| `src/report-template.js` | 954 | Self-contained offline HTML renderer (light default): `escapeHtml`, `renderReportHtml` |
| `src/reporter.js` | 488 | Ledger aggregator, Markdown/HTML/JSON builders, Discord webhook: `collectReportData`, `renderMarkdown`, `renderHtml`, `buildDiscordPayload`, `sendDiscordDigest`, `buildReports`, `ReporterError` |
| `src/scout.js` | 947 | Silencer scanner, masking, justification filter, risk scorer: `SILENCER_PATTERNS`, `maskSource`, `isTypeScriptFile`, `isTestFile`, `classifyJustification`, `scoreRisk`, `extractEnvNames`, `scanSource`, `scout`, `ScoutError` |
| `src/sonar.js` | 366 | Read-only SonarQube Cloud client: `createSonarClient`, `fetchAllIssues`, `getGateStatus`, `SonarError` |
| `src/state.js` | 785 | Atomic persistence, `TRANSITIONS`, mutex locks, SHA-256 canonical JSON, redaction, JSONL store: `TRANSITIONS`, `atomicWriteJson`, `appendJsonl`, `sha256Hex`, `canonicalJson`, `redactWithCount`, `redact`, `ShiftStore`, `StateError`, `TransitionError`, `LockError` |
| `src/surgeon.js` | 647 | Omega `CommandSubagentRunner` + headless Tirion + free-lane router: `ALLOWED_ENV_VARS`, `PROVIDER_KEY_ENV_VARS`, `buildSubagentEnv`, `isAllowlistedLane`, `parseRetryAfterMs`, `isQuotaFailure`, `buildFixPrompt`, `parseResultJson`, `chooseLane`, `createOmegaRunner`, `fixItem`, `SurgeonError` |
| `src/tirion.js` | 652 | Tirion CLI wrapper (headless, worktree, secrets, savings): `tirionBin`, `parseJsonLoose`, `worktreeAdd`, `worktreeList`, `worktreeRemove`, `secretsScan`, `savings`, `summarizeUsage`, `runHeadless`, `TirionError` |
| `src/tui-bin.js` | 13 | Executable entrypoint for `graveshift-tui` |
| `src/tui.js` | 862 | Interactive slash-command TUI & live crew board: `SLASH_COMMANDS`, `runTui`, `runLauncher`, `createLiveBoard`, `renderAppFrame`, etc. |
| `src/ui-cli.js` | 199 | ANSI colorized banners, badges, lane/risk bars: `renderScanVisual`, `renderDoctorVisual`, `renderStatusVisual`, `renderDemoVisual`, `renderHelpVisual` |
| `src/ui.js` | 390 | Local `127.0.0.1` dashboard server with SSE: `openBrowserUrl`, `buildUiSnapshot`, `renderUiHtml`, `startUiServer` |

---

## 5. Configuration & Free-Lane Allowlist (`graveshift.config.json`)

Committed defaults (overridable via gitignored `graveshift.config.local.json`):

```json
{
  "target": { "dir": ".", "baseBranch": "main" },
  "shift": { "hours": 6.5, "minHours": 6, "heartbeatMinutes": 5, "idPrefix": "gs" },
  "lanes": { "A": true, "B": true, "C": true },
  "limits": {
    "maxConcurrentWriters": 1,
    "maxAttemptsPerItem": 5,
    "maxDraftPrs": 10,
    "tirionTimeoutSec": 300,
    "checkTimeoutSec": 180,
    "maxShiftCostUsd": 0.05
  },
  "modelLanes": [
    { "name": "groq-oss-120b", "profile": "groq", "model": "openai/gpt-oss-120b" },
    { "name": "freepi-deepseek", "profile": "freepi", "model": "deepseek-v4.1-flash" },
    { "name": "gemini-3.5-flash", "profile": "google", "model": "gemini-3.5-flash" },
    { "name": "gemini-3.5-flash-lite", "profile": "google", "model": "gemini-3.5-flash-lite" },
    { "name": "nemotron-lightning", "profile": "openrouter", "model": "nvidia/nemotron-3.5-lightning:free" }
  ],
  "sonar": { "hostUrl": "https://sonarcloud.io", "organization": "team-chappal", "projectKey": "Team-Chappal_graveshift" }
}
```

Any lane not present in `FREE_LANE_ALLOWLIST` or containing `fortytwo` fails config validation immediately. `maxShiftCostUsd` (`0.05`) is an emergency hard ceiling; expected and actual spend on free lanes is `$0.00`.

---

## 6. Item State Machine & Atomic Persistence

Exact `TRANSITIONS` map exported by [`src/state.js`](src/state.js):

```javascript
export const TRANSITIONS = Object.freeze({
  QUEUED: Object.freeze(['KEPT_JUSTIFIED', 'PARKED_NEEDS_USER', 'STRIPPED']),
  STRIPPED: Object.freeze(['PROVEN_CLEAN', 'PROVEN_FAILING', 'SONAR_PROVING', 'PARKED_NEEDS_USER']),
  SONAR_PROVING: Object.freeze(['PROVEN_CLEAN', 'PROVEN_FAILING', 'PARKED_NEEDS_USER']),
  PROVEN_CLEAN: Object.freeze([]),
  PROVEN_FAILING: Object.freeze(['FIXING', 'DEAD_LETTER']),
  FIXING: Object.freeze(['GATED', 'RESTORED_NEEDS_USER', 'DEAD_LETTER', 'PARKED_NEEDS_USER']),
  GATED: Object.freeze(['PR_OPENED', 'PARKED_NEEDS_USER', 'RESTORED_NEEDS_USER', 'DEAD_LETTER']),
  PR_OPENED: Object.freeze([]),
  KEPT_JUSTIFIED: Object.freeze([]),
  PARKED_NEEDS_USER: Object.freeze([]),
  RESTORED_NEEDS_USER: Object.freeze([]),
  DEAD_LETTER: Object.freeze([])
});
```

### Atomic Write Protocol
1. Serialize JSON.
2. Write `file + ".tmp-<pid>-<counter>"` in the same directory.
3. `fsync` the file descriptor.
4. `rename` over the target file (atomic on same-volume NTFS/POSIX).
5. Best-effort directory `fsync`.
6. Append redacted event line to `runs/<shiftId>.jsonl`.

### Crash Recovery (`demo:resume` + `demo:kill` Verified)
On restart, `ShiftOrchestrator` reloads `shift-state.json`, `secrets-baseline.json`, `omega-memory.json`, and `omega-durable-runs.json`, reconciles active worktrees with `tirion worktree list --json`, skips all terminal/finished items, continues `STRIPPED`/`FIXING` items from their next unfinished step, and logs `shift.resume`. `npm run demo:resume` is the offline $0 simulated-exit harness; `npm run demo:kill` performs a real `taskkill /T /F` (win32) or `SIGKILL` (POSIX) while an item is `STRIPPED`/`FIXING`.

---

## 7. Security Summary (Full Details in [`docs/SECURITY.md`](docs/SECURITY.md))

- **Honest Windows limit:** Omega `LocalSandbox` on `win32` does **not** enforce OS-level network/filesystem isolation. Use **WSL2 (Linux)** or **Docker** for OS-level confinement.
- **Compensating layers enforced:** `inheritEnv: false` + 11 non-secret OS vars + 3 optional provider keys; `--prompt-permission-mode fail-on-ask`; `FORBIDDEN_ARGS` (`--allow-network`, `--yes`, `--yolo`); free-lane allowlist; 13 protected-path globs; anti-cheat diff guard; pre-push `tirion secrets scan` diff; regex redaction on every log/receipt/report/Discord embed; `127.0.0.1` dashboard binding with `/api/scan` confined to workspace root; draft PRs only, never auto-merge.

---

## 8. Repository Layout

```text
graveshift/
├── llms.txt                     ← AI-agent entrypoint & fact index
├── README.md                    ← Landing page, judges table, screenshots
├── ARCHITECTURE.md              ← This as-built architecture spec
├── GUIDE.md                     ← Concise user & setup guide
├── SUBMISSION_CHECKLIST.md      ← Final hackathon checklist
├── AGENTS.md                    ← Binding rules auto-loaded by Tirion
├── .sonarcloud.properties       ← Active SonarQube Cloud Automatic Analysis config
├── sonar-project.properties     ← CLI/CI scanner mirror
├── graveshift.config.json       ← Committed defaults (5 free model lanes)
├── .env.example                 ← Variable names only (no secret values)
├── src/                         ← 22 native ESM modules (includes omega-crew.js)
├── test/                        ← 18 node:test suites (127/127 passing) + 2 fixtures
├── demo-target/                 ← Zero-token offline crash-recovery fixture
├── runs/
│   ├── gs-20261222-060508.jsonl ← 6h 34m 21s live overnight ledger (2,575 events, unchanged)
│   ├── gs-20261223-202131.jsonl ← live target shift ledger (incomplete; terminated early, no shift.end)
│   ├── demo-*.jsonl             ← Offline demo:resume logs
│   ├── demo-kill-*.jsonl        ← Real taskkill/SIGKILL demo:kill log (52 events)
│   ├── gs-livefix-*.jsonl       ← Local 6-silencer live fixture proof (62 events, disclosed)
│   └── build/                   ← 121 Tirion build session artifacts (+ attempts/)
├── reports/
│   ├── overnight/               ← Original live shift HTML/MD/JSON (unchanged)
│   ├── demo/                    ← Offline demo:resume HTML/MD/JSON
│   ├── demo-kill/               ← Real demo:kill HTML/MD/JSON
│   └── live-fixture/            ← Local live fixture proof HTML/MD/JSON
└── docs/
    ├── README.md                ← Documentation portal
    ├── PROOFS.md                ← Forensic audit dossier (all numbers & root causes)
    ├── SECURITY.md              ← Security model & Windows confinement analysis
    ├── RUNBOOK.md               ← Operations, Discord, MCP, Sonar, troubleshooting
    ├── SUBMISSION.md            ← Submission form values & scorecard map
    ├── FEEDBACK.md              ← Tirion & Omega product feedback
    ├── DEMO.md                  ← 2:54 video shot list
    ├── SOCIAL.md                ← X & LinkedIn copy
    ├── RULES.md / SCHEDULE.md / JUDGES.md / FAQ.md
    └── assets/                  ← architecture.png, .excalidraw, demo/tui/report/discord/sonar jpgs
```

---

## 9. AI Tooling Disclosure (per Hackathon FAQ)

- **Primary builder:** **Tirion** (Sonar) — authored **M0–M4** (`config.js`, `state.js`, `tirion.js`, `sonar.js`, `scout.js`, `autopsy.js`, and tests). Session artifacts are archived in [`runs/build/`](runs/build/) (`121` files, including failed attempts kept honestly in `runs/build/attempts/`).
- **Auxiliary tools:** **T3 Code / OpenCode** — hackathon research, architecture/spec writing, test runs, code review, docs, M2–M4 bugfixes, and completing **M5–M8** (`surgeon.js`, `guard.js`, `orchestrator.js`, `cli.js`, `reporter.js`, TUI, MCP server, web dashboard, and tests) after free-tier API quota limits blocked further Tirion sessions.
- **Agent runtime:** **Omega** (`@future-agi/omega-core` `1.9.0`) in [`src/surgeon.js`](src/surgeon.js#L1).
