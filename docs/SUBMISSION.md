# Night Shift — what to submit (copy this)

Deadline: **Wednesday 23 December 2026, 11:59 PM IST**  
Form: sign in at [wemakedevs.org/hackathons/nightshift](https://www.wemakedevs.org/hackathons/nightshift) → **Register now / Submit project** (same account as registration).

## Paste these five fields

| Form field | Paste this |
|---|---|
| GitHub repo | https://github.com/Team-Chappal/graveshift |
| SonarQube Cloud (gate on `main`) | https://sonarcloud.io/dashboard?id=Team-Chappal_graveshift |
| 6-hour run log | https://github.com/Team-Chappal/graveshift/blob/main/runs/gs-20261222-060508.jsonl |
| Morning report (bonus + demo end card) | https://github.com/Team-Chappal/graveshift/blob/main/reports/overnight/morning-report.html |
| Demo video (≤ 3 min, YouTube unlisted) | *(your URL after you cut the tape)* |
| Feedback form | fill on the same submit page (notes below) |
| X post (Keychron bonus) | *(URL)* |
| LinkedIn post (Keychron bonus) | *(URL)* |

## Proof already in this repo

- **Unattended live shift** `gs-20261222-060508` on the mermaid fork: **6h 34m 21s**  
  `shift.start` `2026-12-22T06:05:08.449Z` → `shift.end` `2026-12-22T12:39:29.806Z` (`time_limit_reached`).
- **Markdown twin:** [reports/overnight/MORNING_REPORT.md](../reports/overnight/MORNING_REPORT.md)
- **Offline pull-the-plug for judges:** `npm run demo:resume` (zero tokens, ~2 min).
- **Tirion build evidence:** `runs/build/`
- **MIT LICENSE**, README, `.env.example` (no secrets).

## Demo (≤ 3:00) — do not upload the 6h file

Cut from the TUI recording + one extra plug take:

1. **0:00–0:35** Tirion in this repo (or a `runs/build/` session) + Sonar **Passed**.
2. **0:35–1:25** TUI overnight: Scout → Autopsy → `tirion.launch` → result.
3. **1:25–2:20** Kill mid-job → `graveshift` / `/resume` **or** `npm run demo:resume`.
4. **2:20–2:55** Open `reports/overnight/morning-report.html` (6h 34m, parked items, what went wrong).

Optional: unlisted full TUI video linked only in the README. Judges will not watch 6 hours.

## Feedback (honest)

**Worked:** Omega durable JSONL + resume; `CommandSubagentRunner` + `inheritEnv: false`; headless `tirion --prompt --fail-on-ask`; lane failover (Groq → Freepi → Gemini → OpenRouter); Sonar gate on real `src/`.

**Broke:** Gemini quota; OpenRouter 180s timeouts; mermaid worktrees missing `node_modules`/`vitest` so many Lane C items parked `needs_secret` or dead-lettered; **0 draft PRs** (Gate did not ship unproven diffs).

**Missing:** Tirion/Omega Windows sandbox is not OS-level (documented); cheaper/faster free lanes; worktree install/hoist so autopsy checks run.

## Social (Keychron)

Post on **both** X and LinkedIn before the deadline, Night Shift named, tags:

- X: [@SonarSource](https://x.com/SonarSource) [@FutureAGI_](https://x.com/FutureAGI_) [@WeMakeDevs](https://x.com/WeMakeDevs)
- LinkedIn: [Sonar](https://www.linkedin.com/company/sonarsource/) · [Future AGI](https://www.linkedin.com/company/futureagi/) · [WeMakeDevs](https://www.linkedin.com/company/wemakedevs)

Star https://github.com/future-agi/omega (HomeView draw). Every teammate must be registered.
