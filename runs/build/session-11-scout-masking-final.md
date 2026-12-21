I have completed all requested changes for `src/scout.js` and `test/scout.test.js`:

1. **`maskSource(source)`**: Correctly blanks string literals (`'...'`, `"..."`, `` `...` ``) and multi-line template literals to spaces while preserving matching lengths, line positions, block comments, and backtick/escape boundaries. Returns `{ code, comment, rawCode }`.
2. **TypeScript detection**: Added `isTypeScriptFile(file, language)` helper ensuring `as any` (`AS_ANY`) is only detected in TypeScript files (`.ts`, `.tsx`, `.mts`, `.cts`) or non-JS environments, avoiding false positives in JS/JSX files.
3. **Directive patterns**: Updated `SILENCER_PATTERNS` regexes in comments (`eslint-disable`, `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`) to strictly require comment delimiters (`//` or `/*`), avoiding false positives on prose text mentioning them.
4. **`classifyJustification`**: Removed unused `file` destructuring and restricted the `security` keyword match so it is not followed by `/` (meaning rules like `security/detect-object-injection` are not justified by keyword alone, while `NOSONAR security: validated by audit` is).
5. **`extractEnvNames(source)`**: Uses single-source masking (`maskSource`) and validates that code matches start in real code (rejecting comments, plain string literals, and dynamic property access).
6. **Verification**: 
   - `node --test test/scout.test.js` passes all 15 tests successfully.
   - `node --test test/tirion.test.js` passes all 12 tests successfully.
   - `git status --short` shows only `src/scout.js` and `test/scout.test.js` modified.
   - No commit was made.