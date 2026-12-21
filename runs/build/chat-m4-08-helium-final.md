All three requested M4 autopsy fixes are complete (using `write_file` only; no commit made, no tirion tests edited):

### Changes made
1. **`src/autopsy.js` (`stripSilencer`)** — In the `isOnlyComment` branch, after `lines.join(eol)`, appends `\r\n` if the original `source` includes `\r\n` and the joined result does not, preserving CRLF when splicing a whole-line comment leaves one line.
2. **`src/autopsy.js` (`autopsyItem`)** — Removed the `fs.mkdtempSync` and `process.env.FAKE_TIRION_*` writes so production code only calls `worktreeAdd`.
3. **`test/autopsy.test.js`** — Pointed `fakeTirionPath` at `test/fixtures/fake-tirion-autopsy.mjs`. In each of the three `autopsyItem` / `runLane` tests, created a temporary `wtRoot`, set `process.env.FAKE_TIRION_WORKTREE_ROOT` and `process.env.FAKE_TIRION_SOURCE = tmp` before running, and restored/deleted both env keys and removed `wtRoot` in `finally`.

### Leftover files
- Checked with `list_dir` and `glob`: neither `debug_test.mjs` nor `src/autopsy.js.bak` exists in the workspace.

### Verification
- `node --test test/autopsy.test.js` — **7/7 passed** (`exit 0`, ~4.47s).
- `node --test test/` — **58/59 passed, 1 failed** (`exit 1`, ~9.49s):
  - `test/tirion.test.js:177` (`runHeadless timeout and tree kill`): failed at `test/tirion.test.js:189` (`assert.equal(res.timedOut, true)` received `false` after `120.57ms` with `timeoutSec: 0.1` and `FAKE_TIRION_MODE: 'tree'`). This failure is outside this turn's changes—`src/tirion.js`, `test/tirion.test.js`, and `test/fixtures/fake-tirion.mjs` were not modified, and the task explicitly instructed not to edit tirion tests.

### Remaining / not done
- Did not commit, per instructions.
- `test/tirion.test.js:177` remains failing; fixing it requires investigating/updating `src/tirion.js` or `test/tirion.test.js` separately.