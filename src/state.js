import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export class StateError extends Error {
  constructor(message) {
    super(message);
    this.name = 'StateError';
  }
}

export class TransitionError extends StateError {
  constructor(message) {
    super(message);
    this.name = 'TransitionError';
  }
}

export class LockError extends StateError {
  constructor(message) {
    super(message);
    this.name = 'LockError';
  }
}

export const TRANSITIONS = Object.freeze({
  QUEUED: Object.freeze(['KEPT_JUSTIFIED', 'PARKED_NEEDS_USER', 'STRIPPED']),
  STRIPPED: Object.freeze(['PROVEN_CLEAN', 'PROVEN_FAILING', 'SONAR_PROVING', 'PARKED_NEEDS_USER']),
  SONAR_PROVING: Object.freeze(['PROVEN_CLEAN', 'PROVEN_FAILING', 'PARKED_NEEDS_USER']),
  PROVEN_CLEAN: Object.freeze([]),
  PROVEN_FAILING: Object.freeze(['FIXING', 'DEAD_LETTER']),
  FIXING: Object.freeze(['GATED', 'RESTORED_NEEDS_USER', 'DEAD_LETTER', 'PARKED_NEEDS_USER']),
  GATED: Object.freeze(['PR_OPENED', 'PARKED_NEEDS_USER', 'RESTORED_NEEDS_USER', 'DEAD_LETTER']),
  PR_OPENED: Object.freeze([]),
  KEPT_JUSTIFIED: Object.freeze([]),
  PARKED_NEEDS_USER: Object.freeze([]),
  RESTORED_NEEDS_USER: Object.freeze([]),
  DEAD_LETTER: Object.freeze([])
});

let counter = 0;
const WIN_RENAME_RETRY_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const RENAME_BACKOFF_MS = Object.freeze([10, 20, 40, 80, 120, 160, 200, 240]);

async function renameWithWindowsRetry(tmpFile, filePath) {
  let lastErr = null;
  for (let attempt = 0; attempt <= RENAME_BACKOFF_MS.length; attempt++) {
    try {
      await fsPromises.rename(tmpFile, filePath);
      return;
    } catch (err) {
      lastErr = err;
      const retryable = err && WIN_RENAME_RETRY_CODES.has(err.code);
      if (!retryable || attempt === RENAME_BACKOFF_MS.length) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, RENAME_BACKOFF_MS[attempt]));
    }
  }
  throw lastErr;
}

export async function atomicWriteJson(filePath, value) {
  const dir = path.dirname(filePath);
  await fsPromises.mkdir(dir, { recursive: true });
  const content = JSON.stringify(value, null, 2) + '\n';
  const tmpFile = path.join(
    dir,
    `${path.basename(filePath)}.tmp-${process.pid}-${Date.now()}-${++counter}`
  );

  let fileHandle;
  let dirHandle;
  try {
    fileHandle = await fsPromises.open(tmpFile, 'w');
    await fileHandle.writeFile(content, 'utf8');
    await fileHandle.sync();
    await fileHandle.close();
    fileHandle = null;

    await renameWithWindowsRetry(tmpFile, filePath);

    try {
      dirHandle = await fsPromises.open(dir, 'r');
      if (typeof dirHandle.sync === 'function') {
        await dirHandle.sync();
      }
      await dirHandle.close();
      dirHandle = null;
    } catch (dirErr) {
      // Ignore failure to sync directory on platforms where directory fd open/sync is not supported
      if (dirHandle) {
        try { await dirHandle.close(); } catch (closeErr) { /* ignore cleanup error */ }
      }
    }
  } catch (err) {
    if (fileHandle) {
      try { await fileHandle.close(); } catch (closeErr) { /* ignore cleanup error */ }
    }
    try {
      await fsPromises.unlink(tmpFile);
    } catch (unlinkErr) {
      // Ignore unlinking non-existent tmp file
    }
    throw err;
  }
}

