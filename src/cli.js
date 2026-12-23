#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { graveshiftHome, loadDotEnv } from './env.js';
import { loadConfig } from './config.js';
import { runDoctor, runDoctorLive } from './doctor.js';
import { scout } from './scout.js';
import { ShiftOrchestrator } from './orchestrator.js';
import { buildReports } from './reporter.js';
import { runDemoResume, runDemoKill } from './demo.js';
import { startMcpServer } from './mcp.js';
import { startUiServer, openBrowserUrl } from './ui.js';
import {
  createPalette,
  renderHelpVisual,
  renderScanVisual,
  renderDoctorVisual,
  renderStatusVisual,
  renderDemoVisual
} from './ui-cli.js';
import { isInteractive, runTui } from './tui.js';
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

function printHelp(stdout, palette) {
  stdout(renderHelpVisual(palette));
}

export async function runCli(argv = process.argv.slice(2), io = {}) {
  const stdout = io.stdout || ((msg) => process.stdout.write(msg + '\n'));
  const stderr = io.stderr || ((msg) => process.stderr.write(msg + '\n'));
  const cwd = io.cwd || process.cwd();

  if (!io.skipDotEnv) {
    loadDotEnv({ cwd });
    const home = graveshiftHome();
    if (path.resolve(home) !== path.resolve(cwd)) {
      loadDotEnv({ cwd: home });
    }
  }

  const { command, flags, positionals } = parseArgs(argv);
  const palette = createPalette(flags['no-color'] ? false : undefined);
  const stateDir = flags['state-dir'] ? path.resolve(cwd, String(flags['state-dir'])) : path.resolve(cwd, 'state');
  const runsDir = flags['runs-dir'] ? path.resolve(cwd, String(flags['runs-dir'])) : path.resolve(cwd, 'runs');
  const reportsDir = flags['reports-dir'] ? path.resolve(cwd, String(flags['reports-dir'])) : path.resolve(cwd, 'reports');

  const launchTui = command === 'tui' || command === 'menu' || argv.length === 0;
  if (launchTui) {
    return runTui({
      ...io,
      stdout,
      palette,
      cwd,
      stateDir,
      runsDir,
      reportsDir,
      dispatch: (nextArgv, extra = {}) => runCli(nextArgv, { ...io, stdout, stderr, cwd, skipDotEnv: true, ...extra })
    });
  }

  try {
    if (command === 'help' || command === '--help' || command === '-h') {
      printHelp(stdout, palette);
      return 0;
    }

    if (command === 'init') {
      const localPath = path.join(cwd, 'graveshift.config.local.json');
      if (fs.existsSync(localPath) && !flags.force) {
        stderr(`Already exists: ${localPath} (pass --force to overwrite)`);
        return 2;
      }
      const targetDir = typeof flags.target === 'string' ? flags.target : (positionals[0] || '.');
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
      const targetDir = typeof flags.target === 'string' ? flags.target : (positionals[0] || '.');
      const isLive = Boolean(flags.live);
      let res;
      if (isLive) {
        let cfg = null;
        try {
          cfg = loadConfig({ cwd, overrides: { target: { dir: targetDir } } });
        } catch {
          cfg = null;
        }
        res = await runDoctorLive({
          cwd,
          targetDir,
          config: cfg,
          requireSonar: flags['require-sonar'] ? true : null
        });
      } else {
        res = runDoctor({ cwd, targetDir });
      }
      if (flags.json) {
        stdout(JSON.stringify(res, null, 2));
      } else {
        stdout(renderDoctorVisual(res, palette));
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
        stdout(renderScanVisual(res, palette));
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
        stdout(renderStatusVisual(summary, palette));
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
      if (res.discord?.ok) stdout('Discord: posted');
      else if (res.discord?.skipped) stdout(`Discord: skipped (${res.discord.reason})`);
      else if (res.discord) stdout(`Discord: failed (${res.discord.status || res.discord.error || 'unknown'})`);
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
      if (command === 'start' && config.mode === 'live' && !flags['skip-doctor']) {
        const doctorFn = typeof io.runDoctorLiveImpl === 'function' ? io.runDoctorLiveImpl : runDoctorLive;
        const preflight = await doctorFn({
          cwd,
          targetDir: config.target.dir,
          config
        });
        if (!preflight || !preflight.ok) {
          if (flags.json) {
            stdout(JSON.stringify({ ok: false, reason: 'doctor_live_failed', preflight }, null, 2));
          } else {
            stderr('Refusing to start live shift: doctor --live failed.');
            if (preflight?.checks) {
              stderr(renderDoctorVisual(preflight, palette));
            }
          }
          return 1;
        }
      }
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
        fresh: command === 'start' && !flags.keep,
        onEvent: typeof io.onEvent === 'function' ? io.onEvent : null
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
        stdout(renderDemoVisual(res, palette));
      }
      return res.ok ? 0 : 1;
    }

    if (command === 'demo:kill') {
      const res = await runDemoKill({ cwd, runsDir, reportsDir });
      if (flags.json) {
        stdout(JSON.stringify(res, null, 2));
      } else {
        stdout(renderDemoVisual(res, palette));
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
    printHelp(stderr, palette);
    return 2;
  } catch (err) {
    stderr(`Error: ${redact(err?.message || String(err))}`);
    return 1;
  }
}

function isMainModule() {
  const argv1 = process.argv[1];
  if (!argv1) return false;
  try {
    return fs.realpathSync(argv1) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(argv1) === path.resolve(fileURLToPath(import.meta.url));
  }
}

if (isMainModule()) {
  runCli()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      process.stderr.write(`Error: ${redact(err?.message || String(err))}\n`);
      process.exitCode = 1;
    });
}
