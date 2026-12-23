# Grave Shift — Local Live Fixture Proof (6 Planted Silencers)

- **Shift ID:** `gs-livefix-20261223171658`
- **Mode:** `live`
- **Phase:** `ENDED`
- **Started:** 2026-12-23T17:16:58.090Z · **Ended:** 2026-12-23T17:18:24.100Z
- **Duration:** 1m 26s
- **Target:** target (SHA: `7ba61fe`)
- **Target Path:** `C:\Users\akash\AppData\Local\Temp\gs-live-proof-lWxuZR\target`
- **Target Sonar Quality Gate:** `NOT_AVAILABLE` (target Sonar project not configured)
- **Product Sonar Project (Grave Shift repo):** `Team-Chappal_graveshift`
- **Crash / Resume:** No

## KPI Summary

| Metric | Value |
|---|---:|
| Autopsied | 3 |
| Dead silencers removed | 2 |
| Fixes gated / PR (Sonar-proven) | 0 (0 draft PRs, 0 Sonar OK) |
| Kept justified | 1 |
| Parked (needs morning call) | 3 |
| Dead letters | 0 |
| Anti-cheat catches | 0 |
| Tirion spent / reference savings | $0.00 / $0.00 |

## Needs Your Morning Call

| Item | Reason | Risk | Location | Suggested Action |
|---|---|---|---|---|
| `gs-a-0002` | `tirion_failed` | MEDIUM | `src/failing.js:1` | Review item gs-a-0002 (tirion_failed) and resolve manually. |
| `gs-a2-0003` | `sonar_proof_unavailable` | MEDIUM | `src/sonar.js:1` | export const s = 3; // NOSONAR |
| `gs-c-0005` | `test_needs_env` | MEDIUM | `test/env.test.js:3` | test.skip('needs missing env', () => { |

## Proven Fixes

_No fixes have passed Gate yet._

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

- **Event log:** `runs/gs-livefix-20261223171658.jsonl` (62 events)

```text
2026-12-23T17:18:19.873Z [guard.block] gs-a-0002 — tirion_failed
2026-12-23T17:18:19.881Z [item.transition] gs-a-0002 GATED -> RESTORED_NEEDS_USER — tirion_failed
2026-12-23T17:18:19.887Z [omega.handoff] gs-a-0002 — RESTORED_NEEDS_USER
2026-12-23T17:18:19.940Z [omega.autopsy] gs-a2-0003
2026-12-23T17:18:19.943Z [agent.say] gs-a2-0003
2026-12-23T17:18:19.953Z [item.transition] gs-a2-0003 QUEUED -> PARKED_NEEDS_USER — sonar_proof_unavailable
2026-12-23T17:18:20.018Z [omega.autopsy] gs-c-0004
2026-12-23T17:18:20.020Z [agent.say] gs-c-0004
2026-12-23T17:18:21.524Z [tool.call] gs-c-0004
2026-12-23T17:18:21.538Z [item.transition] gs-c-0004 QUEUED -> STRIPPED — autopsy.strip
2026-12-23T17:18:22.131Z [tool.call] gs-c-0004
2026-12-23T17:18:22.138Z [item.transition] gs-c-0004 STRIPPED -> PROVEN_CLEAN — autopsy.check
2026-12-23T17:18:22.201Z [omega.autopsy] gs-c-0005
2026-12-23T17:18:22.204Z [agent.say] gs-c-0005
2026-12-23T17:18:23.852Z [tool.call] gs-c-0005
2026-12-23T17:18:23.863Z [item.transition] gs-c-0005 QUEUED -> STRIPPED — autopsy.strip
2026-12-23T17:18:24.054Z [tool.call] gs-c-0005
2026-12-23T17:18:24.060Z [item.transition] gs-c-0005 STRIPPED -> PARKED_NEEDS_USER — test_needs_env
2026-12-23T17:18:24.104Z [shift.drain] — queue_exhausted
2026-12-23T17:18:24.106Z [shift.end] — queue_exhausted
```
