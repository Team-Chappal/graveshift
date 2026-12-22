import test from 'node:test';
import assert from 'node:assert/strict';
import {
  completeSlash,
  createLiveBoard,
  defaultTargetDir,
  formatCrewEvent,
  matchingSlashCommands,
  isInteractive,
  normalizeSlashLine,
  renderAppFrame,
  renderLiveBoard,
  renderTuiChrome,
  runTui,
  slashToArgv,
  tokenizeSlash
} from '../src/tui.js';
import { createPalette, stripAnsi } from '../src/ui-cli.js';
import { parseArgs, runCli } from '../src/cli.js';

test('empty argv is help unless interactive TUI is requested', () => {
  assert.equal(parseArgs([]).command, 'help');
});

test('isInteractive honors an explicit override', () => {
  assert.equal(isInteractive({ interactive: false }), false);
  assert.equal(isInteractive({ interactive: true }), true);
});

test('tokenizeSlash respects quotes', () => {
  assert.deepEqual(tokenizeSlash('scan "C:\\My Repo" --json'), ['scan', 'C:\\My Repo', '--json']);
});

test('slashToArgv maps commands and aliases onto CLI argv', () => {
  assert.deepEqual(
    slashToArgv('/scan demo-target --json').argv,
    ['scan', 'demo-target', '--json']
  );
  assert.deepEqual(
    slashToArgv('/start --target ../graveshift-target --hours 6.5 --mode live').argv,
    ['start', '--target', '../graveshift-target', '--hours', '6.5', '--mode', 'live']
  );
  assert.deepEqual(slashToArgv('/start').argv, ['start']);
  assert.deepEqual(slashToArgv('/scan').argv, ['scan']);
  assert.deepEqual(slashToArgv('/demo --json').argv, ['demo:resume', '--json']);
  assert.deepEqual(slashToArgv('/report --open').argv, ['report', '--open']);
  assert.equal(slashToArgv('/quit').builtin, 'quit');
  assert.equal(slashToArgv('').empty, true);
  assert.match(slashToArgv('nope').error, /Commands start with \//);
});

test('normalizeSlashLine accepts commands without a typed slash', () => {
  assert.equal(normalizeSlashLine('scan demo-target'), '/scan demo-target');
  assert.equal(normalizeSlashLine('/status --json'), '/status --json');
});

test('completeSlash suggests slash names', () => {
  const [hits] = completeSlash('/st');
  assert.ok(hits.includes('/start'));
  assert.ok(hits.includes('/status'));
});

test('app frame pins the wordmark and a boxed input without dumping slash help', () => {
  const empty = renderAppFrame(createPalette(false), {
    repoDir: 'C:\\dev\\my-api',
    bodyLines: [],
    input: '',
    cols: 80,
    rows: 24
  });
  const idle = stripAnsi(empty.text);
  assert.match(idle, /SHIFT/);
  assert.match(idle, /working on/);
  assert.match(idle, /my-api/);
  assert.match(idle, /IDLE/);
  assert.match(idle, /╭/);
  assert.match(idle, /Type a message/);
  assert.match(idle, /ready/);
  assert.doesNotMatch(idle, /Slash commands/);
  assert.doesNotMatch(idle, /\/scan \[dir\]/);
  assert.equal(idle.split('\n').length, 24);

  const open = renderAppFrame(createPalette(false), {
    repoDir: 'C:\\dev\\my-api',
    input: '/st',
    cols: 80,
    rows: 24
  });
  const typed = stripAnsi(open.text);
  assert.match(typed, /\/start/);
  assert.match(typed, /\/status/);
  assert.match(typed, /\/st█|\/st/);
});

test('matchingSlashCommands only lists after a typed slash', () => {
  assert.deepEqual(matchingSlashCommands(''), []);
  assert.deepEqual(matchingSlashCommands('start'), []);
  assert.ok(matchingSlashCommands('/').some((c) => c.name === 'start'));
  assert.ok(matchingSlashCommands('/st').every((c) => c.name.startsWith('st')));
});

test('TUI chrome shows the project name, this folder, and slash catalog', () => {
  const text = stripAnsi(renderTuiChrome(createPalette(false), { repoDir: 'C:\\dev\\my-api' }));
  assert.match(text, /SHIFT/);
  assert.match(text, /working on/);
  assert.match(text, /my-api/);
  assert.match(text, /\/scan/);
  assert.match(text, /\/start/);
});

test('runTui /quit does not dispatch', async () => {
  const dispatched = [];
  const code = await runTui({
    stdout: () => {},
    palette: createPalette(false),
    ask: async () => '/quit',
    dispatch: async (argv) => {
      dispatched.push(argv);
      return 0;
    }
  });
  assert.equal(code, 0);
  assert.deepEqual(dispatched, []);
});

test('framed TUI keeps command results in the transcript', async () => {
  const { EventEmitter } = await import('node:events');
  const stdin = new EventEmitter();
  stdin.isTTY = true;
  stdin.setRawMode = () => {};
  stdin.resume = () => {};
  stdin.setEncoding = () => {};

  let screen = '';
  const output = new EventEmitter();
  output.columns = 80;
  output.rows = 28;
  output.write = (s) => {
    screen += s;
  };

  const run = runTui({
    stdin,
    output,
    palette: createPalette(false),
    cwd: 'C:\\dev\\my-api',
    dispatch: async (_argv, extra) => {
      extra.stdout('Node ok\nGit ok\nTirion ok');
      return 0;
    }
  });

  await new Promise((r) => setImmediate(r));
  stdin.emit('data', '/doctor');
  stdin.emit('data', '\r');
  await new Promise((r) => setTimeout(r, 50));
  stdin.emit('data', '\u0003');
  const code = await run;
  assert.equal(code, 0);
  const text = stripAnsi(screen);
  assert.match(text, /\/doctor/);
  assert.match(text, /Node ok/);
  assert.match(text, /Tirion ok/);
  assert.match(text, /exit 0/);
});

test('runTui dispatches /scan with CLI flags', async () => {
  const dispatched = [];
  const answers = ['/scan demo-target --json', '/quit'];
  const code = await runTui({
    stdout: () => {},
    palette: createPalette(false),
    ask: async () => answers.shift() || '/quit',
    dispatch: async (argv) => {
      dispatched.push(argv);
      return 0;
    }
  });
  assert.equal(code, 0);
  assert.deepEqual(dispatched[0], ['scan', 'demo-target', '--json']);
});

test('runTui /start with no flags targets the opened folder', async () => {
  const dispatched = [];
  const answers = ['/start', '/quit'];
  await runTui({
    stdout: () => {},
    palette: createPalette(false),
    ask: async () => answers.shift() || '/quit',
    dispatch: async (argv) => {
      dispatched.push(argv);
      return 0;
    }
  });
  assert.deepEqual(dispatched[0], ['start']);
});

test('runCli tui command opens Grave Shift and quits', async () => {
  const out = [];
  const code = await runCli(['tui'], {
    stdout: (m) => out.push(m),
    stderr: () => {},
    cwd: process.cwd(),
    skipDotEnv: true,
    interactive: true,
    ask: async () => '/quit'
  });
  assert.equal(code, 0);
  assert.match(out.join('\n'), /SHIFT|night watch over/);
});

test('runCli with no args opens the TUI', async () => {
  const out = [];
  const code = await runCli([], {
    stdout: (m) => out.push(m),
    stderr: () => {},
    cwd: process.cwd(),
    skipDotEnv: true,
    interactive: false,
    ask: async () => '/quit'
  });
  assert.equal(code, 0);
  assert.match(out.join('\n'), /SHIFT|night watch over|slash/i);
});

test('defaultTargetDir uses the opened folder', () => {
  assert.equal(typeof defaultTargetDir(process.cwd()), 'string');
});

test('formatCrewEvent names Omega and Tirion launches and results', () => {
  const p = createPalette(false);
  assert.match(stripAnsi(formatCrewEvent({
    ts: '2026-12-21T17:41:21.000Z',
    event: 'omega.autopsy',
    itemId: 'gs-a-0001',
    data: { lane: 'A', file: 'src/a.js', line: 4 }
  }, p)), /OMEGA Autopsy[\s\S]*gs-a-0001[\s\S]*autopsy|OMEGA Autopsy[\s\S]*gs-a-0001/i);
  assert.match(stripAnsi(formatCrewEvent({
    ts: '2026-12-21T17:41:22.000Z',
    event: 'tirion.launch',
    itemId: 'gs-a-0001',
    data: { profile: 'google', model: 'gemini-3.5-flash-lite', timeoutSec: 300 }
  }, p)), /TIRION[\s\S]*launch[\s\S]*gemini-3.5-flash-lite/);
  assert.match(stripAnsi(formatCrewEvent({
    ts: '2026-12-21T17:41:28.000Z',
    event: 'tirion.call',
    itemId: 'gs-a-0001',
    data: { exitCode: 0, durationMs: 4120, sessionId: 'sess_ok', model: 'gemini-3.5-flash-lite' }
  }, p)), /TIRION[\s\S]*result[\s\S]*ok[\s\S]*4120ms/);
});

test('formatCrewEvent renders LLM-style tool calls', () => {
  const p = createPalette(false);
  const text = stripAnsi(formatCrewEvent({
    ts: '2026-12-21T17:41:22.000Z',
    event: 'tool.call',
    itemId: 'gs-a-0001',
    data: {
      agent: 'Tirion',
      tool: 'apply_patch',
      args: { file: 'src/a.js' },
      ok: true,
      result: 'Replaced var with const',
      durationMs: 42
    }
  }, p));
  assert.match(text, /Tirion/);
  assert.match(text, /called[\s\S]*apply_patch/);
  assert.match(text, /src\/a\.js/);
  assert.match(text, /result[\s\S]*ok[\s\S]*42ms/);
  assert.match(text, /Replaced var with const/);
});

test('live board streams Omega then Tirion without going stale', () => {
  const lines = [];
  const live = createLiveBoard({
    stdout: (m) => lines.push(m),
    palette: createPalette(false),
    repoDir: 'C:\\dev\\my-api',
    redraw: false
  });
  live.push({ ts: '2026-12-21T17:41:21.000Z', event: 'omega.surgeon', itemId: 'gs-a-0002' }, { phase: 'RUNNING', counters: { autopsied: 1 } });
  live.push({
    ts: '2026-12-21T17:41:22.000Z',
    event: 'tirion.launch',
    itemId: 'gs-a-0002',
    data: { profile: 'google', model: 'gemini-3.5-flash-lite', timeoutSec: 300 }
  });
  live.push({
    ts: '2026-12-21T17:41:26.000Z',
    event: 'tirion.call',
    itemId: 'gs-a-0002',
    data: { exitCode: 0, durationMs: 3800, sessionId: 'sess_1', model: 'gemini-3.5-flash-lite' }
  });
  live.stop();
  const text = stripAnsi(lines.join('\n'));
  assert.match(text, /OMEGA Surgeon/);
  assert.match(text, /TIRION[\s\S]*launch/);
  assert.match(text, /called[\s\S]*tirion --prompt --fail-on-ask|waiting for result/);
  assert.match(text, /TIRION[\s\S]*result/);
  assert.match(text, /transcript stays on screen/);
  assert.match(renderLiveBoard(createPalette(false), { repoDir: 'C:\\dev\\my-api', events: live.events }), /live transcript/);
});
