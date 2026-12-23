import fs from 'node:fs';
import path from 'node:path';
import { createOmega, tool, agent } from '@future-agi/omega-sdk';
import {
  defineCrew,
  defineWorkflow,
  AgentWorkflowRunner,
  FileDurableRunStore,
  FileOmegaDurableTaskJournalStore
} from '@future-agi/omega-core';
import { InMemoryMemoryStore } from '@future-agi/omega-memory';
import { atomicWriteJson, redact } from './state.js';

export const OMEGA_MEMORY_FILE = 'omega-memory.json';
export const OMEGA_DURABLE_FILE = 'omega-durable-runs.json';
export const OMEGA_TOOL_JOURNAL_SUFFIX = '.tool-journal.json';
export const OMEGA_WORKSPACE_ID = 'graveshift';
export const OMEGA_ROUTER_MODEL = 'graveshift-router';

export const CREW_AGENT_NAMES = Object.freeze([
  'Scout',
  'Autopsy',
  'Surgeon',
  'Gate',
  'Reporter'
]);

/**
 * Windows-safe wrapper around Omega InMemoryMemoryStore persisted atomically as JSON.
 * On win32, FileMemoryStore can throw EPERM when creating lock symlinks; this keeps
 * genuine @future-agi/omega-memory storage with crash-safe restart persistence.
 */
async function createPersistedOmegaMemory(filePath) {
  const memory = new InMemoryMemoryStore();
  if (fs.existsSync(filePath)) {
    try {
      const snapshot = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (snapshot && typeof snapshot === 'object') {
        await memory.restoreSnapshot(snapshot);
      }
    } catch {
      // Corrupt snapshot after crash — start with clean in-memory store
    }
  }

  let persistChain = Promise.resolve();
  async function persist() {
    persistChain = persistChain.catch(() => {}).then(async () => {
      const snap = await memory.exportSnapshot();
      await atomicWriteJson(filePath, snap);
    });
    return persistChain;
  }

  async function remember({ content, tags = [], importance = 0.7 }) {
    const safeContent = redact(String(content || ''));
    const rec = await memory.put({
      content: safeContent,
      kind: 'fact',
      scope: 'workspace',
      workspaceId: OMEGA_WORKSPACE_ID,
      tags: Array.from(new Set(tags.map(String))),
      importance
    });
    await persist();
    return rec;
  }

  async function listByTag(tag) {
    const all = await memory.list();
    const records = Array.isArray(all) ? all : (Array.isArray(all?.records) ? all.records : []);
    if (!tag) return records;
    return records.filter((r) => r.workspaceId === OMEGA_WORKSPACE_ID && Array.isArray(r.tags) && r.tags.includes(tag));
  }

  return {
    memory,
    filePath,
    persist,
    remember,
    listByTag
  };
}

/**
 * Create the live Omega runtime, crew, workflow runner, durable store, and memory
 * that orchestrate Grave Shift's Scout -> Autopsy -> Surgeon -> Gate -> Reporter loop.
 */
