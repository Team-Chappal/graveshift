import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteJson, redact } from './state.js';
import { verifyReceipt } from './guard.js';

export class ReporterError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ReporterError';
  }
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return 'n/a';
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function formatUsd(val) {
  if (!Number.isFinite(val)) return '$0.00';
  if (val === 0) return '$0.00';
  return `$${val.toFixed(4)}`;
}

function readJsonSafe(filePath, fallback = null) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function readJsonlSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, 'utf8');
    const out = [];
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        out.push(JSON.parse(trimmed));
      } catch {
        // Ignore truncated trailing line after hard kill
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function collectReportData({
  state = {},
  events = [],
  receipts = [],
  inbox = [],
  quota = null,
  savings = null,
  title = 'Grave Shift — Morning Report',
  mode = 'live',
  sonarGate = 'NOT_AVAILABLE',
  generatedAt = new Date().toISOString()
} = {}) {
  const safeState = state && typeof state === 'object' ? state : {};
  const items = Object.values(safeState.items || {});
  const safeEvents = Array.isArray(events) ? events : [];
  const safeInbox = Array.isArray(inbox) ? inbox : [];
  const safeReceipts = Array.isArray(receipts) ? receipts : [];

  const receiptsByItem = new Map();
  let receiptsValid = 0;
  let receiptsInvalid = 0;
  for (const r of safeReceipts) {
    if (!r || !r.itemId) continue;
    const verification = verifyReceipt(r);
    if (verification.ok) receiptsValid++;
    else receiptsInvalid++;
    receiptsByItem.set(r.itemId, { ...r, _verified: verification.ok });
  }

  const startedMs = safeState.startedAt ? Date.parse(safeState.startedAt) : NaN;
  const endedMs = safeState.endedAt ? Date.parse(safeState.endedAt) : Date.parse(generatedAt);
  const durationMs = Number.isFinite(startedMs) && Number.isFinite(endedMs) ? Math.max(0, endedMs - startedMs) : null;

  const resumeEvents = safeEvents.filter((e) => e?.event === 'shift.resume');
  const guardBlocks = safeEvents.filter((e) => e?.event === 'guard.block');
  const quotaPauses = safeEvents.filter((e) => e?.event === 'shift.pause_quota');
  const tirionCalls = safeEvents.filter((e) => e?.event === 'tirion.call');
  const errorEvents = safeEvents.filter((e) => e?.event === 'error');
  const totalRedactions = safeEvents.reduce((acc, e) => acc + (Number(e?.redactions) || 0), 0);

  const antiCheatCatches = guardBlocks.filter((e) => e?.data?.reason === 'anti_cheat_blocked').length;
  const protectedPathBlocks = guardBlocks.filter((e) => e?.data?.reason === 'protected_path').length;
  const secretBlocks = guardBlocks.filter((e) => e?.data?.reason === 'needs_secret').length;
  const exit75Retries = tirionCalls.filter((e) => e?.data?.exitCode === 75).length;
  const timeouts = tirionCalls.filter((e) => Boolean(e?.data?.timedOut || e?.data?.exitCode === 143)).length;

  const provenClean = items.filter((i) => i.status === 'PROVEN_CLEAN');
  const provenFixes = items
    .filter((i) => i.status === 'PR_OPENED' || i.status === 'GATED')
    .map((i) => {
      const receipt = receiptsByItem.get(i.id) || null;
      return {
        id: i.id,
        lane: i.lane || 'A',
        file: i.file || '',
        line: i.line ?? null,
        kind: i.kind || '',
        risk: i.risk || 'MEDIUM',
        status: i.status,
        raw: redact(i.raw || ''),
        beforeError: redact(i.check?.summary || ''),
        diffStat: receipt?.after?.diffStat || null,
        receiptSha256: receipt?.receiptSha256 || i.receipt?.sha256 || null,
        receiptVerified: receipt ? receipt._verified : false,
        prNumber: i.pr?.number ?? null,
        prUrl: i.pr?.url ?? null,
        sessionId: i.tirion?.sessionId || receipt?.tirion?.sessionId || null,
        model: i.tirion?.model || receipt?.tirion?.model || null,
        durationMs: receipt?.tirion?.durationMs ?? null,
        flakeRuns: receipt?.after?.flakeRuns || null
      };
    });

  const parkedItems = items.filter((i) => i.status === 'PARKED_NEEDS_USER' || i.status === 'RESTORED_NEEDS_USER');
  const deadLetters = items.filter((i) => i.status === 'DEAD_LETTER');
  const keptJustified = items.filter((i) => i.status === 'KEPT_JUSTIFIED');
  const openItems = items.filter((i) => ['QUEUED', 'STRIPPED', 'SONAR_PROVING', 'PROVEN_FAILING', 'FIXING'].includes(i.status));
  const unstabilizedFlakes = deadLetters.filter((i) => i.classify?.classification === 'FLAKY');

  const needsUser = safeInbox.map((entry) => ({
    id: entry.id || '',
    itemId: entry.itemId || '',
    reason: entry.reason || 'unknown',
    risk: entry.risk || 'MEDIUM',
    file: entry.file || '',
    line: entry.line ?? null,
    snippetRedacted: redact(entry.snippetRedacted || ''),
    suggestedAction: redact(entry.suggestedAction || ''),
    status: entry.status || 'OPEN'
  }));

  const spentUsd = Number(safeState.budget?.spentUsd ?? 0);
  const estimatedSavingsUsd = Number(savings?.estimatedUsd ?? 0);
  const effectiveSonarGate = sonarGate !== 'NOT_AVAILABLE'
    ? sonarGate
    : (provenFixes.find((f) => receiptsByItem.get(f.id)?.sonar?.gate)?.sonar?.gate || 'NOT_AVAILABLE');

  return {
    title,
    mode: safeState.mode || mode,
    shiftId: safeState.shiftId || 'unknown',
    phase: safeState.phase || 'UNKNOWN',
    generatedAt,
    startedAt: safeState.startedAt || null,
    endedAt: safeState.endedAt || null,
    durationMs,
    durationLabel: formatDuration(durationMs),
    target: {
      dir: safeState.target?.dir || null,
      repo: safeState.target?.repo || null,
      baseSha: safeState.target?.baseSha || null
    },
    sonarGate: effectiveSonarGate,
    crashedAndResumed: resumeEvents.length > 0,
    resumeCount: resumeEvents.length,
    kpis: {
      totalItems: items.length,
      autopsied: Number(safeState.counters?.autopsied ?? (provenClean.length + items.filter((i) => i.status === 'PROVEN_FAILING').length)),
      deadRemoved: Number(safeState.counters?.deadRemoved ?? provenClean.length),
      provenFixes: provenFixes.length,
      prsOpened: Number(safeState.counters?.prs ?? items.filter((i) => i.status === 'PR_OPENED').length),
      parked: parkedItems.length,
      keptJustified: keptJustified.length,
      deadLetters: deadLetters.length,
      openRemaining: openItems.length,
      antiCheatCatches,
      spentUsd,
      spentLabel: formatUsd(spentUsd),
      estimatedSavingsUsd,
      savingsLabel: formatUsd(estimatedSavingsUsd)
    },
    needsUser,
    provenFixes,
    provenClean: provenClean.map((i) => ({
      id: i.id,
      lane: i.lane || 'A',
      file: i.file || '',
      line: i.line ?? null,
      kind: i.kind || '',
      raw: redact(i.raw || '')
    })),
    issues: {
      timeouts,
      exit75Retries,
      antiCheatCatches,
      quotaPauses: quotaPauses.length,
      deadLetters: deadLetters.map((i) => ({
        id: i.id,
        file: i.file || '',
        line: i.line ?? null,
        kind: i.kind || '',
        reason: redact(i.reason || 'unknown')
      })),
      unstabilizedFlakes: unstabilizedFlakes.map((i) => i.id),
      errorCount: errorEvents.length,
      openRemaining: openItems.length
    },
    security: {
      protectedPathBlocks,
      secretBlocks,
      secretFindings: guardBlocks
        .filter((e) => e?.data?.reason === 'needs_secret')
        .map((e) => ({ itemId: e.itemId || '', detail: redact(e?.data?.detail || '') })),
      totalRedactions,
      receiptsValid,
      receiptsInvalid,
      windowsConfinementNote: 'On Windows (win32), Omega LocalSandbox does not enforce OS-level network or filesystem confinement. Grave Shift enforces inheritEnv:false, fail-on-ask, tirion secrets scan, protected-path deny lists, regex redaction, anti-cheat diff guards, and draft PRs only. Use WSL2 (Linux) or Docker for OS-level isolation.'
    },
    quota: quota?.lanes || {},
    timeline: safeEvents.slice(-50).map((e) => ({
      ts: e.ts || '',
      event: e.event || '',
      itemId: e.itemId || null,
      from: e.from || null,
      to: e.to || null,
      summary: redact(e?.data?.reason || e?.data?.detail || e?.step || '')
    })),
    eventsCount: safeEvents.length,
    eventsFile: `runs/${safeState.shiftId || 'unknown'}.jsonl`
  };
}

export function renderMarkdown(data) {
  const lines = [];
  const d = data;

  lines.push(`# ${d.title}`);
  lines.push('');
  lines.push(`- **Shift ID:** \`${d.shiftId}\``);
  lines.push(`- **Mode:** \`${d.mode}\``);
  lines.push(`- **Phase:** \`${d.phase}\``);
  lines.push(`- **Started:** ${d.startedAt || 'n/a'} · **Ended:** ${d.endedAt || 'in progress'}`);
  lines.push(`- **Duration:** ${d.durationLabel}`);
  lines.push(`- **Target:** ${d.target.repo || d.target.dir || 'n/a'} (SHA: \`${d.target.baseSha || 'n/a'}\`)`);
  lines.push(`- **Sonar Quality Gate:** \`${d.sonarGate}\``);
  lines.push(`- **Crash / Resume:** ${d.crashedAndResumed ? `YES (${d.resumeCount} resume event(s))` : 'No'}`);
  lines.push('');

  lines.push('## KPI Summary');
  lines.push('');
  lines.push('| Metric | Value |');
  lines.push('|---|---:|');
  lines.push(`| Autopsied | ${d.kpis.autopsied} |`);
  lines.push(`| Dead silencers removed | ${d.kpis.deadRemoved} |`);
  lines.push(`| Real fixes proven (gated / PR) | ${d.kpis.provenFixes} (${d.kpis.prsOpened} draft PRs) |`);
  lines.push(`| Kept justified | ${d.kpis.keptJustified} |`);
  lines.push(`| Parked (needs morning call) | ${d.kpis.parked} |`);
  lines.push(`| Dead letters | ${d.kpis.deadLetters} |`);
  lines.push(`| Anti-cheat catches | ${d.kpis.antiCheatCatches} |`);
  lines.push(`| Tirion spent / reference savings | ${d.kpis.spentLabel} / ${d.kpis.savingsLabel} |`);
  lines.push('');

  lines.push('## Needs Your Morning Call');
  lines.push('');
  if (d.needsUser.length === 0) {
    lines.push('_No items parked in the approval inbox._');
  } else {
    lines.push('| Item | Reason | Risk | Location | Suggested Action |');
    lines.push('|---|---|---|---|---|');
    for (const n of d.needsUser) {
      lines.push(`| \`${n.itemId}\` | \`${n.reason}\` | ${n.risk} | \`${n.file}${n.line ? `:${n.line}` : ''}\` | ${n.suggestedAction || n.snippetRedacted} |`);
    }
  }
  lines.push('');

  lines.push('## Proven Fixes');
  lines.push('');
  if (d.provenFixes.length === 0) {
    lines.push('_No fixes have passed Gate yet._');
  } else {
    lines.push('| Item | Lane | File | Silencer | Diff | Receipt | PR | Model |');
    lines.push('|---|---|---|---|---|---|---|---|');
    for (const f of d.provenFixes) {
      const hash = f.receiptSha256 ? `\`${f.receiptSha256.slice(0, 12)}\` (${f.receiptVerified ? 'verified' : 'INVALID'})` : 'n/a';
      const pr = f.prUrl ? `[#${f.prNumber || 'PR'}](${f.prUrl})` : f.status;
      lines.push(`| \`${f.id}\` | ${f.lane} | \`${f.file}${f.line ? `:${f.line}` : ''}\` | \`${f.kind}\` | ${f.diffStat || 'n/a'} | ${hash} | ${pr} | \`${f.model || 'n/a'}\` |`);
    }
  }
  lines.push('');

  lines.push('## What Went Wrong & Not Done');
  lines.push('');
  lines.push(`- **Timeouts:** ${d.issues.timeouts}`);
  lines.push(`- **Exit-75 transient retries:** ${d.issues.exit75Retries}`);
  lines.push(`- **Anti-cheat catches:** ${d.issues.antiCheatCatches}`);
  lines.push(`- **Quota pauses:** ${d.issues.quotaPauses}`);
  lines.push(`- **Unstabilized flakes:** ${d.issues.unstabilizedFlakes.length}`);
  lines.push(`- **Open / unfinished items:** ${d.issues.openRemaining}`);
  lines.push(`- **Runtime errors logged:** ${d.issues.errorCount}`);
  if (d.issues.deadLetters.length > 0) {
    lines.push('');
    lines.push('### Dead Letters');
    for (const dl of d.issues.deadLetters) {
      lines.push(`- \`${dl.id}\` (\`${dl.file}:${dl.line ?? '?'}\`, \`${dl.kind}\`): ${dl.reason}`);
    }
  }
  lines.push('');

  lines.push('## Sentinel Security Ledger');
  lines.push('');
  lines.push(`- **Protected paths blocked:** ${d.security.protectedPathBlocks}`);
  lines.push(`- **Secret-shaped hits blocked:** ${d.security.secretBlocks}`);
  lines.push(`- **Total redactions applied:** ${d.security.totalRedactions}`);
  lines.push(`- **Receipt hash verification:** ${d.security.receiptsValid} valid / ${d.security.receiptsInvalid} invalid`);
  lines.push(`- **Windows confinement note:** ${d.security.windowsConfinementNote}`);
  lines.push('');

  lines.push('## Timeline & Raw Evidence');
  lines.push('');
  lines.push(`- **Event log:** \`${d.eventsFile}\` (${d.eventsCount} events)`);
  if (d.timeline.length > 0) {
    lines.push('');
    lines.push('```text');
    for (const e of d.timeline.slice(-20)) {
      const transition = e.from || e.to ? ` ${e.from || '∅'} -> ${e.to || '∅'}` : '';
      lines.push(`${e.ts} [${e.event}]${e.itemId ? ` ${e.itemId}` : ''}${transition}${e.summary ? ` — ${e.summary}` : ''}`);
    }
    lines.push('```');
  }
  lines.push('');

  return lines.join('\n');
}

export function renderHtml(data) {
  const d = data;
  const e = escapeHtml;

  const needsRows = d.needsUser.length === 0
    ? '<tr><td colspan="5" class="muted">No items parked in the approval inbox.</td></tr>'
    : d.needsUser.map((n) => `
      <tr>
        <td><code>${e(n.itemId)}</code></td>
        <td><span class="badge warn">${e(n.reason)}</span></td>
        <td><span class="badge ${n.risk === 'HIGH' ? 'danger' : 'neutral'}">${e(n.risk)}</span></td>
        <td><code>${e(n.file)}${n.line ? `:${e(n.line)}` : ''}</code></td>
        <td>${e(n.suggestedAction || n.snippetRedacted)}</td>
      </tr>`).join('\n');

  const fixRows = d.provenFixes.length === 0
    ? '<tr><td colspan="6" class="muted">No fixes have passed Gate yet.</td></tr>'
    : d.provenFixes.map((f) => `
      <tr data-lane="${e(f.lane)}">
        <td><code>${e(f.id)}</code></td>
        <td><span class="badge info">${e(f.lane)}</span></td>
        <td><code>${e(f.file)}${f.line ? `:${e(f.line)}` : ''}</code><div class="sub">${e(f.raw)}</div></td>
        <td>${e(f.diffStat || 'n/a')}<div class="sub">Before: ${e(f.beforeError || 'n/a')}</div></td>
        <td><code>${e(f.receiptSha256 ? f.receiptSha256.slice(0, 12) : 'n/a')}</code> <span class="badge ${f.receiptVerified ? 'ok' : 'danger'}">${f.receiptVerified ? 'verified' : 'invalid'}</span></td>
        <td>${f.prUrl ? `<a href="${e(f.prUrl)}">PR #${e(f.prNumber || '')}</a>` : e(f.status)}<div class="sub">${e(f.model || 'n/a')} · ${e(f.sessionId || 'n/a')}</div></td>
      </tr>`).join('\n');

  const deadRows = d.issues.deadLetters.length === 0
    ? '<p class="muted">No dead letters recorded.</p>'
    : `<ul>${d.issues.deadLetters.map((dl) => `<li><code>${e(dl.id)}</code> (<code>${e(dl.file)}:${e(dl.line ?? '?')}</code>, ${e(dl.kind)}) — ${e(dl.reason)}</li>`).join('')}</ul>`;

  const timelineText = d.timeline.map((ev) => {
    const tr = ev.from || ev.to ? ` ${ev.from || '∅'} -> ${ev.to || '∅'}` : '';
    return `${ev.ts} [${ev.event}]${ev.itemId ? ` ${ev.itemId}` : ''}${tr}${ev.summary ? ` — ${ev.summary}` : ''}`;
  }).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(d.title)}</title>
<style>
  :root { color-scheme: dark; --bg:#0d1117; --card:#161b22; --border:#30363d; --text:#e6edf3; --muted:#8b949e; --ok:#2ea043; --warn:#d29922; --danger:#f85149; --info:#58a6ff; }
  * { box-sizing: border-box; }
  body { margin:0; font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background:var(--bg); color:var(--text); line-height:1.45; }
  .wrap { max-width:1160px; margin:0 auto; padding:24px; }
  header { border-bottom:1px solid var(--border); padding-bottom:16px; margin-bottom:20px; display:flex; justify-content:space-between; flex-wrap:wrap; gap:12px; align-items:flex-end; }
  h1 { margin:0; font-size:24px; }
  h2 { margin:28px 0 12px; font-size:17px; border-bottom:1px solid var(--border); padding-bottom:6px; }
  .meta { color:var(--muted); font-size:13px; margin-top:4px; }
  .pills { display:flex; gap:8px; flex-wrap:wrap; }
  .badge { display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:600; background:#21262d; color:var(--text); border:1px solid var(--border); }
  .badge.ok { background:rgba(46,160,67,.2); border-color:var(--ok); color:#7ee787; }
  .badge.warn { background:rgba(210,153,34,.2); border-color:var(--warn); color:#e3b341; }
  .badge.danger { background:rgba(248,81,73,.2); border-color:var(--danger); color:#ffa198; }
  .badge.info { background:rgba(88,166,255,.2); border-color:var(--info); color:#79c0ff; }
  .kpis { display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:12px; }
  .kpi { background:var(--card); border:1px solid var(--border); border-radius:10px; padding:14px; }
  .kpi .num { font-size:26px; font-weight:700; }
  .kpi .label { font-size:12px; color:var(--muted); margin-top:2px; }
  table { width:100%; border-collapse:collapse; background:var(--card); border:1px solid var(--border); border-radius:10px; overflow:hidden; font-size:13px; }
  th, td { padding:10px 12px; border-bottom:1px solid var(--border); text-align:left; vertical-align:top; }
  th { background:#1c2128; color:var(--muted); font-weight:600; }
  tr:last-child td { border-bottom:none; }
  code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:12px; }
  pre { background:#090c10; border:1px solid var(--border); padding:12px; border-radius:8px; overflow:auto; max-height:320px; }
  .sub { color:var(--muted); font-size:11px; margin-top:3px; word-break:break-word; }
  .muted { color:var(--muted); }
  .panel { background:var(--card); border:1px solid var(--border); border-radius:10px; padding:14px; font-size:13px; }
  .filters { display:flex; gap:8px; margin-bottom:10px; }
  .filters button { background:#21262d; color:var(--text); border:1px solid var(--border); border-radius:6px; padding:4px 10px; cursor:pointer; font-size:12px; }
  .filters button.active { border-color:var(--info); color:#79c0ff; }
  a { color:var(--info); }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1>${e(d.title)}</h1>
      <div class="meta">Shift <code>${e(d.shiftId)}</code> · Target <code>${e(d.target.repo || d.target.dir || 'n/a')}</code> · SHA <code>${e(d.target.baseSha || 'n/a')}</code> · Duration ${e(d.durationLabel)}</div>
    </div>
    <div class="pills">
      <span class="badge info">mode: ${e(d.mode)}</span>
      <span class="badge ${d.sonarGate === 'OK' ? 'ok' : 'warn'}">Sonar: ${e(d.sonarGate)}</span>
      <span class="badge ${d.crashedAndResumed ? 'warn' : 'ok'}">${d.crashedAndResumed ? `Resumed (${e(d.resumeCount)}x)` : 'Uninterrupted'}</span>
    </div>
  </header>

  <section class="kpis">
    <div class="kpi"><div class="num">${e(d.kpis.autopsied)}</div><div class="label">Autopsied</div></div>
    <div class="kpi"><div class="num">${e(d.kpis.deadRemoved)}</div><div class="label">Dead silencers removed</div></div>
    <div class="kpi"><div class="num">${e(d.kpis.provenFixes)}</div><div class="label">Proven fixes (${e(d.kpis.prsOpened)} PRs)</div></div>
    <div class="kpi"><div class="num">${e(d.kpis.parked)}</div><div class="label">Parked for review</div></div>
    <div class="kpi"><div class="num">${e(d.kpis.antiCheatCatches)}</div><div class="label">Anti-cheat catches</div></div>
    <div class="kpi"><div class="num">${e(d.kpis.spentLabel)}</div><div class="label">Spent (ref saved: ${e(d.kpis.savingsLabel)})</div></div>
  </section>

  <h2>Needs Your Morning Call</h2>
  <table>
    <thead><tr><th>Item</th><th>Reason</th><th>Risk</th><th>Location</th><th>Action / Snippet</th></tr></thead>
    <tbody>${needsRows}</tbody>
  </table>

  <h2>Proven Fixes</h2>
  <div class="filters">
    <button class="active" data-filter="ALL">All</button>
    <button data-filter="A">Lane A</button>
    <button data-filter="B">Lane B</button>
    <button data-filter="C">Lane C</button>
  </div>
  <table id="fixes-table">
    <thead><tr><th>Item</th><th>Lane</th><th>File / Silencer</th><th>Diff / Reopened Error</th><th>Receipt</th><th>PR / Tirion</th></tr></thead>
    <tbody>${fixRows}</tbody>
  </table>

  <h2>What Went Wrong &amp; Not Done</h2>
  <div class="panel">
    <p>Timeouts: <strong>${e(d.issues.timeouts)}</strong> · Exit-75 retries: <strong>${e(d.issues.exit75Retries)}</strong> · Quota pauses: <strong>${e(d.issues.quotaPauses)}</strong> · Unstabilized flakes: <strong>${e(d.issues.unstabilizedFlakes.length)}</strong> · Open/unfinished: <strong>${e(d.issues.openRemaining)}</strong> · Runtime errors: <strong>${e(d.issues.errorCount)}</strong></p>
    ${deadRows}
  </div>

  <h2>Sentinel Security Ledger</h2>
  <div class="panel">
    <p>Protected paths blocked: <strong>${e(d.security.protectedPathBlocks)}</strong> · Secret hits blocked: <strong>${e(d.security.secretBlocks)}</strong> · Total redactions: <strong>${e(d.security.totalRedactions)}</strong> · Receipts: <strong>${e(d.security.receiptsValid)} valid / ${e(d.security.receiptsInvalid)} invalid</strong></p>
    <p class="muted">${e(d.security.windowsConfinementNote)}</p>
  </div>

  <h2>Timeline &amp; Raw Evidence</h2>
  <details open>
    <summary class="muted">Source log: <code>${e(d.eventsFile)}</code> (${e(d.eventsCount)} events)</summary>
    <pre>${e(timelineText || '(no events recorded)')}</pre>
  </details>
</div>
<script>
document.querySelectorAll('.filters button').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.filters button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const lane = btn.getAttribute('data-filter');
    document.querySelectorAll('#fixes-table tbody tr[data-lane]').forEach(row => {
      row.style.display = (lane === 'ALL' || row.getAttribute('data-lane') === lane) ? '' : 'none';
    });
  });
});
</script>
</body>
</html>
`;
}

export async function buildReports({
  stateDir = path.resolve(process.cwd(), 'state'),
  runsDir = path.resolve(process.cwd(), 'runs'),
  reportsDir = path.resolve(process.cwd(), 'reports'),
  shiftId = null,
  config = null,
  title = null,
  mode = null,
  sonarGate = 'NOT_AVAILABLE',
  savings = null
} = {}) {
  const statePath = path.join(stateDir, 'shift-state.json');
  const state = readJsonSafe(statePath);
  if (!state) {
    throw new ReporterError(`No shift state found at ${statePath}`);
  }

  const effectiveShiftId = shiftId || state.shiftId;
  const eventsPath = path.join(runsDir, `${effectiveShiftId}.jsonl`);
  const events = readJsonlSafe(eventsPath);

  const receiptsDir = path.join(stateDir, 'receipts');
  const receipts = [];
  if (fs.existsSync(receiptsDir)) {
    for (const f of fs.readdirSync(receiptsDir).sort()) {
      if (f.endsWith('.json')) {
        const parsed = readJsonSafe(path.join(receiptsDir, f));
        if (parsed) receipts.push(parsed);
      }
    }
  }

  const inbox = readJsonlSafe(path.join(stateDir, 'approval-inbox.jsonl'));
  const quota = readJsonSafe(path.join(stateDir, 'quota.json'));

  const data = collectReportData({
    state,
    events,
    receipts,
    inbox,
    quota,
    savings,
    title: title || config?.report?.title || 'Grave Shift — Morning Report',
    mode: mode || config?.mode || state.mode || 'live',
    sonarGate
  });

  await fs.promises.mkdir(reportsDir, { recursive: true });
  const mdPath = path.join(reportsDir, 'MORNING_REPORT.md');
  const htmlPath = path.join(reportsDir, 'morning-report.html');
  const jsonPath = path.join(reportsDir, 'report-data.json');

  await fs.promises.writeFile(mdPath, renderMarkdown(data), 'utf8');
  await fs.promises.writeFile(htmlPath, renderHtml(data), 'utf8');
  await atomicWriteJson(jsonPath, data);

  return { ok: true, htmlPath, mdPath, jsonPath, data };
}
