#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDotEnv } from './env.js';
import { loadConfig } from './config.js';
import { runDoctor } from './doctor.js';
import { scout } from './scout.js';
import { ShiftOrchestrator } from './orchestrator.js';
import { buildReports } from './reporter.js';
import { runDemoResume } from './demo.js';
import { startMcpServer } from './mcp.js';
import { startUiServer, openBrowserUrl } from './ui.js';
import { redact } from './state.js';

export function parseArgs(argv = []) {
  const args = Array.isArray(argv) ? [...argv] : [];
  const command = args.shift() || 'help';
  const flags = {};
  const positionals = [];

  while (args.length > 0) {
    const token = args.shift();
    if (!token.startsWith('--')) {
      positionals.push(token);
      continue;
    }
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

  return { command, flags, positionals };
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
    'Simple commands:',
    '  graveshift scan [dir] [--json]               Instant $0 silencer audit (no API key needed)',
    '  graveshift doctor [--target <dir>] [--json]  Check Node, Git, Tirion, gh, and key names',
    '  graveshift init [--target <dir>] [--force]   Create starter graveshift.config.local.json',
    '  graveshift demo:resume [--json]              Offline zero-token pull-the-plug demo (M9)',
    '  graveshift ui [--port 4319] [--open]         Launch local live dashboard (127.0.0.1)',
    '  graveshift mcp                               Start stdio MCP server for AI coding tools',
    '',
    'Shift lifecycle:',
    '  graveshift start [--target <dir>] [--hours <n>] [--mode live|demo] [--max-ticks <n>]',
    '  graveshift resume [--shift-id <id>] [--state-dir <dir>] [--runs-dir <dir>]',
    '  graveshift status [--json] [--state-dir <dir>]',
    '  graveshift report [--open] [--shift-id <id>] [--state-dir <dir>] [--runs-dir <dir>] [--reports-dir <dir>]',
    ''
  ].join('\n'));
}

