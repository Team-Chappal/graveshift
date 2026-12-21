import { redact } from './state.js';

export class SonarError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SonarError';
  }
}

export function createSonarClient({
  hostUrl = 'https://sonarcloud.io',
  organization,
  projectKey,
  token = process.env.SONAR_TOKEN,
  fetchImpl = globalThis.fetch,
  maxRetries = 2,
  retryDelayMs = 300,
  sleep = (ms) => new Promise(r => setTimeout(r, ms)),
  requestTimeoutMs = 20000
} = {}) {
  if (!organization || typeof organization !== 'string' || organization.trim() === '') {
    throw new SonarError('Organization is required');
  }
  if (!projectKey || typeof projectKey !== 'string' || projectKey.trim() === '') {
    throw new SonarError('Project key is required');
  }

  if (typeof hostUrl !== 'string' || hostUrl.trim() === '') {
    throw new SonarError(`Invalid hostUrl: ${hostUrl}`);
  }

  let parsedHost;
  try {
    parsedHost = new URL(hostUrl);
  } catch {
    throw new SonarError(`Invalid hostUrl: ${hostUrl}`);
  }
  if (parsedHost.protocol !== 'http:' && parsedHost.protocol !== 'https:') {
    throw new SonarError(`HostUrl must use http or https: ${hostUrl}`);
  }

  const cleanHost = parsedHost.toString().replace(/\/$/, '');
  const cleanOrg = organization.trim();
  const cleanProj = projectKey.trim();
  const cleanToken = typeof token === 'string' ? token.trim() : '';
  const available = cleanToken.length > 0;

  const dashboardUrl = `${cleanHost}/dashboard?id=${encodeURIComponent(cleanProj)}`;

  async function request(pathname, queryParams = {}) {
    if (!available) {
      return { ok: false, reason: 'missing_token' };
    }

    const targetUrl = new URL(pathname, cleanHost + '/');
    for (const [k, v] of Object.entries(queryParams)) {
      if (v !== undefined && v !== null) {
        targetUrl.searchParams.set(k, String(v));
      }
    }

    const authHeader = 'Basic ' + Buffer.from(cleanToken + ':').toString('base64');
    const headers = {
      Authorization: authHeader,
      Accept: 'application/json'
    };

    let attempts = 0;
    const totalAttempts = maxRetries + 1;

    while (attempts < totalAttempts) {
      attempts++;
      let signal;
      try {
        if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
          signal = AbortSignal.timeout(requestTimeoutMs);
        }
      } catch (err) {
        signal = undefined;
      }

      try {
        const response = await fetchImpl(targetUrl.toString(), {
          method: 'GET',
          headers,
          signal
        });

        const status = response.status;
        if (status === 200) {
          let json;
          try {
            json = await response.json();
          } catch (err) {
            return {
              ok: false,
              status,
              error: redact(err.message || String(err))
            };
          }
          return { ok: true, status, data: json };
        }

        if (status === 429 || status >= 500) {
          if (attempts < totalAttempts) {
            await sleep(retryDelayMs * attempts);
            continue;
          }
        }

        let bodyText = '';
        try {
          bodyText = await response.text();
        } catch (err) {
          bodyText = '';
        }

        return {
          ok: false,
          status,
          error: redact(`HTTP ${status}: ${bodyText.slice(0, 200)}`)
        };
      } catch (err) {
        if (attempts < totalAttempts) {
          await sleep(retryDelayMs * attempts);
          continue;
        }
        return {
          ok: false,
          status: null,
          error: redact(err.message || String(err))
        };
      }
    }

    return { ok: false, status: null, error: 'Max retries exceeded' };
  }

  const client = {
    available,
    hostUrl: cleanHost,
    organization: cleanOrg,
    projectKey: cleanProj,
    dashboardUrl,

    async fetchAllIssues(params = {}) {
      return fetchAllIssues(client, params);
    },

    async getGateStatus(params = {}) {
      return getGateStatus(client, params);
    }
  };

  clientRequestMap.set(client, request);
  return client;
}

const clientRequestMap = new WeakMap();

