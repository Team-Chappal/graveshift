import readline from 'node:readline/promises';
import { loadConfig } from './config.js';
import { createPalette } from './ui-cli.js';

const LIVE_COMMANDS = new Set(['start', 'resume', 'demo:resume']);

export function isInteractive(io = {}) {
  if (typeof io.interactive === 'boolean') return io.interactive;
  return Boolean(process.stdin.isTTY && process.stdout.isTTY);
}

export function defaultTargetDir(cwd) {
  try {
    const cfg = loadConfig({ cwd });
    return cfg?.target?.dir || '.';
  } catch {
    return '.';
  }
}

export const SLASH_COMMANDS = [
  { name: 'scan', usage: '/scan [dir] [--json]', hint: 'Audit this folder ($0)' },
  { name: 'doctor', usage: '/doctor [--json]', hint: 'Node, Git, Tirion, gh, keys' },
  { name: 'init', usage: '/init [--force]', hint: 'Write graveshift.config.local.json here' },
  { name: 'start', usage: '/start [--hours <n>] [--mode live]', hint: 'Overnight shift on this folder' },
  { name: 'resume', usage: '/resume [--shift-id <id>]', hint: 'Continue from last checkpoint' },
  { name: 'status', usage: '/status [--json]', hint: 'Phase, counters, inbox' },
  { name: 'report', usage: '/report [--open] [--shift-id <id>]', hint: 'Morning report from the ledger' },
  { name: 'demo', usage: '/demo [--json]', hint: 'Offline pull-the-plug demo', alias: 'demo:resume' },
  { name: 'ui', usage: '/ui [--port 4319] [--open]', hint: 'Live dashboard on 127.0.0.1' },
  { name: 'mcp', usage: '/mcp', hint: 'Stdio MCP server for AI tools' },
  { name: 'help', usage: '/help', hint: 'This catalog' },
  { name: 'clear', usage: '/clear', hint: 'Clear the log' },
  { name: 'quit', usage: '/quit', hint: 'Leave Grave Shift' }
];

const ALIASES = {
  demo: 'demo:resume',
  'demo:resume': 'demo:resume',
  dashboard: 'ui',
  q: 'quit',
  exit: 'quit',
  menu: 'help',
  '?': 'help'
};

const KNOWN = new Set([
  ...SLASH_COMMANDS.map((c) => c.name),
  ...Object.keys(ALIASES),
  'demo:resume'
]);

export function tokenizeSlash(line) {
  const out = [];
  let cur = '';
  let quote = null;
  const s = String(line ?? '');
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (cur) {
        out.push(cur);
        cur = '';
      }
      continue;
    }
    cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

