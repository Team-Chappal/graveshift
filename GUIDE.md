# Grave Shift — User & Setup Guide

Quick-start guide for **Grave Shift** via the **TUI**, **Visual CLI**, **MCP Server** (Tirion, T3 Code, Claude, OpenCode), **Live Web Dashboard**, **Discord Digest**, and **Offline Morning Report**.

> **Full docs:** [`docs/README.md`](docs/README.md) · **Architecture:** [`ARCHITECTURE.md`](ARCHITECTURE.md) · **Proofs & records:** [`docs/PROOFS.md`](docs/PROOFS.md) · **Security:** [`docs/SECURITY.md`](docs/SECURITY.md) · **Runbook:** [`docs/RUNBOOK.md`](docs/RUNBOOK.md) · **AI index:** [`llms.txt`](llms.txt)
>
> **Zero dependencies beyond Node ≥ 22.18 and the installed Omega packages.** You do **not** need any API key to try `scan`, `doctor`, `demo:resume`, or `ui`.

---

## 1. Install (1 minute)

### Prerequisites
- **Node.js ≥ 22.18.0** (verified on `v26.13.1`)
- **Git** (on Windows, recommended: `git config --global core.longpaths true`)
- *Optional (for live unattended overnight shifts only):*
  - **Tirion CLI** (`tirion doctor` passing) + one free provider key (`GEMINI_API_KEY`, `GROQ_API_KEY`, or `OPENROUTER_API_KEY`, or configured `freepi` profile)
  - **GitHub CLI (`gh auth login`)** for opening draft PRs automatically
  - **`SONAR_TOKEN`** for SonarQube Cloud enrichment
  - **`DISCORD_WEBHOOK_URL`** for posting the morning digest to Discord

### Clone & verify
```powershell
git clone https://github.com/Team-Chappal/graveshift.git
cd graveshift
npm install
npm test          # 111/111 tests passing
npm run doctor    # visual health check (never prints secret values)
```

### Optional: enable the global `graveshift` command
```powershell
npm link
```

### Environment variables (`.env`)
Copy `.env.example` to `.env` (gitignored). Grave Shift auto-loads `.env` on startup without overwriting variables already set in your shell:

```powershell
Copy-Item .env.example .env
```

---

## 2. Grave Shift TUI (slash commands)

After `npm link`, **open the repo you want autopsied**, then run **`graveshift`** or **`graveshift-tui`**. The current folder is the target.

```powershell
cd C:\dev\my-api
graveshift
```

| Slash | Same as |
|---|---|
| `/scan [dir] [--json]` | `graveshift scan` (current folder if no dir) |
| `/doctor [--json]` | `graveshift doctor` |
| `/init [--force]` | `graveshift init` |
| `/start [--hours <n>] [--mode live]` | `graveshift start` (current folder) |
| `/resume [--shift-id <id>]` | `graveshift resume` |
| `/status [--json]` | `graveshift status` |
| `/report [--open]` | `graveshift report` (+ Discord digest if webhook is set) |
| `/demo [--json]` | `graveshift demo:resume` |
| `/ui [--port] [--open]` | `graveshift ui` |
| `/mcp` | `graveshift mcp` |
| `/help` `/clear` `/quit` | TUI only |

Tab completes slash names. `Ctrl+C` or `/quit` exits.

---

## 3. Visual CLI

Every command renders colored boxes, badges, and Unicode lane/risk bars on TTYs.
- Pass `--json` for pure machine-readable JSON (zero ANSI codes).
- Pass `--no-color` (or set `NO_COLOR=1`) for plain text.

### Try immediately (no API key needed)
```powershell
graveshift scan demo-target
graveshift scan C:\path\to\your-repo
graveshift doctor --target C:\path\to\your-repo
graveshift demo:resume
```

### Run an unattended overnight shift
```powershell
cd C:\dev\my-repo-fork
graveshift start --hours 6.5 --mode live
graveshift start --max-ticks 5   # quick smoke run
graveshift status
graveshift status --json
graveshift resume                # crash-safe resume (zero repeated work)
graveshift report --open         # HTML + MD + optional Discord digest
```

