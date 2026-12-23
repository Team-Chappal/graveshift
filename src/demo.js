import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ShiftOrchestrator, TERMINAL_STATES } from './orchestrator.js';
import { buildReceipt } from './guard.js';
import { stripSilencer } from './autopsy.js';
import { buildReports } from './reporter.js';
import { loadConfig } from './config.js';
import { agentSay, toolCall } from './chat-log.js';

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      copyDir(s, d);
    } else if (entry.isFile()) {
      fs.copyFileSync(s, d);
    }
  }
}

function readJsonl(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const out = [];
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    try {
      out.push(JSON.parse(t));
    } catch {
      // ignore truncated line
    }
  }
  return out;
}

export async function runDemoWorker({
  targetDir,
  stateDir,
  runsDir,
  reportsDir,
  shiftId,
  worktreeRoot,
  stopAfterTicks = null,
  killHoldMs = 0,
  fresh = false,
  onEvent = null
}) {
  const config = loadConfig({
    overrides: {
      target: { dir: targetDir, baseBranch: 'main' },
      mode: 'demo',
      shift: { hours: 1, minHours: 1, heartbeatMinutes: 5, idPrefix: 'demo' }
    }
  });

  const makeWorktree = (itemId) => {
    const wtPath = path.join(worktreeRoot, itemId);
    if (!fs.existsSync(wtPath)) {
      copyDir(targetDir, wtPath);
    }
    return { path: wtPath, slug: `demo-${itemId}`, branch: `graveshift/${shiftId}/${itemId}` };
  };

  const orch = new ShiftOrchestrator({
    config,
    stateDir,
    runsDir,
    reportsDir,
    shiftId,
    mode: 'demo',
    fresh,
    onEvent,
    deps: {
      worktreeList: async () => {
        if (!fs.existsSync(worktreeRoot)) return { ok: true, worktrees: [] };
        const wts = fs.readdirSync(worktreeRoot, { withFileTypes: true })
          .filter((e) => e.isDirectory())
          .map((e) => ({
            slug: `demo-${e.name}`,
            branch: `graveshift/${shiftId}/${e.name}`,
            path: path.join(worktreeRoot, e.name)
          }));
        return { ok: true, worktrees: wts };
      },
      secretsScan: async () => ({ ok: true, findings: [], complete: true }),
      savings: async () => ({ ok: true, estimatedUsd: 0 }),
      autopsyItem: async ({ item, store, existingWorktree, skipStrip }) => {
        if (item.lane === 'A2') {
          if (store.getItem(item.id)?.status === 'QUEUED') {
            await store.transition(item.id, 'PARKED_NEEDS_USER', {
              step: 'demo.autopsy.sonar',
              patch: { reason: 'sonar_proof_unavailable' }
            });
            await store.addInboxEntry({
              itemId: item.id,
              reason: 'sonar_proof_unavailable',
              file: item.file,
              line: item.line,
              risk: item.risk || 'MEDIUM',
              snippetRedacted: item.raw || ''
            });
          }
          return { ok: true, status: 'PARKED_NEEDS_USER', reason: 'sonar_proof_unavailable', worktree: null };
        }

        await agentSay(store, {
          agent: 'Autopsy',
          itemId: item.id,
          text: `Reopening ${item.kind} on ${item.file}:${item.line} (lane ${item.lane}).`
        });
        const wtStarted = Date.now();
        const wt = existingWorktree?.path ? existingWorktree : makeWorktree(item.id);
        await toolCall(store, {
          agent: 'Autopsy',
          tool: 'worktree.clone',
          args: { itemId: item.id },
          ok: true,
          result: wt.path,
          durationMs: Date.now() - wtStarted,
          itemId: item.id
        });
        const filePath = path.join(wt.path, item.file);
        if (!skipStrip) {
          const orig = fs.readFileSync(filePath, 'utf8');
          const stripped = stripSilencer(orig, { line: item.line, kind: item.kind });
          fs.writeFileSync(filePath, stripped.text, 'utf8');
          await store.transition(item.id, 'STRIPPED', {
            step: 'demo.autopsy.strip',
            data: { worktree: wt.path, branch: wt.branch, mode: 'demo' },
            patch: { worktree: wt.path, branch: wt.branch }
          });
          if (killHoldMs > 0) {
            await new Promise((resolve) => setTimeout(resolve, killHoldMs));
          }
        }

        // Deterministic offline check
        let exitCode = 0;
        let summary = 'ok';
        if (item.lane === 'A') {
          const checkStarted = Date.now();
          const checkOut = execFileSync(process.execPath, [path.join(wt.path, 'scripts', 'check-lint.js'), filePath], {
            cwd: wt.path,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe']
          }).trim();
          summary = checkOut || 'lint passed';
          await toolCall(store, {
            agent: 'Autopsy',
            tool: `node scripts/check-lint.js ${item.file}`,
            args: { cwd: wt.path },
            ok: true,
            result: summary,
            durationMs: Date.now() - checkStarted,
            itemId: item.id
          });
        }
        return { ok: true, status: 'PROVEN_CLEAN', check: { cmd: 'demo check', exitCode, summary }, worktree: wt };
      },
      fixItem: async ({ item, worktree, store }) => {
        const wtPath = worktree?.path || path.join(worktreeRoot, item.id);
        const filePath = path.join(wtPath, item.file);
        const cur = store.getItem(item.id);
        if (cur && (cur.status === 'PROVEN_FAILING' || cur.status === 'STRIPPED')) {
          await store.transition(item.id, 'FIXING', {
            step: 'demo.surgeon.start',
            data: { mode: 'demo' }
          });
          if (killHoldMs > 0) {
            await new Promise((resolve) => setTimeout(resolve, killHoldMs));
          }
        }
        await agentSay(store, {
          agent: 'Tirion',
          itemId: item.id,
          text: 'Headless fix via demo / fixture-patch (offline fixture, no live model).'
        });
        const content = fs.readFileSync(filePath, 'utf8');
        const patched = content.replace(/\bvar\s+([A-Za-z0-9_]+)/g, 'const $1');
        fs.writeFileSync(filePath, patched, 'utf8');
        await toolCall(store, {
          agent: 'Tirion',
          tool: 'apply_patch',
          args: { file: item.file },
          ok: true,
          result: `Replaced var with const in ${item.file}`,
          durationMs: 2,
          itemId: item.id
        });
        await store.appendEvent('tirion.launch', {
          itemId: item.id,
          data: { sessionId: 'demo-fixture-0', profile: 'demo', model: 'fixture-patch', timeoutSec: 1, mode: 'demo' }
        });
        await store.appendEvent('tirion.call', {
          itemId: item.id,
          data: {
            sessionId: 'demo-fixture-0',
            profile: 'demo',
            model: 'fixture-patch',
            exitCode: 0,
            durationMs: 5,
            mode: 'demo',
            tools: [{ name: 'apply_patch' }],
            finalText: `Replaced var with const in ${item.file}. Check should now pass.`
          }
        });
        return {
          ok: true,
          status: 'FIXED_PENDING_GATE',
          sessionId: 'demo-fixture-0',
          lane: { profile: 'demo', model: 'fixture-patch' },
          exitCode: 0,
          durationMs: 5
        };
      },
      gateItem: async ({ item, worktree, store, tirionResult }) => {
        await agentSay(store, {
          agent: 'Gate',
          itemId: item.id,
          text: 'Secrets, anti-cheat, and the original check before opening a PR.'
        });
        const wtPath = worktree?.path || path.join(worktreeRoot, item.id);
        const filePath = path.join(wtPath, item.file);
        await toolCall(store, {
          agent: 'Gate',
          tool: 'tirion secrets',
          args: { cwd: wtPath },
          ok: true,
          result: '0 findings vs baseline',
          durationMs: 1,
          itemId: item.id
        });
        let checkExit = 0;
        const gateCheckStarted = Date.now();
        try {
          execFileSync(process.execPath, [path.join(wtPath, 'scripts', 'check-lint.js'), filePath], {
            cwd: wtPath,
            stdio: 'ignore'
          });
        } catch {
          checkExit = 1;
        }
        await toolCall(store, {
          agent: 'Gate',
          tool: `node scripts/check-lint.js ${item.file}`,
          args: { cwd: wtPath },
          ok: checkExit === 0,
          result: checkExit === 0 ? 'exit 0' : 'exit 1',
          durationMs: Date.now() - gateCheckStarted,
          itemId: item.id
        });
        if (checkExit !== 0) {
          await store.transition(item.id, 'RESTORED_NEEDS_USER', { patch: { reason: 'tirion_failed' } });
          return { ok: false, status: 'RESTORED_NEEDS_USER' };
        }
        const receipt = buildReceipt({
          item,
          shiftId,
          targetSha: 'demo-offline',
          before: { file: item.file, line: item.line, silencer: item.raw, check: { cmd: 'node scripts/check-lint.js', exitCode: 1 } },
          after: { diffStat: '1 file changed, 1 insertion(+), 1 deletion(-)', check: { cmd: 'node scripts/check-lint.js', exitCode: 0 } },
          tirion: { sessionId: tirionResult?.sessionId || 'demo-fixture-0', profile: 'demo', model: 'fixture-patch', exitCode: 0, durationMs: 5 },
          sonar: { gate: 'NOT_AVAILABLE', url: null },
          guard: { secrets: 'clean', antiCheat: 'pass', protectedPaths: 'pass' }
        });
        await store.writeReceipt(receipt);
        await store.transition(item.id, 'GATED', { data: { receiptSha256: receipt.receiptSha256, mode: 'demo' } });
        await store.transition(item.id, 'PR_OPENED', {
          step: 'demo.pr_skipped',
          data: { mode: 'demo', note: 'offline fixture — no GitHub PR opened' },
          patch: { pr: { number: null, url: null } }
        });
        await toolCall(store, {
          agent: 'Gate',
          tool: 'gh pr create --draft',
          args: { itemId: item.id },
          ok: true,
          result: 'offline fixture — PR skipped, receipt saved',
          durationMs: 1,
          itemId: item.id
        });
        return { ok: true, status: 'PR_OPENED', receipt };
      }
    }
  });

  // Override autopsyItem check failure handling cleanly so failing.js triggers PROVEN_FAILING
  const origAutopsy = orch.deps.autopsyItem;
  orch.deps.autopsyItem = async (args) => {
    try {
      const res = await origAutopsy(args);
      if (res.status === 'PROVEN_CLEAN' && args.store.getItem(args.item.id)?.status === 'STRIPPED') {
        await args.store.transition(args.item.id, 'PROVEN_CLEAN', {
          step: 'demo.autopsy.check',
          patch: { check: res.check }
        });
      }
      return res;
    } catch (err) {
      const wt = args.existingWorktree?.path ? args.existingWorktree : makeWorktree(args.item.id);
      const stderr = String(err.stderr || err.message || 'lint failed').trim();
      const checkInfo = { cmd: `node scripts/check-lint.js ${args.item.file}`, exitCode: 1, summary: stderr, stderr };
      await toolCall(args.store, {
        agent: 'Autopsy',
        tool: checkInfo.cmd,
        args: { cwd: wt.path },
        ok: false,
        result: stderr,
        itemId: args.item.id
      });
      if (args.store.getItem(args.item.id)?.status === 'STRIPPED') {
        await args.store.transition(args.item.id, 'PROVEN_FAILING', {
          step: 'demo.autopsy.check',
          patch: { check: checkInfo, worktree: wt.path, branch: wt.branch }
        });
      }
      return { ok: true, status: 'PROVEN_FAILING', check: checkInfo, worktree: wt };
    }
  };

  if (stopAfterTicks !== null) {
    await orch.open();
    await orch.reconcile();
    if (orch.store.listItems().length === 0) await orch.discover();
    for (let i = 0; i < stopAfterTicks; i++) {
      await orch.tick();
    }
    return { interrupted: true, shiftId, state: orch.store.state };
  }

  const runRes = await orch.run({
    skipDiscover: !fresh && fs.existsSync(path.join(stateDir, 'shift-state.json')),
    buildReport: false
  });
  return { interrupted: false, shiftId, runRes, state: orch.store.state };
}

