import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { handleMcpMessage, MCP_TOOLS } from '../src/mcp.js';
import { ShiftStore } from '../src/state.js';

test('MCP server handles initialize, ping, tools/list, and unknown method', async () => {
  const init = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize' });
  assert.equal(init.result.serverInfo.name, 'graveshift-mcp');

  const notif = await handleMcpMessage({ jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.equal(notif, null);

  const ping = await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'ping' });
  assert.deepEqual(ping.result, {});

  const list = await handleMcpMessage({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
  assert.equal(list.result.tools.length, MCP_TOOLS.length);

  const unknown = await handleMcpMessage({ jsonrpc: '2.0', id: 4, method: 'nope/method' });
  assert.equal(unknown.error.code, -32601);
});

test('MCP tools scan, doctor, status, inbox, and report work end-to-end', async () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-mcp-state-'));
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-mcp-runs-'));
  const reportsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-mcp-rep-'));
  const ctx = { cwd: process.cwd(), stateDir, runsDir, reportsDir };

  try {
    const scan = await handleMcpMessage({
      jsonrpc: '2.0', id: 10, method: 'tools/call',
      params: { name: 'graveshift_scan', arguments: { targetDir: 'demo-target' } }
    }, ctx);
    const scanData = JSON.parse(scan.result.content[0].text);
    assert.equal(scanData.ok, true);
    assert.ok(scanData.stats.totalFindings >= 4);

    const doc = await handleMcpMessage({
      jsonrpc: '2.0', id: 11, method: 'tools/call',
      params: { name: 'graveshift_doctor', arguments: {} }
    }, ctx);
    const docData = JSON.parse(doc.result.content[0].text);
    assert.equal(docData.ok, true);

    const store = await ShiftStore.open({ stateDir, runsDir, shiftId: 'gs-mcp-1', fresh: true });
    await store.addItem({ id: 'gs-a-1', lane: 'A', file: 'src/a.js', line: 1, kind: 'NOSONAR', raw: '// NOSONAR' });
    await store.addInboxEntry({ itemId: 'gs-a-1', reason: 'sonar_proof_unavailable', file: 'src/a.js', line: 1, snippetRedacted: '// NOSONAR' });
    await store.save();

    const status = await handleMcpMessage({
      jsonrpc: '2.0', id: 12, method: 'tools/call',
      params: { name: 'graveshift_status', arguments: {} }
    }, ctx);
    const stData = JSON.parse(status.result.content[0].text);
    assert.equal(stData.shiftId, 'gs-mcp-1');
    assert.equal(stData.openInbox, 1);

    const inbox = await handleMcpMessage({
      jsonrpc: '2.0', id: 13, method: 'tools/call',
      params: { name: 'graveshift_inbox', arguments: {} }
    }, ctx);
    const inData = JSON.parse(inbox.result.content[0].text);
    assert.equal(inData.total, 1);

    const report = await handleMcpMessage({
      jsonrpc: '2.0', id: 14, method: 'tools/call',
      params: { name: 'graveshift_report', arguments: {} }
    }, ctx);
    const repData = JSON.parse(report.result.content[0].text);
    assert.equal(repData.ok, true);
    assert.equal(fs.existsSync(repData.htmlPath), true);

    const badTool = await handleMcpMessage({
      jsonrpc: '2.0', id: 15, method: 'tools/call',
      params: { name: 'missing_tool', arguments: {} }
    }, ctx);
    assert.equal(badTool.result.isError, true);
  } finally {
    fs.rmSync(stateDir, { recursive: true, force: true });
    fs.rmSync(runsDir, { recursive: true, force: true });
    fs.rmSync(reportsDir, { recursive: true, force: true });
  }
});
