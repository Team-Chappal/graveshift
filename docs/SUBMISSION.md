# Night Shift — Final Submission Reference

Deadline: **Wednesday 23 December 2026, 11:59 PM IST**  
Submission page: [wemakedevs.org/hackathons/nightshift](https://www.wemakedevs.org/hackathons/nightshift)  
Full forensic audit dossier: [`PROOFS.md`](PROOFS.md)

## Five Qualify Fields

| Form field | Final value |
|---|---|
| **GitHub repo** | https://github.com/Team-Chappal/graveshift |
| **SonarQube Cloud (gate on `main`)** | https://sonarcloud.io/dashboard?id=Team-Chappal_graveshift |
| **6-hour run log** | https://github.com/Team-Chappal/graveshift/blob/main/runs/gs-20261222-060508.jsonl |
| **Demo video (≤ 3 min, unlisted)** | https://youtu.be/45uYs1mSb_Y *(2:54)* |
| **Feedback** | Paste from [`FEEDBACK.md`](FEEDBACK.md) |

## Bonus & Documentation URLs

| Field | Final value |
|---|---|
| **Morning report (live rendered HTML)** | https://team-chappal.github.io/graveshift/reports/overnight/morning-report.html |
| **Morning report (HTML source)** | https://github.com/Team-Chappal/graveshift/blob/main/reports/overnight/morning-report.html |
| **Morning report (Markdown twin)** | https://github.com/Team-Chappal/graveshift/blob/main/reports/overnight/MORNING_REPORT.md |
| **Documentation portal** | https://github.com/Team-Chappal/graveshift/blob/main/docs/README.md |
| **AI-agent manifest (`llms.txt`)** | https://github.com/Team-Chappal/graveshift/blob/main/llms.txt |
| **Proofs & forensic audit dossier** | https://github.com/Team-Chappal/graveshift/blob/main/docs/PROOFS.md |
| **Discord digest** | Screenshot in [`assets/discord.jpg`](assets/discord.jpg) (posted to `#morning-report`) |
| **X post** | https://x.com/rishabhx29/status/2135714961079107666 |
| **LinkedIn post** | *(posted separately — copy archived in [`SOCIAL.md`](SOCIAL.md))* |

## Proof Already Verified in Repository

| Proof | Where |
|---|---|
| Unattended **6h 34m 21s** live shift (`time_limit_reached`) | [`../runs/gs-20261222-060508.jsonl`](../runs/gs-20261222-060508.jsonl) (`2,575` events) |
| Honest Morning Report (**0 draft PRs**, `$0.00` spent) | [`../reports/overnight/`](../reports/overnight/) |
| Pull-the-plug crash recovery **PASS** (`$0`, offline + real kill) | `npm run demo:resume` (simulated exit) · `npm run demo:kill` (real `taskkill /T /F`, [`../runs/demo-kill-2026-12-23T17-15-43.jsonl`](../runs/demo-kill-2026-12-23T17-15-43.jsonl)) |
| Local live fixture proof (6 planted silencers, disclosed) | [`../runs/gs-livefix-20261223171658.jsonl`](../runs/gs-livefix-20261223171658.jsonl) · [`../reports/live-fixture/MORNING_REPORT.md`](../reports/live-fixture/MORNING_REPORT.md) |
| Tirion build session archive (`121` files) | [`../runs/build/`](../runs/build/) |
| SonarQube Cloud gate **Passed** on `main` (product repo) | [Dashboard](https://sonarcloud.io/dashboard?id=Team-Chappal_graveshift) (`0` issues, `11,534` ncloc, `1.1%` dup, new-code dup `0.7%`, product code revision `0ee3e73`; later docs-only `0e760fc` also `OK`) · [`.sonarcloud.properties`](../.sonarcloud.properties) |
| Post-audit fixes PRs | [PR #1](https://github.com/Team-Chappal/graveshift/pull/1) through [PR #5](https://github.com/Team-Chappal/graveshift/pull/5) (all merged after Sonar PR gate `OK`) |
| Automated tests (`127/127` passing, 18 files) | `node --test test/` |
| Live target repo + unmerged draft PRs | [Team-Chappal/graveshift-target](https://github.com/Team-Chappal/graveshift-target) PRs [#1](https://github.com/Team-Chappal/graveshift-target/pull/1), [#2](https://github.com/Team-Chappal/graveshift-target/pull/2), [#3](https://github.com/Team-Chappal/graveshift-target/pull/3) · ledgers [`../runs/gs-20261223-191852.jsonl`](../runs/gs-20261223-191852.jsonl) and [`../runs/gs-20261223-202131.jsonl`](../runs/gs-20261223-202131.jsonl) |
| Fresh 6.5h live target shift (`keepAliveUntilCap`) | **INCOMPLETE** | [`../runs/gs-20261223-202131.jsonl`](../runs/gs-20261223-202131.jsonl) — started `2026-12-23T20:21:31.869Z`; last heartbeat `2026-12-23T20:42:10.437Z` (92 events, 4 heartbeats, ~20m 38.6s); **no `shift.end`**, no final report. Draft PRs #2/#3 exist, but the 6h+ criterion was not reached |
| Product fixes through headless Tirion + Sonar PR gate | [#2](https://github.com/Team-Chappal/graveshift/pull/2), [#3](https://github.com/Team-Chappal/graveshift/pull/3), [#4](https://github.com/Team-Chappal/graveshift/pull/4), [#5](https://github.com/Team-Chappal/graveshift/pull/5) merged to `main` (`0ee3e73`); test count `127/127` |
| Native Excalidraw architecture diagram + source | [`assets/architecture.png`](assets/architecture.png) · [`assets/grave-shift-architecture.excalidraw`](assets/grave-shift-architecture.excalidraw) |
| MIT License | [`../LICENSE`](../LICENSE) |

Overnight window (JSONL): `2026-12-22T06:05:08.449Z` → `2026-12-22T12:39:29.806Z` (**6h 34m 21s**).

## Scorecard Map (for Judges & AI Evaluators)

| Criterion | Pts | Where to Verify |
|---|---:|---|
| Tirion & SonarQube | 25 | Demo beat 1, [`../runs/build/`](../runs/build/), [`PROOFS.md`](PROOFS.md#3-sonarqube-cloud-quality-gate-proof), SonarCloud dashboard |
| Omega runtime & durability | 25 | [`../src/omega-crew.js`](../src/omega-crew.js) (`createOmega`, `defineCrew`, `AgentWorkflowRunner`, `FileDurableRunStore`, `omega-memory`), [`../src/surgeon.js`](../src/surgeon.js#L1), `runs/demo-kill-2026-12-23T17-15-43.jsonl`, `runs/gs-20261222-060508.jsonl` |
| Both tools together | 20 | [`../ARCHITECTURE.md`](../ARCHITECTURE.md#3-omega--tirion-integration-exact-implementation) (Omega orchestrates headless Tirion as sole writer; Gate + Sonar check) |
| Real-team trustworthiness | 20 | `0` fake PRs, 25 `needs_secret` blocks explained, [`SECURITY.md`](SECURITY.md) |
| Demo video (≤ 3 min) | 10 | https://youtu.be/45uYs1mSb_Y (2:54) |
| Best Morning Report (bonus) | — | Live HTML + Discord `#morning-report` digest |
