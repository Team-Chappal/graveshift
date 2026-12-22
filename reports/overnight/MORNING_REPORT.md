# Grave Shift — Mermaid overnight

- **Shift ID:** `gs-20261222-060508`
- **Mode:** `live`
- **Phase:** `ENDED`
- **Started:** 2026-12-22T06:05:08.347Z · **Ended:** 2026-12-22T12:39:29.784Z
- **Duration:** 6h 34m 21s
- **Target:** Team-Chappal_graveshift (SHA: `bee40e84`)
- **Sonar Quality Gate:** `NOT_AVAILABLE`
- **Crash / Resume:** No

## KPI Summary

| Metric | Value |
|---|---:|
| Autopsied | 48 |
| Dead silencers removed | 0 |
| Real fixes proven (gated / PR) | 0 (0 draft PRs) |
| Kept justified | 142 |
| Parked (needs morning call) | 25 |
| Dead letters | 23 |
| Anti-cheat catches | 0 |
| Tirion spent / reference savings | $0.00 / $0.00 |

## Needs Your Morning Call

| Item | Reason | Risk | Location | Suggested Action |
|---|---|---|---|---|
| `gs-b-0450` | `needs_secret` | HIGH | `packages/core/src/svg/security.spec.ts:124` | Review item gs-b-0450 (needs_secret) and resolve manually. |
| `gs-b-0452` | `needs_secret` | HIGH | `packages/core/src/svg/security.spec.ts:375` | Review item gs-b-0452 (needs_secret) and resolve manually. |
| `gs-c-0001` | `needs_secret` | HIGH | `e2e/browser/fonts.spec.ts:70` | Review item gs-c-0001 (needs_secret) and resolve manually. |
| `gs-c-0004` | `needs_secret` | HIGH | `e2e/browser/fonts.spec.ts:118` | Review item gs-c-0004 (needs_secret) and resolve manually. |
| `gs-c-0005` | `needs_secret` | HIGH | `e2e/browser/fonts.spec.ts:125` | Review item gs-c-0005 (needs_secret) and resolve manually. |
| `gs-c-0006` | `needs_secret` | HIGH | `e2e/browser/hand-drawn.spec.ts:48` | Review item gs-c-0006 (needs_secret) and resolve manually. |
| `gs-c-0007` | `needs_secret` | HIGH | `e2e/browser/math-a11y.spec.ts:8` | Review item gs-c-0007 (needs_secret) and resolve manually. |
| `gs-c-0008` | `needs_secret` | HIGH | `e2e/browser/math-a11y.spec.ts:20` | Review item gs-c-0008 (needs_secret) and resolve manually. |
| `gs-c-0009` | `needs_secret` | HIGH | `e2e/browser/math-a11y.spec.ts:31` | Review item gs-c-0009 (needs_secret) and resolve manually. |
| `gs-c-0010` | `needs_secret` | HIGH | `e2e/browser/measurer.spec.ts:38` | Review item gs-c-0010 (needs_secret) and resolve manually. |
| `gs-c-0011` | `needs_secret` | HIGH | `e2e/browser/measurer.spec.ts:54` | Review item gs-c-0011 (needs_secret) and resolve manually. |
| `gs-c-0012` | `needs_secret` | HIGH | `e2e/browser/node-browser.spec.ts:12` | Review item gs-c-0012 (needs_secret) and resolve manually. |
| `gs-c-0013` | `needs_secret` | HIGH | `e2e/browser/theme.spec.ts:25` | Review item gs-c-0013 (needs_secret) and resolve manually. |
| `gs-c-0014` | `needs_secret` | HIGH | `e2e/browser/theme.spec.ts:44` | Review item gs-c-0014 (needs_secret) and resolve manually. |
| `gs-c-0015` | `needs_secret` | HIGH | `e2e/browser/theme.spec.ts:70` | Review item gs-c-0015 (needs_secret) and resolve manually. |
| `gs-c-0016` | `needs_secret` | HIGH | `e2e/browser/theme.spec.ts:135` | Review item gs-c-0016 (needs_secret) and resolve manually. |
| `gs-c-0017` | `needs_secret` | HIGH | `e2e/browser/theme.spec.ts:167` | Review item gs-c-0017 (needs_secret) and resolve manually. |
| `gs-c-0018` | `needs_secret` | HIGH | `e2e/browser/theme.spec.ts:240` | Review item gs-c-0018 (needs_secret) and resolve manually. |
| `gs-c-0019` | `needs_secret` | HIGH | `e2e/browser/theme.spec.ts:291` | Review item gs-c-0019 (needs_secret) and resolve manually. |
| `gs-c-0020` | `needs_secret` | HIGH | `e2e/browser/theme.spec.ts:339` | Review item gs-c-0020 (needs_secret) and resolve manually. |
| `gs-c-0021` | `needs_secret` | HIGH | `e2e/browser/theme.spec.ts:371` | Review item gs-c-0021 (needs_secret) and resolve manually. |
| `gs-c-0022` | `needs_secret` | HIGH | `e2e/browser/web-worker.spec.ts:122` | Review item gs-c-0022 (needs_secret) and resolve manually. |
| `gs-c-0023` | `needs_secret` | HIGH | `e2e/browser/web-worker.spec.ts:149` | Review item gs-c-0023 (needs_secret) and resolve manually. |
| `gs-c-0024` | `needs_secret` | HIGH | `e2e/dev/ascii-tab.spec.ts:26` | Review item gs-c-0024 (needs_secret) and resolve manually. |
| `gs-c-0035` | `needs_secret` | HIGH | `e2e/dev/diagram-tab.spec.ts:52` | Review item gs-c-0035 (needs_secret) and resolve manually. |

