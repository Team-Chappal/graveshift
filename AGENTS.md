# AGENTS.md — Grave Shift (Night Shift Hackathon)

Read `ARCHITECTURE.md` before planning or writing code. Its module contracts and state machine are binding.

## Project goal

Build **Grave Shift** (`https://github.com/Team-Chappal/graveshift`): an overnight, crash-safe **Omega** agent crew that finds **"green gates that lie"** (`NOSONAR`, `eslint-disable`, `@ts-ignore` / `@ts-nocheck` / `@ts-expect-error`, unjustified `as any`, `it.skip` / `test.skip` / `describe.skip` / `xit` / hollow tests), proves each silencer in an isolated worktree at **$0 LLM cost**, hands real failures to headless **Tirion**, enforces fail-closed security and anti-cheat checks, gates draft PRs on tests + **SonarQube**, and generates an honest morning report.

The local checkout folder is `C:\Rishabh\Hackathons\nightshift` (historical name); the git remote is `graveshift`.

## Non-negotiable rules

- **Packages:** Node.js >= 22.18, native ESM. Install **only** `@future-agi/omega-core`, `@future-agi/omega-sdk`, and `@future-agi/omega-memory` (never anything from the `@omega` scope). No extra dependencies without approval.
- **Use Tirion natively** instead of reinventing it:
  - `tirion worktree add | list | remove --json` for per-item isolation
  - `tirion secrets scan --format json` for secret locations (never values)
  - `tirion savings --scope workspace` and `--format result-json` `usage` for cost tracking
  - `tirion --prompt ... --cd <worktree> --format result-json --prompt-permission-mode fail-on-ask --timeout 300 --build-provider-profile <profile> --build-base-model <model>` as the sole runtime code writer (exit `75` = safe transient retry)
- **Free model lanes only.** Allowed profiles/models: `google/gemini-3.5-flash`, `google/gemini-3.5-flash-lite`, `openrouter/nvidia/nemotron-3.5-lightning:free`, `groq/openai/gpt-oss-120b` (plus free fallbacks listed in config). Never select `fortytwo-*`, paid OpenRouter models, or any model that can spend money. The config guard must reject them. Lanes whose provider is unconfigured are skipped at startup.
- **Verify Day-1 assumptions before building the full crew:**
  1. Confirm Tirion has a configured provider (`tirion doctor`) and a headless `--prompt` run works on a free lane.
  2. Test `CommandSubagentRunner` launching `tirion --prompt` with `inheritEnv: false` plus explicit non-secret Windows path env vars (`LOCALAPPDATA`, `APPDATA`, `USERPROFILE`, `SYSTEMROOT`, `TIRION_SETTINGS_PATH`).
  3. Confirm installed `@future-agi/omega-*` export names before importing them (package range `^1.8.3` resolves to **1.9.0** at time of build; Omega CLI is 1.8.3).
  4. Confirm `tirion worktree add --json` returns a usable path/branch and the `node_modules` junction works.
- **No false security claims:** On Windows, Omega's `LocalSandbox` does **not** enforce OS network/filesystem confinement. Rely on `inheritEnv: false`, `fail-on-ask`, `tirion secrets scan`, explicit path allowlists, and `git diff` guards — and document Windows limits honestly (WSL2/Docker for OS-level confinement).
- **SonarQube & quality hygiene:** Keep `main` passing the default SonarQube Cloud quality gate. Never weaken rules or add `sonar.exclusions` on `src/`. Never introduce `NOSONAR`, `eslint-disable`, `@ts-ignore`, `@ts-nocheck`, `as any`, or `.skip` in our own code.
- **Fail closed & no overnight hangs:** Never read `.env*` values or secret files; never print/log/commit secrets; never auto-merge to `main`; never pause waiting for a human reply. Park risky/secret-dependent/ambiguous items in the durable approval inbox as `NEEDS_USER` and continue the queue.
- **Atomic checkpoints:** Persist every item state transition via temp-file + rename so killing the process mid-step resumes without repeating finished work. Keep `runs/` and `reports/` committed-friendly (no secrets inside).
- **Judge reproducibility:** Provide a zero-external-token `npm run demo:resume` target (clearly separated from the 6-hour real OSS-fork run).
- **Plan first, keep diffs clean:** Show the plan and confirm before large refactors or installing extra dependencies. Run tests and verify after every change. Commit at each milestone with the Tirion session id in the message.
- **Test command in headless sessions:** run `node --test test/` (not `npm test`). Under `--prompt-permission-mode fail-on-ask`, `npm test` is denied as a runner handed code, while `node --test test/` is allowed. When orchestrating a headless Tirion build session, tell it not to commit; the orchestrator verifies and commits.
- **Do not touch `docs/raw/` or `notes/SETUP_STATUS.md`** (`docs/raw/` and the extraction script are now gitignored; keep them local only).

## Build order

Follow the milestones in `ARCHITECTURE.md` §9: **M0** skeleton + smoke tests → **M1** `config.js` + `state.js` → **M2** `tirion.js` + `sonar.js` → **M3** `scout.js` → **M4** `autopsy.js` → **M5** `surgeon.js` → **M6** `guard.js` → **M7** `orchestrator.js` + `cli.js` → **M8** `reporter.js` → **M9** `demo-target/` + `demo:resume` → **M10** live rehearsal. Each milestone must pass `npm test` before moving on.