const appendLocks = new Map();

export async function appendJsonl(filePath, value) {
  const dir = path.dirname(filePath);
  await fsPromises.mkdir(dir, { recursive: true });
  const line = JSON.stringify(value) + '\n';

  let currentLock = appendLocks.get(filePath) || Promise.resolve();
  let nextLock = currentLock.catch((lockErr) => { /* ignore previous lock error in chain */ }).then(async () => {
    let handle;
    let dirHandle;
    try {
      handle = await fsPromises.open(filePath, 'a');
      await handle.writeFile(line, 'utf8');
      await handle.sync();
      await handle.close();
      handle = null;

      try {
        dirHandle = await fsPromises.open(dir, 'r');
        if (typeof dirHandle.sync === 'function') {
          await dirHandle.sync();
        }
        await dirHandle.close();
        dirHandle = null;
      } catch (dirErr) {
        // Ignore directory sync failure
        if (dirHandle) {
          try { await dirHandle.close(); } catch (closeErr) { /* ignore cleanup error */ }
        }
      }
    } catch (err) {
      if (handle) {
        try { await handle.close(); } catch (closeErr) { /* ignore cleanup error */ }
      }
      throw err;
    }
  });

  // Clean up map entry when tail settles
  const settledLock = nextLock.catch(() => {});
  appendLocks.set(filePath, settledLock);
  settledLock.then(() => {
    if (appendLocks.get(filePath) === settledLock) {
      appendLocks.delete(filePath);
    }
  });

  await nextLock;
}

export function sha256Hex(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}

