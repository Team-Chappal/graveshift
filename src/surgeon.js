import { CommandSubagentRunner, LocalSandbox, createShellSubagentProfile } from '@future-agi/omega-core';
import { FREE_LANE_ALLOWLIST } from './config.js';
import { redact } from './state.js';
import { parseJsonLoose, summarizeUsage, tirionBin } from './tirion.js';
import { agentSay, clipChat, toolCall } from './chat-log.js';

export class SurgeonError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SurgeonError';
  }
}

export const ALLOWED_ENV_VARS = Object.freeze([
  'LOCALAPPDATA',
  'APPDATA',
  'USERPROFILE',
  'SYSTEMROOT',
  'TIRION_SETTINGS_PATH',
  'PATH',
  'PATHEXT',
  'COMSPEC',
  'HOME',
  'TEMP',
  'TMP'
]);

export const PROVIDER_KEY_ENV_VARS = Object.freeze([
  'GEMINI_API_KEY',
  'OPENROUTER_API_KEY',
  'GROQ_API_KEY'
]);

const DEFAULT_COOLDOWN_MS = 15 * 60 * 1000;
const DEFAULT_EXIT75_BACKOFF_MS = 1500;
const FORBIDDEN_ARGS = new Set(['--allow-network', '--yes', '--yolo']);

export function buildSubagentEnv(sourceEnv = process.env, { includeProviderKeys = true } = {}) {
  const env = {};
  const names = includeProviderKeys
    ? [...ALLOWED_ENV_VARS, ...PROVIDER_KEY_ENV_VARS]
    : [...ALLOWED_ENV_VARS];

  for (const name of names) {
    const val = sourceEnv[name];
    if (typeof val === 'string' && val.length > 0) {
      env[name] = val;
    }
  }
  return env;
}

export function isAllowlistedLane(lane) {
  if (!lane || typeof lane !== 'object') return false;
  if (typeof lane.profile !== 'string' || typeof lane.model !== 'string') return false;
  if (lane.profile.toLowerCase().includes('fortytwo')) return false;
  return FREE_LANE_ALLOWLIST.some(
    (allowed) => allowed.profile === lane.profile && allowed.model === lane.model
  );
}

function laneCooldownKey(lane) {
  return lane.name || `${lane.profile}:${lane.model}`;
}

function readCooldown(cooldowns, lane) {
  if (!cooldowns) return 0;
  const byName = lane.name;
  const byPair = `${lane.profile}:${lane.model}`;
  if (cooldowns instanceof Map) {
    return cooldowns.get(byName) ?? cooldowns.get(byPair) ?? 0;
  }
  if (typeof cooldowns === 'object') {
    return cooldowns[byName] ?? cooldowns[byPair] ?? 0;
  }
  return 0;
}

function writeCooldown(cooldowns, lane, untilMs) {
  if (!cooldowns) return;
  const key = laneCooldownKey(lane);
  if (cooldowns instanceof Map) {
    cooldowns.set(key, untilMs);
  } else if (typeof cooldowns === 'object') {
    cooldowns[key] = untilMs;
  }
}

