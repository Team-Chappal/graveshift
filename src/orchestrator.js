import fs from 'node:fs';
import path from 'node:path';
import { ShiftStore, atomicWriteJson, redact } from './state.js';
import { scout as defaultScout } from './scout.js';
import { autopsyItem as defaultAutopsyItem, runCommand as defaultRunCommand } from './autopsy.js';
import { fixItem as defaultFixItem } from './surgeon.js';
import { gateItem as defaultGateItem, matchesProtectedPath, verifyReceipt } from './guard.js';
import { worktreeList as defaultWorktreeList, secretsScan as defaultSecretsScan, savings as defaultSavings } from './tirion.js';
import { createSonarClient } from './sonar.js';
import { buildReports as defaultBuildReports } from './reporter.js';
import { agentSay, toolCall } from './chat-log.js';
import { createOmegaCrew, OMEGA_DURABLE_FILE, OMEGA_MEMORY_FILE, OMEGA_TOOL_JOURNAL_SUFFIX } from './omega-crew.js';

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
    this.productSonarClient = createSonarClient({
      hostUrl: config.sonar?.hostUrl || 'https://sonarcloud.io',
      organization: config.sonar?.organization || 'team-chappal',
      projectKey: config.sonar?.projectKey || 'Team-Chappal_graveshift'
    });
    const ts = config.targetSonar;
    if (sonarClient) {
      this.sonarClient = sonarClient;
      this.targetSonarConfigured = Boolean(sonarClient.projectKey);
    } else if (ts && ts.projectKey && ts.organization) {
      this.sonarClient = createSonarClient({
        hostUrl: ts.hostUrl || 'https://sonarcloud.io',
        organization: ts.organization,
        projectKey: ts.projectKey
      });
      this.targetSonarConfigured = true;
    } else {
      this.sonarClient = {
        available: false,
        hostUrl: ts?.hostUrl || 'https://sonarcloud.io',
        organization: ts?.organization || '',
        projectKey: ts?.projectKey || '',
        dashboardUrl: null,
        fetchAllIssues: async () => ({ available: false, ok: false, issues: [], total: 0, reason: 'target_sonar_unconfigured' }),
        getGateStatus: async () => ({ available: false, ok: false, gate: 'NOT_AVAILABLE', status: 'NOT_AVAILABLE', conditions: [], url: null, reason: 'target_sonar_unconfigured' })
      };
      this.targetSonarConfigured = false;
    }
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
    this.baseFindings = null;
    this.secretsBaselineOk = null;
    this.cooldowns = {};
    this.lastHeartbeatMs = 0;
    this.lastFixResults = new Map();
    this.omegaCrew = null;
    this.omegaFinishedIds = new Set();
    this.omegaEnvFailures = [];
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
    const resolvedDir = st.target?.dir || this.config.target?.dir || null;
    st.target = {
      dir: resolvedDir,
      repo: st.target?.repo || null,
      remoteUrl: st.target?.remoteUrl || null,
      baseSha: st.target?.baseSha || null,
      sonarProjectKey: this.targetSonarConfigured ? (this.sonarClient?.projectKey || null) : null,
      productSonarProjectKey: this.config.sonar?.projectKey || 'Team-Chappal_graveshift'
    };
    st.budget = {
      spentUsd: Number(st.budget?.spentUsd ?? 0),
      maxUsd: Number(this.config.limits?.maxShiftCostUsd ?? 0.05)
    };

    if (st.target.dir && fs.existsSync(st.target.dir)) {
      if (!st.target.remoteUrl || !st.target.repo) {
        const remRes = await this.deps.runCommand({
          cmd: 'git',
          args: ['remote', 'get-url', 'origin'],
          cwd: st.target.dir
        });
        const rawRemote = remRes && remRes.ok ? String(remRes.stdout || '').trim() : '';
        if (rawRemote) {
          const safeRemote = redact(rawRemote.replace(/\/\/[^@/\s]+@/, '//'));
          st.target.remoteUrl = safeRemote;
          const slugMatch = safeRemote.match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/i);
          if (slugMatch) {
            st.target.repo = slugMatch[1];
          } else {
            st.target.repo = path.basename(st.target.dir);
          }
        } else if (!st.target.repo) {
          st.target.repo = path.basename(st.target.dir);
        }
      }
      if (!st.target.baseSha) {
        const shaRes = await this.deps.runCommand({
          cmd: 'git',
          args: ['rev-parse', '--short', 'HEAD'],
          cwd: st.target.dir
        });
        if (shaRes && shaRes.ok && shaRes.stdout.trim()) {
          st.target.baseSha = shaRes.stdout.trim();
        }
      }
    } else if (!st.target.repo && resolvedDir) {
      st.target.repo = path.basename(resolvedDir);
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

    // Restore persisted secrets baseline if resuming
    const baselinePath = path.join(this.stateDir, 'secrets-baseline.json');
    if (existed && fs.existsSync(baselinePath)) {
      try {
        const parsedBaseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
        if (parsedBaseline && parsedBaseline.ok === true && Array.isArray(parsedBaseline.findings)) {
          this.baseFindings = parsedBaseline.findings;
          this.secretsBaselineOk = true;
        } else {
          this.baseFindings = null;
          this.secretsBaselineOk = false;
        }
      } catch {
        this.baseFindings = null;
        this.secretsBaselineOk = false;
      }
    }

    // Initialize real Omega runtime, crew, workflow runner, durable store, and memory
    this.omegaCrew = createOmegaCrew({
      shiftId: this.shiftId,
      stateDir: this.stateDir,
      store: this.store
    });
    await this.omegaCrew.open();
    const omegaCooldowns = await this.omegaCrew.getLaneCooldowns();
    for (const [k, v] of Object.entries(omegaCooldowns)) {
      if (!this.cooldowns[k] || v > this.cooldowns[k]) {
        this.cooldowns[k] = v;
      }
    }
    this.omegaFinishedIds = await this.omegaCrew.getFinishedItemIds();
    this.omegaEnvFailures = await this.omegaCrew.getKnownEnvFailures();
    st.omega = {
      durableRunId: this.omegaCrew.durableRunId,
      workflowId: this.omegaCrew.workflow?.id || 'graveshift-item-pipeline',
      memoryFile: OMEGA_MEMORY_FILE,
      durableFile: OMEGA_DURABLE_FILE,
      toolJournalFile: `${OMEGA_DURABLE_FILE}${OMEGA_TOOL_JOURNAL_SUFFIX}`,
      finishedCount: this.omegaFinishedIds.size,
      envFailureCount: this.omegaEnvFailures.length
    };
    await this.store.save();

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

  async captureSecretsBaseline(targetDir) {
    const timeouts = [60000, 180000];
    let lastRes = null;
    for (let attempt = 0; attempt < timeouts.length; attempt++) {
      const timeoutMs = timeouts[attempt];
      const secretsStarted = Date.now();
      const baseScan = await this.deps.secretsScan({
        target: '.',
        cwd: targetDir,
        bin: this.bin,
        timeoutMs
      });
      lastRes = baseScan;
      await toolCall(this.store, {
        agent: 'Scout',
        tool: 'tirion secrets',
        args: { dir: targetDir, attempt: attempt + 1, timeoutMs },
        ok: Boolean(baseScan?.ok),
        result: baseScan?.ok
          ? `${(baseScan.findings || []).length} findings (locations only)`
          : (baseScan?.error || 'scan failed closed'),
        durationMs: Date.now() - secretsStarted
      });
      if (baseScan && baseScan.ok && Array.isArray(baseScan.findings)) {
        this.baseFindings = baseScan.findings;
        this.secretsBaselineOk = true;
        const baselinePath = path.join(this.stateDir, 'secrets-baseline.json');
        await atomicWriteJson(baselinePath, {
          ok: true,
          capturedAt: new Date(this.now()).toISOString(),
          count: baseScan.findings.length,
          findings: baseScan.findings
        });
        this.store.state.secretsBaseline = {
          ok: true,
          count: baseScan.findings.length,
          path: 'secrets-baseline.json',
          capturedAt: new Date(this.now()).toISOString()
        };
        await this.store.save();
        return { ok: true, findings: baseScan.findings };
      }
    }

    this.baseFindings = null;
    this.secretsBaselineOk = false;
    const error = redact(lastRes?.error || 'secrets baseline scan failed after retry');
    this.store.state.secretsBaseline = {
      ok: false,
      error,
      capturedAt: new Date(this.now()).toISOString()
    };
    await this.store.save();
    await this.store.appendEvent('error', {
      data: { stage: 'secrets.baseline', reason: 'needs_secret_baseline', error }
    });
    return { ok: false, reason: 'needs_secret_baseline', error };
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

    const baselineRes = await this.captureSecretsBaseline(targetDir);
    if (!baselineRes.ok) {
      return {
        ok: false,
        reason: 'needs_secret_baseline',
        error: baselineRes.error,
        added: 0,
        keptJustified: 0,
        parkedProtected: 0,
        scannedFiles: 0
      };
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

    const rawQueued = (res.items || []).filter((i) => !(i.kind === 'HOLLOW_TEST' && (i.hasAssertions === true || i.hasAssertions === null)));
    const maxQueueItems = Number.isInteger(this.config.limits?.maxQueueItems) ? this.config.limits.maxQueueItems : null;
    const cappedQueued = maxQueueItems !== null ? rawQueued.slice(0, maxQueueItems) : rawQueued;
    const droppedByCap = rawQueued.length - cappedQueued.length;

    const allDiscovered = [
      ...cappedQueued.map((i) => ({ ...i, _justified: false })),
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

    if (added > 0 && this.omegaCrew) {
      await this.omegaCrew.recordHandoff('Scout', 'Autopsy', null, `${added - keptJustified - parkedProtected} item(s) queued${droppedByCap > 0 ? ` (${droppedByCap} capped)` : ''}`);
      await this.omegaCrew.checkpoint('scout.complete', { added, keptJustified, parkedProtected, droppedByCap });
    }

    return { ok: true, added, keptJustified, parkedProtected, droppedByCap, scannedFiles: res.scannedFiles || 0 };
  }

  _nextActiveItem() {
    const items = this.store.listItems().filter((i) => !TERMINAL_STATES.has(i.status) && !this.omegaFinishedIds.has(i.id));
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

      const runWithOmegaStage = async ({ allowAutopsy = false, allowSurgeon = false, allowGate = false, onAutopsy, onSurgeon, onGate }) => {
        let capturedErr = null;
        let out = null;
        await this.omegaCrew.runItemPipeline({
          itemId: item.id,
          allowAutopsy,
          allowSurgeon,
          allowGate,
          handlers: {
            autopsy: async (ctx) => {
              try {
                const r = await onAutopsy(ctx);
                out = r;
                return r;
              } catch (err) {
                capturedErr = err;
                throw err;
              }
            },
            surgeon: async (ctx) => {
              try {
                const r = await onSurgeon(ctx);
                out = r;
                return r;
              } catch (err) {
                capturedErr = err;
                throw err;
              }
            },
            gate: async (ctx) => {
              try {
                const r = await onGate(ctx);
                out = r;
                return r;
              } catch (err) {
                capturedErr = err;
                throw err;
              }
            }
          }
        });
        if (capturedErr) throw capturedErr;
        return out;
      };

      const recordTerminalMemory = async (itemId) => {
        const latest = this.store.getItem(itemId);
        if (latest && TERMINAL_STATES.has(latest.status) && this.omegaCrew) {
          await this.omegaCrew.rememberFinishedItem(itemId, latest.status);
          this.omegaFinishedIds.add(itemId);
          if (latest.reason === 'needs_env' || latest.reason === 'test_needs_env') {
            await this.omegaCrew.rememberEnvFailure(latest.file || itemId, latest.reason);
          }
        }
      };

      if (item.status === 'QUEUED' || item.status === 'STRIPPED') {
        const tickOutcome = await runWithOmegaStage({
          allowAutopsy: true,
          onAutopsy: async () => {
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
              await recordTerminalMemory(item.id);
              return { action: 'autopsy_error', itemId: item.id, result: autopsyRes };
            }

            if (autopsyRes.worktree?.path) {
              this.worktreeMap.set(item.id, autopsyRes.worktree);
            }
            if (autopsyRes.status === 'PROVEN_FAILING') {
              await this.omegaCrew.recordHandoff('Autopsy', 'Surgeon', item.id, autopsyRes.check?.summary || 'PROVEN_FAILING');
            }
            await recordTerminalMemory(item.id);
            return { action: 'autopsy', itemId: item.id, status: autopsyRes.status, result: autopsyRes };
          }
        });
        return tickOutcome;
      }

      if (item.status === 'PROVEN_FAILING' || item.status === 'FIXING') {
        let fixResForGate = this.lastFixResults.get(item.id) || null;
        let finalOutcome = null;
        const surgeonAlreadyCompleted = this.omegaCrew
          ? await this.omegaCrew.hasCompletedStage(`surgeon:${item.id}`)
          : false;
        await runWithOmegaStage({
          allowSurgeon: !surgeonAlreadyCompleted,
          allowGate: true,
          onSurgeon: async () => {
            await this.store.appendEvent('omega.surgeon', {
              itemId: item.id,
              data: { file: item.file, line: item.line, kind: item.kind }
            });
            const prevCooldowns = { ...this.cooldowns };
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

            // Persist any newly set lane cooldowns to Omega memory
            for (const [k, untilMs] of Object.entries(this.cooldowns)) {
              if (Number.isFinite(untilMs) && untilMs !== prevCooldowns[k]) {
                await this.omegaCrew.rememberLaneCooldown(k, untilMs);
              }
            }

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
              finalOutcome = { action: 'quota_paused', itemId: item.id, waitUntil: fixRes.waitUntil };
              return fixRes;
            }

            if (!fixRes.ok) {
              await recordTerminalMemory(item.id);
              finalOutcome = { action: 'fix_failed', itemId: item.id, status: fixRes.status, result: fixRes };
              return fixRes;
            }

            fixResForGate = fixRes;
            this.lastFixResults.set(item.id, fixRes);
            if (this.omegaCrew) {
              await this.omegaCrew.rememberCompletedStage(`surgeon:${item.id}`, fixRes.status || 'FIXED_PENDING_GATE');
            }
            await this.omegaCrew.recordHandoff('Surgeon', 'Gate', item.id, fixRes.sessionId || 'FIXED_PENDING_GATE');
            return fixRes;
          },
          onGate: async () => {
            if (!fixResForGate && !surgeonAlreadyCompleted) return { skipped: true };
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
              tirionResult: fixResForGate,
              sonarClient: this.sonarClient,
              runCommandImpl: this.deps.runCommand,
              secretsScanImpl: this.deps.secretsScan,
              ...(this.deps.openDraftPr ? { openDraftPrImpl: this.deps.openDraftPr } : {}),
              baseFindings: this.baseFindings,
              baseFindingsOk: this.secretsBaselineOk === true,
              bin: this.bin
            });
            await this.store.releaseGitLock(owner);
            gitLocked = false;
            await this.omegaCrew.recordHandoff('Gate', 'Reporter', item.id, gateRes.status || 'done');
            await recordTerminalMemory(item.id);
            finalOutcome = { action: 'fix_and_gate', itemId: item.id, status: gateRes.status, result: gateRes };
            return gateRes;
          }
        });
        return finalOutcome;
      }

      if (item.status === 'GATED') {
        const tickOutcome = await runWithOmegaStage({
          allowGate: true,
          onGate: async () => {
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
              baseFindingsOk: this.secretsBaselineOk === true,
              bin: this.bin
            });
            await this.store.releaseGitLock(owner);
            gitLocked = false;
            await this.omegaCrew.recordHandoff('Gate', 'Reporter', item.id, gateRes.status || 'done');
            await recordTerminalMemory(item.id);
            return { action: 'gate_pr', itemId: item.id, status: gateRes.status, result: gateRes };
          }
        });
        return tickOutcome;
      }

      return { action: 'noop', itemId: item.id };
    } finally {
      if (gitLocked) {
        await this.store.releaseGitLock(owner).catch(() => null);
      }
      await this.store.releaseFileLock(lockFile, owner).catch(() => null);
    }
  }

  async keepAliveUntilCap({ startMs, maxDurationMs, heartbeatMs, signal = null }) {
    for (;;) {
      if (signal && signal.aborted) return 'aborted';
      const remainingMs = maxDurationMs - (this.now() - startMs);
      if (remainingMs <= 0) return 'time_limit_reached';
      if (this.now() - this.lastHeartbeatMs >= heartbeatMs) {
        await this.heartbeat();
      }
      await this.sleep(Math.min(60000, remainingMs));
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

    if (this.omegaCrew) {
      await this.omegaCrew.checkpoint('shift.drain', { reason });
      await this.omegaCrew.finish(reason === 'needs_secret_baseline' ? 'failed' : 'completed');
    }

    return { ok: true, reason, report: reportResult };
  }

  async run({ maxTicks = Infinity, signal = null, skipDiscover = false, buildReport = true, onTick = null } = {}) {
    if (!this.initialized) await this.open();
    await this.reconcile();

    if (!skipDiscover && this.store.listItems().length === 0) {
      const discRes = await this.discover();
      if (!discRes.ok && discRes.reason === 'needs_secret_baseline') {
        const drainRes = await this.drain('needs_secret_baseline', { buildReport });
        return { ok: false, ticks: 0, reason: 'needs_secret_baseline', error: discRes.error, report: drainRes.report };
      }
    }

    if (this.omegaCrew && typeof this.omegaCrew.kickoffCrew === 'function') {
      const crewRes = await this.omegaCrew.kickoffCrew({ shiftId: this.shiftId });
      this.store.state.omega = {
        ...(this.store.state.omega || {}),
        crewKickedOff: true,
        crewTasks: crewRes.tasks.map((t) => t.id)
      };
      await this.store.save();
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
        if (this.config.shift?.keepAliveUntilCap === true) {
          // Stay alive until the hour cap emitting only real heartbeats (no fake item work).
          drainReason = await this.keepAliveUntilCap({ startMs, maxDurationMs, heartbeatMs, signal });
          break;
        }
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
