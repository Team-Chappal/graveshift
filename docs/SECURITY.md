# Grave Shift — Security Model, Threat Analysis & Confinement

Grave Shift runs coding agents overnight without a human at the keyboard. Its security posture is built around **fail-closed defaults**, **minimal privilege**, **deterministic verification**, and **explicit honesty about OS boundaries**.

---

## 1. Honest Windows Confinement Disclosure

On Windows (`win32`), `omega doctor sandbox` reports that Omega's `LocalSandbox` does **not** enforce OS-level network or filesystem isolation on arbitrary child processes.

Grave Shift does **not** claim OS-level sandboxing on Windows. Instead:
- On Windows, safety relies on the 7 compensating application-level layers documented below.
- For strict OS-level network/filesystem isolation in production, run Grave Shift inside **WSL2 (Linux)** or a **Docker container** with network egress limited to your model provider and GitHub/Sonar endpoints.

---

## 2. Seven Defense-in-Depth Layers

| # | Layer | Implementation | Threat Mitigated |
|---:|---|---|---|
| **1** | **Subprocess Environment Isolation** | `CommandSubagentRunner` with `inheritEnv: false` + `buildSubagentEnv()` in [`../src/surgeon.js`](../src/surgeon.js#L14-L51) | Prevents leaking unrelated parent secrets (`AWS_*`, `DISCORD_WEBHOOK_URL`, `SONAR_TOKEN`, `GITHUB_TOKEN`, etc.) into headless Tirion |
| **2** | **Non-Interactive Permission Deny** | `--prompt-permission-mode fail-on-ask` + `FORBIDDEN_ARGS` (`--allow-network`, `--yes`, `--yolo`) in [`../src/surgeon.js`](../src/surgeon.js#L36) | Eliminates unattended hangs waiting for prompts and blocks privilege-escalation flags |
| **3** | **Free-Tier Model Allowlist** | `FREE_LANE_ALLOWLIST` in [`../src/config.js`](../src/config.js#L11-L17) + `isAllowlistedLane()` hard-rejects `fortytwo` and unlisted models | Prevents runaway spend or unauthorized provider routing |
| **4** | **Protected Path Deny-List** | `DEFAULT_PROTECTED_PATHS` + `assertProtectedPaths()` in [`../src/guard.js`](../src/guard.js#L13-L100) | Blocks diffs touching secrets, workflows, Sonar/ESLint/TS configs, `package.json`, or lockfiles |
| **5** | **Anti-Cheat Diff Guard** | `detectAntiCheat()` in [`../src/guard.js`](../src/guard.js#L140-L226) | Rejects newly introduced suppressions, `as any`, `.skip`/`.only`, config weakening, or net-deleted assertions |
| **6** | **Pre-Push Secret Scanning & Redaction** | `tirion secrets scan` + `compareSecretFindings()` + `redact()` on every JSONL line, receipt, report, and Discord payload | Blocks pushing secret-shaped findings and prevents token leakage in logs/reports |
| **7** | **Human-in-the-Loop Shipping** | Draft PRs only (`gh pr create --draft`), `maxDraftPrs` cap (`10`), never auto-merges to `main`, parks uncertain items in `approval-inbox.jsonl` | Bounds blast radius and keeps merge authority with humans |

---

## 3. Exact Environment Allowlist (Subprocess Boundary)

Only the variables below are forwarded to headless Tirion via `buildSubagentEnv()`:

**Non-secret OS / Tirion runtime vars (`ALLOWED_ENV_VARS`):**
`LOCALAPPDATA`, `APPDATA`, `USERPROFILE`, `SYSTEMROOT`, `TIRION_SETTINGS_PATH`, `PATH`, `PATHEXT`, `COMSPEC`, `HOME`, `TEMP`, `TMP`.

**Provider key vars (`PROVIDER_KEY_ENV_VARS`, included only when `includeProviderKeys: true`):**
`GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`.

**Explicitly excluded from child Tirion processes:**
`DISCORD_WEBHOOK_URL`, `SONAR_TOKEN`, `OPENAI_API_KEY`, `GITHUB_TOKEN`, `GH_TOKEN`, and all arbitrary parent environment variables.

---

## 4. Protected Paths Deny-List

Any diff touching a path matching any pattern below is blocked at Gate (`protected_path`, case-insensitive glob matching; root-level patterns like `.env*` also match nested `.env.local`):

```text
.env*
**/*.pem
**/*.key
**/id_rsa*
**/credentials*
.github/workflows/**
sonar-project.properties
eslint.config.*
tsconfig*.json
package.json
package-lock.json
pnpm-lock.yaml
yarn.lock
```

---

## 5. Free-Lane & Spend Guardrails

`FREE_LANE_ALLOWLIST` in [`../src/config.js`](../src/config.js#L11-L17) restricts automated execution strictly to:

| Profile | Model |
|---|---|
| `groq` | `openai/gpt-oss-120b` |
| `freepi` | `deepseek-v4.1-flash` |
| `google` | `gemini-3.5-flash` |
| `google` | `gemini-3.5-flash-lite` |
| `openrouter` | `nvidia/nemotron-3.5-lightning:free` |

- Any lane whose profile contains `fortytwo` (case-insensitive) or is absent from `FREE_LANE_ALLOWLIST` fails validation.
- `limits.maxShiftCostUsd` defaults to **`0.05`** (5-cent emergency hard ceiling, not expected spend). Any positive provider charge stops the shift.

---

## 6. Gate Verification Rules (Fail-Closed)

Before any branch can be pushed or opened as a draft PR, [`../src/guard.js`](../src/guard.js) runs deterministic checks (0 LLM grading):

1. **Secrets comparison:** Runs `tirion secrets scan` and compares findings against the base scan via `compareSecretFindings()`. Any new match blocks the item and logs `guard.block` (`needs_secret`).
   - *Real overnight example:* In `gs-20261222-060508`, all 25 exit-`0` fixes were blocked because `tirion:env_name` matched lines inside `packages/conformance/captured/v12/class.jsonl`. See [`PROOFS.md`](PROOFS.md#25-forensic-root-cause-why-draft-prs--0).
2. **Protected paths:** Rejects any modified path matching §4.
3. **Anti-cheat diff scan (`git diff -U0`):** Blocks added silencers (`NOSONAR`, `eslint-disable`, `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, `as any`, `.skip(`, `.only(`), config-weakening edits, and net assertion removals (`removed > added` per file).
4. **Check re-run & flake proof:** Re-runs the original lint/type/test check. Flaky tests require **5 consecutive passes**.
5. **Relevant test suite:** Runs once against the affected scope.
6. **SonarQube PR gate:** Recorded when branch/PR analysis is available; otherwise explicitly recorded as `NOT_AVAILABLE`. `NOSONAR` items are parked as `sonar_proof_unavailable` rather than claimed clean via local ESLint.
7. **Cryptographic proof receipt:** Canonical JSON (sorted keys) hashed with SHA-256 (`receiptSha256`) and verifiable via `verifyReceipt()`.

---

## 7. Local Web Dashboard & External Integration Security

- **Dashboard (`graveshift ui`):** Binds strictly to **`127.0.0.1`** (never `0.0.0.0`). Commit `a4b4540` confined `/api/scan` to the workspace root to prevent arbitrary directory traversal and linearized URL redaction regexes to avoid ReDoS (flagged by SonarQube Cloud).
- **Morning Report (`morning-report.html`):** Self-contained offline HTML with zero external CDN scripts, fonts, or network requests. All target-repo text is HTML-escaped via `escapeHtml()` in [`../src/report-template.js`](../src/report-template.js).
- **Discord webhook (`sendDiscordDigest` in [`../src/reporter.js`](../src/reporter.js#L386-L420)):**
  - Webhook URL read from local `DISCORD_WEBHOOK_URL` only (`.env` is gitignored and never tracked).
  - Enforces **`https:`** protocol only (`https_required` guard).
  - Uses `AbortSignal.timeout(10000)` to prevent hangs.
  - Passes embed title, description, and optional `reportUrl` through `redact()` before sending.
- **Process tree cleanup:** Timed-out subprocesses on Windows are terminated via `taskkill /PID <pid> /T /F` so orphaned child processes do not linger overnight.
