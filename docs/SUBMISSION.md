# Night Shift — paste this, then do the human steps

Deadline: **Wednesday 23 December 2026, 11:59 PM IST**  
Form: sign in at [wemakedevs.org/hackathons/nightshift](https://www.wemakedevs.org/hackathons/nightshift) → **Register now / Submit project**.

## Five qualify fields

| Form field | Paste |
|---|---|
| GitHub repo | https://github.com/Team-Chappal/graveshift |
| SonarQube Cloud (gate on `main`) | https://sonarcloud.io/dashboard?id=Team-Chappal_graveshift |
| 6-hour run log | https://github.com/Team-Chappal/graveshift/blob/main/runs/gs-20261222-060508.jsonl |
| Demo video (≤ 3 min, YouTube **unlisted**) | *(after you cut the tape — see [DEMO.md](DEMO.md))* |
| Feedback | paste from [FEEDBACK.md](FEEDBACK.md) |

Bonus URLs (same form):

| Field | Paste |
|---|---|
| Morning report | https://github.com/Team-Chappal/graveshift/blob/main/reports/overnight/morning-report.html |
| Morning report (rendered) | https://raw.githack.com/Team-Chappal/graveshift/main/reports/overnight/morning-report.html |
| Markdown twin | https://github.com/Team-Chappal/graveshift/blob/main/reports/overnight/MORNING_REPORT.md |
| X post | *(after you post [SOCIAL.md](SOCIAL.md))* |
| LinkedIn post | *(after you post [SOCIAL.md](SOCIAL.md))* |

## You still must (this morning)

Nothing below can be done from this machine without you.

1. **Cut the demo** — [DEMO.md](DEMO.md). Speed the 6h TUI tape to ~60s. Record Tirion + Sonar (~40s). Record `npm run demo:resume` (~50s). Open the overnight HTML report (~25s). Upload YouTube **unlisted**, ≤ 3:00. Paste the URL on the form.
2. **Submit the form** — all teammates already registered on the same Night Shift page.
3. **Post X + LinkedIn** — copy from [SOCIAL.md](SOCIAL.md). Tag Sonar, Future AGI, WeMakeDevs. Paste both URLs on the form.
4. **Star** https://github.com/future-agi/omega (HomeView draw).
5. Do **not** start another 6.5h mermaid shift. Do **not** invent PRs.

## Proof already in the repo

| Proof | Where |
|---|---|
| Unattended 6h 34m 21s live shift | `runs/gs-20261222-060508.jsonl` (`time_limit_reached`) |
| Honest morning report (0 draft PRs) | `reports/overnight/` |
| Pull-the-plug harness PASS | `npm run demo:resume` · `reports/demo/` · `runs/demo-*.jsonl` |
| Tirion built the crew | `runs/build/` |
| Sonar gate Passed on product `src/` | project `Team-Chappal_graveshift` |
| MIT | `LICENSE` |

Overnight window: `2026-12-22T06:05:08.449Z` → `12:39:29.806Z`.

## Scorecard map (so judges find Omega + Tirion)

| Criterion | Where they see it |
|---|---|
| Built with Tirion | Demo beat 1, `runs/build/`, README |
| Omega crew (agents + durable) | Demo beat 2 (TUI), JSONL `agent.say` / `tool.call` / `tirion.launch` |
| Pull the plug | Demo beat 3, `npm run demo:resume` |
| ≥6h unattended | JSONL + report duration |
| Fail-closed / honest | 0 PRs, **What went wrong**, parked `needs_secret` |
