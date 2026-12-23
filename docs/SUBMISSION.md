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
| SonarQube Cloud gate **Passed** on `main` (product repo) | [Dashboard](https://sonarcloud.io/dashboard?id=Team-Chappal_graveshift) · [`.sonarcloud.properties`](../.sonarcloud.properties) |
| Post-audit fixes PR | [PR #1](https://github.com/Team-Chappal/graveshift/pull/1) |
| Automated tests (`124/124` passing, 18 files) | `node --test test/` |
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
