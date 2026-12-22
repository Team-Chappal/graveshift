#!/usr/bin/env node
import { runCli } from './cli.js';
import { redact } from './state.js';

runCli(['tui'])
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err) => {
    process.stderr.write(`Error: ${redact(err?.message || String(err))}\n`);
    process.exitCode = 1;
  });
