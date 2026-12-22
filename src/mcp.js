import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { loadDotEnv } from './env.js';
import { runDoctor } from './doctor.js';
import { scout } from './scout.js';
import { buildReports } from './reporter.js';
import { redact } from './state.js';

export const MCP_PROTOCOL_VERSION = '2024-11-05';

export const MCP_TOOLS = Object.freeze([
  Object.freeze({
    name: 'graveshift_scan',
    description: 'Run an instant $0 read-only scan on a local directory for quality silencers (NOSONAR, eslint-disable, @ts-ignore, as any, skipped/hollow tests) and env var names.',
    inputSchema: {
      type: 'object',
      properties: {
        targetDir: { type: 'string', description: 'Absolute or relative path to scan (defaults to cwd).' },
        lanes: {
          type: 'object',
          description: 'Optional lane filter { A, B, C } booleans.',
          properties: {
            A: { type: 'boolean' },
            B: { type: 'boolean' },
            C: { type: 'boolean' }
          }
        }
      }
    }
  }),
  Object.freeze({
    name: 'graveshift_doctor',
    description: 'Check local prerequisites (Node, Git, Tirion, gh auth, configured provider key names only, demo fixture). Never returns secret values.',
    inputSchema: {
      type: 'object',
      properties: {
        targetDir: { type: 'string', description: 'Optional target repository path to verify.' }
      }
    }
  }),
  Object.freeze({
    name: 'graveshift_status',
    description: 'Read current Grave Shift state, counters, phase, spend budget, and open approval-inbox count.',
    inputSchema: {
      type: 'object',
      properties: {
        stateDir: { type: 'string', description: 'Optional state directory path.' }
      }
    }
  }),
  Object.freeze({
    name: 'graveshift_inbox',
    description: 'List parked items in approval-inbox.jsonl that need a human decision (needs_secret, protected_path, anti_cheat_blocked, sonar_proof_unavailable, etc.).',
    inputSchema: {
      type: 'object',
      properties: {
        stateDir: { type: 'string', description: 'Optional state directory path.' },
        limit: { type: 'integer', description: 'Maximum entries to return (default 50).' }
      }
    }
  }),
  Object.freeze({
    name: 'graveshift_report',
    description: 'Generate self-contained offline morning-report.html and MORNING_REPORT.md from the verified shift ledger.',
    inputSchema: {
      type: 'object',
      properties: {
        stateDir: { type: 'string' },
        runsDir: { type: 'string' },
        reportsDir: { type: 'string' },
        shiftId: { type: 'string' }
      }
    }
  })
]);

function readJsonSafe(filePath, fallback = null) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function readJsonlSafe(filePath) {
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

function textResult(obj, isError = false) {
  return {
    content: [{ type: 'text', text: JSON.stringify(redact(obj), null, 2) }],
    ...(isError ? { isError: true } : {})
  };
}

export async function callMcpTool(name, args = {}, ctx = {}) {
  const cwd = ctx.cwd || process.cwd();
  const stateDir = args.stateDir ? path.resolve(cwd, args.stateDir) : (ctx.stateDir || path.resolve(cwd, 'state'));
  const runsDir = args.runsDir ? path.resolve(cwd, args.runsDir) : (ctx.runsDir || path.resolve(cwd, 'runs'));
  const reportsDir = args.reportsDir ? path.resolve(cwd, args.reportsDir) : (ctx.reportsDir || path.resolve(cwd, 'reports'));

  try {
    if (name === 'graveshift_scan') {
      const targetDir = args.targetDir ? path.resolve(cwd, args.targetDir) : cwd;
      const res = await scout({ targetDir, lanes: args.lanes || { A: true, B: true, C: true }, includeSonar: false });
      return textResult({
        ok: true,
        targetDir: res.targetDir,
        scannedFiles: res.scannedFiles,
        stats: res.stats,
        envNames: res.envNames,
        topItems: res.items.slice(0, 25).map((i) => ({
          lane: i.lane,
          risk: i.risk,
          kind: i.kind,
          file: i.file,
          line: i.line,
          raw: redact(i.raw)
        })),
        keptJustifiedCount: res.keptJustified.length
      });
    }

    if (name === 'graveshift_doctor') {
      return textResult(runDoctor({ cwd, targetDir: args.targetDir || null }));
    }

    if (name === 'graveshift_status') {
      const state = readJsonSafe(path.join(stateDir, 'shift-state.json'));
      if (!state) {
        return textResult({ ok: false, phase: 'NO_SHIFT', stateDir });
      }
      const inbox = readJsonlSafe(path.join(stateDir, 'approval-inbox.jsonl'));
      const quota = readJsonSafe(path.join(stateDir, 'quota.json'), { lanes: {} });
      return textResult({
        ok: true,
        shiftId: state.shiftId,
        mode: state.mode || 'live',
        phase: state.phase,
        target: state.target,
        counters: state.counters,
        budget: state.budget,
        openInbox: inbox.filter((e) => e.status === 'OPEN').length,
        quotaLanes: quota.lanes || {}
      });
    }

    if (name === 'graveshift_inbox') {
      const limit = Number.isInteger(args.limit) && args.limit > 0 ? Math.min(args.limit, 200) : 50;
      const inbox = readJsonlSafe(path.join(stateDir, 'approval-inbox.jsonl'));
      return textResult({
        ok: true,
        total: inbox.length,
        entries: inbox.slice(-limit)
      });
    }

    if (name === 'graveshift_report') {
      const res = await buildReports({
        stateDir,
        runsDir,
        reportsDir,
        shiftId: args.shiftId || null
      });
      return textResult({
        ok: true,
        htmlPath: res.htmlPath,
        mdPath: res.mdPath,
        kpis: res.data.kpis,
        sonarGate: res.data.sonarGate
      });
    }

    return textResult({ ok: false, error: `Unknown tool: ${name}` }, true);
  } catch (err) {
    return textResult({ ok: false, error: redact(err?.message || String(err)) }, true);
  }
}

export async function handleMcpMessage(msg, ctx = {}) {
  if (!msg || typeof msg !== 'object') {
    return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
  }

  const { id, method, params } = msg;

  // Notifications have no id and require no response
  if (id === undefined && typeof method === 'string' && method.startsWith('notifications/')) {
    return null;
  }

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: 'graveshift-mcp', version: '1.0.0' }
      }
    };
  }

  if (method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} };
  }

  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
  }

  if (method === 'tools/call') {
    const toolName = params?.name;
    const toolArgs = params?.arguments || {};
    if (!toolName || typeof toolName !== 'string') {
      return { jsonrpc: '2.0', id, error: { code: -32602, message: 'Missing tool name' } };
    }
    const result = await callMcpTool(toolName, toolArgs, ctx);
    return { jsonrpc: '2.0', id, result };
  }

  return { jsonrpc: '2.0', id: id ?? null, error: { code: -32601, message: `Method not found: ${method}` } };
}

export function startMcpServer(ctx = {}) {
  loadDotEnv({ cwd: ctx.cwd || process.cwd() });
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  let chain = Promise.resolve();

  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    chain = chain.then(async () => {
      let parsed;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n');
        return;
      }
      const response = await handleMcpMessage(parsed, ctx);
      if (response !== null) {
        process.stdout.write(JSON.stringify(response) + '\n');
      }
    }).catch((err) => {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32603, message: redact(err?.message || String(err)) } }) + '\n');
    });
  });

  return rl;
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
  startMcpServer();
}
