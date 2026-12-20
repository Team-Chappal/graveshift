# Grave Shift — Submission Checklist, Audit & Judging

Deadline: **Wed, Dec 23, 11:59 PM IST** · Source: https://www.wemakedevs.org/hackathons/nightshift · Design: [ARCHITECTURE.md](ARCHITECTURE.md)

## Pre-build fixes (from 2026-12-20 audit)

- [x] **MIT `LICENSE`** added at repo root (Rule 04)
- [x] **`AGENTS.md` + `ARCHITECTURE.md`** locked & ready for Tirion
- [x] **Starred `future-agi/omega`** (HomeView draw) + `tirioncode/tirion`
- [ ] **Register on WeMakeDevs** (every team member)
- [x] **Configure a model provider in Tirion** (`tirion doctor` clears the missing-provider warning; Google free tier)
- [x] **Final name locked: Grave Shift** — repo renamed to `Team-Chappal/graveshift` *before* SonarQube Cloud import
- [x] **Removed `docs/raw/` & `notes/extract_text.py` from git** (raw scraped HTML/Python would break the gate; local copies are gitignored)
- [ ] **Import renamed repo into SonarQube Cloud** → confirm **OSS plan** (branch + PR analysis) vs Free plan (`main`-only), confirm green default quality gate on `main` (never weaken!)
- [ ] **Pick & fork a real MIT/Apache JS/TS OSS repo** with **80–150+ natural silencers** into `Team-Chappal/`
- [ ] **Verify Day-1 smoke tests** (`tirion --prompt --format result-json`, `CommandSubagentRunner` with `inheritEnv: false` + Windows path env vars, Omega v1.8.3 exports, `git config core.longpaths true`)

## Qualify (all required to be judged)

- [ ] Built with **Tirion** (primary builder; commits reflect real Tirion sessions; `/cost` & `/review` captured)
- [ ] Auxiliary AI tools listed in README (**T3 Code / OpenCode** used for research, docs, ideation)
- [ ] Public GitHub repo, started during the hackathon (Dec 17–23), **MIT `LICENSE`**, clear README, zero secrets committed
- [ ] Repo connected to **SonarQube Cloud**, default quality gate **passing on `main`** (never weakened)
- [ ] Agents run on **Omega**, unattended **≥ 6 continuous hours** with timestamped redacted log in `runs/`
  - Disable Windows sleep/hibernate + auto-restart before starting
  - **Do NOT touch/answer agents** during the 6h window
  - **Do NOT run the recorded pull-the-plug test inside the 6h window** (run before or after)
- [ ] **Pull-the-plug test passes**: kill mid-job → restart → resumes from last saved step with 0 repeated work
  - Plus zero-token local `npm run demo:resume` harness so finalist judges can reproduce offline in 2 min
- [ ] **Demo video ≤ 3 min** (4 beats below)
- [ ] **Feedback form** submitted (Tirion + Omega: what worked / broke / missing — note real bugs hit!)

> ⚠️ To win **any** prize the project must use **both** Tirion and Omega.

### Bonus entries

- [x] Star [Omega on GitHub](https://github.com/future-agi/omega) (HomeView draw — also requires registration)
- [ ] Post on **both X and LinkedIn** about the build before Dec 23, 11:59 PM IST, tagging all 3 sponsors:
  - X: [@SonarSource](https://x.com/SonarSource) [@FutureAGI_](https://x.com/FutureAGI_) [@WeMakeDevs](https://x.com/WeMakeDevs)
  - LinkedIn: [Sonar](https://www.linkedin.com/company/sonarsource/) · [Future AGI](https://www.linkedin.com/company/futureagi/) · [WeMakeDevs](https://www.linkedin.com/company/wemakedevs)
- [ ] Add both post links to the submission form

## Demo video plan (≤ 3:00 — 4 sharp beats)

1. **0:00–0:40 — Problem + Tirion Build:** "Green gates that lie." Show real Tirion session building the crew + `/review` + `/cost` savings report.
2. **0:40–1:40 — Live Autopsy Loop:** Show parallel lanes reopening a real silencer in `tirion worktree` → failure reproduced → headless Tirion fixes it → Gate/Sentinel checks (`tirion secrets scan`, anti-cheat diff guard, tests, SonarQube) → draft PR opened. (If showing an anti-cheat catch, use a real logged catch or explicitly label it as a unit test — Rule 09.)
3. **1:40–2:20 — Pull-the-Plug Test:** Hard-kill the running process mid-item → restart → resumes exact item/step with 0 completed items repeated.
4. **2:20–2:55 — Morning Autopsy Report:** Scroll **`reports/morning-report.html`** — shift window, KPI strip, Needs Your Morning Call, Proven Fixes with Proof Receipts, **What Went Wrong & Not Done**, Sentinel Security Ledger, honest Windows limit note.

## Prizes — $5,000 cash + bonuses

| Prize | Award |
|---|---|
| Best use of **both** tools | **$1,500** cash |
| Best use of **Tirion** | **$1,000** cash |
| Best use of **Omega** | **$1,000** cash |
| Best Morning Report (bonus) | **AirPods 5** for every team member |
| Best social media post (bonus) | **Keychron** mechanical keyboard |
| Star Omega draw (bonus) | **Apple HomeView** (random, registered + starred) |

Each team can win one cash prize; any qualifying team can also win either bonus.

## Judging scorecard (100 pts, finalists)

| Pts | Criterion | Judged by | How Grave Shift hits it |
|---:|---|---|---|
| 25 | **Tirion + SonarQube** | Sonar | Tirion builds repo + native `worktree`/`secrets scan`/`savings` + sole headless runtime writer; SonarQube gates `main` & draft PRs |
| 25 | **Omega** | Future AGI | 5 crisp roles + Orchestrator using real Omega workflows, parallel fan-out, `CommandSubagentRunner`, firewall/memory gate, inbox, receipts, budget cap, ≥6h clean log |
| 20 | **Tools together** *(tie-break)* | Sonar + Future AGI | **Best tier:** Omega schedules/guards/recovers → Tirion patches → SonarQube + independent tests gate every PR |
| 20 | **Real-world trust** | WeMakeDevs | Real OSS fork (not staged), `KEPT_JUSTIFIED` filter, PR cap, fail-closed secrets, honest failures report, zero Windows sandbox hype |
| 10 | **Demo ≤ 3 min** | WeMakeDevs | 1 thesis, 4 tight beats, real pull-the-plug test, memorable Morning Report |

## Process

1. WeMakeDevs checks every submission for basic qualification.
2. Shortlist by WeMakeDevs.
3. Finalists scored /100 by Sonar, Future AGI, and WeMakeDevs — **judges run the pull-the-plug test themselves on top finalists.**
