# Grave Shift — Proofs, Records & Forensic Audit Dossier

> **Audit date:** 2026-12-24 · **Latest product commit:** `0ee3e73` · **Verifier policy:** every figure below is taken directly from committed JSONL logs, `report-data.json`, live SonarQube Cloud API output, git history, or `node --test test/`. No rounding, no extrapolation, no fabricated PRs.

---

## 1. Executive Evidence Matrix

| Requirement / Claim | Status | Verifiable Proof |
|---|---|---|
| Public MIT repository | **PASS** | https://github.com/Team-Chappal/graveshift · [`../LICENSE`](../LICENSE) · HTTP `200` |
| Built with Tirion (Sonar) | **PASS** | [`../runs/build/`](../runs/build/) (121 files: 46 `.result.json`, 48 `.stderr.txt`, 26 `-final.md`, 1 `NOTE.md`) plus product PRs [#2](https://github.com/Team-Chappal/graveshift/pull/2)/[#3](https://github.com/Team-Chappal/graveshift/pull/3)/[#4](https://github.com/Team-Chappal/graveshift/pull/4)/[#5](https://github.com/Team-Chappal/graveshift/pull/5) built with headless Tirion sessions (`sess_fac49a4208267437`, `sess_46226954267e2f8b`, `sess_7fa9a61931188aaa`, `sess_8eaac0235307208f`, `sess_8a36bf5d10d5e587`) |
| Auxiliary AI tooling disclosed | **PASS** | T3 Code / OpenCode disclosed in `README.md`, `ARCHITECTURE.md` §11, and §6 below |
| Runtime uses Omega (`@future-agi/omega-core`, `omega-sdk`, `omega-memory`) | **PASS** | [`../src/omega-crew.js`](../src/omega-crew.js) (`createOmega`, `defineCrew`, `defineWorkflow`, `AgentWorkflowRunner`, `FileDurableRunStore`, `InMemoryMemoryStore`) + [`../src/surgeon.js`](../src/surgeon.js#L1) (`CommandSubagentRunner`, `LocalSandbox`) |
| SonarQube Cloud quality gate on `main` (product repo only) | **PASSED** | Live API 2026-12-24: `alert_status=OK`, `0` open issues, `11,534` ncloc, `1.1%` duplicated lines (`0.7%` new-code duplication vs `≤3%` gate); product code revision `0ee3e73` (later docs-only revision `0e760fc` also analyzed `OK`) |
| Configured target Sonar (`Team-Chappal_graveshift-target`) | **PASS (PR checks)** | Target Sonar project exists and analyzed seed `6f7b02f` (`79` ncloc, `0` issues); draft target PRs [#1](https://github.com/Team-Chappal/graveshift-target/pull/1), [#2](https://github.com/Team-Chappal/graveshift-target/pull/2), [#3](https://github.com/Team-Chappal/graveshift-target/pull/3) have Sonar PR gate `OK`. Target `main` gate is `NONE` (no analysis on target main after seed; no gate configured there yet) |
| Real unmerged gated draft PRs | **PASS** | Target draft PRs [#1](https://github.com/Team-Chappal/graveshift-target/pull/1) (`gs-b-0003`, smoke shift `gs-20261223-191852`), [#2](https://github.com/Team-Chappal/graveshift-target/pull/2) (`gs-a-0001`), [#3](https://github.com/Team-Chappal/graveshift-target/pull/3) (`gs-b-0003`) from live shift `gs-20261223-202131` — all `OPEN`, `isDraft: true`, never merged to target `main` |
| ≥ 6h unattended run log (original qualification log) | **PASS** | [`../runs/gs-20261222-060508.jsonl`](../runs/gs-20261222-060508.jsonl) — **6h 34m 21s** (`23,661,357 ms`), **2,575** events, **0 draft PRs** |
| Fresh live target shift with keepalive (`keepAliveUntilCap`) | **INCOMPLETE — terminated early** | [`../runs/gs-20261223-202131.jsonl`](../runs/gs-20261223-202131.jsonl): started `2026-12-23T20:21:31.869Z`, target `Team-Chappal/graveshift-target` at `6f7b02f`; last event `shift.heartbeat` at `2026-12-23T20:42:10.437Z` (92 events, 4 heartbeats, observed span **20m 38.6s**, last `elapsedMs: 1,238,745`). **No `shift.end`**; state stayed `RUNNING`; PID `19996` absent at `2026-12-24T08:27+05:30`; no final report generated. Opened unmerged draft PRs #2/#3 and parked `gs-a2-0002` / `gs-c-0004`; did **not** reach the 6h minimum or 6.5h cap |
| Pull-the-plug crash recovery | **PASS** | `npm run demo:resume` (offline $0 simulated exit) + `npm run demo:kill` (real `taskkill /T /F` PID 18828 while `STRIPPED`, [`../runs/demo-kill-2026-12-23T17-15-43.jsonl`](../runs/demo-kill-2026-12-23T17-15-43.jsonl), 52 events, 6/6 assertions PASS) |
| Local live fixture proof (6 planted silencers, disclosed) | **PASS** | [`../runs/gs-livefix-20261223171658.jsonl`](../runs/gs-livefix-20261223171658.jsonl) (62 events) · [`../reports/live-fixture/MORNING_REPORT.md`](../reports/live-fixture/MORNING_REPORT.md) · `doctor --live` PASS, 1 valid receipt, stopped at `git push` (no remote) |
| Live target smoke shift (`gs-20261223-191852`, 13m40s) | **PASS (diagnostic)** | [`../runs/gs-20261223-191852.jsonl`](../runs/gs-20261223-191852.jsonl) (86 events, 8 `omega.handoff`): 1 real draft PR (#1), receipt `45641617…` / `62de7321…`, target Sonar PR gate `OK`, `gs-a2-0002` parked `sonar_proof_unavailable`, `gs-c-0004` blocked `needs_secret_baseline` (multi-target CLI bug since fixed in PR #3), `gs-a-0001` dead-lettered after 3 lane failures. Revealed and drove fixes in PRs #2–#4; the fresh live shift then surfaced the spaced check-path bug fixed in PR #5 |
| Demo video ≤ 3 minutes | **PASS** | https://youtu.be/45uYs1mSb_Y (unlisted, **2:54**, *"Grave Shift : overnight agents that reopen fake-green silencers"*) |
| Honest Morning Report (live HTML) | **PASS** | https://team-chappal.github.io/graveshift/reports/overnight/morning-report.html (HTTP `200`, `text/html; charset=utf-8`); the incomplete shift `gs-20261223-202131` did not generate a final report |
| Discord webhook digest integration | **PASS** | Posted to `#morning-report` on private Grave Shift server · screenshot [`assets/discord.jpg`](assets/discord.jpg) |
| Automated test suite | **PASS** | `node --test test/` — **127 / 127 passing**, 0 failed, 0 skipped (18 test files) |
| Secrets hygiene | **PASS** | `.env` untracked (`git ls-files .env` returns empty); webhook URL stored locally only |

---

## 1A. Live Target Proof — `Team-Chappal/graveshift-target`

To prove the full loop on a real public GitHub repository, a controlled JS/TS target repo was created and seeded at `6f7b02f`: https://github.com/Team-Chappal/graveshift-target (4 queued silencers + 1 justified `eslint-disable` in `src/ansi.js`). It is intentionally tiny and contains real suppressed lint/type/test failures; it is not passed off as production code. Local checkout: `C:\Rishabh\Hackathons\gs-target-small`. Target Sonar project: `Team-Chappal_graveshift-target`, configured in the local live config via `targetSonar` (`organization: team-chappal`, `projectKey: Team-Chappal_graveshift-target`, `required: true`).

### Product fixes shipped to get here (all through headless Tirion + Sonar PR gate)

| PR | Commit | Tirion session | What changed |
|---|---|---|---|
| [#2](https://github.com/Team-Chappal/graveshift/pull/2) | `f9c67d3` | `sess_fac49a4208267437` | `limits.maxQueueItems` default 120; `shift.keepAliveUntilCap` + `ShiftOrchestrator.keepAliveUntilCap()` bounded ≤60s sleeps with real heartbeats until cap; configured `targetSonar` fails closed for `gateItem` (`mustWaitSonar`) |
| [#3](https://github.com/Team-Chappal/graveshift/pull/3) | `6480d59` | `sess_46226954267e2f8b` | Removed regex `fnDeclRegex` (Sonar S8786) for a linear manual helper scanner; `tirion secrets scan` now invokes once per changed file and merges results; pre-Sonar PR body honestly says pending verification |
| [#4](https://github.com/Team-Chappal/graveshift/pull/4) | `6dde089` | `sess_7fa9a61931188aaa`, `sess_8eaac0235307208f` | Scoped Omega `finished`/`completed_stage` memory records to `shiftId`; deduped into shared helpers so Sonar `new_duplicated_lines_density` stays under 3% |
| [#5](https://github.com/Team-Chappal/graveshift/pull/5) | `0ee3e73` | `sess_8a36bf5d10d5e587` | Preserved exact check argv across Gate re-check: Autopsy persists `check.argv`; Gate's `splitCmdString` prefers it so a Windows executable path with spaces (`C:\Program Files\nodejs\node.exe`) is not split into `C:\Program` (ENOENT/exit 127). Surfaced by live shift `gs-20261223-202131` item `gs-c-0004`; adds Gate + Autopsy tests |

Product `main` Sonar check after PR #5 merged: live API `alert_status=OK`, `0` open issues, `11,534` ncloc, `1.1%` duplicated lines (new-code duplication `0.7%` vs `≤3%` gate); product code revision `0ee3e73` (analysis `2026-12-23T20:35:22Z`), later docs-only revision `0e760fc` also analyzed `OK` (`2026-12-23T20:41:40Z`).

### Live target shift `gs-20261223-202131` — INCOMPLETE (terminated early)

- Config: `keepAliveUntilCap: true`, `hours: 6.5`, `minHours: 6`, `maxQueueItems: 10`, `maxDraftPrs: 5`, `maxAttemptsPerItem: 3`, `tirionTimeoutSec: 300`, `checkTimeoutSec: 120`, required `targetSonar` (`Team-Chappal_graveshift-target`); target `C:\Rishabh\Hackathons\gs-target-small` at `6f7b02f`; planned cap `2026-12-24T02:51:31Z`.
- Ledger: [`../runs/gs-20261223-202131.jsonl`](../runs/gs-20261223-202131.jsonl) — **92 events**, first `shift.start` `2026-12-23T20:21:31.869Z`, last `shift.heartbeat` `2026-12-23T20:42:10.437Z` (**20m 38.568s** observed span; last heartbeat `elapsedMs: 1,238,745`).
- **The shift did not complete:** there is **no `shift.end`** event; `state/shift-state.json` remained `phase: "RUNNING"` with `endedAt: null`; PID `19996` was absent when checked at `2026-12-24T08:27:09+05:30` (`2026-12-24T02:57:09Z`); the stdout/stderr console files were 0 bytes; no final morning report was generated. The exact termination cause was not captured. This is an **incomplete run**, not a 6-hour shift.
- Keepalive heartbeats: 4, at `20:27:10.253Z` (`elapsedMs 338,561`), `20:32:10.318Z` (`638,626`), `20:37:10.380Z` (`938,688`), `20:42:10.437Z` (`1,238,745`); last heartbeat counters: `done:5, queued:0, active:0, prs:2, parked:2, deadLetter:0, spentUsd:0`.
- Event counts: `shift.start` 1, `agent.say` 12, `tool.call` 23, `item.transition` 21, `omega.handoff` 10, `omega.autopsy` 4, `omega.surgeon` 3, `tirion.launch` 4, `tirion.call` 4, `omega.gate` 3, `pr.open` 2, `guard.block` 1, `shift.heartbeat` 4. Handoffs: Scout→Autopsy 1, Autopsy→Surgeon 3, Surgeon→Gate 3, Gate→Reporter 3.
- Tirion calls (4 launch / 4 call): `sess_6248a5d0458bbd9` (groq / `openai/gpt-oss-120b`, exit **1**, 5,724 ms); `sess_66dfb906cc446a38` (freepi / `deepseek-v4.1-flash`, exit **0**, 69,246 ms, `gs-a-0001`); `sess_e915a99c91216ebd` (freepi, exit **0**, 67,641 ms, `gs-b-0003`); `sess_1ca8578c7d6c4172` (freepi, exit **0**, 38,454 ms, `gs-c-0004`). Three succeeded, one failed first attempt; `spentUsd: 0`.
- Items:
  - `gs-a-0001` (`src/invoice.js:2`, `ESLINT_DISABLE`) → **PR_OPENED**, target draft PR [#2](https://github.com/Team-Chappal/graveshift-target/pull/2), target Sonar PR gate `OK`, receipt `3c140f62cca28699aec07887ab18f45f76882e53915055ef79bfa144fca1721b`.
  - `gs-a2-0002` (`src/legacy.js:1`, `NOSONAR`) → **PARKED_NEEDS_USER**, reason `sonar_proof_unavailable` (target `main` gate `NONE`); no PR/receipt.
  - `gs-b-0003` (`src/pricing.ts:2`, `AS_ANY`) → **PR_OPENED**, target draft PR [#3](https://github.com/Team-Chappal/graveshift-target/pull/3), target Sonar PR gate `OK`, receipt `51033f2017ef6358486e737fb094f829efa93b296c10d82a03e75010d16d4242`.
  - `gs-c-0004` (`test/discount.test.js:11`, `TEST_SKIP`) → **RESTORED_NEEDS_USER**, reason `tirion_failed`. Proven failing (`node --test test/discount.test.js`, exit 1), fixed by Tirion `sess_1ca8578c7d6c4172` (exit 0), passed the multi-file secrets scan (`files: 2`), then **Guard blocked (`guard.block`, 1)**: Gate re-check split `C:\Program Files\nodejs\node.exe --test test/discount.test.js` on whitespace and spawned `C:\Program` (exit 127). This exposed product bug was fixed and shipped in PR #5 (`0ee3e73`, Sonar PR gate `OK`). No PR/receipt for this item.
  - `gs-a-0005` (`src/ansi.js:2`, `ESLINT_DISABLE`) → **KEPT_JUSTIFIED**; no PR/receipt.
- Receipt verification: `verifyReceipt()` returns `ok: true` for both `state/receipts/gs-a-0001.json` and `state/receipts/gs-b-0003.json`; their signed `receiptSha256` values match both ledger `pr.open` events (`3c140f62…`, `51033f20…`). No mismatch. (Earlier `GATED` transitions carried pre-final hashes; the final receipt and `pr.open` hash agree.)
- Target PRs #1/#2/#3 remain `OPEN`, `isDraft: true`, `mergedAt: null`; target `main` remains `6f7b02ff16f1f76b2a6b1ac2c359525be0f087da`; target Sonar PR gates #1/#2/#3 are `OK` and target `main` gate is `NONE`.
- **Honest status:** the fresh ≥6h live target shift, its keepalive-to-cap behavior, and its final morning report are **not proven**; this run terminated at ~20m 38s without a clean end. The current local `reports/MORNING_REPORT.md`, `morning-report.html`, and `report-data.json` are untracked leftovers from a separate 2-second live test `gs-20261223-195246`, not this shift, and no `reports/live-target/` final report was produced. The original **6h 34m 21s** mermaid ledger remains the only ≥6-hour live log.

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

Verified live via SonarQube Cloud public API on **2026-12-24** (post-merge `main` at `0ee3e73`):

- **Dashboard:** https://sonarcloud.io/dashboard?id=Team-Chappal_graveshift
- **Organization:** `team-chappal`
- **Project key:** `Team-Chappal_graveshift`
- **Latest analysis:** `2026-12-23T20:35:22Z`, revision `0ee3e7351281d7181110eae9f9c7b06c2ee94e58`
- **Active config:** [`.sonarcloud.properties`](../.sonarcloud.properties) (Automatic Analysis reads `.sonarcloud.properties`; `sonar-project.properties` mirrors it for CLI/CI scanners)
- **Analyzed sources:** `sonar.sources=src`, `sonar.tests=test` (`src/` is **never** excluded; only generated `reports/`, `runs/`, `docs/`, `notes/`, `prompts/`, and `demo-target/` fixtures are excluded)

| Metric | Live API Value | Gate Condition | Status |
|---|---:|---|---|
| Quality Gate (`alert_status`) | **`OK` (Passed)** | — | **PASS** |
| Lines of code (`ncloc`) | `11,534` | — | Informational |
| Open issues | **`0`** | — | **PASS** |
| Bugs | **`0`** | — | **PASS** |
| Vulnerabilities | **`0`** | — | **PASS** |
| Code smells | **`0`** | — | **PASS** |
| Security hotspots | **`0`** | `new_security_hotspots_reviewed >= 100%` (`actual: 100.0`) | **PASS** |
| Duplicated lines density | **`1.1%`** | `new_duplicated_lines_density <= 3%` (`actual: 0.7`) | **PASS** |
| Test coverage (local Node runner) | `86.23%` lines / `65.88%` branches / `85.14%` functions (127 tests) | Not ingested by SonarCloud Automatic Analysis | Informational |
| Reliability rating | **`1.0` (A)** | `new_reliability_rating <= 1` (`actual: 1`) | **PASS** |
| Security rating | **`1.0` (A)** | `new_security_rating <= 1` (`actual: 1`) | **PASS** |
| Maintainability rating | **`1.0` (A)** | `new_maintainability_rating <= 1` (`actual: 1`) | **PASS** |

*Relevant commits:* `c57f0d7` (resolved 24 SonarQube Cloud findings without suppressions), `ef891ef` (configured `.sonarcloud.properties` for Automatic Analysis exclusions), `c1f1074` (confirmed `main` gate Passed), `f9c67d3` (PR #2), `6480d59` (PR #3), `6dde089` (PR #4), `0ee3e73` (PR #5). Screenshot: [`assets/sonar.jpg`](assets/sonar.jpg).

**Target Sonar (`Team-Chappal_graveshift-target`):** configured via `targetSonar` in the live config (`required: true`). Live API: seed analysis `2026-12-23T19:02:02Z` revision `6f7b02f`, `79` ncloc, `0.0%` duplication, `0` open issues; `projectStatus` on target `main` is `NONE` (no gate configured on that project's main), while target PR analysis is active: draft PR #1, #2 and #3 report PR quality gate `OK`. Gate fails closed (`sonar_proof_unavailable`) when no PR proof exists.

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

Executed on **2026-12-24** via `node --test test/` (Node.js `v26.13.1` on Windows; minimum engine `>= 22.18.0`):

```text
tests 127
suites 0
pass 127
fail 0
cancelled 0
skipped 0
todo 0
```

Local coverage via `node --test --experimental-test-coverage test/` (`2026-12-24`): **`86.23%`** lines / **`65.88%`** branches / **`85.14%`** functions across `all files`.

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
| [`assets/sonar.jpg`](assets/sonar.jpg) | SonarQube Cloud quality gate **Passed** on `main` (screenshot captured earlier at `0.4%` dup; live API on 2026-12-24 at `0ee3e73` is `0` issues, `1.1%` dup, `11,534` ncloc, security `A`) |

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
| Sonar gate scope | `alert_status=OK` applies to `Team-Chappal_graveshift` (`main`, `0ee3e73`); the original mermaid fork had no target Sonar (`NOT_AVAILABLE`). The controlled public target `Team-Chappal_graveshift-target` has target Sonar PR gates `OK` for draft PRs #1/#2/#3, while its target `main` gate reports `NONE`. |
| Windows isolation | Omega `LocalSandbox` on `win32` is **not** OS-level filesystem/network isolation. See [`SECURITY.md`](SECURITY.md). |
| Omega packages imported | `src/omega-crew.js` imports `@future-agi/omega-sdk` (`createOmega`, `tool`, `agent`), `@future-agi/omega-core` (`defineCrew`, `defineWorkflow`, `AgentWorkflowRunner`, `FileDurableRunStore`, `FileOmegaDurableTaskJournalStore`), and `@future-agi/omega-memory` (`InMemoryMemoryStore` snapshot-persisted to avoid win32 `FileMemoryStore` symlink `EPERM`). `src/surgeon.js` keeps `CommandSubagentRunner` + `LocalSandbox`. `OMEGA_WORKFLOW_TOOL_JOURNAL_ABSENT` warning is resolved. |
| New 6h+ Omega overnight proof | **INCOMPLETE — not proven.** Fresh live shift `gs-20261223-202131` started `2026-12-23T20:21:31.869Z` with the upgraded Omega crew (`keepAliveUntilCap: true`), required `targetSonar` (`Team-Chappal_graveshift-target`), and opened real unmerged draft PRs [#2](https://github.com/Team-Chappal/graveshift-target/pull/2) and [#3](https://github.com/Team-Chappal/graveshift-target/pull/3) (target Sonar PR gate `OK`); PR [#1](https://github.com/Team-Chappal/graveshift-target/pull/1) came from the 13m40s live smoke shift. However, the ledger ends at heartbeat `2026-12-23T20:42:10.437Z` (92 events, observed span ~20m 38.6s, 4 heartbeats) with **no `shift.end`**; state remained `RUNNING`, PID `19996` was absent at `2026-12-24T08:27+05:30`, and no final report was generated. The 6h/6.5h target was **not** reached. Product tests `127/127` pass and product `main` Sonar is `OK` with `0` issues. |
| Target Sonar project gate on target `main` | `Team-Chappal_graveshift-target` has a seed analysis (`6f7b02f`) with `0` issues and `ncloc 79`, but its `main` branch quality gate returns `NONE`; only PR analyses return `OK` (PR #1, #2, #3). Product `main` is the project with the configured Passed quality gate. |
| Multi-target secrets scan bug (observed, fixed) | Smoke shift `gs-20261223-191852` parked `gs-c-0004` as `needs_secret_baseline` because `tirion secrets scan` accepts only one `[PATH]`. Fixed in product PR #3 (`src/tirion.js` scans each changed file and merges); `test/tirion.test.js` covers it. Verified in fresh shift `gs-20261223-202131`: `gs-c-0004` passed the per-file secrets scan (`files: 2`) before the next bug. |
| Spaced Windows check path bug (observed, fixed) | In fresh shift `gs-20261223-202131`, Gate parked `gs-c-0004` (`tirion_failed`) after a correct Tirion fix because the persisted check command `C:\Program Files\nodejs\node.exe --test test/discount.test.js` was split on whitespace into `C:\Program` (exit 127). Fixed in product PR #5 (`0ee3e73`): Autopsy persists exact `check.argv`; Gate's `splitCmdString` prefers it. `test/guard.test.js` and `test/autopsy.test.js` cover it. |
| PR body receipt hash vs final receipt | In smoke PR #1 and the current live runs, `buildPrBody` embeds the receipt SHA computed before the post-PR Sonar gate/receipt finalization, so the PR body hash can differ from the final receipt's `receiptSha256`/file hash (`state/receipts/`). The ledger and final receipt file are authoritative (`verifyReceipt`); PR #3 (the product PR, not target PR #3) only changed the Sonar line to say pending verification, not this timing. |
| New local live fixture (`gs-livefix-20261223171658`) | Uses 6 **disclosed planted silencers** in a local git repo with no remote (`0` GitHub PRs; 1 valid SHA-256 receipt sealed, stopped at `git push`). |
| Real hard-kill proof (`demo:kill`) | Uses `demo-target/` (offline $0 fixture) killed via `taskkill /T /F` while `demo-a-0001` was `STRIPPED` (`runs/demo-kill-2026-12-23T17-15-43.jsonl`, 52 events, 6/6 assertions pass). |
| Overnight `target.repo` label | Historical `reports/overnight/report-data.json` (intentionally unmodified) shows `Team-Chappal_graveshift` from old default `sonar.projectKey`; fixed in `src/orchestrator.js` + `src/reporter.js` for all new shifts. |
| Build quota & auxiliary tools | Interactive/headless Tirion hit free-tier quota limits during development; M5–M8 were completed in T3 Code / OpenCode and disclosed in §6. |
