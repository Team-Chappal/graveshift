# Night Shift — Idea Decision & Track Archive

## ✅ LOCKED PROJECT: **Grave Shift** (*Suppression Autopsy — "Green gates that lie"*)

Decision locked **2026-12-20**, name locked **2026-12-21**. Repo: `Team-Chappal/graveshift`. Full spec: [ARCHITECTURE.md](ARCHITECTURE.md).

**Why this wins:**
- **Biggest modern pain:** Humans and AI coding agents routinely silence checks (`NOSONAR`, `eslint-disable`, `@ts-ignore`, `@ts-nocheck`, `as any`, `it.skip`/`test.skip`) just to make CI look green. Every active repo accumulates them weekly.
- **One cohesive flow (not two unrelated chores):** Scout → Parallel Autopsy (A: Static, B: Types, C: Tests/Flakes) → Headless Tirion Surgeon → Deterministic Gate + Sentinel (secrets scan, anti-cheat diff guard, tests, SonarQube PR gate, proof receipt, approval inbox) → Forensic Morning Report.
- **Best-tier scorecard fit (70/100 pts touch Sonar + Omega):** SonarQube is both the problem context and the merge gate; Tirion builds the repo, provides native `worktree`/`secrets scan`/`savings`, and writes every patch headlessly; Omega supervises, checkpoints, fans out, firewalls, and recovers.
- **Reliable 6-hour queue:** Run against a real MIT/Apache JS/TS OSS fork with **80–150+ natural silencers** (1–2 concurrent Tirion writers → genuine 6+ hour work, zero sleep padding, zero fake comments).
- **Name:** *Grave Shift* = graveyard shift + exhuming what fake-green gates buried. Fits the Night Shift event without being generic.

**Explicitly rejected (and why):**
- **Trust Shift (Onboarding + Suppression):** Two unrelated flows diluted the 180-second demo and doubled build risk.
- **Onboarding Replay / Clean-room farm:** Lower everyday pain than silenced gates, weaker SonarQube story, noisier/flakier on Windows.
- **Dep upgrades / Mutation crew / Moment migrator / Bug repro farm:** Already heavily occupied by public Night Shift repos or official tracks.
- **Config drift (K8s/Terraform) / Alert triage / Incident watcher:** Too much infra setup for 3 days.
- **Generic "read Sonar issues and fix them":** Clones Sonar's own Remediation Agent; misses *suppressed* issues entirely.

---

## Archive — The 9 Official Starting Ideas

Kept for reference (from https://www.wemakedevs.org/hackathons/nightshift):

1. **Tech debt night crew** — Omega reads SonarQube issues, Tirion fixes safe ones *(we mutated this into reopening **hidden** silencers + anti-cheat guard)*.
2. **Dependency night watch** — outdated/vulnerable packages updated via Tirion behind passing checks.
3. **Issue triage desk** — labels/duplicates/repro + draft fixes (Recipe 45).
4. **Flaky test hunter** — rerun tests overnight to find random failures, Tirion fixes *(we folded 3×/5× flaky classification directly into Lane C for skipped tests!)*.
5. **Docs drift fixer** — compare code with docs after merges, Tirion updates drift.
6. **Pull request babysitter** — watch open PRs, fix failing checks via Tirion.
7. **Overnight incident watcher** — watch logs, summarize root cause, draft SonarQube-checked fix.
8. **Alert triage desk** — group noisy alerts, draft fix/runbook.
9. **Config drift checker** — K8s/Terraform vs live state.