---

## 4. MCP Server (`src/mcp.js`)

Grave Shift ships a **zero-dependency stdio MCP server** exposing 5 tools:

| Tool | What it does |
|---|---|
| `graveshift_scan` | Instant `$0` read-only scan for silencers + `process.env.*` names |
| `graveshift_doctor` | Checks Node, Git, Tirion, `gh auth`, key *names only*, and demo fixture |
| `graveshift_status` | Reads shift phase, counters, budget, and open approval-inbox count |
| `graveshift_inbox` | Lists parked items needing human review (`needs_secret`, `protected_path`, `anti_cheat_blocked`, `sonar_proof_unavailable`) |
| `graveshift_report` | Generates `reports/morning-report.html` and `reports/MORNING_REPORT.md` |

Register in **Tirion**:
```powershell
tirion mcp add graveshift --user --transport stdio `
  --command node `
  --arg <path-to-graveshift>/src/mcp.js `
  --cwd <path-to-graveshift>
tirion mcp test graveshift
```

Register in **Claude Desktop / OpenCode / T3 Code**:
```json
{
  "mcpServers": {
    "graveshift": {
      "command": "node",
      "args": ["C:/path/to/graveshift/src/mcp.js"]
    }
  }
}
```

---

## 5. Local Live Web Dashboard, Morning Report & Discord Digest

### Live Control Dashboard (`graveshift ui`)
Binds strictly to **`127.0.0.1`** (zero external CDN requests; `/api/scan` confined to workspace root):

```powershell
graveshift ui --open
graveshift ui --port 5050 --open
```

Includes SSE live stream (`/api/events`), doctor badges, instant `$0` scan form, one-click report builder (`POST /api/report`), and links to `/report` and `/demo-report`.

### Offline Morning Report (`morning-report.html`)
- Self-contained offline HTML (light theme default): **`reports/morning-report.html`**
- Companion Markdown summary: **`reports/MORNING_REPORT.md`** · JSON data: **`reports/report-data.json`**
- Demo runs write separately to **`reports/demo/`** so live reports are never overwritten.
- Live published overnight report: https://team-chappal.github.io/graveshift/reports/overnight/morning-report.html

### Discord Digest (optional)
Set these in local `.env` (never commit `.env`):
```env
DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/...
DISCORD_REPORT_URL=https://team-chappal.github.io/graveshift/reports/overnight/morning-report.html
```
Reporter posts a redacted HTTPS embed after writing the report (10s timeout).

---

## 6. Configuration (`graveshift.config.local.json`)

Committed defaults live in `graveshift.config.json`. Machine overrides go in `graveshift.config.local.json` (gitignored).

Model lanes are **free-tier only** (`FREE_LANE_ALLOWLIST` in `src/config.js`):
- `groq/openai/gpt-oss-120b` (`groq-oss-120b`)
- `freepi/deepseek-v4.1-flash` (`freepi-deepseek`)
- `google/gemini-3.5-flash` (`gemini-3.5-flash`)
- `google/gemini-3.5-flash-lite` (`gemini-3.5-flash-lite`)
- `openrouter/nvidia/nemotron-3.5-lightning:free` (`nemotron-lightning`)

Any paid or `fortytwo` lane is rejected at startup.

---

## 7. Security & Troubleshooting

- **Windows confinement:** On `win32`, Omega's `LocalSandbox` does not enforce OS-level network/filesystem confinement. See [`docs/SECURITY.md`](docs/SECURITY.md) for the 7 enforced layers and WSL2/Docker guidance.
- **`tirion` not found:** Set `TIRION_BIN` in `.env` or add Tirion to `PATH`.
- **`SONAR_TOKEN` missing:** Optional. `NOSONAR` items park honestly as `sonar_proof_unavailable`.
- **More troubleshooting:** See [`docs/RUNBOOK.md`](docs/RUNBOOK.md#9-troubleshooting-matrix).
