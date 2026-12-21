Small surgical fix in **`src/scout.js`** + tests in **`test/scout.test.js`** only. Do not touch any other file. Do not commit. Read `maskSource` (top of `src/scout.js`) and the mask/scan tests in `test/scout.test.js` first.

## Bug

`maskSource` still keeps string/template **contents** in the `code` mask, so these false positives happen today:

- `scanSource('const s = "x as any";', { file: 'src/a.ts' })` → wrongly returns `AS_ANY`
- `scanSource('const s = "it.skip(";', { file: 'test/a.test.js' })` → wrongly returns `TEST_SKIP`
- `scanSource('const s = `x as any`;', { file: 'src/a.ts' })` → wrongly returns `AS_ANY`
- multi-line template `const s = ` + newline + `const x = y as any;` + newline + `` `; `` → wrongly returns `AS_ANY`
- `extractEnvNames('const t = `\nprocess.env.SECRET\n`;\nconst a = process.env.REAL;')` wrongly finds `SECRET`
- `rawCode` currently keeps `//` comments (it must blank comments and preserve string contents)

## Fix — rewrite `maskSource(source)` cleanly

Return `{ code, comment, rawCode }`; all three must have the **same length and same `\n` positions** as `source` (split with `/\r?\n/`, join with `\n`). Track two cross-line states: `inBlockComment` and `inTemplate` (backtick). For each line allocate three space-filled arrays of `line.length`.

Loop `i` over the line:

1. If `inBlockComment`: copy chars into `comment` (and `rawCode` stays blank, `code` stays blank). If `line[i] === '*' && line[i+1] === '/'`: copy `/` too, set `inBlockComment = false`, advance 2. Otherwise advance 1. (If no close, all remaining chars go to `comment`.)
2. Else if `inTemplate`: copy every char to `rawCode`; copy nothing to `code` **except** an unescaped closing backtick (`` ` ``) at `i`, which goes to both `code` and `rawCode` and sets `inTemplate = false`. Handle escape: if char is `\`, copy it and the next char to `rawCode` and skip both (escaped backtick does not close). `comment` stays blank. Opening backtick is not re-emitted here.
3. Else normal code:
   - `//`: copy the rest of line into `comment` only; stop scanning the line.
   - `/*`: copy `/*` and following chars (up to and including `*/` if found on this line) into `comment` only; if not closed set `inBlockComment = true`; advance past it.
   - `'` or `"`: put the opening quote into `code` and `rawCode`; scan forward: every character **inside** goes to `rawCode` only (blank in `code`); copy the matching unescaped closing quote to both `code` and `rawCode`; backslash escapes the next char; if the string is unterminated at EOL, leave it open only for this line (do not carry `'`/`"` across lines).
   - `` ` ``: put the opening backtick into `code` and `rawCode`; then scan same-line template content like above: content goes to `rawCode` only (blank in `code`), unescaped closing backtick goes to both and ends the template; if there is no closing backtick on this line, set `inTemplate = true` for subsequent lines. Document in a short comment that `${ ... }` is treated as template content.
   - any other char: copy to both `code` and `rawCode`.
   - `comment` stays blank for all non-comment chars; `rawCode` must NOT contain comment text.

Keep `code` token boundaries working for the existing `HOLLOW_TEST` regex `/(?<![.\w$])(?:it|test)\s*\(\s*['"`]/`: the test name's opening quote is kept in `code`, its content is blank, closing quote kept.

Do not change anything else in `src/scout.js` (patterns, `extractEnvNames` logic stays as is — it should start working now that `code` is blank inside strings/templates; verify).

## Tests to add in `test/scout.test.js`

Add a test block (or extend existing ones) asserting:

1. `maskSource` exact behavior on `const s = "x as any"; // c`: `code` does not contain `as any`, keeps the quote chars, same length as the source line; `comment` contains `// c`; `rawCode` contains `"x as any"` but not `// c`. Also check `code.length === source.length` and newline count equal for a multi-line source with block comment + template.
2. `scanSource` false positives produce none:
   - `'const s = "x as any";'` (`src/a.ts`),
   - `'const s = "NOSONAR";'` (`src/a.ts`),
   - `'const s = "// eslint-disable-next-line";'` (`src/a.ts`),
   - `` 'const s = `x as any`;' `` (`src/a.ts`),
   - multi-line template containing `as any` and `NOSONAR` (`src/a.ts`),
   - `'const s = "it.skip(";'` (`test/a.test.js`).
3. After a closed multi-line template, real code still matches: `` 'const s = `\nhello\n`;\nconst y = z as any;' `` (`src/a.ts`) → exactly one `AS_ANY` on line 4. Escaped backtick inside a template does not close it.
4. `extractEnvNames`: `'const s = "process.env.X"; const a = process.env.Y;'` → only `Y`; multi-line template containing `process.env.SECRET` followed by real `const a = process.env.REAL;` → only `REAL`; bracket `process.env['OK_NAME']` still found; comment ignored.
5. Real positives still found: `'const x = y as any;'` in `src/a.ts` → `AS_ANY`; `'const x = y as any;'` in `src/a.jsx` → none; `// eslint-disable-next-line no-console` still matched; `it.skip('x', () => { expect(1).toBe(1); })` in a test file still matched.

## Verify

`node --test test/scout.test.js` (all pass) and then `node --test test/` (if the unrelated tirion timeout test flakes once, rerun once — do not touch it). Report test summary, the probe results for the cases above, and `git status --short` (only `src/scout.js` + `test/scout.test.js` modified). Stop.
