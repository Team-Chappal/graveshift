Read `AGENTS.md` and `ARCHITECTURE.md` §3.5, §4.1 first. This is a **hardening pass on M3** plus one repo-wide Sonar hygiene cleanup. Allowed files: `src/scout.js`, `test/scout.test.js`, `src/state.js`, `test/state.test.js` (only if an existing assertion needs updating). Do not install anything, do not use the network, **do not commit**. Verify with **`node --test test/`**.

Fix these specific review findings:

## 0. Sonar hygiene: empty catch blocks in `src/state.js`

`src/state.js` still has ~11 empty `catch {}` blocks (`try { await handle.close(); } catch {}`, `try { await fsPromises.unlink(path); } catch {}`, directory-fsync catch, etc.). Replace them with small non-empty helpers/handlers that keep behavior identical (e.g. `async function safeClose(handle) { try { await handle.close(); return true; } catch (err) { return false; } }`, a `safeUnlink` helper, and the directory-fsync catch assigning/ignoring a named error). Keep only clean, non-empty catch blocks (one per helper is fine). Do **not** change any public behavior or exports. `grep -E "catch\s*(\([^)]*\))?\s*\{\s*\}" src/*.js` must return nothing when done.

## 1. `src/scout.js` masking bugs

1. **`maskSource` must blank string contents in `code`.** Today the `code` mask keeps string/template characters, so code patterns match inside strings: `const s = "x as any"` yields `AS_ANY`, `"it.skip("` yields `TEST_SKIP`, template text yields `AS_ANY`. Change `maskSource(source)` to return `{ code, comment, rawCode }`:
   - `code`: comments blanked; string/template literal **contents** blanked to spaces, but keep the opening/closing quote characters (`'`, `"`, `` ` ``) and newlines in place, so token boundaries and the `it('...'` pattern still work.
   - `comment`: only comment text (as today), everything else blank.
   - `rawCode`: comments blanked but string contents **preserved** (needed for `extractEnvNames` bracket access). Add a comment/JSDoc explaining why.
   - Keep positions and line structure identical across all three masks (same length, same `\n` count).
2. **Track multi-line template literals across lines.** A backtick string spanning lines must stay masked until the closing backtick (handle escaped backticks `\``; nested `${ ... }` expressions may be treated as string content — document that limitation in a comment). A multi-line block comment already must stay masked (existing behavior — keep it). Test: `const s = \`\nconst x = y as any;\n\`;` in `a.ts` yields **no** findings; strings with `as any` / `it.skip(` yield no findings.
3. **`extractEnvNames`:** use `rawCode` (not `code`) for matching `process.env.NAME`, `process.env['NAME']`, `process.env["NAME"]`, and keep the `isInsideStringLiteral` start check so a match inside a normal string (`"process.env.X"`) is still rejected while `process.env['SONAR_TOKEN']` (match starts at `process`, outside the string) is accepted. Remove the ad-hoc per-line comment-skip/mask logic; use `maskSource(source)` once on the whole source and work line-by-line over `rawCode` lines (a multi-line block comment before code must not leak). Keep dedupe (same line+name once) and sorting. Tests: bracket access found, comment/string/dynamic access ignored, code after a multi-line block comment is found.

## 2. `src/scout.js` pattern accuracy

1. **TypeScript detection:** `AS_ANY` must apply only to `.ts`, `.tsx`, `.mts`, `.cts` files (not `.jsx`; today `src/a.jsx` matches). Use `/\.(?:ts|tsx|mts|cts)$/i` on the normalized file path (when `file === '<source>'` or has no extension and `language !== 'js'`, keep applying TS patterns).
2. **Directive patterns must be comment directives, not prose:** update regexes so:
   - `ESLINT_DISABLE`: `/(?:\/\/|\/\*)\s*eslint-disable(?:-next-line|-line)?\b/` (on the comment mask; JSX `{/* eslint-disable */}` still works because `/*` is present).
   - `TS_IGNORE`: `/(?:\/\/|\/\*)\s*@ts-ignore\b/`, `TS_NOCHECK`: `/(?:\/\/|\/\*)\s*@ts-nocheck\b/`, `TS_EXPECT_ERROR`: `/(?:\/\/|\/\*)\s*@ts-expect-error\b/`.
   - `NOSONAR`: `/\bNOSONAR\b/` unchanged (allowed anywhere in a comment).
   - Remove the odd `eslintDisable` identifier skip in `scanSource`.
   - Tests: `// we removed the @ts-ignore here` yields nothing; `// later remove eslint-disable-next-line` yields nothing; `// eslint-disable-next-line no-console` and `{/* eslint-disable */}` still match.
3. **Lane C call syntax:** require call parens for the x-forms and `.skip`/`.only`: `TEST_SKIP`: `(?:(?<![.\w$])(?:it|test|describe|context|suite)\s*\.\s*skip\s*\(|(?<![.\w$])(?:xit|xtest|xdescribe)\s*\()`; `TEST_ONLY`: `(?:(?<![.\w$])(?:it|test|describe|context|suite)\s*\.\s*only\s*\(|(?<![.\w$])(?:fit|fdescribe)\s*\()` (adjust so things like `xit(` match; note `it.skip(` / `it.skip.each(` — `.skip(` covers the common forms). Tests: `it.skip('x', () => { expect(1).toBe(1); })` matches; a variable named `xit` does not.
4. **`analyzeTestBody` window guard:** when searching for the opening `{` of a test body, do not run into a later test. Stop the search (return `{ hasAssertions: null, isHollow: false }`) if, between the call match and the `{`, the code mask contains a `;` at that scan start (concise arrow test ending in `);`), or a newline followed (after whitespace) by `it(` / `test(` / `describe(` / `export ` / another test declaration, or if more than 400 chars are scanned. A `{` in the test name string is already blanked by the new `code` mask (string contents blanked). Add tests: concise-arrow test `it('x', () => expect(1).toBe(1));` followed by another test yields no `HOLLOW_TEST`; `it('x', async () => { await run(); });` with no assertion still yields `HOLLOW_TEST`. Keep existing hollow/bodily-assertion tests passing.
5. **`security` keyword false positive:** an ESLint plugin rule path like `// eslint-disable-next-line security/detect-object-injection` must **not** be treated as justified just because the rule name contains `security`. For the `security` keyword only, require it not be immediately followed by `/` (e.g. use `(?<![A-Za-z0-9_])security\b(?!\/)`), and add a test that the above comment is not justified while `// NOSONAR security: validated by audit` is justified. Keep the rest of the keyword/ticket/URL logic unchanged.
6. **Remove unused options/params** flagged by Sonar: `classifyJustification` accepts a `file` option that is never used — drop it from the destructuring (callers/tests may still pass extra options; ignore them) — and simplify `pattern.exec ? ... : pattern.regex.exec(...)` to `pattern.regex.exec(targetText)`.

## 3. `src/scout.js` sonar error surfacing

When `sonar.getGateStatus()` / `sonar.fetchAllIssues()` return `{ ok: false, error }` (they never throw on API failure), capture the first error string into `sonar.error` (redact via `redact` from `./state.js`) instead of reporting `error: null`. Keep gate `'NOT_AVAILABLE'` and zero issues when those calls fail. Add a test with a fake client returning `{ ok: false, error: 'HTTP 503' }` asserting `result.ok === true`, items still returned, `sonar.error` contains `503`, and `sonar.gate === 'NOT_AVAILABLE'`.

## 4. Tests

Update/extend `test/scout.test.js` for all the above; keep all existing tests passing (adjust only where behavior intentionally changed). The full suite must stay < 15s.

## Report back

- Exact changes per file
- Exact `node --test test/` summary (tests/pass/fail, duration)
- Confirmation you did not commit and stayed within the allowed files

Stop after this hardening pass. Do not start M4.
