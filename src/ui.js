import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { scout } from './scout.js';
import { buildReports, escapeHtml } from './reporter.js';
import { runDoctor } from './doctor.js';
import { redact } from './state.js';

function readJsonSafe(filePath, fallback = null) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function readJsonlSafe(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const out = [];
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    try {
      out.push(JSON.parse(t));
    } catch {
      // ignore truncated trailing line
    }
  }
  return out;
}

export function openBrowserUrl(url) {
  try {
    if (process.platform === 'win32') {
      const cmdExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe');
      execFile(cmdExe, ['/c', 'start', '', url], { windowsHide: true }, () => null);
    } else if (process.platform === 'darwin') {
      execFile('/usr/bin/open', [url], () => null);
    } else {
      execFile('/usr/bin/xdg-open', [url], () => null);
    }
    return true;
  } catch {
    return false;
  }
}

export function buildUiSnapshot({ cwd, stateDir, runsDir, reportsDir }) {
  const state = readJsonSafe(path.join(stateDir, 'shift-state.json'));
  const inbox = readJsonlSafe(path.join(stateDir, 'approval-inbox.jsonl'));
  const quota = readJsonSafe(path.join(stateDir, 'quota.json'), { lanes: {} });
  const events = state?.shiftId ? readJsonlSafe(path.join(runsDir, `${state.shiftId}.jsonl`)).slice(-40) : [];
  const reportHtmlPath = path.join(reportsDir, 'morning-report.html');
  const demoHtmlPath = path.join(reportsDir, 'demo', 'morning-report.html');
  return redact({
    ok: true,
    hasShift: Boolean(state),
    shift: state
      ? {
          shiftId: state.shiftId,
          mode: state.mode || 'live',
          phase: state.phase,
          target: state.target,
          startedAt: state.startedAt,
          updatedAt: state.updatedAt,
          endedAt: state.endedAt,
          counters: state.counters,
          budget: state.budget,
          items: Object.values(state.items || {})
        }
      : null,
    inbox: inbox.slice(-50),
    quota: quota.lanes || {},
    events,
    hasReport: fs.existsSync(reportHtmlPath),
    hasDemoReport: fs.existsSync(demoHtmlPath),
    doctor: runDoctor({ cwd })
  });
}

