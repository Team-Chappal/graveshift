# Grave Shift — User & Setup Guide

Everything you need to set up and use **Grave Shift** through the **Visual CLI**, **MCP Server** (Tirion, T3 Code, Claude, OpenCode), **Live Web Dashboard**, and **Offline Morning Report**.

> **Zero dependencies beyond Node ≥ 22.18 and the installed Omega packages.** You do **not** need any API key to try `scan`, `doctor`, `demo:resume`, or `ui`.

---

## 1. Install (1 minute)

### Prerequisites
- **Node.js ≥ 22.18**
- **Git** (on Windows, recommended: `git config --global core.longpaths true`)
- *Optional (for live unattended overnight shifts only):*
  - **Tirion CLI** (`tirion doctor` passing) + one free provider key (`GEMINI_API_KEY`, `GROQ_API_KEY`, or `OPENROUTER_API_KEY`)
  - **GitHub CLI (`gh auth login`)** for opening draft PRs automatically
  - **`SONAR_TOKEN`** for SonarQube Cloud enrichment

### Clone & verify
```powershell
git clone https://github.com/Team-Chappal/graveshift.git
cd graveshift
npm install
npm test          # 111 tests passing
npm run doctor    # visual health check (never prints secret values)
```

### Optional: enable the global `graveshift` command
```powershell
npm link
```
Once linked, you can run `graveshift <command>` from anywhere instead of `npm run <command>`.

### Environment variables (`.env`)
Copy `.env.example` to `.env` (gitignored). Grave Shift auto-loads `.env` on startup without overwriting variables already set in your shell:

```powershell
Copy-Item .env.example .env
```

---

## 2. Grave Shift TUI (slash commands)

After `npm link` (or `npm install -g .`), **open the repo you want autopsied**, then run **`graveshift`** or **`graveshift-tui`**. The current folder is the target. You do not pass `--target`.

```powershell
cd C:\dev\my-api
graveshift
```

Then type `/scan`, `/doctor`, `/start`. Slash flags still match the CLI if you need them.

| Slash | Same as |
|---|---|
| `/scan [dir] [--json]` | `graveshift scan` (this folder if no dir) |
| `/doctor [--json]` | `graveshift doctor` |
| `/init [--force]` | `graveshift init` |
| `/start [--hours <n>] [--mode live]` | `graveshift start` (this folder) |
| `/resume [--shift-id <id>]` | `graveshift resume` |
| `/status [--json]` | `graveshift status` |
| `/report [--open]` | `graveshift report` |
| `/demo [--json]` | `graveshift demo:resume` |
| `/ui [--port] [--open]` | `graveshift ui` |
| `/mcp` | `graveshift mcp` |
| `/help` `/clear` `/quit` | TUI only |

Tab completes slash names. `Ctrl+C` or `/quit` leaves.

## 3. Visual CLI

Every command renders colored boxes, badges, and Unicode lane/risk bars on TTYs.
- Pass `--json` for pure machine-readable JSON (zero ANSI codes).
- Pass `--no-color` (or set `NO_COLOR=1`) for plain text.

### Try immediately (no API key needed)
```powershell
# Instant $0 silencer audit on the bundled fixture
graveshift scan demo-target

# Audit any repo on your machine
graveshift scan C:\path\to\your-repo

# Check prerequisites & configured provider key names
graveshift doctor --target C:\path\to\your-repo

# Run the offline zero-token pull-the-plug crash recovery demo
graveshift demo:resume
```

### Run an unattended overnight shift
```powershell
cd C:\dev\my-repo-fork
graveshift          # TUI — then type /start

# or from CLI in that folder (6.5h default; draft PRs only)
graveshift start --hours 6.5 --mode live

# Quick dry smoke run (stops after 5 ticks)
graveshift start --max-ticks 5

# 3. Check progress from another terminal
graveshift status
graveshift status --json

# 4. Resume after Ctrl+C, crash, or reboot (zero repeated work)
graveshift resume

# 5. Rebuild and open the Morning Report
graveshift report --open
```

---

## 4. MCP Server (`graveshift-mcp`)

Grave Shift ships a **zero-dependency stdio MCP server** (`src/mcp.js`) so AI coding tools can call Grave Shift directly with natural language.

### Tools exposed

| Tool | What it does |
|---|---|
| `graveshift_scan` | Instant `$0` read-only scan for silencers + `process.env.*` names (optional `targetDir`, `lanes`) |
| `graveshift_doctor` | Checks Node, Git, Tirion, `gh auth`, key *names only*, and demo fixture |
| `graveshift_status` | Reads shift phase, counters, budget, and open approval-inbox count |
| `graveshift_inbox` | Lists parked items needing human review (`needs_secret`, `protected_path`, `anti_cheat_blocked`, `sonar_proof_unavailable`) |
| `graveshift_report` | Generates `reports/morning-report.html` and `reports/MORNING_REPORT.md` |

