Fix src/autopsy.js only (plus tests/fixture if required). Do not commit.

node --test test/autopsy.test.js still fails:
1. Line 64: stripSilencer('// eslint-disable\r\nconst x = 1;', {line:1,kind:'ESLINT_DISABLE'}).text must include '\r\n'. split(/\r?\n/) drops CR; when removing a whole line, join with the original EOL (`\r\n` if source has it).
2. autopsyItem lane C (test ~240) expected true got false — hollow/skip classification or worktree/strip/check path.
3. runLane counts.clean is 0, expected 1.

Read test/autopsy.test.js around those lines, fix autopsy.js, re-run node --test test/autopsy.test.js until 7/7 pass. Then node --test test/. Do not edit tirion tests. Stop.
