export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function buildBriefingSentence(d) {
  const parts = [];
  if (d.kpis.provenFixes > 0) parts.push(`${d.kpis.provenFixes} real issue${d.kpis.provenFixes === 1 ? '' : 's'} fixed and receipt-verified`);
  if (d.kpis.deadRemoved > 0) parts.push(`${d.kpis.deadRemoved} obsolete silencer${d.kpis.deadRemoved === 1 ? '' : 's'} cleared`);
  if (d.kpis.keptJustified > 0) parts.push(`${d.kpis.keptJustified} documented suppression${d.kpis.keptJustified === 1 ? '' : 's'} respected`);
  if (d.needsUser.length > 0) parts.push(`${d.needsUser.length} item${d.needsUser.length === 1 ? '' : 's'} awaiting your permission`);
  const summaryTail = parts.length > 0 ? parts.join(', ') + '.' : 'No actionable silencers were found during this shift.';
  const crashNote = d.crashedAndResumed ? ` Survived ${d.resumeCount} crash/resume cycle${d.resumeCount === 1 ? '' : 's'} with zero repeated work.` : ' Ran uninterrupted.';
  return `Autopsied ${d.kpis.autopsied} of ${d.kpis.totalItems} discovered silencer${d.kpis.totalItems === 1 ? '' : 's'} in ${d.durationLabel}. ${summaryTail}${crashNote}`;
}

