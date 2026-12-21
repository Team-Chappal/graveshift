import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { ShiftOrchestrator } from './orchestrator.js';
import { buildReports } from './reporter.js';
import { redact } from './state.js';

export function parseArgs(argv = []) {
  const args = Array.isArray(argv) ? [...argv] : [];
  const command = args.shift() || 'help';
  const flags = {};

  while (args.length > 0) {
    const token = args.shift();
    if (!token.startsWith('--')) continue;
    const eqIdx = token.indexOf('=');
    if (eqIdx !== -1) {
      flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
      continue;
    }
    const key = token.slice(2);
    const next = args[0];
    if (next !== undefined && !next.startsWith('--')) {
      flags[key] = args.shift();
    } else {
      flags[key] = true;
    }
  }

  return { command, flags };
}

function readJsonIfExists(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function readOpenInboxCount(stateDir) {
  const inboxPath = path.join(stateDir, 'approval-inbox.jsonl');
  if (!fs.existsSync(inboxPath)) return 0;
  let open = 0;
  for (const line of fs.readFileSync(inboxPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      if (JSON.parse(trimmed).status === 'OPEN') open++;
    } catch {
      // ignore truncated line
    }
  }
  return open;
}

function printHelp(stdout) {
  stdout([
    'Grave Shift — Green gates that lie.',
    '',
    'Usage:',
    '  node src/cli.js start [--target <dir>] [--hours <n>] [--shift-id <id>] [--mode live|demo] [--max-ticks <n>]',
    '  node src/cli.js resume [--shift-id <id>] [--state-dir <dir>] [--runs-dir <dir>]',
    '  node src/cli.js status [--json] [--state-dir <dir>]',
    '  node src/cli.js report [--shift-id <id>] [--state-dir <dir>] [--runs-dir <dir>] [--reports-dir <dir>]',
    '  node src/cli.js demo:resume',
    ''
  ].join('\n'));
}

export async function runCli(argv = process.argv.slice(2), io = {}) {
  const stdout = io.stdout || ((msg) => process.stdout.write(msg + '\n'));
  const stderr = io.stderr || ((msg) => process.stderr.write(msg + '\n'));
  const cwd = io.cwd || process.cwd();

  const { command, flags } = parseArgs(argv);
  const stateDir = flags['state-dir'] ? path.resolve(cwd, String(flags['state-dir'])) : path.resolve(cwd, 'state');
  const runsDir = flags['runs-dir'] ? path.resolve(cwd, String(flags['runs-dir'])) : path.resolve(cwd, 'runs');
  const reportsDir = flags['reports-dir'] ? path.resolve(cwd, String(flags['reports-dir'])) : path.resolve(cwd, 'reports');

  try {
    if (command === 'help' || command === '--help' || command === '-h') {
      printHelp(stdout);
      return 0;
    }

    if (command === 'status') {
      const state = readJsonIfExists(path.join(stateDir, 'shift-state.json'));
      const quota = readJsonIfExists(path.join(stateDir, 'quota.json'));
      if (!state) {
        const empty = { ok: false, phase: 'NO_SHIFT', message: `No shift state at ${path.join(stateDir, 'shift-state.json')}` };
        if (flags.json) stdout(JSON.stringify(empty));
        else stdout(empty.message);
        return 2;
      }
      const openInbox = readOpenInboxCount(stateDir);
      const summary = {
        ok: true,
        shiftId: state.shiftId,
        mode: state.mode || 'live',
        phase: state.phase,
        startedAt: state.startedAt,
        updatedAt: state.updatedAt,
        endedAt: state.endedAt,
        target: state.target,
        counters: state.counters,
        budget: state.budget,
        openInbox,
        quotaLanes: quota?.lanes || {}
      };
      if (flags.json) {
        stdout(JSON.stringify(summary, null, 2));
      } else {
        stdout([
          `Shift: ${summary.shiftId} (${summary.mode}) — ${summary.phase}`,
          `Target: ${summary.target?.repo || summary.target?.dir || 'n/a'}`,
          `Counters: queued=${summary.counters?.queued ?? 0} autopsied=${summary.counters?.autopsied ?? 0} deadRemoved=${summary.counters?.deadRemoved ?? 0} fixed=${summary.counters?.fixed ?? 0} prs=${summary.counters?.prs ?? 0} parked=${summary.counters?.parked ?? 0} deadLetter=${summary.counters?.deadLetter ?? 0}`,
          `Budget: $${Number(summary.budget?.spentUsd ?? 0).toFixed(4)} / $${Number(summary.budget?.maxUsd ?? 0.05).toFixed(4)}`,
          `Open inbox: ${summary.openInbox}`
        ].join('\n'));
      }
      return 0;
    }

    if (command === 'report') {
      const res = await buildReports({
        stateDir,
        runsDir,
        reportsDir,
        shiftId: typeof flags['shift-id'] === 'string' ? flags['shift-id'] : null
      });
      stdout(`Generated:\n  HTML: ${res.htmlPath}\n  MD:   ${res.mdPath}`);
      return 0;
    }

    if (command === 'start' || command === 'resume') {
      const existingState = command === 'resume' ? readJsonIfExists(path.join(stateDir, 'shift-state.json')) : null;
      if (command === 'resume' && !existingState && !flags['shift-id']) {
        stderr('No existing shift state found to resume.');
        return 2;
      }

      const overrides = {};
      if (typeof flags.target === 'string') overrides.target = { dir: flags.target };
      if (typeof flags.mode === 'string') overrides.mode = flags.mode;
      if (flags.hours !== undefined) overrides.shift = { hours: Number(flags.hours) };

      const config = loadConfig({ cwd, overrides });
      const shiftId = typeof flags['shift-id'] === 'string'
        ? flags['shift-id']
        : (existingState?.shiftId || null);

      const orchestrator = new ShiftOrchestrator({
        config,
        stateDir,
        runsDir,
        reportsDir,
        shiftId,
        mode: config.mode,
        fresh: command === 'start' && !flags.keep
      });

      const controller = new AbortController();
      const onSig = () => controller.abort();
      process.once('SIGINT', onSig);
      process.once('SIGTERM', onSig);

      try {
        const maxTicks = flags['max-ticks'] !== undefined ? Number(flags['max-ticks']) : Infinity;
        const result = await orchestrator.run({ maxTicks, signal: controller.signal });
        stdout(`Shift ${orchestrator.shiftId} ended: ${result.reason} (${result.ticks} tick(s))`);
        return 0;
      } finally {
        process.removeListener('SIGINT', onSig);
        process.removeListener('SIGTERM', onSig);
      }
    }

    if (command === 'demo:resume') {
      const demoDir = path.resolve(cwd, 'demo-target');
      const hasFixture = fs.existsSync(path.join(demoDir, 'package.json'));
      if (!hasFixture) {
        stderr('demo-target/ fixture is not initialized yet (scheduled for M9).');
        return 2;
      }
      stdout('demo-target/ detected. Use `node src/cli.js start --mode demo --target demo-target` to run.');
      return 0;
    }

    stderr(`Unknown command: ${command}`);
    printHelp(stderr);
    return 2;
  } catch (err) {
    stderr(`Error: ${redact(err?.message || String(err))}`);
    return 1;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  runCli().then((code) => {
    process.exitCode = code;
  });
}
