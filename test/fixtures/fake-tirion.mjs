import fs from 'node:fs';

const mode = process.env.FAKE_TIRION_MODE || 'default';
const args = process.argv.slice(2);

if (mode === 'echo-args') {
  process.stdout.write(JSON.stringify({ args }));
  process.exit(0);
}

if (mode === 'ok') {
  process.stdout.write('\uFEFF' + JSON.stringify({
    schema_version: 1,
    session_id: 'sess_123',
    outcome: { status: 'completed' },
    exit_code: 0,
    exit_classification: 'success',
    turn_ids: [1],
    final_text: 'done',
    stop_reason: 'end_turn',
    tools: { calls: 5, successes: 5, errors: 0, denials: 0 },
    permissions: { mode: 'fail-on-ask', auto_approved: 0, denied: 0 },
    usage: {
      provider: 'google',
      effective_model: 'gemini-3.5-flash-lite',
      model_steps: 3,
      reference_cost_usd_micros: 50000,
      turn: { input_tokens: 100, output_tokens: 50, cached_input_tokens: 10 }
    }
  }));
  process.exit(0);
}

if (mode === 'exit75') {
  process.stdout.write(JSON.stringify({
    schema_version: 1,
    session_id: 'sess_err',
    outcome: { status: 'failed' },
    exit_code: 75
  }));
  process.exit(75);
}

if (mode === 'tree') {
  // Just sleep or spawn child
  spawnChild();
  setTimeout(() => {}, 60000);
}

function spawnChild() {
  const cp = require('node:child_process');
  return cp.spawn(process.execPath, ['-e', 'setInterval(()=>{}, 1000)'], {
    detached: true,
    stdio: 'ignore'
  });
}

// Default command dispatcher
const cmd1 = args[0];
const cmd2 = args[1];

if (cmd1 === 'worktree' && cmd2 === 'add') {
  const slug = args[2] || 'probe-wt';
  let branch = 'tirion/' + slug;
  const branchIdx = args.indexOf('--branch');
  if (branchIdx !== -1 && args[branchIdx + 1]) {
    branch = args[branchIdx + 1];
  }
  process.stdout.write(JSON.stringify({
    schema: 1,
    command: 'worktree.add',
    data: {
      worktrees: [{
        slug,
        status: 'ready',
        branch,
        path: 'C:\\Users\\akash\\Tirion\\Worktrees\\gs-wtprobe\\' + slug,
        start_commit: '16eff1d8...',
        error: null
      }]
    }
  }));
  process.exit(0);
}

if (cmd1 === 'worktree' && cmd2 === 'list') {
  process.stdout.write(JSON.stringify({
    schema: 1,
    command: 'worktree.list',
    data: [{
      slug: 'probe-wt',
      branch: 'tirion/probe-wt',
      path: 'C:/Users/akash/Tirion/Worktrees/gs-wtprobe/probe-wt',
      dirty: 0,
      ahead: 0,
      kept: true
    }]
  }));
  process.exit(0);
}

if (cmd1 === 'worktree' && cmd2 === 'remove') {
  const slug = args[2] || 'probe-wt';
  process.stdout.write(JSON.stringify({
    schema: 1,
    command: 'worktree.remove',
    data: {
      worktrees: [{
        slug,
        status: 'removed',
        path: 'C:\\Users\\akash\\Tirion\\Worktrees\\gs-wtprobe\\' + slug,
        error: null
      }]
    }
  }));
  process.exit(0);
}

if (cmd1 === 'secrets' && cmd2 === 'scan') {
  // Find where '--' is or check args
  let target = '.';
  const dashDashIdx = args.indexOf('--');
  if (dashDashIdx !== -1 && args[dashDashIdx + 1]) {
    target = args[dashDashIdx + 1];
  } else {
    // legacy fallback
    const nonFlagArgs = args.filter(a => !a.startsWith('-'));
    if (nonFlagArgs.length > 0) {
      target = nonFlagArgs[nonFlagArgs.length - 1];
    }
  }

  process.stdout.write(JSON.stringify({
    schema: 1,
    command: 'secrets.scan',
    data: {
      outcome: 'findings',
      target,
      scanned_files: 3,
      processed_files: 3,
      selected_files: 3,
      incomplete_files: 0,
      findings: [{
        path: 'leak.js',
        rule_id: 'openrouter-api-key',
        rspec_key: 'S7584',
        provider: 'OpenRouter API Key',
        origin: 'sonar',
        name: 'OpenRouter API Key',
        byte_start: 61,
        byte_end: 134,
        line: 1,
        byte_column: 62,
        unicode_column: 62
      }],
      reviewed_examples: [],
      omitted_findings: 0
    }
  }));
  process.exit(0);
}

if (cmd1 === 'savings') {
  process.stdout.write(JSON.stringify({
    schema: 1,
    command: 'savings.report',
    data: {
      accounting_schema_version: 1,
      scope: { kind: 'workspace', root: '.', workspaces: 1, folders: 1, chats: 0 },
      byte_totals: { model_input: 24504980, model_output: 0 },
      estimated_usd_micros: 467440,
      estimated_part_usd_micros: -161,
      measured_part_usd_micros: 467601,
      usd_coverage: { priced_events: 131, eligible_events: 131, not_applicable_events: 1 }
    }
  }));
  process.exit(0);
}

process.stdout.write(JSON.stringify({ schema: 1, args }));
process.exit(0);
