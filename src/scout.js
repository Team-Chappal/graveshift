import fs from 'node:fs';
import path from 'node:path';

export class ScoutError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ScoutError';
  }
}

export const SILENCER_PATTERNS = Object.freeze([
  Object.freeze({
    kind: 'ESLINT_DISABLE',
    lane: 'A',
    where: 'comment',
    regex: /(?:\/\/|\/\*)\s*eslint-disable(?:-next-line|-line)?\b/,
    description: 'ESLint disable directive'
  }),
  Object.freeze({
    kind: 'NOSONAR',
    lane: 'A2',
    where: 'comment',
    regex: /\bNOSONAR\b/,
    description: 'Sonar suppression directive'
  }),
  Object.freeze({
    kind: 'TS_IGNORE',
    lane: 'B',
    where: 'comment',
    regex: /(?:\/\/|\/\*)\s*@ts-ignore\b/,
    description: 'TypeScript ignore directive'
  }),
  Object.freeze({
    kind: 'TS_NOCHECK',
    lane: 'B',
    where: 'comment',
    regex: /(?:\/\/|\/\*)\s*@ts-nocheck\b/,
    description: 'TypeScript nocheck directive'
  }),
  Object.freeze({
    kind: 'TS_EXPECT_ERROR',
    lane: 'B',
    where: 'comment',
    regex: /(?:\/\/|\/\*)\s*@ts-expect-error\b/,
    description: 'TypeScript expect-error directive'
  }),
  Object.freeze({
    kind: 'AS_ANY',
    lane: 'B',
    where: 'code',
    regex: /\bas\s+any\b/,
    description: 'TypeScript as any assertion'
  }),
  Object.freeze({
    kind: 'TEST_SKIP',
    lane: 'C',
    where: 'code',
    regex: /(?:(?<![.\w$])(?:it|test|describe|context|suite)\s*\.\s*(?:skip)\b|(?<![.\w$])(?:xit|xtest|xdescribe)\b)/,
    description: 'Skipped test or suite'
  }),
  Object.freeze({
    kind: 'TEST_ONLY',
    lane: 'C',
    where: 'code',
    regex: /(?:(?<![.\w$])(?:it|test|describe|context|suite)\s*\.\s*(?:only)\b|(?<![.\w$])(?:fit|fdescribe)\b)/,
    description: 'Exclusive only test or suite'
  }),
  Object.freeze({
    kind: 'HOLLOW_TEST',
    lane: 'C',
    where: 'code',
    regex: /(?<![.\w$])(?:it|test)\s*\(\s*['"`]/,
    description: 'Plain test call potentially without assertions'
  })
]);

export function maskSource(source) {
  if (typeof source !== 'string') return { code: '', comment: '', rawCode: '' };
  const lines = source.split(/\r?\n/);
  const codeLines = [];
  const commentLines = [];
  const rawCodeLines = [];

  let inBlockComment = false;
  let inTemplate = false;

  for (const line of lines) {
    const codeChars = new Array(line.length).fill(' ');
    const commentChars = new Array(line.length).fill(' ');
    const rawCodeChars = new Array(line.length).fill(' ');

    for (let c = 0; c < line.length; c++) {
      rawCodeChars[c] = line[c];
    }

    let i = 0;

    // 1. inBlockComment across lines
    if (inBlockComment) {
      const endIdx = line.indexOf('*/');
      if (endIdx !== -1) {
        for (let c = 0; c <= endIdx + 1; c++) {
          commentChars[c] = line[c];
        }
        inBlockComment = false;
        i = endIdx + 2;
      } else {
        for (let c = 0; c < line.length; c++) {
          commentChars[c] = line[c];
        }
        codeLines.push(codeChars.join(''));
        commentLines.push(commentChars.join(''));
        rawCodeLines.push(rawCodeChars.join(''));
        continue;
      }
    }

    // 2. inTemplate across lines
    if (inTemplate) {
      let closed = false;
      let j = 0;
      let escaped = false;
      while (j < line.length) {
        const char = line[j];
        if (escaped) {
          escaped = false;
        } else if (char === '\\') {
          escaped = true;
          // preserve escaped chars in rawCode
        } else if (char === '`') {
          codeChars[j] = '`';
          inTemplate = false;
          closed = true;
          j++;
          break;
        }
        j++;
      }
      if (!closed) {
        // still in template, template content goes to rawCode only, comment blank, code blank
        codeLines.push(codeChars.join(''));
        commentLines.push(commentChars.join(''));
        rawCodeLines.push(rawCodeChars.join(''));
        continue;
      }
      i = j;
    }

    while (i < line.length) {
      const char = line[i];
      const next = line[i + 1];

      // Check comments
      if (char === '/' && next === '/') {
        for (let c = i; c < line.length; c++) {
          commentChars[c] = line[c];
        }
        break;
      }

      if (char === '/' && next === '*') {
        commentChars[i] = '/';
        commentChars[i + 1] = '*';
        let j = i + 2;
        let closed = false;
        while (j < line.length) {
          commentChars[j] = line[j];
          if (line[j] === '*' && line[j + 1] === '/') {
            commentChars[j + 1] = '/';
            j += 2;
            closed = true;
            break;
          }
          j++;
        }
        if (!closed) {
          inBlockComment = true;
        }
        i = j;
        continue;
      }

      // Strings: ' or "
      if (char === "'" || char === '"') {
        codeChars[i] = char;
        let j = i + 1;
        let escaped = false;
        let closed = false;
        while (j < line.length) {
          const ch = line[j];
          if (escaped) {
            escaped = false;
          } else if (ch === '\\') {
            escaped = true;
          } else if (ch === char) {
            codeChars[j] = char;
            closed = true;
            j++;
            break;
          }
          j++;
        }
        if (!closed) {
          j = line.length;
        }
        i = j;
        continue;
      }

      // Template: `
      if (char === '`') {
        codeChars[i] = '`';
        let j = i + 1;
        let escaped = false;
        let closedSameLine = false;
        while (j < line.length) {
          const ch = line[j];
          if (escaped) {
            escaped = false;
          } else if (ch === '\\') {
            escaped = true;
          } else if (ch === '`') {
            codeChars[j] = '`';
            closedSameLine = true;
            j++;
            break;
          }
          j++;
        }
        if (!closedSameLine) {
          inTemplate = true;
        }
        i = j;
        continue;
      }

      // Ordinary char
      codeChars[i] = char;
      i++;
    }

    // Now ensure rawCode does not contain comment text (if any comment starts after code on this line, blank out comment portion in rawCode)
    for (let c = 0; c < line.length; c++) {
      if (commentChars[c] !== ' ') {
        rawCodeChars[c] = ' ';
      }
    }

    codeLines.push(codeChars.join(''));
    commentLines.push(commentChars.join(''));
    rawCodeLines.push(rawCodeChars.join(''));
  }

  return {
    code: codeLines.join('\n'),
    comment: commentLines.join('\n'),
    rawCode: rawCodeLines.join('\n')
  };
}

export function isTypeScriptFile(file, language) {
  if (typeof file === 'string' && /\.(?:ts|tsx|mts|cts)$/i.test(file)) {
    return true;
  }
  if (typeof file === 'string' && /\.(?:js|jsx|mjs|cjs)$/i.test(file)) {
    return false;
  }
  return language !== 'js';
}

export function isTestFile(file) {
  if (!file || typeof file !== 'string') return false;
  const normalized = file.replace(/\\/g, '/');
  if (/(^|\/)(__tests__|tests?|specs?)\//i.test(normalized)) {
    return true;
  }
  const basename = path.basename(normalized);
  if (/\.(test|spec)\.[cm]?[jt]sx?$/i.test(basename)) {
    return true;
  }
  if (/^(test|spec)_.*\.[cm]?[jt]sx?$/i.test(basename)) {
    return true;
  }
  return false;
}

export function classifyJustification(rawLine, { prevLine = '', nextLine = '' } = {}) {
  const maskedSelf = maskSource(rawLine);
  const maskedPrev = maskSource(prevLine);
  const maskedNext = maskSource(nextLine);

  const commentText = [maskedPrev.comment, maskedSelf.comment, maskedNext.comment].join('\n');

  const ticketMatch = commentText.match(/\b[A-Z][A-Z0-9]+-\d+\b/);
  if (ticketMatch) {
    return { justified: true, evidence: ticketMatch[0], rule: 'ticket' };
  }

  const urlMatch = commentText.match(/https?:\/\/[^\s"'`<>)]+/);
  if (urlMatch) {
    return { justified: true, evidence: urlMatch[0], rule: 'url' };
  }

  const keywords = ['reason', 'because', 'workaround', 'upstream', 'intentional', 'generated', 'security', 'legacy'];
  for (const kw of keywords) {
    if (kw === 'security') {
      // security must not be followed by '/' (e.g. security/detect-object-injection)
      const regex = new RegExp(`(?<![A-Za-z0-9_])${kw}\\b(?!\\/)`, 'i');
      const match = commentText.match(regex);
      if (match) {
        return { justified: true, evidence: match[0], rule: 'keyword' };
      }
    } else {
      const regex = new RegExp(`(?<![A-Za-z0-9_])${kw}\\b`, 'i');
      const match = commentText.match(regex);
      if (match) {
        return { justified: true, evidence: match[0], rule: 'keyword' };
      }
    }
  }

  return { justified: false, evidence: null, rule: null };
}

export function scoreRisk(item, options = {}) {
  let file = '';
  let kind = '';
  let hasAssertions = null;

  if (typeof item === 'string') {
    file = item;
  } else if (item && typeof item === 'object') {
    file = item.file ?? item.rawFile ?? options.file ?? '';
    kind = item.kind ?? options.kind ?? '';
    hasAssertions = item.hasAssertions ?? options.hasAssertions ?? null;
  }

  const normalizedPath = file.replace(/\\/g, '/').toLowerCase();
  const segments = normalizedPath.split(/[/\\._\-@]+/);

  const highSegments = new Set([
    'auth', 'oauth', 'login', 'logout', 'session', 'crypto', 'encrypt', 'decrypt',
    'cipher', 'password', 'passwd', 'secret', 'token', 'payment', 'payments',
    'billing', 'stripe', 'paypal', 'security', 'acl', 'rbac', 'permission',
    'permissions', 'jwt', 'ssl', 'tls', 'keychain', 'credential', 'credentials'
  ]);

  const isHighPath = segments.some((seg) => highSegments.has(seg));

  if (kind === 'HOLLOW_TEST' || (kind === 'TEST_SKIP' && hasAssertions === false) || isHighPath) {
    return 'HIGH';
  }

  const lowSegments = new Set(['docs', 'doc', 'examples', 'example', 'samples', 'sample', 'demo', 'demos', 'fixtures']);
  const isLowPath = segments.some((seg) => lowSegments.has(seg));

  if (isLowPath) {
    return 'LOW';
  }

  return 'MEDIUM';
}

export function extractEnvNames(source) {
  if (typeof source !== 'string') return [];
  const masked = maskSource(source);
  const rawLines = masked.rawCode.split(/\r?\n/);
  const codeLines = masked.code.split(/\r?\n/);
  const results = [];

  const regex1 = /\bprocess\.env\.([A-Za-z_][A-Za-z0-9_]*)\b/g;
  const regex2 = /\bprocess\.env\s*\[\s*(['"])([A-Za-z_][A-Za-z0-9_]*)\1\s*\]/g;

  for (let idx = 0; idx < rawLines.length; idx++) {
    const rawLine = rawLines[idx];
    const codeLine = codeLines[idx];
    const lineNum = idx + 1;

    let m;
    regex1.lastIndex = 0;
    while ((m = regex1.exec(codeLine)) !== null) {
      const matchIdx = m.index;
      if (codeLine.slice(matchIdx, matchIdx + 7) === 'process') {
        results.push({ name: m[1], line: lineNum });
      }
    }
    regex2.lastIndex = 0;
    while ((m = regex2.exec(rawLine)) !== null) {
      const matchIdx = m.index;
      if (codeLine.slice(matchIdx, matchIdx + 7) === 'process') {
        results.push({ name: m[2], line: lineNum });
      }
    }
  }

  results.sort((a, b) => {
    if (a.line !== b.line) return a.line - b.line;
    return a.name.localeCompare(b.name);
  });

  const seen = new Set();
  const unique = [];
  for (const r of results) {
    const key = `${r.line}:${r.name}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(r);
    }
  }
  return unique;
}

function isInsideStringLiteral(line, index) {
  let inStr = null;
  let escaped = false;
  for (let i = 0; i < index && i < line.length; i++) {
    const ch = line[i];
    if (inStr) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === inStr) {
        inStr = null;
      }
    } else {
      if (ch === '"' || ch === "'" || ch === '`') {
        inStr = ch;
      }
    }
  }
  return inStr !== null;
}

function findMatchingBrace(codeLines, startLineIdx, startColIdx) {
  let braceCount = 0;
  let started = false;
  for (let r = startLineIdx; r < codeLines.length; r++) {
    const line = codeLines[r];
    const startC = r === startLineIdx ? startColIdx : 0;
    for (let c = startC; c < line.length; c++) {
      const ch = line[c];
      if (ch === '{') {
        braceCount++;
        started = true;
      } else if (ch === '}') {
        braceCount--;
        if (started && braceCount === 0) {
          return { endLine: r, endCol: c };
        }
      }
    }
  }
  return null;
}

function analyzeTestBody(codeLines, callLineIdx, callColIdx) {
  let openBracePos = null;
  let scannedChars = 0;
  for (let r = callLineIdx; r < Math.min(codeLines.length, callLineIdx + 15); r++) {
    const line = codeLines[r];
    const startC = r === callLineIdx ? callColIdx : 0;
    for (let c = startC; c < line.length; c++) {
      scannedChars++;
      if (scannedChars > 600) break;
      if (line[c] === '{') {
        openBracePos = { lineIdx: r, colIdx: c };
        break;
      }
    }
    if (openBracePos) break;
  }

  if (!openBracePos) return { hasAssertions: null, isHollow: false };

  const closePos = findMatchingBrace(codeLines, openBracePos.lineIdx, openBracePos.colIdx);
  if (!closePos) return { hasAssertions: null, isHollow: false };

  const bodyLines = [];
  for (let r = openBracePos.lineIdx; r <= closePos.endLine; r++) {
    const startC = r === openBracePos.lineIdx ? openBracePos.colIdx + 1 : 0;
    const endC = r === closePos.endLine ? closePos.endCol : codeLines[r].length;
    bodyLines.push(codeLines[r].slice(startC, endC));
  }
  const bodyText = bodyLines.join('\n');

  const assertionRegex = /\bexpect\s*\(|\bassert(?:\.\w+)?\s*\(|\.should\b|\bt\.(?:is|deepEqual|equal|true|false|throws|notThrows|regex|plan|snapshot)\b|\bchai\.|\bsinon\.assert\b/;
  const hasAssertions = assertionRegex.test(bodyText);

  return { hasAssertions, isHollow: !hasAssertions };
}

export function scanSource(source, { file = '<source>', language } = {}) {
  if (typeof source !== 'string') return [];
  const normalizedFile = file.replace(/\\/g, '/');
  const isTs = isTypeScriptFile(normalizedFile, language);
  const isTest = isTestFile(normalizedFile) || file === '<source>';

  const masked = maskSource(source);
  const codeLines = masked.code.split(/\r?\n/);
  const commentLines = masked.comment.split(/\r?\n/);
  const rawLines = source.split(/\r?\n/);

  const findings = [];

  for (let lineIdx = 0; lineIdx < rawLines.length; lineIdx++) {
    const lineNum = lineIdx + 1;
    const rawLine = rawLines[lineIdx];
    const codeLine = codeLines[lineIdx];
    const commentLine = commentLines[lineIdx];

    for (const pattern of SILENCER_PATTERNS) {
      if (pattern.lane === 'C' && !isTest) {
        continue;
      }
      if (pattern.kind === 'AS_ANY' && !isTs) {
        continue;
      }

      const targetText = pattern.where === 'comment' ? commentLine : codeLine;
      const match = pattern.regex.exec(targetText);

      if (match) {
        const colNum = match.index + 1;

        let hasAssertions = null;
        if (pattern.kind === 'HOLLOW_TEST' || pattern.kind === 'TEST_SKIP') {
          const bodyAnalysis = analyzeTestBody(codeLines, lineIdx, match.index);
          hasAssertions = bodyAnalysis.hasAssertions;
          if (pattern.kind === 'HOLLOW_TEST' && hasAssertions === true) {
            continue;
          }
        }

        const prevLine = lineIdx > 0 ? rawLines[lineIdx - 1] : '';
        const nextLine = lineIdx < rawLines.length - 1 ? rawLines[lineIdx + 1] : '';
        const justification = classifyJustification(rawLine, { prevLine, nextLine });
        const risk = scoreRisk({ file: normalizedFile, kind: pattern.kind, hasAssertions });

        findings.push({
          file: normalizedFile,
          line: lineNum,
          column: colNum,
          kind: pattern.kind,
          lane: pattern.lane,
          raw: rawLine.trim().slice(0, 500),
          match: match[0],
          justification,
          risk,
          hasAssertions
        });
      }
    }
  }

  const uniqueMap = new Map();
  for (const f of findings) {
    const key = `${f.file}:${f.line}:${f.column}:${f.kind}`;
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, f);
    }
  }

  const sorted = Array.from(uniqueMap.values());
  sorted.sort((a, b) => {
    if (a.line !== b.line) return a.line - b.line;
    if (a.column !== b.column) return a.column - b.column;
    return a.kind.localeCompare(b.kind);
  });

  return sorted;
}

async function walkDir(dir, targetDir, maxFileBytes, results) {
  const safeRoot = path.resolve(targetDir);
  const safeDir = path.resolve(dir);
  if (safeDir !== safeRoot && !safeDir.startsWith(safeRoot + path.sep)) {
    return;
  }
  let entries;
  try {
    entries = await fs.promises.readdir(safeDir, { withFileTypes: true });
  } catch (err) {
    const rel = path.relative(safeRoot, safeDir).replace(/\\/g, '/');
    results.unreadableFiles.push(rel || path.basename(safeDir));
    return;
  }

  entries.sort((a, b) => a.name.localeCompare(b.name));

  const skipDirs = new Set([
    'node_modules', '.git', 'dist', 'build', 'coverage', 'vendor',
    '.next', '.nuxt', '.cache', '.turbo', '.output', '.svelte-kit', '.parcel-cache'
  ]);

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(targetDir, fullPath).replace(/\\/g, '/');

    if (entry.isDirectory()) {
      if (skipDirs.has(entry.name.toLowerCase())) {
        continue;
      }
      try {
        const stats = await fs.promises.lstat(fullPath);
        if (stats.isSymbolicLink()) {
          continue;
        }
      } catch {
        continue;
      }
      await walkDir(fullPath, targetDir, maxFileBytes, results);
      continue;
    }

    if (entry.isFile()) {
      try {
        const stats = await fs.promises.lstat(fullPath);
        if (stats.isSymbolicLink()) {
          continue;
        }
      } catch {
        continue;
      }

      const basename = entry.name.toLowerCase();
      if (
        basename.endsWith('.min.js') ||
        basename.endsWith('.min.mjs') ||
        basename.endsWith('.min.cjs') ||
        basename.endsWith('.bundle.js') ||
        basename.endsWith('.d.ts')
      ) {
        results.skippedFiles++;
        continue;
      }

      if (!/\.(js|jsx|ts|tsx|mjs|cjs)$/i.test(basename)) {
        continue;
      }

      let stat;
      try {
        stat = await fs.promises.stat(fullPath);
      } catch {
        results.unreadableFiles.push(relPath);
        continue;
      }

      if (stat.size > maxFileBytes) {
        results.skippedFiles++;
        continue;
      }

      let content = '';
      try {
        content = await fs.promises.readFile(fullPath, 'utf8');
      } catch {
        results.unreadableFiles.push(relPath);
        continue;
      }

      const head = content.slice(0, 1024);
      if (/@generated/i.test(head) || /do not edit/i.test(head) || /code generated/i.test(head)) {
        results.skippedFiles++;
        continue;
      }

      results.files.push({ relPath, fullPath, content });
    }
  }
}

export async function scout({
  targetDir,
  state = null,
  existingItems = [],
  lanes = { A: true, B: true, C: true },
  sonar = null,
  includeSonar = true,
  maxFileBytes = 1024 * 1024,
  cwd = process.cwd()
} = {}) {
  if (!targetDir || typeof targetDir !== 'string' || targetDir.includes('\0')) {
    throw new ScoutError('targetDir is required and must be a string');
  }

  const resolvedTargetDir = path.resolve(cwd, targetDir);
  let stat;
  try {
    stat = await fs.promises.stat(resolvedTargetDir);
  } catch {
    throw new ScoutError(`targetDir does not exist or is unreadable: ${resolvedTargetDir}`);
  }
  if (!stat.isDirectory()) {
    throw new ScoutError(`targetDir is not a directory: ${resolvedTargetDir}`);
  }

  const walkResults = {
    files: [],
    skippedFiles: 0,
    unreadableFiles: []
  };

  await walkDir(resolvedTargetDir, resolvedTargetDir, maxFileBytes, walkResults);

  const existingSet = new Set();
  const addExistingItem = (item) => {
    if (!item) return;
    const f = (item.file || item.rawFile || '').replace(/\\/g, '/');
    const l = Number(item.line);
    const k = item.kind;
    if (f && l && k) {
      existingSet.add(`${f}:${l}:${k}`);
    }
  };

  if (Array.isArray(existingItems)) {
    for (const item of existingItems) addExistingItem(item);
  }

  if (state) {
    const candidateItems = state.state?.items || state.items;
    if (Array.isArray(candidateItems)) {
      for (const item of candidateItems) addExistingItem(item);
    } else if (candidateItems && typeof candidateItems === 'object') {
      for (const item of Object.values(candidateItems)) addExistingItem(item);
    }
  }

  const allFindings = [];
  const envUsagesAll = [];
  const envNamesSet = new Set();

  let existingSkipped = 0;

  for (const fileObj of walkResults.files) {
    const findings = scanSource(fileObj.content, { file: fileObj.relPath });
    const envs = extractEnvNames(fileObj.content);

    for (const env of envs) {
      envUsagesAll.push({
        name: env.name,
        file: fileObj.relPath,
        line: env.line
      });
      envNamesSet.add(env.name);
    }

    for (const f of findings) {
      const laneAActive = lanes.A !== false;
      const laneBActive = lanes.B !== false;
      const laneCActive = lanes.C !== false;

      if (f.lane === 'A' || f.lane === 'A2') {
        if (!laneAActive) continue;
      } else if (f.lane === 'B') {
        if (!laneBActive) continue;
      } else if (f.lane === 'C') {
        if (!laneCActive) continue;
      }

      const dedupeKey = `${f.file}:${f.line}:${f.kind}`;
      if (existingSet.has(dedupeKey)) {
        existingSkipped++;
        continue;
      }

      allFindings.push(f);
    }
  }

  envUsagesAll.sort((a, b) => {
    if (a.file !== b.file) return a.file.localeCompare(b.file);
    if (a.line !== b.line) return a.line - b.line;
    return a.name.localeCompare(b.name);
  });

  const envNames = Array.from(envNamesSet).sort((a, b) => a.localeCompare(b));

  const keptJustified = [];
  const queuedRaw = [];

  for (const f of allFindings) {
    if (f.justification && f.justification.justified === true) {
      keptJustified.push(f);
    } else {
      queuedRaw.push(f);
    }
  }

  const riskRank = { HIGH: 0, MEDIUM: 1, LOW: 2 };

  const items = queuedRaw.map((f) => {
    const priority = riskRank[f.risk] ?? 1;
    return {
      file: f.file,
      line: f.line,
      column: f.column,
      lane: f.lane,
      kind: f.kind,
      raw: f.raw,
      match: f.match,
      justification: f.justification,
      risk: f.risk,
      hasAssertions: f.hasAssertions,
      sonarIssueKeys: [],
      priority
    };
  });

  items.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    if (a.file !== b.file) return a.file.localeCompare(b.file);
    if (a.line !== b.line) return a.line - b.line;
    if (a.column !== b.column) return a.column - b.column;
    return a.kind.localeCompare(b.kind);
  });

  let sonarResult = {
    available: false,
    projectKey: sonar?.projectKey || null,
    gate: 'NOT_AVAILABLE',
    gateUrl: null,
    issuesFetched: 0,
    matched: 0,
    enrichedItems: 0,
    unmatchedIssues: 0,
    error: null
  };

  if (includeSonar && sonar && sonar.available === true) {
    let gateStatus = { gate: 'NOT_AVAILABLE', url: null };
    let rawIssues = [];
    let fetchError = null;

    try {
      if (typeof sonar.getGateStatus === 'function') {
        const gs = await sonar.getGateStatus();
        if (gs && gs.ok) {
          gateStatus.gate = gs.gate ?? 'NOT_AVAILABLE';
          gateStatus.url = gs.url ?? null;
        }
      }
      if (typeof sonar.fetchAllIssues === 'function') {
        const isRes = await sonar.fetchAllIssues({ resolved: false });
        if (isRes && isRes.ok && Array.isArray(isRes.issues)) {
          rawIssues = isRes.issues;
        }
      }
    } catch (err) {
      fetchError = err.message || String(err);
    }

    sonarResult.available = true;
    sonarResult.gate = gateStatus.gate;
    sonarResult.gateUrl = gateStatus.url;
    sonarResult.issuesFetched = rawIssues.length;
    sonarResult.error = fetchError;

    if (!fetchError && rawIssues.length > 0) {
      const allScannedFindings = [...items, ...keptJustified];
      const issueKeyMap = new Map();

      for (const issue of rawIssues) {
        const comp = issue.component || '';
        const colonIdx = comp.lastIndexOf(':');
        const pathPart = colonIdx !== -1 ? comp.slice(colonIdx + 1) : comp;
        const normalizedComp = pathPart.replace(/\\/g, '/').replace(/^\.\//, '');
        const issueLine = Number(issue.line);

        const key = `${normalizedComp}:${issueLine}`;
        if (!issueKeyMap.has(key)) {
          issueKeyMap.set(key, new Set());
        }
        if (issue.key) {
          issueKeyMap.get(key).add(issue.key);
        }
      }

      let matchedCount = 0;
      let enrichedCount = 0;
      let unmatchedCount = 0;

      const matchedIssueKeysAll = new Set();

      for (const item of allScannedFindings) {
        const itemKey = `${item.file}:${item.line}`;
        if (issueKeyMap.has(itemKey)) {
          const keys = issueKeyMap.get(itemKey);
          for (const k of keys) {
            item.sonarIssueKeys.push(k);
            matchedIssueKeysAll.add(k);
            matchedCount++;
          }
          enrichedCount++;
        }
      }

      unmatchedCount = Math.max(0, rawIssues.length - matchedIssueKeysAll.size);

      sonarResult.matched = matchedCount;
      sonarResult.enrichedItems = enrichedCount;
      sonarResult.unmatchedIssues = unmatchedCount;
    }
  }

  const totalFindings = items.length + keptJustified.length;
  const byLane = { A: 0, A2: 0, B: 0, C: 0 };
  const allKindsList = [
    'ESLINT_DISABLE', 'NOSONAR', 'TS_IGNORE', 'TS_NOCHECK', 'TS_EXPECT_ERROR',
    'AS_ANY', 'TEST_SKIP', 'TEST_ONLY', 'HOLLOW_TEST'
  ];
  const byKind = {};
  for (const k of allKindsList) byKind[k] = 0;

  const byRisk = { HIGH: 0, MEDIUM: 0, LOW: 0 };

  for (const f of [...items, ...keptJustified]) {
    if (byLane[f.lane] !== undefined) byLane[f.lane]++;
    if (byKind[f.kind] !== undefined) byKind[f.kind]++;
    if (byRisk[f.risk] !== undefined) byRisk[f.risk]++;
  }

  return {
    ok: true,
    targetDir: resolvedTargetDir,
    scannedFiles: walkResults.files.length,
    skippedFiles: walkResults.skippedFiles,
    unreadableFiles: walkResults.unreadableFiles,
    items,
    keptJustified,
    existingSkipped,
    envNames,
    envUsages: envUsagesAll,
    sonar: sonarResult,
    stats: {
      totalFindings,
      queued: items.length,
      keptJustified: keptJustified.length,
      existingSkipped,
      byLane,
      byKind,
      byRisk
    }
  };
}
