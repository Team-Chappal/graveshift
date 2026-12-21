Continue sess_aee026d8397a63ef. Do not commit. Use write_file only (never apply_patch). Never node --eval, never PowerShell, never cp/backup. Delete leftover debug_test.mjs and src/autopsy.js.bak.

Three concrete fixes:

1) src/autopsy.js stripSilencer: after `lines.join(eol)`, if original source includes `\r\n` and result does not, append `\r\n`. Cause: splicing a whole-line comment leaves one line; join of a 1-element array inserts no separator, so `'const x = 1;'` loses CRLF. Test at test/autopsy.test.js:64.

2) Tests currently call `test/fixtures/fake-tirion.mjs` which returns a fake path that does not exist, so autopsyItem.ok is false. Point `fakeTirionPath` at `test/fixtures/fake-tirion-autopsy.mjs`. In each autopsyItem/runLane test, BEFORE autopsyItem:
   - mkdtemp a worktree root
   - set process.env.FAKE_TIRION_WORKTREE_ROOT and FAKE_TIRION_SOURCE=targetDir
   - restore/delete those env keys in finally
Remove from src/autopsy.js the mkdtemp + process.env.FAKE_TIRION_* writes (~617-619). Production code must only call worktreeAdd.

3) runLane counts.clean 0!==1 is the same worktree/fixture bug as (2). After (2) it should count 1 parked A2 + 1 clean A.

Run only: node --test test/autopsy.test.js until 7/7 pass. Then node --test test/. Do not edit tirion tests. Stop.