## Proven Fixes

_No fixes have passed Gate yet._

## What Went Wrong & Not Done

- **Timeouts:** 96
- **Exit-75 transient retries:** 0
- **Anti-cheat catches:** 0
- **Quota pauses:** 0
- **Unstabilized flakes:** 0
- **Open / unfinished items:** 1001
- **Runtime errors logged:** 0

### Dead Letters
- `gs-c-0002` (`e2e/browser/fonts.spec.ts:110`, `HOLLOW_TEST`): exit_1
- `gs-c-0003` (`e2e/browser/fonts.spec.ts:114`, `HOLLOW_TEST`): exit_1
- `gs-c-0025` (`e2e/dev/compare-tab.spec.ts:55`, `TEST_SKIP`): exit_1
- `gs-c-0026` (`e2e/dev/compare-tab.spec.ts:72`, `HOLLOW_TEST`): quota_exhausted
- `gs-c-0027` (`e2e/dev/compare-tab.spec.ts:83`, `HOLLOW_TEST`): exit_1
- `gs-c-0028` (`e2e/dev/compare-tab.spec.ts:97`, `HOLLOW_TEST`): quota_exhausted
- `gs-c-0029` (`e2e/dev/compare-tab.spec.ts:130`, `HOLLOW_TEST`): exit_1
- `gs-c-0030` (`e2e/dev/compare-tab.spec.ts:139`, `HOLLOW_TEST`): timeout
- `gs-c-0031` (`e2e/dev/compare-tab.spec.ts:168`, `HOLLOW_TEST`): exit_1
- `gs-c-0032` (`e2e/dev/compare-tab.spec.ts:176`, `HOLLOW_TEST`): quota_exhausted
- `gs-c-0033` (`e2e/dev/compare-tab.spec.ts:189`, `HOLLOW_TEST`): exit_1
- `gs-c-0034` (`e2e/dev/compare-tab.spec.ts:211`, `HOLLOW_TEST`): exit_1
- `gs-c-0036` (`e2e/dev/diagram-tab.spec.ts:62`, `HOLLOW_TEST`): timeout
- `gs-c-0037` (`e2e/dev/diagram-tab.spec.ts:82`, `HOLLOW_TEST`): timeout
- `gs-c-0038` (`e2e/dev/diagram-tab.spec.ts:89`, `HOLLOW_TEST`): timeout
- `gs-c-0039` (`e2e/dev/diagram-tab.spec.ts:97`, `HOLLOW_TEST`): timeout
- `gs-c-0040` (`e2e/dev/diagram-tab.spec.ts:119`, `HOLLOW_TEST`): timeout
- `gs-c-0041` (`e2e/dev/diagram-tab.spec.ts:126`, `HOLLOW_TEST`): timeout
- `gs-c-0042` (`e2e/dev/diagram-tab.spec.ts:140`, `HOLLOW_TEST`): quota_exhausted
- `gs-c-0043` (`e2e/dev/diagram-tab.spec.ts:172`, `HOLLOW_TEST`): timeout
- `gs-c-0044` (`e2e/dev/diagram-tab.spec.ts:184`, `HOLLOW_TEST`): timeout
- `gs-c-0045` (`e2e/dev/diagram-tab.spec.ts:199`, `HOLLOW_TEST`): timeout
- `gs-c-0046` (`e2e/dev/diagram-tab.spec.ts:221`, `HOLLOW_TEST`): timeout

## Sentinel Security Ledger

- **Protected paths blocked:** 0
- **Secret-shaped hits blocked:** 25
- **Total redactions applied:** 0
- **Receipt hash verification:** 0 valid / 0 invalid
- **Windows confinement note:** On Windows (win32), Omega LocalSandbox does not enforce OS-level network or filesystem confinement. Grave Shift enforces inheritEnv:false, fail-on-ask, tirion secrets scan, protected-path deny lists, regex redaction, anti-cheat diff guards, and draft PRs only. Use WSL2 (Linux) or Docker for OS-level isolation.

## Timeline & Raw Evidence

- **Event log:** `runs/gs-20261222-060508.jsonl` (2575 events)

```text
2026-12-22T12:27:29.565Z [agent.say] gs-c-0046
2026-12-22T12:27:29.568Z [tirion.launch] gs-c-0046
2026-12-22T12:30:29.599Z [tirion.call] gs-c-0046
2026-12-22T12:30:29.604Z [tool.call] gs-c-0046
2026-12-22T12:30:29.607Z [agent.say] gs-c-0046
2026-12-22T12:30:29.609Z [tirion.launch] gs-c-0046
2026-12-22T12:33:29.651Z [tirion.call] gs-c-0046
2026-12-22T12:33:29.655Z [tool.call] gs-c-0046
2026-12-22T12:33:29.658Z [agent.say] gs-c-0046
2026-12-22T12:33:29.660Z [tirion.launch] gs-c-0046
2026-12-22T12:36:29.688Z [tirion.call] gs-c-0046
2026-12-22T12:36:29.691Z [tool.call] gs-c-0046
2026-12-22T12:36:29.694Z [agent.say] gs-c-0046
2026-12-22T12:36:29.697Z [tirion.launch] gs-c-0046
2026-12-22T12:39:29.723Z [tirion.call] gs-c-0046
2026-12-22T12:39:29.727Z [tool.call] gs-c-0046
2026-12-22T12:39:29.757Z [item.transition] gs-c-0046 FIXING -> DEAD_LETTER — timeout
2026-12-22T12:39:29.782Z [shift.heartbeat]
2026-12-22T12:39:29.803Z [shift.drain] — time_limit_reached
2026-12-22T12:39:29.806Z [shift.end] — time_limit_reached
```
