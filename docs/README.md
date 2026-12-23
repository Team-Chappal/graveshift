# Grave Shift — Documentation Portal

Production documentation for **Grave Shift** (`Team-Chappal/graveshift`), an overnight, crash-safe **Omega + Tirion** multi-agent system built for the **WeMakeDevs Night Shift Hackathon** (Dec 17–23, 2026).

> **For AI Agents & Automated Reviewers:** Start with [`/llms.txt`](../llms.txt) for a single-file, fact-indexed map of every module, proof record, verification command, and non-claim.

---

## Start Here (by Role)

| Reader | Recommended Path | Time |
|---|---|---:|
| **Hackathon Judge / Evaluator** | [`docs/PROOFS.md`](PROOFS.md) → [`ARCHITECTURE.md`](../ARCHITECTURE.md) → [`docs/SUBMISSION.md`](SUBMISSION.md) | 5 min |
| **AI Review Agent** | [`llms.txt`](../llms.txt) → [`docs/PROOFS.md`](PROOFS.md) → [`reports/overnight/report-data.json`](../reports/overnight/report-data.json) | 1 min |
| **Security / Platform Engineer** | [`docs/SECURITY.md`](SECURITY.md) → [`ARCHITECTURE.md`](../ARCHITECTURE.md) §6 → [`src/guard.js`](../src/guard.js) | 5 min |
| **Operator / Developer Trying It** | [`GUIDE.md`](../GUIDE.md) → [`docs/RUNBOOK.md`](RUNBOOK.md) | 3 min |
| **Contributor** | [`AGENTS.md`](../AGENTS.md) → [`ARCHITECTURE.md`](../ARCHITECTURE.md) → `npm test` | 5 min |

---

## Core Engineering Documentation

| Document | Scope |
|---|---|
| [`../llms.txt`](../llms.txt) | Machine- and agent-friendly single-page repository manifest, verified metrics, and explicit non-claims |
| [`../README.md`](../README.md) | Public landing page, judges quick-link table, architecture visual, screenshots, and quickstart |
| [`../ARCHITECTURE.md`](../ARCHITECTURE.md) | **As-built** architecture specification: all 21 `src/*.js` modules, exports, state machine, Omega/Tirion wiring, Gate checks, failover, persistence protocol |
| [`PROOFS.md`](PROOFS.md) | **Forensic audit dossier**: verified numbers, timestamps, event taxonomy, 167-call model matrix, root causes of 25 parked / 23 dead-letter items, SonarQube API snapshot, crash-resume logs, build sessions, test suite, commit timeline |
| [`SECURITY.md`](SECURITY.md) | Threat model, honest Windows `LocalSandbox` limits, 7 defense-in-depth layers, env allowlist, forbidden flags, protected paths, anti-cheat rules, redaction, WSL2/Docker guidance |
| [`RUNBOOK.md`](RUNBOOK.md) | Operational runbook: install, CLI, TUI slash commands, MCP server setup, live dashboard, Discord webhook digest, SonarQube Cloud setup, crash recovery, troubleshooting |
| [`../GUIDE.md`](../GUIDE.md) | Concise user & setup guide |

---

## Hackathon & Submission Archive

| Document | Scope |
|---|---|
| [`SUBMISSION.md`](SUBMISSION.md) | Final submission form values and scorecard mapping |
| [`../SUBMISSION_CHECKLIST.md`](../SUBMISSION_CHECKLIST.md) | Qualify & bonus verification checklist |
| [`FEEDBACK.md`](FEEDBACK.md) | Product feedback on Tirion and Omega (what worked, what broke, what's missing) |
| [`DEMO.md`](DEMO.md) | Walkthrough & shot list for the unlisted 2:54 demo video |
| [`SOCIAL.md`](SOCIAL.md) | X and LinkedIn post copy |
| [`RULES.md`](RULES.md) | Verbatim hackathon rules (archived 2026-12-20) |
| [`SCHEDULE.md`](SCHEDULE.md) | Event timeline & deadlines (archived 2026-12-20) |
| [`JUDGES.md`](JUDGES.md) | Official judge panel (archived 2026-12-20) |
| [`FAQ.md`](FAQ.md) | Official FAQ (archived 2026-12-20) |

---

## Primary Evidence & Live Links

| Artifact | Location |
|---|---|
| Public repository (MIT) | https://github.com/Team-Chappal/graveshift |
| Demo video (YouTube, unlisted, 2:54) | https://youtu.be/45uYs1mSb_Y |
| Live Morning Report (GitHub Pages, light HTML) | https://team-chappal.github.io/graveshift/reports/overnight/morning-report.html |
| SonarQube Cloud dashboard (`main`: Passed) | https://sonarcloud.io/dashboard?id=Team-Chappal_graveshift |
| 6h 34m 21s live overnight ledger | [`../runs/gs-20261222-060508.jsonl`](../runs/gs-20261222-060508.jsonl) |
| Overnight Morning Report source | [`../reports/overnight/`](../reports/overnight/) (`morning-report.html`, `MORNING_REPORT.md`, `report-data.json`) |
| Offline crash-resume demo logs | [`../runs/demo-2026-12-22T18-07-18.jsonl`](../runs/demo-2026-12-22T18-07-18.jsonl) (latest of 3) |
| Offline demo Morning Report | [`../reports/demo/`](../reports/demo/) |
| Tirion build session logs (121 files) | [`../runs/build/`](../runs/build/) |
| Editable architecture diagram | [`assets/grave-shift-architecture.excalidraw`](assets/grave-shift-architecture.excalidraw) (rendered: [`assets/architecture.png`](assets/architecture.png)) |

---

## Documentation Principles

1. **Every claim traces to an artifact.** Metrics, timestamps, counts, and statuses in these docs are extracted directly from committed ledgers, `report-data.json`, live API responses, and `node --test test/` output.
2. **Failures are documented alongside successes.** Zero draft PRs, 25 `needs_secret` blocks, 23 dead letters, 96 timeouts, quota exhaustion, failed Tirion build sessions (`runs/build/attempts/`), and Windows sandbox limits are all disclosed verbatim.
3. **Zero secrets.** No API keys, tokens, `.env` contents, or Discord webhook URLs appear anywhere in documentation or committed evidence.
4. **Live vs. demo separation.** The 6h 34m unattended live run (`mode: "live"`) and the offline pull-the-plug fixture (`mode: "demo"`) write to separate logs and report directories and are never conflated.
