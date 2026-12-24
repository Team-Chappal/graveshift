# Grave Shift

CI stays green because someone pasted `eslint-disable`, `NOSONAR`, or `it.skip` and never came back. Grave Shift is the overnight crew that reopens those silencers, proves which ones still fail, and only lets Tirion write if Gate and SonarQube both say so.

<p>
  <a href="https://www.wemakedevs.org/hackathons/nightshift"><img src="https://img.shields.io/badge/Night%20Shift-WeMakeDevs-111111?style=flat-square" alt="Night Shift"></a>
  <a href="https://sonarcloud.io/dashboard?id=Team-Chappal_graveshift"><img src="https://img.shields.io/badge/SonarQube-Passed-4E9A51?style=flat-square" alt="SonarQube Passed"></a>
  <a href="https://github.com/Team-Chappal/graveshift/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-0B6E99?style=flat-square" alt="MIT"></a>
  <img src="https://img.shields.io/badge/overnight-6h%2034m-B23A24?style=flat-square" alt="6h 34m unattended">
  <img src="https://img.shields.io/badge/draft%20PRs-3-B23A24?style=flat-square" alt="3 gated draft PRs">
  <img src="https://img.shields.io/badge/node-%3E%3D22.18-3C873A?style=flat-square" alt="Node 22.18+">
</p>

Built with **Tirion** (Sonar). Runs on **Omega** (Future AGI). Gated by **SonarQube Cloud**. Morning digest posts to Discord when a webhook is set.

## Judges, start here