export function parseRetryAfterMs(text, now = Date.now()) {
  if (!text || typeof text !== 'string') return DEFAULT_COOLDOWN_MS;

  const retryHeader = text.match(/retry-after\s*[:=]\s*(\d+)/i);
  if (retryHeader) {
    const secs = Number(retryHeader[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(secs * 1000, 24 * 60 * 60 * 1000);
    }
  }

  const retryIn = text.match(/retry\s+in\s+(?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:(\d+(?:\.\d+)?)s)?/i);
  if (retryIn && (retryIn[1] || retryIn[2] || retryIn[3])) {
    const hours = Number(retryIn[1] || 0);
    const minutes = Number(retryIn[2] || 0);
    const seconds = Number(retryIn[3] || 0);
    const totalMs = Math.round(((hours * 3600) + (minutes * 60) + seconds) * 1000);
    if (totalMs > 0) {
      return Math.min(totalMs, 24 * 60 * 60 * 1000);
    }
  }

  if (Number.isFinite(now)) {
    return DEFAULT_COOLDOWN_MS;
  }
  return DEFAULT_COOLDOWN_MS;
}

export function isQuotaFailure({ exitCode = null, outcome = null, text = '' } = {}) {
  if (exitCode === 429) return true;
  if (exitCode === 0 && outcome === 'completed') return false;
  if (!text || typeof text !== 'string') return false;
  return /\b429\b|rate[\s_-]*limit|quota[\s_-]*(?:exceeded|exhausted|limit|reached)|resource_exhausted|too many requests|free-models-per-day/i.test(text);
}

export function buildFixPrompt({ item, check, conventions = '' } = {}) {
  if (!item || typeof item.file !== 'string' || !item.file.trim() || typeof item.kind !== 'string' || !item.kind.trim()) {
    throw new SurgeonError('Item file and kind are required for buildFixPrompt');
  }

  const checkObj = check && typeof check === 'object' ? check : null;
  const checkCmd = checkObj ? (checkObj.cmd || 'npm test') : (typeof check === 'string' && check.trim() ? check.trim() : 'npm test');
  const exitCode = checkObj && checkObj.exitCode !== undefined && checkObj.exitCode !== null ? checkObj.exitCode : 'unknown';
  const rawError = checkObj
    ? (checkObj.stderr || checkObj.output || checkObj.summary || item.error || '')
    : (item.error || '');
  const errorStr = String(rawError);
  const cappedError = errorStr.length > 2000 ? errorStr.slice(0, 2000) + '...' : errorStr;
  const redactedError = redact(cappedError);
  const silencerText = redact(String(item.raw || item.silencer || 'none'));
  const redactedConventions = conventions ? redact(String(conventions)).slice(0, 2000) : 'None provided.';

  return [
    '# Grave Shift — Fix Silenced Failure',
    '',
    '## Item Details',
    `- ID: ${item.id || 'unknown'}`,
    `- Lane: ${item.lane || 'unknown'}`,
    `- File: ${item.file}${item.line ? `:${item.line}` : ''}`,
    `- Kind: ${item.kind}`,
    `- Removed silencer: ${silencerText}`,
    '',
    '## Deterministic Check Failure',
    `- Check Command: ${checkCmd}`,
    `- Exit Code: ${exitCode}`,
    `- Error Excerpt:`,
    '```',
    redactedError || '(no stderr captured)',
    '```',
    '',
    '## Target Repository Conventions',
    redactedConventions,
    '',
    '## Hard Constraints (must follow all)',
    '1. Fix the root cause of the failure; do not re-add or add any suppression.',
    '2. No `NOSONAR`, `eslint-disable`, `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, `as any`, `.skip`, `.only`, or hollow tests.',
    '3. Do not weaken lint, TypeScript, Sonar, or test configs.',
    '4. No dependency changes, no network access, no unrelated file edits.',
    '5. Run the check command before finishing and confirm it exits 0.'
  ].join('\n');
}

export function parseResultJson(text) {
  const empty = {
    sessionId: null,
    outcome: null,
    exitCode: null,
    exitClassification: null,
    finalText: null,
    tools: null,
    usage: null,
    parsed: null
  };
  if (!text || typeof text !== 'string') {
    return empty;
  }

  let parsed;
  try {
    parsed = parseJsonLoose(text);
  } catch {
    return empty;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return empty;
  }

  const outcome = typeof parsed.outcome === 'string'
    ? parsed.outcome
    : (parsed.outcome && typeof parsed.outcome.status === 'string' ? parsed.outcome.status : null);

  const rawExit = parsed.exit_code !== undefined ? parsed.exit_code : parsed.exitCode;
  const exitCode = typeof rawExit === 'number' ? rawExit : null;
  const usageRaw = parsed.usage || null;

  return {
    sessionId: parsed.session_id || parsed.sessionId || null,
    outcome,
    exitCode,
    exitClassification: parsed.exit_classification || parsed.exitClassification || null,
    finalText: parsed.final_text ?? parsed.finalText ?? null,
    tools: Array.isArray(parsed.tools) ? parsed.tools : null,
    usage: usageRaw ? (summarizeUsage(usageRaw) || usageRaw) : null,
    parsed
  };
}

export function chooseLane({ modelLanes, cooldowns = {}, now = Date.now() } = {}) {
  const candidates = Array.isArray(modelLanes) ? modelLanes : FREE_LANE_ALLOWLIST;
  const freeLanes = candidates.filter(isAllowlistedLane);

  if (freeLanes.length === 0) {
    return { lane: null, waitUntil: null, reason: 'no_free_lanes' };
  }

  let earliestExpiry = Infinity;
  for (const lane of freeLanes) {
    const expiry = readCooldown(cooldowns, lane);
    if (!expiry || now >= expiry) {
      return { lane, waitUntil: null, reason: null };
    }
    if (expiry < earliestExpiry) {
      earliestExpiry = expiry;
    }
  }

  return {
    lane: null,
    waitUntil: Number.isFinite(earliestExpiry) ? earliestExpiry : now + DEFAULT_COOLDOWN_MS,
    reason: 'all_lanes_cooling'
  };
}

function assertSafeExtraArgs(extraArgs) {
  if (!Array.isArray(extraArgs)) {
    throw new SurgeonError('extraArgs must be an array');
  }
  for (const arg of extraArgs) {
    if (typeof arg !== 'string') {
      throw new SurgeonError(`extraArgs entry must be a string, got ${typeof arg}`);
    }
    if (
      FORBIDDEN_ARGS.has(arg) ||
      arg.startsWith('--allow-network=') ||
      arg.startsWith('--dangerously-')
    ) {
      throw new SurgeonError(`Forbidden argument in extraArgs: ${arg}`);
    }
  }
}

export function createOmegaRunner({
  bin = null,
  sourceEnv = process.env,
  runnerInstance = null,
  defaultTimeoutMs = 300000
} = {}) {
  const omegaRunner = runnerInstance || new CommandSubagentRunner({ defaultTimeoutMs });

  return async function runWithOmega({
    prompt,
    cwd,
    profile,
    model,
    timeoutSec = 300,
    extraArgs = []
  }) {
    if (!isAllowlistedLane({ profile, model })) {
      throw new SurgeonError(`Forbidden paid or non-allowlisted lane: profile=${profile}, model=${model}`);
    }
    assertSafeExtraArgs(extraArgs);

    const command = Array.isArray(bin) ? bin[0] : (bin || tirionBin());
    const prefixArgs = Array.isArray(bin) ? bin.slice(1) : [];
    const args = [
      ...prefixArgs,
      '--prompt', prompt,
      '--cd', cwd,
      '--format', 'result-json',
      '--prompt-permission-mode', 'fail-on-ask',
      '--timeout', String(timeoutSec),
      '--build-provider-profile', profile,
      '--build-base-model', model,
      ...extraArgs
    ];

    const env = buildSubagentEnv(sourceEnv);
    const sandbox = new LocalSandbox({
      mode: 'local',
      root: cwd,
      inheritEnv: false,
      env
    });

    const subagentProfile = createShellSubagentProfile({
      id: `graveshift-surgeon-${profile}`,
      name: `Surgeon (${profile}/${model})`,
      runtime: 'code-agent',
      command,
      args,
      cwd,
      env,
      timeoutMs: Math.round(timeoutSec * 1000)
    });

    const res = await omegaRunner.run({
      task: prompt,
      profile: subagentProfile,
      sandbox,
      cwd,
      env,
      timeoutMs: Math.round(timeoutSec * 1000),
      traceValueFree: true
    });

    return {
      exitCode: res.exitCode,
      timedOut: Boolean(res.timedOut),
      stdout: res.stdout || '',
      stderr: res.stderr || '',
      durationMs: res.durationMs ?? 0,
      status: res.status
    };
  };
}

function isCompletedResult(exitCode, parsedRes) {
  if (exitCode !== 0) return false;
  if (!parsedRes || !parsedRes.parsed) return false;
  const o = parsedRes.outcome;
  if (o === 'completed' || o === 'SUCCESS') return true;
  return o === null && parsedRes.exitCode === 0;
}

export async function fixItem({
  item,
  worktree = null,
  check = null,
  config = null,
  store = null,
  runner = null,
  runnerFactory = null,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = () => Date.now(),
  conventions = '',
  cooldowns = null,
  modelLanes = null,
  cwd = process.cwd(),
  timeoutSec = null,
  maxAttempts = null,
  backoffMs = DEFAULT_EXIT75_BACKOFF_MS,
  bin = null
} = {}) {
  if (!item || typeof item.file !== 'string' || !item.file.trim() || typeof item.kind !== 'string' || !item.kind.trim()) {
    throw new SurgeonError('Item file and kind are required for fixItem');
  }

  const nowFn = typeof now === 'function' ? now : () => Number(now);
  const worktreePath = typeof worktree === 'string'
    ? worktree
    : (worktree && typeof worktree.path === 'string' ? worktree.path : cwd);

  const effectiveLanes = config?.modelLanes || modelLanes || FREE_LANE_ALLOWLIST;
  const allowedLanes = effectiveLanes.filter(isAllowlistedLane);
  if (allowedLanes.length === 0) {
    return {
      ok: false,
      status: 'DEAD_LETTER',
      itemId: item.id || null,
      attempts: 0,
      sessionId: null,
      usage: null,
      lane: null,
      reason: 'no_free_lanes'
    };
  }

  const effectiveMaxAttempts = maxAttempts
    ?? config?.limits?.maxAttemptsPerItem
    ?? Math.max(2, allowedLanes.length);
  const effectiveTimeoutSec = timeoutSec ?? config?.limits?.tirionTimeoutSec ?? 300;
  const activeCooldowns = cooldowns || {};
  const prompt = buildFixPrompt({ item, check, conventions });

  const execRunner = runner || (typeof runnerFactory === 'function' ? runnerFactory() : createOmegaRunner({ bin, defaultTimeoutMs: effectiveTimeoutSec * 1000 }));

  if (store && item.id) {
    const current = store.getItem(item.id);
    if (current && (current.status === 'PROVEN_FAILING' || current.status === 'STRIPPED')) {
      await store.transition(item.id, 'FIXING', {
        step: 'surgeon.start',
        attempt: 1,
        data: { worktree: worktreePath }
      });
    }
  }

  let attempts = 0;
  let lastSessionId = null;
  let lastUsage = null;
  let lastLane = null;
  let lastReason = 'tirion_failed';
  let laneCursor = 0;

  while (attempts < effectiveMaxAttempts) {
    const rotatedLanes = [
      ...allowedLanes.slice(laneCursor),
      ...allowedLanes.slice(0, laneCursor)
    ];
    const choice = chooseLane({ modelLanes: rotatedLanes, cooldowns: activeCooldowns, now: nowFn() });
    if (!choice.lane) {
      return {
        ok: false,
        status: 'QUOTA_PAUSED',
        itemId: item.id || null,
        attempts,
        waitUntil: choice.waitUntil,
        sessionId: lastSessionId,
        usage: lastUsage,
        lane: lastLane,
        reason: choice.reason || 'all_lanes_cooling',
        cooldowns: activeCooldowns
      };
    }

    const lane = choice.lane;
    lastLane = lane;
    laneCursor = allowedLanes.indexOf(lane);
    attempts++;

    let runRes;
    const callStart = nowFn();
    if (store && item.id) {
      await agentSay(store, {
        agent: 'Tirion',
        itemId: item.id,
        text: `Headless fix via ${lane.profile} / ${lane.model} (attempt ${attempts}, timeout ${effectiveTimeoutSec}s).`
      });
      await store.appendEvent('tirion.launch', {
        itemId: item.id,
        attempt: attempts,
        data: {
          profile: lane.profile,
          model: lane.model,
          lane: lane.name || laneCooldownKey(lane),
          timeoutSec: effectiveTimeoutSec
        }
      });
    }
    try {
      runRes = await execRunner({
        prompt,
        cwd: worktreePath,
        profile: lane.profile,
        model: lane.model,
        timeoutSec: effectiveTimeoutSec,
        extraArgs: []
      });
    } catch (err) {
      runRes = {
        exitCode: 1,
        timedOut: false,
        stdout: '',
        stderr: redact(err.message || String(err)),
        durationMs: Math.max(0, nowFn() - callStart)
      };
    }

    const stdout = runRes.stdout || '';
    const stderr = runRes.stderr || '';
    const parsedRes = parseResultJson(stdout || stderr);
    const sessionId = runRes.sessionId || parsedRes.sessionId || null;
    const usage = runRes.usage || parsedRes.usage || null;
    if (sessionId) lastSessionId = sessionId;
    if (usage) lastUsage = usage;

    const exitCode = runRes.exitCode !== undefined && runRes.exitCode !== null
      ? runRes.exitCode
      : (parsedRes.exitCode !== null ? parsedRes.exitCode : 1);
    const timedOut = Boolean(runRes.timedOut || exitCode === 143);
    const durationMs = runRes.durationMs ?? Math.max(0, nowFn() - callStart);
    const errorText = [stderr, runRes.error || '', exitCode !== 0 ? stdout : ''].filter(Boolean).join('\n');

    if (store && item.id) {
      const tools = Array.isArray(parsedRes.tools) ? parsedRes.tools : [];
      for (const t of tools) {
        await toolCall(store, {
          agent: 'Tirion',
          tool: t.name || t.tool || 'tool',
          args: t.args || t.input || t.arguments || null,
          ok: t.ok !== false && t.error == null,
          result: t.result || t.output || t.error || '',
          durationMs: t.durationMs ?? null,
          itemId: item.id
        });
      }
      const finalText = parsedRes.finalText ? clipChat(parsedRes.finalText, 800) : '';
      await store.appendEvent('tirion.call', {
        itemId: item.id,
        attempt: attempts,
        data: {
          sessionId,
          profile: lane.profile,
          model: lane.model,
          lane: lane.name || laneCooldownKey(lane),
          exitCode,
          timedOut,
          durationMs,
          usage,
          tools: tools.map((t) => ({ name: t.name || t.tool || 'tool' })),
          finalText
        }
      });
      await toolCall(store, {
        agent: 'Tirion',
        tool: 'tirion',
        args: `${lane.profile}/${lane.model}`,
        ok: exitCode === 0 && !timedOut,
        result: finalText || `exit ${exitCode}${timedOut ? ' timed out' : ''}`,
        durationMs,
        itemId: item.id
      });
    }

    const quotaHit = !timedOut && isQuotaFailure({
      exitCode,
      outcome: parsedRes.outcome,
      text: errorText
    });

    if (quotaHit) {
      const waitMs = parseRetryAfterMs(errorText, nowFn());
      const untilMs = nowFn() + waitMs;
      writeCooldown(activeCooldowns, lane, untilMs);
      if (store) {
        await store.setQuota(laneCooldownKey(lane), {
          lastRateLimitAt: new Date(nowFn()).toISOString(),
          cooldownUntil: new Date(untilMs).toISOString()
        });
      }
      lastReason = 'quota_exhausted';
      laneCursor = (laneCursor + 1) % allowedLanes.length;
      continue;
    }

    if (!timedOut && isCompletedResult(exitCode, parsedRes)) {
      if (store) {
        await store.setQuota(laneCooldownKey(lane), {
          attempts: (await store.getQuota()).lanes?.[laneCooldownKey(lane)]?.attempts + 1 || 1,
          successes: (await store.getQuota()).lanes?.[laneCooldownKey(lane)]?.successes + 1 || 1
        });
      }
      return {
        ok: true,
        status: 'FIXED_PENDING_GATE',
        itemId: item.id || null,
        sessionId: lastSessionId,
        usage: lastUsage,
        lane,
        attempts,
        prompt,
        finalText: parsedRes.finalText,
        exitCode: 0,
        durationMs
      };
    }

    if (exitCode === 75) {
      lastReason = 'transient_exit_75';
      if (attempts < effectiveMaxAttempts && backoffMs > 0) {
        await sleep(backoffMs);
      }
      continue;
    }

    if (timedOut) {
      lastReason = 'timeout';
      laneCursor = (laneCursor + 1) % allowedLanes.length;
      continue;
    }

    lastReason = `exit_${exitCode}`;
    laneCursor = (laneCursor + 1) % allowedLanes.length;
  }

  // If all lanes are now cooling after the last quota error, surface QUOTA_PAUSED
  if (lastReason === 'quota_exhausted') {
    const checkNext = chooseLane({ modelLanes: allowedLanes, cooldowns: activeCooldowns, now: nowFn() });
    if (!checkNext.lane && checkNext.reason === 'all_lanes_cooling') {
      return {
        ok: false,
        status: 'QUOTA_PAUSED',
        itemId: item.id || null,
        attempts,
        waitUntil: checkNext.waitUntil,
        sessionId: lastSessionId,
        usage: lastUsage,
        lane: lastLane,
        reason: 'all_lanes_cooling',
        cooldowns: activeCooldowns
      };
    }
  }

  if (store && item.id) {
    const current = store.getItem(item.id);
    if (current && current.status === 'FIXING') {
      await store.transition(item.id, 'DEAD_LETTER', {
        step: 'surgeon.failed',
        attempt: attempts,
        data: { reason: lastReason, sessionId: lastSessionId, usage: lastUsage },
        patch: {
          attempts,
          reason: lastReason,
          tirion: {
            sessionId: lastSessionId,
            profile: lastLane?.profile || null,
            model: lastLane?.model || null,
            usage: lastUsage,
            exitCode: null
          }
        }
      });
    }
  }

  return {
    ok: false,
    status: 'DEAD_LETTER',
    itemId: item.id || null,
    attempts,
    sessionId: lastSessionId,
    usage: lastUsage,
    lane: lastLane,
    reason: lastReason
  };
}