export function normalizeSlashLine(line) {
  const trimmed = String(line ?? '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;
  const first = trimmed.split(/\s+/)[0];
  if (KNOWN.has(first)) return `/${trimmed}`;
  return trimmed;
}

export function slashToArgv(line) {
  const normalized = normalizeSlashLine(line);
  if (!normalized) return { empty: true };
  if (!normalized.startsWith('/')) {
    return { error: 'Commands start with /. Try /help' };
  }
  const tokens = tokenizeSlash(normalized.slice(1));
  if (tokens.length === 0) return { empty: true };
  const raw = tokens[0];
  const mapped = ALIASES[raw] || raw;
  if (mapped === 'quit' || mapped === 'help' || mapped === 'clear') {
    return { builtin: mapped, argv: tokens.slice(1) };
  }
  return { argv: [mapped, ...tokens.slice(1)] };
}

export function completeSlash(line) {
  const names = SLASH_COMMANDS.map((c) => `/${c.name}`);
  const prefix = String(line ?? '').split(/\s/)[0];
  const hits = names.filter((n) => n.startsWith(prefix) || n.slice(1).startsWith(prefix));
  return [hits.length ? hits : names, line];
}

function paint(enabled, code, text) {
  return enabled ? `\u001b[${code}m${text}\u001b[39m` : String(text);
}

function paint256(enabled, n, text) {
  return enabled ? `\u001b[38;5;${n}m${text}\u001b[39m` : String(text);
}

export function renderWordmark(p = createPalette()) {
  const on = p.enabled;
  const bone = (s) => paint256(on, 187, s);
  const rust = (s) => paint256(on, 174, s);
  const mist = (s) => paint256(on, 245, s);
  const teal = (s) => paint256(on, 73, s);
  return [
    bone('    ██████   ██████    ████    ██   ██  ███████'),
    bone('   ██       ██   ██  ██  ██   ██   ██  ██'),
    bone('   ██  ███  ██████   ██████   ██   ██  █████'),
    bone('   ██   ██  ██   ██  ██  ██    ██ ██   ██'),
    bone('    ██████  ██   ██  ██  ██     ███    ███████') + rust('   SHIFT'),
    mist('    suppression autopsy') + teal('  ·  Omega + Tirion  ·  $0 silencers')
  ].join('\n');
}

export function renderTuiChrome(p = createPalette(), { repoDir = process.cwd() } = {}) {
  const on = p.enabled;
  const rule = paint256(on, 238, '─'.repeat(58));
  const slash = (s) => paint256(on, 73, s);
  const dim = (s) => paint(on, '90', s);
  const names = SLASH_COMMANDS.filter((c) => !['help', 'clear', 'quit'].includes(c.name))
    .map((c) => slash(`/${c.name}`))
    .join(dim('  '));
  return [
    '',
    renderWordmark(p),
    `    ${dim('working on')}  ${paint256(on, 187, repoDir)}`,
    paint256(on, 238, `    ${rule}`),
    `    ${names}`,
    `    ${dim('this folder is the repo   /start with no flags   /help')}`,
    paint256(on, 238, `    ${rule}`),
    ''
  ].join('\n');
}

export function renderSlashHelp(p = createPalette()) {
  const on = p.enabled;
  const slash = (s) => paint256(on, 73, s);
  const lines = [p.bold('    Slash commands  (flags match the CLI)')];
  for (const item of SLASH_COMMANDS) {
    lines.push(`    ${slash(item.usage.padEnd(48))} ${p.dim(item.hint)}`);
  }
  lines.push('');
  lines.push(p.dim('    this directory is the target. examples'));
  lines.push(p.dim('      /scan'));
  lines.push(p.dim('      /doctor'));
  lines.push(p.dim('      /start'));
  lines.push(p.dim('      /start --hours 6.5 --mode live'));
  lines.push(p.dim('      /report --open'));
  return lines.join('\n');
}

function clock(ts) {
  try {
    const d = ts ? new Date(ts) : new Date();
    if (Number.isNaN(d.getTime())) return '--:--:--';
    return d.toISOString().slice(11, 19);
  } catch {
    return '--:--:--';
  }
}

function elapsedLabel(startedAt, nowMs = Date.now()) {
  const start = startedAt ? new Date(startedAt).getTime() : nowMs;
  if (!Number.isFinite(start)) return '0s';
  const sec = Math.max(0, Math.floor((nowMs - start) / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

function argLine(args) {
  if (args == null || args === '') return '';
  const s = typeof args === 'string'
    ? args
    : (() => {
      try {
        return JSON.stringify(args);
      } catch {
        return String(args);
      }
    })();
  return s.split('\n')[0];
}

function toolBox(p, { tool, args, ok, result, durationMs, pending = false }) {
  const on = p.enabled;
  const dim = (s) => paint256(on, 238, s);
  const muted = (s) => paint256(on, 245, s);
  const tone = pending
    ? paint256(on, 180, 'calling')
    : (ok === false ? paint256(on, 167, 'failed') : paint256(on, 108, 'ok'));
  const dur = !pending && durationMs != null && Number.isFinite(Number(durationMs))
    ? muted(`  ${Math.round(Number(durationMs))}ms`)
    : '';
  const lines = [
    `    ${paint256(on, 245, 'called')}  ${paint256(on, 73, tool)}`
  ];
  const argsText = argLine(args);
  if (argsText) lines.push(`    ${dim('  args')}    ${muted(argsText)}`);
  if (pending) {
    lines.push(`    ${paint256(on, 180, '  …')}       waiting for result`);
    return lines;
  }
  const resultLines = result
    ? String(result).replace(/\r\n/g, '\n').trim().split('\n').filter(Boolean).slice(0, 8)
    : [];
  lines.push(`    ${paint256(on, 245, 'result')}  ${tone}${dur}`);
  for (const line of resultLines) {
    lines.push(`             ${muted(line)}`);
  }
  return lines;
}

export function shouldShowLiveEvent(ev) {
  const event = ev?.event;
  if (!event || event === 'shift.heartbeat') return false;
  if (event === 'item.transition') {
    const to = ev.to;
    if (!ev.from && to === 'QUEUED') return false;
    return Boolean(to && to !== 'QUEUED');
  }
  return true;
}

function agentHead(p, name, color, ts, itemId) {
  const on = p.enabled;
  const who = paint256(on, color, name);
  const when = paint256(on, 245, clock(ts));
  const id = itemId ? paint256(on, 245, ` · ${itemId}`) : '';
  return `    ${who}${id}  ${when}`;
}

export function formatCrewEvent(ev, p = createPalette()) {
  const on = p.enabled;
  const muted = (s) => paint256(on, 245, s);
  const data = ev?.data && typeof ev.data === 'object' ? ev.data : {};
  const event = ev?.event || '';
  const id = ev?.itemId || '';

  if (event === 'shift.heartbeat') return '';

  if (event === 'agent.say') {
    return [
      agentHead(p, data.agent || 'crew', 187, ev.ts, id),
      `    ${data.text || ''}`
    ].join('\n');
  }

  if (event === 'tool.call') {
    const who = data.agent ? agentHead(p, data.agent, 73, ev.ts, id) : null;
    const box = toolBox(p, {
      tool: data.tool || 'tool',
      args: data.args,
      ok: data.ok !== false,
      result: data.result,
      durationMs: data.durationMs,
      pending: data.pending === true || (data.result == null && data.ok == null)
    });
    return [who, ...box].filter(Boolean).join('\n');
  }

  if (event === 'omega.autopsy') {
    const loc = `${data.file || ''}${data.line ? ':' + data.line : ''}`;
    return [
      agentHead(p, 'OMEGA Autopsy', 73, ev.ts, id),
      `    Reopening ${loc}  lane ${data.lane || '?'}`
    ].join('\n');
  }
  if (event === 'omega.surgeon') {
    return [
      agentHead(p, 'OMEGA Surgeon', 73, ev.ts, id),
      '    Handing the item to Tirion for a headless fix.'
    ].join('\n');
  }
  if (event === 'omega.gate') {
    return [
      agentHead(p, 'OMEGA Gate', 180, ev.ts, id),
      '    Secrets · anti-cheat · tests · then a draft PR.'
    ].join('\n');
  }
  if (event === 'item.transition') {
    return [
      agentHead(p, 'OMEGA', 73, ev.ts, id),
      `    ${ev.from || '∅'} → ${p.bold(String(ev.to || ''))}  ${muted(ev.step || '')}`
    ].join('\n');
  }
  if (event === 'tirion.launch') {
    return [
      agentHead(p, 'TIRION', 174, ev.ts, id),
      `    launch  ${data.profile || ''}/${data.model || ''}`,
      ...toolBox(p, {
        tool: 'tirion --prompt --fail-on-ask',
        args: `timeout ${data.timeoutSec || '?'}s  cwd worktree`,
        pending: true
      })
    ].join('\n');
  }
  if (event === 'tirion.call') {
    const ok = Number(data.exitCode) === 0 && !data.timedOut;
    const sess = data.sessionId ? `session ${String(data.sessionId).slice(0, 24)}` : '';
    const tools = Array.isArray(data.tools) && data.tools.length
      ? data.tools.map((t) => t.name || t.tool || 'tool').join(', ')
      : '';
    const resultBits = [
      ok ? 'ok' : 'fail',
      `exit ${data.exitCode ?? '?'}`,
      sess,
      tools ? `tools ${tools}` : '',
      data.finalText || ''
    ].filter(Boolean).join('\n');
    return [
      agentHead(p, 'TIRION', 174, ev.ts, id),
      `    result  ${data.model || data.profile || ''}`,
      ...toolBox(p, {
        tool: 'tirion',
        args: `${data.profile || ''}/${data.model || ''}`,
        ok,
        result: resultBits,
        durationMs: data.durationMs
      })
    ].join('\n');
  }
  if (event === 'pr.open') {
    return [
      agentHead(p, 'GATE', 180, ev.ts, id),
      `    Draft PR ${data.number || ''}  ${data.url || 'opened'}`
    ].join('\n');
  }
  if (event === 'guard.block') {
    return [
      agentHead(p, 'GATE', 167, ev.ts, id),
      `    blocked  ${data.reason || ev.reason || ''}`
    ].join('\n');
  }
  if (event === 'shift.start') {
    return [
      agentHead(p, 'SHIFT', 187, ev.ts, id),
      `    live  ${data.mode || ''}  ${data.target || ''}`
    ].join('\n');
  }
  if (event === 'shift.resume') {
    return [
      agentHead(p, 'SHIFT', 187, ev.ts, id),
      '    Resumed from the last checkpoint.'
    ].join('\n');
  }
  if (event === 'shift.pause_quota') {
    return [
      agentHead(p, 'OMEGA', 73, ev.ts, id),
      `    Quota pause  ${data.reason || ''}`
    ].join('\n');
  }
  if (event === 'shift.end' || event === 'shift.drain') {
    return [
      agentHead(p, 'SHIFT', 187, ev.ts, id),
      `    ${event === 'shift.end' ? 'ended' : 'drain'}  ${data.reason || ''}`
    ].join('\n');
  }
  if (event === 'error') {
    return [
      agentHead(p, 'ERROR', 167, ev.ts, id),
      `    ${data.stage || ''}  ${data.error || data.message || ''}`
    ].join('\n');
  }
  return `    ${muted(clock(ev?.ts))}  ${event}  ${id}`;
}

export function renderLiveBoard(p = createPalette(), {
  repoDir = process.cwd(),
  phase = 'RUNNING',
  startedAt = null,
  counters = {},
  events = [],
  nowMs = Date.now()
} = {}) {
  const on = p.enabled;
  const dim = (s) => paint(on, '90', s);
  const rule = paint256(on, 238, '─'.repeat(58));
  const c = counters || {};
  const lines = [
    '',
    renderWordmark(p),
    `    ${dim('working on')}  ${paint256(on, 187, repoDir)}`,
    `    ${p.bold(phase)}   elapsed ${elapsedLabel(startedAt, nowMs)}   autopsied ${c.autopsied ?? 0}   PRs ${c.prs ?? 0}   parked ${c.parked ?? 0}`,
    paint256(on, 238, `    ${rule}`),
    dim('    live transcript  Scout · Autopsy · Tirion · Gate')
  ];
  const visible = events.filter((ev) => shouldShowLiveEvent(ev));
  const slice = visible.slice(-24);
  if (slice.length === 0) {
    lines.push(dim('    waiting for the first tick…'));
  } else {
    for (const ev of slice) {
      const block = formatCrewEvent(ev, p);
      if (block) lines.push(block, '');
    }
  }
  lines.push(paint256(on, 238, `    ${rule}`));
  lines.push(dim('    Ctrl+C parks and leaves a resume checkpoint'));
  lines.push('');
  return lines.join('\n');
}

export function createLiveBoard({
  stdout,
  palette,
  repoDir,
  redraw = false,
  now = () => Date.now(),
  intervalMs = 1000
} = {}) {
  const events = [];
  let phase = 'RUNNING';
  let startedAt = new Date(now()).toISOString();
  let counters = {};
  let timer = null;
  let stopped = false;

  const paintBoard = () => {
    if (!redraw || stopped) return;
    stdout('\u001b[2J\u001b[H' + renderLiveBoard(palette, {
      repoDir,
      phase,
      startedAt,
      counters,
      events,
      nowMs: now()
    }));
  };

  const push = (ev, state) => {
    if (ev && typeof ev === 'object') events.push(ev);
    if (events.length > 400) events.splice(0, events.length - 400);
    if (state?.phase) phase = state.phase;
    if (state?.startedAt) startedAt = state.startedAt;
    if (state?.counters) counters = state.counters;
    if (ev?.event === 'shift.end') phase = 'ENDED';
    if (redraw) paintBoard();
    else if (ev && shouldShowLiveEvent(ev)) {
      const block = formatCrewEvent(ev, palette);
      if (block) stdout('\n' + block);
    }
  };

  const startClock = () => {
    if (!redraw || timer) return;
    timer = setInterval(() => {
      if (!stopped) paintBoard();
    }, intervalMs);
    if (typeof timer.unref === 'function') timer.unref();
  };

  const stop = () => {
    stopped = true;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    const dim = (s) => paint(palette.enabled, '90', s);
    stdout(`\n    ${paint256(palette.enabled, 238, '─'.repeat(58))}`);
    stdout(`    ${dim(phase)}  elapsed ${elapsedLabel(startedAt, now())}  autopsied ${counters.autopsied ?? 0}  PRs ${counters.prs ?? 0}  parked ${counters.parked ?? 0}`);
    stdout(`    ${dim('transcript stays on screen — scroll back for every call and result')}\n`);
  };

  startClock();
  if (redraw) {
    stdout('\u001b[2J\u001b[H' + renderLiveBoard(palette, { repoDir, phase, startedAt, counters, events, nowMs: now() }));
  }

  return { push, stop, events };
}

function visLen(s) {
  return String(s).replace(/\u001b\[[0-9;]*m/g, '').length;
}

function clipLine(s, cols) {
  const str = String(s ?? '');
  if (visLen(str) <= cols) return str + ' '.repeat(Math.max(0, cols - visLen(str)));
  let out = '';
  let n = 0;
  for (let i = 0; i < str.length; i += 1) {
    if (str[i] === '\u001b') {
      const m = str.slice(i).match(/^\u001b\[[0-9;]*m/);
      if (m) {
        out += m[0];
        i += m[0].length - 1;
        continue;
      }
    }
    if (n >= cols - 1) break;
    out += str[i];
    n += 1;
  }
  return out;
}

export function matchingSlashCommands(input) {
  const raw = String(input ?? '');
  if (!raw.startsWith('/')) return [];
  const q = raw.slice(1).split(/\s/)[0].toLowerCase();
  return SLASH_COMMANDS.filter((c) => !q || c.name.startsWith(q) || `/${c.name}`.startsWith(`/${q}`));
}

function renderInputBox(p, { input, busy, cols }) {
  const on = p.enabled;
  const focused = Boolean(input) || !busy;
  const edge = (s) => paint256(on, focused ? 73 : 240, s);
  const mist = (s) => paint256(on, 245, s);
  const bone = (s) => paint256(on, 187, s);
  const inner = Math.max(12, cols - 2);
  const showCursor = !busy;
  const prompt = bone(' › ');
  let value;
  if (input) value = prompt + input + (showCursor ? '█' : '');
  else value = prompt + mist('Type a message') + mist('   / for commands');
  const row = clipLine(value + ' '.repeat(inner), inner);
  const blank = ' '.repeat(inner);
  return [
    edge('╭' + '─'.repeat(inner) + '╮'),
    edge('│') + row + edge('│'),
    edge('│') + blank + edge('│'),
    edge('╰' + '─'.repeat(inner) + '╯')
  ];
}

function idleBody(p, w) {
  const on = p.enabled;
  const mist = (s) => paint256(on, 245, s);
  const bone = (s) => paint256(on, 187, s);
  const dim = (s) => paint256(on, 238, s);
  const inner = Math.max(20, w - 8);
  const wrap = (s) => clipLine(`    ${dim('│')}  ${s}`, w);
  return [
    clipLine(`    ${dim('╭' + '─'.repeat(inner) + '╮')}`, w),
    wrap(bone('ready') + mist('  this folder is the overnight target')),
    wrap(''),
    wrap(mist('Transcript fills here — Scout, Autopsy, Tirion, Gate.')),
    wrap(mist('Type / for commands.  /start runs the night.')),
    clipLine(`    ${dim('╰' + '─'.repeat(inner) + '╯')}`, w)
  ];
}

export function renderAppFrame(p = createPalette(), {
  repoDir = process.cwd(),
  bodyLines = [],
  input = '',
  status = '',
  cols = 80,
  rows = 24,
  busy = false
} = {}) {
  const on = p.enabled;
  const dim = (s) => paint(on, '90', s);
  const mist = (s) => paint256(on, 245, s);
  const teal = (s) => paint256(on, 73, s);
  const w = Math.max(40, Number(cols) || 80);
  const h = Math.max(16, Number(rows) || 24);
  const rule = paint256(on, 238, '─'.repeat(w));
  const badge = busy
    ? paint256(on, 180, ' LIVE ')
    : paint256(on, 108, ' IDLE ');

  const word = renderWordmark(p).split('\n').map((line) => clipLine(line, w));
  const headerLines = [
    ...word,
    clipLine(`    ${badge}  ${dim('working on')}  ${paint256(on, 187, repoDir)}`, w),
    clipLine(rule, w)
  ];

  const hits = matchingSlashCommands(input);
  const paletteLines = hits.slice(0, 8).map((c) => clipLine(
    `    ${teal('/' + c.name.padEnd(14))} ${mist(c.hint)}`,
    w
  ));

  const box = renderInputBox(p, { input, busy, cols: w });
  const hint = busy
    ? 'shift running — transcript above · Ctrl+C parks'
    : (input.startsWith('/') ? 'enter to run  ·  tab completes  ·  esc clears' : (status || 'enter runs  ·  esc clears  ·  /quit leaves'));
  const footerLines = [
    ...paletteLines,
    ...box,
    clipLine(`    ${mist(hint)}`, w)
  ];

  const bodyH = Math.max(1, h - headerLines.length - footerLines.length);
  const src = (bodyLines && bodyLines.length) ? bodyLines : idleBody(p, w);
  const slice = src.slice(-bodyH);
  const body = [];
  for (let i = 0; i < bodyH; i += 1) {
    body.push(clipLine(slice[i] ?? '', w));
  }

  return {
    text: [...headerLines, ...body, ...footerLines].join('\n'),
    headerLines: headerLines.length,
    bodyH,
    footerLines: footerLines.length
  };
}

function extraFlags(argv, io) {
  const extra = [];
  if (io.stateDir && !argv.includes('--state-dir')) extra.push('--state-dir', io.stateDir);
  if (io.runsDir && !argv.includes('--runs-dir')) extra.push('--runs-dir', io.runsDir);
  if (io.reportsDir && !argv.includes('--reports-dir')) extra.push('--reports-dir', io.reportsDir);
  return extra;
}

function createAsk(io) {
  if (typeof io.ask === 'function') return io.ask;
  let rl;
  return async (prompt) => {
    if (!rl) {
      rl = readline.createInterface({
        input: io.stdin || process.stdin,
        output: io.output || process.stdout,
        completer: completeSlash
      });
      io._rl = rl;
    }
    const answer = await rl.question(prompt);
    return String(answer ?? '').trim();
  };
}

function closeAsk(io) {
  if (io._rl) {
    io._rl.close();
    io._rl = null;
  }
}

async function handleSlash(line, { stdout, palette, cwd, dispatch, io }) {
  const parsed = slashToArgv(line.startsWith('/') ? line : (line ? `/${line}` : line));
  if (parsed.empty) return { cont: true };
  if (parsed.error) {
    stdout(`    ${parsed.error}`);
    return { cont: true };
  }
  if (parsed.builtin === 'quit') {
    stdout('    night watch over.');
    return { code: 0 };
  }
  if (parsed.builtin === 'help') {
    stdout(renderSlashHelp(palette));
    return { cont: true };
  }
  if (parsed.builtin === 'clear') {
    return { clear: true, cont: true };
  }

  const argv = [...parsed.argv, ...extraFlags(parsed.argv, io)];
  const shown = `/${parsed.argv.join(' ')}`;
  const on = palette.enabled;
  stdout(`    ${paint256(on, 174, 'you')}     ${paint256(on, 187, shown)}`);
  const liveCmd = LIVE_COMMANDS.has(argv[0]);
  let live = null;
  if (liveCmd) {
    live = createLiveBoard({
      stdout,
      palette,
      repoDir: cwd,
      redraw: io.liveRedraw === true,
      now: io.now
    });
  }
  const code = await dispatch(argv, {
    stdout,
    stderr: stdout,
    ...(live ? { onEvent: live.push } : {})
  });
  if (live) live.stop();
  const ok = Number(code) === 0;
  stdout(`    ${paint256(on, ok ? 108 : 167, ok ? 'ok' : 'fail')}     exit ${code}`);
  return { cont: true };
}

async function runScrollingTui(io) {
  const stdout = io.stdout || ((msg) => process.stdout.write(msg + '\n'));
  const palette = io.palette || createPalette();
  const cwd = io.cwd || process.cwd();
  const dispatch = io.dispatch;
  const ask = createAsk(io);
  stdout(renderTuiChrome(palette, { repoDir: cwd }));
  stdout(renderSlashHelp(palette));

  try {
    while (true) {
      const line = await ask(palette.enabled ? '\u001b[38;5;174m    grave\u001b[39m \u001b[38;5;73m/\u001b[39m ' : '    grave / ');
      const res = await handleSlash(line, { stdout, palette, cwd, dispatch, io });
      if (res.code !== undefined) return res.code;
    }
  } finally {
    closeAsk(io);
  }
}

async function runFramedTui(io) {
  const stdin = io.stdin || process.stdin;
  const stream = io.output || process.stdout;
  const palette = io.palette || createPalette();
  const cwd = io.cwd || process.cwd();
  const log = [];
  let input = '';
  let busy = false;
  let closed = false;

  const paint = () => {
    const cols = stream.columns || 80;
    const rows = stream.rows || 24;
    const frame = renderAppFrame(palette, {
      repoDir: cwd,
      bodyLines: log,
      input,
      cols,
      rows,
      busy
    });
    stream.write('\u001b[?25l\u001b[2J\u001b[3J\u001b[H' + frame.text);
  };

  const pushLog = (msg) => {
    const parts = String(msg ?? '').replace(/\r\n/g, '\n').split('\n');
    for (const part of parts) log.push(part);
    if (log.length > 2500) log.splice(0, log.length - 2500);
    paint();
  };

  const stdout = (msg) => pushLog(msg);
  const dispatch = (argv, extra = {}) => io.dispatch(argv, { stdout, stderr: stdout, ...extra });

  const restore = () => {
    if (closed) return;
    closed = true;
    try {
      if (typeof stdin.setRawMode === 'function') stdin.setRawMode(false);
    } catch {
      // ignore
    }
    stream.write('\u001b[?25h\u001b[?1049l');
  };

  stream.write('\u001b[?1049h');
  if (typeof stdin.setRawMode === 'function') stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding('utf8');
  paint();

  const onResize = () => paint();
  stream.on('resize', onResize);

  return new Promise((resolve) => {
    const finish = (code) => {
      stream.off('resize', onResize);
      stdin.off('data', onData);
      restore();
      resolve(code);
    };

    const submit = async () => {
      const line = input.trim();
      input = '';
      paint();
      if (!line || busy) return;
      busy = true;
      paint();
      try {
        const res = await handleSlash(line, { stdout, palette, cwd, dispatch, io });
        if (res.clear) log.length = 0;
        if (res.code !== undefined) {
          finish(res.code);
          return;
        }
      } finally {
        busy = false;
        paint();
      }
    };

    const onData = (chunk) => {
      const s = String(chunk);
      if (s === '\u0003') {
        if (busy) process.emit('SIGINT');
        else finish(0);
        return;
      }
      if (busy) return;
      if (s === '\r' || s === '\n') {
        void submit();
        return;
      }
      if (s === '\u007f' || s === '\b') {
        input = input.slice(0, -1);
        paint();
        return;
      }
      if (s === '\t' && input.startsWith('/')) {
        const hits = matchingSlashCommands(input);
        if (hits.length === 1) input = `/${hits[0].name}`;
        paint();
        return;
      }
      if (s === '\u001b') {
        input = '';
        paint();
        return;
      }
      if (s.startsWith('\u001b')) return;
      if (s >= ' ' && s !== '\u007f') {
        input += s.replace(/\r/g, '');
        paint();
      }
    };

    stdin.on('data', onData);
  });
}

export async function runTui(io = {}) {
  const dispatch = io.dispatch;
  if (typeof dispatch !== 'function') {
    throw new Error('runTui requires io.dispatch(argv)');
  }
  if (typeof io.ask === 'function' || io.frame === false) {
    return runScrollingTui(io);
  }
  const stdin = io.stdin || process.stdin;
  if (typeof stdin.setRawMode === 'function' && stdin.isTTY) {
    return runFramedTui(io);
  }
  return runScrollingTui(io);
}

export const runLauncher = runTui;
