# Tirion Starter Prompt — Grave Shift

Open **Tirion** (Desktop or CLI) inside `C:\Rishabh\Hackathons\nightshift` (the folder name is historical; the repo is `Team-Chappal/graveshift`). Tirion auto-loads `AGENTS.md` — confirm with `/context`.

Paste the prompt below as your **first message** in Tirion.

---

Read `AGENTS.md` and `ARCHITECTURE.md` first. `ARCHITECTURE.md` is binding: module exports, state machine, config schema, security rules, and milestones. Plan before writing code, and keep every file clean so the SonarQube Cloud quality gate passes on `main` (never add `NOSONAR`, `eslint-disable`, `@ts-ignore`, `@ts-nocheck`, `as any`, or `.skip` in our own code, and never weaken `sonar-project.properties`).

We are building **Grave Shift** for the WeMakeDevs Night Shift hackathon: a Node.js (>= 22.18, native ESM) crash-safe **Omega** agent crew that finds "green gates that lie" (`NOSONAR`, `eslint-disable`, `@ts-ignore`/`@ts-nocheck`/`@ts-expect-error`, unjustified `as any`, `it.skip`/`test.skip`/`describe.skip`/`xit`/hollow tests) in a target JS/TS repo, proves each silencer at $0 LLM cost in an isolated worktree, hands real failures to headless **Tirion**, enforces fail-closed security and anti-cheat checks, gates draft PRs on tests + **SonarQube**, and builds an honest morning report.

Install only `@future-agi/omega-core`, `@future-agi/omega-sdk`, and `@future-agi/omega-memory` (NEVER install anything from the `@omega` scope, and add no other dependency without asking). Reference `github.com/future-agi/omega` cookbook recipes `09`, `13`, `14`, `19`, `22`, `37`, `39`, `43`, `52`, and `59` — and verify the actual exported symbol names in the installed v1.8.3 packages before writing code.

**Model lanes:** free tiers only. Use `--build-provider-profile` / `--build-base-model` per call with the free lanes in `graveshift.config.json` (`google/gemini-3.5-flash`, `google/gemini-3.5-flash-lite`, `openrouter/nvidia/nemotron-3.5-lightning:free`, `groq/openai/gpt-oss-120b`). Never select `fortytwo-*`, paid OpenRouter models, or any model that can spend money. Never pass `--allow-network` to a headless run.

## Step 1 — Day-1 smoke tests (report exact results before building)

1. Check `tirion doctor`; run:
   ```powershell
   tirion --prompt "Reply with ok" --format result-json --prompt-permission-mode fail-on-ask --timeout 60 --build-provider-profile google --build-base-model gemini-3.5-flash
   ```
2. Test Omega's `CommandSubagentRunner` launching `tirion` with `inheritEnv: false` plus only explicit non-secret Windows path env vars (`LOCALAPPDATA`, `APPDATA`, `USERPROFILE`, `SYSTEMROOT`, `TIRION_SETTINGS_PATH`) and the provider key env var, confirming unrelated parent secrets stay hidden.
3. Confirm `tirion worktree add --json` returns a usable path/branch and that a `node_modules` junction from the base checkout works inside the worktree.
4. Confirm `git config core.longpaths true` and the installed Omega exports.

## Step 2 — Implement M0 + M1 only, then stop

Follow `ARCHITECTURE.md` §3.2 (layout), §3.3 (config), §3.4 (state/events/receipts/inbox/quota), and §9 (milestones).

- **M0:** `package.json` (ESM, scripts `start`, `resume`, `status`, `report`, `test`, `demo:resume`), `.env.example` (names only), `sonar-project.properties` (never exclude `src/`), `graveshift.config.json`, directory skeleton, and the Omega install.
- **M1:** `src/config.js` + `src/state.js` exactly as contracted:
  - atomic temp-file + fsync + rename persistence;
  - validated `TRANSITIONS` map;
  - file locks and git lock;
  - JSONL event log with redaction;
  - proof-receipt writer/verifier (canonical JSON, SHA-256);
  - approval inbox and quota ledger helpers;
  - `node:test` unit tests covering atomic write, transition rejection, redaction, lock behavior, and receipt verification.

Do not start M2+ yet. Run `npm test`, commit the milestone with a message that includes the Tirion session id, and summarize what changed, what passed, and anything you had to adapt from the spec. I will review, then we continue milestone by milestone.

Remember: be honest about Windows limitations (`LocalSandbox` lacks OS-level network/FS confinement on `win32`). No fake logs, no staged evidence, no self-graded receipts.

---

## Pre-flight before pasting

- [x] Model provider configured (`tirion doctor` has no missing-provider failure) — Google free tier
- [x] Final name locked: **Grave Shift**; repo renamed to `Team-Chappal/graveshift`
- [x] `docs/raw/` + `notes/extract_text.py` removed from git
- [ ] Pick & fork a real MIT/Apache JS/TS OSS target repo with **80–150+ natural silencers** into `Team-Chappal/`
- [ ] Import `Team-Chappal/graveshift` into SonarQube Cloud, verify **OSS plan** vs Free plan and green `main`
- [ ] Optional: add a free Groq key (`GROQ_API_KEY` or `tirion auth set groq`) for a second model lane
- [ ] Verify `/context` inside Tirion shows `AGENTS.md` loaded