export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(canonicalJson).join(',') + ']';
  }
  const keys = Object.keys(value).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const pairs = keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`);
  return '{' + pairs.join(',') + '}';
}

const SECRET_ENV_NAMES = [
  'GEMINI_API_KEY',
  'GROQ_API_KEY',
  'OPENROUTER_API_KEY',
  'SONAR_TOKEN',
  'GITHUB_TOKEN',
  'GH_TOKEN'
];

export function redactWithCount(value, options = {}) {
  let redactionCount = 0;
  const extraSecrets = Array.isArray(options.secrets) ? options.secrets.filter(s => typeof s === 'string' && s.length > 0) : [];

  const secretValuesSet = new Set();
  for (const name of SECRET_ENV_NAMES) {
    const val = process.env[name];
    if (val && typeof val === 'string' && val.trim().length > 0) {
      secretValuesSet.add(val.trim());
    }
  }
  for (const s of extraSecrets) {
    if (s.trim().length > 0) {
      secretValuesSet.add(s.trim());
    }
  }

  const patterns = [
    /AIza[0-9A-Za-z_-]{30,}/g,
    /sk-[A-Za-z0-9_-]{16,}/g,
    /gsk_[A-Za-z0-9_-]{20,}/g,
    /gh[pousr]_[A-Za-z0-9]{20,}/g,
    /github_pat_[0-9A-Za-z_]{22,}/g,
    /xox[baprs]-[0-9A-Za-z-]{10,}/g,
    /AKIA[0-9A-Z]{16}/g,
    /eyJ[0-9A-Za-z_-]+\.eyJ[0-9A-Za-z_-]+\.[0-9A-Za-z_-]+/g,
    /Bearer\s+[0-9A-Za-z_\-\.=]{10,}/gi,
    /Authorization:\s*Bearer\s+[0-9A-Za-z_\-\.=]{10,}/gi
  ];

  function redactString(str) {
    if (typeof str !== 'string') return str;
    let res = str;

    for (const secret of secretValuesSet) {
      if (secret.length >= 4 && res.includes(secret)) {
        let idx = res.indexOf(secret);
        while (idx !== -1) {
          redactionCount++;
          idx = res.indexOf(secret, idx + secret.length);
        }
        res = res.replaceAll(secret, '[REDACTED]');
      }
    }

    const urlParts = [];
    let cursor = 0;
    while (cursor < res.length) {
      const schemeIdx = res.indexOf('://', cursor);
      if (schemeIdx === -1) {
        urlParts.push(res.slice(cursor));
        break;
      }
      const afterScheme = schemeIdx + 3;
      urlParts.push(res.slice(cursor, afterScheme));
      let authorityEnd = res.length;
      for (let i = afterScheme; i < res.length; i++) {
        const ch = res[i];
        if (ch === '/' || ch === '?' || ch === '#' || ch <= ' ') {
          authorityEnd = i;
          break;
        }
      }
      const authority = res.slice(afterScheme, authorityEnd);
      const atIdx = authority.lastIndexOf('@');
      if (atIdx !== -1 && authority.slice(0, atIdx).includes(':')) {
        redactionCount++;
        urlParts.push('[REDACTED]@' + authority.slice(atIdx + 1));
      } else {
        urlParts.push(authority);
      }
      cursor = authorityEnd;
    }
    res = urlParts.join('');

    for (const pat of patterns) {
      pat.lastIndex = 0;
      const matches = res.match(pat);
      if (matches) {
        redactionCount += matches.length;
      }
      res = res.replace(pat, (m) => {
        if (m.toLowerCase().startsWith('authorization:')) {
          return 'Authorization: [REDACTED]';
        }
        if (m.toLowerCase().startsWith('bearer ')) {
          return 'Bearer [REDACTED]';
        }
        return '[REDACTED]';
      });
    }

    return res;
  }

  function walk(obj) {
    if (obj === null || typeof obj !== 'object') {
      if (typeof obj === 'string') {
        return redactString(obj);
      }
      return obj;
    }

    if (Array.isArray(obj)) {
      const arrCopy = [];
      for (const item of obj) {
        arrCopy.push(walk(item));
      }
      return arrCopy;
    }

    const objCopy = {};
    for (const key of Object.keys(obj)) {
      objCopy[key] = walk(obj[key]);
    }
    return objCopy;
  }

  const redactedValue = walk(value);
  return { value: redactedValue, redactions: redactionCount };
}

export function redact(value, options = {}) {
  return redactWithCount(value, options).value;
}

export class ShiftStore {
  constructor({ stateDir, runsDir, shiftId, state, now, onEvent = null }) {
    this.stateDir = stateDir;
    this.runsDir = runsDir;
    this.shiftId = shiftId;
    this.state = state;
    this.now = now;
    this.onEvent = typeof onEvent === 'function' ? onEvent : null;
    this.eventsPath = path.join(runsDir, `${shiftId}.jsonl`);
  }

  static async open({ stateDir, runsDir, shiftId, fresh = false, now = () => new Date().toISOString(), onEvent = null } = {}) {
    if (!shiftId || typeof shiftId !== 'string' || !shiftId.trim()) {
      throw new StateError('ShiftStore.open requires a non-empty shiftId');
    }
    const resolvedStateDir = stateDir ? path.resolve(stateDir) : path.resolve(process.cwd(), 'state');
    const resolvedRunsDir = runsDir ? path.resolve(runsDir) : path.resolve(process.cwd(), 'runs');
    const receiptsDir = path.join(resolvedStateDir, 'receipts');

    await fsPromises.mkdir(resolvedStateDir, { recursive: true });
    await fsPromises.mkdir(resolvedRunsDir, { recursive: true });
    await fsPromises.mkdir(receiptsDir, { recursive: true });

    const stateFile = path.join(resolvedStateDir, 'shift-state.json');

    let loadedState = null;
    if (!fresh && fs.existsSync(stateFile)) {
      try {
        const content = await fsPromises.readFile(stateFile, 'utf8');
        const parsed = JSON.parse(content);
        if (parsed.schemaVersion !== 1) {
          throw new StateError(`Invalid schemaVersion: ${parsed.schemaVersion}`);
        }
        if (parsed.shiftId !== shiftId) {
          throw new StateError(`ShiftStore shiftId mismatch: expected ${shiftId}, got ${parsed.shiftId}`);
        }
        loadedState = parsed;
      } catch (err) {
        if (err instanceof StateError) throw err;
        throw new StateError(`Failed to load shift state: ${err.message}`);
      }
    }

    if (!loadedState) {
      loadedState = {
        schemaVersion: 1,
        shiftId,
        phase: 'RUNNING',
        target: { dir: null, repo: null, baseSha: null },
        startedAt: now(),
        updatedAt: now(),
        endedAt: null,
        items: {},
        counters: { queued: 0, autopsied: 0, deadRemoved: 0, fixed: 0, prs: 0, parked: 0, deadLetter: 0 },
        locks: { files: {}, git: null },
        budget: { spentUsd: 0, maxUsd: 0 }
      };
    }

    return new ShiftStore({
      stateDir: resolvedStateDir,
      runsDir: resolvedRunsDir,
      shiftId,
      state: loadedState,
      now,
      onEvent
    });
  }

  async save() {
    this.state.updatedAt = this.now();
    const stateFile = path.join(this.stateDir, 'shift-state.json');
    await atomicWriteJson(stateFile, this.state);
    return this.state;
  }

  getItem(id) {
    return this.state.items[id] || null;
  }

  listItems() {
    return Object.values(this.state.items);
  }

  async addItem(item) {
    if (!item || !item.id || typeof item.id !== 'string' || !item.id.trim()) {
      throw new StateError('Item must have a non-empty id');
    }
    if (this.state.items[item.id]) {
      throw new StateError(`Item with id ${item.id} already exists`);
    }

    const fullItem = {
      id: item.id,
      lane: item.lane || 'A',
      file: item.file || null,
      line: item.line || null,
      kind: item.kind || null,
      raw: item.raw || null,
      justification: null,
      risk: item.risk || 'MEDIUM',
      attempts: 0,
      worktree: null,
      branch: null,
      check: { cmd: null, exitCode: null, summary: null },
      classify: null,
      tirion: { sessionId: null, profile: null, model: null, usage: null, exitCode: null },
      receipt: { sha256: null, path: null },
      pr: { number: null, url: null },
      reason: null,
      createdAt: this.now(),
      updatedAt: this.now(),
      ...item,
      status: 'QUEUED'
    };

    const nextState = JSON.parse(JSON.stringify(this.state));
    nextState.items[fullItem.id] = fullItem;
    nextState.counters.queued = (nextState.counters.queued || 0) + 1;

    const stateFile = path.join(this.stateDir, 'shift-state.json');
    await atomicWriteJson(stateFile, nextState);
    this.state = nextState;

    await this.appendEvent('item.transition', {
      itemId: fullItem.id,
      from: null,
      to: 'QUEUED',
      step: 'scout',
      data: { file: fullItem.file, line: fullItem.line, kind: fullItem.kind, risk: fullItem.risk }
    });

    return fullItem;
  }

  async transition(itemId, to, { step = null, attempt = null, data = {}, patch = null } = {}) {
    const item = this.state.items[itemId];
    if (!item) {
      throw new StateError(`Item ${itemId} not found`);
    }
    const currentStatus = item.status;
    const allowedNext = TRANSITIONS[currentStatus];
    if (!allowedNext || !allowedNext.includes(to)) {
      throw new TransitionError(`Invalid transition from ${currentStatus} to ${to} for item ${itemId}`);
    }

    const nextState = JSON.parse(JSON.stringify(this.state));
    const nextItem = nextState.items[itemId];
    const from = nextItem.status;
    nextItem.status = to;
    nextItem.updatedAt = this.now();
    if (patch && typeof patch === 'object') {
      const allowedPatchFields = ['attempts', 'worktree', 'branch', 'check', 'classify', 'tirion', 'receipt', 'pr', 'reason', 'justification', 'risk'];
      for (const field of allowedPatchFields) {
        if (Object.prototype.hasOwnProperty.call(patch, field) && patch[field] !== undefined) {
          nextItem[field] = JSON.parse(JSON.stringify(redact(patch[field])));
        }
      }
    }

    const counters = nextState.counters;
    if (to === 'PROVEN_CLEAN') {
      if (from === 'STRIPPED' || from === 'SONAR_PROVING') {
        counters.autopsied = (counters.autopsied || 0) + 1;
        counters.deadRemoved = (counters.deadRemoved || 0) + 1;
      }
    } else if (to === 'PROVEN_FAILING') {
      if (from === 'STRIPPED' || from === 'SONAR_PROVING') {
        counters.autopsied = (counters.autopsied || 0) + 1;
      }
    } else if (to === 'PR_OPENED') {
      counters.fixed = (counters.fixed || 0) + 1;
      counters.prs = (counters.prs || 0) + 1;
    } else if (to === 'PARKED_NEEDS_USER' || to === 'RESTORED_NEEDS_USER') {
      counters.parked = (counters.parked || 0) + 1;
    } else if (to === 'DEAD_LETTER') {
      counters.deadLetter = (counters.deadLetter || 0) + 1;
    }

    const stateFile = path.join(this.stateDir, 'shift-state.json');
    await atomicWriteJson(stateFile, nextState);
    this.state = nextState;

    await this.appendEvent('item.transition', {
      itemId,
      from,
      to,
      step,
      attempt,
      data
    });

    return nextItem;
  }

  async appendEvent(event, fields = {}) {
    if (!event || typeof event !== 'string' || !event.trim()) {
      throw new StateError('Event must be a non-empty string');
    }
    const rawPayload = {
      ts: this.now(),
      shiftId: this.shiftId,
      event,
      ...fields
    };

    const { value: redactedPayload, redactions } = redactWithCount(rawPayload);
    redactedPayload.redactions = redactions;

    await appendJsonl(this.eventsPath, redactedPayload);
    if (this.onEvent) {
      try {
        this.onEvent(redactedPayload, this.state);
      } catch {
        // live UI must never fail the shift
      }
    }
    return redactedPayload;
  }

  async acquireFileLock(file, owner) {
    if (!file || !owner) throw new LockError('File lock requires file and owner');
    const sha = sha256Hex(file).slice(0, 16);
    const lockPath = path.join(this.stateDir, `file-${sha}.lock`);

    let handle;
    try {
      handle = await fsPromises.open(lockPath, 'wx');
      const lockData = {
        kind: 'file',
        file,
        owner,
        pid: process.pid,
        acquiredAt: this.now()
      };
      await handle.writeFile(JSON.stringify(lockData, null, 2) + '\n', 'utf8');
      await handle.sync();
      await handle.close();
      handle = null;
    } catch (err) {
      if (handle) {
        try { await handle.close(); } catch (closeErr) { /* ignore cleanup error */ }
      }
      throw new LockError(`File lock already held for ${file}: ${err.message}`);
    }

    const nextState = JSON.parse(JSON.stringify(this.state));
    nextState.locks.files[file] = owner;
    const stateFile = path.join(this.stateDir, 'shift-state.json');
    try {
      await atomicWriteJson(stateFile, nextState);
      this.state = nextState;
    } catch (err) {
      try { await fsPromises.unlink(lockPath); } catch (unlinkErr) { /* ignore cleanup error */ }
      throw new LockError(`Failed to save state during file lock acquisition: ${err.message}`);
    }
  }

  async releaseFileLock(file, owner) {
    if (!file || !owner) throw new LockError('File unlock requires file and owner');
    const sha = sha256Hex(file).slice(0, 16);
    const lockPath = path.join(this.stateDir, `file-${sha}.lock`);

    if (!fs.existsSync(lockPath)) {
      if (this.state.locks.files[file] && this.state.locks.files[file] !== owner) {
        throw new LockError(`File lock held by different owner: ${this.state.locks.files[file]}`);
      }
      return;
    }

    let lockContent;
    try {
      lockContent = JSON.parse(await fsPromises.readFile(lockPath, 'utf8'));
    } catch (readErr) {
      lockContent = {};
    }

    if (lockContent.owner && lockContent.owner !== owner) {
      throw new LockError(`Cannot release file lock owned by ${lockContent.owner}`);
    }
    if (this.state.locks.files[file] && this.state.locks.files[file] !== owner) {
      throw new LockError(`Cannot release file lock owned by ${this.state.locks.files[file]}`);
    }

    await fsPromises.unlink(lockPath);

    const nextState = JSON.parse(JSON.stringify(this.state));
    delete nextState.locks.files[file];
    const stateFile = path.join(this.stateDir, 'shift-state.json');
    await atomicWriteJson(stateFile, nextState);
    this.state = nextState;
  }

  async acquireGitLock(owner) {
    if (!owner) throw new LockError('Git lock requires owner');
    const lockPath = path.join(this.stateDir, 'git.lock');

    let handle;
    try {
      handle = await fsPromises.open(lockPath, 'wx');
      const lockData = {
        kind: 'git',
        owner,
        pid: process.pid,
        acquiredAt: this.now()
      };
      await handle.writeFile(JSON.stringify(lockData, null, 2) + '\n', 'utf8');
      await handle.sync();
      await handle.close();
      handle = null;
    } catch (err) {
      if (handle) {
        try { await handle.close(); } catch (closeErr) { /* ignore cleanup error */ }
      }
      throw new LockError(`Git lock already held: ${err.message}`);
    }

    const nextState = JSON.parse(JSON.stringify(this.state));
    nextState.locks.git = owner;
    const stateFile = path.join(this.stateDir, 'shift-state.json');
    try {
      await atomicWriteJson(stateFile, nextState);
      this.state = nextState;
    } catch (err) {
      try { await fsPromises.unlink(lockPath); } catch (unlinkErr) { /* ignore cleanup error */ }
      throw new LockError(`Failed to save state during git lock acquisition: ${err.message}`);
    }
  }

  async releaseGitLock(owner) {
    if (!owner) throw new LockError('Git unlock requires owner');
    const lockPath = path.join(this.stateDir, 'git.lock');

    if (!fs.existsSync(lockPath)) {
      if (this.state.locks.git && this.state.locks.git !== owner) {
        throw new LockError(`Git lock held by different owner: ${this.state.locks.git}`);
      }
      return;
    }

    let lockContent;
    try {
      lockContent = JSON.parse(await fsPromises.readFile(lockPath, 'utf8'));
    } catch (readErr) {
      lockContent = {};
    }

    if (lockContent.owner && lockContent.owner !== owner) {
      throw new LockError(`Cannot release git lock owned by ${lockContent.owner}`);
    }
    if (this.state.locks.git && this.state.locks.git !== owner) {
      throw new LockError(`Cannot release git lock owned by ${this.state.locks.git}`);
    }

    await fsPromises.unlink(lockPath);

    const nextState = JSON.parse(JSON.stringify(this.state));
    nextState.locks.git = null;
    const stateFile = path.join(this.stateDir, 'shift-state.json');
    await atomicWriteJson(stateFile, nextState);
    this.state = nextState;
  }

  async writeReceipt(receipt) {
    if (!receipt || !receipt.itemId) {
      throw new StateError('Receipt requires an itemId');
    }
    const item = this.state.items[receipt.itemId];
    if (!item) {
      throw new StateError(`Item ${receipt.itemId} not found for receipt`);
    }

    const receiptCopy = JSON.parse(JSON.stringify(receipt));
    delete receiptCopy.receiptSha256;
    if (!receiptCopy.schemaVersion) receiptCopy.schemaVersion = 1;
    if (!receiptCopy.shiftId) receiptCopy.shiftId = this.shiftId;
    if (!receiptCopy.createdAt) receiptCopy.createdAt = this.now();

    const canon = canonicalJson(receiptCopy);
    const sha256 = sha256Hex(canon);
    receiptCopy.receiptSha256 = sha256;

    const receiptPath = path.join(this.stateDir, 'receipts', `${receipt.itemId}.json`);
    await atomicWriteJson(receiptPath, receiptCopy);

    const nextState = JSON.parse(JSON.stringify(this.state));
    nextState.items[receipt.itemId].receipt = {
      sha256,
      path: `state/receipts/${receipt.itemId}.json`
    };

    const stateFile = path.join(this.stateDir, 'shift-state.json');
    await atomicWriteJson(stateFile, nextState);
    this.state = nextState;

    return { receipt: nextState.items[receipt.itemId].receipt, sha256, path: nextState.items[receipt.itemId].receipt.path };
  }

  async addInboxEntry(entry) {
    if (!entry || !entry.itemId || !entry.reason) {
      throw new StateError('Inbox entry requires itemId and reason');
    }
    const validReasons = new Set([
      'needs_secret',
      'needs_secret_baseline',
      'undeclared_env',
      'auth_crypto',
      'protected_path',
      'anti_cheat_blocked',
      'sonar_gate_failed',
      'pr_cap_reached',
      'test_needs_env',
      'needs_env',
      'tirion_failed',
      'sonar_proof_unavailable'
    ]);
    if (!validReasons.has(entry.reason)) {
      throw new StateError(`Invalid inbox reason: ${entry.reason}`);
    }

    const inboxPath = path.join(this.stateDir, 'approval-inbox.jsonl');
    let itemEntryCount = 0;
    if (fs.existsSync(inboxPath)) {
      try {
        const content = await fsPromises.readFile(inboxPath, 'utf8');
        const lines = content.trim().split('\n').filter(Boolean);
        for (const line of lines) {
          try {
            const parsed = JSON.parse(line);
            if (parsed.itemId === entry.itemId) {
              itemEntryCount++;
            }
          } catch (parseErr) {
            // Ignore malformed inbox json line
          }
        }
      } catch (readErr) {
        // Ignore inbox read failure
      }
    }

    const snippetRedacted = entry.snippetRedacted ? redact(entry.snippetRedacted) : null;
    const inboxEntry = {
      itemId: entry.itemId,
      reason: entry.reason,
      createdAt: this.now(),
      resolvedAt: null,
      ...entry,
      id: entry.id || `inbox-${entry.itemId}-${itemEntryCount + 1}`,
      snippetRedacted,
      status: 'OPEN'
    };

    await appendJsonl(inboxPath, inboxEntry);
    return inboxEntry;
  }

  async getQuota() {
    const quotaPath = path.join(this.stateDir, 'quota.json');
    if (!fs.existsSync(quotaPath)) {
      return { schemaVersion: 1, lanes: {} };
    }
    try {
      const content = await fsPromises.readFile(quotaPath, 'utf8');
      return JSON.parse(content);
    } catch {
      return { schemaVersion: 1, lanes: {} };
    }
  }

  async setQuota(lane, patch = {}) {
    if (!lane || typeof lane !== 'string') {
      throw new StateError('setQuota requires a lane name');
    }
    const quota = await this.getQuota();
    if (!quota.lanes[lane]) {
      quota.lanes[lane] = {
        attempts: 0,
        successes: 0,
        failures: 0,
        lastRateLimitAt: null,
        cooldownUntil: null,
        exhaustedUntil: null
      };
    }
    quota.lanes[lane] = {
      ...quota.lanes[lane],
      ...patch
    };

    const quotaPath = path.join(this.stateDir, 'quota.json');
    await atomicWriteJson(quotaPath, quota);
    return quota;
  }
}
