You are continuing Grave Shift in this SAME Tirion chat. Use Vaaya DeepSeek. Do not start a new plan that rewrites the world.

M3 is done. Do not edit src/scout.js or test/scout.test.js.

Finish M4 only. Allowed files: src/autopsy.js, test/autopsy.test.js, test/fixtures/fake-tirion-autopsy.mjs.

Current node --test test/autopsy.test.js: 3 pass, 4 fail.

Fix these now:
1. stripSilencer CRLF: '// eslint-disable\r\nconst x = 1;' with line 1 ESLINT_DISABLE must keep \r\n in result.text. Whole-line removal must keep the file EOL style.
2. autopsyItem uses os.tmpdir() at src/autopsy.js ~617 but os is not imported. import os from 'node:os'. Do NOT invent a fake worktree root unless FAKE_TIRION_WORKTREE_ROOT is already set by tests. Prefer the spec in prompts/session-12-m4-autopsy.md: call worktreeAdd, do not always mkdtemp a fake root.
3. After os import, make autopsyItem lane A (test ~175) and lane C (test ~234) pass.
4. runLane counts.clean must be 1 (test ~271). Preserve item order, cap concurrency, return { ok:true, results, counts:{clean,failing,parked,errors} }.

Then run node --test test/autopsy.test.js until all pass, then node --test test/ (tirion timeout flake may fail once; rerun once; do not edit tirion tests).

Do not commit. Do not install packages. Do not use the network. Report test summaries and git status --short excluding runs/build. Stop after M4.
