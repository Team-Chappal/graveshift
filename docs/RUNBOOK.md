# Grave Shift — Operations & Troubleshooting Runbook

Operational handbook for installing, running, monitoring, recovering, and troubleshooting **Grave Shift** in local development, unattended overnight shifts, MCP toolchains, and CI/SonarQube setups.

---

## 1. Prerequisites

| Component | Required For | Version / Notes |
|---|---|---|
| **Node.js** | Everything | `>= 22.18.0` (verified on `v26.13.1`) |
| **Git** | Everything | On Windows: `git config --global core.longpaths true` |
| **Tirion CLI** | Live overnight shifts only | `tirion doctor` passing; on `PATH` or via `TIRION_BIN` |
| **Free provider key** | Live overnight shifts only | At least one of `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` (or configured `freepi` profile in Tirion) |
| **GitHub CLI (`gh`)** | Automated draft PR creation | Optional; authenticated via `gh auth login` |
| **`SONAR_TOKEN`** | SonarQube API enrichment | Optional; read-only |
| **`DISCORD_WEBHOOK_URL`** | Morning Discord digest | Optional; HTTPS webhook URL kept only in local `.env` |

Zero API keys are required for `scan`, `doctor`, `demo:resume`, `report`, `ui`, or `npm test`.

---

## 2. Standard Installation & Verification

```powershell
git clone https://github.com/Team-Chappal/graveshift.git
cd graveshift
npm install
Copy-Item .env.example .env
npm test            # Expect: 111 pass, 0 fail, 0 skipped
npm run doctor      # Verifies Node, Git, Tirion, gh auth, key names (never values)
npm run demo:resume # Offline $0 crash-recovery proof (expect Result: PASS)
```

Optional global CLI binaries (`graveshift` and `graveshift-tui`):

```powershell
npm link
```

---

## 3. Running an Unattended Overnight Shift

### Pre-flight checklist
1. Target repository is a **fork or branch** you are allowed to modify — never a production default branch.
2. Disable OS sleep/hibernate for the duration of the shift (Windows: Power & Battery settings or `powercfg`).
3. Confirm `graveshift doctor --target <path>` shows green Node, Git, Tirion, and at least one configured free model lane.
4. Confirm `graveshift.config.local.json` (if present) points to the intended target and keeps `limits.maxDraftPrs` capped (default `10`).
5. Confirm `git status` is clean inside the target repo.

### Start via TUI (recommended)
```powershell
cd <path-to-target-repo>
graveshift
```
Inside the TUI:
```text
/scan
/doctor
/start --hours 6.5 --mode live
```

### Start via CLI
```powershell
cd <path-to-target-repo>
graveshift start --hours 6.5 --mode live
```

### Smoke-test before committing to 6.5 hours
```powershell
graveshift start --max-ticks 5
```

### Monitor from a second terminal
```powershell
graveshift status
graveshift status --json
```

---

## 4. Crash Recovery & Resume Procedure

Grave Shift writes every transition atomically (`tmp-<pid>-<counter>` → `fsync` → `rename`) to `state/shift-state.json` and appends every event to `runs/<shiftId>.jsonl`.

If a shift stops due to `Ctrl+C`, `taskkill /F`, terminal closure, or power loss:

```powershell
cd <path-to-target-repo>
graveshift resume
# Or target a specific shift ID:
graveshift resume --shift-id gs-20261222-060508
```

What `resume` does automatically:
1. Reloads `state/shift-state.json` (ignores orphaned `.tmp-*` files).
2. Calls `tirion worktree list --json` to reconcile active worktrees back to item IDs.
3. Skips every terminal state (`KEPT_JUSTIFIED`, `PARKED_NEEDS_USER`, `PR_OPENED`, `RESTORED_NEEDS_USER`, `DEAD_LETTER`, `PROVEN_CLEAN`).
4. Resumes any `STRIPPED` or `FIXING` item from its next unfinished step without repeating completed transitions.
5. Appends a `shift.resume` event with the resumed state to the JSONL ledger.

---

## 5. Morning Report & Discord Digest

### Rebuild & open offline HTML report
```powershell
graveshift report --open
```
Outputs (for live shifts):
- `reports/morning-report.html` (self-contained offline HTML, light theme default)
- `reports/MORNING_REPORT.md`
- `reports/report-data.json`

Demo runs (`npm run demo:resume`) write exclusively to `reports/demo/` so live overnight evidence is never overwritten.

### Enable Discord morning digest
1. In Discord: **Channel Settings → Integrations → Webhooks → New Webhook → Copy Webhook URL**.
2. Add to your local `.env` (never commit `.env`):
   ```env
   DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/...
   DISCORD_REPORT_URL=https://team-chappal.github.io/graveshift/reports/overnight/morning-report.html
   ```
