export function clipChat(value, max = 800) {
  if (value == null) return '';
  let s;
  if (typeof value === 'string') s = value;
  else {
    try {
      s = JSON.stringify(value);
    } catch {
      s = String(value);
    }
  }
  const compact = s.replace(/\r\n/g, '\n').trim();
  if (compact.length <= max) return compact;
  return compact.slice(0, max - 1) + '…';
}

export async function agentSay(store, { agent, text, itemId = null } = {}) {
  if (!store?.appendEvent || !text) return null;
  return store.appendEvent('agent.say', {
    itemId,
    data: { agent, text: clipChat(text, 600) }
  });
}

export async function toolCall(store, {
  agent,
  tool,
  args = null,
  ok = true,
  result = '',
  durationMs = null,
  itemId = null
} = {}) {
  if (!store?.appendEvent || !tool) return null;
  return store.appendEvent('tool.call', {
    itemId,
    data: {
      agent: agent || 'crew',
      tool,
      args: clipChat(args, 400),
      ok: ok !== false,
      result: clipChat(result, 1200),
      durationMs: durationMs == null ? null : Number(durationMs)
    }
  });
}
