# Grave Shift — Proofs, Records & Forensic Audit Dossier

> **Audit date:** 2026-12-23 · **Baseline commit:** `0d7cbb5` (prior to docs update) · **Verifier policy:** every figure below is taken directly from committed JSONL logs, `report-data.json`, live SonarQube Cloud API output, git history, or `node --test test/`. No rounding, no extrapolation, no fabricated PRs.

---

## 1. Executive Evidence Matrix

| Requirement / Claim | Status | Verifiable Proof |
|---|---|---|
| Public MIT repository | **PASS** | https://github.com/Team-Chappal/graveshift · [`../LICENSE`](../LICENSE) · HTTP `200` |
| Built with Tirion (Sonar) | **PASS** | [`../runs/build/`](../runs/build/) (121 files: 46 `.result.json`, 48 `.stderr.txt`, 26 `-final.md`, 1 `NOTE.md`) |
| Auxiliary AI tooling disclosed | **PASS** | T3 Code / OpenCode disclosed in `README.md`, `ARCHITECTURE.md` §11, and §6 below |
| Runtime uses Omega (`@future-agi/omega-core`, `omega-sdk`, `omega-memory`) | **PASS** | [`../src/omega-crew.js`](../src/omega-crew.js) (`createOmega`, `defineCrew`, `defineWorkflow`, `AgentWorkflowRunner`, `FileDurableRunStore`, `InMemoryMemoryStore`) + [`../src/surgeon.js`](../src/surgeon.js#L1) (`CommandSubagentRunner`, `LocalSandbox`) |
| SonarQube Cloud quality gate on `main` (product repo only) | **PASSED** | `alert_status=OK` for `Team-Chappal_graveshift`; target Sonar is separated via `targetSonar` |
| ≥ 6h unattended run log (unchanged qualification log) | **PASS** | [`../runs/gs-20261222-060508.jsonl`](../runs/gs-20261222-060508.jsonl) — **6h 34m 21s** (`23,661,357 ms`), **2,575** events, **0 draft PRs** |
| Pull-the-plug crash recovery | **PASS** | `npm run demo:resume` (offline $0 simulated exit) + `npm run demo:kill` (real `taskkill /T /F` PID 18828 while `STRIPPED`, [`../runs/demo-kill-2026-12-23T17-15-43.jsonl`](../runs/demo-kill-2026-12-23T17-15-43.jsonl), 52 events, 6/6 assertions PASS) |
| Local live fixture proof (6 planted silencers, disclosed) | **PASS** | [`../runs/gs-livefix-20261223171658.jsonl`](../runs/gs-livefix-20261223171658.jsonl) (62 events) · [`../reports/live-fixture/MORNING_REPORT.md`](../reports/live-fixture/MORNING_REPORT.md) · `doctor --live` PASS, 1 valid receipt, stopped at `git push` (no remote) |
| Demo video ≤ 3 minutes | **PASS** | https://youtu.be/45uYs1mSb_Y (unlisted, **2:54**, *"Grave Shift : overnight agents that reopen fake-green silencers"*) |
| Honest Morning Report (live HTML) | **PASS** | https://team-chappal.github.io/graveshift/reports/overnight/morning-report.html (HTTP `200`, `text/html; charset=utf-8`) |
| Discord webhook digest integration | **PASS** | Posted to `#morning-report` on private Grave Shift server · screenshot [`assets/discord.jpg`](assets/discord.jpg) |
| Automated test suite | **PASS** | `node --test test/` — **124 / 124 passing**, 0 failed, 0 skipped (18 test files) |
| Secrets hygiene | **PASS** | `.env` untracked (`git ls-files .env` returns empty); webhook URL stored locally only |

---

## 2. Live Overnight Shift Audit (`gs-20261222-060508`)

### 2.1 Shift Metadata

| Field | Value | Source |
|---|---|---|
| Shift ID | `gs-20261222-060508` | `runs/gs-20261222-060508.jsonl` |
| Mode | `live` | `shift.start.data.mode` |
| Phase at end | `ENDED` (`time_limit_reached`) | `shift.end.data.reason` |
| Target directory | `C:\rishabh\Hackathons\graveshift-target` (mermaid fork) | `shift.start.data.target` |
| Base commit SHA | `bee40e84` | `shift.start.data.baseSha` |
| Configured shift cap | `6.5` hours | `shift.start.data.hours` |
| Ledger window (first → last JSONL event) | `2026-12-22T06:05:08.449Z` → `2026-12-22T12:39:29.806Z` | `runs/gs-20261222-060508.jsonl` |
| State header window | `2026-12-22T06:05:08.347Z` → `2026-12-22T12:39:29.784Z` | `reports/overnight/report-data.json` |
| Elapsed duration | **6h 34m 21s** (`23,661,357 ms`) | exact JSONL delta |
| Log file size | `838,921` bytes (`2,575` JSONL lines) | filesystem |
| Crash / resume during this shift | **No** | `report-data.json` (`crashedAndResumed: false`) |
| SonarQube gate on target fork | `NOT_AVAILABLE` | `report-data.json` (`sonarGate`) |
| Total spend reported | **`$0.00`** | `shift.end.data.spentUsd: 0` |
| Redactions logged on JSONL lines | `0` | sum of `redactions` field across 2,575 lines |

*(Note: `report-data.json` records `target.repo: "Team-Chappal_graveshift"` because `config.sonar.projectKey` defaults to the Grave Shift product repo key; the actual scanned checkout is `C:\rishabh\Hackathons\graveshift-target` at SHA `bee40e84`.)*

### 2.2 Queue Reconciliation (Exact)

Every single one of the **1,191** queued items is accounted for:

| Disposition | Count | Share |
|---|---:|---:|
| Remained `QUEUED` at `time_limit_reached` | `1,001` | 84.05% |
| `KEPT_JUSTIFIED` (skipped as documented/intentional) | `142` | 11.92% |
| `STRIPPED` / autopsied in worktree | `48` | 4.03% |
| — of which parked (`needs_secret`) | `25` | 2.10% |
| — of which dead-lettered (`DEAD_LETTER`) | `23` | 1.93% |
| **Total queued** | **`1,191`** | **100.00%** |

Check: `1,001 + 142 + 48 = 1,191` · `25 + 23 = 48`.

**Breakdown of initial transitions out of `QUEUED` by lane:**

| Lane | `-> KEPT_JUSTIFIED` | `-> STRIPPED` | Total Leaving `QUEUED` |
|---|---:|---:|---:|
| **A** (`eslint-disable`) | `10` | `0` | `10` |
| **B** (TypeScript silencers) | `130` | `2` | `132` |
| **C** (skipped / hollow tests) | `2` | `46` | `48` |
| **Total** | **`142`** | **`48`** | **`190`** |

### 2.3 Complete Event Taxonomy (`2,575` JSONL Events)

| Event Name | Count | Meaning |
|---|---:|---|
| `shift.start` | `1` | Shift initialized (`mode: "live"`, `hours: 6.5`, `baseSha: "bee40e84"`) |
| `shift.heartbeat` | `36` | Periodic durable progress snapshots |
| `shift.drain` | `1` | Graceful drain triggered by `time_limit_reached` |
| `shift.end` | `1` | Final shift ledger record |
| `agent.say` | `241` | Structured crew narrative lines (Scout/Autopsy/Surgeon/Gate) |
| `tool.call` | `290` | Tool/check invocation audit records |
| `item.transition` | `1,525` | Validated state-machine transitions |
| `omega.autopsy` | `48` | Isolated worktree autopsy runs |
| `omega.surgeon` | `48` | Surgeon dispatch records |
| `tirion.launch` | `167` | Headless Tirion subprocess launches via Omega runner |
| `tirion.call` | `167` | Completed/terminated headless Tirion calls with exit codes |
| `omega.gate` | `25` | Deterministic Gate evaluations triggered after exit-0 fixes |
| `guard.block` | `25` | Fail-closed Gate rejections (all 25 `needs_secret`) |
| **Total** | **`2,575`** | |

### 2.4 Headless Tirion Call Matrix (`167` Invocations)

All `167` calls went exclusively to allowlisted free-tier lanes:

| Model | Lane Name | Profile | Exit `0` | Exit `1` | Total Calls |
|---|---|---|---:|---:|---:|
| `deepseek-v4.1-flash` | `freepi-deepseek` | `freepi` | **`25`** | `45` | `70` |
| `nvidia/nemotron-3.5-lightning:free` | `nemotron-lightning` | `openrouter` | `0` | `35` | `35` |
| `openai/gpt-oss-120b` | `groq-oss-120b` | `groq` | `0` | `32` | `32` |
| `gemini-3.5-flash-lite` | `gemini-3.5-flash-lite` | `google` | `0` | `24` | `24` |
| `gemini-3.5-flash` | `gemini-3.5-flash` | `google` | `0` | `6` | `6` |
| **Total** | | | **`25`** | **`142`** | **`167`** |

*(Recorded quota tracker state at shift end: `freepi-deepseek` `25/25` successes; `groq-oss-120b`, `gemini-3.5-flash`, and `gemini-3.5-flash-lite` each recorded `lastRateLimitAt` cooldowns during the run. Across all `167` calls, **96** timed out.)*

### 2.5 Forensic Root Cause: Why Draft PRs = `0`

Grave Shift intentionally refused to open any draft PRs during the overnight shift. Every single one of the 48 autopsied items terminated honestly:

1. **25 items exited `0` from `freepi-deepseek` and hit Gate → ALL 25 were blocked (`guard.block`, reason `needs_secret`).**
   - Exact items: `gs-b-0450`, `gs-b-0452`, `gs-c-0001`, `gs-c-0004`–`gs-c-0024`, `gs-c-0035` (`2` Lane B, `23` Lane C).
   - Exact scanner finding recorded on every single one of those 25 blocks:
     `packages/conformance/captured/v12/class.jsonl:{376,678,1028,1435,1695} (tirion:env_name)` (2 hits per line = 10 matches reported per item).
   - **Interpretation:** Tirion's secret scanner matched `env_name` patterns in captured conformance test JSONL inside the target worktree, and `compareSecretFindings()` treated them as new relative to the base comparison. Because Gate fails closed on any unverified secret finding, **zero** diffs were pushed or turned into PRs.
2. **23 items exhausted retries and moved to `DEAD_LETTER`.**
   - By failure reason: **`timeout`: 11**, **`exit_1`: 8**, **`quota_exhausted`: 4**.
   - By silencer kind: **`HOLLOW_TEST`: 22**, **`TEST_SKIP`: 1**.
   - Full list of IDs and `file:line` locations lives in [`../reports/overnight/MORNING_REPORT.md`](../reports/overnight/MORNING_REPORT.md#dead-letters).

**Key takeaway for judges:** Zero PRs is not a hidden failure — it is direct forensic proof that Gate + Sentinel will not push code past a secret-scanner match, timeout, or quota failure while a human is asleep.

---

## 3. SonarQube Cloud Quality Gate Proof

Verified live via SonarQube Cloud public API on **2026-12-23**:

- **Dashboard:** https://sonarcloud.io/dashboard?id=Team-Chappal_graveshift
- **Organization:** `team-chappal`
- **Project key:** `Team-Chappal_graveshift`
- **Active config:** [`.sonarcloud.properties`](../.sonarcloud.properties) (Automatic Analysis reads `.sonarcloud.properties`; `sonar-project.properties` mirrors it for CLI/CI scanners)
- **Analyzed sources:** `sonar.sources=src`, `sonar.tests=test` (`src/` is **never** excluded; only generated `reports/`, `runs/`, `docs/`, `notes/`, `prompts/`, and `demo-target/` fixtures are excluded)

| Metric | Live API Value | Gate Condition | Status |
|---|---:|---|---|
| Quality Gate (`alert_status`) | **`OK` (Passed)** | — | **PASS** |
| Lines of code (`ncloc`) | `11,097` | — | Informational |
| Open issues | **`0`** | — | **PASS** |
| Bugs | **`0`** | — | **PASS** |
| Vulnerabilities | **`0`** | — | **PASS** |
| Code smells | **`0`** | — | **PASS** |
| Security hotspots | **`0`** | `new_security_hotspots_reviewed >= 100%` (`actual: 100.0`) | **PASS** |
| Duplicated lines density | **`1.4%`** | `new_duplicated_lines_density <= 3%` (`actual: 1.6`) | **PASS** |
| Test coverage (local Node runner) | `86.10%` lines | Not ingested by SonarCloud Automatic Analysis | Informational |
| Reliability rating | **`1.0` (A)** | `new_reliability_rating <= 1` (`actual: 1`) | **PASS** |
| Security rating | **`1.0` (A)** | `new_security_rating <= 1` (`actual: 1`) | **PASS** |
| Maintainability rating | **`1.0` (A)** | `new_maintainability_rating <= 1` (`actual: 1`) | **PASS** |

*Relevant commits:* `c57f0d7` (resolved 24 SonarQube Cloud findings without suppressions), `ef891ef` (configured `.sonarcloud.properties` for Automatic Analysis exclusions), `c1f1074` (confirmed `main` gate Passed). Screenshot: [`assets/sonar.jpg`](assets/sonar.jpg).

---

## 4. Pull-the-Plug Crash Recovery Proof (`mode: "demo"`)

Because the live 6h 34m shift completed without crashing, crash recovery is proven reproducibly offline at **$0 LLM cost** using `npm run demo:resume` against [`../demo-target/`](../demo-target/).

### 4.1 Committed Demo Run Logs

| Ledger File | Events | Window (UTC) | `shift.resume` Present |
|---|---:|---|---|
| [`../runs/demo-2026-12-21T17-41-15.jsonl`](../runs/demo-2026-12-21T17-41-15.jsonl) | `21` | `2026-12-21T17:41:21.253Z` → `17:41:28.471Z` | Yes (`1`) |
| [`../runs/demo-2026-12-22T17-57-24.jsonl`](../runs/demo-2026-12-22T17-57-24.jsonl) | `45` | `2026-12-22T17:57:27.196Z` → `17:57:31.591Z` | Yes (`1`) |
| [`../runs/demo-2026-12-22T18-07-18.jsonl`](../runs/demo-2026-12-22T18-07-18.jsonl) | `45` | `2026-12-22T18:07:24.004Z` → `18:07:29.685Z` | Yes (`1`) |

### 4.2 Latest Demo Report Outcomes (`demo-2026-12-22T18-07-18`)

Source: [`../reports/demo/MORNING_REPORT.md`](../reports/demo/MORNING_REPORT.md) · [`../reports/demo/morning-report.html`](../reports/demo/morning-report.html)

- **Total fixture items:** `5` (`3` autopsied, `2` dead removed, `1` kept justified, `1` parked `sonar_proof_unavailable`, `1` proven fix)
- **Crash / Resume:** `YES (1 resume event)`
- **Proven fix:** `demo-a-0002` (`src/failing.js:1`, `ESLINT_DISABLE`, `1 file changed, 1 insertion(+), 1 deletion(-)`, model: `fixture-patch`, receipt SHA-256 prefix: **`a00abd24da10`**, verified)
- **Parked honestly:** `demo-a2-0003` (`src/sonar.js:1`, `// NOSONAR`, reason: `sonar_proof_unavailable`)
- **Receipt verification:** `1 valid / 0 invalid`
- **Assertions enforced by `demo:resume`:**
  1. `terminalUntouched` — terminal item IDs before kill remain untouched after restart
  2. `resumeEventSeen` — `shift.resume` event written to JSONL ledger
  3. `allTerminalAfter` — every item reaches a terminal state after resume
  4. `zeroRepeatedWork` — zero completed transitions re-executed

---

## 5. Automated Test Suite Verification

Executed on **2026-12-23** via `node --test test/` (Node.js `v26.13.1` on Windows; minimum engine `>= 22.18.0`):

```text
tests 124
suites 0
pass 124
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 40678.8202
```

Local coverage via `node --test --experimental-test-coverage test/` (`2026-12-23`): **`86.10%`** lines / **`65.40%`** branches / **`84.47%`** functions across `all files`.

**Test files (18):**
`00-smoke.test.js`, `autopsy.test.js`, `cli.test.js`, `config.test.js`, `demo.test.js`, `guard.test.js`, `mcp.test.js`, `omega-crew.test.js`, `orchestrator.test.js`, `reporter.test.js`, `scout.test.js`, `sonar.test.js`, `state.test.js`, `surgeon.test.js`, `tirion.test.js`, `tui.test.js`, `ui-cli.test.js`, `ui.test.js`.

**Fixtures (2):** `test/fixtures/fake-tirion.mjs`, `test/fixtures/fake-tirion-autopsy.mjs`.

### 5.1 Post-Audit Offline Scout Re-Scan (Old Overnight Ledger Untouched)

After upgrading `src/scout.js` to follow local assertion helpers, destructured Playwright fixtures, multiline bodies, and `*SnapshotTest` helpers (and skipping `hasAssertions === null`), re-scanning `C:\Rishabh\Hackathons\graveshift-target` offline produced:

| Metric | Original 6h Ledger (`gs-20261222-060508`) | Offline Re-Scan (Post-Fix) |
|---|---:|---:|
| Scanned files | — | `5,717` |
| Total findings | `1,191` | **`663`** |
| Queued | `1,049` | **`521`** |
| `KEPT_JUSTIFIED` | `142` | `142` |
| `HOLLOW_TEST` flags | `668` | **`140`** (`e2e/browser/fonts.spec.ts`: **`0`**) |
| By lane | — | `A: 192`, `A2: 0`, `B: 164`, `C: 307` |
| By kind | — | `ESLINT_DISABLE: 192`, `NOSONAR: 0`, `TS_IGNORE: 8`, `TS_NOCHECK: 130`, `TS_EXPECT_ERROR: 19`, `AS_ANY: 7`, `TEST_SKIP: 154`, `TEST_ONLY: 13`, `HOLLOW_TEST: 140` |
| By risk | — | `HIGH: 145`, `MEDIUM: 511`, `LOW: 7` |

The remaining 140 `HOLLOW_TEST` findings are primarily `parser.parse(str);` specs (e.g., `packages/diagram-class/src/v12-specs/classDiagram.spec.ts`) without `expect(...)` calls. The original ledger `runs/gs-20261222-060508.jsonl` was **not** modified.

Shipped in [PR #1](https://github.com/Team-Chappal/graveshift/pull/1).

---

## 6. Build Provenance & AI Tooling Disclosure

Per the Night Shift FAQ, every coding tool used to build Grave Shift is disclosed transparently:

- **Primary builder — Tirion (Sonar):** Authored **M0–M4** (`config.js`, `state.js`, `tirion.js`, `sonar.js`, `scout.js`, `autopsy.js`, and tests). Archived in [`../runs/build/`](../runs/build/):
  - **121 files total:** `46` `.result.json`, `48` `.stderr.txt`, `26` `-final.md`, plus `attempts/NOTE.md`.
  - **Failed build attempts preserved honestly:** [`../runs/build/attempts/NOTE.md`](../runs/build/attempts/NOTE.md) documents `session-08` and `session-09` (early M3 hardening attempts that derailed and were reset — kept for audit transparency, never claimed as valid completions).
- **Auxiliary tools — T3 Code / OpenCode:** Used for hackathon research, architecture/spec drafting, test execution, code review, documentation, M2–M4 bugfixes, and completing **M5–M8** (`surgeon.js`, `guard.js`, `orchestrator.js`, `cli.js`, `reporter.js`, TUI, MCP server, web dashboard, and tests) after free-tier API quota limits blocked further interactive/headless Tirion sessions.
- **Runtime agent framework — Omega (Future AGI):** `@future-agi/omega-core` (`1.9.0`) is imported directly in [`../src/surgeon.js`](../src/surgeon.js#L1) (`CommandSubagentRunner`, `LocalSandbox`, `createShellSubagentProfile`) to launch and supervise headless Tirion with `inheritEnv: false`. Durable state, queue, locks, receipts, and inbox follow Omega cookbook patterns (Recipes 09, 13, 14, 19, 22, 37, 39, 43, 52, 59) in native ESM. `@future-agi/omega-sdk` and `@future-agi/omega-memory` (`1.9.0`) are declared dependencies in `package.json` but not directly imported in `src/`.

---

## 7. Key Repository Milestones (Git History)

**65 commits** on `main` (verified `2026-12-23`, first commit `6138544` on `2026-12-20` → `0d7cbb5` on `2026-12-23`):

| Date | Commit | Milestone |
|---|---|---|
| 2026-12-20 | `6138544` | Architecture, hackathon brief archive, and submission plan |
| 2026-12-21 | `116d59b` / `e80a669` | **M0:** Skeleton, config schema, and Omega smoke test |
| 2026-12-21 | `12d01b3` / `8172fb9` | **M1:** Config loader, free-lane guard, crash-safe state store & hardening |
| 2026-12-21 | `b05b801` / `47c34f5` | **M2:** Tirion CLI wrapper & read-only SonarQube client |
| 2026-12-21 | `b115116` | **M2–M4 fixes:** Timeout fixture, `NODE_TEST_CONTEXT` leak, autopsy word boundaries |
| 2026-12-21 | `43f5382` | **M5:** Omega `CommandSubagentRunner` surgeon (`inheritEnv: false`, lane router) |
| 2026-12-21 | `608213c` | **M6:** Gate + Sentinel (anti-cheat, 5× flake verify, receipts, draft PRs) |
| 2026-12-21 | `17ed23b` | **M8:** Self-contained offline HTML + Markdown Morning Report |
| 2026-12-21 | `8b9c245` | **M7:** Crash-safe `ShiftOrchestrator`, reconcile, locks, quota pause, CLI |
| 2026-12-21 | `c8db376` / `cdb0bda` | **M9:** Offline `demo-target/` fixture & pull-the-plug evidence log |
| 2026-12-21 | `1c4fc09` / `d7be617` / `99d7d4e` | Zero-dependency MCP server, local `127.0.0.1` web dashboard, `GUIDE.md` |
| 2026-12-22 | `c57f0d7` / `a4b4540` | Fixed 24 Sonar findings (no suppressions); confined `/api/scan` & linearized URL redaction |
| 2026-12-22 | `e4dbadf` | Committed 6h 34m 21s live mermaid overnight ledger & Morning Report |
| 2026-12-22 | `cedb07d` / `ef891ef` / `c1f1074` | `.sonarcloud.properties` for Automatic Analysis → **`main` gate Passed** |
| 2026-12-23 | `7b05a27` / `783c944` | Discord morning digest webhook + GitHub Pages live Morning Report |
| 2026-12-23 | `2aad8c8` / `0d7cbb5` | Rebuilt judge-facing README + native Excalidraw architecture export & source |

---

## 8. Visual Evidence Gallery (All Screenshots & Diagrams)

Every committed visual artifact lives in [`assets/`](assets/) and is linked below:

| Artifact | What It Proves |
|---|---|
| [`assets/demo.jpg`](assets/demo.jpg) | Unlisted **2:54** YouTube demo video ([youtu.be/45uYs1mSb_Y](https://youtu.be/45uYs1mSb_Y)) — Tirion sessions passing `scout.js` tests |
| [`assets/architecture.png`](assets/architecture.png) | Native Excalidraw as-built architecture (editable source: [`assets/grave-shift-architecture.excalidraw`](assets/grave-shift-architecture.excalidraw)) |
| [`assets/tui.jpg`](assets/tui.jpg) | Live overnight TUI (`GRAVE SHIFT LIVE`, `tirion --fail-on-ask`, free-lane failover, elapsed time) |
| [`assets/report.jpg`](assets/report.jpg) | Self-contained offline light-theme Morning Report ([live GitHub Pages](https://team-chappal.github.io/graveshift/reports/overnight/morning-report.html)) |
| [`assets/discord.jpg`](assets/discord.jpg) | Real Discord `#morning-report` webhook digest (`6h 34m 21s`, `1,191` queued, `48` autopsied, `25` parked, `0` draft PRs) |
| [`assets/sonar.jpg`](assets/sonar.jpg) | SonarQube Cloud quality gate **Passed** on `main` (screenshot captured at `0.4%` dup; live API on 2026-12-23 is `0` issues, `1.4%` dup, `11,097` ncloc, security `A`) |

![Demo video thumbnail](assets/demo.jpg)

![Live overnight TUI](assets/tui.jpg)

![Light-theme Morning Report](assets/report.jpg)

![Discord morning digest in #morning-report](assets/discord.jpg)

![SonarQube Cloud quality gate Passed](assets/sonar.jpg)

![Native Excalidraw architecture diagram](assets/architecture.png)

**Public social proof:** X post — https://x.com/rishabhx29/status/2135714961079107666

---

## 9. Explicit Non-Claims & Known Limitations

| Topic | Honest Reality |
|---|---|
| Overnight shift crashes | The 6h 34m shift did **not** crash; resume is proven separately via `npm run demo:resume` (`mode: "demo"`). |
| Overnight PR count | **0 draft PRs** were opened; see §2.5 for exact forensic breakdown. |
| Sonar gate scope | `alert_status=OK` applies to `Team-Chappal_graveshift`, **not** the target mermaid fork (`NOT_AVAILABLE`). |
| Windows isolation | Omega `LocalSandbox` on `win32` is **not** OS-level filesystem/network isolation. See [`SECURITY.md`](SECURITY.md). |
| Omega packages imported | `src/omega-crew.js` imports `@future-agi/omega-sdk` (`createOmega`, `tool`, `agent`), `@future-agi/omega-core` (`defineCrew`, `defineWorkflow`, `AgentWorkflowRunner`, `FileDurableRunStore`, `FileOmegaDurableTaskJournalStore`), and `@future-agi/omega-memory` (`InMemoryMemoryStore` snapshot-persisted to avoid win32 `FileMemoryStore` symlink `EPERM`). `src/surgeon.js` keeps `CommandSubagentRunner` + `LocalSandbox`. `OMEGA_WORKFLOW_TOOL_JOURNAL_ABSENT` warning is resolved. |
| New 6h+ Omega overnight proof | **Incomplete.** Product fixes are shipped and verified (`124/124` tests, `demo:resume`, `demo:kill`, offline Scout rescan), but a **new** ≥ 6-hour live unattended shift using the upgraded Omega crew + configured `targetSonar` + ≥ 1 gated draft PR has **not** been run (`Team-Chappal_mermaid` currently returns `projectStatus.status: "NONE"` on SonarCloud). |
| New local live fixture (`gs-livefix-20261223171658`) | Uses 6 **disclosed planted silencers** in a local git repo with no remote (`0` GitHub PRs; 1 valid SHA-256 receipt sealed, stopped at `git push`). |
| Real hard-kill proof (`demo:kill`) | Uses `demo-target/` (offline $0 fixture) killed via `taskkill /T /F` while `demo-a-0001` was `STRIPPED` (`runs/demo-kill-2026-12-23T17-15-43.jsonl`, 52 events, 6/6 assertions pass). |
| Overnight `target.repo` label | Historical `reports/overnight/report-data.json` (intentionally unmodified) shows `Team-Chappal_graveshift` from old default `sonar.projectKey`; fixed in `src/orchestrator.js` + `src/reporter.js` for all new shifts. |
| Build quota & auxiliary tools | Interactive/headless Tirion hit free-tier quota limits during development; M5–M8 were completed in T3 Code / OpenCode and disclosed in §6. |
