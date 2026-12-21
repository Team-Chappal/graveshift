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

function buildHeadline(d) {
  const aut = Number(d.kpis.autopsied || 0);
  const fix = Number(d.kpis.provenFixes || 0);
  const clean = Number(d.kpis.deadRemoved || 0);
  const perm = Number(d.needsUser.length || 0);
  if (d.kpis.totalItems === 0) {
    return 'A quiet shift — no unjustified silencers surfaced in the ledger.';
  }
  const bits = [];
  if (fix > 0) bits.push(`${fix} real bug${fix === 1 ? '' : 's'} repaired`);
  if (clean > 0) bits.push(`${clean} dead comment${clean === 1 ? '' : 's'} cleared`);
  if (perm > 0) bits.push(`${perm} awaiting your signature`);
  return `${aut} silencer${aut === 1 ? '' : 's'} reopened overnight. ${bits.join(', ')}.`;
}

function buildLeadParagraph(d) {
  const total = Number(d.kpis.totalItems || 0);
  const kept = Number(d.kpis.keptJustified || 0);
  const resume = d.crashedAndResumed
    ? ` Mid-shift, the runner restarted and resumed cleanly from its atomic checkpoint (${d.resumeCount}×) without repeating a single completed item.`
    : ' The run completed without interruption.';
  const keptText = kept > 0
    ? ` Another ${kept} documented suppression${kept === 1 ? ' was' : 's were'} left untouched under the justification policy.`
    : '';
  return `Across ${d.durationLabel}, Grave Shift scanned ${total} suppression${total === 1 ? '' : 's'}, isolated each candidate in its own worktree, and tested whether the underlying check actually held once the silencer came off.${keptText}${resume}`;
}

function fmtTimeShort(ts) {
  const m = String(ts || '').match(/T(\d{2}:\d{2}:\d{2})/);
  return m ? m[1] : String(ts || '—');
}

const REASON_TITLES = {
  needs_secret: 'Requires a secret or credential',
  undeclared_env: 'Undeclared environment variable',
  auth_crypto: 'Auth or cryptography decision',
  protected_path: 'Protected path touched',
  anti_cheat_blocked: 'Anti-cheat guard intervened',
  sonar_gate_failed: 'SonarQube quality gate failed',
  sonar_proof_unavailable: 'SonarQube PR proof unavailable',
  pr_cap_reached: 'Draft PR cap reached',
  test_needs_env: 'Test requires external environment',
  tirion_failed: 'Writer failed after retries'
};

