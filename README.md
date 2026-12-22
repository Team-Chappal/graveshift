# Grave Shift

> **Green gates that lie.**

An overnight, crash-safe **Omega** agent crew — built with and powered by **Tirion** — that re-opens quality silencers (`NOSONAR`, `eslint-disable`, `@ts-ignore`, `as any`, skipped/hollow tests), proves each one in isolation, fixes real bugs honestly, blocks secrets and anti-cheat edits, gates draft PRs on tests + **SonarQube**, and leaves a brutally honest morning report.

| | |
|---|---|
| Event | [WeMakeDevs Night Shift](https://www.wemakedevs.org/hackathons/nightshift) (Dec 17–23, 2026 · Online) |
| Deadline | **Wed, Dec 23, 11:59 PM IST** |
| Sponsors | **Sonar** (Tirion + SonarQube) · **Future AGI** (Omega) |
| User guide | [GUIDE.md](GUIDE.md) (CLI, MCP, Dashboard, Morning Report) |
| Full design | [ARCHITECTURE.md](ARCHITECTURE.md) |
| Submission tracker | [SUBMISSION_CHECKLIST.md](SUBMISSION_CHECKLIST.md) · **paste-ready fields:** [docs/SUBMISSION.md](docs/SUBMISSION.md) |
| License | [MIT](LICENSE) |

## Why this exists

People — and AI coding agents — routinely slap `// NOSONAR`, `// eslint-disable-next-line`, `// @ts-ignore`, `as any`, or `it.skip()` onto failing checks just to turn CI green and move on. The badge looks clean; the bug stays hidden.

**Grave Shift** runs overnight on a real repository:

1. **Scout** scans source files directly for silencers + pulls active issues and gate status from SonarQube Cloud (filtering out documented/justified suppressions as `KEPT_JUSTIFIED`).
2. **Autopsy Crew** (Omega parallel fan-out, Lanes A/B/C) creates isolated worktrees via `tirion worktree`, strips **one** silencer, and runs the real check at **$0 LLM cost** (including 3× runs to classify skipped tests as passing, broken, flaky, or env-dependent).
3. **Surgeon** (headless **Tirion** via Omega `CommandSubagentRunner`) is the sole code writer — deleting obsolete comments or fixing real root causes, rate-limited to 1–2 concurrent writers with `--prompt-permission-mode fail-on-ask` and `--timeout 300`.
4. **Gate + Sentinel** (deterministic, zero LLM self-grading) runs `tirion secrets scan`, enforces a protected-path deny list and `process.env.*` allowlist, blocks anti-cheat diffs (new silencers, `as any`, deleted assertions, weakened configs), re-verifies (5/5 green for flakes) + runs relevant tests + checks the SonarQube PR gate, emits a hashed proof receipt, and parks risky/secret-dependent items in a durable approval inbox without hanging overnight.
5. **Reporter** builds **`reports/morning-report.html`** (offline forensic dashboard) and **`reports/MORNING_REPORT.md`** strictly from verified logs, receipts, audit records, and `tirion savings`.

## The crew

| Role | What it does | Real tools |
|---|---|---|
| **Orchestrator** | Durable queue, atomic checkpoints, file/git mutexes, retries, dead-letter, budget cap, quota pause/resume | Omega durable workflow + fair work queue |
| **Scout** | Read-only source scan, SonarQube issues/gate, justification filter, risk score | SonarQube Cloud API |
| **Autopsy Crew** | Parallel lanes A (static), B (types), C (tests/flakes); strip one silencer; prove at $0 | `tirion worktree` |
| **Surgeon** | Sole writer; fixes proven failures with headless Tirion; free model lanes | `tirion --prompt` + Omega subagent runner |
| **Gate + Sentinel** | Secrets, protected paths, anti-cheat, re-checks, proof receipts, approval inbox, draft PRs | `tirion secrets scan`, Omega guardrails |
| **Reporter** | Honest morning report from the verified ledger only | Deterministic report builder |

## What the morning looks like

- **Needs your morning call:** items parked because they need a secret, an undeclared env var, an auth/crypto decision, or they tripped the anti-cheat guard.
- **Proven fixes:** before → after diffs, the original failing check, the 5× flake proof, a SHA-256 receipt, and a draft PR.
- **What went wrong:** timeouts, rejected cheat attempts, dead letters, quota pauses, retries — all timestamped.
- **Security ledger:** protected paths blocked, secret-shaped hits by `file:line` only, redaction counts, and the honest Windows confinement note.

## Quick start

```powershell
npm install
npm test
npm run scan -- demo-target    # instant $0 silencer audit (no API key needed)
npm run doctor                 # checks Node, Git, Tirion, gh, and key names
npm run demo:resume            # zero-token pull-the-plug harness (offline)
npm run ui -- --open           # local live dashboard at http://127.0.0.1:4319
```

To run against your own repository:

```powershell
npm run init -- --target ..\my-repo   # writes graveshift.config.local.json
Copy-Item .env.example .env           # auto-loaded at startup (names only)
npm start -- --target ..\my-repo
npm run status
npm run report -- --open
```

Install the TUI once (`npm link` from this repo, or `npm install -g .`):

```powershell
npm link
graveshift          # or graveshift-tui — slash-command shell
```

Open **any** repo folder and run `graveshift`. That folder is the target — no `--target` needed.

```powershell
cd C:\dev\my-api
graveshift
```

```text
/scan
/doctor
/start
/resume
/status
/report --open
/quit
```

`/start` runs a 6.5h live shift on the current directory. Pass `--target` only to point at some other folder. Direct CLI is the same: `graveshift start`, `graveshift scan`, `graveshift doctor`.

### Use as an MCP server (Tirion / Claude / Cursor / OpenCode)

Add Grave Shift as a zero-dependency stdio MCP server:

```json
{
  "mcpServers": {
    "graveshift": {
      "command": "node",
      "args": ["C:/Rishabh/Hackathons/nightshift/src/mcp.js"]
    }
  }
}
```

Tools exposed: `graveshift_scan`, `graveshift_doctor`, `graveshift_status`, `graveshift_inbox`, `graveshift_report`.

The folder you run `graveshift` in is the repo it autopsies. Override with `--target` or `GRAVESHIFT_TARGET_DIR` only when you need to. Model lanes are free-tier only; no paid profile can be selected.

## Folder layout

```text
graveshift/
├── AGENTS.md                 ← auto-loaded by Tirion
├── ARCHITECTURE.md           ← binding spec: contracts, state machine, security model
├── LICENSE                   ← MIT (Team-Chappal, 2026)
├── SUBMISSION_CHECKLIST.md   ← rules, scorecard, demo plan
├── RESOURCES.md              ← verified Tirion / Omega / SonarQube links
├── src/                      ← orchestrator, scout, autopsy, surgeon, guard, reporter
├── demo-target/              ← zero-token fixture for judge pull-the-plug repro
├── test/                     ← node:test unit + crash-resume tests
├── runs/                     ← timestamped redacted JSONL (committed evidence)
└── reports/                  ← generated morning report (committed evidence)
```

## Honest Windows security note

On Windows (`win32`), Omega's `LocalSandbox` cannot enforce OS-level network or filesystem confinement (`omega doctor sandbox`). Overnight safety relies on `inheritEnv: false`, `tirion --prompt-permission-mode fail-on-ask`, `tirion secrets scan`, explicit path deny-lists, secret redaction, anti-cheat `git diff -U0` checks, and draft PRs only (no auto-merge). For OS-level isolation, run the shift in **WSL2 (Linux) or Docker**.

## Overnight evidence (6h 34m live, 22 Dec 2026)

Judges: this is the unattended Omega run log (not the 6-hour screen recording).

| | |
|---|---|
| Shift | `gs-20261222-060508` · mermaid fork · **live** · `time_limit_reached` |
| Window | `2026-12-22T06:05:08Z` → `2026-12-22T12:39:29Z` (**6h 34m 21s**) |
| JSONL ledger | [runs/gs-20261222-060508.jsonl](runs/gs-20261222-060508.jsonl) |
| Morning report | [reports/overnight/morning-report.html](reports/overnight/morning-report.html) · [MORNING_REPORT.md](reports/overnight/MORNING_REPORT.md) |
| KPIs | 1191 queued · 48 autopsied · 142 kept justified · 25 parked · 23 dead letters · **0 draft PRs** (fail-closed) |

How to run the same CLI the recording used:

```powershell
npm install
npm link
cd <target-repo>
graveshift
# /start --hours 6.5 --mode live
```

## Pull-the-plug test

Every item transition flushes atomically (`write temp → rename`) to disk. Killing the process mid-step and restarting resumes from the last saved step without repeating finished work. `npm run demo:resume` ships a zero-external-token fixture so finalist judges can verify crash recovery offline in about two minutes.

## AI tools used (per hackathon FAQ)

- **Primary builder:** **Tirion** (Sonar) — M0–M4 (`config.js`, `state.js`, `tirion.js`, `sonar.js`, `scout.js`, `autopsy.js`, and tests) were authored in real Tirion sessions with exported session logs in `runs/build/`.
- **Auxiliary tools:** **T3 Code / OpenCode** — hackathon research, architecture/spec writing, code review, test execution, documentation, M2–M4 bugfixes, and M5–M8 (`surgeon.js`, `guard.js`, `orchestrator.js`, `cli.js`, `reporter.js`, and tests) completed after free-tier provider limits blocked further Tirion build sessions.
- **Agent runtime:** **Omega** (Future AGI) — durable workflow, queue, fan-out, subagent supervision (`CommandSubagentRunner` + `LocalSandbox`), guardrails, and recovery.

## License

[MIT](LICENSE) © 2026 Team-Chappal