export function createOmegaCrew({
  shiftId,
  stateDir,
  store = null,
  handlers = {},
  onCheckpoint = null
} = {}) {
  if (!shiftId) throw new Error('createOmegaCrew requires shiftId');
  if (!stateDir) throw new Error('createOmegaCrew requires stateDir');

  const resolvedStateDir = path.resolve(stateDir);
  const memoryPath = path.join(resolvedStateDir, OMEGA_MEMORY_FILE);
  const durablePath = path.join(resolvedStateDir, OMEGA_DURABLE_FILE);
  const toolJournalPath = `${durablePath}${OMEGA_TOOL_JOURNAL_SUFFIX}`;
  const durableStore = new FileDurableRunStore(durablePath);
  const toolJournalStore = new FileOmegaDurableTaskJournalStore(toolJournalPath);

  let memHandle = null;
  let app = null;
  let crew = null;
  let workflowDef = null;
  let runner = null;
  let durableRunId = null;
  let crewKickoffResult = null;
  let opened = false;
  let currentRunContext = null;

  function createDeterministicRouterProvider() {
    return {
      id: OMEGA_ROUTER_MODEL,
      supports: ['text'],
      billing: 'free',
      billingSource: 'caller',
      async generate(req) {
        const lastMsg = Array.isArray(req?.messages) ? req.messages[req.messages.length - 1] : null;
        const promptText = String(lastMsg?.content || '');
        const stageMatch = promptText.match(/stage=([a-z]+)/i);
        const stage = stageMatch ? stageMatch[1].toLowerCase() : 'crew';
        return {
          content: JSON.stringify({
            router: OMEGA_ROUTER_MODEL,
            shiftId,
            stage,
            mode: 'deterministic-local'
          }),
          toolCalls: []
        };
      }
    };
  }

  async function recordHandoff(from, to, itemId = null, detail = null) {
    if (store && typeof store.appendEvent === 'function') {
      await store.appendEvent('omega.handoff', {
        itemId: itemId || null,
        data: {
          from,
          to,
          handoff: `${from}→${to}`,
          ...(detail ? { detail: redact(String(detail)) } : {})
        }
      });
    }
  }

  async function rememberFinishedItem(itemId, status) {
    if (!memHandle || !itemId) return;
    await memHandle.remember({
      content: `finished:${shiftId}:${itemId}:${status}`,
      tags: ['finished', `shift:${shiftId}`, `item:${itemId}`, `status:${status}`],
      importance: 0.9
    });
  }

  async function rememberLaneCooldown(laneKey, untilMs) {
    if (!memHandle || !laneKey || !Number.isFinite(untilMs)) return;
    const iso = new Date(untilMs).toISOString();
    await memHandle.remember({
      content: `cooldown:${laneKey}:${iso}`,
      tags: ['cooldown', `lane:${laneKey}`],
      importance: 0.8
    });
  }

  async function rememberEnvFailure(key, reason) {
    if (!memHandle || !key) return;
    await memHandle.remember({
      content: `env_failure:${key}:${reason}`,
      tags: ['env_failure', `env:${key}`],
      importance: 0.85
    });
  }

  async function rememberCompletedStage(stageKey, status = 'ok') {
    if (!memHandle || !stageKey) return;
    await memHandle.remember({
      content: `stage:${shiftId}:${stageKey}:${status}`,
      tags: ['completed_stage', `shift:${shiftId}`, `stage:${stageKey}`],
      importance: 0.9
    });
  }

  async function getCompletedStages() {
    if (!memHandle) return new Set();
    const recs = await memHandle.listByTag('completed_stage');
    const out = new Set();
    const prefix = `stage:${shiftId}:`;
    for (const r of recs) {
      const content = String(r.content || '');
      if (content.startsWith(prefix)) {
        const rest = content.slice(prefix.length);
        const lastIdx = rest.lastIndexOf(':');
        if (lastIdx > 0) {
          out.add(rest.slice(0, lastIdx));
        }
      }
    }
    return out;
  }

  async function hasCompletedStage(stageKey) {
    const stages = await getCompletedStages();
    return stages.has(stageKey);
  }

  async function getFinishedItemIds() {
    if (!memHandle) return new Set();
    const recs = await memHandle.listByTag('finished');
    const out = new Set();
    const prefix = `finished:${shiftId}:`;
    for (const r of recs) {
      const content = String(r.content || '');
      if (content.startsWith(prefix)) {
        const rest = content.slice(prefix.length);
        const lastIdx = rest.lastIndexOf(':');
        if (lastIdx > 0) {
          out.add(rest.slice(0, lastIdx));
        }
      }
    }
    return out;
  }

  async function getLaneCooldowns() {
    if (!memHandle) return {};
    const recs = await memHandle.listByTag('cooldown');
    const out = {};
    for (const r of recs) {
      const m = String(r.content || '').match(/^cooldown:([^:]+):(.+)$/);
      if (m) {
        const key = m[1];
        const raw = m[2].trim();
        const until = /^\d+$/.test(raw) ? Number(raw) : Date.parse(raw);
        if (Number.isFinite(until) && (!out[key] || until > out[key])) out[key] = until;
      }
    }
    return out;
  }

  async function getKnownEnvFailures() {
    if (!memHandle) return [];
    const recs = await memHandle.listByTag('env_failure');
    return recs.map((r) => String(r.content || ''));
  }

  async function checkpoint(step, data = {}) {
    if (!durableRunId) return null;
    try {
      return await durableStore.checkpoint(durableRunId, {
        step,
        shiftId,
        ts: new Date().toISOString(),
        ...data
      });
    } catch {
      return null;
    }
  }

  async function open() {
    if (opened) return api;
    await fs.promises.mkdir(resolvedStateDir, { recursive: true });
    memHandle = await createPersistedOmegaMemory(memoryPath);

    // Create or resume durable run record for this shift first so journal binds to durableRunId
    const existingRuns = await durableStore.list();
    const match = existingRuns.find((r) => r.metadata?.shiftId === shiftId);
    if (match) {
      durableRunId = match.id;
    } else {
      const created = await durableStore.create({
        agent: 'graveshift',
        input: { shiftId, crew: CREW_AGENT_NAMES },
        sessionId: shiftId,
        status: 'running',
        metadata: { shiftId }
      });
      durableRunId = created.id;
    }

    const journalOpts = { store: toolJournalStore, runId: durableRunId };

    app = createOmega({
      name: 'graveshift',
      memory: memHandle.memory,
      providers: [createDeterministicRouterProvider()],
      journal: journalOpts
    });

    const resolveHandler = (ctx, name) => {
      if (ctx?.handlers && typeof ctx.handlers[name] === 'function') {
        return ctx.handlers[name];
      }
      return typeof handlers[name] === 'function' ? handlers[name] : null;
    };

    const autopsyTool = tool({
      name: 'graveshift_autopsy',
      description: 'Reopen a silencer in a worktree and classify PASSING, PROVEN_FAILING, or NEEDS_ENV.',
      inputSchema: { type: 'object', properties: { itemId: { type: 'string' } } },
      execute: async (input) => {
        const ctx = currentRunContext;
        const fn = resolveHandler(ctx, 'autopsy');
        if (!ctx || !ctx.allowAutopsy || !fn) {
          return { step: 'autopsy', skipped: true, itemId: input?.itemId || ctx?.itemId || null };
        }
        const res = await fn(ctx);
        ctx.autopsyResult = res;
        return { step: 'autopsy', skipped: false, ok: Boolean(res?.ok), status: res?.status || null };
      }
    });

    const surgeonTool = tool({
      name: 'graveshift_surgeon',
      description: 'Invoke headless Tirion via Omega CommandSubagentRunner to fix a proven failure.',
      inputSchema: { type: 'object', properties: { itemId: { type: 'string' } } },
      execute: async (input) => {
        const ctx = currentRunContext;
        const fn = resolveHandler(ctx, 'surgeon');
        if (!ctx || !ctx.allowSurgeon || !fn) {
          return { step: 'surgeon', skipped: true, itemId: input?.itemId || ctx?.itemId || null };
        }
        const res = await fn(ctx);
        ctx.surgeonResult = res;
        return { step: 'surgeon', skipped: false, ok: Boolean(res?.ok), status: res?.status || null };
      }
    });

    const gateTool = tool({
      name: 'graveshift_gate',
      description: 'Check secrets, protected paths, anti-cheat, checks, draft PR, and SonarQube Cloud gate.',
      inputSchema: { type: 'object', properties: { itemId: { type: 'string' } } },
      execute: async (input) => {
        const ctx = currentRunContext;
        const fn = resolveHandler(ctx, 'gate');
        if (!ctx || !ctx.allowGate || !fn) {
          return { step: 'gate', skipped: true, itemId: input?.itemId || ctx?.itemId || null };
        }
        const res = await fn(ctx);
        ctx.gateResult = res;
        return { step: 'gate', skipped: false, ok: Boolean(res?.ok), status: res?.status || null };
      }
    });

    app.registerAgent(agent({
      id: 'scout',
      name: 'Scout',
      model: OMEGA_ROUTER_MODEL,
      instructions: 'Discover silencers and capture a fail-closed secrets baseline.',
      tools: []
    }));
    app.registerAgent(agent({
      id: 'autopsy',
      name: 'Autopsy',
      model: OMEGA_ROUTER_MODEL,
      instructions: 'Strip a silencer in a worktree, repair deps, and distinguish env errors from real bugs.',
      tools: [autopsyTool]
    }));
    app.registerAgent(agent({
      id: 'surgeon',
      name: 'Surgeon',
      model: OMEGA_ROUTER_MODEL,
      instructions: 'Fix proven failures using headless Tirion in a sandboxed free lane.',
      tools: [surgeonTool]
    }));
    app.registerAgent(agent({
      id: 'gate',
      name: 'Gate',
      model: OMEGA_ROUTER_MODEL,
      instructions: 'Verify diff secrets, anti-cheat, checks, open draft PR, and wait on SonarQube Cloud.',
      tools: [gateTool]
    }));
    app.registerAgent(agent({
      id: 'reporter',
      name: 'Reporter',
      model: OMEGA_ROUTER_MODEL,
      instructions: 'Generate honest morning report strictly from ledger and receipt files.',
      tools: []
    }));

    crew = defineCrew({
      app,
      name: 'graveshift-crew',
      tasks: [
        { id: 'scout', agent: 'scout', description: 'stage=scout shift={shiftId}: scan target and capture secrets baseline', expectedOutput: 'Queued silencer items and baseline' },
        { id: 'autopsy', agent: 'autopsy', description: 'stage=autopsy shift={shiftId}: prove whether silencer fails or needs env', expectedOutput: 'PROVEN_CLEAN, PROVEN_FAILING, or PARKED_NEEDS_USER', context: ['scout'] },
        { id: 'surgeon', agent: 'surgeon', description: 'stage=surgeon shift={shiftId}: fix proven failing item with Tirion', expectedOutput: 'FIXED_PENDING_GATE or DEAD_LETTER', context: ['autopsy'] },
        { id: 'gate', agent: 'gate', description: 'stage=gate shift={shiftId}: gate fix, open draft PR, verify SonarQube Cloud', expectedOutput: 'PR_OPENED or PARKED_NEEDS_USER', context: ['surgeon'] },
        { id: 'reporter', agent: 'reporter', description: 'stage=reporter shift={shiftId}: build morning report from ledger', expectedOutput: 'MORNING_REPORT.md and morning-report.html', context: ['gate'] }
      ]
    });

    workflowDef = defineWorkflow({
      id: 'graveshift-item-pipeline',
      name: 'Grave Shift Item Pipeline',
      steps: [
        { id: 'autopsy', kind: 'tool', config: { tool: 'graveshift_autopsy' } },
        { id: 'surgeon', kind: 'tool', config: { tool: 'graveshift_surgeon' } },
        { id: 'gate', kind: 'tool', config: { tool: 'graveshift_gate' } }
      ]
    });

    runner = new AgentWorkflowRunner({
      runtime: app.runtime,
      journal: journalOpts,
      durability: 'sync',
      onCheckpoint: async (cp) => {
        if (typeof onCheckpoint === 'function') {
          await onCheckpoint(cp);
        }
      }
    });

    opened = true;
    return api;
  }

  async function kickoffCrew(inputs = {}, runOptions = {}) {
    if (!opened) await open();
    crewKickoffResult = await crew.kickoff(
      { shiftId, ...inputs },
      { executionId: runOptions.executionId || shiftId, sessionId: shiftId, ...runOptions }
    );
    await checkpoint('crew.kickoff', {
      tasks: crewKickoffResult.tasks.map((t) => ({ id: t.id, agentId: t.agentId, attempts: t.attempts }))
    });
    return crewKickoffResult;
  }

  async function runItemPipeline({
    itemId,
    allowAutopsy = false,
    allowSurgeon = false,
    allowGate = false,
    handlers: callHandlers = null
  } = {}) {
    if (!opened) await open();
    const ctx = {
      itemId,
      allowAutopsy,
      allowSurgeon,
      allowGate,
      handlers: callHandlers,
      autopsyResult: null,
      surgeonResult: null,
      gateResult: null
    };
    currentRunContext = ctx;
    let workflowResult;
    try {
      workflowResult = await runner.run(workflowDef.workflow, {
        input: { itemId, shiftId },
        sessionId: shiftId
      });
    } finally {
      currentRunContext = null;
    }

    await checkpoint('pipeline', {
      itemId,
      status: workflowResult.status,
      allowAutopsy,
      allowSurgeon,
      allowGate
    });

    return {
      ok: workflowResult.status === 'succeeded',
      workflowStatus: workflowResult.status,
      steps: workflowResult.steps || [],
      autopsyResult: ctx.autopsyResult,
      surgeonResult: ctx.surgeonResult,
      gateResult: ctx.gateResult,
      error: workflowResult.error || null
    };
  }

  async function finish(status = 'completed') {
    if (!durableRunId) return;
    try {
      await durableStore.update(durableRunId, { status });
    } catch {
      // ignore if store unavailable
    }
    if (memHandle) {
      await memHandle.persist().catch(() => {});
    }
  }

  async function getDurableState() {
    const run = durableRunId ? await durableStore.get(durableRunId) : null;
    const finishedItems = Array.from(await getFinishedItemIds());
    const completedStages = Array.from(await getCompletedStages());
    const cooldowns = await getLaneCooldowns();
    const envFailures = await getKnownEnvFailures();
    const journalRecords = await toolJournalStore.list();
    return {
      durableRunId,
      durablePath,
      toolJournalPath,
      journalCount: journalRecords.length,
      memoryPath,
      run,
      finishedItems,
      completedStages,
      cooldowns,
      envFailures,
      crewKickedOff: Boolean(crewKickoffResult),
      agents: [...CREW_AGENT_NAMES],
      workflowId: workflowDef?.workflow?.id || 'graveshift-item-pipeline'
    };
  }

  const api = {
    open,
    kickoffCrew,
    runItemPipeline,
    recordHandoff,
    rememberFinishedItem,
    rememberCompletedStage,
    getCompletedStages,
    hasCompletedStage,
    rememberLaneCooldown,
    rememberEnvFailure,
    getFinishedItemIds,
    getLaneCooldowns,
    getKnownEnvFailures,
    checkpoint,
    finish,
    getDurableState,
    get app() { return app; },
    get crew() { return crew; },
    get crewResult() { return crewKickoffResult; },
    get workflow() { return workflowDef?.workflow || null; },
    get runner() { return runner; },
    get durableStore() { return durableStore; },
    get toolJournalStore() { return toolJournalStore; },
    get toolJournalPath() { return toolJournalPath; },
    get memory() { return memHandle?.memory || null; },
    get durableRunId() { return durableRunId; }
  };

  return api;
}