export async function fetchAllIssues(client, params = {}) {
  if (!client || typeof client.organization !== 'string') {
    throw new SonarError('Valid Sonar client required');
  }

  const requestFn = clientRequestMap.get(client);
  if (!requestFn) {
    return {
      available: client?.available ?? false,
      ok: false,
      issues: [],
      total: 0,
      error: redact('Unsupported Sonar client')
    };
  }

  if (!client.available) {
    return { available: false, ok: false, issues: [], total: 0, reason: 'missing_token' };
  }

  const {
    pullRequest,
    branch,
    resolved = false,
    pageSize = 100,
    maxPages = 100
  } = params;

  const ps = Math.max(1, Math.min(500, Number(pageSize) || 100));
  let page = 1;
  const allIssues = [];
  const seenKeys = new Set();
  let totalCount = 0;
  let pagesFetched = 0;
  let truncated = false;

  const baseQuery = {
    componentKeys: client.projectKey,
    organization: client.organization,
    resolved: resolved ? 'true' : 'false',
    ps: String(ps)
  };

  if (pullRequest) {
    baseQuery.pullRequest = String(pullRequest);
  } else if (branch) {
    baseQuery.branch = String(branch);
  }

  while (page <= maxPages) {
    pagesFetched++;
    const query = { ...baseQuery, p: String(page) };
    const res = await requestFn('/api/issues/search', query);

    if (!res.ok) {
      return {
        available: true,
        ok: false,
        issues: allIssues,
        total: totalCount,
        pagesFetched,
        truncated,
        error: redact(res.error || 'Failed to fetch issues')
      };
    }

    const data = res.data || {};
    const rawIssues = Array.isArray(data.issues) ? data.issues : [];
    totalCount = Number(data.paging?.total ?? data.total ?? rawIssues.length);

    let addedOnPage = 0;
    for (const i of rawIssues) {
      const key = i.key || `${i.component}-${i.line}-${i.rule}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        addedOnPage++;
        allIssues.push({
          key: i.key || key,
          rule: i.rule || '',
          severity: i.severity || '',
          type: i.type || '',
          status: i.status || '',
          component: i.component || '',
          project: i.project || client.projectKey,
          line: typeof i.line === 'number' ? i.line : (i.line ? Number(i.line) : null),
          message: i.message || '',
          creationDate: i.creationDate || '',
          effort: i.effort || null,
          debt: i.debt || null,
          tags: Array.isArray(i.tags) ? i.tags : [],
          resolution: i.resolution || null,
          author: i.author || null,
          assignee: i.assignee || null
        });
      }
    }

    if (rawIssues.length < ps || allIssues.length >= totalCount || addedOnPage === 0) {
      break;
    }

    page++;
    if (page > maxPages) {
      truncated = allIssues.length < totalCount;
    }
  }

  return {
    available: true,
    ok: true,
    issues: allIssues,
    total: totalCount,
    pagesFetched,
    truncated
  };
}

export async function getGateStatus(client, params = {}) {
  if (!client || typeof client.organization !== 'string') {
    throw new SonarError('Valid Sonar client required');
  }

  const requestFn = clientRequestMap.get(client);
  if (!requestFn) {
    return {
      available: client?.available ?? false,
      ok: false,
      gate: 'NOT_AVAILABLE',
      status: 'NOT_AVAILABLE',
      conditions: [],
      error: redact('Unsupported Sonar client')
    };
  }

  const { pullRequest, branch } = params;

  const urlObj = new URL(client.dashboardUrl);
  if (pullRequest) {
    urlObj.searchParams.set('pullRequest', String(pullRequest));
  } else if (branch) {
    urlObj.searchParams.set('branch', String(branch));
  }
  const dashboardWithRef = urlObj.toString();

  if (!client.available) {
    return {
      available: false,
      ok: false,
      gate: 'NOT_AVAILABLE',
      status: 'NOT_AVAILABLE',
      conditions: [],
      url: dashboardWithRef,
      reason: 'missing_token'
    };
  }

  const req = requestFn || (async () => ({ ok: false }));
  const query = {
    projectKey: client.projectKey,
    organization: client.organization
  };
  if (pullRequest) {
    query.pullRequest = String(pullRequest);
  } else if (branch) {
    query.branch = String(branch);
  }

  const res = await requestFn('/api/qualitygates/project_status', query);
  if (!res.ok) {
    return {
      available: true,
      ok: false,
      gate: 'NOT_AVAILABLE',
      status: 'NOT_AVAILABLE',
      conditions: [],
      url: dashboardWithRef,
      error: redact(res.error || 'Failed to fetch quality gate status')
    };
  }

  const psData = res.data?.projectStatus || res.data || {};
  const status = psData.status || 'NONE';
  const rawConditions = Array.isArray(psData.conditions) ? psData.conditions : [];
  const ignoredConditions = Boolean(psData.ignoredConditions);

  const conditions = rawConditions.map(c => ({
    metricKey: c.metricKey || '',
    comparator: c.comparator || '',
    errorThreshold: c.errorThreshold || '',
    actualValue: c.actualValue || '',
    periodIndex: c.periodIndex ?? null,
    status: c.status || '',
    ignored: Boolean(c.ignored)
  }));

  return {
    available: true,
    ok: true,
    gate: status,
    status,
    conditions,
    ignoredConditions,
    url: dashboardWithRef
  };
}
