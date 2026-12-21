Only edit **`src/state.js`**. Read it fully first. This is a small SonarQube hygiene fix; keep behavior and exports identical.

Replace **every** empty catch block (`catch {}` or `catch (err) {}` with no statements) with a small named helper that handles the error. There are 11 today: lines ~73, 78, 82, 114, 119, 490, 502, 561, 573, 679, 681.

Suggested shape (adapt names to the file, do not change semantics):

```js
async function safeClose(handle) {
  try {
    await handle.close();
    return true;
  } catch (err) {
    return false;
  }
}

async function safeUnlink(filePath) {
  try {
    await fsPromises.unlink(filePath);
    return true;
  } catch (err) {
    return false;
  }
}
```

Use `safeClose` / `safeUnlink` at every corresponding site. For the directory-fsync catch and the two catches near line 679/681, keep the behavior (ignore the failure) but handle the error explicitly: name it and comment why it is safe to ignore, or route it through a tiny helper. No empty catch blocks may remain.

## Constraints

- Do **not** touch `src/tirion.js`, `src/sonar.js`, `src/scout.js`, any test, any fixture, `package.json`, or config files.
- Do not install anything, do not use the network, **do not commit**.
- Keep the public API and all error messages unchanged.

## Verify

- `node --test test/state.test.js` passes.
- `node --test test/` passes (49 tests today).
- `Select-String -Path src\*.js -Pattern 'catch\s*(\([^)]*\))?\s*\{\s*\}'` returns nothing.
- `git status --short` shows **only** `src/state.js` modified.

Report the exact test summary, the grep result, and `git status --short`. Stop there. Do not start M4 or touch scout.
