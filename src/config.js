import fs from 'node:fs';
import path from 'node:path';

export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
  }
}

export const FREE_LANE_ALLOWLIST = Object.freeze([
  Object.freeze({ profile: 'groq', model: 'openai/gpt-oss-120b' }),
  Object.freeze({ profile: 'freepi', model: 'deepseek-v4.1-flash' }),
  Object.freeze({ profile: 'google', model: 'gemini-3.5-flash' }),
  Object.freeze({ profile: 'google', model: 'gemini-3.5-flash-lite' }),
  Object.freeze({ profile: 'openrouter', model: 'nvidia/nemotron-3.5-lightning:free' })
]);

export const DEFAULTS = Object.freeze({
  target: Object.freeze({
    dir: '.',
    baseBranch: 'main'
  }),
  shift: Object.freeze({
    hours: 6.5,
    minHours: 6,
    heartbeatMinutes: 5,
    idPrefix: 'gs',
    keepAliveUntilCap: false
  }),
  lanes: Object.freeze({
    A: true,
    B: true,
    C: true
  }),
  limits: Object.freeze({
    maxConcurrentWriters: 1,
    maxAttemptsPerItem: 5,
    maxDraftPrs: 10,
    maxQueueItems: 120,
    tirionTimeoutSec: 300,
    checkTimeoutSec: 180,
    maxShiftCostUsd: 0.05
  }),
  modelLanes: Object.freeze([
    Object.freeze({ name: 'groq-oss-120b', profile: 'groq', model: 'openai/gpt-oss-120b' }),
    Object.freeze({ name: 'freepi-deepseek', profile: 'freepi', model: 'deepseek-v4.1-flash' }),
    Object.freeze({ name: 'gemini-3.5-flash', profile: 'google', model: 'gemini-3.5-flash' }),
    Object.freeze({ name: 'gemini-3.5-flash-lite', profile: 'google', model: 'gemini-3.5-flash-lite' }),
    Object.freeze({ name: 'nemotron-lightning', profile: 'openrouter', model: 'nvidia/nemotron-3.5-lightning:free' })
  ]),
  sonar: Object.freeze({
    hostUrl: 'https://sonarcloud.io',
    organization: 'team-chappal',
    projectKey: 'Team-Chappal_graveshift'
  }),
  targetSonar: Object.freeze({
    hostUrl: 'https://sonarcloud.io',
    organization: '',
    projectKey: '',
    required: false
  }),
  guard: Object.freeze({
    protectedPaths: Object.freeze([
      '.env*',
      '**/*.pem',
      '**/*.key',
      '**/id_rsa*',
      '**/credentials*',
      '.github/workflows/**',
      'sonar-project.properties',
      'eslint.config.*',
      'tsconfig*.json',
      'package.json',
      'package-lock.json',
      'pnpm-lock.yaml',
      'yarn.lock'
    ])
  }),
  report: Object.freeze({
    title: 'Grave Shift — Morning Report'
  })
});

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function mergeObjects(targetObj, sourceObj) {
  const result = { ...targetObj };
  for (const key of Object.keys(sourceObj)) {
    if (sourceObj[key] !== undefined) {
      if (
        result[key] &&
        typeof result[key] === 'object' &&
        !Array.isArray(result[key]) &&
        sourceObj[key] &&
        typeof sourceObj[key] === 'object' &&
        !Array.isArray(sourceObj[key])
      ) {
        result[key] = { ...result[key], ...sourceObj[key] };
      } else {
        result[key] = sourceObj[key];
      }
    }
  }
  return result;
}

