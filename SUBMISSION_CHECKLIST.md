# Night Shift Submission Status — Grave Shift

Deadline: **Wed 23 Dec 2026, 11:59 PM IST**  
Complete evidence dossier: **[docs/PROOFS.md](docs/PROOFS.md)** · Submission field values: **[docs/SUBMISSION.md](docs/SUBMISSION.md)**

## Qualify Requirements (All Verified)

| Required | Status | Proof |
|---|---|---|
| Built with Tirion | **Done** | [`runs/build/`](runs/build/) (`121` session artifacts, plus `attempts/NOTE.md`) |
| Auxiliary tools listed | **Done** | Disclosed in `README.md`, `ARCHITECTURE.md`, `docs/PROOFS.md` (T3 Code / OpenCode) |
| Public MIT repo | **Done** | https://github.com/Team-Chappal/graveshift |
| SonarQube gate on `main` | **Passed** | https://sonarcloud.io/dashboard?id=Team-Chappal_graveshift (`alert_status=OK`, `0` issues, `11,534` NCLOC, `1.1%` dup, new-code duplication `0.7%`, revision `0ee3e73`) |
| ≥ 6h unattended Omega log | **Done** | [`runs/gs-20261222-060508.jsonl`](runs/gs-20261222-060508.jsonl) (**6h 34m 21s**, `2,575` events) |
| Pull-the-plug crash recovery | **PASS** | `npm run demo:resume` · 3 committed `runs/demo-*.jsonl` logs · receipt `a00abd24da10` verified |
| Demo video ≤ 3 min (unlisted) | **Done** | https://youtu.be/45uYs1mSb_Y (**2:54**) |
| Feedback form | **Ready** | [`docs/FEEDBACK.md`](docs/FEEDBACK.md) |
| Automated tests | **PASS** | `node --test test/` (`127/127` passing, `0` failed, `0` skipped, 18 files; coverage 86.23% lines) |
| Real unmerged gated draft PRs (public target) | **Done** | Target `Team-Chappal/graveshift-target`: [#1](https://github.com/Team-Chappal/graveshift-target/pull/1), [#2](https://github.com/Team-Chappal/graveshift-target/pull/2), [#3](https://github.com/Team-Chappal/graveshift-target/pull/3) — all `OPEN`, draft, target Sonar PR gate `OK`; target Sonar configured (`Team-Chappal_graveshift-target`, required) |
| Fresh live target shift (6.5h cap, `keepAliveUntilCap`) | **Incomplete** | [`runs/gs-20261223-202131.jsonl`](runs/gs-20261223-202131.jsonl) started `2026-12-23T20:21:31Z`, last heartbeat `2026-12-23T20:42:10.437Z` (92 events, 4 heartbeats, ~20m 38.6s), **no `shift.end`**; process absent and no final report generated. The 6h/6.5h target was not reached; original 6h 34m 21s ledger remains the only ≥6h log |

## Bonus Deliverables

| Bonus | Status | Proof |
|---|---|---|
| Honest Morning Report | **Done** | https://team-chappal.github.io/graveshift/reports/overnight/morning-report.html (light HTML, `0` fake PRs) |
| Discord morning digest | **Done** | Posted to `#morning-report` on Grave Shift server ([`docs/assets/discord.jpg`](docs/assets/discord.jpg)) |
| Production docs & AI index | **Done** | [`llms.txt`](llms.txt) · [`docs/README.md`](docs/README.md) · [`docs/PROOFS.md`](docs/PROOFS.md) · [`docs/SECURITY.md`](docs/SECURITY.md) · [`docs/RUNBOOK.md`](docs/RUNBOOK.md) |
| X + LinkedIn posts | **User submitted** | Draft copy archived in [`docs/SOCIAL.md`](docs/SOCIAL.md) |
| Star `future-agi/omega` | **Human step** | https://github.com/future-agi/omega |

## Overnight Facts (Exact — Do Not Round)

- Shift `gs-20261222-060508`, mode `live`, target mermaid fork `C:\rishabh\Hackathons\graveshift-target` at SHA `bee40e84`
- Ledger window: `2026-12-22T06:05:08.449Z` → `2026-12-22T12:39:29.806Z` (**6h 34m 21s**, `time_limit_reached`)
- Queued `1,191` · kept justified `142` · autopsied `48` · parked `25` (`needs_secret`) · dead letters `23` · timeouts `96` · open remaining `1,001` · **draft PRs `0`** · spend `$0.00`
- Crash/resume during that live shift: **No** (proven separately offline via `npm run demo:resume`, `mode: "demo"`)
- Sonar gate on product repo (`Team-Chappal_graveshift`): **Passed** (`OK`, `0` issues, `11,534` NCLOC, `1.1%` duplication, new-code duplication `0.7%` vs `≤3%` gate, product code revision `0ee3e73`, analysis `2026-12-23T20:35:22Z`; later docs-only revision `0e760fc` also analyzed `OK` at `20:41:40Z`). Target `Team-Chappal_graveshift-target` configured via `targetSonar` (`required: true`); seed analysis `6f7b02f` has `0` issues / `79` ncloc, target PRs #1/#2/#3 gate `OK`, target `main` gate `NONE`.
- Fresh live target shift `gs-20261223-202131`: `keepAliveUntilCap: true`, started `2026-12-23T20:21:31Z`, planned cap `2026-12-24T02:51:31Z`; **INCOMPLETE — terminated early**. Ledger has 92 events, 4 heartbeats (`20:27:10Z`–`20:42:10Z`), observed span ~20m 38.6s, counters at last heartbeat `done:5 queued:0 active:0 prs:2 parked:2 deadLetter:0 spentUsd:0`; **no `shift.end`**, state `phase: "RUNNING"`, `endedAt: null`; PID `19996` absent at `2026-12-24T08:27+05:30`; stdout/stderr console files 0 bytes. Opened target draft PRs #2 (`gs-a-0001`, receipt `3c140f62…` valid) and #3 (`gs-b-0003`, receipt `51033f20…` valid), parked `gs-a2-0002` (`sonar_proof_unavailable`) and `gs-c-0004` (`tirion_failed`, guard.block exit 127; product bug fixed in PR #5), kept `gs-a-0005` justified. No final report was generated (`reports/live-target/` absent; local untracked `reports/*.md/html/json` are from separate 2-second test `gs-20261223-195246`). The fresh ≥6h target criterion is **not met**.
- Product fixes PRs [#2](https://github.com/Team-Chappal/graveshift/pull/2)–[#5](https://github.com/Team-Chappal/graveshift/pull/5) all built with headless Tirion sessions and merged to product `main` only after Sonar PR gate `OK`; live smoke shift surfaced the regex S8786, multi-file secrets scan arg, and Omega cross-shift memory bugs; fresh shift surfaced the spaced check-path bug (PR #5).
- Target draft PRs (all unmerged, `isDraft: true`): [#1](https://github.com/Team-Chappal/graveshift-target/pull/1) (`gs-b-0003`, smoke shift), [#2](https://github.com/Team-Chappal/graveshift-target/pull/2) (`gs-a-0001`), [#3](https://github.com/Team-Chappal/graveshift-target/pull/3) (`gs-b-0003`, live shift). Smoke shift `gs-20261223-191852` ledger: [`runs/gs-20261223-191852.jsonl`](runs/gs-20261223-191852.jsonl) (86 events, 8 `omega.handoff`).
