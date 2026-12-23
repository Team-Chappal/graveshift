# Grave Shift — Real SIGKILL Pull-the-Plug Report

- **Shift ID:** `demo-kill-2026-12-23T17-15-43`
- **Mode:** `demo`
- **Phase:** `ENDED`
- **Started:** 2026-12-23T17:15:47.466Z · **Ended:** 2026-12-23T17:15:51.871Z
- **Duration:** 4s
- **Target:** target (SHA: `n/a`)
- **Target Path:** `C:\Users\akash\AppData\Local\Temp\graveshift-demokill-hTVs3L\target`
- **Target Sonar Quality Gate:** `NOT_AVAILABLE` (target Sonar project not configured)
- **Product Sonar Project (Grave Shift repo):** `Team-Chappal_graveshift`
- **Crash / Resume:** YES (1 resume event(s))

## KPI Summary

| Metric | Value |
|---|---:|
| Autopsied | 3 |
| Dead silencers removed | 2 |
| Fixes gated / PR (Sonar-proven) | 1 (1 draft PRs, 0 Sonar OK) |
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

| Item | Lane | File | Silencer | Diff | Receipt | Sonar | PR | Model |
|---|---|---|---|---|---|---|---|---|
| `demo-a-0002` | A | `src/failing.js:1` | `ESLINT_DISABLE` | 1 file changed, 1 insertion(+), 1 deletion(-) | `fb5f646aba0b` (verified) | `NOT_AVAILABLE` (unverified) | PR_OPENED | `fixture-patch` |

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

- **Event log:** `runs/demo-kill-2026-12-23T17-15-43.jsonl` (52 events)

```text
2026-12-23T17:15:51.656Z [tirion.launch] demo-a-0002
2026-12-23T17:15:51.658Z [tirion.call] demo-a-0002
2026-12-23T17:15:51.660Z [omega.handoff] demo-a-0002 — demo-fixture-0
2026-12-23T17:15:51.665Z [omega.gate] demo-a-0002
2026-12-23T17:15:51.667Z [agent.say] demo-a-0002
2026-12-23T17:15:51.668Z [tool.call] demo-a-0002
2026-12-23T17:15:51.717Z [tool.call] demo-a-0002
2026-12-23T17:15:51.732Z [item.transition] demo-a-0002 FIXING -> GATED
2026-12-23T17:15:51.736Z [item.transition] demo-a-0002 GATED -> PR_OPENED — demo.pr_skipped
2026-12-23T17:15:51.738Z [tool.call] demo-a-0002
2026-12-23T17:15:51.745Z [omega.handoff] demo-a-0002 — PR_OPENED
2026-12-23T17:15:51.779Z [omega.autopsy] demo-a2-0003
2026-12-23T17:15:51.783Z [item.transition] demo-a2-0003 QUEUED -> PARKED_NEEDS_USER — demo.autopsy.sonar
2026-12-23T17:15:51.829Z [omega.autopsy] demo-c-0004
2026-12-23T17:15:51.830Z [agent.say] demo-c-0004
2026-12-23T17:15:51.839Z [tool.call] demo-c-0004
2026-12-23T17:15:51.845Z [item.transition] demo-c-0004 QUEUED -> STRIPPED — demo.autopsy.strip
2026-12-23T17:15:51.849Z [item.transition] demo-c-0004 STRIPPED -> PROVEN_CLEAN — demo.autopsy.check
2026-12-23T17:15:51.875Z [shift.drain] — queue_exhausted
2026-12-23T17:15:51.877Z [shift.end] — queue_exhausted
```