export function renderReportHtml(data) {
  const d = data;
  const e = escapeHtml;

  const cleanList = Array.isArray(d.provenClean) ? d.provenClean : [];
  const keptList = Array.isArray(d.keptJustifiedList) ? d.keptJustifiedList : [];
  const laneCounts = { A: 0, A2: 0, B: 0, C: 0 };
  for (const item of [...d.provenFixes, ...cleanList, ...keptList, ...d.needsUser.map((n) => ({ lane: n.lane || (n.reason === 'sonar_proof_unavailable' ? 'A2' : 'A') }))]) {
    const l = item.lane || 'A';
    if (laneCounts[l] !== undefined) laneCounts[l]++;
  }
  const maxLane = Math.max(1, laneCounts.A, laneCounts.A2, laneCounts.B, laneCounts.C);

  const outcomeRows = [
    { label: 'Proven fixes', count: Number(d.kpis.provenFixes || 0), color: 'var(--ok)' },
    { label: 'Dead removed', count: Number(d.kpis.deadRemoved || 0), color: 'var(--ink-2)' },
    { label: 'Kept justified', count: Number(d.kpis.keptJustified || 0), color: 'var(--muted)' },
    { label: 'Needs permission', count: Number(d.needsUser.length || 0), color: 'var(--accent)' },
    { label: 'Dead letters', count: Number(d.kpis.deadLetters || 0), color: 'var(--bad)' }
  ];
  const maxOutcome = Math.max(1, ...outcomeRows.map((o) => o.count));

  const permissionReasons = new Map();
  for (const n of d.needsUser) {
    const r = n.reason || 'needs_review';
    if (!permissionReasons.has(r)) permissionReasons.set(r, []);
    permissionReasons.get(r).push(n);
  }

  const reasonLabels = {
    needs_secret: 'Requires Secret / Credential',
    undeclared_env: 'Undeclared Environment Variable',
    auth_crypto: 'Auth / Crypto Security Review',
    protected_path: 'Protected File Path Modified',
    anti_cheat_blocked: 'Anti-Cheat Guard Blocked Edit',
    sonar_gate_failed: 'SonarQube Quality Gate Failed',
    sonar_proof_unavailable: 'SonarQube PR Proof Unavailable',
    pr_cap_reached: 'Draft PR Cap Reached',
    test_needs_env: 'Test Needs External Environment',
    tirion_failed: 'Writer Failed After Max Attempts'
  };

  const permissionGroupsHtml = d.needsUser.length === 0
    ? `<div class="empty-card"><div class="empty-title">Clear queue</div><p>No items are waiting for your permission or manual review.</p></div>`
    : Array.from(permissionReasons.entries()).map(([reason, entries]) => `
      <div class="group-block">
        <div class="group-head">
          <span class="group-title">${e(reasonLabels[reason] || reason.replace(/_/g, ' '))}</span>
          <span class="count-chip">${entries.length}</span>
        </div>
        <div class="perm-list">
          ${entries.map((n) => `
            <div class="perm-card" data-item-id="${e(n.itemId)}">
              <div class="perm-top">
                <div class="perm-id-row">
                  <span class="sev-dot sev-${e(String(n.risk || 'MEDIUM').toLowerCase())}"></span>
                  <code class="mono-strong">${e(n.itemId)}</code>
                  <span class="chip">${e(n.risk || 'MEDIUM')}</span>
                  <span class="chip chip-muted">${e(reason)}</span>
                </div>
                <div class="triage-group" role="group" aria-label="Triage decision for ${e(n.itemId)}">
                  <button type="button" class="triage-btn" data-triage="pending" data-id="${e(n.itemId)}">Pending</button>
                  <button type="button" class="triage-btn" data-triage="approve" data-id="${e(n.itemId)}">Approve</button>
                  <button type="button" class="triage-btn" data-triage="defer" data-id="${e(n.itemId)}">Defer</button>
                </div>
              </div>
              <div class="perm-body">
                <div class="perm-loc"><span class="label-inline">Location</span> <code>${e(n.file)}${n.line ? `:${e(n.line)}` : ''}</code></div>
                ${n.snippetRedacted ? `<pre class="code-snip">${e(n.snippetRedacted)}</pre>` : ''}
                <div class="perm-action">${e(n.suggestedAction || (reason === 'sonar_proof_unavailable' ? 'Enable SonarQube Cloud PR analysis to prove removal safely, or confirm manual removal.' : 'Review this item locally before allowing an automated change.'))}</div>
              </div>
              <div class="perm-foot">
                <button type="button" class="ghost-btn copy-btn" data-copy="${e(n.itemId)}">Copy ID</button>
                <button type="button" class="ghost-btn copy-btn" data-copy="${e(`${n.file}${n.line ? `:${n.line}` : ''}`)}">Copy Path</button>
              </div>
            </div>`).join('\n')}
        </div>
      </div>`).join('\n');

  const fixesMasterHtml = d.provenFixes.length === 0
    ? `<div class="empty-card"><div class="empty-title">No fixes have passed Gate yet</div><p>Proven fixes with verified SHA-256 receipts will appear here once Gate completes.</p></div>`
    : d.provenFixes.map((f, idx) => `
      <button type="button" class="master-row${idx === 0 ? ' selected' : ''}" data-fix-idx="${idx}" data-lane="${e(f.lane)}" data-search="${e(`${f.id} ${f.file} ${f.kind} ${f.raw} ${f.model || ''}`.toLowerCase())}">
        <div class="mr-top">
          <code class="mono-strong">${e(f.id)}</code>
          <span class="chip">${e(f.lane)}</span>
          <span class="status-text ${f.receiptVerified ? 'ok' : 'bad'}">${f.receiptVerified ? 'Verified' : 'Invalid'}</span>
        </div>
        <div class="mr-file"><code>${e(f.file)}${f.line ? `:${e(f.line)}` : ''}</code></div>
        <div class="mr-meta">${e(f.kind)} · ${e(f.diffStat || 'diff recorded')} · ${f.prUrl ? `PR #${e(f.prNumber || '')}` : (d.mode === 'demo' ? 'Offline demo' : e(f.status))}</div>
      </button>`).join('\n');

  const firstFix = d.provenFixes[0] || null;
  const inspectorFallback = firstFix
    ? `
      <div class="insp-head">
        <div>
          <div class="insp-kicker">Receipt Inspector</div>
          <h3 class="insp-title">${e(firstFix.id)}</h3>
          <div class="insp-sub"><code>${e(firstFix.file)}${firstFix.line ? `:${e(firstFix.line)}` : ''}</code></div>
        </div>
        <span class="pill ${firstFix.receiptVerified ? 'pill-ok' : 'pill-bad'}">${firstFix.receiptVerified ? 'verified' : 'invalid'}</span>
      </div>
      <div class="insp-kv">
        <div><span class="kv-k">Outcome</span><span class="kv-v">${firstFix.prUrl ? `<a href="${e(firstFix.prUrl)}" rel="noopener noreferrer">Draft PR #${e(firstFix.prNumber || '')}</a>` : (d.mode === 'demo' ? 'Gated (offline demo)' : e(firstFix.status))}</span></div>
        <div><span class="kv-k">Diff Stat</span><span class="kv-v">${e(firstFix.diffStat || 'n/a')}</span></div>
        <div><span class="kv-k">Writer</span><span class="kv-v"><code>${e(firstFix.model || 'n/a')}</code></span></div>
        <div><span class="kv-k">Session</span><span class="kv-v"><code>${e(firstFix.sessionId || 'n/a')}</code></span></div>
      </div>
      <div class="insp-block"><div class="kv-k">Silencer Removed</div><pre class="code-snip">${e(firstFix.raw || firstFix.kind)}</pre></div>
      <div class="insp-block"><div class="kv-k">Reopened Error (Before)</div><pre class="code-snip">${e(firstFix.beforeError || 'No error captured')}</pre></div>
      <div class="insp-block"><div class="kv-k">Receipt SHA-256</div><pre class="code-snip">${e(firstFix.receiptSha256 || 'n/a')}</pre></div>`
    : `<div class="empty-card"><div class="empty-title">Select a fix</div><p>No proven fixes to inspect yet.</p></div>`;

  const cleanTableRows = cleanList.length === 0
    ? '<tr class="empty-tr"><td colspan="4">No obsolete silencers cleared cleanly in this shift.</td></tr>'
    : cleanList.map((c) => `
      <tr>
        <td><code class="mono-strong">${e(c.id)}</code></td>
        <td><span class="chip">${e(c.lane)}</span></td>
        <td><code>${e(c.file)}${c.line ? `:${e(c.line)}` : ''}</code></td>
        <td><span class="chip chip-muted">${e(c.kind)}</span> <code class="muted-code">${e(c.raw)}</code></td>
      </tr>`).join('\n');

  const keptRows = keptList.length === 0
    ? '<p class="muted-p">No justified suppressions skipped.</p>'
    : `<div class="table-card"><table class="tbl"><thead><tr><th>Item</th><th>Location</th><th>Rationale</th><th>Snippet</th></tr></thead><tbody>${keptList.map((k) => `<tr><td><code class="mono-strong">${e(k.id)}</code></td><td><code>${e(k.file)}${k.line ? `:${e(k.line)}` : ''}</code></td><td><span class="chip chip-info">${e(k.evidence || 'documented')}</span></td><td><code class="muted-code">${e(k.raw)}</code></td></tr>`).join('\n')}</tbody></table></div>`;

  const timelineRows = d.timeline.length === 0
    ? '<tr class="empty-tr"><td colspan="4">No events logged yet.</td></tr>'
    : d.timeline.map((ev) => {
      const cat = ev.event === 'item.transition' ? 'transition' : ev.event === 'tirion.call' ? 'tirion' : ev.event === 'guard.block' ? 'guard' : 'shift';
      const tm = (String(ev.ts || '').match(/T(\d{2}:\d{2}:\d{2}(?:\.\d{3})?)/) || [])[1] || ev.ts || '—';
      const tr = ev.from || ev.to ? `<span class="muted-code">${e(ev.from || '∅')}</span> → <strong>${e(ev.to || '∅')}</strong>` : '';
      const divider = ev.event === 'shift.resume'
        ? '<tr class="resume-row"><td colspan="4">Checkpoint restored after restart — continuing without repeating completed items</td></tr>'
        : '';
      return `${divider}<tr class="ev-row" data-cat="${e(cat)}"><td class="mono muted nowrap">${e(tm)}</td><td class="nowrap"><span class="ev-dot ev-${e(cat)}"></span><code class="ev-code">${e(ev.event)}</code></td><td class="mono nowrap">${e(ev.itemId || '—')}</td><td>${tr}${ev.summary ? `${tr ? ' · ' : ''}<span class="muted">${e(ev.summary)}</span>` : ''}</td></tr>`;
    }).join('\n');

  const briefing = buildBriefingSentence(d);
  const embeddedState = safeJsonForScript({
    shiftId: d.shiftId,
    mode: d.mode,
    fixes: d.provenFixes,
    needsUser: d.needsUser
  });

  const totalReceipts = d.security.receiptsValid + d.security.receiptsInvalid;
  const receiptPct = totalReceipts > 0 ? Math.round((d.security.receiptsValid / totalReceipts) * 100) : 100;

  return `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(d.title)}</title>
<style>
  :root {
    color-scheme: light;
    --bg: #efece4;
    --sidebar: #e6e2d7;
    --surface: #faf8f3;
    --surface-2: #f1eee6;
    --ink: #1a1916;
    --ink-2: #4a463d;
    --muted: #6f6a5f;
    --border: #cfc9bc;
    --border-strong: #a9a293;
    --rule: #1a1916;
    --accent: #b23a24;
    --accent-soft: #f5e6e2;
    --ok: #245a3e;
    --ok-soft: #e3ece6;
    --teal: #4a463d;
    --warn: #b23a24;
    --warn-soft: #f5e6e2;
    --bad: #8f1d1d;
    --bad-soft: #f3e2e2;
    --info: #3a4654;
    --info-soft: #e5e8ec;
    --shadow: none;
    --serif: "Iowan Old Style", "Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif;
    --sans: "Segoe UI Variable Text", "Segoe UI", "Helvetica Neue", Arial, sans-serif;
    --mono: "Cascadia Mono", Consolas, "SFMono-Regular", Menlo, "Liberation Mono", monospace;
    --r: 2px;
  }
  [data-theme="dark"] {
    color-scheme: dark;
    --bg: #11100d;
    --sidebar: #161511;
    --surface: #1b1a16;
    --surface-2: #22201b;
    --ink: #ede9df;
    --ink-2: #c5bfb2;
    --muted: #8b8579;
    --border: #2f2c25;
    --border-strong: #4a453b;
    --rule: #d8d2c5;
    --accent: #d96448;
    --accent-soft: rgba(217,100,72,0.14);
    --ok: #6aa884;
    --ok-soft: rgba(106,168,132,0.14);
    --teal: #b2ab9d;
    --warn: #d96448;
    --warn-soft: rgba(217,100,72,0.14);
    --bad: #e06c6c;
    --bad-soft: rgba(224,108,108,0.14);
    --info: #93a3b8;
    --info-soft: rgba(147,163,184,0.14);
    --shadow: none;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: var(--sans);
    font-size: 13px;
    line-height: 1.5;
    color: var(--ink);
    background: var(--bg);
    -webkit-font-smoothing: antialiased;
    text-rendering: optimizeLegibility;
  }
  a { color: var(--accent); text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1px; }
  a:hover { opacity: 0.78; }
  code { font-family: var(--mono); font-size: 11.5px; }
  .mono { font-family: var(--mono); font-size: 11.5px; }
  .mono-strong { font-family: var(--mono); font-size: 11.5px; font-weight: 600; color: var(--ink); }
  .muted { color: var(--muted); }
  .muted-code { color: var(--muted); font-size: 11px; }
  .muted-p { color: var(--muted); font-size: 12.5px; margin: 6px 0; }
  .nowrap { white-space: nowrap; }

  .shell { display: grid; grid-template-columns: 232px 1fr; align-items: stretch; }

  .sidebar {
    background: var(--sidebar);
    border-right: 1px solid var(--border);
    padding: 18px 14px;
    display: flex;
    flex-direction: column;
    position: sticky;
    top: 0;
  }
  .brand { display: flex; align-items: center; gap: 10px; padding: 2px 4px 16px; border-bottom: 2px solid var(--rule); margin-bottom: 16px; }
  .brand-mark { width: 28px; height: 28px; border-radius: var(--r); background: var(--accent); color: #faf8f3; display: grid; place-items: center; flex-shrink: 0; }
  .brand-name { font-family: var(--serif); font-weight: 600; font-size: 17px; letter-spacing: -0.015em; line-height: 1.05; }
  .brand-sub { font-family: var(--mono); font-size: 9.5px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.12em; margin-top: 3px; }

  .nav-group { margin-bottom: 16px; }
  .nav-label { font-family: var(--mono); font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.13em; color: var(--muted); padding: 0 8px 6px; font-weight: 600; }
  .nav-btn {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    background: transparent;
    border: none;
    border-left: 2px solid transparent;
    color: var(--ink-2);
    font-family: var(--sans);
    font-size: 12.5px;
    font-weight: 500;
    padding: 7px 9px;
    border-radius: 0 var(--r) var(--r) 0;
    cursor: pointer;
    text-align: left;
    margin-bottom: 1px;
  }
  .nav-btn:hover { color: var(--ink); background: var(--surface-2); }
  .nav-btn.active { border-left-color: var(--accent); background: var(--surface); color: var(--ink); font-weight: 600; }
  .nav-left { display: inline-flex; align-items: center; gap: 8px; }
  .nav-icon { width: 13.5px; height: 13.5px; opacity: 0.65; flex-shrink: 0; }
  .nav-btn.active .nav-icon { opacity: 1; color: var(--accent); }
  .nav-badge { font-family: var(--mono); font-size: 10px; padding: 1px 6px; border-radius: var(--r); border: 1px solid var(--border-strong); color: var(--ink-2); background: transparent; }
  .nav-badge.warn { border-color: var(--accent); color: var(--accent); background: var(--accent-soft); font-weight: 700; }
  .nav-badge.ok { border-color: var(--ok); color: var(--ok); background: var(--ok-soft); font-weight: 700; }

  .sidebar-foot { margin-top: auto; padding-top: 12px; border-top: 1px solid var(--border); font-size: 11px; color: var(--muted); }
  .foot-meta { padding: 0 4px 10px; font-family: var(--mono); font-size: 10px; line-height: 1.6; letter-spacing: 0.02em; word-break: break-all; }
  .foot-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .kbd-hint { padding: 9px 4px 0; font-family: var(--mono); font-size: 9.5px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); }

  .main { display: flex; flex-direction: column; min-width: 0; }
  .topbar {
    position: sticky;
    top: 0;
    z-index: 10;
    height: 50px;
    background: var(--bg);
    border-bottom: 1px solid var(--border);
    padding: 0 32px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .crumb { display: flex; align-items: center; gap: 8px; min-width: 0; font-family: var(--mono); font-size: 11px; letter-spacing: 0.04em; color: var(--muted); }
  .crumb strong { color: var(--ink); font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; font-size: 10.5px; }
  .top-right { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
  .pill {
    font-family: var(--mono);
    font-size: 9.5px;
    font-weight: 600;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    padding: 3px 8px;
    border-radius: var(--r);
    border: 1px solid var(--border-strong);
    background: transparent;
    color: var(--ink-2);
    white-space: nowrap;
  }
  .pill-ok { border-color: var(--ok); color: var(--ok); background: var(--ok-soft); }
  .pill-warn { border-color: var(--accent); color: var(--accent); background: var(--accent-soft); }
  .pill-bad { border-color: var(--bad); color: var(--bad); background: var(--bad-soft); }
  .pill-info { border-color: var(--border-strong); color: var(--ink-2); background: var(--surface); }

  .content { padding: 28px 32px 56px; max-width: 1080px; width: 100%; }
  .view { display: none; }
  .view.active { display: block; }
  .view-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; padding-bottom: 12px; border-bottom: 2px solid var(--rule); margin-bottom: 18px; }
  .view-title { margin: 0; font-family: var(--serif); font-size: 26px; font-weight: 500; letter-spacing: -0.02em; line-height: 1.15; }
  .view-sub { color: var(--muted); font-size: 12.5px; margin-top: 4px; }

  .briefing {
    background: var(--surface);
    border: 1px solid var(--border);
    border-top: 2px solid var(--rule);
    border-radius: var(--r);
    padding: 24px 26px 22px;
    margin-bottom: 20px;
  }
  .briefing-kicker { font-family: var(--mono); font-size: 10px; text-transform: uppercase; letter-spacing: 0.14em; color: var(--accent); margin-bottom: 8px; font-weight: 600; }
  .briefing-title { margin: 0 0 10px; font-family: var(--serif); font-size: 31px; font-weight: 500; letter-spacing: -0.025em; line-height: 1.15; }
  .briefing-text { margin: 0; font-size: 14px; color: var(--ink-2); max-width: 74ch; line-height: 1.62; }

  /* Architectural hairline ledger strip instead of 4 floating rounded boxes */
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--r);
    margin-bottom: 20px;
  }
  .kpi { padding: 18px 20px; border-right: 1px solid var(--border); }
  .kpi:last-child { border-right: none; }
  .kpi-label { font-family: var(--mono); font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.11em; color: var(--muted); font-weight: 600; }
  .kpi-val { font-family: var(--serif); font-size: 36px; font-weight: 500; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; margin-top: 6px; line-height: 1.05; color: var(--ink); }
  .kpi-val.warn { color: var(--accent); }
  .kpi-val.ok { color: var(--ok); }
  .kpi-sub { font-family: var(--mono); font-size: 10.5px; color: var(--muted); margin-top: 7px; }

  .two-col { display: grid; grid-template-columns: 1.35fr 1fr; gap: 16px; margin-bottom: 20px; }
  .panel { background: var(--surface); border: 1px solid var(--border); border-radius: var(--r); padding: 18px 20px; }
  .panel-head { display: flex; justify-content: space-between; align-items: baseline; padding-bottom: 10px; border-bottom: 1px solid var(--border); margin-bottom: 15px; }
  .panel-title { font-family: var(--mono); font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.11em; font-weight: 600; color: var(--ink); }
  .bar-list { display: flex; flex-direction: column; gap: 12px; }
  .bar-row { display: grid; grid-template-columns: 124px 1fr 28px; align-items: center; gap: 12px; font-size: 12.5px; color: var(--ink-2); }
  .bar-track { height: 7px; background: var(--surface-2); border-radius: 0; overflow: hidden; }
  .bar-fill { height: 100%; border-radius: 0; }
  .bar-num { font-family: var(--serif); font-size: 16px; font-weight: 500; text-align: right; font-variant-numeric: tabular-nums; color: var(--ink); }

  .lane-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0; border: 1px solid var(--border); }
  .lane-box { background: var(--surface); padding: 12px 14px; border-right: 1px solid var(--border); border-bottom: 1px solid var(--border); }
  .lane-box:nth-child(2n) { border-right: none; }
  .lane-box:nth-child(n+3) { border-bottom: none; }
  .lane-box-top { display: flex; justify-content: space-between; font-family: var(--mono); font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); margin-bottom: 4px; }
  .lane-box-num { font-family: var(--serif); font-size: 26px; font-weight: 500; font-variant-numeric: tabular-nums; margin-bottom: 7px; line-height: 1.05; }

  .preview-cta { display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; padding: 16px 20px; border-radius: var(--r); border: 1px solid var(--border); border-left: 3px solid var(--accent); background: var(--surface); }
  .preview-cta-title { font-family: var(--serif); font-size: 16px; font-weight: 600; color: var(--accent); }
  .preview-cta-sub { font-size: 12.5px; color: var(--ink-2); margin-top: 2px; }

  .btn, .ghost-btn {
    font-family: var(--mono);
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    border-radius: var(--r);
    padding: 6px 11px;
    cursor: pointer;
    border: 1px solid var(--border-strong);
    background: var(--surface);
    color: var(--ink);
  }
  .btn:hover, .ghost-btn:hover { border-color: var(--ink); }
  .btn-primary { background: var(--ink); color: var(--bg); border-color: var(--ink); }
  .btn-primary:hover { background: var(--accent); border-color: var(--accent); color: #faf8f3; }
  .ghost-btn { background: transparent; padding: 4px 8px; font-size: 10px; color: var(--muted); border-color: var(--border); }
  .ghost-btn:hover { color: var(--ink); }

  .chip { display: inline-block; font-family: var(--mono); font-size: 10px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; padding: 2px 6px; border-radius: var(--r); background: var(--surface-2); color: var(--ink-2); border: 1px solid var(--border); }
  .chip-muted { font-weight: 500; color: var(--muted); text-transform: none; letter-spacing: 0; }
  .chip-info { background: var(--info-soft); color: var(--info); border-color: transparent; }
  .count-chip { font-family: var(--mono); font-size: 10px; letter-spacing: 0.06em; padding: 1px 6px; border-radius: var(--r); background: transparent; border: 1px solid var(--border-strong); color: var(--muted); }
  .sev-dot { width: 7px; height: 7px; border-radius: 0; display: inline-block; }
  .sev-high { background: var(--bad); }
  .sev-medium { background: var(--accent); }
  .sev-low { background: var(--muted); }

  .group-block { margin-bottom: 20px; }
  .group-head { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; padding-bottom: 6px; border-bottom: 1px solid var(--border); }
  .group-title { font-family: var(--serif); font-size: 16px; font-weight: 500; }
  .perm-list { display: flex; flex-direction: column; gap: 10px; }
  .perm-card { background: var(--surface); border: 1px solid var(--border); border-left: 3px solid var(--accent); border-radius: var(--r); padding: 16px 18px; }
  .perm-card[data-decision="approve"] { border-left-color: var(--ok); }
  .perm-card[data-decision="defer"] { border-left-color: var(--muted); opacity: 0.72; }
  .perm-top { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 10px; }
  .perm-id-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .triage-group { display: inline-flex; border: 1px solid var(--border-strong); border-radius: var(--r); overflow: hidden; }
  .triage-btn { border: none; border-right: 1px solid var(--border); background: var(--surface-2); color: var(--muted); font-size: 10px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; padding: 5px 10px; cursor: pointer; font-family: var(--mono); }
  .triage-btn:last-child { border-right: none; }
  .triage-btn.active { background: var(--ink); color: var(--bg); }
  .perm-loc { font-size: 12px; margin-bottom: 6px; }
  .label-inline { font-family: var(--mono); font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.1em; color: var(--muted); margin-right: 6px; }
  .code-snip { margin: 6px 0; padding: 10px 12px; background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--r); font-family: var(--mono); font-size: 11.5px; overflow-x: auto; white-space: pre-wrap; word-break: break-word; }
  .perm-action { font-size: 12.5px; color: var(--ink-2); margin-top: 8px; }
  .perm-foot { display: flex; gap: 6px; margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--border); }

  .toolbar { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 14px; }
  .filter-tabs { display: flex; gap: 4px; flex-wrap: wrap; }
  .filter-tabs button { font-family: var(--mono); font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; padding: 5px 10px; border-radius: var(--r); border: 1px solid var(--border); background: transparent; color: var(--muted); cursor: pointer; }
  .filter-tabs button:hover { color: var(--ink); border-color: var(--border-strong); }
  .filter-tabs button.active { background: var(--ink); color: var(--bg); border-color: var(--ink); }
  .search-box { font-family: var(--mono); font-size: 11.5px; padding: 6px 10px; border-radius: var(--r); border: 1px solid var(--border-strong); background: var(--surface); color: var(--ink); min-width: 220px; }
  .search-box:focus { outline: none; border-color: var(--accent); }

  .split { display: grid; grid-template-columns: 330px 1fr; gap: 16px; align-items: start; }
  .master-list { display: flex; flex-direction: column; gap: 6px; }
  .master-row {
    width: 100%;
    text-align: left;
    background: var(--surface);
    border: 1px solid var(--border);
    border-left: 3px solid transparent;
    border-radius: var(--r);
    padding: 12px 13px;
    cursor: pointer;
    color: var(--ink);
    font-family: var(--sans);
  }
  .master-row:hover { border-color: var(--border-strong); }
  .master-row.selected { border-color: var(--border-strong); border-left-color: var(--accent); }
  .mr-top { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; }
  .status-text { margin-left: auto; font-family: var(--mono); font-size: 9.5px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
  .status-text.ok { color: var(--ok); }
  .status-text.bad { color: var(--bad); }
  .mr-file { font-size: 12px; margin-bottom: 3px; word-break: break-all; }
  .mr-meta { font-size: 11px; color: var(--muted); }

  .inspector { background: var(--surface); border: 1px solid var(--border); border-top: 2px solid var(--rule); border-radius: var(--r); padding: 20px 22px; }
  .insp-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; padding-bottom: 14px; border-bottom: 1px solid var(--border); margin-bottom: 16px; }
  .insp-kicker { font-family: var(--mono); font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.12em; color: var(--accent); font-weight: 600; }
  .insp-title { margin: 3px 0; font-size: 20px; font-family: var(--serif); font-weight: 500; }
  .insp-sub { color: var(--muted); font-size: 12px; }
  .insp-kv { display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px; margin-bottom: 16px; }
  .kv-k { display: block; font-family: var(--mono); font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.1em; color: var(--muted); margin-bottom: 3px; }
  .kv-v { font-size: 12.5px; font-weight: 500; }
  .insp-block { margin-bottom: 12px; }

  .table-card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--r); overflow-x: auto; }
  table.tbl { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  .tbl th { text-align: left; font-family: var(--mono); font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.1em; color: var(--muted); padding: 10px 14px; background: var(--surface-2); border-bottom: 1px solid var(--border); font-weight: 600; }
  .tbl td { padding: 10px 14px; border-bottom: 1px solid var(--border); vertical-align: top; }
  .tbl tr:last-child td { border-bottom: none; }
  .empty-tr td { color: var(--muted); font-style: italic; padding: 16px 14px; }

  .sec-title-sm { font-family: var(--serif); font-size: 16px; font-weight: 500; margin: 24px 0 10px; }
  .stat-strip-6 { display: grid; grid-template-columns: repeat(6, 1fr); background: var(--surface); border: 1px solid var(--border); border-radius: var(--r); margin-bottom: 16px; }
  .mini-stat { padding: 14px 16px; border-right: 1px solid var(--border); }
  .mini-stat:last-child { border-right: none; }
  .mini-stat .n { font-family: var(--serif); font-size: 26px; font-weight: 500; font-variant-numeric: tabular-nums; line-height: 1.1; }
  .mini-stat .l { font-family: var(--mono); font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); margin-top: 4px; }

  .note-box { background: var(--surface); border: 1px solid var(--border); border-left: 3px solid var(--accent); border-radius: 0 var(--r) var(--r) 0; padding: 14px 18px; font-size: 12.5px; color: var(--ink-2); margin-top: 14px; }
  .meter { height: 6px; background: var(--surface-2); border-radius: 0; overflow: hidden; margin-top: 10px; }
  .meter > span { display: block; height: 100%; background: var(--ok); }

  .ev-dot { width: 6px; height: 6px; border-radius: 0; display: inline-block; margin-right: 7px; vertical-align: middle; }
  .ev-transition { background: var(--ink-2); }
  .ev-tirion { background: var(--ok); }
  .ev-guard { background: var(--bad); }
  .ev-shift { background: var(--muted); }
  .ev-code { font-size: 11px; }
  .resume-row td { background: var(--accent-soft); color: var(--accent); font-family: var(--mono); font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; text-align: center; font-weight: 700; padding: 7px 12px; }

  .empty-card { background: var(--surface); border: 1px dashed var(--border-strong); border-radius: var(--r); padding: 28px; text-align: center; color: var(--muted); }
  .empty-title { font-family: var(--serif); font-size: 16px; font-weight: 500; color: var(--ink); margin-bottom: 4px; }

  @media (max-width: 860px) {
    .shell { grid-template-columns: 1fr; }
    .sidebar { position: static; height: auto; border-right: none; border-bottom: 1px solid var(--border); }
    .kpi-grid { grid-template-columns: repeat(2, 1fr); }
    .kpi { border-bottom: 1px solid var(--border); }
    .kpi:nth-child(2n) { border-right: none; }
    .kpi:nth-last-child(-n+2) { border-bottom: none; }
    .two-col, .split { grid-template-columns: 1fr; }
    .stat-strip-6 { grid-template-columns: repeat(3, 1fr); }
    .topbar { position: static; height: auto; padding: 10px 16px; flex-wrap: wrap; gap: 8px; }
    .crumb { width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .top-right { flex-wrap: wrap; }
    .content { padding: 18px 16px 40px; }
  }
  @media print {
    .sidebar, .topbar, .toolbar, .triage-group, .perm-foot, .preview-cta button { display: none !important; }
    .shell { grid-template-columns: 1fr; }
    .view { display: block !important; margin-bottom: 28px; break-inside: avoid; }
    body { background: #fff; color: #000; }
  }
</style>
</head>
<body>
<div class="shell">
  <aside class="sidebar">
    <div class="brand">
      <div class="brand-mark" aria-hidden="true">
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none"><path d="M8 1.5L13.5 4v4.1c0 3.1-2.3 5.5-5.5 6.4C4.8 13.6 2.5 11.2 2.5 8.1V4L8 1.5Z" stroke="currentColor" stroke-width="1.5"/><path d="M5.7 8.1l1.6 1.6 3.1-3.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </div>
      <div>
        <div class="brand-name">Grave Shift</div>
        <div class="brand-sub">${e(d.mode)} shift report</div>
      </div>
    </div>

    <div class="nav-group">
      <div class="nav-label">Briefing</div>
      <button type="button" class="nav-btn active" data-view="overview">
        <span class="nav-left"><svg class="nav-icon" viewBox="0 0 16 16" fill="none"><rect x="2" y="2" width="5" height="5" rx="1" stroke="currentColor" stroke-width="1.4"/><rect x="9" y="2" width="5" height="5" rx="1" stroke="currentColor" stroke-width="1.4"/><rect x="2" y="9" width="5" height="5" rx="1" stroke="currentColor" stroke-width="1.4"/><rect x="9" y="9" width="5" height="5" rx="1" stroke="currentColor" stroke-width="1.4"/></svg>Overview</span>
      </button>
      <button type="button" class="nav-btn" data-view="permission">
        <span class="nav-left"><svg class="nav-icon" viewBox="0 0 16 16" fill="none"><path d="M8 2.2l6 11H2l6-11Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M8 6.4v3.2M8 11.5h.01" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>Needs Permission</span>
        <span class="nav-badge${d.needsUser.length > 0 ? ' warn' : ''}">${e(d.needsUser.length)}</span>
      </button>
    </div>

    <div class="nav-group">
      <div class="nav-label">Findings</div>
      <button type="button" class="nav-btn" data-view="fixes">
        <span class="nav-left"><svg class="nav-icon" viewBox="0 0 16 16" fill="none"><path d="M3 8.5l3 3 7-7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>Proven Fixes</span>
        <span class="nav-badge${d.provenFixes.length > 0 ? ' ok' : ''}">${e(d.provenFixes.length)}</span>
      </button>
      <button type="button" class="nav-btn" data-view="clean">
        <span class="nav-left"><svg class="nav-icon" viewBox="0 0 16 16" fill="none"><path d="M3 4.5h10M6 4.5V3h4v1.5M5 4.5l.7 8.5h4.6l.7-8.5" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg>Clean Removals</span>
        <span class="nav-badge">${e(cleanList.length)}</span>
      </button>
      <button type="button" class="nav-btn" data-view="exceptions">
        <span class="nav-left"><svg class="nav-icon" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.4"/><path d="M8 5v3.5M8 11h.01" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>Exceptions</span>
        <span class="nav-badge">${e(d.issues.deadLetters.length + d.issues.timeouts + d.issues.openRemaining)}</span>
      </button>
    </div>

    <div class="nav-group">
      <div class="nav-label">Audit</div>
      <button type="button" class="nav-btn" data-view="security">
        <span class="nav-left"><svg class="nav-icon" viewBox="0 0 16 16" fill="none"><path d="M8 1.5l5 2v4.3c0 3-2 5.4-5 6.7-3-1.3-5-3.7-5-6.7V3.5l5-2Z" stroke="currentColor" stroke-width="1.4"/></svg>Security &amp; Proof</span>
      </button>
      <button type="button" class="nav-btn" data-view="timeline">
        <span class="nav-left"><svg class="nav-icon" viewBox="0 0 16 16" fill="none"><path d="M2.5 4h11M2.5 8h11M2.5 12h7" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>Event Timeline</span>
        <span class="nav-badge">${e(d.eventsCount)}</span>
      </button>
    </div>

    <div class="sidebar-foot">
      <div class="foot-meta">
        <div>${e(d.shiftId)}</div>
        <div>${e(d.target.repo || d.target.dir || 'n/a')}</div>
        ${d.target.remoteUrl ? `<div>${e(d.target.remoteUrl)}</div>` : ''}
        <div>SHA ${e(d.target.baseSha || 'none')} · ${e(d.durationLabel)}</div>
      </div>
      <div class="foot-actions">
        <button type="button" class="btn" id="theme-btn">Theme</button>
        <button type="button" class="btn" onclick="window.print()">Print</button>
      </div>
      <div class="kbd-hint">Keys: 1–7 views · J/K fixes</div>
    </div>
  </aside>

  <div class="main">
    <header class="topbar">
      <div class="crumb">
        <span>${e(d.shiftId)}</span>
        <span>/</span>
        <strong id="crumb-view">Overview</strong>
      </div>
      <div class="top-right">
        <span class="pill pill-info">${e(d.mode)}</span>
        <span class="pill ${d.sonarGate === 'OK' ? 'pill-ok' : 'pill-warn'}">target sonar: ${e(d.sonarGate)}</span>
        <span class="pill ${d.crashedAndResumed ? 'pill-warn' : 'pill-ok'}">${d.crashedAndResumed ? `resumed ${e(d.resumeCount)}×` : 'uninterrupted'}</span>
      </div>
    </header>

    <main class="content">
      <section class="view active" id="view-overview" data-label="Overview">
        <div class="briefing">
          <div class="briefing-kicker">Morning Briefing · ${e(d.generatedAt.slice(0, 10))}</div>
          <h1 class="briefing-title">${e(d.title)}</h1>
          <p class="briefing-text">${e(briefing)}</p>
        </div>

        <div class="kpi-grid">
          <div class="kpi">
            <div class="kpi-label">Needs Permission</div>
            <div class="kpi-val${d.needsUser.length > 0 ? ' warn' : ''}">${e(d.needsUser.length)}</div>
            <div class="kpi-sub">${e(d.kpis.parked)} parked in queue</div>
          </div>
          <div class="kpi">
            <div class="kpi-label">Gated / PR Fixes</div>
            <div class="kpi-val${d.kpis.provenFixes > 0 ? ' ok' : ''}">${e(d.kpis.provenFixes)}</div>
            <div class="kpi-sub">${e(d.kpis.sonarProvenFixes ?? 0)} Sonar OK · ${e(d.security.receiptsValid)}/${e(totalReceipts)} receipts valid</div>
          </div>
          <div class="kpi">
            <div class="kpi-label">Dead Silencers Cleared</div>
            <div class="kpi-val">${e(d.kpis.deadRemoved)}</div>
            <div class="kpi-sub">${e(d.kpis.keptJustified)} kept justified</div>
          </div>
          <div class="kpi">
            <div class="kpi-label">Actual Spend</div>
            <div class="kpi-val">${e(d.kpis.spentLabel)}</div>
            <div class="kpi-sub">ref saved ${e(d.kpis.savingsLabel)}</div>
          </div>
        </div>

        <div class="two-col">
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Shift Outcomes</span>
              <span class="count-chip">${e(d.kpis.totalItems)} total</span>
            </div>
            <div class="bar-list">
              ${outcomeRows.map((o) => `
                <div class="bar-row">
                  <span>${e(o.label)}</span>
                  <div class="bar-track"><div class="bar-fill" style="width:${((o.count / maxOutcome) * 100).toFixed(1)}%;background:${o.color};"></div></div>
                  <span class="bar-num">${e(o.count)}</span>
                </div>`).join('\n')}
            </div>
          </div>

          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Coverage by Lane</span>
              <span class="count-chip">A · A2 · B · C</span>
            </div>
            <div class="lane-grid">
              <div class="lane-box"><div class="lane-box-top"><span>Lane A</span><span>Lint</span></div><div class="lane-box-num">${e(laneCounts.A)}</div><div class="bar-track"><div class="bar-fill" style="width:${((laneCounts.A / maxLane) * 100).toFixed(1)}%;background:var(--ink);"></div></div></div>
              <div class="lane-box"><div class="lane-box-top"><span>Lane A2</span><span>NOSONAR</span></div><div class="lane-box-num">${e(laneCounts.A2)}</div><div class="bar-track"><div class="bar-fill" style="width:${((laneCounts.A2 / maxLane) * 100).toFixed(1)}%;background:var(--accent);"></div></div></div>
              <div class="lane-box"><div class="lane-box-top"><span>Lane B</span><span>Types</span></div><div class="lane-box-num">${e(laneCounts.B)}</div><div class="bar-track"><div class="bar-fill" style="width:${((laneCounts.B / maxLane) * 100).toFixed(1)}%;background:var(--muted);"></div></div></div>
              <div class="lane-box"><div class="lane-box-top"><span>Lane C</span><span>Tests</span></div><div class="lane-box-num">${e(laneCounts.C)}</div><div class="bar-track"><div class="bar-fill" style="width:${((laneCounts.C / maxLane) * 100).toFixed(1)}%;background:var(--ok);"></div></div></div>
            </div>
          </div>
        </div>

        ${d.needsUser.length > 0 ? `
          <div class="preview-cta">
            <div>
              <div class="preview-cta-title">${e(d.needsUser.length)} item${d.needsUser.length === 1 ? '' : 's'} require${d.needsUser.length === 1 ? 's' : ''} your decision</div>
              <div class="preview-cta-sub">Grave Shift never guesses on secrets, protected files, anti-cheat blocks, or unprovable suppressions.</div>
            </div>
            <button type="button" class="btn btn-primary" data-jump="permission">Review Permissions →</button>
          </div>` : ''}
      </section>

      <section class="view" id="view-permission" data-label="Needs Permission">
        <div class="view-head">
          <div>
            <h2 class="view-title">Needs Your Permission</h2>
            <div class="view-sub">Triage decisions are stored locally in your browser for this shift and never auto-push or merge.</div>
          </div>
          <div class="top-right">
            <span class="chip" id="triage-summary">0 reviewed</span>
            <button type="button" class="btn" id="export-triage">Copy Decision Summary</button>
          </div>
        </div>
        ${permissionGroupsHtml}
      </section>

      <section class="view" id="view-fixes" data-label="Proven Fixes">
        <div class="view-head">
          <div>
            <h2 class="view-title">Proven Fixes</h2>
            <div class="view-sub">Select a row (or press J / K) to inspect its diff summary, check evidence, and SHA-256 receipt.</div>
          </div>
        </div>
        <div class="toolbar">
          <div class="filter-tabs" id="fix-lane-tabs">
            <button type="button" class="active" data-lane-filter="ALL">All</button>
            <button type="button" data-lane-filter="A">Lane A</button>
            <button type="button" data-lane-filter="B">Lane B</button>
            <button type="button" data-lane-filter="C">Lane C</button>
          </div>
          <input type="search" id="fix-search" class="search-box" aria-label="Search fixes" placeholder="Search file, silencer, model..." />
        </div>
        <div class="split">
          <div class="master-list" id="fix-master">${fixesMasterHtml}</div>
          <div class="inspector" id="fix-inspector">${inspectorFallback}</div>
        </div>
      </section>

      <section class="view" id="view-clean" data-label="Clean Removals">
        <div class="view-head">
          <div>
            <h2 class="view-title">Clean Removals &amp; Justified</h2>
            <div class="view-sub">Obsolete silencers removed cleanly with zero LLM cost, plus documented suppressions intentionally kept.</div>
          </div>
        </div>
        <div class="table-card">
          <table class="tbl">
            <thead><tr><th>Item</th><th>Lane</th><th>Location</th><th>Removed Suppression</th></tr></thead>
            <tbody>${cleanTableRows}</tbody>
          </table>
        </div>
        <h3 class="sec-title-sm">Kept Justified (${e(keptList.length)})</h3>
        ${keptRows}
      </section>

      <section class="view" id="view-exceptions" data-label="Exceptions">
        <div class="view-head">
          <div>
            <h2 class="view-title">Exceptions &amp; Not Done</h2>
            <div class="view-sub">Honest accounting of timeouts, retries, quota pauses, dead letters, and anything left unfinished.</div>
          </div>
        </div>
        <div class="stat-strip-6">
          <div class="mini-stat"><div class="n">${e(d.issues.timeouts)}</div><div class="l">Timeouts</div></div>
          <div class="mini-stat"><div class="n">${e(d.issues.exit75Retries)}</div><div class="l">Exit-75 retries</div></div>
          <div class="mini-stat"><div class="n">${e(d.issues.quotaPauses)}</div><div class="l">Quota pauses</div></div>
          <div class="mini-stat"><div class="n">${e(d.issues.unstabilizedFlakes.length)}</div><div class="l">Unstable flakes</div></div>
          <div class="mini-stat"><div class="n">${e(d.issues.openRemaining)}</div><div class="l">Unfinished</div></div>
          <div class="mini-stat"><div class="n">${e(d.issues.errorCount)}</div><div class="l">Runtime errors</div></div>
        </div>
        ${d.issues.deadLetters.length === 0
          ? `<div class="empty-card"><div class="empty-title">No dead letters</div><p>Every attempted item either resolved, was cleanly removed, or parked explicitly for your review.</p></div>`
          : `<div class="table-card"><table class="tbl"><thead><tr><th>Item</th><th>Location</th><th>Kind</th><th>Reason</th></tr></thead><tbody>${d.issues.deadLetters.map((dl) => `<tr><td><code class="mono-strong">${e(dl.id)}</code></td><td><code>${e(dl.file)}:${e(dl.line ?? '?')}</code></td><td><span class="chip">${e(dl.kind)}</span></td><td>${e(dl.reason)}</td></tr>`).join('\n')}</tbody></table></div>`}
      </section>

      <section class="view" id="view-security" data-label="Security & Proof">
        <div class="view-head">
          <div>
            <h2 class="view-title">Sentinel Security Ledger</h2>
            <div class="view-sub">Deterministic guard checks run before any receipt is sealed or draft PR is opened.</div>
          </div>
        </div>
        <div class="kpi-grid">
          <div class="kpi"><div class="kpi-label">Receipt Integrity</div><div class="kpi-val ok">${e(receiptPct)}%</div><div class="kpi-sub">${e(d.security.receiptsValid)} valid · ${e(d.security.receiptsInvalid)} invalid</div><div class="meter"><span style="width:${e(receiptPct)}%"></span></div></div>
          <div class="kpi"><div class="kpi-label">Anti-Cheat Blocks</div><div class="kpi-val">${e(d.kpis.antiCheatCatches)}</div><div class="kpi-sub">silencers / deleted asserts</div></div>
          <div class="kpi"><div class="kpi-label">Protected Paths</div><div class="kpi-val">${e(d.security.protectedPathBlocks)}</div><div class="kpi-sub">configs / env / locks</div></div>
          <div class="kpi"><div class="kpi-label">Secrets &amp; Redactions</div><div class="kpi-val">${e(d.security.secretBlocks)} / ${e(d.security.totalRedactions)}</div><div class="kpi-sub">blocked / redacted</div></div>
        </div>
        <div class="note-box"><strong>Honest confinement disclosure:</strong> ${e(d.security.windowsConfinementNote)}</div>
      </section>

      <section class="view" id="view-timeline" data-label="Event Timeline">
        <div class="view-head">
          <div>
            <h2 class="view-title">Event Timeline</h2>
            <div class="view-sub">Raw ledger source: <code>${e(d.eventsFile)}</code> (${e(d.eventsCount)} events)</div>
          </div>
        </div>
        <div class="toolbar">
          <div class="filter-tabs" id="ev-tabs">
            <button type="button" class="active" data-ev-cat="ALL">All</button>
            <button type="button" data-ev-cat="transition">Transitions</button>
            <button type="button" data-ev-cat="tirion">Tirion</button>
            <button type="button" data-ev-cat="guard">Guard</button>
            <button type="button" data-ev-cat="shift">Shift</button>
          </div>
        </div>
        <div class="table-card">
          <table class="tbl" id="ev-table">
            <thead><tr><th>UTC Time</th><th>Event</th><th>Item</th><th>Detail</th></tr></thead>
            <tbody>${timelineRows}</tbody>
          </table>
        </div>
      </section>
    </main>
  </div>
</div>

<script id="gs-data" type="application/json">${embeddedState}</script>
<script>
(() => {
  const data = JSON.parse(document.getElementById('gs-data').textContent || '{}');
  const root = document.documentElement;
  const esc = (v) => String(v ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');

  const themeKey = 'gs-report-theme-v2';
  try {
    const saved = localStorage.getItem(themeKey);
    root.setAttribute('data-theme', saved === 'dark' ? 'dark' : 'light');
  } catch (err) {
    root.setAttribute('data-theme', 'light');
  }

  document.getElementById('theme-btn').addEventListener('click', () => {
    const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem(themeKey, next); } catch (err) { console.debug('theme write skipped', err); }
  });

  const viewOrder = ['overview','permission','fixes','clean','exceptions','security','timeline'];
  function switchView(id) {
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
    const sec = document.getElementById('view-' + id);
    const btn = document.querySelector('.nav-btn[data-view="' + id + '"]');
    if (sec) sec.classList.add('active');
    if (btn) btn.classList.add('active');
    const crumb = document.getElementById('crumb-view');
    if (crumb && sec) crumb.textContent = sec.getAttribute('data-label') || id;
  }
  document.querySelectorAll('.nav-btn[data-view]').forEach((b) => b.addEventListener('click', () => switchView(b.getAttribute('data-view'))));
  document.querySelectorAll('[data-jump]').forEach((b) => b.addEventListener('click', () => switchView(b.getAttribute('data-jump'))));

  const triageKey = 'gs-triage-' + (data.shiftId || 'shift');
  let decisions = {};
  try { decisions = JSON.parse(localStorage.getItem(triageKey) || '{}'); } catch (err) { decisions = {}; console.debug('triage read skipped', err); }

  function renderTriage() {
    let reviewed = 0;
    document.querySelectorAll('.perm-card').forEach((card) => {
      const id = card.getAttribute('data-item-id');
      const d = decisions[id] || 'pending';
      if (d !== 'pending') reviewed++;
      card.setAttribute('data-decision', d);
      card.querySelectorAll('.triage-btn').forEach((btn) => btn.classList.toggle('active', btn.getAttribute('data-triage') === d));
    });
    const sum = document.getElementById('triage-summary');
    if (sum) sum.textContent = reviewed + ' reviewed';
  }
  document.querySelectorAll('.triage-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id');
      decisions[id] = btn.getAttribute('data-triage');
      try { localStorage.setItem(triageKey, JSON.stringify(decisions)); } catch (err) { console.debug('triage write skipped', err); }
      renderTriage();
    });
  });
  renderTriage();

  const exportBtn = document.getElementById('export-triage');
  if (exportBtn) {
    exportBtn.addEventListener('click', () => {
      const lines = (data.needsUser || []).map((n) => '[' + (decisions[n.itemId] || 'pending').toUpperCase() + '] ' + n.itemId + ' (' + n.reason + ') ' + n.file + (n.line ? ':' + n.line : ''));
      const text = 'Grave Shift Review — ' + (data.shiftId || '') + '\\n' + (lines.join('\\n') || '(no items)');
      if (navigator.clipboard) {
        navigator.clipboard.writeText(text).then(() => {
          exportBtn.textContent = 'Copied!';
          setTimeout(() => { exportBtn.textContent = 'Copy Decision Summary'; }, 1400);
        }).catch((err) => { console.debug('copy failed', err); });
      }
    });
  }

  function renderInspector(idx) {
    const f = (data.fixes || [])[idx];
    const el = document.getElementById('fix-inspector');
    if (!f || !el) return;
    document.querySelectorAll('.master-row').forEach((r) => r.classList.toggle('selected', Number(r.getAttribute('data-fix-idx')) === idx));
    const outcome = f.prUrl ? '<a href="' + esc(f.prUrl) + '" rel="noopener noreferrer">Draft PR #' + esc(f.prNumber || '') + '</a>' : (data.mode === 'demo' ? 'Gated (offline demo)' : esc(f.status));
    el.innerHTML =
      '<div class="insp-head"><div><div class="insp-kicker">Receipt Inspector</div><h3 class="insp-title">' + esc(f.id) + '</h3><div class="insp-sub"><code>' + esc(f.file) + (f.line ? ':' + esc(f.line) : '') + '</code></div></div><span class="pill ' + (f.receiptVerified ? 'pill-ok' : 'pill-bad') + '">' + (f.receiptVerified ? 'verified' : 'invalid') + '</span></div>' +
      '<div class="insp-kv"><div><span class="kv-k">Outcome</span><span class="kv-v">' + outcome + '</span></div><div><span class="kv-k">Diff Stat</span><span class="kv-v">' + esc(f.diffStat || 'n/a') + '</span></div><div><span class="kv-k">Writer Model</span><span class="kv-v"><code>' + esc(f.model || 'n/a') + '</code></span></div><div><span class="kv-k">Session</span><span class="kv-v"><code>' + esc(f.sessionId || 'n/a') + '</code></span></div></div>' +
      '<div class="insp-block"><div class="kv-k">Silencer Removed</div><pre class="code-snip">' + esc(f.raw || f.kind) + '</pre></div>' +
      '<div class="insp-block"><div class="kv-k">Before Check &amp; Error</div><pre class="code-snip">' + esc((f.beforeCmd ? f.beforeCmd + '\\n' : '') + (f.beforeError || 'No error captured')) + '</pre></div>' +
      '<div class="insp-block"><div class="kv-k">After Check</div><pre class="code-snip">' + esc((f.afterCmd || 'Passed verification') + (f.flakeRuns ? ' (' + f.flakeRuns.passes + '/' + f.flakeRuns.total + ' flake runs passed)' : '')) + '</pre></div>' +
      '<div class="insp-block"><div class="kv-k">Receipt SHA-256</div><pre class="code-snip">' + esc(f.receiptSha256 || 'n/a') + '</pre></div>';
  }
  document.querySelectorAll('.master-row').forEach((r) => r.addEventListener('click', () => renderInspector(Number(r.getAttribute('data-fix-idx')))));

  let activeLane = 'ALL';
  let query = '';
  function applyFixFilters() {
    document.querySelectorAll('.master-row').forEach((r) => {
      const okLane = activeLane === 'ALL' || r.getAttribute('data-lane') === activeLane;
      const okQ = !query || (r.getAttribute('data-search') || '').includes(query);
      r.style.display = okLane && okQ ? '' : 'none';
    });
  }
  document.querySelectorAll('#fix-lane-tabs button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('#fix-lane-tabs button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    activeLane = b.getAttribute('data-lane-filter');
    applyFixFilters();
  }));
  const searchEl = document.getElementById('fix-search');
  if (searchEl) searchEl.addEventListener('input', (e) => { query = String(e.target.value || '').toLowerCase(); applyFixFilters(); });

  document.querySelectorAll('#ev-tabs button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('#ev-tabs button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    const cat = b.getAttribute('data-ev-cat');
    document.querySelectorAll('#ev-table tbody tr.ev-row').forEach((r) => { r.style.display = (cat === 'ALL' || r.getAttribute('data-cat') === cat) ? '' : 'none'; });
  }));

  document.querySelectorAll('.copy-btn').forEach((btn) => btn.addEventListener('click', () => {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(btn.getAttribute('data-copy') || '').then(() => {
      const orig = btn.textContent;
      btn.textContent = 'Copied';
      setTimeout(() => { btn.textContent = orig; }, 1200);
    }).catch((err) => { console.debug('copy failed', err); });
  }));

  document.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    const n = Number(e.key);
    if (n >= 1 && n <= viewOrder.length) { switchView(viewOrder[n - 1]); return; }
    if ((e.key === 'j' || e.key === 'k') && document.getElementById('view-fixes').classList.contains('active')) {
      const visible = Array.from(document.querySelectorAll('.master-row')).filter((r) => r.style.display !== 'none');
      if (visible.length === 0) return;
      const cur = visible.findIndex((r) => r.classList.contains('selected'));
      const next = e.key === 'j' ? Math.min(visible.length - 1, cur + 1) : Math.max(0, cur - 1);
      renderInspector(Number(visible[next].getAttribute('data-fix-idx')));
    }
  });
})();
</script>
</body>
</html>
`;
}
