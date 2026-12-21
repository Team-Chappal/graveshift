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
        beforeCmd: redact(receipt?.before?.check?.cmd || i.check?.cmd || ''),
        afterCmd: redact(receipt?.after?.check?.cmd || ''),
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
    keptJustifiedList: keptJustified.map((i) => ({
      id: i.id,
      lane: i.lane || 'A',
      file: i.file || '',
      line: i.line ?? null,
      kind: i.kind || '',
      evidence: redact(i.justification?.evidence || ''),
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

  const totalForBar = Math.max(
    1,
    Number(d.kpis.provenFixes || 0) +
    Number(d.kpis.deadRemoved || 0) +
    Number(d.kpis.keptJustified || 0) +
    Number(d.kpis.parked || 0) +
    Number(d.kpis.deadLetters || 0) +
    Number(d.kpis.openRemaining || 0)
  );
  const pct = (n) => `${((Math.max(0, Number(n || 0)) / totalForBar) * 100).toFixed(2)}%`;

  const outcomeSegments = [
    { key: 'fix', label: 'Proven fixes', count: d.kpis.provenFixes, cls: 'seg-fix' },
    { key: 'clean', label: 'Dead removed', count: d.kpis.deadRemoved, cls: 'seg-clean' },
    { key: 'kept', label: 'Justified', count: d.kpis.keptJustified, cls: 'seg-kept' },
    { key: 'parked', label: 'Needs call', count: d.kpis.parked, cls: 'seg-parked' },
    { key: 'dead', label: 'Dead letter', count: d.kpis.deadLetters, cls: 'seg-dead' },
    { key: 'open', label: 'Unfinished', count: d.kpis.openRemaining, cls: 'seg-open' }
  ];

  const stackedBarHtml = outcomeSegments
    .filter((s) => Number(s.count) > 0)
    .map((s) => `<span class="seg ${s.cls}" style="width:${pct(s.count)}" title="${e(s.label)}: ${e(s.count)}"></span>`)
    .join('') || '<span class="seg seg-open" style="width:100%"></span>';

  const legendHtml = outcomeSegments
    .map((s) => `<span class="leg-item"><span class="dot ${s.cls}"></span>${e(s.label)} <strong>${e(s.count || 0)}</strong></span>`)
    .join('');

  const reasonLabel = (r) => String(r || 'unknown').replace(/_/g, ' ');

  const needsRows = d.needsUser.length === 0
    ? '<tr class="empty-row"><td colspan="5">No items parked in the approval inbox. Every item resolved cleanly.</td></tr>'
    : d.needsUser.map((n) => `
      <tr>
        <td class="mono nowrap">
          <span>${e(n.itemId)}</span>
          <button class="copy-btn" type="button" data-copy="${e(n.itemId)}" title="Copy item ID">copy</button>
        </td>
        <td><span class="tag tag-warn">${e(reasonLabel(n.reason))}</span></td>
        <td><span class="sev sev-${e(String(n.risk || 'MEDIUM').toLowerCase())}">${e(n.risk)}</span></td>
        <td class="mono">${e(n.file)}${n.line ? `:${e(n.line)}` : ''}${n.snippetRedacted ? `<div class="cell-sub">${e(n.snippetRedacted)}</div>` : ''}</td>
        <td>${e(n.suggestedAction || (n.reason === 'sonar_proof_unavailable' ? 'Configure SonarQube PR analysis or review manually.' : 'Inspect worktree and resolve before re-running.'))}</td>
      </tr>`).join('\n');

  const fixRows = d.provenFixes.length === 0
    ? '<tr class="empty-row"><td colspan="6">No fixes have passed Gate yet.</td></tr>'
    : d.provenFixes.map((f, idx) => {
      const prCell = f.prUrl
        ? `<a href="${e(f.prUrl)}" rel="noopener noreferrer">Draft PR #${e(f.prNumber || '')}</a>`
        : `<span class="muted">${d.mode === 'demo' ? 'Gated (offline demo)' : e(f.status)}</span>`;
      const hashShort = f.receiptSha256 ? f.receiptSha256.slice(0, 12) : 'n/a';
      const detailId = `fix-detail-${idx}`;
      return `
      <tr class="fix-row" data-lane="${e(f.lane)}" data-search="${e(`${f.id} ${f.file} ${f.kind} ${f.raw} ${f.model || ''}`.toLowerCase())}">
        <td class="mono nowrap">
          <button class="expand-btn" type="button" aria-expanded="false" aria-controls="${detailId}" data-toggle="${detailId}">+</button>
          ${e(f.id)}
        </td>
        <td><span class="lane-tag">${e(f.lane)}</span></td>
        <td>
          <span class="mono">${e(f.file)}${f.line ? `:${e(f.line)}` : ''}</span>
          <div class="cell-sub mono">${e(f.raw)}</div>
        </td>
        <td>
          <span>${e(f.diffStat || 'n/a')}</span>
          ${f.beforeError ? `<div class="cell-sub">${e(f.beforeError)}</div>` : ''}
        </td>
        <td class="mono nowrap">
          <span>${e(hashShort)}</span>
          <span class="check-label ${f.receiptVerified ? 'is-ok' : 'is-bad'}">${f.receiptVerified ? 'verified' : 'invalid'}</span>
        </td>
        <td>
          ${prCell}
          <div class="cell-sub mono">${e(f.model || 'n/a')} · ${e(f.sessionId || 'n/a')}</div>
        </td>
      </tr>
      <tr class="detail-row" id="${detailId}" data-lane="${e(f.lane)}" hidden>
        <td colspan="6">
          <div class="detail-grid">
            <div><span class="dk">Silencer removed</span><div class="dv mono">${e(f.kind)} — ${e(f.raw || 'n/a')}</div></div>
            <div><span class="dk">Before check</span><div class="dv mono">${e(f.beforeCmd || 'n/a')}</div></div>
            <div><span class="dk">After check</span><div class="dv mono">${e(f.afterCmd || 'n/a')}${f.flakeRuns ? ` (${e(f.flakeRuns.passes)}/${e(f.flakeRuns.total)} flake passes)` : ''}</div></div>
            <div><span class="dk">Tirion duration</span><div class="dv">${f.durationMs != null ? `${e(f.durationMs)} ms` : 'n/a'}</div></div>
            <div class="detail-span">
              <span class="dk">Full Receipt SHA-256</span>
              <div class="dv mono">${e(f.receiptSha256 || 'n/a')} ${f.receiptSha256 ? `<button class="copy-btn" type="button" data-copy="${e(f.receiptSha256)}">copy hash</button>` : ''}</div>
            </div>
          </div>
        </td>
      </tr>`;
    }).join('\n');

  const cleanList = Array.isArray(d.provenClean) ? d.provenClean : [];
  const cleanRows = cleanList.length === 0
    ? '<tr class="empty-row"><td colspan="4">No obsolete silencers removed cleanly in this shift.</td></tr>'
    : cleanList.map((c) => `
      <tr>
        <td class="mono nowrap">${e(c.id)}</td>
        <td><span class="lane-tag">${e(c.lane)}</span></td>
        <td class="mono">${e(c.file)}${c.line ? `:${e(c.line)}` : ''}</td>
        <td class="mono cell-sub-inline">${e(c.kind)} · ${e(c.raw)}</td>
      </tr>`).join('\n');

  const keptList = Array.isArray(d.keptJustifiedList) ? d.keptJustifiedList : [];
  const keptSection = keptList.length === 0
    ? ''
    : `
      <details class="sub-disclosure">
        <summary>Kept justified (${e(keptList.length)} item${keptList.length === 1 ? '' : 's'} intentionally skipped)</summary>
        <table class="tbl tbl-compact">
          <thead><tr><th>Item</th><th>Location</th><th>Rationale</th></tr></thead>
          <tbody>
            ${keptList.map((k) => `<tr><td class="mono nowrap">${e(k.id)}</td><td class="mono">${e(k.file)}${k.line ? `:${e(k.line)}` : ''}</td><td><span class="tag">${e(k.evidence || 'documented')}</span> <span class="mono muted">${e(k.raw)}</span></td></tr>`).join('\n')}
          </tbody>
        </table>
      </details>`;

  const deadRows = d.issues.deadLetters.length === 0
    ? '<p class="muted empty-note">No dead letters recorded.</p>'
    : `<ul class="plain-list">${d.issues.deadLetters.map((dl) => `<li><code class="mono">${e(dl.id)}</code> · <code class="mono">${e(dl.file)}:${e(dl.line ?? '?')}</code> · ${e(dl.kind)} — ${e(dl.reason)}</li>`).join('')}</ul>`;

  const eventCategory = (evName) => {
    if (evName === 'item.transition') return 'transition';
    if (evName === 'tirion.call') return 'tirion';
    if (evName === 'guard.block') return 'guard';
    return 'shift';
  };
  const fmtTime = (ts) => {
    if (!ts) return '—';
    const m = String(ts).match(/T(\d{2}:\d{2}:\d{2}(?:\.\d{3})?)/);
    return m ? m[1] : String(ts);
  };
  const timelineRows = d.timeline.length === 0
    ? '<tr class="empty-row"><td colspan="4">No events recorded yet.</td></tr>'
    : d.timeline.map((ev) => {
      const cat = eventCategory(ev.event);
      const isResume = ev.event === 'shift.resume';
      const transition = ev.from || ev.to
        ? `<span class="muted">${e(ev.from || '∅')}</span> → <strong>${e(ev.to || '∅')}</strong>`
        : '';
      const resumeBanner = isResume
        ? '<tr class="resume-divider"><td colspan="4">Process restarted — resumed from atomic checkpoint without repeating completed items</td></tr>'
        : '';
      return `${resumeBanner}
      <tr class="ev-row" data-cat="${e(cat)}">
        <td class="mono muted nowrap">${e(fmtTime(ev.ts))}</td>
        <td class="nowrap"><span class="ev-name ev-${e(cat)}">${e(ev.event)}</span></td>
        <td class="mono nowrap">${e(ev.itemId || '—')}</td>
        <td>${transition}${ev.summary ? `${transition ? ' · ' : ''}<span class="muted">${e(ev.summary)}</span>` : ''}</td>
      </tr>`;
    }).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(d.title)}</title>
<style>
  :root {
    --bg: #f8f7f3;
    --surface: #ffffff;
    --surface-2: #f1efe9;
    --ink: #171614;
    --ink-2: #44423c;
    --muted: #6e6a61;
    --line: #e2dfd7;
    --line-strong: #cfc9bd;
    --accent: #b5452a;
    --ok: #266349;
    --ok-soft: #e9f3ee;
    --warn: #9a5b13;
    --warn-soft: #faf1e4;
    --bad: #a62b2b;
    --bad-soft: #f9eaea;
    --info: #2e5378;
    --info-soft: #ebf1f7;
    --sans: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
    --serif: Georgia, "Iowan Old Style", "Palatino Linotype", "Book Antiqua", serif;
    --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  }
  [data-theme="dark"] {
    --bg: #121110;
    --surface: #1a1917;
    --surface-2: #22211e;
    --ink: #ece9e2;
    --ink-2: #c9c4ba;
    --muted: #8f8a80;
    --line: #2d2b27;
    --line-strong: #403d37;
    --accent: #d96b4e;
    --ok: #5ea984;
    --ok-soft: rgba(94, 169, 132, 0.14);
    --warn: #d89b4f;
    --warn-soft: rgba(216, 155, 79, 0.14);
    --bad: #de6c6c;
    --bad-soft: rgba(222, 108, 108, 0.14);
    --info: #7aa3cc;
    --info-soft: rgba(122, 163, 204, 0.14);
  }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--ink);
    font-family: var(--sans);
    font-size: 13.5px;
    line-height: 1.5;
    -webkit-font-smoothing: antialiased;
  }
  .page { max-width: 1080px; margin: 0 auto; padding: 36px 28px 64px; }
  .masthead {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 20px;
    padding-bottom: 20px;
    border-bottom: 2px solid var(--ink);
  }
  .eyebrow {
    font-family: var(--mono);
    font-size: 11px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--accent);
    margin-bottom: 6px;
    font-weight: 600;
  }
  h1 {
    margin: 0;
    font-family: var(--serif);
    font-size: 32px;
    font-weight: 600;
    line-height: 1.15;
    letter-spacing: -0.015em;
  }
  .meta-line {
    margin-top: 10px;
    color: var(--muted);
    font-size: 12.5px;
    display: flex;
    flex-wrap: wrap;
    gap: 6px 14px;
    align-items: center;
  }
  .meta-line code { font-family: var(--mono); color: var(--ink-2); font-size: 12px; }
  .masthead-right { display: flex; flex-direction: column; align-items: flex-end; gap: 10px; flex-shrink: 0; }
  .status-strip { display: flex; gap: 6px; flex-wrap: nowrap; justify-content: flex-end; }
  .pill {
    font-family: var(--mono);
    font-size: 11px;
    padding: 3px 9px;
    border-radius: 999px;
    border: 1px solid var(--line-strong);
    color: var(--ink-2);
    background: var(--surface);
    white-space: nowrap;
  }
  .pill-ok { border-color: var(--ok); color: var(--ok); background: var(--ok-soft); }
  .pill-warn { border-color: var(--warn); color: var(--warn); background: var(--warn-soft); }
  .pill-info { border-color: var(--info); color: var(--info); background: var(--info-soft); }
  .actions { display: flex; gap: 6px; }
  .btn {
    font-family: var(--sans);
    font-size: 12px;
    background: var(--surface);
    color: var(--ink-2);
    border: 1px solid var(--line-strong);
    border-radius: 6px;
    padding: 4px 10px;
    cursor: pointer;
  }
  .btn:hover { border-color: var(--ink); color: var(--ink); }

  .toc {
    display: flex;
    gap: 18px;
    flex-wrap: wrap;
    padding: 12px 0;
    border-bottom: 1px solid var(--line);
    font-size: 12px;
  }
  .toc a { color: var(--muted); text-decoration: none; font-family: var(--mono); }
  .toc a:hover { color: var(--ink); }

  .ledger {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    border-bottom: 1px solid var(--line);
    margin-bottom: 14px;
  }
  .stat { padding: 18px 14px 16px 0; border-right: 1px solid var(--line); margin-right: 14px; }
  .stat:last-child { border-right: none; margin-right: 0; }
  .stat-val {
    font-size: 28px;
    font-weight: 600;
    letter-spacing: -0.025em;
    font-variant-numeric: tabular-nums;
    line-height: 1.1;
  }
  .stat-lbl { font-size: 11.5px; color: var(--muted); margin-top: 4px; }
  .stat-sub { font-size: 11px; color: var(--muted); font-family: var(--mono); margin-top: 2px; }

  .dist { padding: 10px 0 6px; margin-bottom: 24px; }
  .bar-track {
    display: flex;
    height: 10px;
    border-radius: 3px;
    overflow: hidden;
    background: var(--surface-2);
    gap: 1px;
  }
  .seg { display: block; height: 100%; }
  .seg-fix { background: var(--ok); }
  .seg-clean { background: #5a8f7b; }
  .seg-kept { background: var(--info); }
  .seg-parked { background: var(--warn); }
  .seg-dead { background: var(--bad); }
  .seg-open { background: var(--line-strong); }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 18px;
    margin-top: 10px;
    font-size: 12px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .leg-item { display: inline-flex; align-items: center; gap: 6px; }
  .leg-item strong { color: var(--ink); font-weight: 600; }
  .dot { width: 8px; height: 8px; border-radius: 2px; display: inline-block; }

  section { margin-top: 36px; }
  .sec-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--ink);
    margin-bottom: 14px;
  }
  .sec-title { display: flex; align-items: baseline; gap: 10px; margin: 0; font-size: 16px; font-weight: 600; letter-spacing: -0.01em; }
  .sec-num { font-family: var(--mono); font-size: 12px; color: var(--accent); font-weight: 600; }
  .sec-count { font-family: var(--mono); font-size: 11.5px; color: var(--muted); }

  .toolbar { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 10px; }
  .seg-filters { display: flex; gap: 4px; flex-wrap: wrap; }
  .seg-filters button {
    font-family: var(--mono);
    font-size: 11.5px;
    background: transparent;
    color: var(--muted);
    border: 1px solid var(--line);
    border-radius: 5px;
    padding: 4px 10px;
    cursor: pointer;
  }
  .seg-filters button:hover { color: var(--ink); border-color: var(--line-strong); }
  .seg-filters button.active { background: var(--ink); color: var(--bg); border-color: var(--ink); }
  .search-input {
    font-family: var(--mono);
    font-size: 12px;
    background: var(--surface);
    color: var(--ink);
    border: 1px solid var(--line-strong);
    border-radius: 5px;
    padding: 5px 10px;
    min-width: 210px;
  }
  .search-input:focus { outline: none; border-color: var(--accent); }

  .tbl-wrap { background: var(--surface); border: 1px solid var(--line); border-radius: 6px; overflow-x: auto; }
  table.tbl { width: 100%; border-collapse: collapse; font-size: 13px; }
  .tbl th {
    text-align: left;
    font-family: var(--mono);
    font-size: 10.5px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
    padding: 9px 12px;
    border-bottom: 1px solid var(--line);
    background: var(--surface-2);
    font-weight: 600;
    white-space: nowrap;
  }
  .tbl td { padding: 10px 12px; border-bottom: 1px solid var(--line); vertical-align: top; }
  .tbl tr:last-child td { border-bottom: none; }
  .tbl-compact td, .tbl-compact th { padding: 7px 10px; font-size: 12px; }
  .empty-row td { color: var(--muted); font-style: italic; padding: 16px 12px; }
  .cell-sub { font-size: 11.5px; color: var(--muted); margin-top: 3px; word-break: break-word; }
  .cell-sub-inline { font-size: 12px; color: var(--ink-2); }
  .mono { font-family: var(--mono); font-size: 12px; }
  .muted { color: var(--muted); }
  .nowrap { white-space: nowrap; }
  a { color: var(--info); text-decoration: none; }
  a:hover { text-decoration: underline; }

  .tag {
    display: inline-block;
    font-family: var(--mono);
    font-size: 11px;
    padding: 2px 7px;
    border-radius: 4px;
    background: var(--surface-2);
    color: var(--ink-2);
    border: 1px solid var(--line);
  }
  .tag-warn { background: var(--warn-soft); color: var(--warn); border-color: transparent; }
  .lane-tag {
    display: inline-block;
    font-family: var(--mono);
    font-size: 11px;
    font-weight: 600;
    min-width: 24px;
    text-align: center;
    padding: 1px 6px;
    border-radius: 4px;
    background: var(--surface-2);
    color: var(--ink);
    border: 1px solid var(--line);
  }
  .sev { font-family: var(--mono); font-size: 11px; font-weight: 600; }
  .sev::before { content: ""; display: inline-block; width: 6px; height: 6px; border-radius: 50%; margin-right: 5px; vertical-align: middle; }
  .sev-high { color: var(--bad); }
  .sev-high::before { background: var(--bad); }
  .sev-medium { color: var(--warn); }
  .sev-medium::before { background: var(--warn); }
  .sev-low { color: var(--info); }
  .sev-low::before { background: var(--info); }
  .check-label { font-size: 10.5px; margin-left: 5px; font-weight: 600; }
  .check-label.is-ok { color: var(--ok); }
  .check-label.is-bad { color: var(--bad); }

  .expand-btn {
    width: 18px;
    height: 18px;
    line-height: 15px;
    text-align: center;
    padding: 0;
    margin-right: 6px;
    font-family: var(--mono);
    font-size: 12px;
    background: var(--surface-2);
    color: var(--ink-2);
    border: 1px solid var(--line-strong);
    border-radius: 3px;
    cursor: pointer;
  }
  .copy-btn {
    font-family: var(--mono);
    font-size: 10px;
    background: transparent;
    color: var(--muted);
    border: 1px solid var(--line);
    border-radius: 3px;
    padding: 1px 5px;
    margin-left: 5px;
    cursor: pointer;
  }
  .copy-btn:hover { color: var(--ink); border-color: var(--ink); }
  .detail-row td { background: var(--surface-2); padding: 14px 18px; }
  .detail-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px 20px; }
  .detail-span { grid-column: 1 / -1; }
  .dk { font-family: var(--mono); font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); }
  .dv { font-size: 12px; margin-top: 2px; word-break: break-all; }

  .sub-disclosure { margin-top: 12px; }
  .sub-disclosure summary { cursor: pointer; font-size: 12.5px; color: var(--muted); padding: 6px 0; }
  .sub-disclosure summary:hover { color: var(--ink); }

  .exc-grid {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 6px;
    margin-bottom: 12px;
  }
  .exc-cell { padding: 12px 14px; border-right: 1px solid var(--line); }
  .exc-cell:last-child { border-right: none; }
  .exc-num { font-size: 20px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .exc-lbl { font-size: 11px; color: var(--muted); margin-top: 2px; }
  .plain-list { margin: 8px 0 0; padding-left: 18px; font-size: 12.5px; }
  .empty-note { margin: 4px 0 0; font-size: 12.5px; }

  .sec-note {
    background: var(--surface);
    border: 1px solid var(--line);
    border-left: 3px solid var(--accent);
    border-radius: 0 6px 6px 0;
    padding: 12px 16px;
    font-size: 12.5px;
    color: var(--ink-2);
    margin-top: 12px;
  }
  .sec-note strong { color: var(--ink); }

  .ev-name { font-family: var(--mono); font-size: 11.5px; font-weight: 500; }
  .ev-transition { color: var(--info); }
  .ev-tirion { color: var(--ok); }
  .ev-guard { color: var(--bad); }
  .ev-shift { color: var(--ink-2); }
  .resume-divider td {
    background: var(--warn-soft);
    color: var(--warn);
    font-family: var(--mono);
    font-size: 11px;
    text-align: center;
    padding: 5px 12px;
    font-weight: 600;
  }

  footer {
    margin-top: 48px;
    padding-top: 14px;
    border-top: 1px solid var(--line);
    font-family: var(--mono);
    font-size: 11px;
    color: var(--muted);
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }

  @media (max-width: 780px) {
    .page { padding: 20px 16px 40px; }
    .masthead { flex-direction: column; }
    .masthead-right { align-items: flex-start; }
    .status-strip { justify-content: flex-start; }
    .ledger { grid-template-columns: repeat(3, 1fr); }
    .stat { border-bottom: 1px solid var(--line); }
    .exc-grid { grid-template-columns: repeat(3, 1fr); }
    .exc-cell { border-bottom: 1px solid var(--line); }
    .detail-grid { grid-template-columns: 1fr; }
  }
  @media print {
    body { background: #fff; color: #000; }
    .page { max-width: none; padding: 0; }
    .actions, .toc, .toolbar, .copy-btn, .expand-btn { display: none !important; }
    .detail-row { display: table-row !important; }
    .tbl-wrap, .exc-grid, .sec-note { break-inside: avoid; }
  }
</style>
</head>
<body>
<div class="page">
  <header class="masthead">
    <div>
      <div class="eyebrow">Grave Shift · Suppression Autopsy Ledger</div>
      <h1>${e(d.title)}</h1>
      <div class="meta-line">
        <span>Shift <code>${e(d.shiftId)}</code></span>
        <span>Target <code>${e(d.target.repo || d.target.dir || 'n/a')}</code></span>
        <span>Base SHA <code>${e(d.target.baseSha || 'none')}</code></span>
        <span>Duration <code>${e(d.durationLabel)}</code></span>
      </div>
    </div>
    <div class="masthead-right">
      <div class="status-strip">
        <span class="pill pill-info">mode: ${e(d.mode)}</span>
        <span class="pill ${d.sonarGate === 'OK' ? 'pill-ok' : 'pill-warn'}">sonar: ${e(d.sonarGate)}</span>
        <span class="pill ${d.crashedAndResumed ? 'pill-warn' : 'pill-ok'}">${d.crashedAndResumed ? `resumed ${e(d.resumeCount)}×` : 'uninterrupted'}</span>
      </div>
      <div class="actions">
        <button class="btn" id="theme-toggle" type="button">Ink / Paper</button>
        <button class="btn" type="button" onclick="window.print()">Print / PDF</button>
      </div>
    </div>
  </header>

  <nav class="toc" aria-label="Sections">
    <a href="#sec-call">01 Morning Call</a>
    <a href="#sec-fixes">02 Proven Fixes</a>
    <a href="#sec-clean">03 Dead Silencers</a>
    <a href="#sec-issues">04 Exceptions</a>
    <a href="#sec-security">05 Security</a>
    <a href="#sec-timeline">06 Timeline</a>
  </nav>

  <div class="ledger">
    <div class="stat"><div class="stat-val">${e(d.kpis.autopsied)}</div><div class="stat-lbl">Autopsied</div><div class="stat-sub">of ${e(d.kpis.totalItems)} discovered</div></div>
    <div class="stat"><div class="stat-val">${e(d.kpis.deadRemoved)}</div><div class="stat-lbl">Dead removed</div><div class="stat-sub">passed cleanly</div></div>
    <div class="stat"><div class="stat-val">${e(d.kpis.provenFixes)}</div><div class="stat-lbl">Fixes proven</div><div class="stat-sub">${e(d.kpis.prsOpened)} gated/PR</div></div>
    <div class="stat"><div class="stat-val">${e(d.kpis.parked)}</div><div class="stat-lbl">Needs review</div><div class="stat-sub">${e(d.needsUser.length)} inbox item${d.needsUser.length === 1 ? '' : 's'}</div></div>
    <div class="stat"><div class="stat-val">${e(d.kpis.antiCheatCatches)}</div><div class="stat-lbl">Anti-cheat blocks</div><div class="stat-sub">guard interventions</div></div>
    <div class="stat"><div class="stat-val">${e(d.kpis.spentLabel)}</div><div class="stat-lbl">Actual spend</div><div class="stat-sub">est. saved ${e(d.kpis.savingsLabel)}</div></div>
  </div>

  <div class="dist">
    <div class="bar-track" aria-label="Outcome distribution">${stackedBarHtml}</div>
    <div class="legend">${legendHtml}</div>
  </div>

  <section id="sec-call">
    <div class="sec-head">
      <h2 class="sec-title"><span class="sec-num">01</span>Needs Your Morning Call</h2>
      <span class="sec-count">${e(d.needsUser.length)} item${d.needsUser.length === 1 ? '' : 's'}</span>
    </div>
    <div class="tbl-wrap">
      <table class="tbl">
        <thead><tr><th>Item</th><th>Reason</th><th>Risk</th><th>Location &amp; Snippet</th><th>Recommended Action</th></tr></thead>
        <tbody>${needsRows}</tbody>
      </table>
    </div>
  </section>

  <section id="sec-fixes">
    <div class="sec-head">
      <h2 class="sec-title"><span class="sec-num">02</span>Proven Fixes</h2>
      <span class="sec-count">${e(d.provenFixes.length)} fix${d.provenFixes.length === 1 ? '' : 'es'}</span>
    </div>
    <div class="toolbar">
      <div class="seg-filters" id="lane-filters">
        <button class="active" type="button" data-filter="ALL">All</button>
        <button type="button" data-filter="A">Lane A</button>
        <button type="button" data-filter="B">Lane B</button>
        <button type="button" data-filter="C">Lane C</button>
      </div>
      <input class="search-input" id="fix-search" type="search" placeholder="Filter by file, kind, model..." />
    </div>
    <div class="tbl-wrap">
      <table class="tbl" id="fixes-table">
        <thead><tr><th>Item</th><th>Lane</th><th>File &amp; Silencer</th><th>Diff / Error</th><th>Receipt</th><th>Outcome / Writer</th></tr></thead>
        <tbody>${fixRows}</tbody>
      </table>
    </div>
  </section>

  <section id="sec-clean">
    <div class="sec-head">
      <h2 class="sec-title"><span class="sec-num">03</span>Dead Silencers Removed</h2>
      <span class="sec-count">${e(cleanList.length)} obsolete</span>
    </div>
    <div class="tbl-wrap">
      <table class="tbl tbl-compact">
        <thead><tr><th>Item</th><th>Lane</th><th>Location</th><th>Removed Suppression</th></tr></thead>
        <tbody>${cleanRows}</tbody>
      </table>
    </div>
    ${keptSection}
  </section>

  <section id="sec-issues">
    <div class="sec-head">
      <h2 class="sec-title"><span class="sec-num">04</span>What Went Wrong &amp; Not Done</h2>
      <span class="sec-count">${e(d.issues.deadLetters.length)} dead letter${d.issues.deadLetters.length === 1 ? '' : 's'}</span>
    </div>
    <div class="exc-grid">
      <div class="exc-cell"><div class="exc-num">${e(d.issues.timeouts)}</div><div class="exc-lbl">Timeouts</div></div>
      <div class="exc-cell"><div class="exc-num">${e(d.issues.exit75Retries)}</div><div class="exc-lbl">Exit-75 retries</div></div>
      <div class="exc-cell"><div class="exc-num">${e(d.issues.quotaPauses)}</div><div class="exc-lbl">Quota pauses</div></div>
      <div class="exc-cell"><div class="exc-num">${e(d.issues.unstabilizedFlakes.length)}</div><div class="exc-lbl">Unstable flakes</div></div>
      <div class="exc-cell"><div class="exc-num">${e(d.issues.openRemaining)}</div><div class="exc-lbl">Unfinished</div></div>
      <div class="exc-cell"><div class="exc-num">${e(d.issues.errorCount)}</div><div class="exc-lbl">Runtime errors</div></div>
    </div>
    ${deadRows}
  </section>

  <section id="sec-security">
    <div class="sec-head">
      <h2 class="sec-title"><span class="sec-num">05</span>Sentinel Security Ledger</h2>
      <span class="sec-count">${e(d.security.receiptsValid)} valid / ${e(d.security.receiptsInvalid)} invalid receipt${d.security.receiptsValid + d.security.receiptsInvalid === 1 ? '' : 's'}</span>
    </div>
    <div class="exc-grid" style="grid-template-columns: repeat(4, 1fr);">
      <div class="exc-cell"><div class="exc-num">${e(d.security.protectedPathBlocks)}</div><div class="exc-lbl">Protected paths blocked</div></div>
      <div class="exc-cell"><div class="exc-num">${e(d.security.secretBlocks)}</div><div class="exc-lbl">Secret hits blocked</div></div>
      <div class="exc-cell"><div class="exc-num">${e(d.security.totalRedactions)}</div><div class="exc-lbl">Redactions applied</div></div>
      <div class="exc-cell"><div class="exc-num">${e(d.security.receiptsValid)}/${e(d.security.receiptsValid + d.security.receiptsInvalid)}</div><div class="exc-lbl">Receipts verified</div></div>
    </div>
    <div class="sec-note"><strong>Honest confinement note:</strong> ${e(d.security.windowsConfinementNote)}</div>
  </section>

  <section id="sec-timeline">
    <div class="sec-head">
      <h2 class="sec-title"><span class="sec-num">06</span>Timeline &amp; Raw Evidence</h2>
      <span class="sec-count">${e(d.eventsCount)} events · ${e(d.eventsFile)}</span>
    </div>
    <div class="toolbar">
      <div class="seg-filters" id="ev-filters">
        <button class="active" type="button" data-ev="ALL">All</button>
        <button type="button" data-ev="transition">Transitions</button>
        <button type="button" data-ev="tirion">Tirion</button>
        <button type="button" data-ev="guard">Guard</button>
        <button type="button" data-ev="shift">Shift</button>
      </div>
    </div>
    <div class="tbl-wrap">
      <table class="tbl tbl-compact" id="ev-table">
        <thead><tr><th>UTC Time</th><th>Event</th><th>Item</th><th>Detail</th></tr></thead>
        <tbody>${timelineRows}</tbody>
      </table>
    </div>
  </section>

  <footer>
    <span>Generated from verified ledger only · No external assets</span>
    <span>${e(d.generatedAt)}</span>
  </footer>
</div>
<script>
(() => {
  const root = document.documentElement;
  const themeBtn = document.getElementById('theme-toggle');
  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    root.setAttribute('data-theme', 'dark');
  }
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      root.setAttribute('data-theme', root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    });
  }

  let activeLane = 'ALL';
  let searchText = '';
  function applyFixFilters() {
    document.querySelectorAll('#fixes-table tbody tr.fix-row').forEach((row) => {
      const matchLane = activeLane === 'ALL' || row.getAttribute('data-lane') === activeLane;
      const matchSearch = !searchText || (row.getAttribute('data-search') || '').includes(searchText);
      const show = matchLane && matchSearch;
      row.style.display = show ? '' : 'none';
      const detail = row.nextElementSibling;
      if (detail && detail.classList.contains('detail-row') && !show) {
        detail.hidden = true;
      }
    });
  }
  document.querySelectorAll('#lane-filters button').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#lane-filters button').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeLane = btn.getAttribute('data-filter') || 'ALL';
      applyFixFilters();
    });
  });
  const searchEl = document.getElementById('fix-search');
  if (searchEl) {
    searchEl.addEventListener('input', (ev) => {
      searchText = String(ev.target.value || '').trim().toLowerCase();
      applyFixFilters();
    });
  }

  document.querySelectorAll('#ev-filters button').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#ev-filters button').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const cat = btn.getAttribute('data-ev') || 'ALL';
      document.querySelectorAll('#ev-table tbody tr.ev-row').forEach((row) => {
        row.style.display = (cat === 'ALL' || row.getAttribute('data-cat') === cat) ? '' : 'none';
      });
    });
  });

  document.querySelectorAll('[data-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.getAttribute('data-toggle'));
      if (!target) return;
      const open = target.hidden;
      target.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
      btn.textContent = open ? '−' : '+';
    });
  });

  document.querySelectorAll('.copy-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.getAttribute('data-copy') || '';
      if (!navigator.clipboard) return;
      navigator.clipboard.writeText(val).then(() => {
        const orig = btn.textContent;
        btn.textContent = 'copied';
        setTimeout(() => { btn.textContent = orig; }, 1200);
      }).catch((clipErr) => { console.debug('clipboard unavailable', clipErr); });
    });
  });
})();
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
