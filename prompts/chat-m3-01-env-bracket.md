Persistent Grave Shift build chat (one chat for all remaining `src/` work). You (Tirion) are the sole author of `src/` and `test/`; the orchestrator verifies and commits — **do not commit**.

At the start of this chat, read `AGENTS.md` and `ARCHITECTURE.md` §3.5 once so you have them in context for the whole chat. This first turn is a tiny fix that finishes M3.

## Current state

`src/scout.js` already has uncommitted edits that rewrote `maskSource` to blank string/template contents in `code` and comments in `rawCode`. `maskSource(source)` returns `{ code, comment, rawCode }` with identical line structure; `code` keeps quote characters, blanks string/template contents and comments; `rawCode` keeps string contents and blanks comments. All `test/scout.test.js` tests pass (15) **except two `extractEnvNames` tests**.

## Bug

`extractEnvNames` still runs `regex2` (bracket access) against `codeLine`, where the quoted key is blanked (`process.env['SONAR_TOKEN']` → `process.env[           ]`), so bracket access is never found. `regex1` (`process.env.NAME`) works because the name is unquoted code.

## Fix — allowed files: only `src/scout.js` and `test/scout.test.js`

- In `extractEnvNames`, keep calling `maskSource(source)` once. Per line, run `regex2` against the **`rawCode`** line (comments blanked, string contents preserved) and accept a match only when its `process.env` keyword sits on real code: check on the `code` line that `codeLine.slice(m.index, m.index + 7) === 'process'` (so `process.env` text inside a normal double-quoted string `"process.env.X"` or a comment is still rejected, while `process.env['SONAR_TOKEN']` / `process.env["NAME"]` is accepted). Keep `regex1` on `codeLine`. Drop `isInsideStringLiteral` only if grep shows nothing else uses it.
- Keep results sorted by line then name, deduped per line+name, `process.env[dynamicKey]` ignored, comments ignored.
- Do not change anything else in `src/scout.js`. Add or extend at least one test in `test/scout.test.js` covering double-quoted bracket access `process.env["DB_URL"]` alongside the existing `extractEnvNames` tests.
- No comment suppressions (`NOSONAR`, `eslint-disable`, `@ts-ignore`), no empty catch blocks, no `.skip`/`.only`, no `as any`; no new dependencies; no network.
- Ignore the untracked files under `runs/build/`; do not touch them.

## Verify and report

Run `node --test test/scout.test.js` (all 15+ pass), then `node --test test/` (52+ pass; the unrelated `runHeadless timeout and tree kill` test in `test/tirion.test.js` can flake once — rerun once, do not edit it). Report: files changed, exact test summaries, `git status --short`, and confirm you did not commit or touch other files. Stop after this fix — the next turn in **this same chat** will cover the remaining M3 hardening, then M4–M8.
