Only edit **`src/scout.js`** and **`test/scout.test.js`**. Read the relevant parts of both first. Do not touch any other file (not `src/tirion.js`, not `test/tirion.test.js`, not fixtures, not `prompts/`). Do not install, do not use network, **do not commit**. This pass is only about masking, TypeScript detection, directive regexes, justification keyword cleanup, and `extractEnvNames`.

## 1. `maskSource(source)` → `{ code, comment, rawCode }`

All three strings must have the **same length and the same `\n` positions** as `source`. Current bug: `code` keeps string/template contents, so `const s = "x as any"` produces `AS_ANY` and `"NOSONAR"` produces `NOSONAR`; multi-line template literals also leak.

- `code`: comments blanked to spaces; contents of string literals (`'...'`, `"..."`, `` `...` ``) blanked to spaces, but keep the opening/closing quote characters, escaped quotes stay inside the string, and newlines stay. For a **multi-line template literal** (`backtick`), keep masking until the matching closing backtick on a later line (handle `\\`` as escaped; treat `${ ... }` as string content — add a short comment documenting that limitation).
- `rawCode`: comments blanked, string contents preserved exactly.
- `comment`: comment text preserved, code/strings blanked.
- Handle `//` inside strings correctly (strings are processed before comment detection), block comments across lines as today.
- Keep existing non-string behavior and line splitting (`\r?\n`).

## 2. TypeScript detection in `scanSource`

`AS_ANY` must apply only to TS files:
- helper `isTypeScriptFile(file, language)`: true if `file` matches `/\.(?:ts|tsx|mts|cts)$/i`; false if it matches `/\.(?:js|jsx|mjs|cjs)$/i`; otherwise (no recognized extension, including `'<source>'`) true unless `language === 'js'`.
- `src/a.jsx` with `const x = y as any;` must produce **no** `AS_ANY`.
- Keep `src/a.ts` / `src/a.tsx` / `src/a.mts` / `src/a.cts` working.

## 3. Directive patterns must be actual comment directives

Change the regexes in `SILENCER_PATTERNS` (still no `g`/`y` flags):
- `ESLINT_DISABLE`: `/(?:\/\/|\/\*)\s*eslint-disable(?:-next-line|-line)?\b/`
- `TS_IGNORE`: `/(?:\/\/|\/\*)\s*@ts-ignore\b/`
- `TS_NOCHECK`: `/(?:\/\/|\/\*)\s*@ts-nocheck\b/`
- `TS_EXPECT_ERROR`: `/(?:\/\/|\/\*)\s*@ts-expect-error\b/`
- `NOSONAR`: unchanged `/\bNOSONAR\b/` (allowed anywhere in a comment).
- Remove the `eslintDisable` identifier `if` block in `scanSource`.
- `// we removed the @ts-ignore here` and `// later remove eslint-disable-next-line` must produce nothing; `// eslint-disable-next-line no-console` and `{/* eslint-disable */}` still match.

## 4. `classifyJustification`

- Drop the unused `file` option from the destructuring (callers may keep passing it; ignore extra options).
- For keyword `security` only, require it is **not** followed by `/`, so `// eslint-disable-next-line security/detect-object-injection` is **not** justified while `// NOSONAR security: validated by audit` is. Keep other keywords as they are.
- Use `pattern.regex.exec(targetText)` directly in `scanSource` (drop the `pattern.exec ? ...` branch).

## 5. `extractEnvNames(source)`

Use one `maskSource(source)` call for the whole source; iterate lines of `rawCode` with the matching `code` line:
- Match `process.env.NAME`, `process.env['NAME']`, `process.env["NAME"]` on the `rawCode` line.
- Accept a match only if the same index in the `code` line still contains the literal word `process` (that proves the match starts in real code, not inside a string/comment, and also rejects lines inside multi-line comments/templates automatically). Keep/implement a small helper for this.
- Ignore comments (`// process.env.SECRET`), plain strings (`"process.env.X"`), and dynamic `process.env[dynamicKey]`.
- Keep dedupe per `line+name` and sorting by `line` then `name`.
- Must find `const t = process.env['SONAR_TOKEN'];` and code after a multi-line block comment.

## 6. Tests (`test/scout.test.js`)

Update existing assertions only where behavior intentionally changed (e.g. `maskSource` now returns `rawCode` too). Add focused tests:
- string false positives: `const s = "x as any";`, `const n = "NOSONAR";`, `const q = "it.skip('x')";` in TS/test files produce no findings;
- multi-line template: ``const s = `\nconst x = y as any;\n`;`` in `a.ts` produces no findings;
- `src/a.jsx` `as any` → none; `src/a.ts` → one;
- prose comments `// we removed the @ts-ignore here`, `// later remove eslint-disable-next-line` → none; real directives still found;
- `security/detect-object-injection` rule path not justified; `// NOSONAR security: validated by audit` justified;
- `extractEnvNames` with bracket access, comments, plain strings, dynamic access, multi-line block comment before code.
- `maskSource` keeps length/newlines equal across `code`/`comment`/`rawCode`.

## Verify

Run `node --test test/scout.test.js`, then `node --test test/` at the end. If the unrelated timeout test in `test/tirion.test.js` flakes once, rerun the suite once — do not edit that file or chase it.

## Report

- Exact changes per file
- Test summary (tests/pass/fail, duration)
- `git status --short` (must show only `src/scout.js` and `test/scout.test.js` modified)
- Confirmation you did not commit

Stop after this. Do not start M4 and do not touch Lane C call regexes / `analyzeTestBody` / Sonar enrichment.
