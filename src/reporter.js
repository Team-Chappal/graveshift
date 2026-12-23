import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteJson, redact } from './state.js';
import { verifyReceipt } from './guard.js';
import { escapeHtml, renderReportHtml } from './report-template.js';

export { escapeHtml };

export class ReporterError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ReporterError';
  }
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

  const startedMs = safeState.startedAt ? Date.parse(safeState.startedAt) : Number.NaN;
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
      const itemSonarGate = i.sonarGate || receipt?.sonar?.gate || 'NOT_AVAILABLE';
      const sonarVerified = itemSonarGate === 'OK';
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
        sonarGate: itemSonarGate,
        sonarVerified,
        proven: sonarVerified,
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
      remoteUrl: safeState.target?.remoteUrl || null,
      baseSha: safeState.target?.baseSha || null,
      sonarProjectKey: safeState.target?.sonarProjectKey || null,
      productSonarProjectKey: safeState.target?.productSonarProjectKey || 'Team-Chappal_graveshift'
    },
    sonarGate: effectiveSonarGate,
    targetSonarGate: effectiveSonarGate,
    productSonarProjectKey: safeState.target?.productSonarProjectKey || 'Team-Chappal_graveshift',
    crashedAndResumed: resumeEvents.length > 0,
    resumeCount: resumeEvents.length,
    kpis: {
      totalItems: items.length,
      autopsied: Number(safeState.counters?.autopsied ?? (provenClean.length + items.filter((i) => i.status === 'PROVEN_FAILING').length)),
      deadRemoved: Number(safeState.counters?.deadRemoved ?? provenClean.length),
      provenFixes: provenFixes.length,
      sonarProvenFixes: provenFixes.filter((f) => f.sonarVerified).length,
      sonarUnverifiedFixes: provenFixes.filter((f) => !f.sonarVerified).length,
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
  lines.push(`- **Target:** ${d.target.repo || d.target.dir || 'n/a'}${d.target.remoteUrl ? ` (${d.target.remoteUrl})` : ''} (SHA: \`${d.target.baseSha || 'n/a'}\`)`);
  if (d.target.dir) lines.push(`- **Target Path:** \`${d.target.dir}\``);
  lines.push(`- **Target Sonar Quality Gate:** \`${d.sonarGate}\`${d.target.sonarProjectKey ? ` (\`${d.target.sonarProjectKey}\`)` : ' (target Sonar project not configured)'}`);
  lines.push(`- **Product Sonar Project (Grave Shift repo):** \`${d.productSonarProjectKey || 'Team-Chappal_graveshift'}\``);
  lines.push(`- **Crash / Resume:** ${d.crashedAndResumed ? `YES (${d.resumeCount} resume event(s))` : 'No'}`);
  lines.push('');

  lines.push('## KPI Summary');
  lines.push('');
  lines.push('| Metric | Value |');
  lines.push('|---|---:|');
  lines.push(`| Autopsied | ${d.kpis.autopsied} |`);
  lines.push(`| Dead silencers removed | ${d.kpis.deadRemoved} |`);
  lines.push(`| Fixes gated / PR (Sonar-proven) | ${d.kpis.provenFixes} (${d.kpis.prsOpened} draft PRs, ${d.kpis.sonarProvenFixes ?? 0} Sonar OK) |`);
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
    lines.push('| Item | Lane | File | Silencer | Diff | Receipt | Sonar | PR | Model |');
    lines.push('|---|---|---|---|---|---|---|---|---|');
    for (const f of d.provenFixes) {
      const hash = f.receiptSha256 ? `\`${f.receiptSha256.slice(0, 12)}\` (${f.receiptVerified ? 'verified' : 'INVALID'})` : 'n/a';
      const sonarCol = f.sonarVerified ? '`OK`' : `\`${f.sonarGate || 'NOT_AVAILABLE'}\` (unverified)`;
      const pr = f.prUrl ? `[#${f.prNumber || 'PR'}](${f.prUrl})` : f.status;
      lines.push(`| \`${f.id}\` | ${f.lane} | \`${f.file}${f.line ? `:${f.line}` : ''}\` | \`${f.kind}\` | ${f.diffStat || 'n/a'} | ${hash} | ${sonarCol} | ${pr} | \`${f.model || 'n/a'}\` |`);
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
  return renderReportHtml(data);
}

export function buildDiscordPayload(data, { reportUrl = null } = {}) {
  const d = data || {};
  const k = d.kpis || {};
  const fields = [
    { name: 'Duration', value: String(d.durationLabel || 'n/a'), inline: true },
    { name: 'Queued', value: String(k.totalItems ?? 0), inline: true },
    { name: 'Kept Justified', value: String(k.keptJustified ?? 0), inline: true },
    { name: 'Autopsied', value: String(k.autopsied ?? 0), inline: true },
    { name: 'Needs Your Call', value: String(k.parked ?? 0), inline: true },
    { name: 'Dead Letters', value: String(k.deadLetters ?? 0), inline: true },
    { name: 'Draft PRs', value: String(k.prsOpened ?? 0), inline: true },
    { name: 'Timeouts', value: String(d.issues?.timeouts ?? 0), inline: true },
    { name: 'Spend', value: String(k.spentLabel || '$0.00'), inline: true }
  ];
  const embed = {
    title: redact(String(d.title || 'Grave Shift — Morning Report')).slice(0, 256),
    description: redact(`Shift \`${d.shiftId || 'unknown'}\` finished (${d.mode || 'live'}). ${d.kpis?.prsOpened ?? 0} draft PRs opened; ${d.kpis?.parked ?? 0} item(s) parked for review.`).slice(0, 4096),
    color: (k.parked ?? 0) > 0 || (k.deadLetters ?? 0) > 0 ? 0xFF4A2E : 0x2A7A4B,
    fields,
    timestamp: d.endedAt || d.generatedAt || new Date().toISOString()
  };
  if (reportUrl) embed.url = redact(String(reportUrl));
  return { username: 'Grave Shift', embeds: [embed] };
}

export async function sendDiscordDigest({
  webhookUrl = process.env.DISCORD_WEBHOOK_URL || '',
  data,
  reportUrl = null,
  fetchImpl = globalThis.fetch,
  timeoutMs = 10000
} = {}) {
  const url = typeof webhookUrl === 'string' ? webhookUrl.trim() : '';
  if (!url) return { ok: false, skipped: true, reason: 'missing_webhook' };
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, skipped: true, reason: 'invalid_webhook_url' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, skipped: true, reason: 'https_required' };
  }
  const payload = buildDiscordPayload(data, { reportUrl });
  const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(timeoutMs)
    : undefined;
  try {
    const res = await fetchImpl(parsed.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal
    });
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, status: res.status };
  } catch (err) {
    return { ok: false, error: redact(err?.message || String(err)) };
  }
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
  savings = null,
  discordWebhookUrl = process.env.DISCORD_WEBHOOK_URL || '',
  discordReportUrl = process.env.DISCORD_REPORT_URL || 'https://team-chappal.github.io/graveshift/reports/overnight/morning-report.html',
  fetchImpl = globalThis.fetch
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

  let discord = { ok: false, skipped: true, reason: 'missing_webhook' };
  if (discordWebhookUrl) {
    discord = await sendDiscordDigest({ webhookUrl: discordWebhookUrl, data, reportUrl: discordReportUrl, fetchImpl });
  }

  return { ok: true, htmlPath, mdPath, jsonPath, data, discord };
}