export async function runCli(argv = process.argv.slice(2), io = {}) {
  const stdout = io.stdout || ((msg) => process.stdout.write(msg + '\n'));
  const stderr = io.stderr || ((msg) => process.stderr.write(msg + '\n'));
  const cwd = io.cwd || process.cwd();

  if (!io.skipDotEnv) {
    loadDotEnv({ cwd });
  }

  const { command, flags, positionals } = parseArgs(argv);
  const stateDir = flags['state-dir'] ? path.resolve(cwd, String(flags['state-dir'])) : path.resolve(cwd, 'state');
  const runsDir = flags['runs-dir'] ? path.resolve(cwd, String(flags['runs-dir'])) : path.resolve(cwd, 'runs');
  const reportsDir = flags['reports-dir'] ? path.resolve(cwd, String(flags['reports-dir'])) : path.resolve(cwd, 'reports');

  try {
    if (command === 'help' || command === '--help' || command === '-h') {
      printHelp(stdout);
      return 0;
    }

    if (command === 'init') {
      const localPath = path.join(cwd, 'graveshift.config.local.json');
      if (fs.existsSync(localPath) && !flags.force) {
        stderr(`Already exists: ${localPath} (pass --force to overwrite)`);
        return 2;
      }
      const targetDir = typeof flags.target === 'string' ? flags.target : (positionals[0] || '../my-target-repo');
      const starter = {
        target: { dir: targetDir, baseBranch: typeof flags.branch === 'string' ? flags.branch : 'main' },
        limits: { maxDraftPrs: 10 },
        report: { title: 'Grave Shift — Morning Report' }
      };
      fs.writeFileSync(localPath, JSON.stringify(starter, null, 2) + '\n', 'utf8');
      stdout(`Created ${localPath}\nNext steps:\n  1. graveshift scan ${targetDir}\n  2. graveshift doctor --target ${targetDir}\n  3. graveshift start --target ${targetDir}`);
      return 0;
    }

    if (command === 'doctor') {
      const targetDir = typeof flags.target === 'string' ? flags.target : (positionals[0] || null);
      const res = runDoctor({ cwd, targetDir });
      if (flags.json) {
        stdout(JSON.stringify(res, null, 2));
      } else {
        stdout(`Grave Shift Doctor (${res.platform})`);
        for (const c of res.checks) {
          const mark = c.ok ? '[OK]' : (c.required ? '[FAIL]' : '[WARN]');
          stdout(`  ${mark} ${c.name}: ${c.detail}${c.hint ? `  (${c.hint})` : ''}`);
        }
        stdout(`\nReady for live shift: ${res.readyForLive ? 'YES' : 'NO'} · Ready for offline demo: ${res.readyForDemo ? 'YES' : 'NO'}`);
      }
      return res.ok ? 0 : 1;
    }

    if (command === 'scan') {
      const rawTarget = typeof flags.target === 'string' ? flags.target : (positionals[0] || '.');
      const targetDir = path.resolve(cwd, rawTarget);
      const res = await scout({ targetDir, includeSonar: false });
      if (flags.json) {
        stdout(JSON.stringify(redact({
          ok: true,
          targetDir: res.targetDir,
          scannedFiles: res.scannedFiles,
          stats: res.stats,
          envNames: res.envNames,
          items: res.items,
          keptJustifiedCount: res.keptJustified.length
        }), null, 2));
      } else {
        stdout([
          `Grave Shift $0 Scan — ${res.targetDir}`,
          `Scanned ${res.scannedFiles} file(s) · Found ${res.stats.totalFindings} silencer(s): ${res.stats.queued} to autopsy, ${res.stats.keptJustified} kept justified`,
          `By lane: A=${res.stats.byLane.A} A2(NOSONAR)=${res.stats.byLane.A2} B=${res.stats.byLane.B} C=${res.stats.byLane.C}`,
          `By risk: HIGH=${res.stats.byRisk.HIGH} MEDIUM=${res.stats.byRisk.MEDIUM} LOW=${res.stats.byRisk.LOW}`,
          res.envNames.length > 0 ? `Env names referenced (values never read): ${res.envNames.join(', ')}` : 'Env names referenced: none'
        ].join('\n'));
        if (res.items.length > 0) {
          stdout('\nTop items:');
          for (const item of res.items.slice(0, 15)) {
            stdout(`  [${item.risk}] (${item.lane}) ${item.kind} — ${item.file}:${item.line}`);
          }
          if (res.items.length > 15) {
            stdout(`  ...and ${res.items.length - 15} more (pass --json for full list)`);
          }
        }
      }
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
      if (flags.open) {
        openBrowserUrl(res.htmlPath);
      }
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
      const res = await runDemoResume({ cwd, runsDir, reportsDir });
      if (flags.json) {
        stdout(JSON.stringify(res, null, 2));
      } else {
        stdout([
          `Grave Shift Offline Pull-the-Plug Demo — ${res.ok ? 'PASS' : 'FAIL'}`,
          `  Shift ID: ${res.shiftId} (mode: demo, zero API tokens)`,
          `  Items: ${res.totalItems} total (${res.terminalBeforeCount} terminal before kill, ${res.pendingBeforeCount} resumed after restart)`,
          `  Assertions: terminalUntouched=${res.assertions.terminalUntouched} resumeEventSeen=${res.assertions.resumeEventSeen} allTerminalAfter=${res.assertions.allTerminalAfter} zeroRepeatedWork=${res.assertions.zeroRepeatedWork}`,
          `  Event log: ${res.eventsPath}`,
          `  Demo report: ${res.htmlReport}`
        ].join('\n'));
      }
      return res.ok ? 0 : 1;
    }

    if (command === 'mcp') {
      startMcpServer({ cwd, stateDir, runsDir, reportsDir });
      return 0;
    }

    if (command === 'ui') {
      const port = flags.port !== undefined ? Number(flags.port) : 4319;
      const srv = await startUiServer({
        cwd,
        stateDir,
        runsDir,
        reportsDir,
        port: Number.isInteger(port) && port >= 0 ? port : 4319,
        open: Boolean(flags.open)
      });
      stdout(`Grave Shift UI running at ${srv.url} (127.0.0.1 only). Press Ctrl+C to stop.`);
      await new Promise((resolve) => {
        const stop = () => srv.close().then(resolve);
        process.once('SIGINT', stop);
        process.once('SIGTERM', stop);
      });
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