| Proof | Link |
|---|---|
| Public repo, MIT | [Team-Chappal/graveshift](https://github.com/Team-Chappal/graveshift) |
| Demo video, 2:54, unlisted | [youtu.be/45uYs1mSb_Y](https://youtu.be/45uYs1mSb_Y) |
| SonarQube Cloud, gate on `main` | [Passed](https://sonarcloud.io/dashboard?id=Team-Chappal_graveshift) |
| 6h 34m unattended ledger (original qualification log) | [`runs/gs-20261222-060508.jsonl`](runs/gs-20261222-060508.jsonl) |
| Fresh live target shift (`gs-20261223-202131`, 6.5h cap, **incomplete — terminated early**) | [`runs/gs-20261223-202131.jsonl`](runs/gs-20261223-202131.jsonl) |
| Real gated draft PRs on public target repo (unmerged) | [#1](https://github.com/Team-Chappal/graveshift-target/pull/1) · [#2](https://github.com/Team-Chappal/graveshift-target/pull/2) · [#3](https://github.com/Team-Chappal/graveshift-target/pull/3) |
| Morning report, live HTML | [GitHub Pages](https://team-chappal.github.io/graveshift/reports/overnight/morning-report.html) |
| Morning report, source | [`reports/overnight/morning-report.html`](reports/overnight/morning-report.html) |
| Offline $0 resume harness | `npm run demo:resume` (simulated exit, $0) |
| Real SIGKILL / taskkill pull-the-plug | `npm run demo:kill` · [`runs/demo-kill-2026-12-23T17-15-43.jsonl`](runs/demo-kill-2026-12-23T17-15-43.jsonl) |
| Live local fixture proof (6 planted silencers) | [`runs/gs-livefix-20261223171658.jsonl`](runs/gs-livefix-20261223171658.jsonl) · [`reports/live-fixture/MORNING_REPORT.md`](reports/live-fixture/MORNING_REPORT.md) |
| Tirion build sessions | [`runs/build/`](runs/build/) |
| Post-audit fixes PRs | [#1](https://github.com/Team-Chappal/graveshift/pull/1) · [#2](https://github.com/Team-Chappal/graveshift/pull/2) · [#3](https://github.com/Team-Chappal/graveshift/pull/3) · [#4](https://github.com/Team-Chappal/graveshift/pull/4) · [#5](https://github.com/Team-Chappal/graveshift/pull/5) |

GitHub `blob` shows HTML source. Use the Pages URL above to open the report as a page.

## Demo

[![Grave Shift demo: Tirion sessions passing scout.js tests](docs/assets/demo.jpg)](https://youtu.be/45uYs1mSb_Y)

[Watch on YouTube](https://youtu.be/45uYs1mSb_Y) · under 3 minutes · Tirion, overnight TUI, pull the plug, Sonar, morning report.

## What it does

People and coding agents hide failures with `eslint-disable`, `NOSONAR`, `@ts-ignore`, `as any`, `it.skip`, and hollow tests. The pipeline stays green. The bug stays.

Grave Shift clocks in on a target folder and works the queue until the hour cap or the queue is empty.

| Agent | Job |
|---|---|
| **Scout** | Finds silencers and Sonar issues. Leaves ones that already have a real reason. |
| **Autopsy** | Strips one silencer in a Tirion worktree and runs the real check. No LLM tokens. |
| **Surgeon** | Only writer. Headless Tirion, `--fail-on-ask`. Next free lane if a model dies. |
| **Gate** | Secrets, anti-cheat diff, tests, Sonar. Draft PRs only. Never auto-merges. |
| **Reporter** | Morning HTML and Markdown from the JSONL. Discord digest if a webhook is set. |

![Grave Shift architecture: Graveshift TUI, Target Repo, SonarQube Cloud, Omega Runtime, Scout, Autopsy, Surgeon, Gate, Reporter, Morning Report, Discord, Draft PRs 0](docs/assets/architecture.png)

<sub>Editable source: [`docs/assets/grave-shift-architecture.excalidraw`](docs/assets/grave-shift-architecture.excalidraw)</sub>

## Live target run (terminated early — incomplete)

A real, controlled public target repo was created to exercise the full loop end to end: [Team-Chappal/graveshift-target](https://github.com/Team-Chappal/graveshift-target) (seed `6f7b02f`, 4 queued silencers + 1 justified `eslint-disable`). The local live config (`graveshift.live.json`, not committed) points at it and sets `targetSonar` (`Team-Chappal_graveshift-target`, `required: true`), `keepAliveUntilCap: true`, `hours: 6.5`, `minHours: 6`.

| | |
|---|---|
| Shift | `gs-20261223-202131` |
| Started (UTC) | `2026-12-23T20:21:31Z` |
| Planned cap | `6.5h` (`minHours: 6`) → `2026-12-24T02:51:31Z` |
| Last ledger event | `shift.heartbeat` at `2026-12-23T20:42:10.437Z` (`elapsedMs: 1,238,745`) |
| Observed ledger span | **20m 38.6s**, 92 events, 4 heartbeats (through `20:42:10Z`) — **no `shift.end`** |
| Outcome | **Incomplete — terminated early.** State remained `phase: "RUNNING"` / `endedAt: null`; PID `19996` was gone at `2026-12-24T08:27+05:30`. The 6-hour minimum and 6.5-hour keepalive cap were not reached. No final morning report was generated. |
| Final counters in last heartbeat | `done:5, queued:0, active:0, prs:2, parked:2, deadLetter:0, spentUsd:0` |
| Target | `Team-Chappal/graveshift-target` at `6f7b02f` (untouched) |
| Ledger | [`runs/gs-20261223-202131.jsonl`](runs/gs-20261223-202131.jsonl) |
| Draft PRs opened | [#2](https://github.com/Team-Chappal/graveshift-target/pull/2) (`gs-a-0001`, Tirion `sess_66dfb906cc446a38`), [#3](https://github.com/Team-Chappal/graveshift-target/pull/3) (`gs-b-0003`, Tirion `sess_e915a99c91216ebd`) — both unmerged drafts, target Sonar PR gate `OK` |
| Parked | `gs-a2-0002` (`sonar_proof_unavailable` — target `main` gate is `NONE`); `gs-c-0004` (`tirion_failed` — Surgeon fixed `sess_1ca8578c7d6c4172`, but Gate re-check split `C:\Program Files\nodejs\node.exe` at the space and exited 127; fixed in product PR [#5](https://github.com/Team-Chappal/graveshift/pull/5)) |
| Kept justified | `gs-a-0005` (`src/ansi.js:2`) |
| Receipts | `gs-a-0001` → `3c140f62…` valid; `gs-b-0003` → `51033f20…` valid; both match ledger `pr.open` hashes |

Because this run ended early, it does **not** satisfy a fresh ≥6-hour live target shift and has no final morning report. The original 6h 34m 21s mermaid shift (`gs-20261222-060508`) remains the only ≥6-hour log, archived unchanged; the full forensic breakdown is in [`docs/PROOFS.md`](docs/PROOFS.md).

The earlier 13m40s live smoke shift `gs-20261223-191852` ([ledger](runs/gs-20261223-191852.jsonl)) opened target draft PR [#1](https://github.com/Team-Chappal/graveshift-target/pull/1) and surfaced three real bugs fixed through headless Tirion + product PRs [#2](https://github.com/Team-Chappal/graveshift/pull/2), [#3](https://github.com/Team-Chappal/graveshift/pull/3), [#4](https://github.com/Team-Chappal/graveshift/pull/4): regex Sonar S8786, multi-file `tirion secrets scan` arguments, and Omega memory leaking finished items across shifts. The fresh live shift then surfaced the Gate re-check bug on spaced Windows executable paths (`gs-c-0004`), fixed through headless Tirion in PR [#5](https://github.com/Team-Chappal/graveshift/pull/5). Product `main` (`0ee3e73`) Sonar is now `OK` with 0 open issues (`11,534` ncloc, `1.1%` duplication, new-code duplication `0.7%` vs `≤3%` gate).

## Overnight run

Live shift on a [mermaid](https://github.com/mermaid-js/mermaid) fork. Nobody at the keyboard. `2026-12-22T06:05:08Z` to `12:39:29Z`. Ended on `time_limit_reached`.

| | |
|---|---|
| Shift | `gs-20261222-060508` |
| Duration | **6h 34m 21s** |
| Events | 2,575 |
| Queued | 1,191 |
| Autopsied | 48 |
| Kept justified | 142 |
| Parked, needs a human | 25 |
| Dead letters | 23 |
| Timeouts | 96 |
| Draft PRs | **0** |
| Spend | $0.00 |

Gate refused unproven diffs: quota, 180s Tirion timeouts, mermaid worktrees without `node_modules` / vitest. The empty PR list is the artifact.

<p align="center">
  <img src="docs/assets/tui.jpg" alt="Overnight TUI: GRAVE SHIFT LIVE, tirion --fail-on-ask, free-lane failover, elapsed 2h50" width="900">
</p>

### Morning report

Light theme is the default. Live page:

https://team-chappal.github.io/graveshift/reports/overnight/morning-report.html

[![Morning report overview, light theme](docs/assets/report.jpg)](https://team-chappal.github.io/graveshift/reports/overnight/morning-report.html)

Source: [`reports/overnight/morning-report.html`](reports/overnight/morning-report.html) · [`MORNING_REPORT.md`](reports/overnight/MORNING_REPORT.md) · [`report-data.json`](reports/overnight/report-data.json)

### Discord digest

If `DISCORD_WEBHOOK_URL` is set, Reporter posts the same KPIs to Discord after the HTML is written. The overnight digest landed in `#morning-report` on the Grave Shift server. The embed title opens the live report.

![Discord morning digest in #morning-report: 6h 34m 21s, 1191 queued, 48 autopsied, 25 parked, 0 draft PRs](docs/assets/discord.jpg)

Webhook URLs stay in local `.env`. They are not in this repo.

### Ledger

[`runs/gs-20261222-060508.jsonl`](runs/gs-20261222-060508.jsonl)

```text
{"ts":"2026-12-22T06:05:08.449Z","event":"shift.start","data":{"mode":"live","hours":6.5}}
{"ts":"2026-12-22T12:39:29.806Z","event":"shift.end","data":{"reason":"time_limit_reached"}}
```

## SonarQube Cloud

Quality gate **Passed** on `main` (`Team-Chappal_graveshift`, analysis `2026-12-23T20:35:22Z`, revision `0ee3e73`): 0 open issues, 0 bugs/vulnerabilities/code smells/security hotspots, `1.1%` duplicated lines (`0.7%` new-code duplication vs `≤3%` gate), `11,534` ncloc. Security A, Reliability A, Maintainability A. Local test coverage: 86.23% lines / 65.88% branches / 85.14% functions across 127 tests (`node --test --experimental-test-coverage test/`).

[![SonarQube Cloud: Passed, 0 issues, live API 1.1% duplication, security A](docs/assets/sonar.jpg)](https://sonarcloud.io/dashboard?id=Team-Chappal_graveshift)

https://sonarcloud.io/dashboard?id=Team-Chappal_graveshift

Inside the crew, `NOSONAR` is parked unless branch analysis can prove the removal. ESLint is not treated as a stand-in for Sonar.

## Pull the plug

The 6h overnight shift did not crash. Two separate harnesses prove recovery offline, $0 tokens, no API keys:

```powershell
git clone https://github.com/Team-Chappal/graveshift.git
cd graveshift
npm install
npm test
npm run demo:resume   # offline $0 resume harness (simulated exit after 2 ticks)
npm run demo:kill     # real taskkill /T /F (win32) or SIGKILL (POSIX) while an item is STRIPPED/FIXING
```

`demo:kill` asserts: `killedWithHardKill`, `terminalUntouched`, `resumeEventSeen`, `inFlightContinued`, `allTerminalAfter`, and `zeroRepeatedWork`.

Latest `demo:kill` log: [`runs/demo-kill-2026-12-23T17-15-43.jsonl`](runs/demo-kill-2026-12-23T17-15-43.jsonl) (52 events, killed PID 18828 via `taskkill /T /F` while `demo-a-0001` was `STRIPPED`, resumed all 4 pending items cleanly with zero repeated transitions).

Demo reports: [`reports/demo/morning-report.html`](reports/demo/morning-report.html) · [`reports/demo-kill/morning-report.html`](reports/demo-kill/morning-report.html)

## Install

**Requirements**

- Node.js >= 22.18
- Git
- For a live overnight shift: Tirion on PATH, plus at least one of Groq / Freepi / Gemini / OpenRouter
- Optional: `gh` for draft PRs, `SONAR_TOKEN` for Sonar enrichment, `DISCORD_WEBHOOK_URL` for the morning digest

```powershell
git clone https://github.com/Team-Chappal/graveshift.git
cd graveshift
npm install
Copy-Item .env.example .env
npm test
npm run doctor
```

`scan`, `doctor`, `demo:resume`, and `ui` need no API key.

## Run it

```powershell
npm link
cd <any-js-ts-repo>
graveshift
```

That folder is the target. `/start` or `/start --hours 6.5 --mode live`. `/` lists commands. `/report --open` is the morning report.

| Slash | Same as |
|---|---|
| `/scan` | Audit silencers |
| `/doctor` | Node, Git, Tirion, `gh`, key names |
| `/start` | Overnight shift on this folder |
| `/resume` | Continue last checkpoint |
| `/report --open` | Morning report, and Discord if the webhook is set |
| `/demo` | Pull-the-plug harness |

Live shift failover: Groq → Freepi DeepSeek → Gemini flash → Gemini lite → OpenRouter Nemotron.

## What we used

| Piece | Role |
|---|---|
| **Tirion** | Primary builder. Headless writer at runtime. Session exports in [`runs/build/`](runs/build/). |
| **Omega** | `src/omega-crew.js`: `createOmega`, named agents (`Scout`, `Autopsy`, `Surgeon`, `Gate`, `Reporter`), `defineCrew`, `defineWorkflow` + `AgentWorkflowRunner`, `FileDurableRunStore`, Windows-safe `@future-agi/omega-memory` (`InMemoryMemoryStore` persisted atomically to `state/omega-memory.json`). `src/surgeon.js`: `CommandSubagentRunner` + `LocalSandbox` (`inheritEnv: false`). |
| **SonarQube Cloud** | Quality gate on `main`. Automatic Analysis via `.sonarcloud.properties`. |
| **Discord webhook** | Morning digest to `#morning-report`. |
| **T3 Code / OpenCode** | Auxiliary after free-tier Tirion quota during the build. Listed because the FAQ asks. |
| **Node 22** | CLI, TUI, reporter, tests. |

## Windows confinement

Omega `LocalSandbox` is not OS-level isolation on Windows. Overnight safety is `inheritEnv: false`, Tirion `fail-on-ask`, secrets scan, path deny-lists, redaction, anti-cheat diffs, draft PRs only.

## Documentation

For human judges and AI review agents:

| Doc | What's inside |
|---|---|
| [`llms.txt`](llms.txt) | Agent-friendly single-page manifest, verified metrics, and explicit non-claims |
| [`docs/README.md`](docs/README.md) | Master documentation portal & reading paths |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | As-built spec: all 21 `src/*.js` modules, exports, state machine, Omega + Tirion wiring |
| [`docs/PROOFS.md`](docs/PROOFS.md) | Forensic audit dossier: event counts, 167-call model matrix, `needs_secret` root causes, Sonar API record, demo logs |
| [`docs/SECURITY.md`](docs/SECURITY.md) | Threat model, honest Windows `LocalSandbox` disclosure, 7 defense-in-depth layers |
| [`docs/RUNBOOK.md`](docs/RUNBOOK.md) | Operations runbook: CLI, TUI, MCP, web UI, Discord digest, SonarQube setup, troubleshooting |
| [`GUIDE.md`](GUIDE.md) | Quick setup & usage reference |

## Repo map

```text
src/                 22 native ESM modules (adds omega-crew.js: createOmega, defineCrew, AgentWorkflowRunner, memory)
test/                18 node:test suites (127/127 passing) + 2 fixtures
demo-target/         offline fixture for npm run demo:resume and npm run demo:kill
runs/                redacted JSONL: 6h live shift + demo/demo-kill + local live-fixture + 121 Tirion build artifacts
reports/overnight/   original 6h mermaid morning report (unchanged: 0 PRs, honest record)
reports/demo/        morning report from demo:resume (offline $0 harness)
reports/demo-kill/   morning report from demo:kill (real taskkill/SIGKILL)
reports/live-fixture/ morning report from 6-silencer local live fixture proof (disclosed)
docs/                portal, proofs, security, runbook, submission archive, assets
llms.txt             AI-agent entrypoint & fact index
```

## License

[MIT](LICENSE) © 2026 Team-Chappal

Last reviewed: 23 Dec 2026.
