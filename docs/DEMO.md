# Demo video — shot list (≤ 3:00)

You already have the 6-hour TUI tape. **Speed it to 45–60 seconds.** Record three more clips. Total under 2:50.

Upload **YouTube unlisted**. That URL is the form’s demo field. Do **not** upload the 6h file.

## Beat 1 — Tirion built it + Sonar (0:00–0:40)

**Record now.** Grave Shift folder, not mermaid.

1. Open **Tirion** on `C:\Rishabh\Hackathons\nightshift`.
2. 8s: wordmark / `ARCHITECTURE.md` or README in the session.
3. Optional: `/review` or a one-line prompt (“summarize the crew”).
4. Browser 6s: https://github.com/Team-Chappal/graveshift
5. Browser 8s: https://sonarcloud.io/dashboard?id=Team-Chappal_graveshift — **Quality gate Passed**.

**Say:** “Built with Tirion. Crew runs on Omega. Gate is green on real code.”

## Beat 2 — Agents at work (0:40–1:35) = your tape

From the 6h recording, keep **four readable moments** (even if the rest is sped up):

1. `/start` (or `/start --hours 6.5 --mode live`)
2. Scout / scan counts
3. A tool card + `tirion.launch` with a model name
4. A result (`ok` / `fail` / next lane)

If the whole night is a blur, judges cannot score Omega.

## Beat 3 — Pull the plug (1:35–2:25) = **new recording**

Overnight did not crash. Film this:

```powershell
cd C:\Rishabh\Hackathons\nightshift
npm run demo:resume
```

The command **kills itself after 2 ticks**, then **starts a second process** and resumes. On camera you will see `PASS` and four checks. Point at:

- `2 terminal before kill → 3 resumed`
- `[PASS] resumeEventSeen`
- `[PASS] zeroRepeatedWork`

Then open `reports/demo/morning-report.html` for 3 seconds.

That is the official judge repro. They can run the same command.

## Beat 4 — Morning report (2:25–2:50)

Open [reports/overnight/morning-report.html](../reports/overnight/morning-report.html) locally (`start reports\overnight\morning-report.html`).

Scroll: **6h 34m** → KPI strip → **Needs your morning call** → **What went wrong** (96 timeouts, 0 PRs).

**Say:** “Fail-closed. No draft PR for unproven diffs. The log is in runs/.”

End card (2s): repo URL + log URL.

## Voiceover (if you talk)

> Green gates that lie — silencers that keep CI green. Grave Shift is an Omega crew built with Tirion. Scout finds them, Autopsy proves them at zero LLM cost, headless Tirion is the only writer, Gate refuses to ship junk. Six hours thirty-four minutes unattended on mermaid. Pull the plug: kill, new process, zero repeated work. Morning report is honest: forty-eight autopsied, twenty-five parked, no fake PRs.

## Do not

- Submit the 6h file as the demo
- Split-screen an empty Tirion window
- Invent PRs
- Go past 3:00
