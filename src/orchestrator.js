import fs from 'node:fs';
import path from 'node:path';
import { ShiftStore, redact } from './state.js';
import { scout as defaultScout } from './scout.js';
import { autopsyItem as defaultAutopsyItem, runCommand as defaultRunCommand } from './autopsy.js';
import { fixItem as defaultFixItem } from './surgeon.js';
import { gateItem as defaultGateItem, matchesProtectedPath, verifyReceipt } from './guard.js';
import { worktreeList as defaultWorktreeList, secretsScan as defaultSecretsScan, savings as defaultSavings } from './tirion.js';
import { createSonarClient } from './sonar.js';
import { buildReports as defaultBuildReports } from './reporter.js';
import { agentSay, toolCall } from './chat-log.js';

export class OrchestratorError extends Error {
  constructor(message) {
    super(message);
    this.name = 'OrchestratorError';
  }
}

export const TERMINAL_STATES = Object.freeze(new Set([
  'KEPT_JUSTIFIED',
  'PARKED_NEEDS_USER',
  'PROVEN_CLEAN',
  'PR_OPENED',
  'RESTORED_NEEDS_USER',
  'DEAD_LETTER'
]));

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err && err.code === 'EPERM';
  }
}

function defaultShiftId(prefix = 'gs', nowDate = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${prefix}-${nowDate.getUTCFullYear()}${pad(nowDate.getUTCMonth() + 1)}${pad(nowDate.getUTCDate())}-${pad(nowDate.getUTCHours())}${pad(nowDate.getUTCMinutes())}${pad(nowDate.getUTCSeconds())}`;
}

export class ShiftOrchestrator {
  constructor({
    config,
    store = null,
    stateDir = path.resolve(process.cwd(), 'state'),
    runsDir = path.resolve(process.cwd(), 'runs'),
    reportsDir = path.resolve(process.cwd(), 'reports'),
    shiftId = null,
    mode = null,
    fresh = false,
    sonarClient = null,
    bin = null,
    onEvent = null,
    now = () => Date.now(),
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    deps = {}
  } = {}) {
    if (!config || typeof config !== 'object') {
      throw new OrchestratorError('ShiftOrchestrator requires config');
    }
    this.config = config;
    this.store = store;
    this.stateDir = path.resolve(stateDir);
    this.runsDir = path.resolve(runsDir);
    this.reportsDir = path.resolve(reportsDir);
    this.shiftId = shiftId || store?.shiftId || defaultShiftId(config.shift?.idPrefix || 'gs', new Date(now()));
    this.mode = mode || config.mode || 'live';
    this.fresh = fresh;
    this.bin = bin;
    this.onEvent = onEvent;
    this.now = now;
    this.sleep = sleep;
    this.sonarClient = sonarClient || createSonarClient({
      hostUrl: config.sonar?.hostUrl || 'https://sonarcloud.io',
      organization: config.sonar?.organization || 'team-chappal',
      projectKey: config.sonar?.projectKey || 'Team-Chappal_graveshift'
    });
    this.deps = {
      scout: deps.scout || defaultScout,
      autopsyItem: deps.autopsyItem || defaultAutopsyItem,
      fixItem: deps.fixItem || defaultFixItem,
      gateItem: deps.gateItem || defaultGateItem,
      worktreeList: deps.worktreeList || defaultWorktreeList,
      secretsScan: deps.secretsScan || defaultSecretsScan,
      savings: deps.savings || defaultSavings,
      runCommand: deps.runCommand || defaultRunCommand,
      buildReports: deps.buildReports || defaultBuildReports,
      runner: deps.runner || null,
      openDraftPr: deps.openDraftPr || null
    };
    this.worktreeMap = new Map();
    this.baseFindings = [];
    this.cooldowns = {};
    this.lastHeartbeatMs = 0;
    this.lastFixResults = new Map();
    this.initialized = false;
  }

  async open() {
    const statePath = path.join(this.stateDir, 'shift-state.json');
    const existed = !this.fresh && fs.existsSync(statePath);

    if (!this.store) {
      this.store = await ShiftStore.open({
        stateDir: this.stateDir,
        runsDir: this.runsDir,
        shiftId: this.shiftId,
        fresh: this.fresh,
        now: () => new Date(this.now()).toISOString(),
        onEvent: this.onEvent
      });
    } else if (this.onEvent && !this.store.onEvent) {
      this.store.onEvent = this.onEvent;
    }

    const st = this.store.state;
    st.mode = this.mode;
    st.target = {
      dir: st.target?.dir || this.config.target?.dir || null,
      repo: st.target?.repo || this.config.sonar?.projectKey || null,
      baseSha: st.target?.baseSha || null
    };
    st.budget = {
      spentUsd: Number(st.budget?.spentUsd ?? 0),
      maxUsd: Number(this.config.limits?.maxShiftCostUsd ?? 0.05)
    };

    if (!st.target.baseSha && st.target.dir && fs.existsSync(st.target.dir)) {
      const shaRes = await this.deps.runCommand({
        cmd: 'git',
        args: ['rev-parse', '--short', 'HEAD'],
        cwd: st.target.dir
      });
      if (shaRes && shaRes.ok && shaRes.stdout.trim()) {
        st.target.baseSha = shaRes.stdout.trim();
      }
    }

    st.phase = 'RUNNING';
    await this.store.save();

    if (existed) {
      const prevUpdated = st.updatedAt ? Date.parse(st.updatedAt) : this.now();
      const gapMs = Math.max(0, this.now() - (Number.isFinite(prevUpdated) ? prevUpdated : this.now()));
      const pendingItems = this.store.listItems().filter((i) => !TERMINAL_STATES.has(i.status)).map((i) => i.id);
      await this.store.appendEvent('shift.resume', {
        data: {
          mode: this.mode,
          gapMs,
          pendingCount: pendingItems.length,
          resumedItems: pendingItems.slice(0, 20)
        }
      });
    } else {
      await this.store.appendEvent('shift.start', {
        data: {
          mode: this.mode,
          target: st.target.dir,
          baseSha: st.target.baseSha,
          hours: this.config.shift?.hours ?? 6.5
        }
      });
    }

    this.lastHeartbeatMs = this.now();
    this.initialized = true;
    return this;
  }

  async clearStaleLocks() {
    if (!fs.existsSync(this.stateDir)) return 0;
    let cleared = 0;
    const entries = fs.readdirSync(this.stateDir);
    for (const entry of entries) {
      if (!entry.endsWith('.lock')) continue;
      const fullPath = path.join(this.stateDir, entry);
      try {
        const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
        if (!isPidAlive(parsed.pid)) {
          fs.unlinkSync(fullPath);
          cleared++;
        }
      } catch {
        try {
          fs.unlinkSync(fullPath);
          cleared++;
        } catch {
          // ignore race
        }
      }
    }
    if (cleared > 0) {
      this.store.state.locks = { files: {}, git: null };
      await this.store.save();
    }
    return cleared;
  }

  async reconcile() {
    if (!this.store) await this.open();
    await this.clearStaleLocks();

    const targetDir = this.store.state.target?.dir || this.config.target?.dir;
    const wtList = targetDir && fs.existsSync(targetDir)
      ? await this.deps.worktreeList({ cwd: targetDir, bin: this.bin })
      : { ok: false, worktrees: [] };

    this.worktreeMap.clear();
    const items = this.store.listItems();
    const byBranch = new Map();
    for (const item of items) {
      if (item.branch) byBranch.set(item.branch, item);
    }

    if (wtList && wtList.ok && Array.isArray(wtList.worktrees)) {
      for (const wt of wtList.worktrees) {
        let matched = byBranch.get(wt.branch) || null;
        if (!matched) {
          matched = items.find((i) => wt.branch?.endsWith(`/${i.id}`) || wt.slug?.endsWith(`-${i.id}`)) || null;
        }
        if (matched && wt.path) {
          this.worktreeMap.set(matched.id, wt);
        }
      }
    }

    // Reconcile verified receipts -> GATED (skip if already PR_OPENED or terminal)
    const receiptsDir = path.join(this.stateDir, 'receipts');
    const reconciled = { staleLocksCleared: 0, receiptPromoted: 0, worktreesMapped: this.worktreeMap.size };
    for (const item of items) {
      if (TERMINAL_STATES.has(item.status)) continue;
      if (item.pr?.number || item.pr?.url) {
        if (item.status === 'GATED') {
          await this.store.transition(item.id, 'PR_OPENED', { step: 'reconcile.pr' });
        }
        continue;
      }
      const receiptPath = path.join(receiptsDir, `${item.id}.json`);
      if (item.status === 'FIXING' && fs.existsSync(receiptPath)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
          if (verifyReceipt(parsed).ok) {
            await this.store.transition(item.id, 'GATED', {
              step: 'reconcile.receipt',
              data: { receiptSha256: parsed.receiptSha256 }
            });
            reconciled.receiptPromoted++;
          }
        } catch {
          // ignore malformed receipt on crash
        }
      }
    }

    return reconciled;
  }

  async discover() {
    if (!this.store) await this.open();
    const targetDir = this.store.state.target?.dir || this.config.target?.dir;
    if (!targetDir || !fs.existsSync(targetDir)) {
      throw new OrchestratorError(`Target directory does not exist: ${targetDir}`);
    }

    await agentSay(this.store, {
      agent: 'Scout',
      text: `Scanning ${targetDir} for silencers and capturing a secrets baseline.`
    });

    const secretsStarted = Date.now();
    const baseScan = await this.deps.secretsScan({ target: '.', cwd: targetDir, bin: this.bin });
    await toolCall(this.store, {
      agent: 'Scout',
      tool: 'tirion secrets',
      args: { dir: targetDir },
      ok: Boolean(baseScan?.ok),
      result: baseScan?.ok
        ? `${(baseScan.findings || []).length} findings (locations only)`
        : (baseScan?.error || 'scan failed closed'),
      durationMs: Date.now() - secretsStarted
    });
    if (baseScan && baseScan.ok && Array.isArray(baseScan.findings)) {
      this.baseFindings = baseScan.findings;
    }

    const scoutStarted = Date.now();
    const res = await this.deps.scout({
      targetDir,
      state: this.store,
      lanes: this.config.lanes,
      sonar: this.sonarClient,
      includeSonar: Boolean(this.sonarClient?.available)
    });
    await toolCall(this.store, {
      agent: 'Scout',
      tool: 'scout.scan',
      args: { dir: targetDir },
      ok: true,
      result: `${(res.items || []).length} queued · ${(res.keptJustified || []).length} kept justified · ${res.scannedFiles || 0} files`,
      durationMs: Date.now() - scoutStarted
    });

    const prefix = this.config.shift?.idPrefix || 'gs';
    let seq = this.store.listItems().length;
    let added = 0;
    let keptJustified = 0;
    let parkedProtected = 0;

    const allDiscovered = [
      ...(res.items || []).map((i) => ({ ...i, _justified: false })),
      ...(res.keptJustified || []).map((i) => ({ ...i, _justified: true }))
    ];

    for (const rawItem of allDiscovered) {
      seq++;
      const laneSlug = String(rawItem.lane || 'a').toLowerCase();
      const id = `${prefix}-${laneSlug}-${String(seq).padStart(4, '0')}`;
      const addedItem = await this.store.addItem({
        id,
        lane: rawItem.lane || 'A',
        file: rawItem.file,
        line: rawItem.line,
        kind: rawItem.kind,
        raw: rawItem.raw,
        risk: rawItem.risk || 'MEDIUM',
        justification: rawItem.justification || null,
        hasAssertions: rawItem.hasAssertions ?? null
      });
      added++;

      if (rawItem._justified) {
        await this.store.transition(addedItem.id, 'KEPT_JUSTIFIED', {
          step: 'scout.justified',
          data: { evidence: rawItem.justification?.evidence || null }
        });
        keptJustified++;
      } else if (matchesProtectedPath(rawItem.file, this.config.guard?.protectedPaths)) {
        await this.store.transition(addedItem.id, 'PARKED_NEEDS_USER', {
          step: 'scout.protected',
          data: { reason: 'protected_path' },
          patch: { reason: 'protected_path' }
        });
        await this.store.addInboxEntry({
          itemId: addedItem.id,
          reason: 'protected_path',
          file: rawItem.file,
          line: rawItem.line,
          risk: rawItem.risk || 'HIGH',
          snippetRedacted: rawItem.raw || '',
          suggestedAction: `Manual review required for protected path ${rawItem.file}`
        });
        parkedProtected++;
      }
    }

    return { ok: true, added, keptJustified, parkedProtected, scannedFiles: res.scannedFiles || 0 };
  }

  _nextActiveItem() {
    const items = this.store.listItems().filter((i) => !TERMINAL_STATES.has(i.status));
    if (items.length === 0) return null;
    const statusOrder = { GATED: 0, FIXING: 1, PROVEN_FAILING: 2, STRIPPED: 3, SONAR_PROVING: 4, QUEUED: 5 };
    const riskOrder = { HIGH: 0, MEDIUM: 1, LOW: 2 };
    items.sort((a, b) => {
      const sDiff = (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9);
      if (sDiff !== 0) return sDiff;
      const rDiff = (riskOrder[a.risk] ?? 1) - (riskOrder[b.risk] ?? 1);
      if (rDiff !== 0) return rDiff;
      return a.id.localeCompare(b.id);
    });
    return items[0];
  }

  async tick() {
    if (!this.initialized) await this.open();

    // Check spend budget ceiling
    const spent = Number(this.store.state.budget?.spentUsd ?? 0);
    const maxUsd = Number(this.store.state.budget?.maxUsd ?? this.config.limits?.maxShiftCostUsd ?? 0.05);
    if (spent > maxUsd) {
      return { action: 'budget_exceeded', done: true, itemId: null };
    }

    const item = this._nextActiveItem();
    if (!item) {
      return { action: 'queue_empty', done: true, itemId: null };
    }

    const targetDir = this.store.state.target?.dir || this.config.target?.dir;
    const owner = `orch-${process.pid}-${item.id}`;
    const lockFile = item.file || item.id;

    await this.store.acquireFileLock(lockFile, owner);
    let gitLocked = false;
    try {
      const wtInfo = this.worktreeMap.get(item.id) || (item.worktree ? { path: item.worktree, branch: item.branch } : null);

      if (item.status === 'QUEUED' || item.status === 'STRIPPED') {
        await this.store.acquireGitLock(owner);
        gitLocked = true;
        await this.store.appendEvent('omega.autopsy', {
          itemId: item.id,
          data: { lane: item.lane, file: item.file, line: item.line, status: item.status }
        });
        const autopsyRes = await this.deps.autopsyItem({
          item,
          targetDir,
          baseBranch: this.config.target?.baseBranch || 'main',
          shiftId: this.shiftId,
          store: this.store,
          bin: this.bin,
          checkTimeoutSec: this.config.limits?.checkTimeoutSec ?? 180,
          existingWorktree: item.status === 'STRIPPED' ? wtInfo : null,
          skipStrip: item.status === 'STRIPPED' && Boolean(wtInfo?.path)
        });
        await this.store.releaseGitLock(owner);
        gitLocked = false;

        if (!autopsyRes.ok) {
          await this.store.appendEvent('error', {
            itemId: item.id,
            data: { stage: autopsyRes.stage || 'autopsy', error: redact(autopsyRes.error || 'autopsy failed') }
          });
          const cur = this.store.getItem(item.id);
          if (cur && cur.status === 'QUEUED') {
            await this.store.transition(item.id, 'PARKED_NEEDS_USER', {
              step: 'autopsy.error',
              data: { reason: 'tirion_failed' },
              patch: { reason: autopsyRes.error || 'autopsy_failed' }
            });
            await this.store.addInboxEntry({
              itemId: item.id,
              reason: 'tirion_failed',
              file: item.file,
              line: item.line,
              risk: item.risk || 'MEDIUM',
              snippetRedacted: autopsyRes.error || 'autopsy failed'
            });
          }
          return { action: 'autopsy_error', itemId: item.id, result: autopsyRes };
        }

        if (autopsyRes.worktree?.path) {
          this.worktreeMap.set(item.id, autopsyRes.worktree);
        }
        return { action: 'autopsy', itemId: item.id, status: autopsyRes.status, result: autopsyRes };
      }

      if (item.status === 'PROVEN_FAILING' || item.status === 'FIXING') {
        await this.store.appendEvent('omega.surgeon', {
          itemId: item.id,
          data: { file: item.file, line: item.line, kind: item.kind }
        });
        const fixRes = await this.deps.fixItem({
          item,
          worktree: wtInfo,
          check: item.check,
          config: this.config,
          store: this.store,
          runner: this.deps.runner,
          cooldowns: this.cooldowns,
          now: this.now,
          sleep: this.sleep,
          bin: this.bin
        });

        // Track provider-reported spend if positive (never list-price reference cost!)
        const billed = Number(fixRes?.usage?.usdOrigin === 'provider' ? (fixRes.usage.referenceCostUsd || 0) : 0);
        if (billed > 0) {
          this.store.state.budget.spentUsd = Number(this.store.state.budget.spentUsd || 0) + billed;
          await this.store.save();
        }

        if (fixRes.status === 'QUOTA_PAUSED') {
          await this.store.appendEvent('shift.pause_quota', {
            itemId: item.id,
            data: { until: new Date(fixRes.waitUntil || this.now() + 60000).toISOString(), reason: fixRes.reason }
          });
          return { action: 'quota_paused', itemId: item.id, waitUntil: fixRes.waitUntil };
        }

        if (!fixRes.ok) {
          return { action: 'fix_failed', itemId: item.id, status: fixRes.status, result: fixRes };
        }

        this.lastFixResults.set(item.id, fixRes);

        await this.store.acquireGitLock(owner);
        gitLocked = true;
        await this.store.appendEvent('omega.gate', {
          itemId: item.id,
          data: { stage: 'pre-pr' }
        });
        const gateRes = await this.deps.gateItem({
          item: this.store.getItem(item.id),
          worktree: wtInfo || { path: targetDir, branch: item.branch },
          config: this.config,
          store: this.store,
          check: item.check,
          baseSha: this.store.state.target?.baseSha || null,
          tirionResult: fixRes,
          sonarClient: this.sonarClient,
          runCommandImpl: this.deps.runCommand,
          secretsScanImpl: this.deps.secretsScan,
          ...(this.deps.openDraftPr ? { openDraftPrImpl: this.deps.openDraftPr } : {}),
          baseFindings: this.baseFindings,
          bin: this.bin
        });
        await this.store.releaseGitLock(owner);
        gitLocked = false;

        return { action: 'fix_and_gate', itemId: item.id, status: gateRes.status, result: gateRes };
      }

      if (item.status === 'GATED') {
        await this.store.acquireGitLock(owner);
        gitLocked = true;
        const gateRes = await this.deps.gateItem({
          item: this.store.getItem(item.id),
          worktree: wtInfo || { path: targetDir, branch: item.branch },
          config: this.config,
          store: this.store,
          check: item.check,
          baseSha: this.store.state.target?.baseSha || null,
          tirionResult: this.lastFixResults.get(item.id) || null,
          sonarClient: this.sonarClient,
          runCommandImpl: this.deps.runCommand,
          secretsScanImpl: this.deps.secretsScan,
          ...(this.deps.openDraftPr ? { openDraftPrImpl: this.deps.openDraftPr } : {}),
          baseFindings: this.baseFindings,
          bin: this.bin
        });
        await this.store.releaseGitLock(owner);
        gitLocked = false;
        return { action: 'gate_pr', itemId: item.id, status: gateRes.status, result: gateRes };
      }

      return { action: 'noop', itemId: item.id };
    } finally {
      if (gitLocked) {
        await this.store.releaseGitLock(owner).catch(() => null);
      }
      await this.store.releaseFileLock(lockFile, owner).catch(() => null);
    }
  }

  async heartbeat() {
    const items = this.store.listItems();
    const done = items.filter((i) => TERMINAL_STATES.has(i.status)).length;
    const queued = items.filter((i) => i.status === 'QUEUED').length;
    const active = items.length - done - queued;
    const startMs = this.store.state.startedAt ? Date.parse(this.store.state.startedAt) : this.now();
    const data = {
      done,
      queued,
      active,
      prs: Number(this.store.state.counters?.prs ?? 0),
      deadRemoved: Number(this.store.state.counters?.deadRemoved ?? 0),
      parked: Number(this.store.state.counters?.parked ?? 0),
      deadLetter: Number(this.store.state.counters?.deadLetter ?? 0),
      spentUsd: Number(this.store.state.budget?.spentUsd ?? 0),
      elapsedMs: Math.max(0, this.now() - startMs)
    };
    this.lastHeartbeatMs = this.now();
    await this.store.appendEvent('shift.heartbeat', { data });
    return data;
  }

  async drain(reason = 'completed', { buildReport = true } = {}) {
    if (!this.store) return { ok: false };
    this.store.state.phase = 'ENDED';
    this.store.state.endedAt = new Date(this.now()).toISOString();
    await this.store.save();
    await this.store.appendEvent('shift.drain', { data: { reason } });
    await this.store.appendEvent('shift.end', {
      data: {
        reason,
        counters: this.store.state.counters,
        spentUsd: this.store.state.budget?.spentUsd ?? 0
      }
    });

    let reportResult = null;
    if (buildReport) {
      let savingsInfo = null;
      try {
        const s = await this.deps.savings({ cwd: this.store.state.target?.dir || process.cwd(), bin: this.bin });
        if (s && s.ok) savingsInfo = s;
      } catch {
        savingsInfo = null;
      }
      try {
        reportResult = await this.deps.buildReports({
          stateDir: this.stateDir,
          runsDir: this.runsDir,
          reportsDir: this.reportsDir,
          shiftId: this.shiftId,
          config: this.config,
          mode: this.mode,
          savings: savingsInfo
        });
      } catch {
        reportResult = null;
      }
    }

    return { ok: true, reason, report: reportResult };
  }

  async run({ maxTicks = Infinity, signal = null, skipDiscover = false, buildReport = true, onTick = null } = {}) {
    if (!this.initialized) await this.open();
    await this.reconcile();

    if (!skipDiscover && this.store.listItems().length === 0) {
      await this.discover();
    }

    const startMs = this.store.state.startedAt ? Date.parse(this.store.state.startedAt) : this.now();
    const maxDurationMs = (this.config.shift?.hours ?? 6.5) * 60 * 60 * 1000;
    const heartbeatMs = (this.config.shift?.heartbeatMinutes ?? 5) * 60 * 1000;

    let ticks = 0;
    let drainReason = 'queue_exhausted';

    while (ticks < maxTicks) {
      if (signal && signal.aborted) {
        drainReason = 'aborted';
        break;
      }
      if (this.now() - startMs >= maxDurationMs) {
        drainReason = 'time_limit_reached';
        break;
      }

      const tickRes = await this.tick();
      ticks++;
      if (typeof onTick === 'function') {
        await onTick(tickRes, ticks);
      }

      if (tickRes.action === 'queue_empty') {
        drainReason = 'queue_exhausted';
        break;
      }
      if (tickRes.action === 'budget_exceeded') {
        drainReason = 'budget_cap_reached';
        break;
      }
      if (tickRes.action === 'quota_paused') {
        const waitMs = Math.max(0, (tickRes.waitUntil || this.now() + 60000) - this.now());
        const remainingShiftMs = Math.max(0, maxDurationMs - (this.now() - startMs));
        if (remainingShiftMs === 0) {
          drainReason = 'time_limit_reached_while_paused';
          break;
        }
        await this.sleep(Math.min(waitMs, remainingShiftMs));
        await this.store.appendEvent('shift.resume_quota', { itemId: tickRes.itemId, data: { waitedMs: Math.min(waitMs, remainingShiftMs) } });
      }

      if (this.now() - this.lastHeartbeatMs >= heartbeatMs) {
        await this.heartbeat();
      }
    }

    if (ticks >= maxTicks && this._nextActiveItem()) {
      drainReason = 'max_ticks_reached';
    }

    const drainRes = await this.drain(drainReason, { buildReport });
    return { ok: true, ticks, reason: drainReason, report: drainRes.report };
  }
}
