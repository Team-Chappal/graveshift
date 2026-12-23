# Demo Video — Published (2:54, Unlisted)

- **Live YouTube URL:** https://youtu.be/45uYs1mSb_Y
- **Title:** `Grave Shift : overnight agents that reopen fake-green silencers`
- **Duration:** **2:54** (under the 3:00 hackathon cap)
- **Visibility:** Unlisted
- **Thumbnail:** [`assets/demo.jpg`](assets/demo.jpg)

## What the Demo Covers

- **Tirion building Grave Shift:** real Tirion sessions & passing tests (`runs/build/`).
- **Live overnight TUI:** Omega crew, `tirion --prompt --format result-json --prompt-permission-mode fail-on-ask`, free-lane failover, 6h 34m 21s unattended run on the mermaid fork (`runs/gs-20261222-060508.jsonl`).
- **Pull-the-plug crash recovery:** `npm run demo:resume` (offline, `$0`, `terminalUntouched`, `resumeEventSeen`, `allTerminalAfter`, `zeroRepeatedWork`).
- **SonarQube Cloud:** `main` quality gate **Passed** (`0` issues, `1.1%` duplication, `0.7%` new-code duplication vs `≤3%` gate, `11,534` ncloc, `127/127` tests passing, security `A` — live API values as of 2026-12-24 at revision `0ee3e73`; the video was recorded earlier when the live API showed `0.4%` duplication / `11,097` ncloc).
- **Honest Morning Report & Discord:** `48` autopsied, `25` parked (`needs_secret`), `23` dead letters, `96` timeouts, **`0` draft PRs** ([live HTML](https://team-chappal.github.io/graveshift/reports/overnight/morning-report.html)).

## Earlier Cut Reference

An earlier local `2:01` assembly (`demo-video/assemble.py`, `1920×1080`, H.264 + AAC, ~13 MB) is kept locally outside git (MP4 files are **not** committed). The final submitted video is the `2:54` YouTube upload linked above.

## Rules Followed

- ≤ 3:00 runtime (`2:54`)
- Shows Tirion, Omega agents running, SonarQube Cloud, and pull-the-plug test
- No invented PRs, no staged logs, no committed MP4 binaries
