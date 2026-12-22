# Grave Shift — Offline Pull-the-Plug Demo Report

- **Shift ID:** `demo-2026-12-22T17-57-24`
- **Mode:** `demo`
- **Phase:** `ENDED`
- **Started:** 2026-12-22T17:57:27.129Z · **Ended:** 2026-12-22T17:57:31.583Z
- **Duration:** 4s
- **Target:** Team-Chappal_graveshift (SHA: `n/a`)
- **Sonar Quality Gate:** `NOT_AVAILABLE`
- **Crash / Resume:** YES (1 resume event(s))

## KPI Summary

| Metric | Value |
|---|---:|
| Autopsied | 3 |
| Dead silencers removed | 2 |
| Real fixes proven (gated / PR) | 1 (1 draft PRs) |
| Kept justified | 1 |
| Parked (needs morning call) | 1 |
| Dead letters | 0 |
| Anti-cheat catches | 0 |
| Tirion spent / reference savings | $0.00 / $0.00 |

## Needs Your Morning Call

| Item | Reason | Risk | Location | Suggested Action |
|---|---|---|---|---|
| `demo-a2-0003` | `sonar_proof_unavailable` | MEDIUM | `src/sonar.js:1` | // NOSONAR |

## Proven Fixes

| Item | Lane | File | Silencer | Diff | Receipt | PR | Model |
|---|---|---|---|---|---|---|---|
| `demo-a-0002` | A | `src/failing.js:1` | `ESLINT_DISABLE` | 1 file changed, 1 insertion(+), 1 deletion(-) | `4aab3d6f9b08` (verified) | PR_OPENED | `fixture-patch` |

## What Went Wrong & Not Done

- **Timeouts:** 0
- **Exit-75 transient retries:** 0
- **Anti-cheat catches:** 0
- **Quota pauses:** 0
- **Unstabilized flakes:** 0
- **Open / unfinished items:** 0
- **Runtime errors logged:** 0

## Sentinel Security Ledger

- **Protected paths blocked:** 0
- **Secret-shaped hits blocked:** 0
- **Total redactions applied:** 0
- **Receipt hash verification:** 1 valid / 0 invalid
- **Windows confinement note:** On Windows (win32), Omega LocalSandbox does not enforce OS-level network or filesystem confinement. Grave Shift enforces inheritEnv:false, fail-on-ask, tirion secrets scan, protected-path deny lists, regex redaction, anti-cheat diff guards, and draft PRs only. Use WSL2 (Linux) or Docker for OS-level isolation.

## Timeline & Raw Evidence

- **Event log:** `runs/demo-2026-12-22T17-57-24.jsonl` (45 events)

```text
2026-12-22T17:57:31.345Z [agent.say] demo-a-0002
2026-12-22T17:57:31.349Z [tool.call] demo-a-0002
2026-12-22T17:57:31.353Z [tirion.launch] demo-a-0002
2026-12-22T17:57:31.356Z [tirion.call] demo-a-0002
2026-12-22T17:57:31.363Z [omega.gate] demo-a-0002
2026-12-22T17:57:31.365Z [agent.say] demo-a-0002
2026-12-22T17:57:31.366Z [tool.call] demo-a-0002
2026-12-22T17:57:31.446Z [tool.call] demo-a-0002
2026-12-22T17:57:31.462Z [item.transition] demo-a-0002 FIXING -> GATED
2026-12-22T17:57:31.467Z [item.transition] demo-a-0002 GATED -> PR_OPENED — demo.pr_skipped
2026-12-22T17:57:31.471Z [tool.call] demo-a-0002
2026-12-22T17:57:31.496Z [omega.autopsy] demo-a2-0003
2026-12-22T17:57:31.504Z [item.transition] demo-a2-0003 QUEUED -> PARKED_NEEDS_USER — demo.autopsy.sonar
2026-12-22T17:57:31.536Z [omega.autopsy] demo-c-0004
2026-12-22T17:57:31.539Z [agent.say] demo-c-0004
2026-12-22T17:57:31.556Z [tool.call] demo-c-0004
2026-12-22T17:57:31.564Z [item.transition] demo-c-0004 QUEUED -> STRIPPED — demo.autopsy.strip
2026-12-22T17:57:31.572Z [item.transition] demo-c-0004 STRIPPED -> PROVEN_CLEAN — demo.autopsy.check
2026-12-22T17:57:31.589Z [shift.drain] — queue_exhausted
2026-12-22T17:57:31.591Z [shift.end] — queue_exhausted
```