export function loadConfig({ cwd = process.cwd(), overrides = {} } = {}) {
  let rawConfig = deepClone(DEFAULTS);
  let configFileToLoad = process.env.GRAVESHIFT_CONFIG;

  if (configFileToLoad) {
    try {
      const resolvedPath = path.resolve(cwd, configFileToLoad);
      const content = fs.readFileSync(resolvedPath, 'utf8');
      const parsed = JSON.parse(content);
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new ConfigError('Config file root must be a non-null plain object');
      }
      rawConfig = mergeObjects(rawConfig, parsed);
    } catch (err) {
      if (err instanceof ConfigError) throw err;
      throw new ConfigError(`Failed to load GRAVESHIFT_CONFIG file: ${err.message}`);
    }
  } else {
    const defaultJsonPath = path.join(cwd, 'graveshift.config.json');
    if (fs.existsSync(defaultJsonPath)) {
      try {
        const content = fs.readFileSync(defaultJsonPath, 'utf8');
        const parsed = JSON.parse(content);
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new ConfigError('Config file root must be a non-null plain object');
        }
        rawConfig = mergeObjects(rawConfig, parsed);
      } catch (err) {
        if (err instanceof ConfigError) throw err;
        throw new ConfigError(`Failed to parse graveshift.config.json: ${err.message}`);
      }
    }
  }

  const localJsonPath = path.join(cwd, 'graveshift.config.local.json');
  if (fs.existsSync(localJsonPath)) {
    try {
      const content = fs.readFileSync(localJsonPath, 'utf8');
      const parsed = JSON.parse(content);
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new ConfigError('Config file root must be a non-null plain object');
      }
      rawConfig = mergeObjects(rawConfig, parsed);
    } catch (err) {
      if (err instanceof ConfigError) throw err;
      throw new ConfigError(`Failed to parse graveshift.config.local.json: ${err.message}`);
    }
  }

  // Apply env overrides
  if (process.env.GRAVESHIFT_TARGET_DIR) {
    if (!rawConfig.target) rawConfig.target = {};
    rawConfig.target.dir = process.env.GRAVESHIFT_TARGET_DIR;
  }
  if (process.env.GRAVESHIFT_MODE) {
    rawConfig.mode = process.env.GRAVESHIFT_MODE;
  }

  // Apply overrides argument
  if (overrides && typeof overrides === 'object') {
    rawConfig = mergeObjects(rawConfig, overrides);
  }

  if (!rawConfig.mode) {
    rawConfig.mode = 'live';
  }

  // Validation
  const validTopLevelKeys = new Set([
    'target',
    'shift',
    'lanes',
    'limits',
    'modelLanes',
    'sonar',
    'targetSonar',
    'guard',
    'report',
    'mode'
  ]);

  for (const key of Object.keys(rawConfig)) {
    if (!validTopLevelKeys.has(key)) {
      throw new ConfigError(`Unknown top-level config key: ${key}`);
    }
  }

  const sectionKeys = {
    target: new Set(['dir', 'baseBranch']),
    shift: new Set(['hours', 'minHours', 'heartbeatMinutes', 'idPrefix', 'keepAliveUntilCap']),
    lanes: new Set(['A', 'B', 'C']),
    limits: new Set([
      'maxConcurrentWriters',
      'maxAttemptsPerItem',
      'maxDraftPrs',
      'maxQueueItems',
      'tirionTimeoutSec',
      'checkTimeoutSec',
      'maxShiftCostUsd'
    ]),
    sonar: new Set(['hostUrl', 'organization', 'projectKey']),
    targetSonar: new Set(['hostUrl', 'organization', 'projectKey', 'required']),
    guard: new Set(['protectedPaths']),
    report: new Set(['title'])
  };

  for (const [section, allowedKeys] of Object.entries(sectionKeys)) {
    if (rawConfig[section] !== undefined) {
      if (typeof rawConfig[section] !== 'object' || rawConfig[section] === null || Array.isArray(rawConfig[section])) {
        throw new ConfigError(`Config section ${section} must be a plain object`);
      }
      for (const k of Object.keys(rawConfig[section])) {
        if (!allowedKeys.has(k)) {
          throw new ConfigError(`Unknown key ${k} in config section ${section}`);
        }
      }
    }
  }

  // Target validation
  if (!rawConfig.target || typeof rawConfig.target.dir !== 'string' || !rawConfig.target.dir.trim()) {
    throw new ConfigError('target.dir must be a non-empty string');
  }
  if (!rawConfig.target || typeof rawConfig.target.baseBranch !== 'string' || !rawConfig.target.baseBranch.trim()) {
    throw new ConfigError('target.baseBranch must be a non-empty string');
  }
  rawConfig.target.dir = path.resolve(cwd, rawConfig.target.dir);

  // Shift validation
  const shift = rawConfig.shift;
  if (!shift || typeof shift.hours !== 'number' || !Number.isFinite(shift.hours) || shift.hours <= 0) {
    throw new ConfigError('shift.hours must be finite > 0');
  }
  if (!shift || typeof shift.minHours !== 'number' || !Number.isFinite(shift.minHours) || shift.minHours <= 0) {
    throw new ConfigError('shift.minHours must be finite > 0');
  }
  if (shift.hours < shift.minHours) {
    throw new ConfigError('shift.hours must be >= shift.minHours');
  }
  if (typeof shift.heartbeatMinutes !== 'number' || !Number.isFinite(shift.heartbeatMinutes) || shift.heartbeatMinutes < 1) {
    throw new ConfigError('shift.heartbeatMinutes must be finite >= 1');
  }
  if (typeof shift.idPrefix !== 'string' || !shift.idPrefix.trim()) {
    throw new ConfigError('shift.idPrefix must be a non-empty string');
  }
  if (shift.keepAliveUntilCap !== undefined && typeof shift.keepAliveUntilCap !== 'boolean') {
    throw new ConfigError('shift.keepAliveUntilCap must be a boolean');
  }

  // Lanes validation
  const lanes = rawConfig.lanes;
  if (!lanes || typeof lanes.A !== 'boolean' || typeof lanes.B !== 'boolean' || typeof lanes.C !== 'boolean') {
    throw new ConfigError('lanes A, B, C must be booleans');
  }

  // Limits validation
  const limits = rawConfig.limits;
  if (!limits || typeof limits.maxConcurrentWriters !== 'number' || !Number.isInteger(limits.maxConcurrentWriters) || limits.maxConcurrentWriters < 1) {
    throw new ConfigError('limits.maxConcurrentWriters must be integer >= 1');
  }
  if (typeof limits.maxAttemptsPerItem !== 'number' || !Number.isInteger(limits.maxAttemptsPerItem) || limits.maxAttemptsPerItem < 1) {
    throw new ConfigError('limits.maxAttemptsPerItem must be integer >= 1');
  }
  if (typeof limits.maxDraftPrs !== 'number' || !Number.isInteger(limits.maxDraftPrs) || limits.maxDraftPrs < 0) {
    throw new ConfigError('limits.maxDraftPrs must be integer >= 0');
  }
  if (limits.maxQueueItems !== undefined && (typeof limits.maxQueueItems !== 'number' || !Number.isInteger(limits.maxQueueItems) || limits.maxQueueItems < 1)) {
    throw new ConfigError('limits.maxQueueItems must be integer >= 1');
  }
  if (typeof limits.tirionTimeoutSec !== 'number' || !Number.isInteger(limits.tirionTimeoutSec) || limits.tirionTimeoutSec < 30) {
    throw new ConfigError('limits.tirionTimeoutSec must be integer >= 30');
  }
  if (typeof limits.checkTimeoutSec !== 'number' || !Number.isInteger(limits.checkTimeoutSec) || limits.checkTimeoutSec < 30) {
    throw new ConfigError('limits.checkTimeoutSec must be integer >= 30');
  }
  if (
    typeof limits.maxShiftCostUsd !== 'number' ||
    !Number.isFinite(limits.maxShiftCostUsd) ||
    limits.maxShiftCostUsd < 0 ||
    limits.maxShiftCostUsd > 0.05
  ) {
    throw new ConfigError('limits.maxShiftCostUsd must be finite number >= 0 and <= 0.05');
  }

  // Model Lanes validation & Free-lane guard
  if (!Array.isArray(rawConfig.modelLanes) || rawConfig.modelLanes.length === 0) {
    throw new ConfigError('modelLanes must be a non-empty array');
  }
  const seenNames = new Set();
  for (const lane of rawConfig.modelLanes) {
    if (!lane || typeof lane !== 'object' || Array.isArray(lane)) {
      throw new ConfigError('modelLanes entries must be objects (bare strings or non-objects rejected)');
    }
    const allowedLaneKeys = new Set(['name', 'profile', 'model']);
    for (const lKey of Object.keys(lane)) {
      if (!allowedLaneKeys.has(lKey)) {
        throw new ConfigError(`Unknown key ${lKey} in modelLanes entry`);
      }
    }
    if (typeof lane.name !== 'string' || !lane.name.trim()) {
      throw new ConfigError('modelLane name must be a non-empty string');
    }
    if (seenNames.has(lane.name)) {
      throw new ConfigError(`Duplicate modelLane name: ${lane.name}`);
    }
    seenNames.add(lane.name);

    if (typeof lane.profile !== 'string' || !lane.profile.trim() || typeof lane.model !== 'string' || !lane.model.trim()) {
      throw new ConfigError('modelLane profile and model must be non-empty strings');
    }

    const isAllowed = FREE_LANE_ALLOWLIST.some(
      (allowed) => allowed.profile === lane.profile && allowed.model === lane.model
    );
    if (!isAllowed) {
      throw new ConfigError(`Paid or non-allowlisted model lane forbidden: profile=${lane.profile}, model=${lane.model}`);
    }
  }

  // Sonar validation
  const sonar = rawConfig.sonar;
  if (!sonar || typeof sonar.hostUrl !== 'string' || !sonar.hostUrl.trim()) {
    throw new ConfigError('sonar.hostUrl must be a non-empty string');
  }
  try {
    const parsedUrl = new URL(sonar.hostUrl);
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw new Error();
    }
    // strip trailing slash
    let normalizedUrl = sonar.hostUrl;
    while (normalizedUrl.endsWith('/')) {
      normalizedUrl = normalizedUrl.slice(0, -1);
    }
    sonar.hostUrl = normalizedUrl;
  } catch {
    throw new ConfigError('sonar.hostUrl must be a valid http(s) URL');
  }
  if (typeof sonar.organization !== 'string' || !sonar.organization.trim()) {
    throw new ConfigError('sonar.organization must be a non-empty string');
  }
  if (typeof sonar.projectKey !== 'string' || !sonar.projectKey.trim()) {
    throw new ConfigError('sonar.projectKey must be a non-empty string');
  }

  // Target Sonar validation (separate from product Sonar)
  const targetSonar = rawConfig.targetSonar;
  if (targetSonar !== undefined && targetSonar !== null) {
    if (typeof targetSonar.hostUrl !== 'string' || !targetSonar.hostUrl.trim()) {
      throw new ConfigError('targetSonar.hostUrl must be a non-empty string');
    }
    try {
      const parsedTargetUrl = new URL(targetSonar.hostUrl);
      if (parsedTargetUrl.protocol !== 'http:' && parsedTargetUrl.protocol !== 'https:') {
        throw new Error();
      }
      let norm = targetSonar.hostUrl;
      while (norm.endsWith('/')) norm = norm.slice(0, -1);
      targetSonar.hostUrl = norm;
    } catch {
      throw new ConfigError('targetSonar.hostUrl must be a valid http(s) URL');
    }
    if (targetSonar.organization !== undefined && targetSonar.organization !== null && typeof targetSonar.organization !== 'string') {
      throw new ConfigError('targetSonar.organization must be a string');
    }
    if (targetSonar.projectKey !== undefined && targetSonar.projectKey !== null && typeof targetSonar.projectKey !== 'string') {
      throw new ConfigError('targetSonar.projectKey must be a string');
    }
    if (targetSonar.required !== undefined && typeof targetSonar.required !== 'boolean') {
      throw new ConfigError('targetSonar.required must be a boolean');
    }
    targetSonar.organization = (targetSonar.organization || '').trim();
    targetSonar.projectKey = (targetSonar.projectKey || '').trim();
    targetSonar.required = Boolean(targetSonar.required);
  }

  // Guard validation
  const guard = rawConfig.guard;
  if (!guard || !Array.isArray(guard.protectedPaths) || guard.protectedPaths.length === 0) {
    throw new ConfigError('guard.protectedPaths must be a non-empty array of non-empty strings');
  }
  for (const p of guard.protectedPaths) {
    if (typeof p !== 'string' || !p.trim()) {
      throw new ConfigError('guard.protectedPaths entries must be non-empty strings');
    }
  }

  // Report validation
  const report = rawConfig.report;
  if (!report || typeof report.title !== 'string' || !report.title.trim()) {
    throw new ConfigError('report.title must be a non-empty string');
  }

  // Mode validation
  if (rawConfig.mode !== 'live' && rawConfig.mode !== 'demo') {
    throw new ConfigError('mode must be either "live" or "demo"');
  }

  return rawConfig;
}