3. Run `graveshift report`. Reporter calls `sendDiscordDigest()` (`src/reporter.js`) after writing the HTML report and posts a redacted embed with Duration, Queued, Kept Justified, Autopsied, Needs Your Call, Dead Letters, Draft PRs, Timeouts, and Spend.
4. Security notes: `https:` is strictly enforced, requests time out after `10s`, and title/description/URL pass through `redact()`.

---

## 6. MCP Server Operations (`src/mcp.js`)

Grave Shift provides a zero-dependency stdio MCP server exposing 5 tools:

| Tool | Purpose |
|---|---|
| `graveshift_scan` | Read-only `$0` silencer + `process.env.*` name scan |
| `graveshift_doctor` | Environment health check (key names only) |
| `graveshift_status` | Current shift phase, counters, budget, inbox count |
| `graveshift_inbox` | Lists parked approval-inbox items with reasons & locations |
| `graveshift_report` | Regenerates HTML + Markdown Morning Reports |

**Tirion registration:**
```powershell
tirion mcp add graveshift --user --transport stdio `
  --command node `
  --arg <abs-path-to-graveshift>/src/mcp.js `
  --cwd <abs-path-to-graveshift>
tirion mcp test graveshift
```

**Generic MCP JSON (Claude Desktop / OpenCode / T3 Code):**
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

## 7. Local Live Web Dashboard (`graveshift ui`)

```powershell
graveshift ui --open
# Custom port:
graveshift ui --port 5050 --open
```

- Binds strictly to `http://127.0.0.1:4319` (never exposed to LAN).
- Endpoints: SSE live stream (`/api/events`), instant scan (`/api/scan`, confined to workspace root), report builder (`POST /api/report`), live report (`/report`), demo report (`/demo-report`).

---

## 8. SonarQube Cloud Setup (Automatic Analysis)

1. Import the public GitHub repo into SonarQube Cloud (free for public OSS).
2. Keep **`.sonarcloud.properties`** at the repo root (Automatic Analysis reads `.sonarcloud.properties`, *not* `sonar-project.properties`):
   ```properties
   sonar.sources=src
   sonar.tests=test
   sonar.sourceEncoding=UTF-8
   sonar.exclusions=**/reports/**,**/runs/**,**/docs/**,**/notes/**,**/prompts/**,**/demo-target/**
   sonar.test.exclusions=**/demo-target/**
   sonar.cpd.exclusions=**/reports/**
   ```
3. Never exclude `src/` or weaken quality gate conditions.
4. Mirror changes in `sonar-project.properties` for CLI/CI scanner parity.

---

## 9. Troubleshooting Matrix

| Symptom | Cause | Fix |
|---|---|---|
| `tirion` not found in `doctor` | Binary missing from `PATH` | Set `TIRION_BIN=<full-path>` in `.env`. (`scan`, `doctor`, `demo:resume`, `report`, `ui` work without Tirion.) |
| All fixes blocked with `needs_secret` (`tirion:env_name`) | Pre-existing fixture/conformance lines inside the target repo trigger Tirion's secret scanner | Inspect `needsUser` details in `report-data.json`. Expected fail-closed behavior — review target fixtures manually before overriding anything. |
| Large monorepo Lane C tests fail with `MODULE_NOT_FOUND` | Worktree `node_modules` junction does not replicate workspace-hoisted pnpm/yarn bins | Run `pnpm install` / verify workspace hoisting in target base checkout; see `docs/FEEDBACK.md`. |
| Frequent `180s` / `300s` timeouts or `exit_1` | Free-tier model rate limit or slow response | Check `quota` in `report-data.json`; router automatically cools down rate-limited lanes and fails over to the next free lane. |
| `npm test` blocked in headless Tirion session | `--prompt-permission-mode fail-on-ask` blocks `npm test` wrapper | Run `node --test test/` directly inside headless sessions (see `AGENTS.md`). |
| `SONAR_TOKEN` missing | Env var not set | Optional. `NOSONAR` items are parked honestly as `sonar_proof_unavailable`. |
| Long filename errors on Windows | Default Windows MAX_PATH | Run `git config --global core.longpaths true`. |
| Broken box characters / ANSI noise | Non-TTY or legacy console | Pass `--no-color` or set `NO_COLOR=1`. |
| GitHub `blob` URL shows HTML source instead of rendering | GitHub serves `blob/*.html` as source | Use GitHub Pages URL (`https://team-chappal.github.io/graveshift/reports/overnight/morning-report.html`). |