function runWorkerSubprocess(payload) {
  const selfPath = fileURLToPath(import.meta.url);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [selfPath, '--worker'], {
      env: { ...process.env, GRAVESHIFT_DEMO_PAYLOAD: JSON.stringify(payload), GRAVESHIFT_MODE: 'demo' },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', reject);
    child.on('close', (code, signal) => resolve({ code, signal, stderr }));
  });
}

export async function runDemoResume({
  cwd = process.cwd(),
  demoDir = path.resolve(cwd, 'demo-target'),
  reportsDir = path.resolve(cwd, 'reports'),
  runsDir = path.resolve(cwd, 'runs'),
  keepTemp = false
} = {}) {
  if (!fs.existsSync(path.join(demoDir, 'package.json'))) {
    throw new Error(`demo-target fixture missing at ${demoDir}`);
  }

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'graveshift-demo-'));
  const targetCopy = path.join(tmpRoot, 'target');
  const stateDir = path.join(tmpRoot, 'state');
  const worktreeRoot = path.join(tmpRoot, 'worktrees');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const shiftId = `demo-${stamp}`;

  try {
    copyDir(demoDir, targetCopy);

    // Phase 1: run 2 ticks in child process and hard-exit to simulate crash
    const phase1 = await runWorkerSubprocess({
      targetDir: targetCopy,
      stateDir,
      runsDir,
      reportsDir,
      shiftId,
      worktreeRoot,
      stopAfterTicks: 2,
      fresh: true
    });
    if (phase1.code !== 0) {
      throw new Error(`Demo phase 1 failed (exit ${phase1.code}): ${phase1.stderr}`);
    }

    const midState = JSON.parse(fs.readFileSync(path.join(stateDir, 'shift-state.json'), 'utf8'));
    const terminalBefore = Object.values(midState.items)
      .filter((i) => TERMINAL_STATES.has(i.status))
      .map((i) => ({ id: i.id, status: i.status, updatedAt: i.updatedAt }));
    const pendingBefore = Object.values(midState.items)
      .filter((i) => !TERMINAL_STATES.has(i.status))
      .map((i) => ({ id: i.id, status: i.status }));

    // Phase 2: resume in a brand-new child process
    const phase2 = await runWorkerSubprocess({
      targetDir: targetCopy,
      stateDir,
      runsDir,
      reportsDir,
      shiftId,
      worktreeRoot,
      stopAfterTicks: null,
      fresh: false
    });
    if (phase2.code !== 0) {
      throw new Error(`Demo phase 2 failed (exit ${phase2.code}): ${phase2.stderr}`);
    }

    const finalState = JSON.parse(fs.readFileSync(path.join(stateDir, 'shift-state.json'), 'utf8'));
    const events = readJsonl(path.join(runsDir, `${shiftId}.jsonl`));

    // Verify all 4 pull-the-plug assertions
    const terminalUntouched = terminalBefore.every((t) => {
      const after = finalState.items[t.id];
      return after && after.status === t.status && after.updatedAt === t.updatedAt;
    });
    const resumeEventSeen = events.some((e) => e.event === 'shift.resume');
    const allTerminalAfter = Object.values(finalState.items).every((i) => TERMINAL_STATES.has(i.status));
    const transitionCounts = new Map();
    for (const ev of events) {
      if (ev.event === 'item.transition' && ev.itemId && ev.to) {
        const key = `${ev.itemId}:${ev.to}`;
        transitionCounts.set(key, (transitionCounts.get(key) || 0) + 1);
      }
    }
    const zeroRepeatedWork = Array.from(transitionCounts.values()).every((count) => count === 1);

    // Emit dedicated demo report files so live reports are never overwritten
    const demoReport = await buildReports({
      stateDir,
      runsDir,
      reportsDir: path.join(reportsDir, 'demo'),
      shiftId,
      mode: 'demo',
      title: 'Grave Shift — Offline Pull-the-Plug Demo Report'
    });

    const assertions = {
      terminalUntouched,
      resumeEventSeen,
      allTerminalAfter,
      zeroRepeatedWork
    };
    const ok = Object.values(assertions).every(Boolean);

    return {
      ok,
      mode: 'demo',
      shiftId,
      terminalBeforeCount: terminalBefore.length,
      pendingBeforeCount: pendingBefore.length,
      totalItems: Object.keys(finalState.items).length,
      counters: finalState.counters,
      assertions,
      eventsPath: path.join(runsDir, `${shiftId}.jsonl`),
      htmlReport: demoReport.htmlPath,
      mdReport: demoReport.mdPath
    };
  } finally {
    if (!keepTemp) {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  }
}

