export function shouldUseColor(stream = process.stdout, env = process.env) {
  if (env.NO_COLOR !== undefined && env.NO_COLOR !== '') return false;
  if (env.FORCE_COLOR !== undefined && env.FORCE_COLOR !== '0' && env.FORCE_COLOR !== '') return true;
  return Boolean(stream && stream.isTTY);
}

export function createPalette(enabled = shouldUseColor()) {
  const wrap = (open, close) => (text) => (enabled ? `\u001b[${open}m${text}\u001b[${close}m` : String(text));
  return {
    enabled,
    bold: wrap('1', '22'),
    dim: wrap('2', '22'),
    cyan: wrap('36', '39'),
    green: wrap('32', '39'),
    yellow: wrap('33', '39'),
    red: wrap('31', '39'),
    magenta: wrap('35', '39'),
    blue: wrap('34', '39'),
    gray: wrap('90', '39')
  };
}

export function stripAnsi(text) {
  return String(text ?? '').replace(/\u001b\[[0-9;]*m/g, '');
}

export function banner(title, subtitle, p = createPalette()) {
  const innerWidth = Math.max(48, stripAnsi(title).length + 4, stripAnsi(subtitle).length + 4);
  const top = `╭${'─'.repeat(innerWidth)}╮`;
  const bot = `╰${'─'.repeat(innerWidth)}╯`;
  return [
    p.cyan(top),
    `${p.cyan('│')} ${p.bold(p.cyan(title))}${' '.repeat(Math.max(0, innerWidth - 2 - stripAnsi(title).length))} ${p.cyan('│')}`,
    `${p.cyan('│')} ${p.dim(subtitle)}${' '.repeat(Math.max(0, innerWidth - 2 - stripAnsi(subtitle).length))} ${p.cyan('│')}`,
    p.cyan(bot)
  ].join('\n');
}

export function bar(value, total, width = 18, colorFn = (s) => s, p = createPalette()) {
  const safeTotal = Math.max(1, Number(total) || 1);
  const safeVal = Math.max(0, Math.min(safeTotal, Number(value) || 0));
  const filled = Math.round((safeVal / safeTotal) * width);
  const empty = Math.max(0, width - filled);
  return `${colorFn('█'.repeat(filled))}${p.gray('░'.repeat(empty))}`;
}

export function badge(label, tone = 'info', p = createPalette()) {
  const text = ` ${label} `;
  if (tone === 'ok') return p.bold(p.green(`[${label}]`));
  if (tone === 'warn') return p.bold(p.yellow(`[${label}]`));
  if (tone === 'fail') return p.bold(p.red(`[${label}]`));
  if (tone === 'high') return p.bold(p.red(text.trim()));
  if (tone === 'med') return p.bold(p.yellow(text.trim()));
  if (tone === 'low') return p.dim(p.blue(text.trim()));
  return p.cyan(`[${label}]`);
}

export function formatKvRow(label, value, width = 16, p = createPalette()) {
  return `  ${p.dim(String(label).padEnd(width))} ${value}`;
}

export function renderScanVisual(res, p = createPalette()) {
  const lines = [];
  lines.push(banner('GRAVE SHIFT  ·  $0 SILENCER AUDIT', res.targetDir, p));
  lines.push('');

  const total = res.stats.totalFindings || 0;
  lines.push(
    `  ${p.bold('Files scanned:')} ${p.cyan(String(res.scannedFiles))}   ` +
    `${p.bold('Found:')} ${p.bold(String(total))}   ` +
    `${p.bold('To autopsy:')} ${p.yellow(String(res.stats.queued))}   ` +
    `${p.bold('Justified:')} ${p.green(String(res.stats.keptJustified))}`
  );
  lines.push('');

  lines.push(p.bold('  Lane Breakdown'));
  const maxLane = Math.max(1, res.stats.byLane.A, res.stats.byLane.A2, res.stats.byLane.B, res.stats.byLane.C);
  const laneRows = [
    ['Lane A  (lint)', res.stats.byLane.A, p.cyan],
    ['Lane A2 (sonar)', res.stats.byLane.A2, p.magenta],
    ['Lane B  (types)', res.stats.byLane.B, p.blue],
    ['Lane C  (tests)', res.stats.byLane.C, p.green]
  ];
  for (const [label, count, color] of laneRows) {
    lines.push(`    ${label.padEnd(16)} ${bar(count, maxLane, 20, color, p)}  ${p.bold(String(count))}`);
  }
  lines.push('');

  lines.push(p.bold('  Risk Profile'));
  const maxRisk = Math.max(1, res.stats.byRisk.HIGH, res.stats.byRisk.MEDIUM, res.stats.byRisk.LOW);
  lines.push(`    ${'HIGH'.padEnd(16)} ${bar(res.stats.byRisk.HIGH, maxRisk, 20, p.red, p)}  ${p.bold(String(res.stats.byRisk.HIGH))}`);
  lines.push(`    ${'MEDIUM'.padEnd(16)} ${bar(res.stats.byRisk.MEDIUM, maxRisk, 20, p.yellow, p)}  ${p.bold(String(res.stats.byRisk.MEDIUM))}`);
  lines.push(`    ${'LOW'.padEnd(16)} ${bar(res.stats.byRisk.LOW, maxRisk, 20, p.blue, p)}  ${p.bold(String(res.stats.byRisk.LOW))}`);
  lines.push('');

  lines.push(
    res.envNames.length > 0
      ? `  ${p.bold('Env names (values never read):')} ${p.cyan(res.envNames.join(', '))}`
      : `  ${p.dim('Env names referenced: none')}`
  );

  if (res.items.length > 0) {
    lines.push('');
    lines.push(p.bold('  Findings Queue (top 15)'));
    lines.push(p.dim('  ────────────────────────────────────────────────────────────────────'));
    for (const item of res.items.slice(0, 15)) {
      const riskTag = item.risk === 'HIGH' ? p.red('HIGH  ') : (item.risk === 'MEDIUM' ? p.yellow('MEDIUM') : p.blue('LOW   '));
      const laneTag = p.cyan(String(item.lane).padEnd(2));
      const kindTag = p.bold(String(item.kind).padEnd(16));
      lines.push(`  ${riskTag}  ${laneTag}  ${kindTag}  ${item.file}:${p.dim(String(item.line))}`);
    }
    if (res.items.length > 15) {
      lines.push(p.dim(`  ...and ${res.items.length - 15} more (pass --json for full list)`));
    }
  }
  return lines.join('\n');
}

export function renderDoctorVisual(res, p = createPalette()) {
  const lines = [];
  lines.push(banner('GRAVE SHIFT  ·  DOCTOR', `Platform: ${res.platform}`, p));
  lines.push('');
  for (const c of res.checks) {
    const icon = c.ok ? badge(' OK ', 'ok', p) : (c.required ? badge('FAIL', 'fail', p) : badge('WARN', 'warn', p));
    lines.push(`  ${icon}  ${p.bold(c.name.padEnd(15))} ${c.detail}`);
    if (c.hint) {
      lines.push(`          ${p.dim('↳ ' + c.hint)}`);
    }
  }
  lines.push('');
  const live = res.readyForLive ? p.bold(p.green('● READY')) : p.bold(p.yellow('● NOT READY'));
  const demo = res.readyForDemo ? p.bold(p.green('● READY')) : p.bold(p.red('● MISSING'));
  lines.push(`  Live shift: ${live}     Offline demo: ${demo}`);
  return lines.join('\n');
}

export function renderStatusVisual(summary, p = createPalette()) {
  const lines = [];
  const c = summary.counters || {};
  const phaseColor = summary.phase === 'RUNNING' ? p.green : (summary.phase === 'ENDED' ? p.cyan : p.yellow);
  lines.push(banner(`GRAVE SHIFT  ·  ${summary.shiftId}`, `mode: ${summary.mode}   ·   phase: ${summary.phase}`, p));
  lines.push('');
  lines.push(formatKvRow('Phase', phaseColor(p.bold(summary.phase)), 16, p));
  lines.push(formatKvRow('Target', summary.target?.repo || summary.target?.dir || 'n/a', 16, p));
  lines.push(formatKvRow('Budget', `$${Number(summary.budget?.spentUsd ?? 0).toFixed(4)} / $${Number(summary.budget?.maxUsd ?? 0.05).toFixed(4)}`, 16, p));
  lines.push(formatKvRow('Open inbox', summary.openInbox > 0 ? p.yellow(String(summary.openInbox)) : p.green('0'), 16, p));
  lines.push('');

  const total = Math.max(1, Number(c.queued ?? 0));
  const done = Number(c.deadRemoved ?? 0) + Number(c.prs ?? 0) + Number(c.parked ?? 0) + Number(c.deadLetter ?? 0);
  lines.push(`  ${p.bold('Progress')}  ${bar(done, total, 28, p.green, p)}  ${done}/${c.queued ?? 0}`);
  lines.push('');
  lines.push(
    `  ${p.cyan('Autopsied:')} ${c.autopsied ?? 0}   ` +
    `${p.green('Dead removed:')} ${c.deadRemoved ?? 0}   ` +
    `${p.blue('Draft PRs:')} ${c.prs ?? 0}   ` +
    `${p.yellow('Parked:')} ${c.parked ?? 0}   ` +
    `${p.red('Dead letter:')} ${c.deadLetter ?? 0}`
  );
  return lines.join('\n');
}

export function renderDemoVisual(res, p = createPalette()) {
  const lines = [];
  const verdict = res.ok ? p.bold(p.green('PASS')) : p.bold(p.red('FAIL'));
  const isKill = res.mode === 'demo-kill';
  const title = isKill ? 'GRAVE SHIFT  ·  REAL SIGKILL / TASKKILL DEMO' : 'GRAVE SHIFT  ·  OFFLINE $0 RESUME HARNESS';
  const subtitle = isKill
    ? `${res.shiftId}   ·   ${res.killMethod} pid ${res.killedPid}   ·   $0 tokens`
    : `${res.shiftId}   ·   offline $0 resume harness (simulated exit)`;
  lines.push(banner(title, subtitle, p));
  lines.push('');
  lines.push(`  Result: ${verdict}   ·   Items: ${p.bold(String(res.totalItems))}   (${res.terminalBeforeCount} terminal before kill → ${res.pendingBeforeCount} resumed)`);
  if (isKill && Array.isArray(res.inFlightBefore)) {
    lines.push(`  In-flight at kill: ${res.inFlightBefore.map((i) => `${i.id} (${i.status})`).join(', ')}`);
  }
  lines.push('');
  for (const [k, v] of Object.entries(res.assertions)) {
    lines.push(`  ${v ? badge('PASS', 'ok', p) : badge('FAIL', 'fail', p)}  ${k}`);
  }
  lines.push('');
  lines.push(formatKvRow('Event log', p.dim(res.eventsPath), 14, p));
  lines.push(formatKvRow('Demo report', p.cyan(res.htmlReport), 14, p));
  return lines.join('\n');
}

export function renderHelpVisual(p = createPalette()) {
  const lines = [];
  lines.push(banner('GRAVE SHIFT', 'Green gates that lie — overnight Omega + Tirion crew', p));
  lines.push('');
  lines.push(p.bold('  Quick Commands'));
  lines.push(`    ${p.cyan('graveshift scan')} ${p.dim('[dir] [--json]')}              Instant $0 silencer audit (no API key)`);
  lines.push(`    ${p.cyan('graveshift doctor')} ${p.dim('[--target <dir>] [--live] [--json]')} Check Node, Git, Tirion, runners, baseline & Sonar`);
  lines.push(`    ${p.cyan('graveshift init')} ${p.dim('[--target <dir>] [--force]')}  Write graveshift.config.local.json`);
    lines.push(`    ${p.cyan('graveshift demo:resume')} ${p.dim('[--json]')}             Offline $0 resume harness (simulated exit)`);
    lines.push(`    ${p.cyan('graveshift demo:kill')} ${p.dim('[--json]')}               Real SIGKILL / taskkill pull-the-plug test`);
  lines.push(`    ${p.cyan('graveshift ui')} ${p.dim('[--port 4319] [--open]')}        Live local dashboard (127.0.0.1)`);
  lines.push(`    ${p.cyan('graveshift mcp')}                              Start stdio MCP server for AI tools`);
  lines.push(`    ${p.cyan('graveshift')} / ${p.cyan('graveshift-tui')}           Slash-command TUI (same flags as CLI)`);
  lines.push('');
  lines.push(p.bold('  Shift Lifecycle'));
  lines.push(`    ${p.cyan('graveshift start')} ${p.dim('[--hours <n>] [--mode live|demo]   (this folder, unless --target)')}`);
  lines.push(`    ${p.cyan('graveshift resume')} ${p.dim('[--shift-id <id>] [--state-dir <dir>]')}`);
  lines.push(`    ${p.cyan('graveshift status')} ${p.dim('[--json] [--state-dir <dir>]')}`);
  lines.push(`    ${p.cyan('graveshift report')} ${p.dim('[--open] [--shift-id <id>]')}`);
  return lines.join('\n');
}
