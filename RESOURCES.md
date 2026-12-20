# Night Shift — Resources

Source: https://www.wemakedevs.org/hackathons/nightshift/resources

## Tirion (by Sonar)

- [Tirion website / download](https://fandf.co/4fYVui1)
- [Docs and install](https://www.tirioncode.com/docs/)
- [Your first task with Tirion](https://www.tirioncode.com/docs/quickstart/)
- [Instructions (`AGENTS.md`)](https://www.tirioncode.com/docs/instructions/)
- [Connect a model provider](https://www.tirioncode.com/docs/providers/)
- [Use local models (Ollama / LM Studio)](https://www.tirioncode.com/docs/local-models/)
- [Run Tirion from scripts — headless mode](https://www.tirioncode.com/docs/automation/)
- [MCP servers](https://www.tirioncode.com/docs/mcp/)
- [Tirion on GitHub](https://github.com/tirioncode/tirion)

### Verified Tirion 0.5.0.983 capabilities used in this project

| Feature | Command / Flag | Notes |
|---|---|---|
| Headless run | `tirion --prompt "..." --cd <dir> --format result-json --prompt-permission-mode fail-on-ask --timeout 300` | Prints `{ final_text, outcome, session_id, usage }`; exit `0` ok, `1` fail/perm denied, `75` transient drop (safe retry), `143` timeout |
| Read-only analysis | `--mode ask` | Zero edits |
| Parallel worktrees | `tirion worktree add \| list \| remove` | Managed git worktrees for orchestrators |
| Secret scanner | `tirion secrets scan` | Reports locations only, never secret values |
| Cost & savings | `tirion savings` | Token & cost savings across sessions |
| PR & CI inspection | `tirion pr watch`, `tirion ci status`, `tirion ci failures` | Uses `gh` / normalized CI |
| Auto instructions | Root `AGENTS.md` | Check loaded via `/context` |

## SonarQube Cloud

- [Sign up (free for public OSS orgs)](https://www.sonarsource.com/products/sonarqube/cloud/signup-free/)
- [Getting started with GitHub](https://docs.sonarsource.com/sonarqube-cloud/getting-started/github/)
- [Subscription plans (Free vs OSS plan)](https://docs.sonarsource.com/sonarqube-cloud/administering-sonarcloud/managing-subscription/subscription-plans) — check whether `Team-Chappal` gets **OSS plan** (branch + PR analysis) vs Free (`main` only)
- [Tracking inline suppression comments](https://docs.sonarsource.com/sonarqube-cloud/standards/managing-quality-gates/tracking-inline-comments)
- [SonarQube MCP Server](https://docs.sonarsource.com/sonarqube-mcp-server/)

## Omega (by Future AGI)

- [Omega on GitHub](https://github.com/future-agi/omega) ⭐ starred
- [Quickstart](https://github.com/future-agi/omega/blob/main/docs/public-docs/get-started/quickstart.md)
- [Docs home](https://github.com/future-agi/omega/blob/main/docs/public-docs/index.md)
- [Cookbook — 78+ ready-to-run recipes](https://github.com/future-agi/omega/blob/main/examples/cookbook/README.md)

Key recipes for **Grave Shift**:

| Recipe | What it teaches |
|---|---|
| [09 — Budget-capped agent](https://github.com/future-agi/omega/tree/main/examples/cookbook/09-budget-capped-agent) | Hard dollar cap (`spendBudget: { maxRunUsd }`) |
| [13 — Durable approval inbox](https://github.com/future-agi/omega/tree/main/examples/cookbook/13-durable-approval-inbox) | File-backed `NEEDS_USER` inbox across restarts |
| [14 — Default-deny tool firewall](https://github.com/future-agi/omega/tree/main/examples/cookbook/14-default-deny-tool-firewall) | Pre-action authorization denying unapproved calls |
| [19 — Least-privilege audit trail](https://github.com/future-agi/omega/tree/main/examples/cookbook/19-least-privilege-audit-trail) | Tamper-evident allow/deny ledger |
| [22 — Secret-safe memory writer](https://github.com/future-agi/omega/tree/main/examples/cookbook/22-secret-safe-memory-writer) | `createMemoryWriteGate()` keeps secrets out of memory |
| [37 — Parallel research fan-out](https://github.com/future-agi/omega/tree/main/examples/cookbook/37-parallel-research-fanout) | Parallel lanes; failed branch doesn't halt siblings |
| [39 — Crash-safe workflow](https://github.com/future-agi/omega/tree/main/examples/cookbook/39-crash-safe-workflow) | Checkpoints surviving `SIGKILL` |
| [43 — Fair work queue](https://github.com/future-agi/omega/tree/main/examples/cookbook/43-fair-work-queue) | Leases, retries, dead-letter queue |
| [52 — Supervise CLI subagents](https://github.com/future-agi/omega/tree/main/examples/cookbook/52-supervise-cli-subagents) | `CommandSubagentRunner` + `SubagentSupervisor` (note: `LocalSandbox` on Windows does **not** confine network/FS!) |
| [59 — Proof receipts & promotion ledger](https://github.com/future-agi/omega/tree/main/examples/cookbook/59-proof-receipts-and-promotion-ledger) | Refuses self-graded evidence |

Also useful: [41 — Nightly scheduled agent](https://github.com/future-agi/omega/tree/main/examples/cookbook/41-nightly-scheduled-agent) · [45 — Triage handoffs](https://github.com/future-agi/omega/tree/main/examples/cookbook/45-triage-handoff-desk) · [46 — Planner/solver/verifier](https://github.com/future-agi/omega/tree/main/examples/cookbook/46-planner-solver-verifier-team) · [53 — Delegated worker admission](https://github.com/future-agi/omega/tree/main/examples/cookbook/53-delegated-worker-admission)

Packages:

```powershell
npm i -g @future-agi/omega   # CLI (installed: 1.8.3)
npm install @future-agi/omega-core @future-agi/omega-sdk @future-agi/omega-memory  # library (v1.8.3)
```

> Requires Node.js ≥ 22.18. Never install anything from the `@omega` scope.

## WeMakeDevs & Getting help

- [Hackathon page](https://www.wemakedevs.org/hackathons/nightshift) · [Rules](https://www.wemakedevs.org/hackathons/nightshift/rules) · [Schedule](https://www.wemakedevs.org/hackathons/nightshift/schedule) · [Judges](https://www.wemakedevs.org/hackathons/nightshift/judges)
- Hackathon questions: [WeMakeDevs Discord](https://discord.gg/wemakedevs) (Tirion + Omega channels)
- Tirion: [GitHub Discussions](https://github.com/tirioncode/tirion/discussions) · SonarQube: [Sonar Community](https://community.sonarsource.com/) · Omega: [GitHub Issues](https://github.com/future-agi/omega/issues)