export function renderUiHtml({ defaultTarget = '' } = {}) {
  const e = escapeHtml;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Grave Shift — Live Control Dashboard</title>
<style>
  :root { color-scheme: dark; --bg:#0d1117; --card:#161b22; --border:#30363d; --text:#e6edf3; --muted:#8b949e; --ok:#2ea043; --warn:#d29922; --danger:#f85149; --info:#58a6ff; }
  * { box-sizing: border-box; }
  body { margin:0; font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background:var(--bg); color:var(--text); line-height:1.45; }
  .wrap { max-width:1180px; margin:0 auto; padding:24px; }
  header { display:flex; justify-content:space-between; align-items:flex-end; flex-wrap:wrap; gap:12px; border-bottom:1px solid var(--border); padding-bottom:16px; margin-bottom:20px; }
  h1 { margin:0; font-size:24px; }
  h2 { margin:24px 0 10px; font-size:16px; border-bottom:1px solid var(--border); padding-bottom:6px; }
  .muted { color:var(--muted); font-size:13px; }
  .row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
  button, a.btn { background:#21262d; color:var(--text); border:1px solid var(--border); border-radius:6px; padding:7px 12px; cursor:pointer; font-size:13px; text-decoration:none; }
  button.primary, a.btn.primary { background:#1f6feb; border-color:#388bfd; color:#fff; }
  button:hover, a.btn:hover { border-color:var(--info); }
  input { background:#090c10; color:var(--text); border:1px solid var(--border); border-radius:6px; padding:7px 10px; font-size:13px; min-width:280px; }
  .kpis { display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:12px; margin-bottom:16px; }
  .kpi { background:var(--card); border:1px solid var(--border); border-radius:10px; padding:14px; }
  .kpi .num { font-size:26px; font-weight:700; }
  .kpi .label { font-size:12px; color:var(--muted); }
  .card { background:var(--card); border:1px solid var(--border); border-radius:10px; padding:14px; margin-bottom:16px; }
  .badge { display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:600; border:1px solid var(--border); background:#21262d; }
  .badge.ok { border-color:var(--ok); color:#7ee787; }
  .badge.warn { border-color:var(--warn); color:#e3b341; }
  .badge.danger { border-color:var(--danger); color:#ffa198; }
  .badge.info { border-color:var(--info); color:#79c0ff; }
  table { width:100%; border-collapse:collapse; font-size:13px; }
  th, td { padding:8px 10px; border-bottom:1px solid var(--border); text-align:left; vertical-align:top; }
  th { color:var(--muted); font-weight:600; }
  tr:last-child td { border-bottom:none; }
  code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:12px; }
  pre { background:#090c10; border:1px solid var(--border); border-radius:8px; padding:12px; overflow:auto; max-height:240px; margin:0; }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1>Grave Shift</h1>
      <div class="muted">Green gates that lie — local live dashboard (127.0.0.1 only, offline)</div>
    </div>
    <div class="row">
      <span id="conn" class="badge info">connecting...</span>
      <button id="btn-gen-report" class="primary">Build Report</button>
      <a class="btn" href="/report" target="_blank">Open Morning Report</a>
      <a class="btn" href="/demo-report" target="_blank">Demo Report</a>
    </div>
  </header>

  <div class="card">
    <div class="row">
      <input id="scan-path" type="text" placeholder="Path to scan (e.g. demo-target or ../my-repo)" value="${e(defaultTarget)}" />
      <button id="btn-scan" class="primary">Run $0 Scan</button>
      <span id="scan-msg" class="muted">No API key required — read-only silencer preview.</span>
    </div>
    <div id="scan-results" style="margin-top:12px;"></div>
  </div>

  <section id="kpis" class="kpis"></section>

  <h2>Environment Doctor</h2>
  <div id="doctor" class="card muted">Loading...</div>

  <h2>Approval Inbox (Needs Your Call)</h2>
  <div class="card"><table><thead><tr><th>Item</th><th>Reason</th><th>Risk</th><th>Location</th><th>Snippet</th></tr></thead><tbody id="inbox-body"></tbody></table></div>

  <h2>Queue Items</h2>
  <div class="card"><table><thead><tr><th>ID</th><th>Lane</th><th>Status</th><th>Kind</th><th>File</th></tr></thead><tbody id="items-body"></tbody></table></div>

  <h2>Recent Event Log</h2>
  <pre id="events-pre">(waiting for events)</pre>
</div>
<script>
const esc = (v) => String(v ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
function renderSnapshot(d) {
  const c = d.shift?.counters || {};
  const kpis = [
    ['Phase', d.shift?.phase || 'NO_SHIFT'],
    ['Queued', c.queued ?? 0],
    ['Autopsied', c.autopsied ?? 0],
    ['Dead Removed', c.deadRemoved ?? 0],
    ['Draft PRs', c.prs ?? 0],
    ['Parked', c.parked ?? 0],
    ['Spent', '$' + Number(d.shift?.budget?.spentUsd ?? 0).toFixed(4)]
  ];
  document.getElementById('kpis').innerHTML = kpis.map(([l, n]) => '<div class="kpi"><div class="num">' + esc(n) + '</div><div class="label">' + esc(l) + '</div></div>').join('');

  const checks = d.doctor?.checks || [];
  document.getElementById('doctor').innerHTML = checks.map(ch => '<span class="badge ' + (ch.ok ? 'ok' : (ch.required ? 'danger' : 'warn')) + '" style="margin:3px;">' + esc(ch.name) + ': ' + esc(ch.ok ? 'ok' : ch.detail) + '</span>').join(' ');

  const inbox = d.inbox || [];
  document.getElementById('inbox-body').innerHTML = inbox.length === 0
    ? '<tr><td colspan="5" class="muted">No parked items.</td></tr>'
    : inbox.map(e => '<tr><td><code>' + esc(e.itemId) + '</code></td><td><span class="badge warn">' + esc(e.reason) + '</span></td><td>' + esc(e.risk) + '</td><td><code>' + esc(e.file) + ':' + esc(e.line ?? '') + '</code></td><td>' + esc(e.snippetRedacted) + '</td></tr>').join('');

  const items = d.shift?.items || [];
  document.getElementById('items-body').innerHTML = items.length === 0
    ? '<tr><td colspan="5" class="muted">No active shift yet. Run <code>graveshift start</code> or try <strong>Run $0 Scan</strong> above.</td></tr>'
    : items.slice(0, 100).map(i => '<tr><td><code>' + esc(i.id) + '</code></td><td><span class="badge info">' + esc(i.lane) + '</span></td><td>' + esc(i.status) + '</td><td><code>' + esc(i.kind) + '</code></td><td><code>' + esc(i.file) + ':' + esc(i.line ?? '') + '</code></td></tr>').join('');

  const evs = d.events || [];
  document.getElementById('events-pre').textContent = evs.length === 0
    ? '(no events recorded yet)'
    : evs.map(ev => ev.ts + ' [' + ev.event + '] ' + (ev.itemId || '') + (ev.to ? ' -> ' + ev.to : '')).join('\\n');
}

async function refresh() {
  try {
    const r = await fetch('/api/status');
    renderSnapshot(await r.json());
  } catch (err) {
    document.getElementById('conn').textContent = 'offline';
  }
}

document.getElementById('btn-scan').addEventListener('click', async () => {
  const target = document.getElementById('scan-path').value.trim();
  const msg = document.getElementById('scan-msg');
  msg.textContent = 'Scanning...';
  try {
    const r = await fetch('/api/scan?target=' + encodeURIComponent(target));
    const d = await r.json();
    if (!d.ok) { msg.textContent = 'Error: ' + d.error; return; }
    msg.textContent = 'Scanned ' + d.scannedFiles + ' file(s): ' + d.stats.queued + ' to autopsy, ' + d.stats.keptJustified + ' justified.';
    document.getElementById('scan-results').innerHTML = d.items.length === 0
      ? '<div class="muted">No unjustified silencers found.</div>'
      : '<table><thead><tr><th>Lane</th><th>Risk</th><th>Kind</th><th>File</th><th>Line</th></tr></thead><tbody>' +
        d.items.slice(0, 25).map(i => '<tr><td><span class="badge info">' + esc(i.lane) + '</span></td><td>' + esc(i.risk) + '</td><td><code>' + esc(i.kind) + '</code></td><td><code>' + esc(i.file) + '</code></td><td>' + esc(i.line) + '</td></tr>').join('') +
        '</tbody></table>';
  } catch (err) {
    msg.textContent = 'Scan failed';
  }
});

document.getElementById('btn-gen-report').addEventListener('click', async () => {
  const r = await fetch('/api/report', { method: 'POST' });
  const d = await r.json();
  document.getElementById('scan-msg').textContent = d.ok ? 'Report rebuilt.' : ('Report error: ' + d.error);
});

const es = new EventSource('/api/events');
es.onopen = () => { const c = document.getElementById('conn'); c.textContent = 'live'; c.className = 'badge ok'; };
es.onmessage = (m) => { try { renderSnapshot(JSON.parse(m.data)); } catch (parseErr) { console.debug('SSE parse skipped', parseErr); } };
es.onerror = () => { const c = document.getElementById('conn'); c.textContent = 'reconnecting'; c.className = 'badge warn'; };
refresh();
</script>
</body>
</html>`;
}

export async function startUiServer({
  cwd = process.cwd(),
  stateDir = path.resolve(cwd, 'state'),
  runsDir = path.resolve(cwd, 'runs'),
  reportsDir = path.resolve(cwd, 'reports'),
  port = 4319,
  host = '127.0.0.1',
  open = false
} = {}) {
  const sseClients = new Set();

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${host}`);
    const pathname = reqUrl.pathname;

    try {
      if (pathname === '/' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(renderUiHtml({ defaultTarget: fs.existsSync(path.join(cwd, 'demo-target')) ? 'demo-target' : '.' }));
        return;
      }

      if (pathname === '/api/status' && req.method === 'GET') {
        const snap = buildUiSnapshot({ cwd, stateDir, runsDir, reportsDir });
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify(snap));
        return;
      }

      if (pathname === '/api/events' && req.method === 'GET') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive'
        });
        sseClients.add(res);
        res.write(`data: ${JSON.stringify(buildUiSnapshot({ cwd, stateDir, runsDir, reportsDir }))}\n\n`);
        req.on('close', () => { sseClients.delete(res); });
        return;
      }

      if (pathname === '/api/scan' && req.method === 'GET') {
        const rawTarget = reqUrl.searchParams.get('target') || '.';
        if (rawTarget.includes('\0')) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: 'Invalid target path' }));
          return;
        }
        const safeBase = path.resolve(cwd);
        const resolved = path.resolve(safeBase, rawTarget);
        if (resolved !== safeBase && !resolved.startsWith(safeBase + path.sep)) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: 'Target path must stay within workspace root' }));
          return;
        }
        let targetDir;
        try {
          const realBase = fs.realpathSync(safeBase);
          const realTarget = fs.realpathSync(resolved);
          if (realTarget !== realBase && !realTarget.startsWith(realBase + path.sep)) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: 'Target path must stay within workspace root' }));
            return;
          }
          targetDir = realTarget;
        } catch {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: 'Target directory not found' }));
          return;
        }
        const scanRes = await scout({ targetDir, includeSonar: false });
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(redact({
          ok: true,
          targetDir: scanRes.targetDir,
          scannedFiles: scanRes.scannedFiles,
          stats: scanRes.stats,
          envNames: scanRes.envNames,
          items: scanRes.items.slice(0, 100)
        })));
        return;
      }

      if (pathname === '/api/report' && req.method === 'POST') {
        const out = await buildReports({ stateDir, runsDir, reportsDir });
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, htmlPath: out.htmlPath, mdPath: out.mdPath }));
        return;
      }

      if ((pathname === '/report' || pathname === '/demo-report') && req.method === 'GET') {
        const filePath = pathname === '/demo-report'
          ? path.join(reportsDir, 'demo', 'morning-report.html')
          : path.join(reportsDir, 'morning-report.html');
        if (!fs.existsSync(filePath)) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end(pathname === '/demo-report'
            ? 'No demo report yet. Run: npm run demo:resume'
            : 'No morning report yet. Run a shift or click Build Report.');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(fs.readFileSync(filePath, 'utf8'));
        return;
      }

      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: redact(err?.message || String(err)) }));
    }
  });

  const interval = setInterval(() => {
    if (sseClients.size === 0) return;
    const payload = `data: ${JSON.stringify(buildUiSnapshot({ cwd, stateDir, runsDir, reportsDir }))}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(payload);
      } catch {
        sseClients.delete(client);
      }
    }
  }, 2000);
  interval.unref();

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const url = `http://${host}:${actualPort}`;
  if (open) openBrowserUrl(url);

  return {
    server,
    url,
    port: actualPort,
    close: () => new Promise((resolve) => {
      clearInterval(interval);
      for (const client of sseClients) {
        try { client.end(); } catch { /* ignore */ }
      }
      sseClients.clear();
      server.close(() => resolve());
    })
  };
}
