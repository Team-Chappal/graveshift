# Grave Shift

**Green gates that lie.** An overnight Omega crew, built with Tirion, that reopens fake-green silencers on a real repo, proves each one, and only ships a draft PR when Gate says so.

| | |
|---|---|
| Hackathon | [WeMakeDevs Night Shift](https://www.wemakedevs.org/hackathons/nightshift) · Dec 17–23, 2026 |
| Built with | **Tirion** (Sonar) |
| Runs on | **Omega** (Future AGI) |
| SonarQube `main` | **[Passed](https://sonarcloud.io/dashboard?id=Team-Chappal_graveshift)** |
| License | [MIT](LICENSE) |

**Judges — start here**

| Proof | Link |
|---|---|
| 6h 34m unattended ledger | [runs/gs-20261222-060508.jsonl](runs/gs-20261222-060508.jsonl) |
| Morning report | [reports/overnight/morning-report.html](reports/overnight/morning-report.html) · [live HTML](https://raw.githack.com/Team-Chappal/graveshift/main/reports/overnight/morning-report.html) |
| Pull-the-plug (offline, $0) | `npm run demo:resume` → [reports/demo/morning-report.html](reports/demo/morning-report.html) |
| How we used Tirion | `runs/build/` session exports |
| Paste-ready submit fields | [docs/SUBMISSION.md](docs/SUBMISSION.md) |
| Demo shot list (≤3 min) | [docs/DEMO.md](docs/DEMO.md) |

Last reviewed: 22 Dec 2026.

**Team — before the form:** upload the 2:01 demo ([docs/DEMO.md](docs/DEMO.md)) to YouTube unlisted, paste the five fields ([docs/SUBMISSION.md](docs/SUBMISSION.md)), post X + LinkedIn ([docs/SOCIAL.md](docs/SOCIAL.md)). Do not start another overnight shift.

---

## What it does

People (and coding agents) hide failures with `eslint-disable`, `NOSONAR`, `@ts-ignore`, `as any`, `it.skip`, and hollow tests. CI stays green. The bug stays.

Grave Shift clocks in on a target folder and works the queue until the hour cap or the queue is empty:

1. **Scout** finds silencers (and Sonar issues). Justified ones stay `KEPT_JUSTIFIED`.
2. **Autopsy** (Omega, lanes A/B/C) strips **one** silencer in a `tirion worktree` and runs the real check at **$0 LLM**.
3. **Surgeon** is the only writer: headless `tirion --prompt --fail-on-ask` via Omega `CommandSubagentRunner` (`inheritEnv: false`). If a model dies (quota/timeout), the next free lane runs.
4. **Gate** is fail-closed: `tirion secrets scan`, protected paths, anti-cheat diff, tests, Sonar. No auto-merge. Draft PRs only.
5. **Reporter** builds the morning report **only** from the JSONL ledger.

**Best-tier loop (Night Shift scorecard):** Omega schedules and recovers → Tirion patches → nothing is trusted until Gate + Sonar.

---

## Overnight run (qualifying 6 hours)

Live shift on a [mermaid](https://github.com/mermaid-js/mermaid) fork. Nobody answered the agents.

| | |
|---|---|
| Shift | `gs-20261222-060508` |
| Mode | `live` |
| Window | `2026-12-22T06:05:08Z` → `12:39:29Z` |
| Duration | **6h 34m 21s** (`time_limit_reached`) |
| Queued | 1191 |
| Autopsied | 48 |
| Kept justified | 142 |
| Parked (needs you) | 25 |
| Dead letters | 23 |
| Draft PRs | **0** |

Zero PRs is not an empty night. Gate refused to open a draft for unproven work (quota, 180s Tirion timeouts, mermaid worktrees without `node_modules`/`vitest`). The ledger and the **What went wrong** section are the artifact.

Raw first/last events:

```text
{"ts":"2026-12-22T06:05:08.449Z","event":"shift.start","data":{"mode":"live","hours":6.5}}
{"ts":"2026-12-22T12:39:29.806Z","event":"shift.end","data":{"reason":"time_limit_reached"}}
```

---

## Pull-the-plug (judges: run this)

The 6h live shift did **not** crash. Resume is proven by the harness below (hard-kill after 2 ticks in a child process, then a new process continues). Four assertions must pass: terminal items untouched, `shift.resume` in the log, all items terminal after, **zero repeated** `item.transition`s.

```powershell
git clone https://github.com/Team-Chappal/graveshift.git
cd graveshift
npm install
npm test                 # 110 passing
npm run demo:resume      # ~15s, $0 tokens, no API keys
```

Expected: `Result: PASS` · `terminalUntouched` · `resumeEventSeen` · `allTerminalAfter` · `zeroRepeatedWork`.

Verified on this machine 22 Dec 2026: **PASS** (5 items, 2 finished before kill, 3 resumed).

---

## Quick start (TUI — what the overnight tape shows)

```powershell
npm install
npm link
cd <any-js-ts-repo>
graveshift
```

That folder is the target. Type `/start` (or `/start --hours 6.5 --mode live`). `/` lists commands. `/report --open` is the morning report.

| Slash | Same as |
|---|---|
| `/scan` | Audit silencers |
| `/doctor` | Node, Git, Tirion, `gh`, key **names** |
| `/start` | Overnight shift on this folder |
| `/resume` | Continue last checkpoint |
| `/report --open` | Morning report |
| `/demo` | Pull-the-plug harness |

No API key needed for `scan`, `doctor`, `demo:resume`, or `ui`.

Live shift needs Tirion on PATH plus at least one of Groq / Freepi / Gemini / OpenRouter. Failover order: Groq → Freepi DeepSeek → Gemini flash → Gemini lite → OpenRouter Nemotron.

---

## Crew

| Role | Job | Tool |
|---|---|---|
| Orchestrator | Queue, checkpoints, locks, budget, quota pause | Omega durable workflow |
| Scout | Silencers + Sonar issues | SonarQube Cloud API |
| Autopsy | Strip one silencer, prove fail/clean | `tirion worktree` |
| Surgeon | Only writer | `tirion --prompt` + Omega subagent |
| Gate | Secrets, anti-cheat, tests, Sonar, draft PR | `tirion secrets scan` |
| Reporter | Honest HTML/MD from JSONL only | Deterministic builder |

---

## Repo map

```text
src/           orchestrator, scout, autopsy, surgeon, guard, tui, reporter
demo-target/   fixture for npm run demo:resume
runs/          redacted JSONL (6h live + Tirion build sessions)
reports/       overnight/ and demo/ morning reports
docs/          SUBMISSION.md · DEMO.md · FEEDBACK.md · SOCIAL.md
```

More: [GUIDE.md](GUIDE.md) · [ARCHITECTURE.md](ARCHITECTURE.md)

---

## Windows confinement (honest)

On Windows, Omega `LocalSandbox` is **not** OS-level isolation. Overnight safety is `inheritEnv: false`, Tirion `fail-on-ask`, secrets scan, path deny-lists, redaction, anti-cheat diffs, draft PRs only. Use WSL2 or Docker for OS-level isolation.

---

## AI tools (FAQ)

- **Primary builder:** Tirion — M0–M4 in `runs/build/`.
- **Runtime:** Omega — queue, fan-out, `CommandSubagentRunner`, recovery.
- **Auxiliary:** T3 Code / OpenCode — research, docs, TUI, remaining modules after free-tier Tirion quota.

---

## License

[MIT](LICENSE) © 2026 Team-Chappal
