# Grave Shift

CI stays green because someone pasted `eslint-disable`, `NOSONAR`, or `it.skip` and never came back. Grave Shift is the overnight crew that reopens those silencers, proves which ones still fail, and only lets Tirion write if Gate and SonarQube both say so.

<p>
  <a href="https://www.wemakedevs.org/hackathons/nightshift"><img src="https://img.shields.io/badge/Night%20Shift-WeMakeDevs-111111?style=flat-square" alt="Night Shift"></a>
  <a href="https://sonarcloud.io/dashboard?id=Team-Chappal_graveshift"><img src="https://img.shields.io/badge/SonarQube-Passed-4E9A51?style=flat-square" alt="SonarQube Passed"></a>
  <a href="https://github.com/Team-Chappal/graveshift/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-0B6E99?style=flat-square" alt="MIT"></a>
  <img src="https://img.shields.io/badge/overnight-6h%2034m-B23A24?style=flat-square" alt="6h 34m unattended">
  <img src="https://img.shields.io/badge/draft%20PRs-0-6B6B6B?style=flat-square" alt="0 draft PRs">
</p>

Built with **Tirion** (Sonar). Runs on **Omega** (Future AGI). Gated by **SonarQube Cloud**.

## Demo (2:54)

[![Grave Shift demo: Tirion sessions passing scout.js tests](docs/assets/demo.jpg)](https://youtu.be/45uYs1mSb_Y)

[Watch on YouTube](https://youtu.be/45uYs1mSb_Y) · unlisted, under 3 minutes · Tirion, overnight TUI, pull-the-plug, Sonar, morning report.

## Crew

```mermaid
flowchart LR
  Scout -->|"silencers + Sonar issues"| Autopsy
  Autopsy -->|"proven failing, $0 LLM"| Surgeon
  Surgeon -->|"headless Tirion patch"| Gate
  Gate -->|"secrets, tests, Sonar"| Reporter
  Gate -.->|"park / dead letter"| Reporter
```

| Agent | Job |
|---|---|
| **Scout** | Finds silencers. Leaves ones that already have a real reason. |
| **Autopsy** | Strips one in a Tirion worktree and runs the real check. No LLM. |
| **Surgeon** | Only writer. Headless Tirion, `--fail-on-ask`. Next free lane if a model dies. |
| **Gate** | Secrets, anti-cheat diff, tests, Sonar. Draft PRs only. Never auto-merges. |
| **Reporter** | Morning HTML from the JSONL. Discord digest if a webhook is set. |

## Overnight · mermaid fork

Nobody at the keyboard. `2026-12-22T06:05:08Z` → `12:39:29Z`. `time_limit_reached`.

| Queued | Autopsied | Kept justified | Parked | Dead letters | Draft PRs |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1191 | 48 | 142 | 25 | 23 | **0** |

Gate refused unproven diffs (quota, 180s Tirion timeouts, mermaid worktrees without `node_modules` / vitest). The empty PR list is the artifact.

<p align="center">
  <img src="docs/assets/tui.jpg" alt="Overnight TUI: GRAVE SHIFT LIVE, tirion --fail-on-ask, free-lane failover, elapsed 2h50" width="900">
</p>

### Morning report

Light theme is the default. GitHub `blob` shows source. Use this live preview (not githack, that one caches the old dark page):

https://htmlpreview.github.io/?https://github.com/Team-Chappal/graveshift/blob/main/reports/overnight/morning-report.html

[![Morning report overview, light theme](docs/assets/report.jpg)](https://htmlpreview.github.io/?https://github.com/Team-Chappal/graveshift/blob/main/reports/overnight/morning-report.html)

Source: [`reports/overnight/morning-report.html`](reports/overnight/morning-report.html) · [`MORNING_REPORT.md`](reports/overnight/MORNING_REPORT.md)

### Ledger

[`runs/gs-20261222-060508.jsonl`](runs/gs-20261222-060508.jsonl) · 2,575 events.

```text
{"ts":"2026-12-22T06:05:08.449Z","event":"shift.start","data":{"mode":"live","hours":6.5}}
{"ts":"2026-12-22T12:39:29.806Z","event":"shift.end","data":{"reason":"time_limit_reached"}}
```

## SonarQube Cloud

Quality gate **Passed** on `main`. 0 issues. 0.4% duplication. Security A.

[![SonarQube Cloud: Passed, 0 issues, 0.4% duplication, security A](docs/assets/sonar.jpg)](https://sonarcloud.io/dashboard?id=Team-Chappal_graveshift)

https://sonarcloud.io/dashboard?id=Team-Chappal_graveshift

Inside the crew, `NOSONAR` is parked unless branch analysis can prove the removal. We do not pretend ESLint can stand in for Sonar.

## Pull the plug

The 6h shift did not crash. Judges can still prove resume offline, $0 tokens, no API keys:

```powershell
git clone https://github.com/Team-Chappal/graveshift.git
cd graveshift
npm install
npm test
npm run demo:resume
```

Expected: `Result: PASS` · `terminalUntouched` · `resumeEventSeen` · `allTerminalAfter` · `zeroRepeatedWork`.

Demo report: [`reports/demo/morning-report.html`](reports/demo/morning-report.html)

## Run it

```powershell
npm install
npm link
cd <any-js-ts-repo>
graveshift
```

`/start` or `/start --hours 6.5 --mode live`. `/` lists commands. `/report --open` is the morning report.

| Slash | Same as |
|---|---|
| `/scan` | Audit silencers |
| `/doctor` | Node, Git, Tirion, `gh`, key names |
| `/start` | Overnight shift on this folder |
| `/resume` | Continue last checkpoint |
| `/report --open` | Morning report |
| `/demo` | Pull-the-plug harness |

`scan`, `doctor`, `demo:resume`, and `ui` need no API key. Live shift needs Tirion on PATH plus at least one of Groq / Freepi / Gemini / OpenRouter. Failover: Groq → Freepi DeepSeek → Gemini flash → Gemini lite → OpenRouter Nemotron.

More: [GUIDE.md](GUIDE.md) · [ARCHITECTURE.md](ARCHITECTURE.md)

## Windows confinement

Omega `LocalSandbox` is not OS-level isolation on Windows. Overnight safety is `inheritEnv: false`, Tirion `fail-on-ask`, secrets scan, path deny-lists, redaction, anti-cheat diffs, draft PRs only.

## AI tools

- **Primary builder:** Tirion. Session exports in [`runs/build/`](runs/build/).
- **Runtime:** Omega. Queue, fan-out, `CommandSubagentRunner`, recovery.
- **Auxiliary:** T3 Code / OpenCode after free-tier Tirion quota. Listed here because the FAQ asks.

## License

[MIT](LICENSE) © 2026 Team-Chappal

Last reviewed: 23 Dec 2026.
