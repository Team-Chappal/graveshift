### Final Summary of Hardening Pass on M3 & Sonar Hygiene

1. **Sonar Hygiene (`src/state.js`)**:
   - Replaced all 11 empty `catch {}` blocks with robust non-empty helper handlers (`safeClose`, `safeUnlink`, named error handlers for directory fsync and inbox parsing).
   - Zero empty catch blocks remain (`grep` returns no matches).

2. **`src/scout.js` Masking & Pattern Accuracy**:
   - Updated `maskSource` to return `{ code, comment, rawCode }`, blanking string/template literal contents while keeping quote characters and newlines in place.
   - Handled multi-line backtick template literals spanning lines.
   - Refactored `extractEnvNames` to use `rawCode` with line-by-line checks.
   - Restricted `AS_ANY` to TypeScript extensions (`/\.(?:ts|tsx|mts|cts)$/i`), tightened directive comment regexes, added call-parenthesis requirements for test skip/only forms, and added window guards to `analyzeTestBody` to avoid bleeding across test declarations.
   - Fixed `security` keyword regex (`(?<![A-Za-z0-9_])security\b(?!\/)`) to prevent false positives on rule paths.
   - Captured and redacted API errors from Sonar calls into `sonar.error`.

3. **Verification**:
   - Ran **`node --test test/`**: All **49 tests passed** successfully (`pass 49`, `fail 0`) in ~9.1s.
   - Did **not** commit, staying strictly within allowed files and requirements.