### Register in **Tirion**
```powershell
tirion mcp add graveshift --user --transport stdio `
  --command node `
  --arg <path-to-graveshift>/src/mcp.js `
  --cwd <path-to-graveshift>

# Verify connection and tool discovery
tirion mcp test graveshift
tirion mcp list
```
*(Replace the path with wherever you cloned `graveshift`.)*

### Register in **T3 Code**
Agents inside T3 Code can register it with:
- Name: `graveshift`
- Command: `node`
- Args: `["<path-to-graveshift>/src/mcp.js"]`

### Register in **Claude Desktop / OpenCode**
Add this entry to your MCP config file (`.mcp.json` or `claude_desktop_config.json`):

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

### Example prompts once connected
- *"Run `graveshift_doctor` and tell me if this machine is ready for a live shift."*
- *"Scan `./demo-target` with `graveshift_scan` and summarize silencers by lane and risk."*
- *"Check `graveshift_status` and show anything parked in `graveshift_inbox`."*
- *"Build the morning report using `graveshift_report`."*

---

## 5. Local Live Web Dashboard & Offline HTML Report

### Live Control Dashboard (`graveshift ui`)
Launch the built-in local dashboard (binds strictly to `127.0.0.1`, zero external CDN requests):

```powershell
graveshift ui --open
# Custom port:
graveshift ui --port 5050 --open
```

What you get at `http://127.0.0.1:4319`:
- **Live SSE stream** (`/api/events`) updating KPIs, queue items, approval inbox, and recent logs every 2 seconds
- **Environment Doctor badges**
- **Instant `$0` Scan form** — paste any local folder path and preview silencers in the browser
- **One-click Build Report** button (`POST /api/report`)
- Direct links to **Morning Report** (`/report`) and **Demo Report** (`/demo-report`)

### Offline Forensic Morning Report (`morning-report.html`)
Generated automatically at shift end or anytime via `graveshift report --open`:
- Single self-contained file: **`reports/morning-report.html`** (double-click to open offline — zero CDN scripts, fonts, or network calls)
- Companion Markdown summary: **`reports/MORNING_REPORT.md`**
- Demo runs write separately to **`reports/demo/morning-report.html`** so live reports are never overwritten
- Includes: KPI strip, **Needs Your Morning Call** inbox, filterable **Proven Fixes** table (by lane A / B / C), receipt SHA-256 verification status, **What Went Wrong & Not Done**, **Sentinel Security Ledger**, honest Windows confinement note, and raw event timeline excerpts.
- If `DISCORD_WEBHOOK_URL` is set in `.env`, Reporter also posts a Discord digest. Optional `DISCORD_REPORT_URL` is the live HTML link on that embed.

---

## 6. Configuration (`graveshift.config.local.json`)

Never edit the committed `graveshift.config.json` just for local overrides. Create `graveshift.config.local.json` (gitignored) — or run `graveshift init`:

```json
{
  "target": { "dir": "../my-repo-fork", "baseBranch": "main" },
  "limits": { "maxDraftPrs": 10, "maxAttemptsPerItem": 2 },
  "sonar": {
    "hostUrl": "https://sonarcloud.io",
    "organization": "your-org",
    "projectKey": "your-org_your-repo"
  },
  "report": { "title": "Grave Shift — Morning Report" }
}
```

Model lanes are **free-tier only** (`google/gemini-3.5-flash`, `google/gemini-3.5-flash-lite`, `openrouter/nvidia/nemotron-3.5-lightning:free`, `groq/openai/gpt-oss-120b`). Any paid or `fortytwo` lane is rejected at startup.

---

## 7. Troubleshooting & Honest Security Notes

- **Windows confinement:** On `win32`, Omega's `LocalSandbox` does not provide OS-level network/filesystem confinement. Grave Shift enforces `inheritEnv: false`, `fail-on-ask`, `tirion secrets scan`, protected-path deny lists, anti-cheat diff checks, regex redaction, and draft PRs only. Use **WSL2 (Linux) or Docker** for OS-level isolation.
- **`tirion` not found:** Set `TIRION_BIN` in `.env` or add Tirion to `PATH`. Note that `scan`, `doctor`, `demo:resume`, `report`, and `ui` work without Tirion.
- **`SONAR_TOKEN` missing:** Optional. `NOSONAR` items are honestly parked as `sonar_proof_unavailable` instead of claiming a local ESLint pass proves them.
- **No ANSI colors / broken box characters:** Pass `--no-color` or set `NO_COLOR=1`.
- **Long paths on Windows:** Run `git config --global core.longpaths true`.
