import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { escapeHtml, collectReportData, renderHtml, renderMarkdown, buildReports, buildDiscordPayload, sendDiscordDigest } from '../src/reporter.js';
import { buildReceipt } from '../src/guard.js';
import { ShiftStore } from '../src/state.js';

test('escapeHtml escapes dangerous HTML characters', () => {
  assert.equal(escapeHtml('<script>alert("x&\'y")</script>'), '&lt;script&gt;alert(&quot;x&amp;&#39;y&quot;)&lt;/script&gt;');
});

test('renderHtml and renderMarkdown handle empty state and XSS escaping with zero external links', () => {
  const data = collectReportData({
    state: {
      shiftId: 'gs-empty',
      phase: 'ENDED',
      startedAt: '2026-12-22T00:00:00.000Z',
      endedAt: '2026-12-22T01:00:00.000Z',
      items: {},
      counters: {},
      budget: { spentUsd: 0 }
    },
    events: [],
    receipts: [],
    inbox: [{ id: 'in-1', itemId: 'gs-x-1', reason: 'anti_cheat_blocked', risk: 'HIGH', file: 'src/<evil>.js', line: 1, snippetRedacted: '<img src=x onerror=alert(1)>' }]
  });

  const html = renderHtml(data);
  const md = renderMarkdown(data);

  assert.doesNotMatch(html, /<img src=x onerror=alert\(1\)>/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /No fixes have passed Gate yet/);
  assert.doesNotMatch(html, /https?:\/\/fonts\.googleapis|https?:\/\/cdn\./i);
  assert.match(html, /data-theme="light"/);
  assert.match(html, /gs-report-theme-v2/);
  assert.doesNotMatch(html, /prefers-color-scheme/);
  assert.match(html, /Windows \(win32\)/);
  assert.match(md, /## Needs Your Morning Call/);
  assert.match(md, /## Sentinel Security Ledger/);
});

test('buildReports writes self-contained HTML and Markdown strictly from ledger files', async () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-rep-state-'));
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-rep-runs-'));
  const reportsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-rep-out-'));
  try {
    const store = await ShiftStore.open({ stateDir, runsDir, shiftId: 'gs-rep-1', fresh: true });
    await store.addItem({ id: 'gs-a-1', lane: 'A', file: 'src/ok.js', line: 2, kind: 'ESLINT_DISABLE', raw: '// eslint-disable-next-line' });
    await store.transition('gs-a-1', 'STRIPPED');
    await store.transition('gs-a-1', 'PROVEN_FAILING');
    await store.transition('gs-a-1', 'FIXING');
    const receipt = buildReceipt({
      item: store.getItem('gs-a-1'),
      shiftId: 'gs-rep-1',
      targetSha: 'deadbeef',
      before: { check: { cmd: 'eslint src/ok.js', exitCode: 1, stderr: 'no-var' } },
      after: { diffStat: '1 file changed', check: { cmd: 'eslint src/ok.js', exitCode: 0 } },
      tirion: { sessionId: 'sess_r1', profile: 'google', model: 'gemini-3.5-flash', exitCode: 0 }
    });
    await store.writeReceipt(receipt);
    await store.transition('gs-a-1', 'GATED');
    await store.transition('gs-a-1', 'PR_OPENED', { patch: { pr: { number: 12, url: 'https://github.com/Team-Chappal/graveshift/pull/12' } } });
    await store.appendEvent('shift.resume', { data: { reason: 'crash_recovery' } });

    const out = await buildReports({ stateDir, runsDir, reportsDir, shiftId: 'gs-rep-1' });
    assert.equal(out.ok, true);
    assert.equal(fs.existsSync(out.htmlPath), true);
    assert.equal(fs.existsSync(out.mdPath), true);
    assert.equal(out.data.kpis.provenFixes, 1);
    assert.equal(out.data.security.receiptsValid, 1);
    assert.equal(out.data.crashedAndResumed, true);

    const html = fs.readFileSync(out.htmlPath, 'utf8');
    assert.match(html, /PR #12/);
    assert.match(html, /verified/);
  } finally {
    fs.rmSync(stateDir, { recursive: true, force: true });
    fs.rmSync(runsDir, { recursive: true, force: true });
    fs.rmSync(reportsDir, { recursive: true, force: true });
  }
});

test('sendDiscordDigest posts redacted embed payload and skips cleanly without URL', async () => {
  const skipped = await sendDiscordDigest({ webhookUrl: '', data: { shiftId: 'gs-1', kpis: {} } });
  assert.equal(skipped.ok, false);
  assert.equal(skipped.skipped, true);

  let captured = null;
  const mockFetch = async (url, init) => {
    captured = { url, body: JSON.parse(init.body) };
    return { ok: true, status: 204 };
  };
  const data = collectReportData({
    state: { shiftId: 'gs-disc-1', mode: 'live', startedAt: '2026-12-22T06:00:00.000Z', endedAt: '2026-12-22T12:00:00.000Z', items: {} },
    events: [],
    receipts: [],
    inbox: []
  });
  const payload = buildDiscordPayload(data, { reportUrl: 'https://example.com/report.html' });
  assert.equal(payload.embeds[0].url, 'https://example.com/report.html');

  const res = await sendDiscordDigest({
    webhookUrl: 'https://discord.com/api/webhooks/12345/fake-test-token',
    data,
    fetchImpl: mockFetch
  });
  assert.equal(res.ok, true);
  assert.equal(captured.body.username, 'Grave Shift');
  assert.match(captured.body.embeds[0].description, /gs-disc-1/);
});

test('collectReportData and renderMarkdown print real target identity and separate product vs target Sonar', () => {
  const data = collectReportData({
    state: {
      shiftId: 'gs-id-1',
      mode: 'live',
      phase: 'ENDED',
      startedAt: '2026-12-22T06:00:00.000Z',
      endedAt: '2026-12-22T07:00:00.000Z',
      target: {
        dir: 'C:/repos/mermaid',
        repo: 'Team-Chappal/mermaid',
        remoteUrl: 'https://github.com/Team-Chappal/mermaid.git',
        baseSha: 'cafe123',
        sonarProjectKey: null,
        productSonarProjectKey: 'Team-Chappal_graveshift'
      },
      items: {
        'gs-a-1': { id: 'gs-a-1', lane: 'A', file: 'src/x.js', line: 1, kind: 'ESLINT_DISABLE', status: 'PR_OPENED', sonarGate: 'NOT_AVAILABLE', pr: { number: 5, url: 'https://github.com/Team-Chappal/mermaid/pull/5' } }
      },
      counters: { prs: 1 }
    },
    events: [],
    receipts: [],
    inbox: []
  });

  assert.equal(data.target.repo, 'Team-Chappal/mermaid');
  assert.equal(data.kpis.sonarProvenFixes, 0);
  assert.equal(data.kpis.sonarUnverifiedFixes, 1);
  assert.equal(data.provenFixes[0].proven, false);

  const md = renderMarkdown(data);
  assert.match(md, /Team-Chappal\/mermaid/);
  assert.match(md, /cafe123/);
  assert.match(md, /Target Sonar Quality Gate:\*\* `NOT_AVAILABLE`/);
  assert.match(md, /Product Sonar Project \(Grave Shift repo\):\*\* `Team-Chappal_graveshift`/);
  assert.match(md, /`NOT_AVAILABLE` \(unverified\)/);
});
