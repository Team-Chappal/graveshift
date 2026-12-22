# Feedback form — paste this

Short, honest, for Sonar + Future AGI on the WeMakeDevs submit page.

## Tirion — what worked

Headless `tirion --prompt --format result-json --prompt-permission-mode fail-on-ask` as Omega’s only writer. Native `worktree`, `secrets scan`, and `savings`. Interactive Tirion authored M0–M4 (`runs/build/`). Provider profiles (Groq, Freepi, Gemini, OpenRouter) and stored credentials.

## Tirion — what broke

Gemini quota exhausted in seconds. OpenRouter Nemotron often hit the 180s timeout with no session. Interactive Tirion sessions also burned free-tier quota during the build, so later modules were finished in T3 Code (listed in README).

## Tirion — what’s missing

A first-class “run this worktree as if `pnpm install` already happened” so autopsy `tsc`/`vitest` on a large monorepo is not `MODULE_NOT_FOUND`. Clearer quota errors in `result-json` (empty `final_text` on fail).

## Omega — what worked

Durable JSONL + atomic state. Kill child after N ticks, new process, `shift.resume`, **zero repeated** item transitions (`npm run demo:resume`). `CommandSubagentRunner` + `LocalSandbox` `inheritEnv: false`. Named crew handoffs in the TUI. 6h 34m unattended live shift.

## Omega — what broke

On Windows, `LocalSandbox` is not OS-level confinement (`omega doctor sandbox`) — we documented that and compensated with Tirion fail-on-ask, deny-lists, redaction, anti-cheat. No automatic install in Tirion worktrees, so mermaid Lane C often parked or dead-lettered.

## Omega — what’s missing

A cookbook recipe for “coding-agent CLI + git worktree + package manager hoist” on Windows. Fair-queue visibility in the stock CLI (we built a framed TUI on top).
