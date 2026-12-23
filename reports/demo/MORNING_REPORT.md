# Grave Shift — Offline Pull-the-Plug Demo Report

- **Shift ID:** `demo-2026-12-22T18-07-18`
- **Mode:** `demo`
- **Phase:** `ENDED`
- **Started:** 2026-12-22T18:07:23.947Z · **Ended:** 2026-12-22T18:07:29.680Z
- **Duration:** 5s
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
| `demo-a-0002` | A | `src/failing.js:1` | `ESLINT_DISABLE` | 1 file changed, 1 insertion(+), 1 deletion(-) | `a00abd24da10` (verified) | PR_OPENED | `fixture-patch` |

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

- **Event log:** `runs/demo-2026-12-22T18-07-18.jsonl` (45 events)

```text
2026-12-22T18:07:29.418Z [agent.say] demo-a-0002
2026-12-22T18:07:29.421Z [tool.call] demo-a-0002
2026-12-22T18:07:29.423Z [tirion.launch] demo-a-0002
2026-12-22T18:07:29.427Z [tirion.call] demo-a-0002
2026-12-22T18:07:29.436Z [omega.gate] demo-a-0002
2026-12-22T18:07:29.438Z [agent.say] demo-a-0002
2026-12-22T18:07:29.441Z [tool.call] demo-a-0002
2026-12-22T18:07:29.532Z [tool.call] demo-a-0002
2026-12-22T18:07:29.550Z [item.transition] demo-a-0002 FIXING -> GATED
2026-12-22T18:07:29.556Z [item.transition] demo-a-0002 GATED -> PR_OPENED — demo.pr_skipped
2026-12-22T18:07:29.560Z [tool.call] demo-a-0002
2026-12-22T18:07:29.587Z [omega.autopsy] demo-a2-0003
2026-12-22T18:07:29.594Z [item.transition] demo-a2-0003 QUEUED -> PARKED_NEEDS_USER — demo.autopsy.sonar
2026-12-22T18:07:29.622Z [omega.autopsy] demo-c-0004
2026-12-22T18:07:29.624Z [agent.say] demo-c-0004
2026-12-22T18:07:29.647Z [tool.call] demo-c-0004
2026-12-22T18:07:29.656Z [item.transition] demo-c-0004 QUEUED -> STRIPPED — demo.autopsy.strip
2026-12-22T18:07:29.666Z [item.transition] demo-c-0004 STRIPPED -> PROVEN_CLEAN — demo.autopsy.check
2026-12-22T18:07:29.683Z [shift.drain] — queue_exhausted
2026-12-22T18:07:29.685Z [shift.end] — queue_exhausted
```