function spawnWorkerSubprocess(payload) {
  const selfPath = fileURLToPath(import.meta.url);
  return spawn(process.execPath, [selfPath, '--worker'], {
    env: { ...process.env, GRAVESHIFT_DEMO_PAYLOAD: JSON.stringify(payload), GRAVESHIFT_MODE: 'demo' },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });
}

function hardKillProcess(child) {
  if (!child || !child.pid) return 'none';
  if (process.platform === 'win32') {
    const taskkillExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
    try {
      execFileSync(taskkillExe, ['/PID', String(child.pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore'
      });
      return 'taskkill /T /F';
    } catch {
      try { child.kill('SIGKILL'); } catch {}
      return 'SIGKILL';
    }
  }
  try { child.kill('SIGKILL'); } catch {}
  return 'SIGKILL';
}

export async function runDemoKill({
  cwd = process.cwd(),
  demoDir = path.resolve(cwd, 'demo-target'),
  reportsDir = path.resolve(cwd, 'reports'),
  runsDir = path.resolve(cwd, 'runs'),
  keepTemp = false,
  killTimeoutMs = 15000
} = {}) {
  if (!fs.existsSync(path.join(demoDir, 'package.json'))) {
    throw new Error(`demo-target fixture missing at ${demoDir}`);
  }

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'graveshift-demokill-'));
  const targetCopy = path.join(tmpRoot, 'target');
  const stateDir = path.join(tmpRoot, 'state');
  const worktreeRoot = path.join(tmpRoot, 'worktrees');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const shiftId = `demo-kill-${stamp}`;
  const statePath = path.join(stateDir, 'shift-state.json');

  try {
    copyDir(demoDir, targetCopy);

    // Phase 1: spawn real worker, wait until an item is STRIPPED or FIXING, then hard-kill it
    const worker1 = spawnWorkerSubprocess({
      targetDir: targetCopy,
      stateDir,
      runsDir,
      reportsDir,
      shiftId,
      worktreeRoot,
      stopAfterTicks: null,
      killHoldMs: 5000,
      fresh: true
    });
    let stderr1 = '';
    worker1.stderr.on('data', (d) => { stderr1 += d.toString(); });
    const worker1Done = new Promise((resolve) => {
      worker1.on('close', (code, signal) => resolve({ code, signal }));
    });

    const deadline = Date.now() + killTimeoutMs;
    let inFlightSnapshot = [];
    let midState = null;
    while (Date.now() < deadline) {
      if (worker1.exitCode !== null) break;
      if (fs.existsSync(statePath)) {
        try {
          const st = JSON.parse(fs.readFileSync(statePath, 'utf8'));
          const active = Object.values(st.items || {}).filter((i) => i.status === 'STRIPPED' || i.status === 'FIXING');
          if (active.length > 0) {
            midState = st;
            inFlightSnapshot = active.map((i) => ({ id: i.id, status: i.status }));
            break;
          }
        } catch {
          // mid-write race — keep polling
        }
      }
      await new Promise((r) => setTimeout(r, 40));
    }

    if (!midState || inFlightSnapshot.length === 0) {
      hardKillProcess(worker1);
      await worker1Done;
      throw new Error(`demo:kill never observed a STRIPPED or FIXING item before timeout. stderr: ${stderr1}`);
    }

    const killMethod = hardKillProcess(worker1);
    const killResult = await worker1Done;
    const killedPid = worker1.pid;

    const terminalBefore = Object.values(midState.items)
      .filter((i) => TERMINAL_STATES.has(i.status))
      .map((i) => ({ id: i.id, status: i.status, updatedAt: i.updatedAt }));

    // Phase 2: resume in a brand-new process (no hold)
    const phase2 = await runWorkerSubprocess({
      targetDir: targetCopy,
      stateDir,
      runsDir,
      reportsDir,
      shiftId,
      worktreeRoot,
      stopAfterTicks: null,
      killHoldMs: 0,
      fresh: false
    });
    if (phase2.code !== 0) {
      throw new Error(`demo:kill resume failed (exit ${phase2.code}): ${phase2.stderr}`);
    }

    const finalState = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    const events = readJsonl(path.join(runsDir, `${shiftId}.jsonl`));

    const killedWithHardKill = killResult.signal === 'SIGKILL' || (killResult.code !== null && killResult.code !== 0);
    const terminalUntouched = terminalBefore.every((t) => {
      const after = finalState.items[t.id];
      return after && after.status === t.status && after.updatedAt === t.updatedAt;
    });
    const resumeEventSeen = events.some((e) => e.event === 'shift.resume');
    const inFlightContinued = inFlightSnapshot.every((inf) => {
      const after = finalState.items[inf.id];
      return after && TERMINAL_STATES.has(after.status);
    });
    const allTerminalAfter = Object.values(finalState.items).every((i) => TERMINAL_STATES.has(i.status));
    const transitionCounts = new Map();
    for (const ev of events) {
      if (ev.event === 'item.transition' && ev.itemId && ev.to) {
        const key = `${ev.itemId}:${ev.to}`;
        transitionCounts.set(key, (transitionCounts.get(key) || 0) + 1);
      }
    }
    const zeroRepeatedWork = Array.from(transitionCounts.values()).every((count) => count === 1);

    const demoReport = await buildReports({
      stateDir,
      runsDir,
      reportsDir: path.join(reportsDir, 'demo-kill'),
      shiftId,
      mode: 'demo',
      title: 'Grave Shift — Real SIGKILL Pull-the-Plug Report'
    });

    const assertions = {
      killedWithHardKill,
      terminalUntouched,
      resumeEventSeen,
      inFlightContinued,
      allTerminalAfter,
      zeroRepeatedWork
    };
    const ok = Object.values(assertions).every(Boolean);

    return {
      ok,
      mode: 'demo-kill',
      shiftId,
      killedPid,
      killMethod,
      killExitCode: killResult.code,
      killSignal: killResult.signal,
      inFlightBefore: inFlightSnapshot,
      terminalBeforeCount: terminalBefore.length,
      pendingBeforeCount: Object.values(midState.items).filter((i) => !TERMINAL_STATES.has(i.status)).length,
      totalItems: Object.keys(finalState.items).length,
      counters: finalState.counters,
      assertions,
      eventsPath: path.join(runsDir, `${shiftId}.jsonl`),
      htmlReport: demoReport.htmlPath,
      mdReport: demoReport.mdPath
    };
  } finally {
    if (!keepTemp) {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  }
}

const isWorker = process.argv.includes('--worker') && process.env.GRAVESHIFT_DEMO_PAYLOAD;
if (isWorker) {
  const payload = JSON.parse(process.env.GRAVESHIFT_DEMO_PAYLOAD);
  runDemoWorker(payload).then(() => process.exit(0)).catch((err) => {
    process.stderr.write(String(err?.stack || err) + '\n');
    process.exit(1);
  });
}