export function renderReportHtml(data) {
  const d = data;
  const e = escapeHtml;

  const cleanList = Array.isArray(d.provenClean) ? d.provenClean : [];
  const keptList = Array.isArray(d.keptJustifiedList) ? d.keptJustifiedList : [];
  const totalReceipts = d.security.receiptsValid + d.security.receiptsInvalid;
  const headline = buildHeadline(d);
  const lead = buildLeadParagraph(d);

  // Horizontal SVG-free timeline ribbon markers
  const timelineEvents = Array.isArray(d.timeline) ? d.timeline : [];
  const evCount = Math.max(1, timelineEvents.length);
  const ribbonMarkers = timelineEvents.map((ev, idx) => {
    const posPct = evCount === 1 ? 50 : (idx / (evCount - 1)) * 100;
    const isResume = ev.event === 'shift.resume';
    const isGuard = ev.event === 'guard.block';
    const isTirion = ev.event === 'tirion.call';
    const isEnd = ev.event === 'shift.end' || ev.event === 'shift.start';
    const cls = isResume ? 'mk-resume' : isGuard ? 'mk-guard' : isTirion ? 'mk-tirion' : isEnd ? 'mk-end' : 'mk-std';
    const label = `${fmtTimeShort(ev.ts)} · ${ev.event}${ev.itemId ? ` · ${ev.itemId}` : ''}${ev.to ? ` → ${ev.to}` : ''}`;
    if (isResume) {
      return `<button type="button" class="ribbon-seam" style="left:${posPct.toFixed(2)}%" data-ev-idx="${idx}" title="${e(label)}" aria-label="${e(label)}"><span>RESUME</span></button>`;
    }
    return `<button type="button" class="ribbon-dot ${cls}" style="left:${posPct.toFixed(2)}%" data-ev-idx="${idx}" title="${e(label)}" aria-label="${e(label)}"></button>`;
  }).join('');

  // § I — Morning Call (approval memos)
  const permissionHtml = d.needsUser.length === 0
    ? `<p class="quiet-note"><em>Nothing awaits your signature. Every item either resolved cleanly or was logged under justified exclusions.</em></p>`
    : d.needsUser.map((n, i) => {
      const reasonTitle = REASON_TITLES[n.reason] || String(n.reason || 'review').replace(/_/g, ' ');
      const num = String(i + 1).padStart(2, '0');
      return `
      <article class="memo" data-item-id="${e(n.itemId)}">
        <div class="memo-num">${num}</div>
        <div class="memo-body">
          <div class="memo-meta">
            <span class="memo-kicker">${e(n.risk || 'MEDIUM')} PRIORITY · ${e(n.reason)}</span>
            <span class="memo-id">${e(n.itemId)}</span>
          </div>
          <h3 class="memo-title">${e(reasonTitle)} — <code>${e(n.file)}${n.line ? `:${e(n.line)}` : ''}</code></h3>
          ${n.snippetRedacted ? `<blockquote class="memo-snip"><code>${e(n.snippetRedacted)}</code></blockquote>` : ''}
          <p class="memo-desc">${e(n.suggestedAction || (n.reason === 'sonar_proof_unavailable' ? 'A local lint pass cannot honestly prove a NOSONAR suppression. Connect SonarQube Cloud PR analysis, or inspect and remove the directive manually.' : 'Paused deliberately rather than guessing overnight. Review locally before allowing automated edits.'))}</p>
          <div class="memo-actions">
            <div class="stamp-group" role="group" aria-label="Decision for ${e(n.itemId)}">
              <button type="button" class="stamp-btn" data-triage="pending" data-id="${e(n.itemId)}">Pending</button>
              <button type="button" class="stamp-btn" data-triage="approve" data-id="${e(n.itemId)}">Sign Off</button>
              <button type="button" class="stamp-btn" data-triage="defer" data-id="${e(n.itemId)}">Defer</button>
            </div>
            <button type="button" class="text-btn copy-btn" data-copy="${e(`${n.file}${n.line ? `:${n.line}` : ''}`)}">Copy location</button>
          </div>
        </div>
      </article>`;
    }).join('\n');

  // § II — Case Files (side-by-side editorial diff sheets)
  const casesHtml = d.provenFixes.length === 0
    ? `<p class="quiet-note"><em>No fixes have passed Gate yet.</em></p>`
    : d.provenFixes.map((f, i) => {
      const caseNum = String(i + 1).padStart(2, '0');
      const outcomeLink = f.prUrl
        ? `<a href="${e(f.prUrl)}" rel="noopener noreferrer">Draft PR #${e(f.prNumber || '')} →</a>`
        : `<span class="muted">${d.mode === 'demo' ? 'Gated (offline demo — no GitHub PR opened)' : e(f.status)}</span>`;
      return `
      <article class="case-sheet" data-lane="${e(f.lane)}">
        <div class="case-head">
          <div>
            <div class="case-kicker">Case File ${caseNum} · Lane ${e(f.lane)} · ${e(f.kind)}</div>
            <h3 class="case-title"><code>${e(f.file)}${f.line ? `:${e(f.line)}` : ''}</code></h3>
          </div>
          <div class="case-seal ${f.receiptVerified ? 'seal-ok' : 'seal-bad'}">
            ${f.receiptVerified ? 'RECEIPT VERIFIED' : 'HASH MISMATCH'}
          </div>
        </div>
        <div class="diff-spread">
          <div class="diff-col diff-before">
            <div class="diff-label">Before · Silencer Reopened</div>
            <pre class="diff-code">${e(f.raw || f.kind)}</pre>
            <div class="diff-foot-label">Reopened check failure</div>
            <pre class="diff-err">${e(f.beforeError || (f.beforeCmd ? `${f.beforeCmd} exited non-zero` : 'No stderr recorded'))}</pre>
          </div>
          <div class="diff-col diff-after">
            <div class="diff-label">After · Gate Passed</div>
            <div class="diff-stat">${e(f.diffStat || 'Change verified cleanly')}</div>
            <div class="diff-meta-rows">
              <div><span>Check</span><code>${e(f.afterCmd || 'Passed verification')}</code></div>
              ${f.flakeRuns ? `<div><span>Flake proof</span><code>${e(f.flakeRuns.passes)}/${e(f.flakeRuns.total)} consecutive passes</code></div>` : ''}
              <div><span>Writer</span><code>${e(f.model || 'n/a')} · ${e(f.sessionId || 'n/a')}</code></div>
              <div><span>Outcome</span><span>${outcomeLink}</span></div>
            </div>
          </div>
        </div>
        <div class="case-receipt">
          <span class="rc-lbl">SHA-256 Receipt</span>
          <code class="rc-hash">${e(f.receiptSha256 || 'n/a')}</code>
          ${f.receiptSha256 ? `<button type="button" class="text-btn copy-btn" data-copy="${e(f.receiptSha256)}">Copy hash</button>` : ''}
        </div>
      </article>`;
    }).join('\n');

  // § III — Cleared from the ledger (2-column magazine index)
  const cleanIndexHtml = cleanList.length === 0
    ? '<p class="quiet-note"><em>None removed cleanly.</em></p>'
    : `<ul class="index-list">${cleanList.map((c) => `<li><div class="idx-top"><code>${e(c.file)}${c.line ? `:${e(c.line)}` : ''}</code><span class="idx-tag">Lane ${e(c.lane)}</span></div><div class="idx-sub">${e(c.kind)} · <code>${e(c.raw)}</code></div></li>`).join('')}</ul>`;

  const keptIndexHtml = keptList.length === 0
    ? '<p class="quiet-note"><em>None skipped as justified.</em></p>'
    : `<ul class="index-list">${keptList.map((k) => `<li><div class="idx-top"><code>${e(k.file)}${k.line ? `:${e(k.line)}` : ''}</code><span class="idx-tag">${e(k.evidence || 'documented')}</span></div><div class="idx-sub"><code>${e(k.raw)}</code></div></li>`).join('')}</ul>`;

  // Appendix timeline rows
  const logRows = timelineEvents.length === 0
    ? '<tr><td colspan="4" class="quiet-note">No events recorded.</td></tr>'
    : timelineEvents.map((ev) => {
      const cat = ev.event === 'item.transition' ? 'transition' : ev.event === 'tirion.call' ? 'tirion' : ev.event === 'guard.block' ? 'guard' : 'shift';
      const tr = ev.from || ev.to ? `${e(ev.from || '∅')} → ${e(ev.to || '∅')}` : '';
      const seam = ev.event === 'shift.resume' ? '<tr class="log-seam"><td colspan="4">——— CHECKPOINT RESUMED · ZERO COMPLETED ITEMS REPEATED ———</td></tr>' : '';
      return `${seam}<tr class="log-row" data-cat="${e(cat)}"><td class="mono muted nowrap">${e(fmtTimeShort(ev.ts))}</td><td class="mono nowrap">${e(ev.event)}</td><td class="mono nowrap">${e(ev.itemId || '—')}</td><td>${tr}${ev.summary ? `${tr ? ' · ' : ''}<span class="muted">${e(ev.summary)}</span>` : ''}</td></tr>`;
    }).join('\n');

  const embedded = safeJsonForScript({
    shiftId: d.shiftId,
    needsUser: d.needsUser,
    timeline: timelineEvents.map((ev) => ({
      ts: fmtTimeShort(ev.ts),
      event: ev.event,
      itemId: ev.itemId || '',
      from: ev.from || '',
      to: ev.to || '',
      summary: ev.summary || ''
    }))
  });

  const issueCount = d.issues.deadLetters.length + d.issues.timeouts + d.issues.openRemaining;
  const issueLine = issueCount === 0 && d.issues.exit75Retries === 0 && d.issues.quotaPauses === 0
    ? 'No timeouts, retries, quota pauses, or dead letters were recorded during this edition.'
    : `Timeouts: ${d.issues.timeouts} · Exit-75 retries: ${d.issues.exit75Retries} · Quota pauses: ${d.issues.quotaPauses} · Unstable flakes: ${d.issues.unstabilizedFlakes.length} · Unfinished: ${d.issues.openRemaining} · Runtime errors: ${d.issues.errorCount}.`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(d.title)}</title>
<style>
  :root {
    --paper: #f6f2e9;
    --paper-deep: #ede7da;
    --sheet: #fbf9f4;
    --ink: #141311;
    --ink-2: #3b3832;
    --muted: #6e695e;
    --rule-soft: #d5cec0;
    --rule: #141311;
    --red: #9e2a20;
    --red-soft: #f5e6e3;
    --green: #1e5638;
    --green-soft: #e3ede7;
    --serif: "Iowan Old Style", "Palatino Linotype", "Book Antiqua", Palatino, Georgia, "Times New Roman", serif;
    --sans: "Segoe UI Variable Text", "Segoe UI", "Helvetica Neue", Arial, sans-serif;
    --mono: "Cascadia Mono", Consolas, "SFMono-Regular", Menlo, monospace;
  }
  [data-theme="dark"] {
    --paper: #11100e;
    --paper-deep: #191815;
    --sheet: #171613;
    --ink: #ede8dc;
    --ink-2: #c9c2b4;
    --muted: #8e887b;
    --rule-soft: #2f2c26;
    --rule: #ded8ca;
    --red: #dc6858;
    --red-soft: rgba(220,104,88,0.14);
    --green: #6db38b;
    --green-soft: rgba(109,179,139,0.14);
  }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body {
    margin: 0;
    background: var(--paper);
    color: var(--ink);
    font-family: var(--serif);
    font-size: 16px;
    line-height: 1.62;
    -webkit-font-smoothing: antialiased;
  }
  a { color: var(--red); text-decoration: underline; text-underline-offset: 3px; }
  code, pre { font-family: var(--mono); }

  .edition { max-width: 1020px; margin: 0 auto; padding: 20px 28px 80px; }

  /* Broadsheet Masthead */
  .ear-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    font-family: var(--mono);
    font-size: 10px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--muted);
    padding-bottom: 10px;
    border-bottom: 1px solid var(--rule);
  }
  .ear-actions { display: flex; gap: 14px; align-items: center; }
  .ear-btn {
    background: none;
    border: none;
    padding: 0;
    cursor: pointer;
    font-family: var(--mono);
    font-size: 10px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--ink);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .ear-btn:hover { color: var(--red); }

  .nameplate {
    text-align: center;
    padding: 26px 0 20px;
    border-bottom: 4px double var(--rule);
  }
  .np-kicker {
    font-family: var(--mono);
    font-size: 10.5px;
    letter-spacing: 0.22em;
    text-transform: uppercase;
    color: var(--red);
    font-weight: 600;
    margin-bottom: 8px;
  }
  .np-title {
    margin: 0;
    font-family: var(--serif);
    font-size: clamp(32px, 5vw, 52px);
    font-weight: 700;
    letter-spacing: -0.025em;
    line-height: 1.02;
  }
  .np-sub {
    margin: 10px auto 0;
    font-style: italic;
    font-size: 15px;
    color: var(--ink-2);
    max-width: 58ch;
  }

  .dateline {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 18px;
    padding: 9px 0;
    border-bottom: 1px solid var(--rule);
    font-family: var(--mono);
    font-size: 10.5px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--ink-2);
  }
  .dl-nav { display: flex; gap: 16px; flex-wrap: wrap; }
  .dl-nav a { color: var(--ink); text-decoration: none; }
  .dl-nav a:hover { color: var(--red); text-decoration: underline; }

  /* Above-the-Fold Front Page */
  .front-page { padding: 34px 0 28px; border-bottom: 1px solid var(--rule); }
  .lead-headline {
    margin: 0 0 24px;
    font-family: var(--serif);
    font-size: clamp(26px, 3.6vw, 40px);
    font-weight: 400;
    line-height: 1.16;
    letter-spacing: -0.02em;
    max-width: 28ch;
  }
  .front-grid {
    display: grid;
    grid-template-columns: 1.65fr 1fr;
    gap: 38px;
    align-items: start;
  }
  .lead-copy { margin: 0; font-size: 17px; line-height: 1.68; color: var(--ink-2); }
  .lead-copy::first-letter {
    float: left;
    font-family: var(--serif);
    font-size: 58px;
    line-height: 0.84;
    padding: 5px 10px 0 0;
    font-weight: 700;
    color: var(--ink);
  }
  .pullquote {
    margin: 26px 0 0;
    padding: 16px 0;
    border-top: 2px solid var(--rule);
    border-bottom: 1px solid var(--rule-soft);
    font-size: 19px;
    font-style: italic;
    line-height: 1.4;
    color: var(--ink);
  }
  .pullquote cite {
    display: block;
    margin-top: 8px;
    font-style: normal;
    font-family: var(--mono);
    font-size: 10px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--muted);
  }

  .digest { border-left: 1px solid var(--rule-soft); padding-left: 28px; }
  .digest-head {
    font-family: var(--mono);
    font-size: 10px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--red);
    font-weight: 700;
    padding-bottom: 8px;
    border-bottom: 2px solid var(--rule);
    margin-bottom: 4px;
  }
  .digest-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    padding: 10px 0;
    border-bottom: 1px solid var(--rule-soft);
  }
  .digest-lbl { font-family: var(--sans); font-size: 13px; color: var(--ink-2); }
  .digest-num { font-family: var(--serif); font-size: 28px; font-weight: 500; font-variant-numeric: tabular-nums; line-height: 1; }
  .digest-num.accent { color: var(--red); }
  .digest-num.ok { color: var(--green); }

  /* Horizontal Timeline Ribbon */
  .ribbon-section { padding: 26px 0 24px; border-bottom: 1px solid var(--rule); }
  .ribbon-top { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap; margin-bottom: 18px; }
  .ribbon-title { font-family: var(--mono); font-size: 10.5px; letter-spacing: 0.14em; text-transform: uppercase; font-weight: 700; }
  .ribbon-legend { font-family: var(--mono); font-size: 10px; color: var(--muted); letter-spacing: 0.06em; text-transform: uppercase; display: flex; gap: 14px; flex-wrap: wrap; }
  .ribbon-track { position: relative; height: 52px; margin: 10px 10px 0; }
  .ribbon-line { position: absolute; left: 0; right: 0; top: 50%; height: 1px; background: var(--rule); }
  .ribbon-dot {
    position: absolute;
    top: 50%;
    transform: translate(-50%, -50%);
    width: 11px;
    height: 11px;
    border-radius: 50%;
    border: 2px solid var(--paper);
    padding: 0;
    cursor: pointer;
    background: var(--ink-2);
  }
  .ribbon-dot.mk-end { width: 13px; height: 13px; background: var(--ink); }
  .ribbon-dot.mk-tirion { background: var(--green); }
  .ribbon-dot.mk-guard { background: var(--red); width: 13px; height: 13px; }
  .ribbon-dot:hover, .ribbon-dot.active { transform: translate(-50%, -50%) scale(1.38); outline: 1px solid var(--ink); outline-offset: 2px; }
  .ribbon-seam {
    position: absolute;
    top: 0;
    bottom: 0;
    transform: translateX(-50%);
    background: none;
    border: none;
    border-left: 2px dashed var(--red);
    cursor: pointer;
    padding: 0;
    width: 2px;
  }
  .ribbon-seam span {
    position: absolute;
    top: -14px;
    left: 50%;
    transform: translateX(-50%);
    font-family: var(--mono);
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.1em;
    color: var(--red);
    white-space: nowrap;
  }
  .ribbon-caption {
    margin-top: 10px;
    padding: 9px 12px;
    border-top: 1px solid var(--rule-soft);
    font-family: var(--mono);
    font-size: 11.5px;
    color: var(--ink-2);
    min-height: 36px;
  }

  /* Editorial Stories */
  .story { padding: 40px 0 32px; border-bottom: 1px solid var(--rule); }
  .story-head { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 24px; }
  .story-title-group { display: flex; align-items: baseline; gap: 14px; }
  .roman { font-family: var(--serif); font-style: italic; font-size: 32px; color: var(--red); line-height: 1; }
  .story-h2 { margin: 0; font-family: var(--serif); font-size: 28px; font-weight: 600; letter-spacing: -0.02em; line-height: 1.1; }
  .story-dek { font-family: var(--sans); font-size: 13px; color: var(--muted); max-width: 44ch; }

  .reading-col { max-width: 780px; }
  .quiet-note { font-size: 15px; color: var(--muted); margin: 8px 0; }

  /* § I Approval Memos */
  .memo {
    display: grid;
    grid-template-columns: 54px 1fr;
    gap: 18px;
    padding: 20px 0;
    border-top: 1px solid var(--rule-soft);
  }
  .memo[data-decision="approve"] { border-top: 2px solid var(--green); }
  .memo[data-decision="defer"] { opacity: 0.62; }
  .memo-num { font-family: var(--serif); font-size: 34px; font-style: italic; color: var(--muted); line-height: 0.95; }
  .memo-meta { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; font-family: var(--mono); font-size: 10px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--red); font-weight: 600; margin-bottom: 6px; }
  .memo-id { color: var(--muted); }
  .memo-title { margin: 0 0 10px; font-family: var(--serif); font-size: 21px; font-weight: 500; line-height: 1.25; }
  .memo-title code { font-size: 16px; }
  .memo-snip { margin: 10px 0; padding: 10px 14px; border-left: 3px solid var(--red); background: var(--sheet); font-size: 13px; color: var(--ink); }
  .memo-desc { margin: 8px 0 14px; font-family: var(--sans); font-size: 13.5px; color: var(--ink-2); line-height: 1.55; }
  .memo-actions { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
  .stamp-group { display: inline-flex; border: 1px solid var(--rule); }
  .stamp-btn {
    font-family: var(--mono);
    font-size: 10px;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    padding: 5px 11px;
    border: none;
    border-right: 1px solid var(--rule-soft);
    background: transparent;
    color: var(--ink-2);
    cursor: pointer;
  }
  .stamp-btn:last-child { border-right: none; }
  .stamp-btn.active { background: var(--ink); color: var(--paper); font-weight: 700; }
  .text-btn { font-family: var(--mono); font-size: 10.5px; letter-spacing: 0.06em; text-transform: uppercase; background: none; border: none; padding: 0; color: var(--muted); cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
  .text-btn:hover { color: var(--ink); }
  .toolbar-line { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; font-family: var(--mono); font-size: 10.5px; color: var(--muted); letter-spacing: 0.08em; text-transform: uppercase; }
  .lane-links { display: flex; gap: 14px; }
  .lane-links button { background: none; border: none; padding: 0 0 2px; font-family: var(--mono); font-size: 10.5px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); cursor: pointer; border-bottom: 2px solid transparent; }
  .lane-links button.active { color: var(--ink); border-bottom-color: var(--red); font-weight: 700; }

  /* § II Side-by-Side Diff Sheets */
  .case-sheet { background: var(--sheet); border: 1px solid var(--rule-soft); border-top: 2px solid var(--rule); margin-bottom: 24px; }
  .case-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; flex-wrap: wrap; padding: 18px 22px; border-bottom: 1px solid var(--rule-soft); }
  .case-kicker { font-family: var(--mono); font-size: 10px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted); margin-bottom: 4px; }
  .case-title { margin: 0; font-size: 20px; font-weight: 500; }
  .case-title code { font-size: 17px; }
  .case-seal { font-family: var(--mono); font-size: 10px; font-weight: 700; letter-spacing: 0.12em; padding: 4px 10px; border: 1px solid; }
  .seal-ok { color: var(--green); border-color: var(--green); background: var(--green-soft); }
  .seal-bad { color: var(--red); border-color: var(--red); background: var(--red-soft); }

  .diff-spread { display: grid; grid-template-columns: 1fr 1fr; }
  .diff-col { padding: 18px 22px; min-width: 0; }
  .diff-before { border-right: 1px solid var(--rule-soft); background: var(--red-soft); }
  .diff-after { background: var(--green-soft); }
  .diff-label { font-family: var(--mono); font-size: 10px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; margin-bottom: 8px; }
  .diff-before .diff-label { color: var(--red); }
  .diff-after .diff-label { color: var(--green); }
  .diff-code, .diff-err { margin: 0; padding: 10px 12px; background: var(--sheet); border: 1px solid var(--rule-soft); font-size: 12px; line-height: 1.5; white-space: pre-wrap; word-break: break-word; }
  .diff-foot-label { font-family: var(--mono); font-size: 9.5px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted); margin: 12px 0 5px; }
  .diff-stat { font-family: var(--serif); font-size: 19px; font-weight: 500; margin-bottom: 12px; color: var(--ink); }
  .diff-meta-rows { display: flex; flex-direction: column; gap: 7px; font-family: var(--sans); font-size: 12.5px; }
  .diff-meta-rows > div { display: flex; justify-content: space-between; gap: 12px; border-bottom: 1px solid var(--rule-soft); padding-bottom: 5px; }
  .diff-meta-rows > div:last-child { border-bottom: none; }
  .diff-meta-rows > div > span:first-child { font-family: var(--mono); font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); flex-shrink: 0; }
  .diff-meta-rows code { font-size: 11.5px; text-align: right; word-break: break-all; }
  .case-receipt { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 11px 22px; border-top: 1px solid var(--rule-soft); font-family: var(--mono); font-size: 11px; }
  .rc-lbl { font-size: 9.5px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted); font-weight: 700; }
  .rc-hash { color: var(--ink-2); word-break: break-all; }

  /* § III Two-Column Index */
  .index-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 38px; }
  .index-col h3 { margin: 0 0 10px; font-family: var(--mono); font-size: 10.5px; letter-spacing: 0.14em; text-transform: uppercase; padding-bottom: 8px; border-bottom: 2px solid var(--rule); }
  .index-list { list-style: none; margin: 0; padding: 0; }
  .index-list li { padding: 12px 0; border-bottom: 1px solid var(--rule-soft); }
  .idx-top { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; }
  .idx-top code { font-size: 13px; font-weight: 600; }
  .idx-tag { font-family: var(--mono); font-size: 9.5px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
  .idx-sub { font-family: var(--sans); font-size: 12.5px; color: var(--muted); margin-top: 3px; word-break: break-word; }

  /* § IV Corrections & Colophon */
  .colophon-grid { display: grid; grid-template-columns: 1.2fr 1fr; gap: 38px; }
  .colo-h { font-family: var(--mono); font-size: 10.5px; letter-spacing: 0.14em; text-transform: uppercase; padding-bottom: 7px; border-bottom: 1px solid var(--rule); margin: 0 0 12px; font-weight: 700; }
  .colo-copy { font-family: var(--sans); font-size: 13.5px; color: var(--ink-2); line-height: 1.6; margin: 0 0 12px; }
  .footnote { font-family: var(--sans); font-size: 12.5px; color: var(--muted); line-height: 1.58; border-top: 1px solid var(--rule-soft); padding-top: 12px; margin-top: 14px; }
  .dl-list { margin: 8px 0 0; padding-left: 18px; font-family: var(--sans); font-size: 13px; }

  /* Appendix log */
  .appendix { margin-top: 28px; border-top: 1px solid var(--rule-soft); padding-top: 14px; }
  .appendix summary { cursor: pointer; font-family: var(--mono); font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink); font-weight: 600; }
  .log-wrap { margin-top: 14px; overflow-x: auto; border-top: 1px solid var(--rule); border-bottom: 1px solid var(--rule); }
  table.log-tbl { width: 100%; border-collapse: collapse; font-family: var(--sans); font-size: 12.5px; }
  .log-tbl th { text-align: left; font-family: var(--mono); font-size: 9.5px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted); padding: 8px 10px; border-bottom: 1px solid var(--rule-soft); }
  .log-tbl td { padding: 7px 10px; border-bottom: 1px solid var(--rule-soft); vertical-align: top; }
  .log-seam td { text-align: center; font-family: var(--mono); font-size: 10px; letter-spacing: 0.12em; color: var(--red); background: var(--red-soft); font-weight: 700; padding: 7px; }
  .mono { font-family: var(--mono); font-size: 11.5px; }
  .muted { color: var(--muted); }
  .nowrap { white-space: nowrap; }

  footer.ed-foot {
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    padding-top: 22px;
    font-family: var(--mono);
    font-size: 10px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--muted);
  }

  @media (max-width: 780px) {
    .edition { padding: 14px 16px 48px; }
    .front-grid, .diff-spread, .index-grid, .colophon-grid { grid-template-columns: 1fr; gap: 22px; }
    .digest { border-left: none; padding-left: 0; border-top: 1px solid var(--rule-soft); padding-top: 18px; }
    .diff-before { border-right: none; border-bottom: 1px solid var(--rule-soft); }
    .memo { grid-template-columns: 1fr; gap: 4px; }
  }
  @media print {
    body { background: #fff; color: #000; }
    .ear-actions, .memo-actions, .toolbar-line, .copy-btn { display: none !important; }
    .case-sheet, .memo { break-inside: avoid; }
  }
</style>
</head>
<body>
<div class="edition">
  <div class="ear-bar">
    <span>Vol. 01 · ${e(d.shiftId)} · Mode: ${e(d.mode)} · Sonar: ${e(d.sonarGate)}</span>
    <span class="ear-actions">
      <button type="button" class="ear-btn" id="theme-btn">Paper / Ink</button>
      <button type="button" class="ear-btn" onclick="window.print()">Print Edition</button>
    </span>
  </div>

  <header class="nameplate">
    <div class="np-kicker">Overnight Suppression Autopsy</div>
    <h1 class="np-title">The Grave Shift</h1>
    <p class="np-sub">${e(d.title)} — audited deterministically with zero LLM self-grading.</p>
  </header>

  <div class="dateline">
    <span>${e(d.target.repo || d.target.dir || 'n/a')} · SHA ${e(d.target.baseSha || 'none')} · ${e(d.durationLabel)}</span>
    <nav class="dl-nav" aria-label="Sections">
      <a href="#sec-1">I. Morning Call</a>
      <a href="#sec-2">II. Case Files</a>
      <a href="#sec-3">III. Cleared</a>
      <a href="#sec-4">IV. Errata &amp; Security</a>
    </nav>
  </div>

  <section class="front-page">
    <h2 class="lead-headline">${e(headline)}</h2>
    <div class="front-grid">
      <div>
        <p class="lead-copy">${e(lead)}</p>
        <blockquote class="pullquote">
          “No silent passes, no auto-merges, and no secret values on the page. Every proven fix carries a canonical SHA-256 receipt you can verify offline.”
          <cite>Sentinel Gate Policy · ${e(d.security.receiptsValid)} of ${e(totalReceipts)} receipt${totalReceipts === 1 ? '' : 's'} verified</cite>
        </blockquote>
      </div>
      <aside class="digest" aria-label="Shift digest numbers">
        <div class="digest-head">By the Numbers</div>
        <div class="digest-row"><span class="digest-lbl">Silencers discovered</span><span class="digest-num">${e(d.kpis.totalItems)}</span></div>
        <div class="digest-row"><span class="digest-lbl">Autopsied in worktrees</span><span class="digest-num">${e(d.kpis.autopsied)}</span></div>
        <div class="digest-row"><span class="digest-lbl">Proven fixes</span><span class="digest-num ok">${e(d.kpis.provenFixes)}</span></div>
        <div class="digest-row"><span class="digest-lbl">Dead silencers cleared</span><span class="digest-num">${e(d.kpis.deadRemoved)}</span></div>
        <div class="digest-row"><span class="digest-lbl">Awaiting your signature</span><span class="digest-num${d.needsUser.length > 0 ? ' accent' : ''}">${e(d.needsUser.length)}</span></div>
        <div class="digest-row"><span class="digest-lbl">Actual spend</span><span class="digest-num">${e(d.kpis.spentLabel)}</span></div>
      </aside>
    </div>
  </section>

  <section class="ribbon-section" aria-label="Shift timeline">
    <div class="ribbon-top">
      <span class="ribbon-title">Chronicle · ${e(d.eventsCount)} Logged Events</span>
      <span class="ribbon-legend">
        <span>● Transition</span>
        <span style="color:var(--green)">● Writer call</span>
        <span style="color:var(--red)">● Guard / Resume</span>
      </span>
    </div>
    <div class="ribbon-track">
      <div class="ribbon-line"></div>
      ${ribbonMarkers}
    </div>
    <div class="ribbon-caption" id="ribbon-caption">Click any point on the chronicle to inspect the exact timestamp and state transition.</div>
  </section>

  <section class="story" id="sec-1">
    <div class="story-head">
      <div class="story-title-group">
        <span class="roman">I.</span>
        <h2 class="story-h2">The Morning Call</h2>
      </div>
      <div class="story-dek">Items paused intentionally for human sign-off. Decisions persist locally in your browser.</div>
    </div>
    <div class="toolbar-line">
      <span id="triage-status">0 of ${e(d.needsUser.length)} signed off</span>
      ${d.needsUser.length > 0 ? `<button type="button" class="text-btn" id="copy-checklist">Copy decision checklist</button>` : ''}
    </div>
    <div class="reading-col">
      ${permissionHtml}
    </div>
  </section>

  <section class="story" id="sec-2">
    <div class="story-head">
      <div class="story-title-group">
        <span class="roman">II.</span>
        <h2 class="story-h2">Case Files — Proven Fixes</h2>
      </div>
      <div class="story-dek">Side-by-side before/after evidence sheets, sealed with canonical SHA-256 receipts.</div>
    </div>
    <div class="toolbar-line">
      <span>${e(d.provenFixes.length)} verified case${d.provenFixes.length === 1 ? '' : 's'}</span>
      <div class="lane-links" id="lane-filters">
        <button type="button" class="active" data-lane="ALL">All</button>
        <button type="button" data-lane="A">Lane A</button>
        <button type="button" data-lane="B">Lane B</button>
        <button type="button" data-lane="C">Lane C</button>
      </div>
    </div>
    ${casesHtml}
  </section>

  <section class="story" id="sec-3">
    <div class="story-head">
      <div class="story-title-group">
        <span class="roman">III.</span>
        <h2 class="story-h2">Cleared from the Ledger</h2>
      </div>
      <div class="story-dek">Obsolete silencers removed at zero LLM cost, alongside documented exceptions left intact.</div>
    </div>
    <div class="index-grid">
      <div class="index-col">
        <h3>Dead Silencers Removed (${e(cleanList.length)})</h3>
        ${cleanIndexHtml}
      </div>
      <div class="index-col">
        <h3>Kept Justified (${e(keptList.length)})</h3>
        ${keptIndexHtml}
      </div>
    </div>
  </section>

  <section class="story" id="sec-4">
    <div class="story-head">
      <div class="story-title-group">
        <span class="roman">IV.</span>
        <h2 class="story-h2">Errata, Security &amp; Colophon</h2>
      </div>
      <div class="story-dek">An honest record of everything that failed, paused, was blocked, or remained outside scope.</div>
    </div>
    <div class="colophon-grid">
      <div>
        <h3 class="colo-h">Corrections &amp; Exceptions</h3>
        <p class="colo-copy">${e(issueLine)}</p>
        ${d.issues.deadLetters.length > 0 ? `<ul class="dl-list">${d.issues.deadLetters.map((dl) => `<li><code>${e(dl.id)}</code> (<code>${e(dl.file)}:${e(dl.line ?? '?')}</code>) — ${e(dl.reason)}</li>`).join('')}</ul>` : ''}
      </div>
      <div>
        <h3 class="colo-h">Sentinel Security Audit</h3>
        <p class="colo-copy">Protected paths blocked: <strong>${e(d.security.protectedPathBlocks)}</strong> · Secret hits blocked: <strong>${e(d.security.secretBlocks)}</strong> · Redactions applied: <strong>${e(d.security.totalRedactions)}</strong> · Anti-cheat blocks: <strong>${e(d.kpis.antiCheatCatches)}</strong> · Receipts valid: <strong>${e(d.security.receiptsValid)}/${e(totalReceipts)}</strong>.</p>
        <p class="footnote"><strong>Confinement note:</strong> ${e(d.security.windowsConfinementNote)}</p>
      </div>
    </div>

    <details class="appendix">
      <summary>Appendix · Full Event Log (${e(d.eventsCount)} entries from ${e(d.eventsFile)})</summary>
      <div class="toolbar-line" style="margin:12px 0 6px;">
        <div class="lane-links" id="ev-filters">
          <button type="button" class="active" data-cat="ALL">All</button>
          <button type="button" data-cat="transition">Transitions</button>
          <button type="button" data-cat="tirion">Writer</button>
          <button type="button" data-cat="guard">Guard</button>
          <button type="button" data-cat="shift">Shift</button>
        </div>
      </div>
      <div class="log-wrap">
        <table class="log-tbl" id="log-table">
          <thead><tr><th>UTC</th><th>Event</th><th>Item</th><th>Detail</th></tr></thead>
          <tbody>${logRows}</tbody>
        </table>
      </div>
    </details>
  </section>

  <footer class="ed-foot">
    <span>The Grave Shift · Built from verified ledger only · Zero external assets</span>
    <span>Printed ${e(d.generatedAt)}</span>
  </footer>
</div>

<script id="gs-ed-data" type="application/json">${embedded}</script>
<script>
(() => {
  const payload = JSON.parse(document.getElementById('gs-ed-data').textContent || '{}');
  const root = document.documentElement;
  const themeKey = 'gs-edition-theme';
  try {
    const saved = localStorage.getItem(themeKey);
    if (saved === 'dark' || saved === 'light') root.setAttribute('data-theme', saved);
    else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) root.setAttribute('data-theme', 'dark');
  } catch (err) { console.debug('theme read skipped', err); }

  document.getElementById('theme-btn').addEventListener('click', () => {
    const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem(themeKey, next); } catch (err) { console.debug('theme write skipped', err); }
  });

  // Timeline ribbon caption inspector
  const cap = document.getElementById('ribbon-caption');
  document.querySelectorAll('[data-ev-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-ev-idx]').forEach((x) => x.classList.remove('active'));
      btn.classList.add('active');
      const ev = (payload.timeline || [])[Number(btn.getAttribute('data-ev-idx'))];
      if (!ev || !cap) return;
      const tr = ev.from || ev.to ? ' · ' + (ev.from || '∅') + ' → ' + (ev.to || '∅') : '';
      cap.textContent = ev.ts + ' UTC  [' + ev.event + ']' + (ev.itemId ? '  ' + ev.itemId : '') + tr + (ev.summary ? '  — ' + ev.summary : '');
    });
  });

  // Triage sign-off persistence
  const triageKey = 'gs-ed-triage-' + (payload.shiftId || 'shift');
  let decisions = {};
  try { decisions = JSON.parse(localStorage.getItem(triageKey) || '{}'); } catch (err) { decisions = {}; console.debug('triage read skipped', err); }
  function renderTriage() {
    let signed = 0;
    document.querySelectorAll('.memo').forEach((m) => {
      const id = m.getAttribute('data-item-id');
      const d = decisions[id] || 'pending';
      if (d !== 'pending') signed++;
      m.setAttribute('data-decision', d);
      m.querySelectorAll('.stamp-btn').forEach((b) => b.classList.toggle('active', b.getAttribute('data-triage') === d));
    });
    const st = document.getElementById('triage-status');
    if (st) st.textContent = signed + ' of ' + (payload.needsUser || []).length + ' reviewed';
  }
  document.querySelectorAll('.stamp-btn').forEach((b) => {
    b.addEventListener('click', () => {
      decisions[b.getAttribute('data-id')] = b.getAttribute('data-triage');
      try { localStorage.setItem(triageKey, JSON.stringify(decisions)); } catch (err) { console.debug('triage write skipped', err); }
      renderTriage();
    });
  });
  renderTriage();

  const copyChk = document.getElementById('copy-checklist');
  if (copyChk) {
    copyChk.addEventListener('click', () => {
      const lines = (payload.needsUser || []).map((n) => '[' + (decisions[n.itemId] || 'pending').toUpperCase() + '] ' + n.itemId + ' (' + n.reason + ') ' + n.file + (n.line ? ':' + n.line : ''));
      if (navigator.clipboard) {
        navigator.clipboard.writeText('Grave Shift Morning Edition — ' + (payload.shiftId || '') + '\\n' + lines.join('\\n')).then(() => {
          copyChk.textContent = 'Copied checklist';
          setTimeout(() => { copyChk.textContent = 'Copy decision checklist'; }, 1400);
        }).catch((err) => { console.debug('copy failed', err); });
      }
    });
  }

  // Case lane filter
  document.querySelectorAll('#lane-filters button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('#lane-filters button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    const lane = b.getAttribute('data-lane');
    document.querySelectorAll('.case-sheet').forEach((c) => {
      c.style.display = (lane === 'ALL' || c.getAttribute('data-lane') === lane) ? '' : 'none';
    });
  }));

  // Log category filter
  document.querySelectorAll('#ev-filters button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('#ev-filters button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    const cat = b.getAttribute('data-cat');
    document.querySelectorAll('#log-table tbody tr.log-row').forEach((r) => {
      r.style.display = (cat === 'ALL' || r.getAttribute('data-cat') === cat) ? '' : 'none';
    });
  }));

  document.querySelectorAll('.copy-btn').forEach((b) => b.addEventListener('click', () => {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(b.getAttribute('data-copy') || '').then(() => {
      const orig = b.textContent;
      b.textContent = 'Copied';
      setTimeout(() => { b.textContent = orig; }, 1200);
    }).catch((err) => { console.debug('copy failed', err); });
  }));
})();
</script>
</body>
</html>
`;
}
